import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const source = fs.readFileSync(new URL('../electron/kitveiHost.cjs', import.meta.url), 'utf8');

// Exercise the real HTTP host with just the Windows executable and pipe replaced.
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ktav-library-'));
  const children = [];
  for (const file of ['kitvei-service/KitveiHakodeshService.exe', 'kitvei-ui/index.html']) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), 'fixture');
  }
  function spawn() {
    const child = new EventEmitter();
    child.exitCode = null;
    child.kill = () => {
      child.exitCode = 0;
      child.emit('exit', 0);
    };
    children.push(child);
    return child;
  }
  const upstream = http.createServer((req, res) => res.end(req.url));
  const api = vm.runInNewContext(source + `
    waitForPipe = async () => {};
    getServiceEndpoint = endpoint;
    pipeCall = async () => shutdown();
    module.exports;
  `, {
    require: name => name === 'child_process' ? { spawn } : require(name),
    module: {}, process, Buffer, URL, setTimeout, clearTimeout, console,
    endpoint: async () => ({ port: upstream.address().port, token: 'token-' + children.length }),
    shutdown: () => children.at(-1)?.kill(),
  });
  t.after(async () => {
    await api.stopKitveiHost();
    upstream.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const start = () => api.startKitveiHost({ app: { getPath: () => dir }, isPackaged: true, resourcesPath: dir });
  return { start, stop: api.stopKitveiHost, upstream, children };
}

test('Kitvei keeps the same storage origin after shutdown and service replacement', async t => {
  const { start, stop, upstream, children } = fixture(t);
  await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve));
  const url = await start();
  await stop();
  assert.equal(await start(), url);
  children.at(-1).kill();
  assert.equal((await fetch(url + 'khs-endpoint')).status, 503);
  assert.equal(await (await fetch(url)).text(), 'fixture');
  assert.deepEqual(await Promise.all([start(), start()]), [url, url]);
  assert.equal(children.length, 3);
  const endpoint = await (await fetch(url + 'khs-endpoint')).json();
  assert.equal(endpoint.token, 'token-3');
  const rpc = token => fetch(url + 'rpc', { method: 'POST', headers: { 'X-KHS-Token': token } });
  assert.equal((await rpc('token-2')).status, 401);
  assert.equal(await (await rpc(endpoint.token)).text(), '/rpc');
  for (const route of ['website-icon?url=https%3A%2F%2Fexample.org', 'fast-doc-view-picture/abc/1']) {
    assert.equal(await (await fetch(url + route)).text(), '/' + route);
  }
  await stop();
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.equal(children.length, 3);
});
