'use strict';
const fs=require('node:fs/promises');const path=require('node:path');const crypto=require('node:crypto');const {promisify}=require('node:util');
const packagedCore=process.resourcesPath && path.join(process.resourcesPath,'suite-license/core.cjs');
const core=require(packagedCore && require('node:fs').existsSync(packagedCore) ? packagedCore : '../licensing/core.cjs');
async function getDeviceBinding(){
 if(process.platform!=='win32')throw new Error('Device activation requires Windows.');
 const script="[Console]::OutputEncoding=New-Object System.Text.UTF8Encoding $false; $u=(Get-CimInstance Win32_ComputerSystemProduct -ErrorAction Stop).UUID; $b=(Get-CimInstance Win32_BaseBoard -ErrorAction Stop | Select-Object -First 1).SerialNumber; @{uuid=$u;serial=$b}|ConvertTo-Json -Compress";
 const {stdout}=await promisify(require('node:child_process').execFile)('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{timeout:15000,windowsHide:true,encoding:'utf8',maxBuffer:16000});let raw;try{raw=JSON.parse(stdout.replace(/^\uFEFF/,''));}catch{throw new Error('Windows returned an unreadable device binding. No identifiers were saved.');}return core.deviceDigest(raw.uuid,raw.serial);
}
async function readSmall(file){const stat=await fs.stat(file);if(!stat.isFile()||stat.size>64000)throw new Error('The activation file is too large or is not a file.');return JSON.parse(await fs.readFile(file,'utf8'));}
class LicenseManager {
 constructor(directory,policy,deviceBinding=getDeviceBinding){
  if(policy.schemaVersion!==1||policy.edition!=='suite-1'||!['review-candidate','production'].includes(policy.mode)||!policy.publicKeys||Array.isArray(policy.publicKeys))throw new Error('Invalid Suite licensing policy.');
  for(const key of Object.values(policy.publicKeys))if(crypto.createPublicKey(key).asymmetricKeyType!=='ed25519')throw new Error('Invalid activation verification key.');
  if(policy.mode==='production'&&Object.keys(policy.publicKeys).length===0)throw new Error('Production activation requires a configured public signing authority.');
  this.file=path.join(directory,'suite-license.json');this.policy=policy;this.deviceBinding=deviceBinding;this.status='not-activated';this.licenseId=null;this.queue=Promise.resolve();
 }
 snapshot(){return {mode:this.policy.mode,configured:Object.keys(this.policy.publicKeys).length>0,status:this.status,licenseId:this.licenseId,enforced:this.policy.mode==='production'};}
 permitted(){return this.policy.mode!=='production'||this.status==='active';}
 async load(consent){
  this.status='not-activated';this.licenseId=null;
  if(consent===false||Object.keys(this.policy.publicKeys).length===0)return this.snapshot();
  try {const stored=await readSmall(this.file);if(stored.deviceConsent!==true&&consent!==true)return this.snapshot();const envelope=stored.license || stored;core.readRecord('license',envelope,this.policy.publicKeys);const license=core.verifyLicense(envelope,this.policy.publicKeys,await this.deviceBinding());this.status='active';this.licenseId=license.licenseId;}
  catch(error){if(error.code!=='ENOENT')this.status='invalid';}
  return this.snapshot();
 }
 async request(purchase,consent){
  if(consent!==true)throw new Error('Device binding requires your explicit consent.');
  core.validatePurchase(core.readRecord('purchase',purchase,this.policy.publicKeys));return core.makeRequest(purchase,this.policy.publicKeys,await this.deviceBinding());
 }
 activate(envelope,consent){
  const operation=this.queue.then(()=>this.commitActivation(envelope,consent));
  this.queue=operation.catch(()=>{});
  return operation;
 }
 async commitActivation(envelope,consent){
  if(consent!==true)throw new Error('Device binding requires your explicit consent.');
  const signed=core.readRecord('license',envelope,this.policy.publicKeys);
  core.verifyLicense(envelope,this.policy.publicKeys,signed.deviceBinding);
  const value=core.verifyLicense(envelope,this.policy.publicKeys,await this.deviceBinding());await fs.mkdir(path.dirname(this.file),{recursive:true});const temp=this.file+'.'+process.pid+'.'+crypto.randomUUID()+'.tmp';
  try {await fs.writeFile(temp,JSON.stringify({schemaVersion:1,deviceConsent:true,license:envelope})+'\n',{mode:0o600,flag:'wx'});await fs.rename(temp,this.file);}finally{await fs.rm(temp,{force:true});}
  this.status='active';this.licenseId=value.licenseId;return this.snapshot();
 }
}
module.exports={LicenseManager,getDeviceBinding,readSmall};
