const fs=require('node:fs');const path=require('node:path');const os=require('node:os');const {spawnSync}=require('node:child_process');
if(process.platform!=='win32')throw new Error('This test requires the actual Windows build.');
const root=path.resolve(__dirname,'..');const document=path.join(os.tmpdir(),'Ktav suite ספר & notes '+process.pid+'.txt');
try {
 fs.writeFileSync(document,'SUITE_HANDOFF_שלום\n','utf8');
 const result=spawnSync(path.join(root,'release/win-unpacked/Ktav.exe'),['--suite-smoke-test',document],{encoding:'utf8',timeout:60000});
 if(result.stdout)process.stdout.write(result.stdout);if(result.stderr)process.stderr.write(result.stderr);
 if(result.error)throw result.error;if(result.status!==0)throw new Error('Ktav Windows handoff smoke failed: '+result.status);
 if(result.pid)fs.rmSync(path.join(os.tmpdir(),'Ktav-SuiteSmoke-'+result.pid),{recursive:true,force:true});
}finally{fs.rmSync(document,{force:true});}
