'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const net = require('net');
const { spawn } = require('child_process');

let activeHost = null;
const STARTUP_TIMEOUT_MS = 90000;

function encodeString(value) {
  const bytes = Buffer.from(String(value), 'utf8');
  if (bytes.length < 32) return Buffer.concat([Buffer.from([0xa0 | bytes.length]), bytes]);
  if (bytes.length < 256) return Buffer.concat([Buffer.from([0xd9, bytes.length]), bytes]);
  if (bytes.length < 65536) {
    const head = Buffer.alloc(3); head[0] = 0xda; head.writeUInt16BE(bytes.length, 1);
    return Buffer.concat([head, bytes]);
  }
  const head = Buffer.alloc(5); head[0] = 0xdb; head.writeUInt32BE(bytes.length, 1);
  return Buffer.concat([head, bytes]);
}

function encodeBinary(value) {
  const bytes = Buffer.from(value);
  if (bytes.length < 256) return Buffer.concat([Buffer.from([0xc4, bytes.length]), bytes]);
  if (bytes.length < 65536) {
    const head = Buffer.alloc(3); head[0] = 0xc5; head.writeUInt16BE(bytes.length, 1);
    return Buffer.concat([head, bytes]);
  }
  const head = Buffer.alloc(5); head[0] = 0xc6; head.writeUInt32BE(bytes.length, 1);
  return Buffer.concat([head, bytes]);
}

function encodeControlRequest(op) {
  const emptyArgs = Buffer.from([0x80]); // MessagePack empty map
  return Buffer.concat([
    Buffer.from([0x82]), // fixmap(2)
    encodeString('Op'), encodeString(op),
    encodeString('Args'), encodeBinary(emptyArgs),
  ]);
}

function decodeValue(buffer, state) {
  if (state.offset >= buffer.length) throw new Error('Truncated MessagePack response');
  const code = buffer[state.offset++];
  const read = (length) => {
    if (state.offset + length > buffer.length) throw new Error('Truncated MessagePack value');
    const value = buffer.subarray(state.offset, state.offset + length);
    state.offset += length;
    return value;
  };
  const readString = (length) => read(length).toString('utf8');
  const readArray = (length) => Array.from({ length }, () => decodeValue(buffer, state));
  const readMap = (length) => {
    const result = {};
    for (let i = 0; i < length; i++) {
      const key = decodeValue(buffer, state);
      result[String(key)] = decodeValue(buffer, state);
    }
    return result;
  };

  if (code <= 0x7f) return code;
  if (code >= 0xe0) return code - 256;
  if ((code & 0xe0) === 0xa0) return readString(code & 0x1f);
  if ((code & 0xf0) === 0x80) return readMap(code & 0x0f);
  if ((code & 0xf0) === 0x90) return readArray(code & 0x0f);

  switch (code) {
    case 0xc0: return null;
    case 0xc2: return false;
    case 0xc3: return true;
    case 0xc4: return read(read(1)[0]);
    case 0xc5: { const n = read(2).readUInt16BE(0); return read(n); }
    case 0xc6: { const n = read(4).readUInt32BE(0); return read(n); }
    case 0xcc: return read(1).readUInt8(0);
    case 0xcd: return read(2).readUInt16BE(0);
    case 0xce: return read(4).readUInt32BE(0);
    case 0xcf: return Number(read(8).readBigUInt64BE(0));
    case 0xd0: return read(1).readInt8(0);
    case 0xd1: return read(2).readInt16BE(0);
    case 0xd2: return read(4).readInt32BE(0);
    case 0xd3: return Number(read(8).readBigInt64BE(0));
    case 0xd9: return readString(read(1).readUInt8(0));
    case 0xda: return readString(read(2).readUInt16BE(0));
    case 0xdb: return readString(read(4).readUInt32BE(0));
    case 0xdc: return readArray(read(2).readUInt16BE(0));
    case 0xdd: return readArray(read(4).readUInt32BE(0));
    case 0xde: return readMap(read(2).readUInt16BE(0));
    case 0xdf: return readMap(read(4).readUInt32BE(0));
    default: throw new Error('Unsupported MessagePack response type: 0x' + code.toString(16));
  }
}

function decodeMessagePack(buffer) {
  const state = { offset: 0 };
  return decodeValue(Buffer.from(buffer), state);
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function pipeCall(pipePath, requestBody, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(pipePath);
    let response = Buffer.alloc(0);
    let expectedLength = -1;
    let settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      if (error) reject(error); else resolve(value);
    };
    const timer = setTimeout(() => finish(new Error('Kitvei Hakodesh control pipe timed out.')), timeoutMs);
    socket.once('connect', () => {
      const header = Buffer.alloc(4);
      header.writeInt32LE(requestBody.length, 0);
      socket.write(Buffer.concat([header, requestBody]));
    });
    socket.on('data', (chunk) => {
      response = Buffer.concat([response, chunk]);
      if (expectedLength < 0 && response.length >= 4) expectedLength = response.readInt32LE(0);
      if (expectedLength >= 0 && response.length >= expectedLength + 4) {
        finish(null, response.subarray(4, expectedLength + 4));
      }
    });
    socket.once('error', (error) => finish(error));
    socket.once('end', () => {
      if (!settled) finish(new Error('Kitvei Hakodesh control pipe closed before replying.'));
    });
  });
}

function pipeIsUp(pipePath) {
  return new Promise((resolve) => {
    const socket = net.createConnection(pipePath);
    socket.setTimeout(350);
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('timeout', () => { socket.destroy(); resolve(false); });
    socket.once('error', () => resolve(false));
  });
}

async function waitForPipe(pipePath, child, stderrTail) {
  const deadline = Date.now() + STARTUP_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error('Kitvei Hakodesh service exited during startup. ' + stderrTail());
    }
    if (await pipeIsUp(pipePath)) return;
    await delay(250);
  }
  throw new Error('Kitvei Hakodesh service did not become ready in time. ' + stderrTail());
}

async function getServiceEndpoint(pipePath) {
  let lastError = null;
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      const body = await pipeCall(pipePath, encodeControlRequest('getHttpPort'));
      const envelope = decodeMessagePack(body);
      if (!envelope || envelope.Ok !== true || !Buffer.isBuffer(envelope.Result)) {
        throw new Error(envelope?.Error || 'Invalid service endpoint response.');
      }
      const result = decodeMessagePack(envelope.Result);
      if (Number(result?.Port) > 0 && typeof result?.Token === 'string' && result.Token.length > 0) {
        return { port: Number(result.Port), token: result.Token };
      }
      throw new Error('Service did not return a valid loopback endpoint.');
    } catch (error) {
      lastError = error;
      await delay(40 + attempt * 40);
    }
  }
  throw lastError || new Error('Could not retrieve Kitvei Hakodesh service endpoint.');
}

function mimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return ({
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.wasm': 'application/wasm',
    '.pdf': 'application/pdf',
  })[ext] || 'application/octet-stream';
}

function proxyRequest(req, res, servicePort, targetPath, token) {
  const headers = {};
  for (const name of ['content-type', 'content-length', 'transfer-encoding', 'range', 'if-range', 'accept']) {
    if (req.headers[name]) headers[name] = req.headers[name];
  }
  if (token) headers['X-KHS-Token'] = token;
  const proxy = http.request({
    host: '127.0.0.1',
    port: servicePort,
    path: targetPath,
    method: req.method,
    headers,
  }, (upstream) => {
    const responseHeaders = {};
    for (const name of ['content-type', 'content-length', 'content-range', 'content-disposition', 'accept-ranges', 'cache-control', 'last-modified', 'etag', 'expires', 'content-encoding']) {
      if (upstream.headers[name]) responseHeaders[name] = upstream.headers[name];
    }
    res.writeHead(upstream.statusCode || 502, responseHeaders);
    upstream.on('error', () => res.destroy());
    upstream.pipe(res);
  });
  // Cancel superseded searches and PDF reads when Chromium abandons them.
  res.once('close', () => {
    if (!res.writableFinished) proxy.destroy();
  });
  proxy.on('error', () => {
    if (res.destroyed) return;
    if (res.headersSent) return res.destroy();
    res.writeHead(502);
    res.end('Kitvei Hakodesh service is unavailable.');
  });
  req.pipe(proxy);
}

function createHttpHost(uiDir, state) {
  const server = http.createServer((req, res) => {
    const hostHeader = String(req.headers.host || '');
    const origin = String(req.headers.origin || '');
    if (hostHeader !== '127.0.0.1:' + req.socket.localPort) {
      res.writeHead(403); res.end('Forbidden'); return;
    }
    const originBase = 'http://' + hostHeader;
    if (origin && origin !== originBase) {
      res.writeHead(403); res.end('Forbidden'); return;
    }

    let requestUrl;
    try { requestUrl = new URL(req.url || '/', originBase); }
    catch { res.writeHead(400); res.end('Bad request'); return; }
    let pathname;
    try { pathname = decodeURIComponent(requestUrl.pathname); }
    catch { res.writeHead(400); res.end('Bad request'); return; }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');

    const imageRequest = pathname === '/website-icon' || pathname.startsWith('/fast-doc-view-picture/');
    const serviceRequest = imageRequest || pathname.startsWith('/khs-file/') ||
      ['/khs-endpoint', '/rpc', '/rpc-stream'].includes(pathname);
    if (serviceRequest && !state.endpoint) {
      res.writeHead(503, { 'Cache-Control': 'no-store', 'Retry-After': '1' });
      res.end('Kitvei Hakodesh is restarting.');
      return;
    }
    const { port: servicePort, token: serviceToken } = state.endpoint || {};
    if (req.method === 'GET' && imageRequest) {
      proxyRequest(req, res, servicePort, requestUrl.pathname + requestUrl.search, null);
      return;
    }

    if (req.method === 'GET' && pathname === '/khs-endpoint') {
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(JSON.stringify({ base: originBase, token: serviceToken }));
      return;
    }

    if (req.method === 'POST' && (pathname === '/rpc' || pathname === '/rpc-stream')) {
      if (req.headers['x-khs-token'] !== serviceToken) {
        res.writeHead(401); res.end('Unauthorized'); return;
      }
      proxyRequest(req, res, servicePort, pathname, serviceToken);
      return;
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && pathname.startsWith('/khs-file/')) {
      const rest = pathname.slice('/khs-file/'.length);
      if (!rest || rest.split('/').includes('..')) {
        res.writeHead(400); res.end('Bad file handle'); return;
      }
      proxyRequest(req, res, servicePort, '/file/' + rest + requestUrl.search, null);
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD, POST' }); res.end(); return;
    }

    let relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    let target = path.resolve(uiDir, relative);
    const root = path.resolve(uiDir);
    if (target !== root && !target.startsWith(root + path.sep)) {
      res.writeHead(403); res.end('Forbidden'); return;
    }
    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
      if (!path.extname(relative)) target = path.join(root, 'index.html');
      else { res.writeHead(404); res.end('Not found'); return; }
    }
    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
      res.writeHead(404); res.end('Kitvei Hakodesh UI is not installed.'); return;
    }
    res.writeHead(200, {
      'Content-Type': mimeType(target),
      'Cache-Control': path.basename(target) === 'index.html' ? 'no-store' : 'public, max-age=3600',
    });
    if (req.method === 'HEAD') { res.end(); return; }
    const stream = fs.createReadStream(target);
    stream.on('error', () => res.destroy());
    res.once('close', () => stream.destroy());
    stream.pipe(res);
  });
  return server;
}

// Browser storage (including setup completion) belongs to the exact origin.
// Never silently switch profiles if the saved port is temporarily occupied.
async function bindLibrary(server, dataDir) {
  const file = path.join(dataDir, 'ui-port');
  let port = 0;
  try {
    port = Number(await fs.promises.readFile(file, 'utf8'));
    if (!Number.isInteger(port) || port < 1024 || port > 65535 || port === 3000) {
      throw new Error('The saved Kitvei Hakodesh port is invalid.');
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', () => {
        server.off('error', reject);
        resolve();
      });
    });
    const address = server.address();
    if (!port) await fs.promises.writeFile(file, String(address.port), { flag: 'wx' });
    return 'http://127.0.0.1:' + address.port + '/';
  } catch (error) {
    if (server.listening) server.close();
    if (error.code === 'EADDRINUSE') {
      throw new Error('The saved Kitvei Hakodesh port is in use. Close any other copy of Ktav and retry.');
    }
    throw error;
  }
}

async function startKitveiHost({ app, isPackaged, resourcesPath, mainDir }) {
  if (activeHost?.starting) return activeHost.starting;
  if (activeHost?.url && activeHost.endpoint) return activeHost.url;

  const resourceRoot = isPackaged ? resourcesPath : path.resolve(mainDir, '..', 'build');
  const serviceDir = path.join(resourceRoot, 'kitvei-service');
  const uiDir = path.join(resourceRoot, 'kitvei-ui');
  const serviceExe = path.join(serviceDir, 'KitveiHakodeshService.exe');
  if (!fs.existsSync(serviceExe)) {
    throw new Error('Kitvei Hakodesh service files are not included in this Ktav build yet.');
  }
  if (!fs.existsSync(path.join(uiDir, 'index.html'))) {
    throw new Error('Kitvei Hakodesh interface files are not included in this Ktav build yet.');
  }

  const dataDir = path.join(app.getPath('userData'), 'KitveiHakodesh');
  fs.mkdirSync(dataDir, { recursive: true });
  const pipeName = 'KitveiHakodesh.' + process.pid;
  const pipePath = '\\\\.\\pipe\\' + pipeName;
  const state = { starting: null, child: null, server: null, url: null, pipePath, endpoint: null };
  activeHost = state;
  let exits = [];

  async function launch() {
    let stderr = '';
    const child = spawn(serviceExe, [], {
      cwd: serviceDir,
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'pipe'],
      env: {
        ...process.env,
        KHS_PIPE_NAME: pipeName,
        KHS_OWNER_PID: String(process.pid),
        KHS_DATA_DIR: dataDir,
        KHS_APP_ROOT: dataDir,
      },
    });
    state.child = child;
    child.stderr?.on('data', (chunk) => {
      stderr = (stderr + chunk.toString('utf8')).slice(-4000);
    });
    let spawnErrorReject;
    const spawnError = new Promise((_, reject) => { spawnErrorReject = reject; });
    child.once('error', (error) => {
      stderr = (stderr + '\n' + error.message).slice(-4000);
      spawnErrorReject(error);
    });
    await Promise.race([waitForPipe(pipePath, child, () => stderr), spawnError]);
    const endpoint = await getServiceEndpoint(pipePath);
    if (activeHost !== state || child.exitCode !== null || child.signalCode) {
      throw new Error('Kitvei Hakodesh stopped during startup.');
    }
    state.endpoint = endpoint;
    // Selecting or downloading a database intentionally exits the service.
    // Keep the UI origin alive while the replacement acquires a new token.
    child.once('exit', () => {
      if (activeHost !== state || state.child !== child) return;
      state.endpoint = null;
      const now = Date.now();
      exits = exits.filter(time => now - time < 60000);
      exits.push(now);
      if (exits.length > 3) {
        fail(new Error('Kitvei Hakodesh stopped repeatedly.'));
        return;
      }
      state.starting = delay(250).then(async () => {
        if (activeHost !== state) throw new Error('Kitvei Hakodesh closed.');
        await launch();
        state.starting = null;
        return state.url;
      });
      state.starting.catch(fail);
    });
  }

  function fail(error) {
    if (activeHost !== state) return;
    activeHost = null;
    state.endpoint = null;
    state.server?.close();
    state.child?.kill();
    console.error('Kitvei Hakodesh could not start:', error.message);
  }

  state.starting = (async () => {
    state.server = createHttpHost(uiDir, state);
    state.url = await bindLibrary(state.server, dataDir);
    if (activeHost !== state) {
      state.server.close();
      throw new Error('Kitvei Hakodesh closed.');
    }
    await launch();
    state.starting = null;
    return state.url;
  })();
  state.starting.catch(fail);
  return state.starting;
}

async function stopKitveiHost() {
  const state = activeHost;
  activeHost = null;
  if (!state) return;
  try {
    await pipeCall(state.pipePath, encodeControlRequest('shutdown'), 1500);
  } catch {}
  if (state.server) {
    try { state.server.close(); } catch {}
  }
  if (state.child && state.child.exitCode === null) {
    const child = state.child;
    await Promise.race([
      new Promise((resolve) => child.once('exit', resolve)),
      delay(2000),
    ]);
    if (child.exitCode === null) {
      try { child.kill(); } catch {}
    }
  }
}

function isKitveiUrl(url) {
  return Boolean(activeHost?.url && url.startsWith(activeHost.url));
}

module.exports = { startKitveiHost, stopKitveiHost, isKitveiUrl };
