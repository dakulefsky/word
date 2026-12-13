'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { isKnownAppId } = require('./registry.cjs');
const defaults = () => ({ schemaVersion: 1, appPaths: {}, theme: 'light', language: 'en' });
function normalize(value) {
  const next = defaults();
  if (!value || typeof value !== 'object' || Array.isArray(value)) return next;
  if (value.schemaVersion > 1) throw new Error('These settings were written by a newer Sefer Suite. Update Suite Home before changing them.');
  for (const [id, location] of Object.entries(value.appPaths || {})) {
    if (isKnownAppId(id) && typeof location === 'string' && location.length <= 2048) next.appPaths[id] = location;
  }
  next.theme = value.theme === 'dark' ? 'dark' : 'light';
  next.language = value.language === 'he' ? 'he' : 'en';
  return next;
}
class SettingsStore {
  constructor(file, io = fs) { this.file = file; this.io = io; this.value = defaults(); this.queue = Promise.resolve(); }
  async load() {
    let raw;
    try { raw = await this.io.readFile(this.file, 'utf8'); }
    catch (error) { if (error.code === 'ENOENT') return this.snapshot(); throw error; }
    let parsed;
    try { parsed = JSON.parse(raw); }
    catch {
      // Retain recoverable bytes before allowing a later explicit settings change.
      await this.io.copyFile(this.file, this.file + '.recovery-' + Date.now());
      return this.snapshot();
    }
    this.value = normalize(parsed);
    return this.snapshot();
  }
  snapshot() { return structuredClone(this.value); }
  update(change) {
    const operation = this.queue.then(async () => {
      const next = this.snapshot(); change(next);
      const value = normalize(next);
      await this.io.mkdir(path.dirname(this.file), { recursive: true });
      const temporary = this.file + '.' + process.pid + '.tmp';
      try {
        await this.io.writeFile(temporary, JSON.stringify(value, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
        await this.io.rename(temporary, this.file);
        this.value = value;
      } finally { await this.io.unlink(temporary).catch(() => {}); }
      return this.snapshot();
    });
    this.queue = operation.catch(() => {});
    return operation;
  }
}
module.exports = { SettingsStore, normalize };
