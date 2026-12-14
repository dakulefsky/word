const test=require('node:test');const assert=require('node:assert/strict');const crypto=require('node:crypto');const fs=require('node:fs/promises');const path=require('node:path');const os=require('node:os');
const {getDeviceBinding,LicenseManager}=require('../../home/licensing.cjs');const {Authority,initializeLedger}=require('../authority.cjs');
test('owned Windows machine completes offline activation and restart with its real device binding',{skip:process.platform!=='win32'||process.env.SEFER_TEST_DEVICE_BINDING!=='1'},async t=>{
 const first=await getDeviceBinding();const second=await getDeviceBinding();assert.match(first,/^[a-f0-9]{64}$/);assert.equal(first,second);
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'suite-real-device-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const pair=crypto.generateKeyPairSync('ed25519');const keys={office:pair.publicKey.export({type:'spki',format:'pem'})};
 const authority=new Authority(path.join(root,'office'),'office',pair.privateKey,keys);await initializeLedger(authority.directory);await authority.registerDealer('dealer-001');const purchase=await authority.issuePurchase('dealer-001');
 const policy={schemaVersion:1,edition:'suite-1',mode:'production',publicKeys:keys};const client=new LicenseManager(path.join(root,'client'),policy);
 const request=await client.request(purchase,true);assert.equal(request.deviceBinding,first);const response=await authority.redeem(request);await client.activate(response,true);assert.equal(client.permitted(),true);
 const restarted=new LicenseManager(path.join(root,'client'),policy);await restarted.load();assert.equal(restarted.permitted(),true);
});
