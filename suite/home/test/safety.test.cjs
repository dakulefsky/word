const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { EventEmitter } = require('node:events');
const { isAbsoluteWindowsPath, isExecutableFile, buildAppState } = require('../registry.cjs');
const { validateDocument, launchApplication, parseSuiteRequest } = require('../handoff.cjs');
const { SettingsStore } = require('../settings.cjs');
const { registryCandidates, discoverInstallations } = require('../discovery.cjs');
const exists = { statSync: () => ({ isFile: () => true, size: 16 }) };

test('existing relative paths, drive-relative paths, device paths and alternate streams cannot be launched', () => {
  for (const file of ['relative.exe', '..\\Ktav.exe', 'C:Ktav.exe', '\\Ktav.exe', '\\\\?\\C:\\Ktav.exe', 'C:\\Ktav.exe:evil.exe', 'C:\\bad\0.exe']) {
    assert.equal(isExecutableFile(file, exists), false, file);
  }
  assert.equal(isAbsoluteWindowsPath('D:\\ספרים שלי\\sample.pdf'), true);
  assert.equal(isAbsoluteWindowsPath('\\\\server\\library\\sample.pdf'), true);
  assert.equal(isAbsoluteWindowsPath('\\\\nas.example.local\\library\\sample.pdf'), true);
  assert.equal(isAbsoluteWindowsPath('\\\\.\\pipe\\sample.exe'), false);
});
test('missing environment roots cannot detect an executable in the current directory', () => {
  assert.equal(buildAppState({}, {}, exists).some(app => app.installed), false);
});
test('document validation matches destination limits and rejects folders, unsupported types and empty files', () => {
  assert.equal(validateDocument('ktav', 'D:\\כתב\\מסמך & תוספות.docx', exists), 'D:\\כתב\\מסמך & תוספות.docx');
  for (const [app, file] of [['ktav','C:\\file.pdf'],['otzar-seforim','C:\\file.html'],['shiur-player','C:\\file.txt'],['ktav','--inspect.txt']]) assert.throws(() => validateDocument(app,file,exists));
  for (const info of [{isFile:()=>false,size:1},{isFile:()=>true,size:0},{isFile:()=>true,size:101*1024*1024}]) assert.throws(() => validateDocument('ktav','C:\\doc.ktav',{statSync:()=>info}));
});
test('detached launch passes a Hebrew/metacharacter path as exactly one argument without a shell', async () => {
  const calls=[];const file='D:\\ספרים & notes\\מסמך.docx';
  await launchApplication('ktav','C:\\Apps\\Ktav.exe',[file],(exe,args,options)=>{
    const child=new EventEmitter();child.unref=()=>calls.push('unref');calls.push({exe,args,options});queueMicrotask(()=>child.emit('spawn'));return child;
  },exists);
  assert.deepEqual(calls[0].args,[file]);assert.equal(calls[0].options.shell,false);assert.equal(calls[0].options.windowsHide,false);assert.equal(calls[0].options.detached,true);assert.equal(calls[1],'unref');
  await assert.rejects(launchApplication('ktav','C:\\Apps\\Ktav.exe',['C:\\a.txt','--inspect'],()=>{},exists));
});
test('spawn failures propagate without reporting a successful launch', async()=>{
 await assert.rejects(launchApplication('ktav','C:\\Apps\\Ktav.exe',[],()=>{const child=new EventEmitter();queueMicrotask(()=>child.emit('error',new Error('denied')));return child;},exists),/denied/);
});
test('protocol permits only home or one known app ID, never arbitrary commands or document paths',()=>{
 assert.deepEqual(parseSuiteRequest('sefer-suite://launch?app=ktav'),{action:'launch',appId:'ktav'});
 assert.deepEqual(parseSuiteRequest('sefer-suite://home'),{action:'home'});
 for(const value of ['https://launch?app=ktav','sefer-suite://launch?app=cmd','sefer-suite://launch?app=ktav&file=C:/x','sefer-suite://launch?app=ktav&app=ktav','sefer-suite://home/x','sefer-suite://user@home','sefer-suite://home#x']) assert.equal(parseSuiteRequest(value),null,value);
});
test('concurrent setting changes survive together and failed writes do not change committed state',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'suite-config-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));const file=path.join(dir,'suite.json');const store=new SettingsStore(file);await store.load();
 await Promise.all([store.update(c=>{c.language='he';}),store.update(c=>{c.theme='dark';}),store.update(c=>{c.appPaths.ktav='C:\\Apps\\Ktav.exe';})]);
 assert.equal(JSON.parse(await fs.readFile(file,'utf8')).language,'he');assert.equal(store.snapshot().theme,'dark');
 const failing=new SettingsStore(file,{...fs,rename:async()=>{throw new Error('disk denied');}});await failing.load();await assert.rejects(failing.update(c=>{c.language='en';}),/disk denied/);assert.equal(failing.snapshot().language,'he');
});
test('corrupt settings are retained and newer schema is not overwritten',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'suite-recovery-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));const file=path.join(dir,'suite.json');await fs.writeFile(file,'{corrupt');const store=new SettingsStore(file);await store.load();const backup=(await fs.readdir(dir)).find(n=>n.includes('.recovery-'));assert.equal(await fs.readFile(path.join(dir,backup),'utf8'),'{corrupt');
 await fs.writeFile(file,JSON.stringify({schemaVersion:2}));await assert.rejects(new SettingsStore(file).load(),/newer/);assert.deepEqual(JSON.parse(await fs.readFile(file,'utf8')),{schemaVersion:2});
});
test('registry discovery handles quoted custom paths but cannot inject command arguments',()=>{
 const rows=[{name:'Ktav',location:'D:\\כלים\\Ktav'},{name:'Otzar Seforim',icon:'"D:\\Apps\\Otzar Seforim.exe",0'},{name:'Shiur Player',icon:'C:\\evil.exe --inspect'},{name:'Other',location:'C:\\Other'}];
 const found=registryCandidates(rows);assert.deepEqual(found.ktav,['D:\\כלים\\Ktav\\Ktav.exe']);assert.deepEqual(found['otzar-seforim'],['D:\\Apps\\Otzar Seforim.exe']);assert.deepEqual(found['shiur-player'],[]);
});
test('damaged install record and denied registry access retain safe fallback',async()=>{
 assert.deepEqual(await discoverInstallations('/missing/record.json',{platform:'win32',execFile:async()=>{throw new Error('denied');}}),{});
});

test('installed version belongs to the selected executable, not a stale or conflicting registry row',()=>{
 const {registryVersion}=require('../discovery.cjs');
 const rows=[{name:'Ktav',location:'C:\\Old',version:'9.0.0'},{name:'Ktav 2.3.4',location:'D:\\Current',version:'2.3.4'}];
 assert.equal(registryVersion(rows,'ktav','d:\\current\\KTAV.exe'),'2.3.4');
 assert.equal(registryVersion(rows,'ktav','E:\\Unknown\\Ktav.exe'),null);
 assert.equal(registryVersion([...rows,{name:'Ktav',location:'D:\\Current',version:'8.0.0'}],'ktav','D:\\Current\\Ktav.exe'),null);
});

test('NSIS versioned display names support custom installation paths without accepting appended commands',()=>{
 const {registryVersion,REGISTRY_QUERY}=require('../discovery.cjs');
 const rows=[{name:'Otzar Seforim 1.3.7',icon:'"D:\\ספרים\\Otzar Seforim.exe",0',version:'1.3.7'},{name:'Ktav 2.3.4 --inspect',location:'C:\\Rejected',version:'2.3.4'}];
 assert.deepEqual(registryCandidates(rows)['otzar-seforim'],['D:\\ספרים\\Otzar Seforim.exe']);
 assert.equal(registryVersion(rows,'otzar-seforim','D:\\ספרים\\Otzar Seforim.exe'),'1.3.7');assert.equal(registryCandidates(rows).ktav,undefined);
 assert.deepEqual(registryCandidates([{name:'Ktav 2.3.4',icon:'C:\\Users\\Cohen, David\\Ktav.exe,-1'}]).ktav,['C:\\Users\\Cohen, David\\Ktav.exe']);
 assert.ok(REGISTRY_QUERY.includes("DisplayName -match '^(Ktav"));
});
test('structurally damaged JSON settings retain their exact bytes before an explicit change',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'suite-shape-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 for(const [index,raw] of ['null','[]','{"schemaVersion":1,"appPaths":["C:\\\\Recovered.exe"]}'].entries()){
  const file=path.join(dir,'settings-'+index+'.json');await fs.writeFile(file,raw);
  const store=new SettingsStore(file);await store.load();await store.update(c=>{c.language='he';});
  const backups=(await fs.readdir(dir)).filter(name=>name.startsWith(path.basename(file)+'.recovery-'));
  assert.equal(backups.length,1);assert.equal(await fs.readFile(path.join(dir,backups[0]),'utf8'),raw);
  assert.equal(JSON.parse(await fs.readFile(file,'utf8')).language,'he');
 }
});
test('repeated recovery in the same clock tick never replaces an earlier backup',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'suite-backups-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const file=path.join(dir,'suite.json');const now=Date.now;
 try {
  Date.now=()=>123456789;
  for(const raw of ['{first damaged','{second damaged']){await fs.writeFile(file,raw);await new SettingsStore(file).load();}
 }finally{Date.now=now;}
 const recovered=await Promise.all((await fs.readdir(dir)).filter(name=>name.includes('.recovery-')).map(name=>fs.readFile(path.join(dir,name),'utf8')));
 assert.deepEqual(recovered.sort(),['{first damaged','{second damaged']);
});
