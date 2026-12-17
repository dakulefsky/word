'use strict';
const crypto=require('node:crypto');
const PRODUCT='sefer-suite';const EDITION='suite-1';
function canonical(value){if(Array.isArray(value))return value.map(canonical);if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));return value;}
function bytes(value){return Buffer.from(JSON.stringify(canonical(value)));}
function signRecord(kind,value,keyId,privateKey){const data=bytes(value);return {schemaVersion:1,keyId,payload:data.toString('base64url'),signature:crypto.sign(null,Buffer.concat([Buffer.from('sefer-suite/'+kind+'/v1\0'),data]),privateKey).toString('base64url')};}
function readRecord(kind,envelope,keys){
 if(!envelope||envelope.schemaVersion!==1||typeof envelope.payload!=='string'||envelope.payload.length>64000||typeof envelope.signature!=='string'||typeof envelope.keyId!=='string'||!Object.hasOwn(keys,envelope.keyId))throw new Error('Unrecognized activation file or signing authority.');
 const key=crypto.createPublicKey(keys[envelope.keyId]);const data=Buffer.from(envelope.payload,'base64url');
 if(key.asymmetricKeyType!=='ed25519'||!crypto.verify(null,Buffer.concat([Buffer.from('sefer-suite/'+kind+'/v1\0'),data]),key,Buffer.from(envelope.signature,'base64url')))throw new Error('Activation signature is invalid.');
 const value=JSON.parse(data.toString('utf8'));if(!bytes(value).equals(data))throw new Error('Non-canonical activation record.');return value;
}
function validId(value){return typeof value==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9-]{7,79}$/.test(value);}
function validatePurchase(value){
 if(!value||value.schemaVersion!==1||value.product!==PRODUCT||value.edition!==EDITION||!validId(value.licenseId)||!validId(value.dealerId)||!/^[-_a-zA-Z0-9]{43}$/.test(value.claim))throw new Error('Invalid purchase record.');
 return value;
}
function makeRequest(purchase,keys,deviceBinding){
 validatePurchase(readRecord('purchase',purchase,keys));if(!/^[a-f0-9]{64}$/.test(deviceBinding))throw new Error('Invalid computer binding.');
 return {schemaVersion:1,product:PRODUCT,requestId:crypto.randomUUID(),deviceBinding,purchase};
}
function verifyLicense(envelope,keys,deviceBinding){
 const value=readRecord('license',envelope,keys);
 if(!value||value.schemaVersion!==1||value.product!==PRODUCT||value.edition!==EDITION||!validId(value.licenseId)||value.deviceBinding!==deviceBinding||!/^[a-f0-9]{64}$/.test(value.deviceBinding)||value.perpetual!==true||value.transferAllowed!==false||value.bugFixesIncluded!==true||value.featureUpgradesIncluded!==false||Object.hasOwn(value,'expiresAt'))throw new Error('This license is not valid for this computer or Suite edition.');
 return value;
}
function deviceDigest(uuid,serial=''){
 const id=String(uuid||'').trim().toUpperCase();
 const generic=['03000200-0400-0500-0006-000700080009','00020003-0004-0005-0006-000700080009'];
 if(generic.includes(id)||!/^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/.test(id)||/^(0{8}-0{4}-0{4}-0{4}-0{12}|F{8}-F{4}-F{4}-F{4}-F{12})$/.test(id))throw new Error('This computer does not provide a supported stable device identifier.');
 let board=String(serial||'').trim().toUpperCase();if(/^(DEFAULT STRING|TO BE FILLED BY O\.E\.M\.|NONE|UNKNOWN|0*)$/.test(board))board='';
 return crypto.createHash('sha256').update('sefer-suite/device/v1\0'+id+'\0'+board).digest('hex');
}
module.exports={PRODUCT,EDITION,bytes,signRecord,readRecord,validatePurchase,makeRequest,verifyLicense,deviceDigest};
