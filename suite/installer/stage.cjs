'use strict';
const fs=require('node:fs/promises');const path=require('node:path');const crypto=require('node:crypto');const {hashFile}=require('./runtime/engine.cjs');
async function find(root,name){for(const entry of await fs.readdir(root,{withFileTypes:true})){const file=path.join(root,entry.name);if(entry.isDirectory()){const found=await find(file,name);if(found)return found;}else if(entry.name===name)return file;}return null;}
async function stage(input,cohortFile){
 for(const file of ['registry.cjs','discovery.cjs']) await fs.copyFile(path.join(__dirname,'../home',file),path.join(__dirname,'runtime',file));
 const cohort=JSON.parse(await fs.readFile(cohortFile,'utf8'));const target=path.join(__dirname,'staged');await fs.mkdir(target,{recursive:true});const applications=[];const sources=[];
 async function copy(name){const from=await find(input,name);if(!from)throw new Error('Candidate artifact missing: '+name);const to=path.join(target,name);await fs.copyFile(from,to);return {file:name,bytes:(await fs.stat(to)).size,sha256:await hashFile(to)};}
 for(const app of cohort.applications){if(app.commit==='self')app.commit=process.env.KTAV_SOURCE_SHA || process.env.GITHUB_SHA;if(!/^[a-f0-9]{40}$/.test(app.commit))throw new Error('Missing immutable component source revision.');applications.push({...await copy(app.file),id:app.id,version:app.version,commit:app.commit});}
 for(const name of cohort.sourceArchives)sources.push(await copy(name));
 const manifest={schemaVersion:1,arch:'x64',suiteVersion:cohort.suiteVersion,mode:'unsigned-review-candidate',applications,sources};
 const {publicKey,privateKey}=crypto.generateKeyPairSync('ed25519');const payload=Buffer.from(JSON.stringify(manifest));
 await fs.writeFile(path.join(target,'manifest.json'),JSON.stringify({schemaVersion:1,payload:payload.toString('base64url'),signature:crypto.sign(null,payload,privateKey).toString('base64url')},null,2));
 await fs.writeFile(path.join(__dirname,'runtime/trust.cjs'),"module.exports="+JSON.stringify(publicKey.export({type:'spki',format:'pem'}))+";\n");
 await fs.writeFile(path.join(target,'candidate-inventory.json'),JSON.stringify(manifest,null,2)+'\n');
 console.log('Staged exact candidate payloads and corresponding sources; ephemeral signing key discarded. Candidate is not Authenticode-signed or production licensed.');
}
if(require.main===module)stage(process.argv[2],process.argv[3]).catch(e=>{console.error(e);process.exitCode=1;});
