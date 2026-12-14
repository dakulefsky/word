'use strict';
const fs=require('node:fs/promises');const path=require('node:path');const crypto=require('node:crypto');
const {PRODUCT,EDITION,signRecord,readRecord,validatePurchase}=require('./core.cjs');
async function atomic(file,value){const temp=file+'.'+process.pid+'.tmp';let handle;try{handle=await fs.open(temp,'wx',0o600);await handle.writeFile(JSON.stringify(value,null,2)+'\n');await handle.sync();await handle.close();handle=null;await fs.rename(temp,file);}finally{if(handle)await handle.close();await fs.rm(temp,{force:true});}}
async function initializeLedger(directory){
 await fs.mkdir(directory,{recursive:true,mode:0o700});
 await fs.writeFile(path.join(directory,'redemptions.json'),JSON.stringify({schemaVersion:1,dealers:{},purchases:{}})+'\n',{flag:'wx',mode:0o600});
}
class Authority {
 constructor(directory,keyId,privateKey,publicKeys,commit=atomic){this.directory=directory;this.keyId=keyId;this.privateKey=privateKey;this.publicKeys=publicKeys;this.commit=commit;const actual=crypto.createPublicKey(privateKey).export({type:'spki',format:'pem'});if(actual!==publicKeys[keyId])throw new Error('Signing key does not match the configured public authority.');}
 async transaction(change){
  await fs.mkdir(this.directory,{recursive:true,mode:0o700});const lock=path.join(this.directory,'redemptions.lock');const handle=await fs.open(lock,'wx',0o600);
  try{
   const file=path.join(this.directory,'redemptions.json');let data;
   try{data=JSON.parse(await fs.readFile(file,'utf8'));}catch(error){throw new Error('The redemption ledger is missing or cannot be read; it has not been replaced.');}
   if(data.schemaVersion!==1||!data.dealers||!data.purchases||Array.isArray(data.dealers)||Array.isArray(data.purchases))throw new Error('Unsupported redemption ledger.');
   const result=await change(data);await this.commit(file,data);return result;
  }finally{await handle.close();await fs.unlink(lock);}
 }
 registerDealer(dealerId){if(!/^[a-zA-Z0-9][a-zA-Z0-9-]{7,79}$/.test(dealerId))throw new Error('Invalid dealer ID.');return this.transaction(data=>{if(Object.hasOwn(data.dealers,dealerId))throw new Error('Dealer already registered.');data.dealers[dealerId]={active:true};return {dealerId};});}
 issuePurchase(dealerId){return this.transaction(data=>{
  if(data.dealers[dealerId]?.active!==true)throw new Error('Dealer is not active.');
  const value={schemaVersion:1,product:PRODUCT,edition:EDITION,licenseId:crypto.randomUUID(),dealerId,claim:crypto.randomBytes(32).toString('base64url')};
  const envelope=signRecord('purchase',value,this.keyId,this.privateKey);data.purchases[value.licenseId]={dealerId,claimHash:crypto.createHash('sha256').update(value.claim).digest('hex'),purchase:envelope,deviceBinding:null};return envelope;
 });}
 redeem(request){return this.transaction(data=>{
  if(!request||request.schemaVersion!==1||request.product!==PRODUCT||!/^[-a-f0-9]{36}$/.test(request.requestId)||!/^[a-f0-9]{64}$/.test(request.deviceBinding))throw new Error('Invalid activation request.');
  const purchase=validatePurchase(readRecord('purchase',request.purchase,this.publicKeys));const stock=data.purchases[purchase.licenseId];
  if(!stock||stock.dealerId!==purchase.dealerId||data.dealers[purchase.dealerId]?.active!==true||stock.claimHash!==crypto.createHash('sha256').update(purchase.claim).digest('hex'))throw new Error('Purchase is not authorized by this office.');
  if(stock.deviceBinding&&stock.deviceBinding!==request.deviceBinding)throw new Error('This perpetual purchase is already bound to another computer. Transfers and replacements are not allowed.');
  stock.deviceBinding=request.deviceBinding;
  const value={schemaVersion:1,product:PRODUCT,edition:EDITION,licenseId:purchase.licenseId,deviceBinding:request.deviceBinding,perpetual:true,transferAllowed:false,bugFixesIncluded:true,featureUpgradesIncluded:false};
  return signRecord('license',value,this.keyId,this.privateKey);
 });}
}
module.exports={Authority,atomic,initializeLedger};
