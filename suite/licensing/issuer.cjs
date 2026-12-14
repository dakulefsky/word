#!/usr/bin/env node
'use strict';
// Office tool only. Never included in a client or installer payload.
const fs=require('node:fs/promises');const path=require('node:path');const crypto=require('node:crypto');const {Authority,initializeLedger}=require('./authority.cjs');
async function read(file){const stat=await fs.stat(file);if(!stat.isFile()||stat.size>64000)throw new Error('Invalid activation request size.');return JSON.parse(await fs.readFile(file,'utf8'));}
async function writeNew(file,value){await fs.writeFile(file,JSON.stringify(value,null,2)+'\n',{mode:0o600,flag:'wx'});}
async function main(args){
 const [command,folder,...rest]=args;if(!folder)throw new Error('Usage: node issuer.cjs init|dealer|purchase|redeem DIRECTORY [ID/input.json] [output.json]');
 const directory=path.resolve(folder);const passphrase=process.env.SEFER_ISSUER_PASSPHRASE;
 if(typeof passphrase!=='string'||passphrase.length<12)throw new Error('Set SEFER_ISSUER_PASSPHRASE to a strong office-key passphrase (at least12 characters). Do not pass it on the command line.');
 if(command==='init'){
  await fs.mkdir(directory,{recursive:true,mode:0o700});if((await fs.readdir(directory)).length)throw new Error('Initialize an empty office directory; existing keys or ledger data will not be replaced.');const pair=crypto.generateKeyPairSync('ed25519');
  await fs.writeFile(path.join(directory,'office-private.pem'),pair.privateKey.export({type:'pkcs8',format:'pem',cipher:'aes-256-cbc',passphrase}),{mode:0o600,flag:'wx'});
  const keys={office:pair.publicKey.export({type:'spki',format:'pem'})};await writeNew(path.join(directory,'public-keys.json'),keys);
  await writeNew(path.join(directory,'license-policy.json'),{schemaVersion:1,edition:'suite-1',mode:'production',publicKeys:keys});
  await initializeLedger(directory);
  console.log('Office key initialized. Back up the encrypted private key and ledger securely; bundle only the public policy after approval.');return;
 }
 const privateKey=crypto.createPrivateKey({key:await fs.readFile(path.join(directory,'office-private.pem')),passphrase});const keys=await read(path.join(directory,'public-keys.json'));const authority=new Authority(directory,'office',privateKey,keys);
 if(command==='dealer'&&rest.length===1){await authority.registerDealer(rest[0]);console.log('Dealer registered.');}
 else if(command==='purchase'&&rest.length===2){const purchase=await authority.issuePurchase(rest[0]);await writeNew(rest[1],purchase);console.log('Signed purchase file written.');}
 else if(command==='export-purchase'&&rest.length===2){const purchase=await authority.transaction(data=>{const entry=data.purchases[rest[0]];if(!entry)throw new Error('Purchase not found.');return entry.purchase;});await writeNew(rest[1],purchase);console.log('Existing signed purchase file exported.');}
 else if(command==='inventory'&&rest.length===0){const rows=await authority.transaction(data=>Object.entries(data.purchases).map(([licenseId,value])=>({licenseId,dealerId:value.dealerId,bound:Boolean(value.deviceBinding)})));console.log(JSON.stringify(rows,null,2));}
 else if(command==='redeem'&&rest.length===2){const response=await authority.redeem(await read(rest[0]));await writeNew(rest[1],response);console.log('Computer-bound perpetual response written.');}
 else throw new Error('Invalid issuer command or arguments.');
}
if(require.main===module)main(process.argv.slice(2)).catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={main};
