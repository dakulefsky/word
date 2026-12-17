'use strict';
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const fsp=require('node:fs/promises');const path=require('node:path');const os=require('node:os');const vm=require('node:vm');const {EventEmitter}=require('node:events');const {createRequire}=require('node:module');
async function fixture(t,appId='ktav'){
 const root=await fsp.mkdtemp(path.join(os.tmpdir(),'suite-protocol-'));t.after(()=>fsp.rm(root,{recursive:true,force:true}));
 const instances=[],launches=[],dialogs=[];let ready;const app=new EventEmitter();Object.assign(app,{setName(){},setAppUserModelId(){},getPath:()=>root,getVersion:()=> '0.2.0',requestSingleInstanceLock:()=>true,quit(){},isPackaged:false,whenReady:()=>new Promise(resolve=>{ready=resolve;})});
 class Window extends EventEmitter{
  constructor(options){super();this.shows=options.show?1:0;this.focuses=0;this.loading=true;this.webContents=new EventEmitter();Object.assign(this.webContents,{mainFrame:{},setWindowOpenHandler(){},isLoading:()=>this.loading,send(){}});instances.push(this);}
  static getAllWindows(){return instances;}removeMenu(){}isDestroyed(){return false;}isMinimized(){return false;}show(){this.shows++;}focus(){this.focuses++;}
  loadFile(){setImmediate(()=>{this.loading=false;this.webContents.emit('did-finish-load');this.emit('ready-to-show');});}
 }
 const file=path.resolve(__dirname,'../main.cjs');const actual=createRequire(file);const realChild=actual('node:child_process');
 const fileSystem={...fs,statSync:file=>path.win32.normalize(file)===path.win32.normalize('C:/Test/Programs/Ktav/Ktav.exe')?{isFile:()=>true}:fs.statSync(file)};
 const context=vm.createContext({__dirname:path.dirname(file),console,Buffer,setTimeout,clearTimeout,setImmediate,process:{argv:['Suite.exe','sefer-suite://launch?app='+appId],env:{LOCALAPPDATA:'C:/Test'},execPath:'C:/Suite/Sefer Suite.exe',platform:'win32'},require:name=>{
  if(name==='electron')return {app,BrowserWindow:Window,ipcMain:{handle(){}},dialog:{showMessageBox:async(...args)=>{dialogs.push(args);return {response:0};}}};
  if(name==='./discovery.cjs'){const discovery=actual(name);return {...discovery,discoverInstallations:file=>discovery.discoverInstallations(file,{platform:'linux'})};}
  if(name==='node:fs')return fileSystem;
  if(name==='./handoff.cjs'){const handoff=actual(name);return {...handoff,launchApplication:(...args)=>handoff.launchApplication(...args,fileSystem)};}
  if(name==='node:child_process')return {...realChild,spawn:(...args)=>{launches.push(args);const child=new EventEmitter();child.unref=()=>{};setImmediate(()=>child.emit('spawn'));return child;}};
  return actual(name);
 }});
 vm.runInContext(await fsp.readFile(file,'utf8'),context,{filename:file});
 const settle=async condition=>{const deadline=Date.now()+3000;while(!condition()){if(Date.now()>deadline)throw new Error('Protocol startup did not finish: '+JSON.stringify(dialogs));await new Promise(resolve=>setTimeout(resolve,10));}await new Promise(resolve=>setImmediate(resolve));};
 return {context,instances,launches,dialogs,ready:()=>ready(),settle};
}
test('direct switches launch the selected app while keeping Home hidden; explicit Home opens it',async t=>{
 const f=await fixture(t);f.ready();await f.settle(()=>f.launches.length===1);
 assert.equal(f.instances.length,1);assert.equal(f.instances[0].shows,0);assert.equal(f.dialogs.length,0);
 await vm.runInContext("handleSuiteRequest(['sefer-suite://home'])",f.context);
 assert.ok(f.instances[0].shows>0);assert.equal(f.launches.length,1);
});
test('opening Home during a switch startup is queued rather than lost',async t=>{
 const f=await fixture(t);await vm.runInContext("handleSuiteRequest(['Suite.exe'])",f.context);f.ready();await f.settle(()=>f.launches.length===1);
 assert.ok(f.instances[0].shows>0);assert.equal(f.dialogs.length,0);
});
test('a missing target opens Home for help without launching an unrelated app',async t=>{
 const f=await fixture(t,'otzar-seforim');f.ready();await f.settle(()=>f.dialogs.length===1);
 assert.equal(f.launches.length,0);assert.ok(f.instances[0].shows>0);assert.match(f.dialogs[0][1].message,/application is unavailable/);
});
