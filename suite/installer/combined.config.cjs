const path=require('node:path');
const base=require('../home/package.json').build;
module.exports={
 ...base,
 directories:{output:'release-complete'},
 extraResources:[...(base.extraResources || []),
  {from:path.join(__dirname,'runtime'),to:'suite-installer'},
  {from:path.join(__dirname,'staged'),to:'suite-payloads'},
 ],
 nsis:{...base.nsis,include:path.join(__dirname,'components.nsh'),oneClick:false,perMachine:false,allowElevation:false,allowToChangeInstallationDirectory:true,deleteAppDataOnUninstall:false,runAfterFinish:false,installerLanguages:['en_US','he_IL']},
 win:{...base.win,artifactName:'Sefer-Suite-Complete-${version}-candidate.${ext}'},
};
