'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm');
const {sandbox:s,document,storage}=require('./full-app-smoke.test.js');
const run=code=>vm.runInContext(code,s);
const clone=value=>JSON.parse(JSON.stringify(value));
const SK='bt_e_v4',DP='bt_user_datapoints_v1',DD='bt_dd_methods',REQ='bt_bank_reqs',TC='bt_tc_archive_v1',PHONE='bt_phone_book_v1',COMM='bt_community_datapoints_v1',PROFILE='bt_profile_events_v1',BK='bt_last_backup';
const owner={id:'SYN-BACKUP',bank:'Synthetic Integrity Bank',accountType:'personal',bonus:125.5,opened:'2025-01-02',bonusRecd:'2025-04-01',reqMet:'',closed:'2025-04-03',unknown:null,previousCycles:[{opened:'2024-01-01',bonus:50,bonusRecd:'2024-04-01'}]};
const legacy={id:'legacy-point',bank:owner.bank,method:'Payroll',notes:'Exact old report',date:'2025-04-01',entryId:owner.id};
run('entries='+JSON.stringify([owner])+';localStorage.setItem(SK,JSON.stringify(entries));');
storage.delete(DP);storage.set(DD,JSON.stringify([legacy]));
storage.set(REQ,JSON.stringify({bank:{bank:owner.bank,promoCodeText:'SYNTHETIC'}}));
storage.set(TC,JSON.stringify({bank:{current:{entryId:owner.id,tcSourceRaw:'Synthetic terms'},versions:[{entryId:owner.id,tcSourceRaw:'Earlier terms'}]}}));
storage.set(PHONE,JSON.stringify([[owner.bank,'synthetic personal','synthetic business']]));
storage.set(COMM,JSON.stringify([{id:'community-point',bank:owner.bank,method:'Test deposit',note:'Exact report',link:'https://example.test'}]));
storage.set(PROFILE,JSON.stringify([{id:'prior-event',bank:owner.bank,type:'payment',date:'2024-04-01'}]));
storage.set('bonus-ai-auth','SYNTHETIC-AUTH');
storage.set('bt_tax_estimate_profile_v1','SYNTHETIC-TAX');
storage.set('bt_tc_learning_inbox_v320','SYNTHETIC-RETIRED');
storage.set('unrelated_site_key','SYNTHETIC-UNRELATED');
const oldGet=s.localStorage.getItem,original=JSON.stringify([...storage]);
const source=s.buildPortableBackupPayload();
assert.equal(source.schemaVersion,'v12-backup-integrity');
assert.equal(JSON.stringify([...storage]),original,'Export may not migrate legacy DD or change any stored key');
assert.equal(storage.has(DP),false,'No loader-created personal datapoint storage');
assert.deepEqual(clone(source.entries),[owner]);
assert.deepEqual(clone(source.userDatapoints),[legacy]);
assert.deepEqual(clone(source.ddMethods),[legacy]);
assert.deepEqual(clone(source.profileEvents),JSON.parse(storage.get(PROFILE)));
assert.equal(source.storageSnapshot['bonus-ai-auth'],undefined);
assert.equal(source.storageSnapshot['bt_tax_estimate_profile_v1'],undefined);
assert.equal(source.storageSnapshot['bt_tc_learning_inbox_v320'],undefined);
assert.equal(source.storageSnapshot['unrelated_site_key'],undefined);
const legacyHelper=s.btFullBackupMakePayload('test');
assert(!JSON.stringify(legacyHelper).includes('SYNTHETIC-AUTH'));
assert(!JSON.stringify(legacyHelper).includes('SYNTHETIC-TAX'));
assert(!JSON.stringify(legacyHelper).includes('SYNTHETIC-RETIRED'));
assert(!JSON.stringify(legacyHelper).includes('SYNTHETIC-UNRELATED'));
assert.deepEqual(clone(s.stagePortableRestore(source).entries),[owner]);
assert.equal(s.stagePortableRestore(source).writes[PROFILE],storage.get(PROFILE));
assert.equal(s.BTICloudBackup.verifyPayload(source).accounts,1);
assert.equal(JSON.stringify([...storage]),original,'File verification must also be read-only');
run('entries[0].notes="Unsaved synthetic display change"');
assert.equal(s.buildPortableBackupPayload().entries[0].notes,undefined,'Backup is from saved device data, not unsaved UI projection');
run('entries=JSON.parse(localStorage.getItem(SK));');
function changed(fn){const copy=clone(source);fn(copy);return copy;}
const badFiles=[
 ['missing declared key',changed(x=>delete x.storageSnapshot[TC]),/manifest/],
 ['missing manifest',changed(x=>delete x.manifest),/manifest/],
 ['missing backup type',changed(x=>delete x.backupType),/manifest/],
 ['missing full inclusion flag',changed(x=>delete x.manifest.includesStorageSnapshot),/manifest/],
 ['undeclared raw key',changed(x=>x.storageSnapshot.extra='oops'),/manifest/],
 ['duplicate manifest key',changed(x=>x.manifest.storageKeys.push(SK)),/manifest/],
 ['missing accounts',changed(x=>{delete x.storageSnapshot[SK];x.manifest.storageKeys=x.manifest.storageKeys.filter(k=>k!==SK)}),/manifest/],
 ['wrong archive shape',changed(x=>{x.storageSnapshot[TC]='broken';x.termsArchive='broken'}),/invalid saved terms archive/],
 ['wrong requirements nested value',changed(x=>{x.storageSnapshot[REQ].bank='broken';x.bankReqs=clone(x.storageSnapshot[REQ])}),/invalid saved bank requirements/],
 ['wrong datapoint shape',changed(x=>{x.storageSnapshot[DD]={bad:true};x.ddMethods={bad:true}}),/invalid saved direct-deposit methods/],
 ['contradictory account copies',changed(x=>x.entries[0].bonus=999),/account copies do not match/],
 ['contradictory phone copy',changed(x=>x.phoneBook[0][1]='changed'),/logical copies/],
 ['contradictory archive copy',changed(x=>x.termsArchive.bank.current.tcSourceRaw='changed'),/logical copies/],
 ['contradictory DD copy',changed(x=>x.ddMethods[0].method='Other'),/logical copies/],
 ['count mismatch',changed(x=>x.entryCount=4),/counts/]
];
for(const [label,file,pattern] of badFiles){
 assert.throws(()=>s.stagePortableRestore(file),pattern,label);
 assert.throws(()=>s.BTICloudBackup.verifyPayload(file),pattern,label);
 assert.equal(JSON.stringify([...storage]),original,label+' modified data');
}
const withUnknown=changed(x=>{
 for(const key of ['bt_tc_learning_inbox_v320','future_storage_key','bonus-ai-auth','bt_tax_estimate_profile_v1']){x.storageSnapshot[key]='SYNTHETIC-HISTORICAL';x.manifest.storageKeys.push(key);}
});
const plan=s.stagePortableRestore(withUnknown);
for(const key of ['bt_tc_learning_inbox_v320','future_storage_key','bonus-ai-auth','bt_tax_estimate_profile_v1'])assert(!Object.hasOwn(plan.writes,key),'Unknown or private key cannot be restored');
const v11=changed(x=>{
 x.schemaVersion='v11-backup-restore-hardened';
 x.userDatapoints=[{...legacy,note:legacy.notes,createdAt:legacy.date,updatedAt:legacy.date,lastConfirmedAt:legacy.date,source:'personal-record',confirmedByUser:false,outcome:'unknown',eventDate:'',cycleOpened:'',confirmedAt:'',product:'',accountType:''}];
 x.ddMethods=[{...x.userDatapoints[0],bonus:0,date:legacy.date}];
 x.communityDatapoints=[{...x.communityDatapoints[0],result:x.communityDatapoints[0].note,outcome:'unknown'}];
 x.phoneBook=x.phoneBook.map(v=>({bank:v[0],personal:v[1],business:v[2],custom:false}));
 x.profileEvents=[];x.profileEventCount=0; // retired v11 display projection
 x.storageSnapshot.bt_tc_learning_inbox_v320='old retired data';x.manifest.storageKeys.push('bt_tc_learning_inbox_v320');
});
assert.equal(s.stagePortableRestore(v11).writes[PROFILE],storage.get(PROFILE),'Historical activity survives v11 retired display');
assert.equal(s.BTICloudBackup.verifyPayload(v11).accounts,1);
const conflict=clone(v11);conflict.userDatapoints[0].note='Wrong factual note';
assert.throws(()=>s.stagePortableRestore(conflict),/logical copies/);
const v10=clone(v11);v10.schemaVersion='v10-no-profile';delete v10.manifest.includesStorageSnapshot;delete v10.manifest.includesProfileEvents;delete v10.manifest.includesProfileHistory;delete v10.profileEvents;delete v10.profileEventCount;
delete v10.manifest.includesOfferHistory;delete v10.offerHistory;delete v10.offerHistoryCount;delete v10.manifest.includesTermsArchive;delete v10.termsArchive;
assert.deepEqual(clone(s.stagePortableRestore(v10).entries),[owner],'Legacy v10 lacks inclusion flag by design');
assert.equal(s.stagePortableRestore(v10).writes[TC],storage.get(TC));
assert.equal(s.BTICloudBackup.verifyPayload(v10).accounts,1);
assert(!Object.hasOwn(s.stagePortableRestore(v10).writes,'bt_tc_learning_inbox_v320'));
assert.throws(()=>s.stagePortableRestore({entries:[owner],userDatapoints:'broken'}),/invalid saved personal datapoints/);
assert.equal(JSON.stringify([...storage]),original,'Preflight cannot write any stored keys');

(async()=>{
 // Simulated inaccessible storage must never deliver a partial backup or
 // mark a fresh backup date, even if the other keys are readable.
 const originalDeliver=s.deliverBackupFile;let deliveries=0;
 s.deliverBackupFile=async()=>{deliveries++;return'downloaded'};
 s.localStorage.getItem=key=>{if(key===TC)throw Error('Synthetic read failure');return oldGet(key)};
 try{
  assert.throws(()=>s.buildPortableBackupPayload(),/could not be read/);
  assert.throws(()=>s.btFullBackupMakePayload('test'),/could not be read/);
  await assert.rejects(s.exportBackup(),/could not be read/);
  assert.equal(deliveries,0);assert.equal(s.BTICloudBackup.status().verificationUnavailable,true);
 }finally{s.localStorage.getItem=oldGet;s.deliverBackupFile=originalDeliver}
 assert.equal(JSON.stringify([...storage]),original,'Failed export leaves every key, including last backup, unchanged');
 storage.set(TC,'{corrupt');
 try{await assert.rejects(s.exportBackup(),/invalid saved terms archive/)}finally{storage.set(TC,JSON.parse(original).find(([key])=>key===TC)[1])}
 assert.equal(JSON.stringify([...storage]),original,'Corrupt storage does not get repaired or replaced by export');

 const oldCreate=document.createElement.bind(document),oldReader=s.FileReader,oldConfirm=s.btConfirmDialog,oldExport=s.exportBackup,oldCloud=s.btCloudBeforeDestructive,oldApply=s.applyPortableRestore,oldAlert=s.alert;
 let confirms=0,exports=0,cloud=0,restores=0;const alerts=[];
 let contents=JSON.stringify(badFiles[0][1]);
 document.createElement=tag=>String(tag).toLowerCase()!=='input'?oldCreate(tag):{click(){this.onchange?.({target:{files:[{contents}]}})}};
 s.FileReader=class{readAsText(f){this.onload?.({target:{result:f.contents}})}};
 s.btConfirmDialog=async()=>{confirms++;return true};
 s.exportBackup=async()=>{exports++;return{mode:'downloaded'}};
 s.btCloudBeforeDestructive=async()=>{cloud++};
 s.applyPortableRestore=()=>{restores++};
 s.alert=msg=>alerts.push(String(msg));
 try{
  for(const [,file] of badFiles){contents=JSON.stringify(file);s.importBackup();await new Promise(r=>setTimeout(r,8))}
  assert.equal(confirms,0);assert.equal(exports,0);assert.equal(cloud,0);assert.equal(restores,0);
  assert(alerts.every(x=>/Existing data was not changed/.test(x)));
  assert.equal(JSON.stringify([...storage]),original,'Invalid files must abort before confirmation, safety export and any writes');
  contents=JSON.stringify(source);s.importBackup();await new Promise(r=>setTimeout(r,15));
  assert.equal(confirms,1);assert.equal(exports,1);assert.equal(cloud,1);assert.equal(restores,1);
 }finally{document.createElement=oldCreate;s.FileReader=oldReader;s.btConfirmDialog=oldConfirm;s.exportBackup=oldExport;s.btCloudBeforeDestructive=oldCloud;s.applyPortableRestore=oldApply;s.alert=oldAlert}
 // Actual transaction failure after a valid preflight must roll back exact
 // original financial records and keep private/unrelated keys out of writes.
 const replacement=clone(source);replacement.entries[0].notes='Replacement';replacement.storageSnapshot[SK]=clone(replacement.entries);
 const oldSet=s.localStorage.setItem;let failed=false;
 s.localStorage.setItem=(key,value)=>{if(key===REQ&&!failed){failed=true;throw Error('Synthetic write failure')};return oldSet(key,value)};
 try{assert.throws(()=>s.applyPortableRestore(replacement),/transaction|rollback|write failure/i)}finally{s.localStorage.setItem=oldSet}
 assert.deepEqual([...storage].sort(([a],[b])=>a.localeCompare(b)),JSON.parse(original).sort(([a],[b])=>a.localeCompare(b)),'Failed restore transaction must retain all pre-existing saved bytes');
 console.log('Backup integrity passed: v10/v11 compatibility, v12 exact snapshot copies, manifest and shape tampering, preflight before confirmation, no loader migration, read failures, private-key exclusion and rollback.');
 process.exit(0);
})().catch(e=>{console.error(e);process.exit(1)});
