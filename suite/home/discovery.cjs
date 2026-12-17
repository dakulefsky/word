'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const execFile = require('node:util').promisify(require('node:child_process').execFile);
const { APP_DEFINITIONS, isKnownAppId, isAbsoluteWindowsPath } = require('./registry.cjs');
const REGISTRY_QUERY = "$r=@(); foreach($h in @('HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall','HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall','HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall')) { Get-ChildItem -LiteralPath $h -ErrorAction SilentlyContinue | ForEach-Object { $v=Get-ItemProperty -LiteralPath $_.PSPath -ErrorAction SilentlyContinue; if($v.DisplayName -match '^(Ktav( \\(כתב\\))?|Otzar Seforim|ShiurPlayer|Shiur Player)( [0-9]+\\.[0-9]+\\.[0-9]+)?$') {$r+=@{name=$v.DisplayName;location=$v.InstallLocation;icon=$v.DisplayIcon;version=$v.DisplayVersion}} } }; ConvertTo-Json -InputObject @($r) -Compress";
function registryCandidates(rows) {
  const result = {};
  for (const row of (Array.isArray(rows) ? rows : [rows])) {
    if (!row || typeof row !== 'object') continue;
    const displayName = typeof row.name === 'string' ? row.name.replace(/ \d+\.\d+\.\d+$/, '') : '';
    const app = APP_DEFINITIONS.find(a => (a.id === 'ktav' ? ['Ktav', 'Ktav (כתב)'] : a.id === 'shiur-player' ? ['ShiurPlayer', 'Shiur Player'] : [a.name]).includes(displayName));
    if (!app) continue;
    const candidates = [];
    if (isAbsoluteWindowsPath(row.location)) candidates.push(path.win32.join(row.location, app.executable));
    if (typeof row.icon === 'string') {
      const match = row.icon.match(/^"([^"]+\.exe)"(?:,-?\d+)?$/i) || row.icon.match(/^([^"]+\.exe)(?:,-?\d+)?$/i);
      if (match && isAbsoluteWindowsPath(match[1])) candidates.push(match[1]);
    }
    result[app.id] = [...(result[app.id] || []), ...candidates];
  }
  return result;
}
function registryVersion(rows, appId, executablePath) {
  if (!isKnownAppId(appId) || !isAbsoluteWindowsPath(executablePath)) return null;
  const selected = path.win32.normalize(executablePath).toLowerCase();
  const matches = (Array.isArray(rows) ? rows : [rows]).filter(row =>
    (registryCandidates([row])[appId] || []).some(candidate => path.win32.normalize(candidate).toLowerCase() === selected));
  const versions = [...new Set(matches.map(row => row.version))];
  return versions.length === 1 && typeof versions[0] === 'string' && /^\d+\.\d+\.\d+$/.test(versions[0]) ? versions[0] : null;
}
async function discoverInstallations(manifestFile, options = {}) {
  const found = {};
  try {
    const info = await fs.stat(manifestFile);
    if (info.size > 64 * 1024) throw new Error('Installation record too large.');
    const data = JSON.parse(await fs.readFile(manifestFile, 'utf8'));
    if (data.schemaVersion === 1 && Array.isArray(data.applications)) {
      for (const item of data.applications) if (item && isKnownAppId(item.id) && isAbsoluteWindowsPath(item.executablePath)) found[item.id] = [item.executablePath];
    }
  } catch { /* Missing record must not prevent standalone discovery. */ }
  if ((options.platform || process.platform) === 'win32') {
    const script = "[Console]::OutputEncoding=New-Object System.Text.UTF8Encoding $false; $OutputEncoding=[Console]::OutputEncoding; " + REGISTRY_QUERY;
    try {
      const { stdout } = await (options.execFile || execFile)('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { timeout: 8000, windowsHide: true, maxBuffer: 128 * 1024, encoding: 'utf8' });
      for (const [id, paths] of Object.entries(registryCandidates(JSON.parse(stdout.replace(/^\uFEFF/, ''))))) found[id] = [...(found[id] || []), ...paths];
    } catch { /* Standard paths and Locate remain available. */ }
  }
  return found;
}
module.exports = { discoverInstallations, registryCandidates, registryVersion, REGISTRY_QUERY };
