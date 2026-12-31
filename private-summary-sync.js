/* Opt-in, owner-scoped assistant summary sync. No full backups or credentials in the summary. */
(function(root){
 'use strict';
 const URL='https://ppsljqaaanpkksxbpalk.supabase.co',KEY='sb_publishable_2JLPa7GMpdacVfxBnfCv_w_wl36jn2n';
 const SESSION='bt_assistant_sync_session_v1',CONFIG='bt_assistant_sync_config_v1',TABLE='/rest/v1/bonustracker_assistant_summary';
 const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 let busy=false,queueTimer=null,refreshPromise=null,lastError='',lastAttempt=0,panel=null,observedRaw=null,epoch=0,retryTimer=null,retryDelay=60000;
 const read=k=>{try{return JSON.parse(localStorage.getItem(k)||'null')}catch{return null}};
 const write=(k,v)=>{localStorage.setItem(k,JSON.stringify(v));if(JSON.stringify(read(k))!==JSON.stringify(v))throw Error('Browser storage could not confirm the change.');};
 const cfg=()=>{const c=read(CONFIG);return c&&UUID.test(c.owner||'')&&UUID.test(c.generation||'')&&['active','pending','revoking'].includes(c.state)?c:null};
 const session=()=>{const s=read(SESSION);return s&&UUID.test(s.owner||'')&&typeof s.access_token==='string'&&typeof s.refresh_token==='string'&&Number.isFinite(s.expires_at)?s:null};
 const stable=v=>v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?'['+v.map(stable).join(',')+']':'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}';
 const projection=s=>stable({schemaVersion:s.schemaVersion,accounts:s.accounts,coverage:s.coverage});
 const makeSummary=()=>{
   const raw=localStorage.getItem(SK);
   if(!raw||!Array.isArray(JSON.parse(raw)))throw Error('Save your tracker records on this device before syncing.');
   // Use the exact persisted snapshot, not a stale tab or an unsaved edit.
   if(stable(JSON.parse(raw))!==stable(entries))throw Error('Refresh the tracker to load the latest saved records.');
   const summary=buildEligibilitySummary();
   if(summary.kind!=='BonusTrackerEligibilitySummary'||summary.schemaVersion!==2||!Array.isArray(summary.accounts))throw Error('Summary format is not supported.');
   delete summary.note;
   if(localStorage.getItem(SK)!==raw)throw Error('Records changed during preparation. Try again.');
   return {summary,raw};
 };
 async function request(path,{method='GET',body,access,prefer}={}){
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
   try{
     const r=await fetch(URL+path,{method,credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers:{apikey:KEY,...(access?{Authorization:'Bearer '+access}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{}),...(prefer?{Prefer:prefer}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{}),signal:controller.signal});
     if(!r.ok)throw Object.assign(Error(r.status===401?'Sign in again to manage the private sync.':r.status===409?'Another sync changed. Review again.':'Private sync request failed. Data remains on your phone.'),{status:r.status});
     return r.status===204?null:await r.json();
   }catch(e){if(e.name==='AbortError')throw Error('Private sync timed out; the result is not confirmed.');throw e;}finally{clearTimeout(timer)}
 }
 async function exchange(grant,body,expectedOwner){
   const t=await request('/auth/v1/token?grant_type='+grant,{method:'POST',body});
   if(!UUID.test(t?.user?.id||'')||typeof t.access_token!=='string'||typeof t.refresh_token!=='string'||!Number.isFinite(Number(t.expires_in))||t.user.is_anonymous===true)throw Error('A verified existing account is required.');
   if(expectedOwner&&t.user.id!==expectedOwner)throw Error('Use the same account you originally enabled sync with.');
   // Never persist a password; this session is device-only and excluded from backups.
   const s={owner:t.user.id,access_token:t.access_token,refresh_token:t.refresh_token,expires_at:Number(t.expires_at)||Math.floor(Date.now()/1000)+Number(t.expires_in)};
   write(SESSION,s);return s;
 }
 async function auth(force=false){
   const s=session();if(!s)throw Error('Sign in to manage private sync.');
   if(!force&&s.expires_at>Date.now()/1000+60)return s;
   if(!refreshPromise){
     const renew=async()=>{const n=session();if(!n||n.owner!==s.owner)throw Error('Sign in again.');if(n.access_token!==s.access_token&&n.expires_at>Date.now()/1000+60)return n;return exchange('refresh_token',{refresh_token:n.refresh_token},n.owner)};
     refreshPromise=(root.navigator?.locks?.request?root.navigator.locks.request('bt-assistant-sync-refresh',renew):renew()).finally(()=>{refreshPromise=null});
   }
   return refreshPromise;
 }
 async function api(path,opts={},owner){
   let s=await auth();if(s.owner!==owner)throw Error('Wrong signed-in account.');
   try{return await request(path,{...opts,access:s.access_token})}
   catch(e){if(e.status!==401)throw e;s=await auth(true);if(s.owner!==owner)throw Error('Wrong signed-in account.');return request(path,{...opts,access:s.access_token})}
 }
 const ownerFilter=o=>{if(!UUID.test(o))throw Error('Invalid owner');return '?owner_id=eq.'+o};
 async function row(owner){const result=await api(TABLE+ownerFilter(owner)+'&select=owner_id,enabled,generation,revision,summary,updated_at',{},owner);if(!Array.isArray(result)||result.length>1)throw Error('Unexpected private sync response.');const r=result[0]||null;if(r&&(!UUID.test(r.generation)||r.owner_id!==owner||!Number.isSafeInteger(r.revision)||typeof r.enabled!=='boolean'))throw Error('Invalid private sync receipt.');return r;}
 const gen=()=>crypto.randomUUID();
 async function patch(owner,prior,payload){const r=await api(TABLE+ownerFilter(owner)+'&revision=eq.'+prior.revision+'&generation=eq.'+prior.generation,{method:'PATCH',body:{...payload,revision:prior.revision+1},prefer:'return=representation'},owner);if(!Array.isArray(r)||r.length!==1)throw Error('Sync was changed from another device. Review again.');return r[0]}
 function verify(r,c,summary){return r&&r.owner_id===c.owner&&r.enabled===true&&r.generation===c.generation&&r.summary&&stable(r.summary)===stable(summary)&&Number.isFinite(Date.parse(r.updated_at));}
 function localStatus(){
  const c=cfg();
  if(!c)return lastError?'Off · '+lastError:'Off · records stay on this device';
  if(c.state==='revoking')return 'Paused · '+(lastError||'removal from server not yet confirmed');
  if(c.state==='pending')return 'Setup pending · '+(lastError||'upload not verified');
  if(lastError)return 'Not current · '+lastError;
  if(!c.lastAt)return 'Waiting for first verified sync';
  // Any stored record change makes a previous receipt no longer current until the next readback.
  if(observedRaw!==localStorage.getItem(SK))return 'Changes pending · will sync when online';
  return 'Last verified '+new Date(c.lastAt).toLocaleString();
 }
 function renderStatus(){const el=root.document?.getElementById('bt-assistant-sync-status');if(el)el.textContent=localStatus();if(panel){const n=panel.querySelector('#bt-sync-status');if(n)n.textContent=busy?'Working…':localStatus();panel.querySelectorAll('button,input').forEach(x=>{if(x.id!=='bt-sync-close')x.disabled=busy});}}
 function cancelRetry(){clearTimeout(retryTimer);retryTimer=null;retryDelay=60000}
 function retryLater(){
   const c=cfg();if(retryTimer||!c||!['active','revoking'].includes(c.state)||root.navigator?.onLine===false||/sign in|wrong signed|refresh the tracker/i.test(lastError))return;
   retryTimer=setTimeout(()=>{retryTimer=null;retryDelay=Math.min(900000,retryDelay*2);if(root.document?.visibilityState!=='hidden')queue(true)},retryDelay);
   retryTimer?.unref?.();
 }
 async function run(fn){
   if(busy)return false;busy=true;lastError='';renderStatus();
   try{await fn();cancelRetry();return true}
   catch(e){lastError=String(e.message||'Sync could not be confirmed.').slice(0,150);return false}
   finally{
     busy=false;renderStatus();if(panel)renderPanelBody();
     const c=cfg();
     // A render that happens during an in-flight upload cannot schedule its own
     // upload. Recheck the persisted snapshot after the receipt, then coalesce
     // all intervening changes into the next latest-summary write.
     if(lastError)retryLater();
     else if(c?.state==='active'&&observedRaw!==localStorage.getItem(SK))queue();
     else if(c?.state==='revoking')queue(true);
   }
 }
 async function enable(email,password,consent){
   if(!consent)throw Error('Confirm the limited sync scope first.');
   return run(async()=>{
     const existing=cfg(),snapshot=makeSummary(),started=epoch;
     const s=await exchange('password',{email:String(email).trim(),password:String(password)},existing?.owner);
     if(started!==epoch){localStorage.removeItem(SESSION);throw Error('Setup cancelled.');}
     const c={owner:s.owner,generation:gen(),state:'pending',lastAt:null};
     write(CONFIG,c);const prior=await row(c.owner);
     if(started!==epoch||cfg()?.state!=='pending')throw Error('Setup cancelled.');
     // Explicit activation replaces the previous authorization generation.
     if(prior)await patch(c.owner,prior,{enabled:true,generation:c.generation,summary:snapshot.summary});
     else await api(TABLE,{method:'POST',body:{enabled:true,generation:c.generation,summary:snapshot.summary},prefer:'return=representation'},c.owner);
     const result=await row(c.owner);
     if(!verify(result,c,snapshot.summary))throw Error('First upload not confirmed. Review setup.');
     if(started!==epoch||cfg()?.state!=='pending')throw Error('Sync paused; review removal.');
     write(CONFIG,{...c,state:'active',lastAt:result.updated_at});
     observedRaw=snapshot.raw;
   });
 }
 async function syncNow(force=false){
   const c=cfg();if(!c||c.state!=='active'||busy)return false;
   if(root.navigator?.onLine===false){lastError='Offline; waiting until next connection.';renderStatus();return false;}
   if(!force&&observedRaw===localStorage.getItem(SK)&&Date.now()-Date.parse(c.lastAt||0)<86400000)return true;
   lastAttempt=Date.now();
   return run(async()=>{
     const snapshot=makeSummary(),prior=await row(c.owner),live=cfg();
     if(!live||live.state!=='active'||live.generation!==c.generation)return;
     if(!prior?.enabled||prior.generation!==c.generation){write(CONFIG,{...live,state:'pending',lastAt:null});throw Error('This device authorization is no longer active.');}
     if(!prior.summary||projection(prior.summary)!==projection(snapshot.summary)||Date.now()-Date.parse(prior.updated_at)>86400000){
       await patch(c.owner,prior,{enabled:true,generation:c.generation,summary:snapshot.summary});
       const verified=await row(c.owner);
       if(!verify(verified,c,snapshot.summary))throw Error('Upload readback did not match the summary.');
       if(cfg()?.state==='active'&&cfg()?.generation===c.generation)write(CONFIG,{...c,lastAt:verified.updated_at});
     }else if(cfg()?.state==='active'&&cfg()?.generation===c.generation)write(CONFIG,{...c,lastAt:prior.updated_at});
     observedRaw=snapshot.raw;
   });
 }
 async function revoke(email='',password=''){
   const c=cfg();if(!c||busy)return false;
   // Local pause precedes network work; failed/offline revocation remains visible and retryable.
   epoch++;cancelRetry();lastAttempt=Date.now();write(CONFIG,{...c,state:'revoking'});observedRaw=null;clearTimeout(queueTimer);queueTimer=null;
   return run(async()=>{
     if(email&&password)await exchange('password',{email:String(email).trim(),password:String(password)},c.owner);
     const prior=await row(c.owner);
     if(prior?.enabled||prior?.summary!==null&&prior){
       await patch(c.owner,prior,{enabled:false,generation:gen(),summary:null});
     }
     const checked=await row(c.owner);
     if(checked&&(checked.enabled||checked.summary!==null))throw Error('Server removal not verified. Retry.');
     // Keep a local-only explicit off-state; session tokens are no longer needed.
     localStorage.removeItem(CONFIG);localStorage.removeItem(SESSION);lastError='';
   });
 }
 function queue(force=false){
   const c=cfg();if(!c||busy)return;
   if(c.state==='revoking'){if(force||Date.now()-lastAttempt>60000){lastAttempt=Date.now();revoke()}return;}
   if(c.state!=='active')return;
   if(!force&&observedRaw===localStorage.getItem(SK)&&Date.now()-Date.parse(c.lastAt||0)<86400000)return;
   if(queueTimer||!force&&lastError&&Date.now()-lastAttempt<60000)return;
   queueTimer=setTimeout(()=>{queueTimer=null;syncNow(force)},900);
 }
 function close(){panel?.remove();panel=null}
 function renderPanelBody(){
   if(!panel)return;
   const c=cfg(),target=panel.querySelector('#bt-sync-controls');if(!target)return;
   if(c?.state==='active'){
     target.innerHTML='<button class="bt360-primary" type="button" id="bt-sync-now">Sync now</button><button class="bt360-secondary" type="button" id="bt-sync-off">Turn off and remove shared copy</button>';
     target.querySelector('#bt-sync-now').onclick=()=>syncNow(true);
     target.querySelector('#bt-sync-off').onclick=()=>{if(root.confirm('Turn off sharing and remove the private summary from the server? Your phone records are unchanged.'))revoke()};
   }else{
     const revoking=c?.state==='revoking';
     target.innerHTML='<form id="bt-sync-form"><label>Email<input type="email" autocomplete="username" required></label><label>Password<input type="password" autocomplete="current-password" required></label>'+(revoking?'':'<label class="bt-sync-consent"><input type="checkbox" required>Share only the private eligibility summary with Benny. I can turn this off anytime.</label>')+'<button type="submit" class="bt360-primary">'+(revoking?'Sign in to finish removal':'Enable private sync')+'</button></form>'+(c?'<button type="button" class="bt360-secondary" id="bt-sync-off">Remove shared copy</button>':'');
     target.querySelector('form').onsubmit=async ev=>{ev.preventDefault();const fields=ev.target.querySelectorAll('input'),email=fields[0].value,password=fields[1].value;fields[1].value='';if(revoking)await revoke(email,password);else await enable(email,password,fields[2].checked)};
     const off=target.querySelector('#bt-sync-off');if(off)off.onclick=()=>revoke();
   }
   renderStatus();
 }
 function open(){
   close();panel=root.document.createElement('div');panel.className='bt360-sheet-backdrop bt-private-sync-sheet';panel.innerHTML='<section class="bt360-sheet" role="dialog" aria-modal="true" aria-label="Private Benny Sync"><header><div><h2>Private Benny Sync</h2><p>Read-only access for research and testing</p></div><button id="bt-sync-close" type="button" aria-label="Close private sync">×</button></header><div class="bt-sync-content"><strong id="bt-sync-status" role="status">Off</strong><p>Automatically sends a private summary of saved bonus dates, requirements, recorded checks, amounts, fee rules and eligibility. No bank login, account numbers, notes, transaction records or full backups are sent.</p><p>Use your existing Trading Journal account once. The tracker stays local and syncs when this page is open and connected. Only the latest summary is retained.</p><div id="bt-sync-controls"></div></div></section>';
   root.document.body.appendChild(panel);panel.querySelector('#bt-sync-close').onclick=close;renderPanelBody();
 }
 function pauseForReset(){
   epoch++;cancelRetry();const c=cfg();if(c){write(CONFIG,{...c,state:'revoking'});clearTimeout(queueTimer);queueTimer=null;observedRaw=null;queue(true);}
 }
 root.BTBennySync={open,close,localStatus,queue,syncNow,revoke,enable,pauseForReset,makeSummary,projection};
 if(typeof root.btRegisterPostRender==='function')root.btRegisterPostRender('private-assistant-summary',()=>{renderStatus();queue()});
 root.addEventListener?.('online',()=>queue(true));root.addEventListener?.('focus',()=>queue(true));root.addEventListener?.('storage',e=>{if(e.key===SK||e.key===CONFIG)queue()});
 // No requests at all before explicit activation.
 queue();
})(typeof window!=='undefined'?window:globalThis);
