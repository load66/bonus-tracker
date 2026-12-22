/* Bounded public-only evidence snapshot, never writes financial storage. */
(function(root){
 'use strict';
 const DOC='https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/';
 const REDDIT='https://www.reddit.com/r/churning/search/?q=Bank%20Bonus%20Weekly&restrict_sr=1&sort=new';
 const MAX=120,DAY=86400000;
 let snapshot=null,busy=false,error='',lastAttempt=0;
 const validDay=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T12:00:00Z'))&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v;
 const time=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&Date.parse(v)<=Date.now()+60000;
 const limited=(v,n)=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=n&&!/[<>\u0000-\u001f]/.test(v);
 function sourceUrl(v){return typeof v==='string'&&v.length<=240&&(v===DOC||v.startsWith(DOC+'#')&&/^[A-Za-z0-9_.%-]{1,80}$/.test(v.slice(DOC.length+1)))?v:''}
 function validate(data){
  if(!data||data.schemaVersion!==1||data.checkedAt!==null&&!time(data.checkedAt)||!Array.isArray(data.sources)||data.sources.length!==2||!Array.isArray(data.reports)||data.reports.length>MAX)throw Error('Invalid public evidence snapshot');
  const sources=data.sources.map(s=>{
   if(!s||!['doc','reddit'].includes(s.id)||s.url!==(s.id==='doc'?DOC:REDDIT)||!['pending','ok','unavailable','restricted','needs-review'].includes(s.status)||s.checkedAt!==null&&!time(s.checkedAt)||s.lastSuccessfulAt!==null&&!time(s.lastSuccessfulAt)||s.lastSuccessfulAt&&(!s.checkedAt||Date.parse(s.lastSuccessfulAt)>Date.parse(s.checkedAt)))throw Error('Invalid public evidence source');
   return {id:s.id,url:s.url,status:s.status,checkedAt:s.checkedAt,lastSuccessfulAt:s.lastSuccessfulAt};
  });
  if(new Set(sources.map(s=>s.id)).size!==2)throw Error('Duplicate source');
  const seen=new Set(),today=new Date().toISOString().slice(0,10);
  const reports=data.reports.map(r=>{
   if(!r||typeof r.id!=='string'||!/^doc-index-[a-f0-9]{16}$/.test(r.id)||seen.has(r.id)||!limited(r.bank,80)||!limited(r.method,160)||!['worked','failed'].includes(r.outcome)||!sourceUrl(r.link)||!validDay(r.checkedAt)||!validDay(r.firstSeenAt)||r.firstSeenAt>r.checkedAt||r.checkedAt>today||Object.keys(r).some(k=>!['id','bank','method','outcome','link','checkedAt','firstSeenAt'].includes(k)))throw Error('Invalid public evidence record');
   seen.add(r.id);
   return{id:r.id,bank:r.bank,method:r.method,outcome:r.outcome,link:r.link,checkedAt:r.checkedAt,firstSeenAt:r.firstSeenAt,accountType:'',product:'Offer not specified',eventDate:'',reportedAt:'',sourceName:'Doctor of Credit',evidenceKind:'source-index',result:'Publisher index classifies this method; the individual report date and bonus result were not independently rechecked.',publicIndex:true};
  });
  if(reports.length&&!sources.find(s=>s.id==='doc')?.lastSuccessfulAt)throw Error('Missing publisher check');
  return{schemaVersion:1,checkedAt:data.checkedAt,sources,reports};
 }
 function stale(){const doc=snapshot?.sources.find(s=>s.id==='doc');return !doc?.lastSuccessfulAt||Date.now()-Date.parse(doc.lastSuccessfulAt)>2*DAY}
 function refreshView(){
  try{if(typeof tab!=='undefined'&&tab==='tips'&&!dpEditor&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName))R()}catch{}
 }
 async function refresh(){
  if(busy||typeof fetch!=='function')return false;
  busy=true;lastAttempt=Date.now();error='';
  const controller=typeof AbortController==='function'?new AbortController():null;
  const timeout=controller?setTimeout(()=>controller.abort(),12000):null;
  try{
   const r=await fetch('./data/community-evidence.json',{cache:'no-store',credentials:'omit',...(controller?{signal:controller.signal}:{})});
   if(!r.ok)throw Error('Unavailable');
   const text=await r.text();if(text.length>240000)throw Error('Snapshot too large');
   const next=validate(JSON.parse(text));
   // Do not accept a stale network response as newer successful evidence.
   if(snapshot?.checkedAt&&(!next.checkedAt||Date.parse(next.checkedAt)<Date.parse(snapshot.checkedAt)))throw Error('Older snapshot');
   snapshot=next;return true;
  }catch{error='Could not refresh public evidence. Previously loaded and saved reports remain available.';return false}
  finally{if(timeout)clearTimeout(timeout);busy=false;refreshView()}
 }
 function ensure(){if(typeof fetch==='function'&&!busy&&(lastAttempt===0||Date.now()-lastAttempt>=15*60000)){lastAttempt=Date.now();setTimeout(refresh,0)}}
 root.BTCommunityEvidence={validate,refresh,ensure,get snapshot(){return snapshot},get reports(){return snapshot?.reports||[]},get busy(){return busy},get error(){return error},stale};
 root.document?.addEventListener?.('visibilitychange',()=>{if(!document.hidden&&typeof tab!=='undefined'&&tab==='tips')ensure()});
})(typeof window!=='undefined'?window:globalThis);
