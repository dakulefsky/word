'use strict';
// No third-party runtime: the outer installer supplies the existing Electron/Node runtime.
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const IDS = ['shiur-player', 'ktav', 'otzar-seforim'];
function parseComponents(value) {
  if (value === 'none') return [];
  const ids = String(value).split(',');
  if (ids.some(id => !IDS.includes(id)) || new Set(ids).size !== ids.length) throw new Error('Unknown or duplicate installation component.');
  return IDS.filter(id => ids.includes(id));
}
function verifyManifest(envelope, publicKey) {
  if (!envelope || envelope.schemaVersion !== 1 || typeof envelope.payload !== 'string' || envelope.payload.length > 128 * 1024 || typeof envelope.signature !== 'string') throw new Error('Invalid signed payload manifest.');
  const bytes = Buffer.from(envelope.payload,'base64url');
  const key = crypto.createPublicKey(publicKey);
  if (key.asymmetricKeyType !== 'ed25519' || !crypto.verify(null,bytes,key,Buffer.from(envelope.signature,'base64url'))) throw new Error('Payload manifest signature is invalid.');
  const data = JSON.parse(bytes.toString('utf8'));
  if (JSON.stringify(data) !== bytes.toString('utf8')) throw new Error('Non-canonical payload manifest.');
  if (data.schemaVersion !== 1 || data.arch !== 'x64' || !Array.isArray(data.applications) || data.applications.length !== 3 || new Set(data.applications.map(a=>a.id)).size !== 3) throw new Error('Incomplete component manifest.');
  for (const item of [...data.applications,...(data.sources || [])]) {
    if (!item || typeof item.file !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]+$/.test(item.file) || item.file === '.' || item.file === '..' || !/^[a-f0-9]{64}$/.test(item.sha256) || !Number.isSafeInteger(item.bytes) || item.bytes <= 0) throw new Error('Unsafe payload metadata.');
  }
  for (const item of data.applications) {
    if (!IDS.includes(item.id) || !/^\d+\.\d+\.\d+$/.test(item.version) || !item.file.endsWith('.exe') || !/^[a-f0-9]{40}$/.test(item.commit)) throw new Error('Unsupported component identity.');
  }
  if (new Set([...data.applications,...(data.sources||[])].map(a=>a.file.toLowerCase())).size !== data.applications.length+(data.sources||[]).length) throw new Error('Duplicate payload filename.');
  return data;
}
async function hashFile(file) {
  const hash = crypto.createHash('sha256');
  for await (const bytes of fs.createReadStream(file)) hash.update(bytes);
  return hash.digest('hex');
}
async function verifyPayloads(root, manifest, selected) {
  const realRoot = await fsp.realpath(root);
  const verified = new Map();
  for (const item of [...manifest.applications.filter(a=>selected.includes(a.id)),...(manifest.sources||[])]) {
    const file = path.join(realRoot,item.file);const real = await fsp.realpath(file);
    if (path.dirname(real) !== realRoot) throw new Error('Payload is outside the installation media.');
    const stat = await fsp.stat(real);
    if (!stat.isFile() || stat.size !== item.bytes || await hashFile(real) !== item.sha256) throw new Error('Payload integrity check failed: '+item.file);
    verified.set(item.id || item.file,real);
  }
  return verified;
}
function compareVersion(a,b) {
  if (!/^\d+\.\d+\.\d+$/.test(a) || !/^\d+\.\d+\.\d+$/.test(b)) throw new Error('Unknown installed version; cannot safely replace this application.');
  const x=a.split('.').map(Number),y=b.split('.').map(Number);
  for(let i=0;i<3;i++) if(x[i]!==y[i]) return x[i]>y[i]?1:-1;
  return 0;
}
async function validateRecordPath(file, installationRoot) {
  if (path.basename(file) !== 'suite-installation.json') throw new Error('Installation record must stay in the Suite installation directory.');
  const expected=await fsp.realpath(installationRoot),actual=await fsp.realpath(path.dirname(file));
  if (actual !== expected) {
    const [left,right]=await Promise.all([fsp.stat(actual,{bigint:true}),fsp.stat(expected,{bigint:true})]);
    if (left.ino === 0n || left.dev !== right.dev || left.ino !== right.ino) throw new Error('Installation record must stay in the Suite installation directory.');
  }
}
async function atomicJson(file,value) {
  await fsp.mkdir(path.dirname(file),{recursive:true});const temporary=file+'.'+process.pid+'.tmp';
  try { await fsp.writeFile(temporary,JSON.stringify(value,null,2)+'\n',{encoding:'utf8',mode:0o600});await fsp.rename(temporary,file); }
  finally { await fsp.rm(temporary,{force:true}); }
}
async function installComponents(options) {
  const {manifest,selected,payloadRoot,detect,run,isRunning,recordFile} = options;
  const files = await verifyPayloads(payloadRoot,manifest,selected); // All selected files checked before the first execution.
  const before = await detect();
  const record = {schemaVersion:1,suiteVersion:manifest.suiteVersion,applications:Object.values(before).filter(a=>a.executablePath),results:[],status:'installing'};
  const plan=[];
  for(const id of selected) {
    const component=manifest.applications.find(a=>a.id===id);const installed=before[id];
    if(installed?.executablePath) {
      if(!installed.version) throw new Error('Cannot determine installed '+id+' version. Locate or update it before Suite installation.');
      if(compareVersion(installed.version,component.version)>0) {record.results.push({id,status:'kept-newer',version:installed.version});continue;}
    }
    if(await isRunning(id)) throw new Error('Close '+id+' before installing or repairing it. Your files will be kept.');
    plan.push(component);
  }
  await atomicJson(recordFile,record);
  for(const component of plan) {
    try {
      const current=await detect();const live=current[component.id];
      if(live?.executablePath) {
        if(!live.version) throw new Error('Cannot determine installed '+component.id+' version.');
        if(compareVersion(live.version,component.version)>0) {
          record.applications=Object.values(current).filter(a=>a.executablePath);
          record.results.push({id:component.id,status:'kept-newer',version:live.version});
          await atomicJson(recordFile,record);continue;
        }
      }
      if(await isRunning(component.id)) throw new Error('Close '+component.id+' before installing or repairing it. Your files will be kept.');
      const args=component.id==='shiur-player'?['--silent','--no-launch']:['/S','/currentuser'];
      await run(files.get(component.id),args);
      const after=await detect();const installed=after[component.id];
      if(!installed?.executablePath || installed.version!==component.version) throw new Error('Installation did not confirm the expected application version.');
      record.applications=Object.values(after).filter(a=>a.executablePath);
      record.results.push({id:component.id,status:'installed',version:component.version});
      await atomicJson(recordFile,record);
    } catch(error) {
      record.status='partial';record.results.push({id:component.id,status:'failed',message:error.message});await atomicJson(recordFile,record);throw error;
    }
  }
  record.status='complete';await atomicJson(recordFile,record);return record;
}
module.exports={IDS,parseComponents,verifyManifest,verifyPayloads,hashFile,compareVersion,atomicJson,installComponents,validateRecordPath};
