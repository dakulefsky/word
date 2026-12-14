'use strict';
const path = require('node:path');
const fs = require('node:fs/promises');
const asar = require('@electron/asar');
const required = ['main.cjs','preload.cjs','registry.cjs','discovery.cjs','settings.cjs','handoff.cjs','messages.cjs','licensing.cjs','license-policy.json','renderer.js','styles.css','index.html'];
module.exports = async ({appOutDir}) => {
  const resources = path.join(appOutDir,'resources');
  const archive = path.join(resources,'app.asar');
  for (const file of required) {
    try { if (!asar.extractFile(archive,file).length) throw new Error('empty file'); }
    catch (error) { throw new Error('Suite Home archive is missing required runtime file '+file+': '+error.message); }
  }
  await fs.access(path.join(resources,'suite-license','core.cjs'));
  console.log('Packaged Suite Home runtime files and offline licensing core verified.');
};
