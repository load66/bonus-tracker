'use strict';
const assert=require('node:assert/strict');
require('../community-evidence.js');
const api=globalThis.BTCommunityEvidence;
const now=new Date(Date.now()-1000).toISOString().replace(/\.\d{3}Z$/,'Z'),day=now.slice(0,10);
const doc='https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/';
const reddit='https://www.reddit.com/r/churning/search/?q=Bank%20Bonus%20Weekly&restrict_sr=1&sort=new';
const row={id:'doc-index-0123456789abcdef',bank:'Synthetic Bank',method:'Fidelity → Synthetic Bank',outcome:'worked',link:doc+'#Synthetic_Bank',checkedAt:day,firstSeenAt:day};
const fixture={schemaVersion:1,checkedAt:now,sources:[{id:'doc',url:doc,status:'ok',checkedAt:now,lastSuccessfulAt:now},{id:'reddit',url:reddit,status:'restricted',checkedAt:now,lastSuccessfulAt:null}],reports:[row]};
const v=api.validate(fixture);assert.equal(v.reports[0].eventDate,'');assert.equal(v.reports[0].reportedAt,'');assert.equal(v.reports[0].publicIndex,true);assert.equal(v.reports[0].accountType,'');assert.equal(v.reports[0].checkedAt,day);
for(const bad of [{...row,link:'https://example.com/'},{...row,eventDate:day},{...row,method:'<img src=x>'},{...row,checkedAt:'2099-01-01'},{...row,firstSeenAt:'2099-01-01'},{...row,outcome:'guaranteed'}])assert.throws(()=>api.validate({...fixture,reports:[bad]}));
assert.throws(()=>api.validate({...fixture,reports:[row,row]}));
assert.throws(()=>api.validate({...fixture,sources:[{...fixture.sources[0],url:'https://example.com/'},fixture.sources[1]]}));
assert.throws(()=>api.validate({...fixture,checkedAt:'2099-01-01T00:00:00Z'}));
(async()=>{
 const original=globalThis.fetch;
 try{
  globalThis.fetch=async(input,options)=>{assert.equal(input,'./data/community-evidence.json');assert.equal(options.credentials,'omit');return new Response(JSON.stringify(fixture),{status:200})};
  assert.equal(await api.refresh(),true);const before=JSON.stringify(api.snapshot);
  globalThis.fetch=async()=>new Response('bad json',{status:200});assert.equal(await api.refresh(),false);assert.equal(JSON.stringify(api.snapshot),before);assert.match(api.error,/remain available/);
  const earlier={...fixture,checkedAt:'2025-01-01T12:00:00Z',sources:fixture.sources.map(s=>({...s,checkedAt:'2025-01-01T12:00:00Z',lastSuccessfulAt:s.id==='doc'?'2025-01-01T12:00:00Z':null})),reports:[]};
  globalThis.fetch=async()=>new Response(JSON.stringify(earlier),{status:200});assert.equal(await api.refresh(),false);assert.equal(JSON.stringify(api.snapshot),before,'Older response cannot replace newer evidence');
 }finally{globalThis.fetch=original}
 console.log('Public evidence client passed: strict source and provenance validation, no inferred dates, no credentials and retained snapshot on failed/stale loads.');
})().catch(e=>{console.error(e);process.exitCode=1});
