'use strict';
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const {promisify}=require('node:util');
const execFile=promisify(require('node:child_process').execFile);
const {parseComponents,verifyManifest,installComponents,atomicJson}=require('./engine.cjs');
const {APP_DEFINITIONS,isExecutableFile}=require('./registry.cjs');
const {registryCandidates}=require('./discovery.cjs');
async function powershell(script) {
 const prefix="[Console]::OutputEncoding=New-Object System.Text.UTF8Encoding $false; $OutputEncoding=[Console]::OutputEncoding; ";
 const {stdout}=await execFile('powershell.exe',['-NoProfile','-NonInteractive','-Command',prefix+script],{encoding:'utf8',windowsHide:true,timeout:15000,maxBuffer:256*1024});
 return JSON.parse(stdout.replace(/^\uFEFF/,''));
}
async function detect() {
 const rows=await powershell("$r=@();foreach($h in @('HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall','HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall','HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall')) {Get-ChildItem -LiteralPath $h -ErrorAction SilentlyContinue | ForEach-Object {$v=Get-ItemProperty -LiteralPath $_.PSPath -ErrorAction SilentlyContinue;if($v.DisplayName -in @('Ktav','Ktav (כתב)','Otzar Seforim','ShiurPlayer','Shiur Player')) {$r+=@{name=$v.DisplayName;location=$v.InstallLocation;icon=$v.DisplayIcon;version=$v.DisplayVersion}}}};ConvertTo-Json -InputObject @($r) -Compress");
 const candidates=registryCandidates(rows);const result={};
 for(const app of APP_DEFINITIONS) {
  const executablePath=[...(candidates[app.id]||[]),...app.candidates(process.env)].find(p=>isExecutableFile(p));
  if(!executablePath)continue;
  let version;
  if(app.id==='shiur-player') {try{version=JSON.parse(await fsp.readFile(path.join(path.dirname(executablePath),'active.json'),'utf8')).version;}catch{}}
  else {const row=rows.find(r=>r.name===app.name || app.id==='ktav'&&r.name==='Ktav (כתב)');version=row?.version;}
  if(typeof version!=='string' || !/^\d+\.\d+\.\d+$/.test(version))version=null;
  result[app.id]={id:app.id,version,executablePath};
 }
 return result;
}
async function main() {
 if(process.platform!=='win32')throw new Error('The component installer requires Windows.');
 if(process.argv.length!==4 || !process.argv[2].startsWith('--components=') || !process.argv[3].startsWith('--record='))throw new Error('Invalid installer arguments.');
 const selected=parseComponents(process.argv[2].slice('--components='.length));
 const recordFile=process.argv[3].slice('--record='.length);
 if(path.resolve(recordFile)!==path.resolve(__dirname,'../../suite-installation.json'))throw new Error('Installation record must stay in the Suite installation directory.');
 const payloadRoot=path.resolve(__dirname,'../suite-payloads');
 const envelope=JSON.parse(await fsp.readFile(path.join(payloadRoot,'manifest.json'),'utf8'));
 const publicKey=require('./trust.cjs');
 const manifest=verifyManifest(envelope,publicKey);
 const running=await powershell("$r=@(Get-Process -Name 'Ktav','Otzar Seforim','Shiur Player' -ErrorAction SilentlyContinue | Select-Object -ExpandProperty ProcessName);ConvertTo-Json -InputObject @($r) -Compress");
 const processNames={ktav:'Ktav','otzar-seforim':'Otzar Seforim','shiur-player':'Shiur Player'};
 const childEnv={...process.env};delete childEnv.ELECTRON_RUN_AS_NODE;
 await installComponents({manifest,selected,payloadRoot,recordFile,detect,isRunning:async id=>running.includes(processNames[id]),run:async(file,args)=>{await execFile(file,args,{windowsHide:true,timeout:15*60*1000,maxBuffer:1024*1024,env:childEnv});}});
}
if(require.main===module)main().catch(async error=>{
 const location=path.join(process.env.LOCALAPPDATA || require('node:os').tmpdir(),'SeferSuite','last-install-error.json');
 await atomicJson(location,{at:new Date().toISOString(),message:error.message}).catch(()=>{});console.error(error.message);process.exitCode=1;
});
module.exports={detect};
