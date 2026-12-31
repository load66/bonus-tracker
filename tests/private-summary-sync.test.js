'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),{sandbox:s,storage}=require('./full-app-smoke.test.js');
const {fixture}=require('./fixtures/financial-rules.cjs');
const run=expr=>vm.runInContext(expr,s),owner='a1111111-1111-4111-8111-111111111111';
const configKey='bt_assistant_sync_config_v1',sessionKey='bt_assistant_sync_session_v1';
let server=null,calls=[],failReadback=false,offline=false,patchGate=null,patchStarted=null;
s.AbortController=AbortController;
s.fetch=async (url,opt={})=>{
 if(!String(url).includes('supabase.co'))throw Error('Unexpected test request');
 calls.push({url,method:opt.method,body:opt.body?JSON.parse(opt.body):null,auth:!!opt.headers?.Authorization});
 if(offline)throw Error('Disconnected');
 const respond=(v,status=200)=>({ok:status<300,status,json:async()=>JSON.parse(JSON.stringify(v))});
 if(url.includes('/auth/v1/token'))return respond({user:{id:owner,is_anonymous:false},access_token:'synthetic-access-token',refresh_token:'synthetic-refresh-token',expires_in:3600});
 assert(opt.headers.Authorization==='Bearer synthetic-access-token');
 if(opt.method==='POST'){assert(!server);server={owner_id:owner,...JSON.parse(opt.body),revision:1,updated_at:new Date().toISOString()};return respond([server],201)}
 if(opt.method==='PATCH'){
  const parsed=new URL(url);
  if(!server||parsed.searchParams.get('revision')!=='eq.'+server.revision||parsed.searchParams.get('generation')!=='eq.'+server.generation)return respond([]);
  const body=JSON.parse(opt.body);if(patchGate){const gate=patchGate;patchGate=null;patchStarted();await gate}server={...server,...body,updated_at:new Date().toISOString()};return respond([server]);
 }
 if(opt.method==='GET')return respond(server?[failReadback?{...server,summary:null}:server]:[]);
 throw Error('Unexpected request');
};
(async()=>{
 const e=fixture();e.id='SYN-BENNY';e.notes='SECRET_PRIVATE_NOTE';e.accountNumber='123456789';e.routingNumber='987654321';e.token='secret';e.depositEvidence=[{id:'PRIVATE_TX',note:'secret',amountCents:50000,bankConfirmed:true,cycleOpened:e.opened,method:'private employer'}];
 run('entries='+JSON.stringify([e])+';sv(SK,entries)');const before=storage.get('bt_e_v4');
 const sync=s.BTBennySync;
 assert.match(sync.localStatus(),/Off/);assert.equal(calls.length,0);assert.equal(await sync.syncNow(),false);assert.equal(calls.length,0);
 assert.equal(await sync.enable('test@example.test','temporary synthetic password',true),true,sync.localStatus());
 assert(server.enabled);assert(server.summary.accounts.length>=1);assert.match(sync.localStatus(),/Last verified/);assert.equal(storage.get('bt_e_v4'),before);
 assert.doesNotMatch(JSON.stringify(server.summary),/SECRET_PRIVATE|123456789|987654321|PRIVATE_TX|private employer|password|accountNumber|routingNumber|refresh_token|access_token|storageSnapshot|tcSourceRaw/);
 assert.doesNotMatch(JSON.stringify(run('buildPortableBackupPayload()')),/synthetic-access-token|synthetic-refresh-token|bt_assistant_sync_session|bt_assistant_sync_config/);
 const revision=server.revision;
 run('entries[0].reqMet="2026-03-01";sv(SK,entries)');assert.match(sync.localStatus(),/pending/);
 assert(await sync.syncNow());assert.equal(server.revision,revision+1);assert(server.summary.accounts[0].requirementsCompleted==='2026-03-01');
 assert(await sync.syncNow(true));assert.equal(server.revision,revision+1,'Unchanged refresh should not upload again');
 // The automatic timer (not a manual sync button) starts an upload; a second
 // edit while the response is delayed must be queued on completion.
 let release;const started=new Promise(resolve=>{patchStarted=resolve});patchGate=new Promise(resolve=>{release=resolve});
 run('entries[0].reqMet="2026-03-02";sv(SK,entries);R()');await started;
 run('entries[0].reqMet="2026-03-03";sv(SK,entries);R()');await new Promise(resolve=>setTimeout(resolve,2200));release();
 for(let i=0;i<50&&server.summary.accounts[0].requirementsCompleted!=='2026-03-03';i++)await new Promise(resolve=>setTimeout(resolve,100));
 assert.equal(server.summary.accounts[0].requirementsCompleted,'2026-03-03','A second saved change during automatic upload must trigger its own verified update');
 // Offline revoke pauses sharing immediately; retry confirms remote removal.
 offline=true;assert.equal(await sync.revoke(),false);assert.match(sync.localStatus(),/Paused/);assert.equal(await sync.syncNow(true),false);
 offline=false;assert(await sync.revoke());assert.equal(server.enabled,false);assert.equal(server.summary,null);assert(!storage.has(configKey)&&!storage.has(sessionKey));
 // Failed readback never marks sync enabled; revoke still available.
 failReadback=true;assert.equal(await sync.enable('test@example.test','synthetic password',true),false);assert.match(sync.localStatus(),/Setup pending/);
 failReadback=false;assert(await sync.revoke());assert.equal(server.summary,null);
 assert.match(s.BT360.settings(),/Private Benny Sync/);
 console.log('Private summary sync passed: explicit activation, isolated authenticated route, readback, update/no duplicate, exclusion, backup safety, remote revocation and failed confirmation.');
})().catch(err=>{console.error(err);process.exitCode=1});
