/* Version 3.5.2: retired Finance, preserved canonical BonusTracker. */
const SK='bt_e_v4',TK='bt_t_v4',DD_KEY='bt_dd_methods',REQ_KEY='bt_bank_reqs',BK_KEY='bt_last_backup',PHONE_KEY='bt_phone_book_v1',DP_USER_KEY='bt_user_datapoints_v1',COMMUNITY_DP_KEY='bt_community_datapoints_v1',COMMUNITY_DP_SEED_KEY='bt_community_datapoints_seed_v2',PROFILE_EVT_KEY='bt_profile_events_v1';

const APP_VERSION='3.8.59';
// Remove only obsolete Finance UI preferences; never clear Tracker or backups.
try{localStorage.removeItem('bt_finance_hide_v2');localStorage.removeItem('bt_finance_tx_filter')}catch{}
try{window.BT_APP_VERSION=APP_VERSION}catch{}
const OFFER_HIST_KEY='bt_offer_history_v1';
const TC_ARCHIVE_KEY='bt_tc_archive_v1';
const ANALYZER_MEMORY_KEY='bt_analyzer_memory_v1';
const ANALYZER_TRAINING_KEY='bt_analyzer_training_library_v1';
const ANALYZER_RULES_KEY='bt_analyzer_user_rules_v1';

const ld=(k,d)=>{
  try{
    const v=localStorage.getItem(k);
    return v?JSON.parse(v):d
  }
  catch{
    return d
  }
  
};

const sv=(k,v)=>{
  let before=null;
  try{
    if(k===SK)invalidateEligibilityPolicyCache();
    before=localStorage.getItem(k);
    const payload=JSON.stringify(v);
    if(k===SK)commitEntriesWithArchive(v);
    else if(window.BTPersistence)window.BTPersistence.commit(localStorage,{[k]:payload});
    else{localStorage.setItem(k,payload);if(localStorage.getItem(k)!==payload)throw Error('Storage verification failed');}
    window.btCloudBackupChanged?.();
    return true;
  }catch(error){
    if(k===SK&&before!==null){try{entries=JSON.parse(before)}catch{}}
    const message='Changes were not saved. Your previous stored records are retained. Check browser storage and export a backup before retrying.';
    if(window.btNotify)window.btNotify(message,{title:'Save failed',tone:'danger'});
    if(!window.btStorageWritesReady){window.btInitialSaveError=message;return false;}
    throw new Error(message,{cause:error});
  }
};

const isoParts=d=>{const m=String(d||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);return m?{y:Number(m[1]),m:Number(m[2]),d:Number(m[3])}:null};
const isoFromUtcDate=dt=>dt.toISOString().slice(0,10);
const td=()=>{const dt=new Date(),pad=n=>String(n).padStart(2,'0');return `${dt.getFullYear()}-${pad(dt.getMonth()+1)}-${pad(dt.getDate())}`};

const dB=(a,b)=>{const x=isoParts(a),y=isoParts(b);if(!x||!y)return NaN;return Math.floor((Date.UTC(y.y,y.m-1,y.d)-Date.UTC(x.y,x.m-1,x.d))/864e5)};

const addM=(d,m)=>{
  const p=isoParts(d);if(!p)return'';
  const rawMonth=(p.m-1)+Number(m||0),targetYear=p.y+Math.floor(rawMonth/12),month=((rawMonth%12)+12)%12;
  const maxDay=new Date(Date.UTC(targetYear,month+1,0)).getUTCDate();
  return isoFromUtcDate(new Date(Date.UTC(targetYear,month,Math.min(p.d,maxDay))))
};

const addD=(d,n)=>{
  const p=isoParts(d);if(!p)return'';
  const dt=new Date(Date.UTC(p.y,p.m-1,p.d));
  dt.setUTCDate(dt.getUTCDate()+Number(n||0));
  return isoFromUtcDate(dt)
};

const fD=d=>{
  const p=isoParts(d);if(!p)return'\u2014';
  return new Date(p.y,p.m-1,p.d,12).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})
};
try{Object.assign(window,{td,dB,addM,addD,fD})}catch{}

const fM=n=>'$'+(n||0).toLocaleString();

const esc=s=>{
  const d=document.createElement('div');
  d.textContent=s;
  return d.innerHTML
};

function dpId(){
  return 'udp_'+Math.random().toString(36).slice(2,8)+Date.now().toString(36).slice(-6)
}

function normalizeUserDatapoint(row){
  const x=(row&&typeof row==='object')?{
    ...row
  }
  :{};
  const bank=String(x.bank||'').trim();
  const method=String(x.method||x.text||'').trim();
  const note=String(x.note||x.notes||'').trim();
  const createdAt=x.createdAt||x.date||td();
  const updatedAt=x.updatedAt||createdAt;
  const lastConfirmedAt=x.lastConfirmedAt||x.date||createdAt;
  const confirmedByUser=x.confirmedByUser===true&&['worked','failed','mixed'].includes(x.outcome)&&!!dpValidDate(x.eventDate)&&x.eventDate<=td();
  return{
    ...x,id:String(x.id||dpId()),bank,method,note,createdAt,updatedAt,lastConfirmedAt,entryId:String(x.entryId||''),source:confirmedByUser?'user-confirmed':'personal-record',
    outcome:['worked','failed','pending','mixed'].includes(x.outcome)?x.outcome:'unknown',
    confirmedByUser,eventDate:dpValidDate(x.eventDate),
    accountType:['personal','business'].includes(x.accountType)?x.accountType:'',
    cycleOpened:dpValidDate(x.cycleOpened),product:String(x.product||''),confirmedAt:dpValidDate(x.confirmedAt)
  }
  
}

function loadUserDatapoints(){
  const direct=ld(DP_USER_KEY,null);
  if(Array.isArray(direct)&&direct.length)return direct.map(normalizeUserDatapoint).filter(x=>x.bank&&x.method);
  const legacy=ld(DD_KEY,[]);
  if(Array.isArray(legacy)&&legacy.length){
    const migrated=legacy.map(normalizeUserDatapoint).filter(x=>x.bank&&x.method);
    sv(DP_USER_KEY,migrated);
    return migrated
  }
  return[]
}

function saveUserDatapoints(rows){
  const clean=(rows||[]).map(normalizeUserDatapoint).filter(x=>x.bank&&x.method);
  const legacy=clean.map(x=>({...x,id:x.id,bank:x.bank,method:x.method,bonus:0,date:x.lastConfirmedAt||x.updatedAt||x.createdAt,note:x.note||'',entryId:x.entryId||''}));
  window.BTPersistence.commit(localStorage,{[DP_USER_KEY]:JSON.stringify(clean),[DD_KEY]:JSON.stringify(legacy)});
  window.btCloudBackupChanged?.();
}

function loadDD(){
  return loadUserDatapoints().map(x=>({...x,id:x.id,bank:x.bank,method:x.method,bonus:0,date:x.lastConfirmedAt||x.updatedAt||x.createdAt,note:x.note||'',entryId:x.entryId||''}))
}

function saveDD(rows){
  saveUserDatapoints((rows||[]).map(r=>({...r,id:r.id,bank:r.bank,method:r.method,note:r.note||r.notes||'',date:r.date||td(),entryId:r.entryId||''})))
}

function addDD(bank,method,bonus,date,meta={}){
  const bankName=String(bank||'').trim();
  const methodName=String(method||'').trim();
  if(!bankName||!methodName)return;
  const rows=loadUserDatapoints();
  const carrier=entries.find(e=>e.id===meta.entryId),accountType=meta.accountType||carrier?.accountType||'';
  const cycleOpened=meta.cycleOpened||carrier?.opened||'';
  const identity=datapointBankKey({bank:bankName,accountType});
  const idx=rows.findIndex(r=>datapointBankKey(r)===identity&&r.method.toLowerCase()===methodName.toLowerCase()&&r.entryId===(meta.entryId||'')&&r.cycleOpened===cycleOpened);
  // Repeated lifecycle saves must not replace a reviewed experience or another cycle.
  if(idx>=0)return;
  rows.unshift(normalizeUserDatapoint({bank:bankName,method:methodName,note:meta.note||'',
    date:date||'',eventDate:'',entryId:meta.entryId||'',accountType,cycleOpened,
    product:carrier?.bonusTitle||'',outcome:'pending',confirmedByUser:false}));
  saveUserDatapoints(rows)
}

function loadReqs(){
  return ld(REQ_KEY,{})
}
function saveReqs(r){
  sv(REQ_KEY,r)
}
function reqStorageKey(bank,data={}){
  const row=(data&&typeof data==='object')?{bank,...data}:{bank};
  try{return entryBankIdentity(row).key.toLowerCase()}catch{return String(bank||'').toLowerCase()}
}
function saveReq(bank,data){
  const r=loadReqs();
  const row={bank,...(data||{})};
  row.accountType=normalizeAccountType(row.accountType)||inferAccountTypeForEntry(row)||'personal';
  row.updated=td();
  r[reqStorageKey(bank,row)]=row;
  saveReqs(r)
}

function loadOfferHistory(){
  return ld(OFFER_HIST_KEY,{})
}
function saveOfferHistory(rows){
  sv(OFFER_HIST_KEY,rows||{})
}
function offerHistoryKey(entry){
  try{return entryBankIdentity((entry&&typeof entry==='object')?entry:{bank:entry}).key}catch{return bankKey((entry&&entry.bank)||entry||'')}
}
function offerTextSig(v){
  return String(v||'').toLowerCase().replace(/\$|,/g,'').replace(/\s+/g,' ').trim()
}
function offerSignature(snap){
  return [offerTextSig(snap.bank),offerTextSig(snap.bonusTierText||snap.bonus||''),offerTextSig(snap.reqDays||''),offerTextSig(snap.minHoldDays||''),offerTextSig(snap.fundedDays||''),offerTextSig(snap.promoCodeText||''),offerTextSig(snap.completeBonusText||'').slice(0,220)].join('|')
}
function offerSnapshotFromEntry(e,source){
  if(!e||!e.bank)return null;
  const analyzed=String(e.analyzedTC||'');
  const snap={id:'ofr_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,6),bank:e.bank,accountType:normalizeAccountType(e.accountType)||inferAccountTypeForEntry(e)||'personal',entryId:e.id||'',source:source||'entry',savedAt:td(),financialRules:e.financialRules?JSON.parse(JSON.stringify(e.financialRules)):null,feeScheduleRaw:e.feeScheduleRaw||'',opened:e.opened||'',closed:e.closed||'',bonusRecd:e.bonusRecd||'',bonus:e.bonus||0,churn:e.churn||'',reqDays:e.reqDays||0,minHoldDays:e.minHoldDays||0,earlyCloseFee:(e.earlyCloseFee===null?null:(e.earlyCloseFee||0)),closeRuleBasis:normalizeCloseRuleBasis(e.closeRuleBasis),closeBufferDays:closeBufferDaysFor(e),closeRuleText:e.closeRuleText||'',monthlyFeeChecked:!!e.monthlyFeeChecked,fundedDays:e.fundedDays||0,fundingAmount:e.fundingAmount||0,fundingAmountText:e.fundingAmountText||'',payoutTimingText:e.payoutTimingText||'',monthlyFeeYNText:e.monthlyFeeYNText||'',monthlyFeeAmountText:e.monthlyFeeAmountText||'',monthlyFeeFrequency:e.monthlyFeeFrequency||'',monthlyFeeWaiverType:e.monthlyFeeWaiverType||'',monthlyFeeWaiverAmountText:e.monthlyFeeWaiverAmountText||'',monthlyFeeWaiverText:e.monthlyFeeWaiverText||'',promoCodeText:e.promoCodeText||'',avoidMonthlyFeeText:e.avoidMonthlyFeeText||'',completeBonusText:e.completeBonusText||'',eligibilityText:e.eligibilityText||'',schemaVersion:parseInt(e.schemaVersion||0,10)||0,eligibilityRules:Array.isArray(e.eligibilityRules)?e.eligibilityRules.map(r=>({...r})):[],couponEnrollmentDate:e.couponEnrollmentDate||'',offerEnrollmentDate:e.offerEnrollmentDate||'',closedWithNegativeBalance:typeof e.closedWithNegativeBalance==='boolean'?e.closedWithNegativeBalance:null,eligibilityScope:e.eligibilityScope||'',sourceEligibilityBasis:e.sourceEligibilityBasis||'',churnPeriodValue:e.churnPeriodValue||0,churnPeriodUnit:e.churnPeriodUnit||'',eligibilityEvidenceText:e.eligibilityEvidenceText||'',eligibilityAnchorEvidenceText:e.eligibilityAnchorEvidenceText||'',currentCustomerEvidenceText:e.currentCustomerEvidenceText||'',eligibilityEvidenceSource:e.eligibilityEvidenceSource||'',eligibilityVerified:!!e.eligibilityVerified,promoSourceUrl:e.promoSourceUrl||'',feeScheduleSourceUrl:e.feeScheduleSourceUrl||'',termsVerifiedAt:e.termsVerifiedAt||'',currentCustomerExcluded:!!e.currentCustomerExcluded,mustCloseBeforeReapply:!!e.mustCloseBeforeReapply,reapplicationAction:e.reapplicationAction||'',expirationDateText:e.expirationDateText||'',requiredDaysText:e.requiredDaysText||'',notes:String(e.notes||'').slice(0,600),analyzedPreview:analyzed.slice(0,900)};
  const tier=analyzed.match(/Bonus:\s*([^*]{0,240})/i);
  if(tier)snap.bonusTierText=tier[1].trim();
  snap.signature=offerSignature(snap);
  return snap
}
function saveOfferVersionFromEntry(e,source){
  const snap=offerSnapshotFromEntry(e,source||'entry');
  if(!snap)return false;
  const all=loadOfferHistory();
  const key=offerHistoryKey(snap);
  const list=Array.isArray(all[key])?all[key]:[];
  const exists=list.find(x=>x.signature===snap.signature);
  if(exists)Object.assign(exists,{...snap,id:exists.id,savedAt:td()});
  else list.unshift(snap);
  all[key]=list.sort((a,b)=>(b.savedAt||'').localeCompare(a.savedAt||'')).slice(0,12);
  saveOfferHistory(all);
  return true
}
function offerHistoryForBank(bank){
  const all=loadOfferHistory();
  const key=offerHistoryKey(bank);
  return Array.isArray(all[key])?all[key]:[]
}

function loadTermsArchive(){
  const raw=ld(TC_ARCHIVE_KEY,{});
  return raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{}
}
function saveTermsArchive(rows){
  const saved=sv(TC_ARCHIVE_KEY,rows&&typeof rows==='object'?rows:{});
  if(saved)window.BTTermsHistory?.queueSync?.();
  return saved;
}
function termsArchiveKey(entry){return offerHistoryKey(entry)}
function termsArchiveSourceText(e){
  return String(e?.tcSourceRaw||e?.analysis?.rawText||e?.analyzedTC||'').trim()
}
function termsArchiveSnapshot(e,source){
  if(!e||!e.bank||!(e.id||e.entryId))return null;
  // An incomplete old T&C is still worth preserving; never invent verification.
  const raw=String(e.tcSourceRaw||e.analysis?.rawText||'').trim();
  let verified=false;
  if(raw.length>=120)try{verified=!!window.BTEligibilityGate?.validate?.({...e,tcSourceRaw:raw})?.ok}catch{}
  const copied=v=>v&&typeof v==='object'?JSON.parse(JSON.stringify(v)):v;
  // Keep the complete recorded cycle, including notes, tasks and lifecycle
  // events. Prior cycles are staged individually to avoid recursive copies.
  const {previousCycles,...cycle}=copied(e);
  return{
    ...cycle,
    id:'tc_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,7),
    bank:e.bank||'',
    accountType:normalizeAccountType(e.accountType)||inferAccountTypeForEntry(e)||'personal',
    entryId:e.entryId||e.id||'',opened:e.opened||'',bonus:Number(e.bonus||0),
    capturedAt:td(),termsVerifiedAt:e.termsVerifiedAt||e.eligibilityVerifiedAt||'',
    evidenceStatus:verified?'eligibility-evidence-validated':'saved-unverified',
    source:source||'account-cycle',schemaVersion:parseInt(e.schemaVersion||0,10)||0,
    promoSourceUrl:e.promoSourceUrl||'',feeScheduleSourceUrl:e.feeScheduleSourceUrl||'',
    tcSourceRaw:raw,feeScheduleRaw:e.feeScheduleRaw||'',
    financialRules:copied(e.financialRules)||null,
    eligibilityRules:copied(Array.isArray(e.eligibilityRules)?e.eligibilityRules:[]),
    eligibilityEvidenceText:e.eligibilityEvidenceText||'',eligibilityEvidenceSource:e.eligibilityEvidenceSource||'',
    currentCustomerEvidenceText:e.currentCustomerEvidenceText||'',
    couponEnrollmentDate:e.couponEnrollmentDate||'',offerEnrollmentDate:e.offerEnrollmentDate||'',
    churn:e.churn||'',churnability:e.churnability||'',churnBasis:e.churnBasis||'',
    churnRuleText:e.churnRuleText||'',churnReason:e.churnReason||'',
    churnDecisionSource:e.churnDecisionSource||'',churnDecisionConfidence:e.churnDecisionConfidence||'',
    eligibilityVerifiedAt:e.eligibilityVerifiedAt||'',sourceEligibilityBasis:e.sourceEligibilityBasis||'',
    churnPeriodValue:e.churnPeriodValue||0,churnPeriodUnit:e.churnPeriodUnit||'',
    eligibilityText:e.eligibilityText||'',
    completeBonusText:e.completeBonusText||'',payoutTimingText:e.payoutTimingText||'',
    monthlyFeeYNText:e.monthlyFeeYNText||'',monthlyFeeAmountText:e.monthlyFeeAmountText||'',
    monthlyFeeFrequency:e.monthlyFeeFrequency||'',
    monthlyFeeWaiverText:e.monthlyFeeWaiverText||'',avoidMonthlyFeeText:e.avoidMonthlyFeeText||'',
    monthlyFeeNoMonthlyServiceFee:e.monthlyFeeNoMonthlyServiceFee===true,
    earlyTerminationFeeText:e.earlyTerminationFeeText||'',closeRuleText:e.closeRuleText||'',
    closeRuleBasis:e.closeRuleBasis||'',closeRestrictionType:e.closeRestrictionType||'',
    minHoldDays:parseInt(e.minHoldDays||0,10)||0,
    earlyCloseFee:typeof e.earlyCloseFee==='number'?e.earlyCloseFee:null,
    expirationDateText:e.expirationDateText||''
  }
}
// Stable comparison excludes timestamp, random id and editing provenance.
// A corrected fee schedule or churn rule becomes a *new saved revision*.
function termsArchiveSignature(x){
  if(!x||typeof x!=='object')return'';
  const {id,capturedAt,source,replacedAt,replacedByOpened,revisionAt,...meaning}=x;
  return JSON.stringify(meaning);
}
function termsCycleToken(x){
  return [String(x?.entryId||''),String(x?.opened||''),termsArchiveSignature(x)].join('|')
}
function stageTermsArchive(all,e,source){
  const snap=termsArchiveSnapshot(e,source);
  if(!snap)return false;
  const key=termsArchiveKey(snap);
  const bucket=(all[key]&&typeof all[key]==='object')?all[key]:{bank:snap.bank,accountType:snap.accountType,current:null,versions:[]};
  const cur=bucket.current&&typeof bucket.current==='object'?bucket.current:null;
  if(cur&&cur.entryId===snap.entryId&&cur.opened===snap.opened&&termsArchiveSignature(cur)===termsArchiveSignature(snap))return false;
  let versions=Array.isArray(bucket.versions)?bucket.versions:[];
  if(cur){
    const previous={...cur,replacedAt:td(),replacedByOpened:snap.opened,revisionAt:td()};
    const token=termsCycleToken(previous);
    versions=[previous,...versions.filter(v=>termsCycleToken(v)!==token)];
    // Do not silently drop old T&C versions. Backup size limits will surface an
    // explicit save error rather than erasing a past enrolled promotion.
  }
  bucket.bank=snap.bank;bucket.accountType=snap.accountType;bucket.current=snap;bucket.versions=versions;
  all[key]=bucket;return true;
}
function saveTermsArchiveForNewCycle(e,source){
  const all=loadTermsArchive();
  return stageTermsArchive(all,e,source)?saveTermsArchive(all):false;
}
function commitEntriesWithArchive(rows,extraWrites={}){
  if(!Array.isArray(rows))throw Error('Account records must be a list.');
  if(Object.keys(extraWrites).some(key=>!undoStorageKeys().includes(key)))throw Error('Unsupported supporting history write.');
  // Parse strictly: a damaged archive must never be silently replaced by {}.
  const archiveRaw=localStorage.getItem(TC_ARCHIVE_KEY),entryRaw=localStorage.getItem(SK);
  const all=archiveRaw===null?{}:JSON.parse(archiveRaw),before=entryRaw===null?[]:JSON.parse(entryRaw);
  if(!all||typeof all!=='object'||Array.isArray(all)||!Array.isArray(before))throw Error('Stored history needs recovery before saving.');
  for(const bucket of Object.values(all))if(!bucket||typeof bucket!=='object'||Array.isArray(bucket)||(bucket.current!=null&&typeof bucket.current!=='object')||(bucket.versions!==undefined&&!Array.isArray(bucket.versions)))throw Error('Stored archive needs recovery before saving.');
  const identity=e=>String(e.id||e.entryId||'')+'|'+String(e.opened||'');
  const incoming=new Map(rows.map(e=>[identity(e),e]));
  let changed=false;
  const stage=(e,source)=>{
    if(!e||typeof e!=='object')return;
    for(const cycle of (Array.isArray(e.previousCycles)?e.previousCycles:[])){
      if(cycle&&typeof cycle==='object')stage({...cycle,bank:cycle.bank||e.bank,accountType:cycle.accountType||e.accountType,entryId:cycle.entryId||cycle.id||e.id},'retained-prior-cycle');
    }
    changed=stageTermsArchive(all,e,source)||changed;
  };
  for(const old of before){if(JSON.stringify(old)!==JSON.stringify(incoming.get(identity(old))))stage(old,'before-account-change');}
  const existing=new Map(before.map(e=>[identity(e),e]));
  for(const row of rows){if(JSON.stringify(row)!==JSON.stringify(existing.get(identity(row))))stage(row,'account-save');}
  const writes={...extraWrites,[SK]:JSON.stringify(rows)};
  if(changed)writes[TC_ARCHIVE_KEY]=JSON.stringify(all);
  window.BTPersistence.commit(localStorage,writes);
  if(changed)window.BTTermsHistory?.queueSync?.();
  return true;
}
function backfillStoredTermsArchive(){
 // Non-destructive migration: read existing Tracker and churn records, add only
 // missing archived revisions. Never change dates, amounts or saved rules.
 if(!Array.isArray(entries)||!entries.length)return 0;
 const all=loadTermsArchive();let added=0;
 for(const e of entries){
  const snap=termsArchiveSnapshot(e,'legacy-enrolled-record-backfill');
  if(!snap)continue;
  const key=termsArchiveKey(snap);
  const bucket=all[key]&&typeof all[key]==='object'?all[key]:{bank:snap.bank,accountType:snap.accountType,current:null,versions:[]};
  const cur=bucket.current&&typeof bucket.current==='object'?bucket.current:null;
  const versions=Array.isArray(bucket.versions)?bucket.versions:[];
  const exists=[cur,...versions].some(v=>v&&v.entryId===snap.entryId&&v.opened===snap.opened&&termsArchiveSignature(v)===termsArchiveSignature(snap));
  if(exists)continue;
  if(!cur){bucket.current=snap;}
  else if(String(snap.opened)>String(cur.opened)){
   bucket.versions=[cur,...versions];bucket.current=snap;
  }else{
   bucket.versions=[snap,...versions];
  }
  // Retain existing history: no reordering of eligibility clocks or overwrites.
  all[key]=bucket;added++;
 }
 if(added&&!saveTermsArchive(all))return 0;
 return added;
}
function termsArchiveRows(){
  const all=loadTermsArchive();
  return Object.values(all).filter(x=>x&&x.current).sort((a,b)=>String(a.current?.bank||a.bank||'').localeCompare(String(b.current?.bank||b.bank||'')))
}
function safeExternalUrl(v){
  const x=String(v||'').trim();
  return /^https?:\/\//i.test(x)?x:''
}
function eligibilityRuleStorageLabel(r){
  const p=parseInt(r?.periodValue||r?.churnPeriodValue||0,10)||0;
  const u=String(r?.periodUnit||r?.churnPeriodUnit||'').replace(/s$/,'');
  const b=window.BTEligibilityGate?.anchorLabel?.(window.BTEligibilityGate?.normalizeBasis?.(r?.basis||''))||String(r?.basis||'rule');
  const cond=window.BTEligibilityGate?.normalizeCondition?.(r?.condition||r?.appliesWhen);
  return (p?(p+' '+u+(p===1?'':'s')+' after '):'')+b+(cond?.type==='closed-with-negative-balance'?' · only if closed negative':'')
}

// Project all saved cycles without flattening or rewriting the stored history.
// Only account identity is inherited; event dates and financial facts never are.
function savedAccountCycles(owner){
 const result=[],stack=[{raw:owner,parent:null}],seen=new WeakSet();
 while(stack.length){
  const {raw,parent}=stack.pop();
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||seen.has(raw))continue;
  seen.add(raw);
  const row={...raw,bank:raw.bank||parent?.bank||'',accountType:raw.accountType||parent?.accountType||'',entryId:raw.entryId||raw.id||parent?.entryId||''};
  result.push(row);
  const prior=Array.isArray(raw.previousCycles)?raw.previousCycles:[];
  for(let i=prior.length-1;i>=0;i--)stack.push({raw:prior[i],parent:row});
 }
 return result;
}
function termsDisplayBuckets(){
 const rows=termsArchiveRows().map(x=>({...x,current:{...x.current},versions:[...(x.versions||[])]}));
 entries.forEach(e=>{
  if(!e?.bank)return;
  const identity=entryBankIdentity(e),found=rows.find(b=>entryBankIdentity(b.current||b).key===identity.key);
  const x={...e,accountType:identity.type,entryId:e.id,tcSourceRaw:String(e.tcSourceRaw||e.analysis?.rawText||''),_fromEntry:true};
  if(found){if(![found.current,...found.versions].some(v=>String(v.entryId||v.id||'')===String(x.entryId)&&v.opened===x.opened&&v.bonusRecd===x.bonusRecd&&v.closed===x.closed&&Number(v.bonus)===Number(x.bonus)&&String(v.tcSourceRaw||v.analysis?.rawText||'')===x.tcSourceRaw&&String(v.feeScheduleRaw||'')===String(x.feeScheduleRaw||'')))found.versions.push(x)}
  else rows.push({bank:e.bank,accountType:identity.type,current:x,versions:[]});
 });
 // Older replacement cycles may predate the dedicated terms archive. Their
 // saved facts and original text must remain discoverable in the same view.
 entries.forEach(owner=>savedAccountCycles(owner).slice(1).forEach(cycle=>{
  if(!cycle||typeof cycle!=='object')return;
  const prior={...cycle,bank:cycle.bank||owner.bank,entryId:cycle.entryId||cycle.id||owner.id,accountType:cycle.accountType||owner.accountType};
  const identity=entryBankIdentity(prior),found=rows.find(b=>entryBankIdentity(b.current||b).key===identity.key);
  if(found){if(![found.current,...found.versions].some(v=>String(v.entryId||v.id||'')===String(prior.entryId)&&v.opened===prior.opened&&v.bonusRecd===prior.bonusRecd&&v.closed===prior.closed&&Number(v.bonus)===Number(prior.bonus)&&String(v.tcSourceRaw||'')===String(prior.tcSourceRaw||'')))found.versions.push(prior);}
  else rows.push({bank:prior.bank,accountType:prior.accountType,current:prior,versions:[]});
 }));
 return rows.sort((a,b)=>String(a.current?.bank||a.bank).localeCompare(String(b.current?.bank||b.bank)));
}
function archiveDateValid(value){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(value||'')))return false;
  const date=new Date(value+'T00:00:00Z');
  return !Number.isNaN(date.getTime())&&date.toISOString().slice(0,10)===value;
}
function archiveHistoryIssues(e){
  const issues=[];
  if(!e?.opened)issues.push('Opening date not recorded');
  for(const [key,label] of [['opened','Opening'],['closed','Closing'],['bonusRecd','Bonus payment'],['reqMet','Requirements completion'],['couponEnrollmentDate','Enrollment']])if(e?.[key]&&!archiveDateValid(e[key]))issues.push(label+' date needs correction');
  if(!String(e?.tcSourceRaw||e?.analysis?.rawText||'').trim())issues.push('Original promotion text not saved');
  if(!String(e?.feeScheduleRaw||'').trim())issues.push('Original fee schedule not saved');
  if(!e?.promoSourceUrl)issues.push('Promotion source link not saved');
  if(!e?.feeScheduleSourceUrl)issues.push('Fee schedule source link not saved');
  if(e?.closed&&Number(e.bonus)>0&&!e.bonusRecd)issues.push('Bonus payment completion not recorded');
  if(!bonusPaymentLedgerValid(e))issues.push('Actual payment history needs review');
  return issues;
}
function renderArchiveHistoryReview(e,{compact=false}={}){
  const issues=archiveHistoryIssues(e);
  if(compact)return '<details class="archive-history-review bt3640-archive-review"><summary>History review · '+(issues.length?issues.length+' gaps':'Core records present')+'</summary><div>'+(issues.length?'<ul>'+issues.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul><button type="button" class="bt360-link" onclick="BTHistoryRepair.open()">Find saved evidence</button>':'<p>Saved evidence still needs to match your enrolled offer.</p>')+'</div></details>';
  return '<section class="archive-history-review'+(issues.length?' incomplete':'')+'"><b>History review · '+(issues.length?'Incomplete':'Core records present')+'</b>'
    +(issues.length?'<ul>'+issues.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul><p>Available facts will be preserved. Missing information needs your review; dates and terms are never guessed.</p>':'<p>Opening date, original promotion, fee schedule and source links are present. Saved evidence still needs to match your enrolled offer.</p>')+'</section>';
}
function archiveCloudStatusMarkup(){
  return '<div class="archive-cloud-state"><span data-cycle-cloud role="status">'+esc('Saved on this device · Manual iCloud files')+'</span><button type="button" class="btn-s" onclick="btOpenCloudBackup()">Backup & recovery</button></div>';
}
function closeCycleForSave(e,p){
  // A factual closure must never rewrite a previously recorded bonus or payment.
  if(p?.simpleCloseConfirmed)return {...e,closed:p.closeDate,monthlyFeeChecked:!!p.monthlyFeeChecked};
  const next={...e,opened:p.opened===undefined?(e.opened||''):p.opened,closed:p.closeDate,bonus:Number(p.actualBonus||0),monthlyFeeChecked:!!p.monthlyFeeChecked,feeChecked:true};
  if(Number(p.actualBonus||0)>0){next.bonusRecd=p.bonusDate||e.bonusRecd||'';next.reqMet=p.reqDate||e.reqMet||'';}
  if(p.enrollmentAtOpening&&next.opened&&!e.couponEnrollmentDate&&!e.offerEnrollmentDate){next.couponEnrollmentDate=next.opened;next.offerEnrollmentDate=next.opened;}
  return next;
}
function renderTermsCycle(x,previous=false){
  const originals=entries.flatMap(savedAccountCycles);
  const exact=originals.find(e=>String(e.id||e.entryId||'')===String(x.entryId||x.id||'')&&e.opened&&e.opened===x.opened&&entryBankIdentity(e).key===entryBankIdentity(x).key);
  if(exact){x={...exact,...x,...Object.fromEntries(['closed','bonusRecd','couponEnrollmentDate','offerEnrollmentDate'].map(k=>[k,x[k]||exact[k]||'']))};}
 const raw=String(x.tcSourceRaw||x.analysis?.rawText||'').trim(),promo=safeExternalUrl(x.promoSourceUrl),fee=safeExternalUrl(x.feeScheduleSourceUrl),rules=Array.isArray(x.eligibilityRules)?x.eligibilityRules:[];
 const copy=x.financialRules&&typeof x.financialRules==='object'?x.financialRules:null;
 const feeRaw=String(x.feeScheduleRaw||'').trim();
 let h='<div class="archive-cycle"><div class="research-report-top"><span class="research-kind">'+(previous?'Previous saved offer':'Saved offer')+'</span><b>'+(x.bonus?esc(fM(x.bonus)):'Bonus not saved')+'</b></div>';
 // Show only the two most relevant dates; missing evidence never becomes verified.
 h+='<dl class="research-dates bt-archive-key-dates">'+[['closed','Closed'],['bonusRecd','Bonus received']].map(([key,label])=>'<div><dt>'+label+'</dt><dd>'+esc(x[key]?fD(x[key]):'Not recorded')+'</dd></div>').join('')+'</dl>';
 // Advanced evidence remains available on demand, without technical diagnostics or backup controls in each card.
 h+='<details class="research-help bt-archive-more"><summary>More details</summary><dl class="research-dates">';
 h+='<div><dt>Account opened</dt><dd>'+esc(x.opened?fD(x.opened):'Not recorded')+'</dd></div>';
 if(x.reqMet)h+='<div><dt>Requirements completed</dt><dd>'+esc(fD(x.reqMet))+'</dd></div>';
 if(x.couponEnrollmentDate||x.offerEnrollmentDate)h+='<div><dt>Enrollment date</dt><dd>'+esc(fD(x.couponEnrollmentDate||x.offerEnrollmentDate))+'</dd></div>';
 h+='<div><dt>Promotion terms</dt><dd>'+esc(raw?'Saved':'Not saved')+'</dd></div>';
 if(x.termsVerifiedAt||x.capturedAt)h+='<div><dt>Terms reviewed</dt><dd>'+esc(fD(String(x.termsVerifiedAt||x.capturedAt).slice(0,10)))+'</dd></div>';
 h+='</dl>';
 const facts=[['Bonus requirements',x.completeBonusText],['Monthly fee',x.monthlyFeeAmountText||x.monthlyFeeYNText],['How to avoid the fee',x.monthlyFeeWaiverText||x.avoidMonthlyFeeText],['Closing / bonus retention',x.closeRuleText],['Payout timing',x.payoutTimingText],['Offer deadline',x.expirationDateText]];
 if(facts.some(([,v])=>v)||rules.length){
  h+='<details class="research-help"><summary>Saved requirements & fees</summary><dl class="archive-facts">';
  facts.forEach(([k,v])=>{if(v)h+='<div><dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd></div>'});
  if(rules.length)h+='<div><dt>Repeat eligibility · separate clocks</dt><dd>'+rules.map(r=>esc(eligibilityRuleStorageLabel(r))+(r?.evidenceText?'<small>'+esc(r.evidenceText)+'</small>':'')).join('<hr>')+'</dd></div>';
  h+='</dl><p class="research-caveat">Each rule belongs to this saved cycle. Current bank offers do not change its dates or fees.</p></details>';
 }
 if(copy)h+='<details class="research-help archive-original"><summary>Read complete structured terms · accounts, fees and churn</summary><div class="archive-raw">'+esc(JSON.stringify(copy,null,2))+'</div></details>';
 if(feeRaw)h+='<details class="research-help archive-original"><summary>Read original saved fee schedule</summary><div class="archive-raw">'+esc(feeRaw)+'</div></details>';
 if(promo||fee){h+='<div class="archive-links">';if(promo)h+='<a class="research-source" href="'+esc(promo)+'" target="_blank" rel="noopener noreferrer">Promotion source ↗</a>';if(fee)h+='<a class="research-source" href="'+esc(fee)+'" target="_blank" rel="noopener noreferrer">Fee schedule ↗</a>';h+='</div><p class="research-caveat">Live pages may change. Only the saved text describes this recorded cycle.</p>'}
 if(raw)h+='<details class="research-help archive-original"><summary>Read original saved promotion</summary><div class="archive-raw">'+esc(raw)+'</div></details>';
 if(!raw&&x.analyzedTC)h+='<details class="research-help"><summary>Saved analyzer summary · original terms missing</summary><div class="archive-raw">'+esc(x.analyzedTC)+'</div></details>';
 return h+'</details></div>';
}
function rTermsStorage(options={}){
 const q=String(storageSearch||'').trim().toLowerCase();
 const match=x=>[x.bank,x.accountType,x.opened,x.tcSourceRaw,x.completeBonusText,x.closeRuleText,x.avoidMonthlyFeeText].join(' ').toLowerCase().includes(q);
 const closedKeys=new Set(options.excludeClosed?entries.filter(e=>e.closed).map(e=>entryBankIdentity(e).key):[]);
 const rows=termsDisplayBuckets().filter(b=>!closedKeys.has(entryBankIdentity(b.current||b).key)).filter(b=>!q||[b.current,...b.versions].some(match));
 let h='<div class="research-shell archive-shell"><header class="research-intro"><span class="research-eyebrow">YOUR OFFER RECORDS</span><h2>T&C Archive</h2><p>The bank’s terms for each account and bonus cycle, kept together so you can find them later.</p>'+(window.BTICloudBackup?.isManualBackup?.()?'':'<button class="research-text-button" onclick="BTTermsHistory.open()">Cloud T&C history ↗</button>')+'</header><input class="sinput" type="text" id="terms-search" aria-label="Search stored terms" placeholder="Search stored T&C..." value="'+esc(storageSearch||'')+'" oninput="updateViewSearch(\'terms\',this.value,this.selectionStart)"><div class="research-coverage"><b>'+rows.length+' account group'+(rows.length===1?'':'s')+'</b><span>Original text and previous offers stay saved</span></div><details class="research-help"><summary>About saved terms</summary><p>Terms remain tied to the enrolled offer. Current promotions and community reports do not replace your original terms.</p></details>';
 if(options.embedded)h='<div class="research-shell archive-shell bt-archive-saved"><h3>Other saved offers</h3>';
 rows.forEach(bucket=>{
  const x=bucket.current||{},versions=bucket.versions||[];
  h+='<details class="archive-bank"><summary>'+bankLogo(x.bank||bucket.bank,true)+'<span><b>'+esc(x.bank||bucket.bank)+'</b><small>'+esc(x.accountType==='business'?'Business':'Personal')+' · '+(termsArchiveSourceText(x)?'Terms saved':'Terms not saved')+'</small></span><span class="archive-chevron" aria-hidden="true">⌄</span></summary><div class="archive-bank-body">'+renderTermsCycle(x);
  if(versions.length){h+='<details class="research-help archive-history"><summary>Previous T&C cycles and revisions <span>'+versions.length+'</span></summary>';versions.forEach(v=>h+='<details class="research-help"><summary>'+esc(v.opened?fD(v.opened):'Date not recorded')+(v.bonus?' · '+esc(fM(v.bonus)):'')+'</summary>'+renderTermsCycle(v,true)+'</details>');h+='</details>'}
  h+='</div></details>';
 });
 if(!rows.length)h+='<div class="research-empty">'+(q?'No saved terms match your search.':'Your saved offers will appear here after you add an account.')+'</div>';
 const references=loadCommunityDatapoints().filter(isOfferReference).filter(x=>!q||[x.bank,x.method,x.result].join(' ').toLowerCase().includes(q));
 if(references.length)h+='<details class="research-help archive-references"><summary>Older offer references · '+references.length+'</summary><p>These third-party summaries were previously listed under Datapoints. They are not your enrolled terms and may be out of date. Original records remain in your backup.</p>'+references.map(x=>'<article class="research-report"><span class="research-kind">Third-party reference · Date not provided</span><h3>'+esc(x.bank)+'</h3><p>'+esc(x.method)+'</p><a class="research-source" href="'+esc(safeExternalUrl(x.link))+'" target="_blank" rel="noopener noreferrer">Read reference ↗</a></article>').join('')+'</details>';
 return h+'</div>';
}
function archivedCycleSnapshot(e){
  if(!e)return null;
  const {previousCycles,...cycle}=deepCopy(e);
  return {...cycle,archivedAt:td(),tcSourceRaw:String(e.tcSourceRaw||e.analysis?.rawText||'')};
}

function nonRepeatableSourceText(e){
  return String([
    e?.eligibilityText,e?.analyzedTC,e?.completeBonusText,e?.notes,e?.churnReason,
    e?.analysis?.eligibilityText,e?.analysis?.churnReason,e?.analysis?.rawText,
    e?.profile?.eligibilityText,e?.profile?.churnReason
  ].filter(Boolean).join(' '));
}
function hasTimedChurnWindow(text){
  return /(?:within|during|past|last|preceding|previous)\s+(?:the\s+)?(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve|twenty[- ]?four|thirty[- ]?six)\s+(?:calendar\s+)?(?:months?|years?)/i.test(String(text||''))
    || /(?:\d+|one|two|three|four|five)\s+(?:months?|years?)\s+(?:before|prior|preceding)/i.test(String(text||''));
}
function isNonRepeatableEntry(e){
  if(!e)return false;
  if(e.churnable===true||/^(?:repeatable|churnable)$/i.test(String(e.churnability||'').trim()))return false;
  if(e.lifecycleState==='archived-nonrepeatable'||e.churnable===false||String(e.churnability||'').toLowerCase()==='not-repeatable')return true;
  if(window.BTEligibilityGate?.validate?.(e)?.ok&&window.BTEligibilityGate.decision(e)==='repeatable')return false;
  if(/\bfour[\s-]*leaf\b/i.test(String(e.bank||'')))return true;
  const raw=nonRepeatableSourceText(e);
  if(/once per lifetime|lifetime[- ]?like|not repeatable|one[- ]?time bonus only/i.test(raw))return true;
  return raw.split(/[.\n;]+/).some(sentence=>{
    const x=String(sentence||'').replace(/\s+/g,' ').trim();
    if(!x||hasTimedChurnWindow(x))return false;
    return /(?:must not|may not|cannot|can't|not eligible|ineligible|have not|has not)[^.;]{0,220}(?:previously received|ever received|prior bonus|received[^.;]{0,80}(?:this|a|an|new account|checking account)[^.;]{0,60}bonus)/i.test(x)
      || /(?:previously received|ever received)[^.;]{0,180}(?:not eligible|ineligible|may not|cannot|can't)/i.test(x);
  });
}
// Archive is a view of completed records, never a separate or deleted data store.
function isArchivedTrackerEntry(e){
  return !!e?.closed && isNonRepeatableEntry(e);
}
function normalizeNonRepeatableEntry(x){
  if(!x||!isNonRepeatableEntry(x))return x;
  x.churnable=false;
  x.churnability='not-repeatable';
  x.churnReason=String(x.churnReason||x.analysis?.churnReason||'Not repeatable under the saved eligibility terms').trim();
  x.churn='';
  if(x.closed){
    x.lifecycleState='archived-nonrepeatable';
    x.archived=true;
    x.archivedAt=x.archivedAt||x.closed;
    x.archiveReason=x.churnReason;
  }
  return x;
}

function churnDecisionForEntry(e){
  if(!e)return'';
  if(isNonRepeatableEntry(e))return'nonrepeatable';
  const churn=String(e.churn||'').trim();
  if(e.churnable===true||/^(?:repeatable|churnable)$/i.test(String(e.churnability||'').trim())||['180','1','2','3'].includes(churn)||parseInt(e.churnPeriodValue||0,10)>0)return'repeatable';
  return'';
}
const ELIGIBILITY_POLICY_FIELDS=[
  'churn','churnable','churnability','churnBasis','sourceEligibilityBasis','churnPeriodValue','churnPeriodUnit',
  'eligibilityRules','eligibilityScope','eligibilityText','eligibilityEvidenceText','eligibilityAnchorEvidenceText',
  'eligibilityEvidenceSource','currentCustomerExcluded','currentCustomerEvidenceText','mustCloseBeforeReapply',
  'reapplicationAction','churnReason','churnDecisionSource','churnDecisionConfirmedAt','termsVerifiedAt','tcSourceUpdatedAt'
];
let eligibilityPolicyRegistryCache=null;
let eligibilityPolicyEntriesRef=null;
let eligibilityRecordedCache=new WeakMap();
let eligibilityPolicyEntryCache=new WeakMap();
function invalidateEligibilityPolicyCache(){
  eligibilityPolicyRegistryCache=null;
  eligibilityPolicyEntriesRef=null;
  eligibilityRecordedCache=new WeakMap();
  eligibilityPolicyEntryCache=new WeakMap();
}
function recordedEligibilityForEntry(e){
  if(!e||typeof e!=='object')return null;
  if(eligibilityRecordedCache.has(e))return eligibilityRecordedCache.get(e);
  const result=window.BTEligibilityGate?.recorded?.(e)||null;
  eligibilityRecordedCache.set(e,result);
  return result;
}
// Product classification is independent of Personal/Business. Explicit user
// selection takes priority; no inference from restriction scope or notes.
function normalizeProductType(v){
  return ['checking','savings','money-market','combined','certificate','investment','unknown'].includes(String(v||'').toLowerCase())?String(v).toLowerCase():'';
}
function entryProductType(e){
  const selected=normalizeProductType(e?.productType);if(selected)return selected;
  const accounts=e?.financialRules?.accounts;const primary=Array.isArray(accounts)?accounts.find(a=>a?.role==='primary'):accounts?.primary;
  const text=[e?.productName,e?.accountName,e?.acct,e?.analysis?.acct,primary?.name,primary?.label,primary?.productName,primary?.type].filter(Boolean).join(' ').toLowerCase().replace(/[^a-z0-9]+/g,' ');
  const types=[];
  if(/\bchecking\b/.test(text))types.push('checking');
  if(/\bsavings?\b/.test(text.replace(/\bmoney market savings?\b/g,'')))types.push('savings');
  if(/\bmoney market\b|\bmma\b/.test(text))types.push('money-market');
  if(/\bcertificate of deposit\b|\bcd\b/.test(text))types.push('certificate');
  if(/\binvest(?:ing|ment|ments)?\b|\bbrokerage\b|\bwealth\b/.test(text))types.push('investment');
  return types.length>1?'combined':types[0]||'unknown';
}
function compatibleAccountProducts(a,b){
  const x=entryProductType(a),y=entryProductType(b);
  // Unknown remains a manual decision, not a guessed conflicting identity.
  return x==='unknown'||y==='unknown'||x===y;
}
function accountProductLabel(type){return ({checking:'Checking',savings:'Savings','money-market':'Money market',combined:'Combined products',certificate:'CD',investment:'Investment',unknown:'Not specified'})[type]||'Not specified'}
function eligibilityPolicyIdentity(e){
  try{return entryBankIdentity(e).key+'|'+entryProductType(e)}catch{}
  const bank=String(e?.bank||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const audience=normalizeAccountType(e?.accountType)||inferAccountTypeForEntry(e)||'personal';
  return bank+'|'+audience;
}
function eligibilityPolicyRecordedAt(e){
  const policyStamp=[e?.eligibilityPolicyRecordedAt,e?.termsVerifiedAt,e?.churnDecisionConfirmedAt,e?.tcSourceUpdatedAt,e?.updated]
    .map(x=>String(x||'').trim()).filter(Boolean).sort().at(-1);
  // Lifecycle activity does not make an old offer's eligibility rule newer.
  // When no policy-specific stamp exists, account opening is the offer vintage;
  // payout/closure are only last-resort dates for older imported records.
  return policyStamp||String(e?.opened||e?.bonusRecd||e?.closed||'').trim();
}
function eligibilityPolicyRegistry(){
  if(eligibilityPolicyRegistryCache&&eligibilityPolicyEntriesRef===entries)return eligibilityPolicyRegistryCache;
  const registry=new Map();
  (Array.isArray(entries)?entries:[]).forEach((entry,index)=>{
    if(!entry)return;
    const resolved=recordedEligibilityForEntry(entry);
    if(!resolved?.ok)return;
    const identity=eligibilityPolicyIdentity(entry),recordedAt=eligibilityPolicyRecordedAt(entry);
    const current=registry.get(identity);
    if(!current||recordedAt>current.recordedAt)registry.set(identity,{entry,index,resolved,recordedAt});
  });
  eligibilityPolicyRegistryCache=registry;
  eligibilityPolicyEntriesRef=entries;
  return registry;
}
function eligibilityPolicyEntry(e){
  if(!e)return e;
  const gate=window.BTEligibilityGate;
  if(!gate?.recorded)return e;
  if(eligibilityPolicyEntriesRef!==null&&eligibilityPolicyEntriesRef!==entries)invalidateEligibilityPolicyCache();
  if(typeof e==='object'&&eligibilityPolicyEntryCache.has(e))return eligibilityPolicyEntryCache.get(e);
  const identity=eligibilityPolicyIdentity(e);
  const localResolved=recordedEligibilityForEntry(e),localRecordedAt=eligibilityPolicyRecordedAt(e);
  let selectedRow=eligibilityPolicyRegistry().get(identity)||null;
  // Preserve the caller's own rule when timestamps tie, matching the former
  // per-call sort without rescanning every account.
  if(localResolved?.ok&&(!selectedRow||localRecordedAt>=selectedRow.recordedAt))selectedRow={entry:e,index:-1,resolved:localResolved,recordedAt:localRecordedAt};
  const selected=selectedRow?.entry;
  if(!selected||selected===e){if(typeof e==='object')eligibilityPolicyEntryCache.set(e,e);return e;}
  const out={...e};
  ELIGIBILITY_POLICY_FIELDS.forEach(key=>{
    if(!Object.prototype.hasOwnProperty.call(selected,key))return;
    const value=selected[key];
    out[key]=Array.isArray(value)?value.map(x=>x&&typeof x==='object'?{...x}:x):value;
  });
  // Always materialize the selected policy's resolved rules in this read-only
  // overlay. Otherwise stale rules on an older account could outrank newer
  // recorded wording that did not yet have an eligibilityRules array.
  out.eligibilityRules=(selectedRow.resolved.rules||[]).map(rule=>({
    id:rule.id||'',basis:rule.basis||'',periodValue:Number(rule.period?.value||0),periodUnit:rule.period?.unit||'',
    evidenceText:rule.evidenceText||rule.evidenceSentence||'',evidenceSource:rule.evidenceSource||'',
    scope:rule.scope||'',anchorDate:rule.anchorDate||'',anchorFallback:rule.anchorFallback||'',condition:rule.condition||null
  }));
  out.eligibilityPolicyRecordedAt=eligibilityPolicyRecordedAt(selected);
  out.eligibilityPolicySourceEntryId=selected.id||'';
  eligibilityRecordedCache.set(out,selectedRow.resolved);
  eligibilityPolicyEntryCache.set(e,out);
  return out;
}
function churnEligibilityValidation(e){
  try{if(window.BTEligibilityGate&&typeof window.BTEligibilityGate.recorded==='function')return recordedEligibilityForEntry(eligibilityPolicyEntry(e))}catch{}
  const decision=churnDecisionForEntry(e);
  if(decision==='nonrepeatable')return{ok:true,status:'legacy',decision};
  const basis=String(e?.sourceEligibilityBasis||e?.churnBasis||e?.analysis?.sourceEligibilityBasis||e?.analysis?.churnBasis||'').toLowerCase();
  const hasBasis=/bonus|open|clos/.test(basis);
  return{ok:decision==='repeatable'&&['180','1','2','3'].includes(String(e?.churn||'').trim())&&hasBasis,status:'legacy',decision};
}
try{window.btEligibilityPolicyEntry=eligibilityPolicyEntry;window.btRecordedEligibility=churnEligibilityValidation}catch{}
function hasSavedChurnDecision(e){
  return !!churnEligibilityValidation(e).ok;
}
function applyChurnDecisionFields(x){
  if(!x)return x;
  const decision=churnDecisionForEntry(x);
  if(decision==='nonrepeatable'){
    x.churnable=false;
    x.churnability='not-repeatable';
    x.churn='';
    x.churnReason=String(x.churnReason||x.analysis?.churnReason||'Not repeatable under the saved eligibility terms').trim();
  }else if(decision==='repeatable'){
    x.churnable=true;
    x.churnability='repeatable';
    x.archived=false;
    if(!x.closed&&x.lifecycleState==='archived-nonrepeatable')x.lifecycleState='';
  }
  return x;
}
function setModalChurnability(value){
  if(!modal)return;
  if(value==='nonrepeatable'){
    modal.churnable=false;
    modal.churnability='not-repeatable';
    modal.churn='';
    modal.churnReason=String(modal.churnReason||modal.analysis?.churnReason||modal.eligibilityText||'Not repeatable under the saved eligibility terms').trim();
  }else if(value==='repeatable'){
    modal.churnable=true;
    modal.churnability='repeatable';
    modal.churnReason=String(modal.churnReason||modal.analysis?.churnReason||modal.eligibilityText||'').trim();
  }else{
    modal.churnable=null;
    modal.churnability='';
    modal.churn='';
  }
  modal.churnDecisionSource=modal.analysis?'analyzer-reviewed':'user-confirmed';
  R();
}
function setModalChurnRule(value){
  if(!modal)return;
  modal.churn=String(value||'');
  modal.churnable=true;
  modal.churnability='repeatable';
  modal.churnDecisionSource=modal.analysis?'analyzer-reviewed':'user-confirmed';
}

function closeReadiness(e,closeDate=''){
  const items=[];
  const add=(ok,label,detail='',level='warn')=>items.push({ok:!!ok,label,detail,level});
  if(!e||!e.bank)return{label:'Manual Review',cls:'warn',items:[{ok:false,label:'Entry missing',detail:'Original tracker entry was not found.',level:'danger'}],warnings:['Entry missing']};
  if(e.closed&&isNonRepeatableEntry(e))return{label:'Closed / Archived',cls:'done',archived:true,items:[
    {ok:true,label:'Closed date saved',detail:fD(e.closed)},
    {ok:true,label:'Archive status',detail:'Non-repeatable offer'}
  ],warnings:[]};
  if(e.closed)return{label:'Closed / Waiting to Churn',cls:'done',items:[{ok:true,label:'Closed date saved',detail:fD(e.closed)}],warnings:[]};
  const safe=safeCloseDate(e);
  const raw=rawSafeDate(e);
  const base=closeBasisDate(e);
  const basis=closeRuleBasisFor(e);
  const ruleDays=closeRuleDaysFor(e);
  const calendarHold=window.BTFinancialRules?.closeHoldInfo(e);
  const target=closeDate||td();
  const warnings=[];
  const financial=window.BTFinancialRules?.validate(e);
  if(financial?.mode!=='legacy'&&financial)add(financial.ok,'Financial rules consistent',financial.ok?'Evidence and calculation fields agree':financial.issues.map(x=>x.message).join('; '),'danger');
  add(!!e.reqMet,'Requirement met date saved',e.reqMet?fD(e.reqMet):'Save Req Met before closing','danger');
  add(!!e.bonusRecd,'Bonus received',e.bonusRecd?fD(e.bonusRecd):'Do not close before the bonus posts','danger');
  if(window.BTFinancialRules?.paidBalanceReviewPeriods?.(e,target)?.length)add(false,'Saved balance window needs review','Confirm with the bank whether the balance condition still applies','warn');
  if(calendarHold){
    add(dB(target,calendarHold.reviewOn)<=0,'Calendar-month hold + safety buffer complete','Review on '+fD(calendarHold.reviewOn)+' · '+calendarHold.months+'-month anniversary '+fD(calendarHold.holdUntil),'danger');
  }else if(ruleDays>0||window.BTCloseRules?.calendarMonths?.(e)){
    add(!!base,'Close-rule start date available',base?closeRuleBasisLabel(basis)+' · '+fD(base):closeRuleBasisLabel(basis)+' is blank','danger');
    add(!!safe&&dB(target,safe)<=0,'Hold period + buffer complete',safe?('Safe close: '+fD(safe)+' · basis: '+closeRuleBasisLabel(basis)):'Safe-close date cannot be calculated','danger');
  }else{
    add(true,'No fixed close hold timer',e.closeRuleText?'Review close wording saved below':'No early-close countdown is set');
  }
  if(isNonRepeatableEntry(e))add(true,'Future eligibility','Non-repeatable offer — it will archive after closing');
  else{const recordedChurn=churnEligibilityValidation(e);add(!!e.churn||!!recordedChurn?.ok,'Eligibility rule saved',recordedChurn?.ok?(recordedChurn.rules.length+' recorded waiting period'+(recordedChurn.rules.length===1?'':'s')+' · actual event dates control the countdown'):e.churn?((e.churn==='180'?'180 days':e.churn+' year')+' saved waiting period'):'Add an eligibility rule','warn');}
  const hasMonthlyFee=(window.BTFinancialRules?.summarize(e).feeRisk===true)||/(yes|\$|monthly|service fee|maintenance fee)/i.test(String(e.monthlyFeeYNText||'')+' '+String(e.avoidMonthlyFeeText||''));
  add(!hasMonthlyFee||!!e.monthlyFeeChecked,'Monthly fee checked',hasMonthlyFee?(e.monthlyFeeChecked?'Confirmed before close':'Check next fee/statement timing before close'):'No monthly fee risk detected from saved fields','warn');
  items.forEach(x=>{if(!x.ok)warnings.push(x.label+(x.detail?': '+x.detail:''))});
  let label='Safe to Close',cls='safe';
  if(warnings.some(w=>/bonus received|requirement met|hold period|calendar-month hold|start date/i.test(w))){label='Do Not Close Yet';cls='danger'}
  else if(warnings.length){label='Close Soon';cls='warn'}
  return{label,cls,items,warnings,safeDate:safe,rawDate:raw,basis}
}
function cleanDisplayText(v){
  return String(v||'').replace(/\\n/g,'\n').replace(/\r/g,'').replace(/[ \t]+/g,' ').replace(/\n{3,}/g,'\n\n').trim()
}
function shortCleanText(v,max=180){
  const t=cleanDisplayText(v).replace(/\s+/g,' ').trim();
  return t.length>max?t.slice(0,max-1).trim()+'…':t
}
function renderCleanPlanCard(o){
  if(!o)return'';
  const cls=esc(o.cls||'');
  const rows=(o.rows||[]).filter(r=>r&&r.value!==undefined&&r.value!==null&&String(r.value).trim()!=='');
  const notes=(o.notes||[]).filter(Boolean).map(x=>shortCleanText(x,220));
  let h='<div class="clean-plan-card '+cls+(o.compact?' compact':'')+'">';
  h+='<div class="clean-plan-head"><div><div class="clean-plan-title">'+esc(o.title||'Plan')+'</div>'+(o.sub?'<div class="clean-plan-sub">'+esc(o.sub)+'</div>':'')+'</div>'+(o.chip?'<span class="clean-plan-chip '+cls+'">'+esc(o.chip)+'</span>':'')+'</div>';
  if(rows.length){
    h+='<div class="clean-plan-rows">';
    rows.forEach(r=>{h+='<div class="clean-plan-row '+esc(r.cls||'')+'"><span>'+esc(r.label||'')+'</span><b>'+esc(shortCleanText(r.value,160))+'</b></div>'});
    h+='</div>'
  }
  if(notes.length){
    h+='<div class="clean-plan-notes">'+notes.slice(0,3).map(x=>'<div>• '+esc(x)+'</div>').join('')+'</div>'
  }
  h+='</div>';
  return h
}
function closePlanForEntry(e){
  if(!e||!e.bank)return null;
  const ready=closeReadiness(e);
  const safe=safeCloseDate(e);
  const calendarHold=window.BTFinancialRules?.closeHoldInfo(e);
  const rows=[];
  const notes=[];
  const row=(label,value,cls='')=>rows.push({label,value,cls});
  if(e.closed){
    row('Closed',fD(e.closed),'ok');
    if(isNonRepeatableEntry(e)){
      row('Archive','Non-repeatable offer','ok');
      return{title:'Archive',sub:'Closed record saved',chip:'Archived',cls:'done',rows,notes:['No churn countdown or reopen date was created.'],compact:true}
    }
    row('Churn ready',churnReadyDate(e)?fD(churnReadyDate(e)):'Not calculated');
    return{title:'Close Check',sub:'Closure saved',chip:ready.label,cls:ready.cls,rows,notes,compact:true}
  }
  const ruleDays=closeRuleDaysFor(e);
  const basis=closeRuleBasisFor(e);
  const buffer=closeBufferDaysFor(e);
  const verifiedPolicy=knownClosePolicy(e);
  if(calendarHold){
    row(calendarHold.months+'-month hold until',fD(calendarHold.holdUntil));
    row('Closure review',fD(calendarHold.reviewOn),daysUntilSafe(e)===0?'ok':'warn');
  }else row('Earliest close',safe?fD(safe):'Review terms',safe&&daysUntilSafe(e)<=0?'ok':safe?'warn':'bad');
  if(calendarHold){row('Rule',calendarHold.months+' calendar months from '+closeRuleBasisLabel(calendarHold.basis)+' + '+calendarHold.bufferDays+'-day planning buffer');}
  else if(window.BTCloseRules?.calendarMonths?.(e))row('Rule','Add the '+closeRuleBasisLabel(basis)+' to calculate the hold','warn');
  else if(ruleDays>0){
    if(verifiedPolicy&&basis==='opened')row('Rule','Day '+(ruleDays+buffer)+' from opening');
    else row('Rule',ruleDays+' days from '+closeRuleBasisLabel(basis)+(buffer?' + '+buffer+' day safety':''));
  }else row('Rule',e.closeRestrictionType==='payout-only'?'Keep open until bonus posts':'No close restriction found','ok');
  row('Final check',e.bonusRecd?'Bonus posted · check pending activity':'Wait for bonus to post',e.bonusRecd?'':'bad');
  if(e.closeRuleText&&!verifiedPolicy&&!ruleDays)notes.push(shortCleanText(e.closeRuleText,120));
  if(isNonRepeatableEntry(e))notes.push('After closing, this record will be archived because the offer is not repeatable.');
  return{title:'Close Check',sub:'Closure requirements',chip:ready.label,cls:ready.cls,rows,notes:notes.slice(0,2),compact:true}
}
function renderClosePlan(e){
  return renderCleanPlanCard(closePlanForEntry(e))
}

function closeFlowRecommendedMode(e,preferred){
  return 'actual'
}
function closeFlowDefaultDate(e,mode){
  return td()
}
function closeFlowModeReason(e,mode){
  if(!e)return'Entry needs manual review.';
  if(e.closed)return'This entry already has a closed date saved.';
  const ready=closeReadiness(e);
  return ready.warnings?.length ? 'Review the warnings below, then close only if the bank is truly closed.' : 'Closure is recorded separately from the T&C eligibility clock.'
}
function normalizeEntryHistoryList(list){
  return (Array.isArray(list)?list:[]).filter(x=>x&&typeof x==='object').map(x=>({
    at:String(x.at||x.date||'').trim(),
    type:String(x.type||x.action||'').trim(),
    title:String(x.title||x.label||'').trim(),
    detail:String(x.detail||x.note||'').trim()
  })).filter(x=>x.at||x.title||x.detail).slice(-80)
}
function normalizeAnalyzerHistoryList(list){
  return (Array.isArray(list)?list:[]).filter(x=>x&&typeof x==='object').map(x=>({
    schema:String(x.schema||'analyzer-review-v1'),
    version:String(x.version||''),
    engineVersion:String(x.engineVersion||''),
    sourceKind:String(x.sourceKind||''),
    sourceId:String(x.sourceId||''),
    sourceLength:parseInt(x.sourceLength||0,10)||0,
    analyzedAt:String(x.analyzedAt||x.date||''),
    bank:String(x.bank||''),
    accountType:String(x.accountType||''),
    selectedBonus:parseInt(x.selectedBonus||0,10)||0,
    tiered:!!x.tiered,
    bonusTierText:String(x.bonusTierText||''),
    reviewFlags:Array.isArray(x.reviewFlags)?x.reviewFlags.slice(0,20):[],
    profileFallbacks:Array.isArray(x.profileFallbacks)?x.profileFallbacks.slice(0,20):[],
    appliedFields:Array.isArray(x.appliedFields)?x.appliedFields.slice(0,40):[],
    selectedTimers:Array.isArray(x.selectedTimers)?x.selectedTimers.slice(0,40):[],
    sourceSnippets:Array.isArray(x.sourceSnippets)?x.sourceSnippets.slice(0,18):[]
  })).filter(x=>x.analyzedAt||x.appliedFields.length||x.reviewFlags.length).slice(-20)
}
function renderAnalyzerHistory(e){
  const hist=normalizeAnalyzerHistoryList(e?.analyzerHistory);
  const latest=e?.analysis&&typeof e.analysis==='object'?e.analysis:(hist.length?hist[hist.length-1]:null);
  if(!latest&&!hist.length)return'';
  const flags=Array.isArray(latest?.reviewFlags)?latest.reviewFlags:[];
  const fields=Array.isArray(latest?.appliedFields)?latest.appliedFields:[];
  const timers=Array.isArray(latest?.selectedTimers)?latest.selectedTimers:[];
  const d=latest?.analyzedAt?new Date(latest.analyzedAt):null;
  const when=d&&!isNaN(d)?d.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}):'';
  let h='<div class="bt-history-card analyzer-history-card"><div class="bt-history-title">Analyzer review</div>';
  h+='<div class="bt-history-row"><div><b>'+esc((latest?.version?('Wizard v'+latest.version):'Review saved'))+'</b><span>'+esc([fields.length?(fields.length+' approved field'+(fields.length!==1?'s':'')):'No fields listed',timers.length?(timers.length+' timer'+(timers.length!==1?'s':'')):'no timers'].join(' · '))+'</span></div><em>'+esc(when||'')+'</em></div>';
  if(flags.length)h+='<div class="tc-body" style="margin-top:6px">'+flags.slice(0,5).map(x=>'* '+esc(x)).join('\n')+'</div>';
  h+='</div>';
  return h
}
function historyEventTitle(type){
  const map={actual_close:'Account closed',still_open:'Marked still open',bonus_received:'Bonus received',bonus_payment_partial:'Partial payment received',bonus_payment_voided:'Payment receipt voided',stage_exception:'Lifecycle exception',bonus_received_cleared:'Bonus received cleared',req_met:'Requirements completed',req_met_cleared:'Requirement completion cleared',entry_saved:'Entry saved',analyzer_applied:'Analyzer review applied',checklist_completed:'Checklist completed',checklist_reopened:'Checklist reopened',checklist_added:'Checklist item added',timer_completed:'Timer completed',timer_reopened:'Timer reopened',timer_added:'Timer added',timer_updated:'Timer updated'};
  return map[type]||'Tracker update'
}
function appendEntryHistory(x,type,detail){
  if(!x||typeof x!=='object')return x;
  const list=normalizeEntryHistoryList(x.history);
  list.push({at:new Date().toISOString(),type:String(type||'update'),title:historyEventTitle(type),detail:String(detail||'').trim()});
  x.history=list.slice(-80);
  return x
}
function timelineRowsForEntry(e){
  const stored=normalizeEntryHistoryList(e?.history).map((ev,i)=>({...ev,_synthetic:false,_seq:i}));
  const types=new Set(stored.map(x=>String(x.type||'')));
  const rows=stored.slice();
  const add=(at,type,title,detail)=>{
    if(!at||types.has(type))return;
    rows.push({at:String(at),type,title,detail,_synthetic:true,_seq:rows.length});
    types.add(type)
  };
  add(e?.opened,'account_opened','Account opened','Bonus cycle started');
  if(e?.fundedDate||e?.fundedAt)add(e.fundedDate||e.fundedAt,'funding_completed','Funding completed','Funding milestone recorded');
  add(e?.reqMet,'req_met','Requirements completed','Qualification requirements recorded as complete');
  add(e?.bonusRecd,'bonus_received','Bonus received',(bonusPaidAmount(e)?fM(bonusPaidAmount(e))+' posted':'Bonus payment recorded'));
  add(e?.closed,'actual_close','Account closed',isNonRepeatableEntry(e)?'Cycle archived · non-repeatable offer':'Cooldown eligibility clock started');
  const stamp=v=>{
    if(!v)return 0;
    const raw=/^\d{4}-\d{2}-\d{2}$/.test(String(v))?String(v)+'T12:00:00':String(v);
    const d=new Date(raw);return isNaN(d)?0:d.getTime()
  };
  return rows.sort((a,b)=>stamp(b.at)-stamp(a.at)||(b._seq-a._seq)).slice(0,12)
}
function timelineWhen(v){
  if(!v)return'';
  if(/^\d{4}-\d{2}-\d{2}$/.test(String(v))){try{return fD(v)}catch{}}
  const d=new Date(v);
  return !isNaN(d)?d.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}):String(v)
}
function renderEntryHistory(e){
  const list=timelineRowsForEntry(e);
  if(!list.length)return'';
  let h='<div class="bt-history-card bt-timeline-card"><div class="bt-history-title">Activity Timeline</div><div class="bt-timeline">';
  list.forEach(ev=>{
    h+='<div class="bt-timeline-item'+(ev._synthetic?' milestone':'')+'"><i class="bt-timeline-dot"></i><div class="bt-timeline-copy"><div class="bt-timeline-top"><b>'+esc(ev.title||historyEventTitle(ev.type))+'</b><em>'+esc(timelineWhen(ev.at))+'</em></div><span>'+esc(ev.detail||'Saved update')+'</span></div></div>'
  });
  h+='</div></div>';
  return h
}
function lifecycleSteps(e){
  const safe=safeCloseDate(e);
  const churn=churnReadyDate(e);
  const steps=[
    {key:'opened',label:'Opened',done:!!e?.opened,date:e?.opened||''},
    {key:'funded',label:'Funded',done:!!(e?.fundedDate||e?.fundedAt||e?.fundingCompleted||e?.fundedDone),date:e?.fundedDate||e?.fundedAt||''},
    {key:'req',label:'Req Met',done:!!e?.reqMet,date:e?.reqMet||''},
    {key:'bonus',label:'Bonus',done:!!e?.bonusRecd,date:e?.bonusRecd||''},
    {key:'safe',label:'Safe Close',done:!!(e?.closed||(safe&&dB(td(),safe)<=0)),date:safe||''},
    {key:'closed',label:'Closed',done:!!e?.closed,date:e?.closed||'',planned:false}
  ];
  if(isNonRepeatableEntry(e))steps.push({key:'archive',label:'Archived',done:!!e?.closed,date:e?.closed||'',planned:false});
  else steps.push({key:'churn',label:'Churn',done:!!(e?.closed&&churn&&dB(td(),churn)<=0),date:churn||''});
  return steps
}
function renderLifecycleStepper(e){
  if(!e||!e.bank)return'';
  const steps=lifecycleSteps(e);
  let h='<div class="bt-life"><div class="bt-life-title">Lifecycle</div><div class="bt-life-steps">';
  steps.forEach(st=>{
    const cls=st.done?'done':'todo';
    const sub=st.date?fD(st.date):(st.key==='funded'?'Optional':'Pending');
    h+='<div class="bt-life-step '+cls+'"><i>'+esc(st.done?'✓':'•')+'</i><b>'+esc(st.label)+'</b><span>'+esc(sub)+'</span></div>'
  });
  h+='</div></div>';
  return h
}


function cleanPlanText(v){
  return String(v||'').replace(/[•·]/g,' * ').replace(/\s+/g,' ').trim()
}
function splitPlanLines(v){
  return String(v||'')
    .replace(/\r/g,'\n')
    .split(/\n|;|\s+\*\s+|\s+\|\s+|\s+\/\s+| OR /i)
    .map(cleanPlanText)
    .map(x=>x.replace(/^\*+\s*/,'').trim())
    .filter(Boolean)
}
function normalizeMoneyToken(v){
  return String(v||'').replace(/\s+/g,'').replace(/\.00\b/,'')
}
function normalizeWaiverPhrase(s){
  let x=cleanPlanText(s);
  x=x.replace(/\bw\s*\/\s*/ig,'with ');
  x=x.replace(/\bDD\b/g,'direct deposit');
  x=x.replace(/\/mo\b/ig,' per month');
  x=x.replace(/\bmo\b/ig,'month');
  x=x.replace(/\bavg\b/ig,'average balance');
  x=x.replace(/\s+or\s+/ig,' OR ');
  x=x.replace(/\s+\/\s+/g,' OR ');
  x=x.replace(/^waived?\s*(?:with)?\s*/i,'Waived with ');
  x=x.replace(/^waiver\s*(?:with)?\s*/i,'Waived with ');
  x=x.replace(/Waived with\s+with\s+/i,'Waived with ');
  return cleanPlanText(x)
}
function monthlyTextScope(e){
  return String([
    e?.monthlyFeeYNText,
    e?.avoidMonthlyFeeText,
    e?.monthlyFeeWaiverText,
    e?.notes,
    e?.dataPoint,
    e?.completeBonusText,
    e?.eligibilityText,
    e?.analyzedTC
  ].filter(Boolean).join('\\n'))
}
function segmentMonthlyText(e){
  const raw=monthlyTextScope(e);
  const base=[];
  splitPlanLines(raw).forEach(x=>base.push(x));
  raw.split(/(?<=[.!?])\s+|\n+|;+/).forEach(sentence=>{
    const s=cleanPlanText(sentence);
    if(!s)return;
    if(/waiv|avoid|monthly|maintenance|service charge|service fee|paper statement|statement fee|quarterly|\$[0-9]|avg|balance|\/mo|\bDD\b|direct deposit/i.test(s)){
      s.split(/\s+\/\s+/).map(cleanPlanText).filter(Boolean).forEach(part=>base.push(part));
      const m=s.match(/(?:waived?|waiver|avoid(?:ed)?)(?:\s+w\/|\s+with|\s+by)?\s*[:\-]?\s*([\s\S]{0,260})/i);
      if(m&&m[1])base.push('Waived with '+m[1]);
    }
  });
  return Array.from(new Set(base.map(cleanPlanText).filter(Boolean))).slice(0,50)
}
function isUnrelatedFeeLine(x){
  return /overdraft|wire|atm|cashier|stop payment|returned|nsf|foreign|replacement card/i.test(x||'')
}
function isBonusRequirementNoise(x){
  const s=String(x||'');
  return /(bonus|debit txns?|transactions?|\btxn\b|activate debit|within\s+\d+\s+days|req(?:uirement)?|direct deposit within|DD within|\bDD\b\s*\$|fee if closed|closed\s*<|early close|closing fee|clawback|must open both)/i.test(s)
    && !/(waiv|avoid|monthly|maintenance|service fee|service charge|paper statement|statement fee|average balance|avg|minimum balance|\$[0-9][0-9,]*(?:\.\d{1,2})?\s*(?:\/mo|per month|monthly)|fee\s+if\s*<|fee\s+if\s+below|below\s+\$)/i.test(s)
}
function hasMonthlyFeeWaiverContext(s){
  s=String(s||'');
  return /(waiv|avoid|monthly|maintenance|service fee|service charge|account fee|paper statement|statement fee|fee can be waived|no monthly|per month|\/mo|fee\s+if\s*<|fee\s+if\s+below|below\s+\$|minimum balance|average balance|avg balance|savings fee|checking fee)/i.test(s)
}
function isRequirementOnlyMonthlyNoise(s){
  s=String(s||'');
  return /(\bDD\b|direct deposits?|debit txns?|transactions?|\btxn\b|activate debit|within\s+\d+\s+days|must open both|bonus requirement)/i.test(s)
    && !hasMonthlyFeeWaiverContext(s)
}
function extractFeeIfBelowPhrase(s){
  s=String(s||'');
  const m=s.match(/(?:[A-Za-z][A-Za-z ]{0,40}\s+fee\s+if\s*<\s*\$\s*[0-9][0-9,]*(?:\.\d{1,2})?|fee\s+if\s+below\s*\$\s*[0-9][0-9,]*(?:\.\d{1,2})?|below\s+\$\s*[0-9][0-9,]*(?:\.\d{1,2})?)/i);
  return m?cleanPlanText(m[0]):''
}
function noMonthlyFeeDetected(e){
  const direct=String(e?.monthlyFeeYNText||'');
  const scope=monthlyTextScope(e);
  return /(?:no|none|waived|free)[^.]{0,60}(?:monthly|maintenance|service)\s+fee|(?:monthly|maintenance|service)\s+fee[^.]{0,50}(?:no|none|\$0|zero)|no\s+minimum\s+balance\s+requirement/i.test(direct)
    || /no\s+monthly\s+(?:service\s+)?fee|no\s+monthly\s+maintenance\s+fee|\$0\s+monthly/i.test(scope)
}
function feeCandidateSentences(e){
  const parts=segmentMonthlyText(e);
  const feeWords=/(monthly|maintenance|service fee|service charge|paper statement|statement fee|quarterly|monthly account fee|maintenance charge|account fee|fee period|cycle fee)/i;
  return parts.filter(x=>feeWords.test(x)&&!isUnrelatedFeeLine(x)&&!/(closed?\s*<|early close|closing fee|fee if closed|closed within)/i.test(x)).slice(0,20)
}
function extractFeeAmounts(e){
  const out=[];
  feeCandidateSentences(e).forEach(s=>{
    const matches=[...s.matchAll(/\$\s*[0-9][0-9,]*(?:\.\d{1,2})?/g)];
    matches.forEach(m=>{
      const amt=normalizeMoneyToken(m[0]);
      if(!out.some(x=>x.amount===amt&&x.text===s))out.push({amount:amt,text:s});
    })
  });
  return out.slice(0,6)
}
function detectMonthlyFeeFrequency(e){
  const scope=monthlyTextScope(e);
  if(/quarterly|per quarter|each quarter/i.test(scope))return'quarterly';
  if(/statement cycle|fee period|cycle fee/i.test(scope))return'statement-cycle';
  if(/monthly|per month|\/mo|maintenance fee|service fee/i.test(scope))return'monthly';
  return''
}
function extractMonthlyFeeAmountText(e){
  if(e?.monthlyFeeAmountText)return cleanPlanText(e.monthlyFeeAmountText);
  if(noMonthlyFeeDetected(e))return 'No monthly service fee saved';
  const fees=extractFeeAmounts(e);
  if(fees.length){
    const preferred=fees.find(x=>/(monthly|maintenance|service fee|monthly account fee|paper statement|statement fee|quarterly|service charge)/i.test(x.text))||fees[0];
    return preferred.text
  }
  const direct=cleanPlanText(e?.monthlyFeeYNText||'');
  if(direct&&!/^(yes|y|true|monthly fee[: ]*yes|service fee[: ]*yes)$/i.test(direct)&&!/not clearly stated/i.test(direct))return direct;
  return ''
}
function waiverCandidateSentences(e){
  const parts=segmentMonthlyText(e);
  const waiverWords=/(avoid|waive|waived|waiver|with\s+\$|w\/|no monthly|no service fee|minimum|daily|average|avg|ending|beginning|combined|balance|fee\s+if\s*<|fee\s+if\s+below|below\s+\$|savings fee|checking fee|direct deposit|\bDD\b|electronic deposit|debit card|card purchases|payment solutions|estatements?|paperless|military|student|age|senior|linked|relationship|rewards|smart rewards|roundup|\$[0-9][0-9,]*(?:\.\d{1,2})?\s*(?:avg|average|balance|\/mo|per month|monthly))/i;
  return parts
    .filter(x=>waiverWords.test(x)&&!isUnrelatedFeeLine(x))
    .filter(x=>!isBonusRequirementNoise(x)||/waiv|avoid|monthly|maintenance|service fee|service charge|paper statement|statement fee/i.test(x))
    .slice(0,28)
}
function extractBalanceWaiverText(e){
  if(e?.monthlyFeeWaiverAmountText)return cleanPlanText(e.monthlyFeeWaiverAmountText);
  const list=waiverCandidateSentences(e).filter(x=>!isRequirementOnlyMonthlyNoise(x));
  for(const s of list){
    const phrase=extractFeeIfBelowPhrase(s);
    if(phrase){
      const money=(phrase.match(/\$\s*[0-9][0-9,]*(?:\.\d{1,2})?/)||[''])[0];
      if(money)return normalizeMoneyToken(money)+' minimum balance / fee threshold'
    }
  }
  const balancePatterns=[
    /\$\s*[0-9][0-9,]*(?:\.\d{1,2})?[^.]{0,150}(?:minimum|daily|average|avg|ending|beginning|combined)[^.]{0,150}balance/i,
    /(?:minimum|daily|average|avg|ending|beginning|combined)[^.]{0,150}balance[^.]{0,150}\$\s*[0-9][0-9,]*(?:\.\d{1,2})?/i,
    /\$\s*[0-9][0-9,]*(?:\.\d{1,2})?\s*(?:avg|average)/i
  ];
  const activityPatterns=[
    /\$\s*[0-9][0-9,]*(?:\.\d{1,2})?[^.]{0,150}(?:direct deposits?|\bDD\b|electronic deposits?|payment solutions|card purchases|debit card purchases|\/mo|per month)/i,
    /(?:direct deposits?|\bDD\b|electronic deposits?|payment solutions|card purchases|debit card purchases)[^.]{0,150}\$\s*[0-9][0-9,]*(?:\.\d{1,2})?/i
  ];
  for(const s of list){
    for(const re of balancePatterns){
      const m=s.match(re);
      if(m)return normalizeWaiverPhrase(m[0])
    }
  }
  for(const s of list){
    if(!hasMonthlyFeeWaiverContext(s))continue;
    for(const re of activityPatterns){
      const m=s.match(re);
      if(m)return normalizeWaiverPhrase(m[0])
    }
  }
  return ''
}
function classifyMonthlyFeeWaiverType(text){
  const s=String(text||'');
  const types=[];
  if(/balance|avg|average|minimum|daily|combined/i.test(s))types.push('Balance');
  if(/direct deposit|\bDD\b|electronic deposit|\/mo|per month|monthly deposit/i.test(s))types.push('Direct deposit');
  if(/estatements?|paperless|paper statement/i.test(s))types.push('eStatements');
  if(/linked|relationship|qualifying account/i.test(s))types.push('Linked account');
  if(/card purchases|debit card|payment solutions/i.test(s))types.push('Card/payment activity');
  if(/military|student|senior|\bage\b|age-based|under\s+age|over\s+age/i.test(s))types.push('Age/military/student');
  return types.length?types.join(' / '):''
}
function extractExplicitWaiverText(e){
  if(e?.monthlyFeeWaiverText)return normalizeWaiverPhrase(e.monthlyFeeWaiverText);
  const parts=segmentMonthlyText(e);
  const found=[];
  parts.forEach(p=>{
    const s=cleanPlanText(p);
    if(/^(?:waived?|waiver|avoid)/i.test(s)||/(?:waived?|waiver|avoid)[^.;]{0,240}\$[0-9]/i.test(s)){
      found.push(normalizeWaiverPhrase(s.replace(/^[^:]*:\s*/,'')))
    }
  });
  const raw=monthlyTextScope(e);
  const m=raw.match(/(?:waived?|waiver|avoid(?:ed)?)(?:\s+w\/|\s+with|\s+by)?\s*[:\-]?\s*([\s\S]{0,260})/i);
  if(m&&m[1])found.push(normalizeWaiverPhrase('Waived with '+m[1].split(/[.\n]/)[0]));
  return Array.from(new Set(found.filter(Boolean))).find(x=>/\$[0-9]|estatements?|paperless|balance|direct deposit/i.test(x))||''
}
function extractAvoidFeeLines(e){
  const out=[];
  const explicit=extractExplicitWaiverText(e);
  if(explicit)out.push(explicit);
  splitPlanLines(e?.avoidMonthlyFeeText).forEach(x=>out.push(x));
  const analyzed=String(e?.analyzedTC||'');
  const m=analyzed.match(/MONTHLY FEE CAN BE AVOIDED WITH:\s*([\s\S]{0,1200}?)(?:\n[A-Z][A-Z \/]+:|\nREVIEW:|\nWORDING NORMALIZED:|\nSOURCE SNIPPETS:|$)/i);
  if(m)splitPlanLines(m[1]).forEach(x=>out.push(x));
  waiverCandidateSentences(e).forEach(s=>{
    if(/estatements?|paperless|paper statement/i.test(s))out.push(s);
    else if(/(?:avoid|waive|waived|waiver|w\/)/i.test(s))out.push(s);
    else if(/fee\s+if\s*<\s*\$|fee\s+if\s+below\s*\$|below\s+\$[0-9]/i.test(s)){const phrase=extractFeeIfBelowPhrase(s);if(phrase)out.push(phrase);}
    else if(/(?:minimum|daily|average|avg|ending|beginning|combined)[^.]{0,140}balance|\$\s*[0-9][0-9,]*(?:\.\d{1,2})?[^.]{0,140}(?:balance|avg|average)/i.test(s))out.push(s);
    else if(/direct deposits?|\bDD\b|electronic deposits?|card purchases|payment solutions|linked|relationship|military|student|senior|age|\$[0-9][0-9,]*(?:\.\d{1,2})?\s*\/mo/i.test(s)){
      if(hasMonthlyFeeWaiverContext(s)&&!isRequirementOnlyMonthlyNoise(s))out.push(s);
    }
  });
  const fee=String(e?.monthlyFeeYNText||'');
  if(/estatements?|paper statement|paperless/i.test(fee)&&!/estatements?|paperless/i.test(out.join(' ')))out.push('Use eStatements / paperless statements when available');
  const clean=Array.from(new Set(out.map(normalizeWaiverPhrase).filter(Boolean)))
    .filter(x=>x.length<420)
    .filter(x=>!isRequirementOnlyMonthlyNoise(x))
    .filter(x=>!isBonusRequirementNoise(x) || /waiv|avoid|monthly|maintenance|service fee|service charge|paper statement|statement fee|fee\s+if\s*<|fee\s+if\s+below|below\s+\$/i.test(x))
    .filter(x=>!/^\s*(yes|true|no)\s*$/i.test(x));
  const full=clean.find(x=>/^Waived with/i.test(x)&&((x.match(/\$/g)||[]).length>=2||/estatements?|paperless/i.test(x)));
  if(full)return [full].concat(clean.filter(x=>x!==full&&!/^Waived with/i.test(x)).slice(0,2));
  return clean.slice(0,4)
}
function deriveMonthlyFeeStructure(e){
  const feeText=extractMonthlyFeeAmountText(e);
  const waiverText=extractAvoidFeeLines(e).join(' OR ');
  const waiverAmount=extractBalanceWaiverText(e);
  const freq=detectMonthlyFeeFrequency(e);
  const noFee=noMonthlyFeeDetected(e);
  return{
    monthlyFeeAmountText:noFee?'$0':(feeText&&/^\$/.test(feeText)?feeText:''),
    monthlyFeeFrequency:freq||'monthly',
    monthlyFeeWaiverType:classifyMonthlyFeeWaiverType(waiverText||waiverAmount),
    monthlyFeeWaiverAmountText:waiverAmount||'',
    monthlyFeeWaiverText:waiverText||'',
    monthlyFeeNoMonthlyServiceFee:!!noFee
  }
}
function monthlyFeeKnownStatus(e){
  if(noMonthlyFeeDetected(e))return{kind:'none',label:'No Monthly Fee',cls:'safe'};
  const fees=extractFeeAmounts(e);
  const avoid=extractAvoidFeeLines(e);
  if(e?.monthlyFeeChecked)return{kind:'checked',label:'Fee Checked',cls:'safe'};
  if(fees.length||avoid.length||e?.monthlyFeeYNText||e?.avoidMonthlyFeeText||e?.monthlyFeeWaiverText||e?.notes)return{kind:'avoid',label:'Avoid Until Close',cls:'warn'};
  return{kind:'review',label:'Review Fee Terms',cls:'warn'}
}
function compactMonthlyFeeAmount(e){
  if(noMonthlyFeeDetected(e))return '$0';
  const sources=[];
  if(e?.monthlyFeeAmountText)sources.push(String(e.monthlyFeeAmountText));
  feeCandidateSentences(e).forEach(x=>sources.push(String(x||'')));
  sources.push(String(e?.monthlyFeeYNText||''));
  for(const raw of sources){
    const t=cleanPlanText(raw);
    let m=t.match(/\$\s*[0-9][0-9,]*(?:\.\d{1,2})?\s*(?=(?:monthly|per month|\/mo|monthly service|service fee|maintenance fee|account fee))/i);
    if(!m)m=t.match(/(?:monthly|service|maintenance|account)\s+(?:service\s+)?(?:fee|charge)[^$]{0,45}(\$\s*[0-9][0-9,]*(?:\.\d{1,2})?)/i);
    const token=m?(m[1]||m[0]):'';
    if(token){
      const money=(token.match(/\$\s*[0-9][0-9,]*(?:\.\d{1,2})?/)||[''])[0];
      if(money)return normalizeMoneyToken(money)
    }
    if(/^\s*\$\s*[0-9][0-9,]*(?:\.\d{1,2})?\s*$/.test(t))return normalizeMoneyToken(t)
  }
  return ''
}
function compactWaiverSummary(e){
  const raw=cleanPlanText([
    e?.monthlyFeeWaiverText,
    e?.avoidMonthlyFeeText,
    e?.monthlyFeeWaiverAmountText,
    ...extractAvoidFeeLines(e),
    extractBalanceWaiverText(e)
  ].filter(Boolean).join(' · '));
  if(!raw)return '';
  const out=[];
  const add=x=>{x=cleanPlanText(x);if(x&&!out.some(y=>y.toLowerCase()===x.toLowerCase()))out.push(x)};
  let m=raw.match(/\$\s*[0-9][0-9,]*(?:\.\d{1,2})?[^.·]{0,70}(?:minimum\s+daily\s+ending|daily\s+ending|average\s+daily|average|minimum|combined)?\s*balance/i)
      ||raw.match(/(?:minimum\s+daily\s+ending|daily\s+ending|average\s+daily|average|minimum|combined)\s*balance[^.·]{0,70}\$\s*[0-9][0-9,]*(?:\.\d{1,2})?/i);
  if(m){
    const money=(m[0].match(/\$\s*[0-9][0-9,]*(?:\.\d{1,2})?/)||[''])[0];
    if(money)add(normalizeMoneyToken(money)+' minimum balance')
  }
  m=raw.match(/\$\s*[0-9][0-9,]*(?:\.\d{1,2})?[^.·]{0,70}(?:direct deposits?|electronic deposits?|payroll deposits?)/i)
    ||raw.match(/(?:direct deposits?|electronic deposits?|payroll deposits?)[^.·]{0,70}\$\s*[0-9][0-9,]*(?:\.\d{1,2})?/i);
  if(m){
    const money=(m[0].match(/\$\s*[0-9][0-9,]*(?:\.\d{1,2})?/)||[''])[0];
    add((money?normalizeMoneyToken(money)+' ':'')+'direct deposit')
  }
  if(/linked|relationship|private client|qualifying account/i.test(raw))add(/chase/i.test(String(e?.bank||'')+' '+raw)?'Eligible Chase relationship':'Eligible linked account');
  if(/estatements?|paperless/i.test(raw))add('Paperless statements');
  if(/debit card|card purchases|payment solutions/i.test(raw))add('Qualifying card/payment activity');
  if(/military/i.test(raw))add('Eligible military status');
  if(/student/i.test(raw))add('Eligible student status');
  if(!out.length){
    const first=extractAvoidFeeLines(e)[0]||'';
    if(first)add(shortCleanText(first,88))
  }
  return out.slice(0,2).join(' or ')
}
function monthlyFeePlanForEntry(e){
  if(!e||!e.bank)return null;
  const state=monthlyFeeKnownStatus(e);
  const noFee=state.kind==='none';
  const fee=compactMonthlyFeeAmount(e);
  const waiver=compactWaiverSummary(e);
  const hasAny=!!(noFee||fee||waiver||e?.monthlyFeeYNText||e?.avoidMonthlyFeeText||e?.monthlyFeeWaiverText);
  if(!hasAny)return null;
  const rows=[];
  const row=(label,value,cls='')=>rows.push({label,value,cls});
  row('Fee',noFee?'No monthly fee':(fee?fee+' / month':'Review fee terms'),noFee?'ok':fee?'':'warn');
  if(!noFee)row('Waiver',waiver||'Not saved clearly',waiver?'':'warn');
  if(!noFee)row('Before close',e.monthlyFeeChecked?'Fee timing checked':'Check next statement',e.monthlyFeeChecked?'ok':'warn');
  const chip=noFee?'No Fee':(e.monthlyFeeChecked?'Checked':'Watch Fee');
  const cls=noFee||e.monthlyFeeChecked?'safe':'warn';
  return{title:'Fee Check',sub:noFee?'No fee action needed':'Monthly fees',chip,cls,rows,notes:[],compact:true}
}
function renderMonthlyFeePlan(e){
  return renderCleanPlanCard(monthlyFeePlanForEntry(e))
}

function renderBankProfileSummary(e){
  if(!e)return'';
  const items=[];
  const add=(label,value,cls='')=>items.push({label,value,cls});
  add('Opened',e.opened?fD(e.opened):'Add date',e.opened?'':'warn');
  if(e.closed){
    add('Closed',fD(e.closed),'ok');
    add('Bonus',e.bonusRecd?((e.bonus?fM(e.bonus)+' · ':'')+fD(e.bonusRecd)):(e.bonus?fM(e.bonus):'Not saved'),e.bonusRecd?'ok':'');
    if(isNonRepeatableEntry(e))add('Archive','Non-repeatable offer','ok');
    else{
      const cr=churnReadyDate(e);
      add('Churn ready',cr?fD(cr):'Not calculated',cr?'':'warn');
    }
  }else{
    add('Bonus',e.bonusRecd?((e.bonus?fM(e.bonus)+' · ':'')+fD(e.bonusRecd)):(e.bonus?fM(e.bonus)+' pending':'Pending'),e.bonusRecd?'ok':'warn');
    add('Requirement',e.reqMet?'Met '+fD(e.reqMet):'Pending',e.reqMet?'ok':'warn');
    const safe=safeCloseDate(e);
    add('Earliest close',safe?fD(safe):(e.closeRestrictionType==='payout-only'&&e.bonus?'After '+fM(e.bonus)+' posts':'Review terms'),safe&&daysUntilSafe(e)<=0?'ok':safe?'warn':'bad');
  }
  return '<div class="profile-summary">'+items.map(x=>'<div class="profile-summary-item '+esc(x.cls||'')+'"><span>'+esc(x.label)+'</span><b>'+esc(x.value)+'</b></div>').join('')+'</div>'
}

function renderOfferHistory(e){
  const hist=offerHistoryForBank(e);
  if(!hist.length)return'';
  let h='<details class="clean-details"><summary>Offer History <span>'+hist.length+'</span></summary><div class="clean-detail-body">';
  hist.slice(0,4).forEach((x,i)=>{
    const parts=[];
    if(x.bonusTierText)parts.push(shortCleanText(x.bonusTierText,120));else if(x.bonus)parts.push(fM(x.bonus));
    if(x.reqDays)parts.push(x.reqDays+'d req');
    if(x.minHoldDays)parts.push(x.minHoldDays+'d hold');
    if(x.opened)parts.push('opened '+fD(x.opened));
    h+='<div class="clean-mini-row"><b>'+esc(i===0?'Latest':'History')+'</b><span>'+esc(parts.join(' · ')||'Saved profile version')+(x.source?' · '+esc(shortCleanText(x.source,70)):'')+'</span></div>'
  });
  h+='</div></details>';
  return h
}

function loadProfileEvents(){
  return ld(PROFILE_EVT_KEY,[]).map(x=>({id:String(x.id||('evt_'+Math.random().toString(36).slice(2,8))),bank:String(x.bank||'').trim(),entryId:String(x.entryId||''),type:String(x.type||'').trim(),date:String(x.date||''),label:String(x.label||'').trim(),createdAt:String(x.createdAt||td())})).filter(x=>x.bank&&x.type)
}

function saveProfileEvents(rows){
  sv(PROFILE_EVT_KEY,(rows||[]).map(x=>({id:String(x.id||('evt_'+Math.random().toString(36).slice(2,8))),bank:String(x.bank||'').trim(),entryId:String(x.entryId||''),type:String(x.type||'').trim(),date:String(x.date||''),label:String(x.label||'').trim(),createdAt:String(x.createdAt||td())})).filter(x=>x.bank&&x.type))
}

function setProfileEvent(bank,entryId,type,date,label){
  if(!bank||!entryId||!type)return;
  let rows=loadProfileEvents().filter(x=>!(x.entryId===String(entryId)&&x.type===type));
  if(date)rows.unshift({id:'evt_'+Math.random().toString(36).slice(2,8)+Date.now().toString(36).slice(-5),bank:String(bank).trim(),entryId:String(entryId),type,date,label:String(label||'').trim(),createdAt:td()});
  saveProfileEvents(rows)
}

function syncProfileEventsFromEntry(e){
  if(!e||!e.id||!e.bank)return;
  setProfileEvent(e.bank,e.id,'opened',e.opened,'Account opened');
  setProfileEvent(e.bank,e.id,'reqMet',e.reqMet,'Requirements met');
  setProfileEvent(e.bank,e.id,'bonusReceived',e.bonusRecd,(bonusPaidAmount(e)||0)?('Bonus received · '+fM(bonusPaidAmount(e))):'Bonus received');
  setProfileEvent(e.bank,e.id,'closed',e.closed,'Account closed')
}

function getProfileEventsForBank(bank){
  const key=bankKey(bank);
  return loadProfileEvents().filter(x=>bankKey(x.bank)===key).sort((a,b)=>(b.date||'').localeCompare(a.date||'')||(b.createdAt||'').localeCompare(a.createdAt||''))
}

function entryReqSnapshot(e){
  if(!e||!e.bank)return null;
  const snap={
    bank:e.bank,
    accountType:normalizeAccountType(e.accountType)||inferAccountTypeForEntry(e)||'personal'
  };
  ['bonus','notes','dataPoint','fundedDays','fundingAmount','fundingAmountText','payoutTimingText','churn','reqDays','monthlyFeeYNText','monthlyFeeAmountText','monthlyFeeFrequency','monthlyFeeWaiverType','monthlyFeeWaiverAmountText','monthlyFeeWaiverText','monthlyFeeNoMonthlyServiceFee','promoCodeText','avoidMonthlyFeeText','completeBonusText','earlyTerminationFeeText','eligibilityText','expirationDateText','requiredDaysText','minHoldDays','earlyCloseFee','closeRuleBasis','closeBufferDays','closeRuleText','closeRestrictionType','monthlyFeeChecked'].forEach(k=>{const v=e[k];if(v!==undefined&&v!==null&&v!=='')snap[k]=v});
  return snap
}

function refreshSavedReqFromEntry(e){
  const snap=entryReqSnapshot(e);
  if(!snap||!snap.bank)return;
  const current=profileReqForBank(snap)||{};
  saveReq(snap.bank,{...current,...snap,lastProfileRefreshAt:td(),sourceEntryId:e.id||''});
  saveOfferVersionFromEntry(e,'saved-entry-profile')
}

function bankMemoryFor(bank){
  if(!bank)return null;
  const carrier=(bank&&typeof bank==='object')?bank:{bank};
  const bankName=carrier.bank||bank;
  const matches=sortMatchChoices(bankName,getBankMatches(carrier));
  const req=profileReqForBank(carrier)||{};
  const wantedKey=entryBankIdentity(carrier).key;
  const worked=loadUserDatapoints().filter(x=>bankKey(x.bank)===wantedKey&&!profileMethodFailed((x.note||'')+' '+(x.method||'')));
  const methodCount={};
  worked.forEach(x=>{const key=String(x.method||'').trim();if(key)methodCount[key]=(methodCount[key]||0)+1});
  const bestMethod=Object.entries(methodCount).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0]?.[0]||matches.find(x=>x.dataPoint)?.dataPoint||req.dataPoint||'';
  const latest=[...matches].sort((a,b)=>(profileTimelineDate(b)||'').localeCompare(profileTimelineDate(a)||''))[0]||null;
  const latestSuccess=[...matches].filter(e=>taxReady(e)).sort((a,b)=>(profileTimelineDate(b)||'').localeCompare(profileTimelineDate(a)||''))[0]||latest;
  return{
    churn:latestSuccess?.churn||latest?.churn||'',bonus:latestSuccess?.bonus||req.bonus||0,dataPoint:bestMethod,reqDays:latestSuccess?.reqDays||latest?.reqDays||req.reqDays||0,minHoldDays:latestSuccess?.minHoldDays||latest?.minHoldDays||req.minHoldDays||0,earlyCloseFee:latestSuccess?.earlyCloseFee||latest?.earlyCloseFee||req.earlyCloseFee||0,monthlyFeeYNText:latestSuccess?.monthlyFeeYNText||latest?.monthlyFeeYNText||req.monthlyFeeYNText||'',promoCodeText:latestSuccess?.promoCodeText||latest?.promoCodeText||req.promoCodeText||'',avoidMonthlyFeeText:latestSuccess?.avoidMonthlyFeeText||latest?.avoidMonthlyFeeText||req.avoidMonthlyFeeText||'',completeBonusText:latestSuccess?.completeBonusText||latest?.completeBonusText||req.completeBonusText||'',earlyTerminationFeeText:latestSuccess?.earlyTerminationFeeText||latest?.earlyTerminationFeeText||req.earlyTerminationFeeText||'',eligibilityText:latestSuccess?.eligibilityText||latest?.eligibilityText||req.eligibilityText||'',expirationDateText:latestSuccess?.expirationDateText||latest?.expirationDateText||req.expirationDateText||'',requiredDaysText:latestSuccess?.requiredDaysText||latest?.requiredDaysText||req.requiredDaysText||''
  }
  
}


function analyzerMemoryLoad(){
  const raw=ld(ANALYZER_MEMORY_KEY,{});
  return raw&&typeof raw==='object'?raw:{}
}
function analyzerMemorySave(mem){
  sv(ANALYZER_MEMORY_KEY,mem&&typeof mem==='object'?mem:{})
}
function analyzerMemoryValueKey(v){
  return String(v??'').replace(/\s+/g,' ').trim().toLowerCase().slice(0,260)
}
function analyzerMemoryPushField(bucket,field,label,value,opts={}){
  const val=String(value??'').replace(/\s+/g,' ').trim();
  if(!val||val==='0'||val==='false')return;
  bucket.fields=bucket.fields||{};
  const rec=bucket.fields[field]||{field,label:label||field,values:{},lastValue:'',lastAt:'',stable:!!opts.stable,dynamic:!!opts.dynamic};
  rec.label=label||rec.label||field;
  rec.stable=!!(rec.stable||opts.stable);
  rec.dynamic=!!(rec.dynamic||opts.dynamic);
  const key=analyzerMemoryValueKey(val);
  const cur=rec.values[key]||{value:val,count:0,firstAt:td(),lastAt:'',entryIds:[]};
  cur.value=val;
  const seenEntry=opts.entryId&&cur.entryIds.includes(opts.entryId);
  if(!seenEntry)cur.count=(cur.count||0)+1;
  cur.lastAt=td();
  if(opts.entryId&&!cur.entryIds.includes(opts.entryId))cur.entryIds.unshift(opts.entryId);
  cur.entryIds=(cur.entryIds||[]).slice(0,6);
  rec.values[key]=cur;rec.lastValue=val;rec.lastAt=td();
  bucket.fields[field]=rec;
}
function learnAnalyzerMemoryFromEntry(e){
  if(!e||!e.bank)return;
  const key=bankKey(e.bank);
  if(!key)return;
  const mem=analyzerMemoryLoad();
  const bucket=mem[key]||{bank:e.bank,key,accountTypes:{},fields:{},cycles:0,updatedAt:'',entryIds:[]};
  bucket.bank=e.bank;bucket.key=key;bucket.updatedAt=td();
  if(e.id&&!bucket.entryIds.includes(e.id))bucket.entryIds.unshift(e.id);
  bucket.entryIds=(bucket.entryIds||[]).slice(0,30);
  bucket.cycles=bucket.entryIds.length||Math.max(1,bucket.cycles||0);
  const type=normalizeAccountType(e.accountType)||inferAccountTypeForEntry(e)||'personal';
  bucket.accountTypes[type]=(bucket.accountTypes[type]||0)+1;
  const opt={entryId:e.id||'',stable:false,dynamic:false};
  analyzerMemoryPushField(bucket,'accountType','Account type',type,{...opt,stable:true});
  analyzerMemoryPushField(bucket,'churn','Churn rule',e.churn,{...opt,stable:true});
  analyzerMemoryPushField(bucket,'reqDays','Requirement days',e.reqDays?String(e.reqDays):'',{...opt,dynamic:true});
  analyzerMemoryPushField(bucket,'dataPoint','Requirement summary',e.dataPoint,{...opt,dynamic:true});
  analyzerMemoryPushField(bucket,'fundedDays','Funding deadline',e.fundedDays?String(e.fundedDays):'',{...opt,dynamic:true});
  analyzerMemoryPushField(bucket,'fundingAmountText','Funding amount',e.fundingAmountText||((e.fundingAmount||0)?fM(e.fundingAmount):''),{...opt,dynamic:true});
  analyzerMemoryPushField(bucket,'payoutTimingText','Payout timing',e.payoutTimingText,{...opt,stable:true});
  analyzerMemoryPushField(bucket,'monthlyFeeYNText','Monthly fee',e.monthlyFeeYNText||e.monthlyFeeAmountText,{...opt,stable:true});
  analyzerMemoryPushField(bucket,'avoidMonthlyFeeText','Fee waiver',e.avoidMonthlyFeeText||e.monthlyFeeWaiverText,{...opt,stable:true});
  analyzerMemoryPushField(bucket,'monthlyFeeAmountText','Monthly fee amount',e.monthlyFeeAmountText,{...opt,stable:true});
  analyzerMemoryPushField(bucket,'monthlyFeeWaiverText','Monthly fee waiver wording',e.monthlyFeeWaiverText,{...opt,stable:true});
  analyzerMemoryPushField(bucket,'eligibilityText','Eligibility / churn',e.eligibilityText,{...opt,stable:true});
  analyzerMemoryPushField(bucket,'minHoldDays','Close hold days',e.minHoldDays?String(e.minHoldDays):'',{...opt,stable:true});
  analyzerMemoryPushField(bucket,'closeRuleBasis','Close rule basis',e.closeRuleBasis,{...opt,stable:true});
  analyzerMemoryPushField(bucket,'closeRuleText','Close rule wording',e.closeRuleText,{...opt,stable:true});
  analyzerMemoryPushField(bucket,'bonus','Bonus amount',(e.bonus||0)?String(e.bonus):'',{...opt,dynamic:true});
  mem[key]=bucket;analyzerMemorySave(mem);
}
function analyzerMemoryBest(rec){
  const vals=Object.values(rec?.values||{});
  if(!vals.length)return null;
  return vals.sort((a,b)=>(b.count||0)-(a.count||0)||(b.lastAt||'').localeCompare(a.lastAt||''))[0]||null
}
function analyzerResultFieldFilled(r,key){
  if(!r)return false;
  const map={accountType:'accountType',churn:'churn',reqDays:'reqDays',dataPoint:'dataPoint',fundedDays:'fundedDays',fundingAmountText:'fundingAmount',payoutTimingText:'payoutTimingText',monthlyFeeYNText:'monthlyFeeYNText',avoidMonthlyFeeText:'avoidMonthlyFeeText',monthlyFeeAmountText:'monthlyFeeAmountText',monthlyFeeWaiverText:'monthlyFeeWaiverText',eligibilityText:'eligibilityText',minHoldDays:'minHoldDays',closeRuleBasis:'closeRuleBasis',closeRuleText:'closeRuleText',bonus:'bonus'};
  const target=map[key]||key;const v=r[target];
  return v!==undefined&&v!==null&&String(v).trim()!==''&&String(v)!=='0'
}
function tcApplyAnalyzerAdaptiveLearning(r){
  if(!r||!r.bank)return r;
  const mem=analyzerMemoryLoad();
  const bucket=mem[bankKey(r.bank)];
  if(!bucket||!bucket.fields)return r;
  const used=[];
  const safeApply=(key,outKey,label,format)=>{
    const rec=bucket.fields[key];const best=analyzerMemoryBest(rec);if(!rec||!best||!best.value)return;
    const confirmations=best.count||0;
    const stable=!!rec.stable;
    const dynamic=!!rec.dynamic;
    const already=analyzerResultFieldFilled(r,key);
    const allowFill=!already && (stable||confirmations>=2);
    const display=format?format(best.value):best.value;
    const source='Learned from your saved '+(bucket.bank||r.bank)+' history — '+confirmations+' approved cycle'+(confirmations!==1?'s':'')+'. Review against the current offer before applying.';
    const fb={field:label,value:display,source,confidence:(allowFill&&confirmations>=2?'learned-stable':'learned-review'),kind:'adaptive-learned'};
    r.profileFallbacks=(r.profileFallbacks||[]).concat(fb);
    r.sourceSnippets=r.sourceSnippets||[];r.fieldSources=r.fieldSources||{};r.fieldConfidence=r.fieldConfidence||{};
    if(!r.fieldSources[label])r.fieldSources[label]=fb;
    if(!r.sourceSnippets.some(x=>x.field===label&&x.kind==='adaptive-learned'))r.sourceSnippets.push(fb);
    r.fieldConfidence[label]=fb.confidence;
    if(allowFill){
      let val=best.value;
      if(['reqDays','fundedDays','minHoldDays','bonus'].includes(key))val=parseInt(String(val).replace(/[^0-9]/g,''),10)||0;
      if(key==='minHoldDays'){r.minHoldDays=val;r.closeRuleDays=r.closeRuleDays||val;}
      else if(key==='bonus'){r.bonus=r.bonus||val;r.selectedBonus=r.selectedBonus||val;}
      else r[outKey||key]=val;
      used.push(label);
    }else if(dynamic&&!already){used.push(label+' suggestion');}
  };
  safeApply('accountType','accountType','Account type');
  safeApply('churn','churn','Churn rule');
  safeApply('reqDays','reqDays','Requirement days',v=>v+' days');
  safeApply('dataPoint','dataPoint','Requirement amount');
  safeApply('fundedDays','fundedDays','Funding deadline',v=>v+' days');
  safeApply('fundingAmountText','fundingAmountText','Funding amount');
  safeApply('payoutTimingText','payoutTimingText','Payout timing');
  safeApply('monthlyFeeYNText','monthlyFeeYNText','Monthly fee');
  safeApply('avoidMonthlyFeeText','avoidMonthlyFeeText','Fee waiver');
  safeApply('monthlyFeeAmountText','monthlyFeeAmountText','Monthly fee amount');
  safeApply('monthlyFeeWaiverText','monthlyFeeWaiverText','Monthly fee waiver wording');
  safeApply('eligibilityText','eligibilityText','Eligibility');
  safeApply('minHoldDays','minHoldDays','Close hold days',v=>v+' days');
  safeApply('closeRuleBasis','closeRuleBasis','Close rule basis');
  safeApply('closeRuleText','closeRuleText','Close rule wording');
  safeApply('bonus','bonus','Bonus amount',v=>fM(parseInt(String(v).replace(/[^0-9]/g,''),10)||0));
  if(used.length){
    r.adaptiveLearning={matched:true,bank:bucket.bank||r.bank,cycles:bucket.cycles||0,fields:used.slice(0,12),summary:'Found '+(bucket.cycles||1)+' saved cycle'+((bucket.cycles||1)!==1?'s':'')+' for this bank. Current T&C proof still takes priority.'};
    r.reviewFlags=r.reviewFlags||[];
    r.reviewFlags.push('Adaptive learning used saved history for missing/unclear fields. Verify learned suggestions before applying.');
  }
  return r
}
try{window.tcLearnAnalyzerFromEntry=learnAnalyzerMemoryFromEntry;window.tcApplyAnalyzerAdaptiveLearning=tcApplyAnalyzerAdaptiveLearning;window.tcAnalyzerMemoryLoad=analyzerMemoryLoad}catch{}

function applyModalBankMemory(){
  if(!modal||modal._edit)return;
  syncModalAccountTypeFromBank();
  const mem=bankMemoryFor(modal||'');
  if(!mem)return;
  ['churn','dataPoint','monthlyFeeYNText','promoCodeText','avoidMonthlyFeeText','completeBonusText','eligibilityText','expirationDateText','requiredDaysText'].forEach(k=>{if(!modal[k]&&mem[k])modal[k]=mem[k]});
  if(!(modal.reqDays>0)&&mem.reqDays)modal.reqDays=mem.reqDays;
  if(!(modal.minHoldDays>0)&&mem.minHoldDays)modal.minHoldDays=mem.minHoldDays;
  if(!(modal.bonus>0)&&mem.bonus)modal.bonus=mem.bonus;
  R()
}

function profileIntelligence(group){
  const entries=(group?.entries||[]);
  const completed=entries.filter(e=>isEarnedBonus(e));
  const avg=(arr)=>arr.length?Math.round(arr.reduce((s,v)=>s+v,0)/arr.length):null;
  const toReceive=completed.filter(e=>e.opened&&e.bonusRecd).map(e=>Math.max(0,dB(e.opened,e.bonusRecd)));
  const receiveToClose=completed.filter(e=>e.bonusRecd&&e.closed).map(e=>Math.max(0,dB(e.bonusRecd,e.closed)));
  const methodStats={};
  loadUserDatapoints().filter(x=>bankKey(x.bank)===group.key&&!profileMethodFailed((x.note||'')+' '+(x.method||''))).forEach(x=>{const k=String(x.method||'').trim();if(k)methodStats[k]=(methodStats[k]||0)+1});
  const bestMethod=Object.entries(methodStats).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0]?.[0]||'';
  const churnCounts={};
  entries.forEach(e=>{if(e.churn)churnCounts[e.churn]=(churnCounts[e.churn]||0)+1});
  const topChurn=Object.entries(churnCounts).sort((a,b)=>b[1]-a[1])[0]?.[0]||'';
  const latestRuleEntry=[...entries].sort((a,b)=>(profileTimelineDate(b)||'').localeCompare(profileTimelineDate(a)||''))[0]||null;
  const lastChurn=latestRuleEntry?.churn||'';
  const lastReceived=[...entries].filter(e=>e.bonusRecd).sort((a,b)=>(b.bonusRecd||'').localeCompare(a.bonusRecd||''))[0]||null;
  return{
    bestMethod,avgToReceive:avg(toReceive),avgReceiveToClose:avg(receiveToClose),topChurn,lastChurn,successCount:completed.length,lastSuccess:completed.sort((a,b)=>(profileTimelineDate(b)||'').localeCompare(profileTimelineDate(a)||''))[0]||null,lastReceived,lastEntry:latestRuleEntry
  }
  
}

function getLastBk(){
  try{
    return localStorage.getItem(BK_KEY)||''
  }
  catch{
    return''
  }
  
}
function setLastBk(){
  try{
    localStorage.setItem(BK_KEY,td())
  }
  catch{}
  
}
function daysSinceBk(){
  const lb=getLastBk();
  return lb?Math.max(0,dB(lb,td())):999
}

const BANK_BRANDS={
  'chase':{
    bg:'#0C4DA2',fg:'#fff',abbr:'CH',icon:'🏦'
  },'chase biz':{
    bg:'#0C4DA2',fg:'#fff',abbr:'CB',icon:'🏢'
  },'bank of america':{
    bg:'#C41230',fg:'#fff',abbr:'BA',icon:'🏦'
  },'wells fargo':{
    bg:'#D71E28',fg:'#fff',abbr:'WF',icon:'🏦'
  },'u.s. bank':{
    bg:'#0D2C54',fg:'#fff',abbr:'US',icon:'🏦'
  },'u.s. bank biz':{
    bg:'#0D2C54',fg:'#fff',abbr:'UB',icon:'🏢'
  },'citi':{
    bg:'#003DA5',fg:'#fff',abbr:'CI',icon:'🏦'
  },'citibank':{
    bg:'#003DA5',fg:'#fff',abbr:'CI',icon:'🏦'
  },'pnc':{
    bg:'#F58220',fg:'#fff',abbr:'PN',icon:'🏦'
  },'simmons bank':{
    bg:'#1B365D',fg:'#fff',abbr:'SM',icon:'🏦'
  },'equity bank':{
    bg:'#004C2F',fg:'#fff',abbr:'EQ',icon:'🏦'
  },'regions':{
    bg:'#007A33',fg:'#fff',abbr:'RG',icon:'🏦'
  },'bmo':{
    bg:'#0075BE',fg:'#fff',abbr:'BM',icon:'🏦'
  },'capital one':{
    bg:'#004879',fg:'#fff',abbr:'C1',icon:'🏦'
  },'td bank':{
    bg:'#34A853',fg:'#fff',abbr:'TD',icon:'🏦'
  },'huntington':{
    bg:'#005F3B',fg:'#fff',abbr:'HN',icon:'🏦'
  },'fifth third':{
    bg:'#003D4C',fg:'#fff',abbr:'5T',icon:'🏦'
  },'central bank':{
    bg:'#1A3A6B',fg:'#fff',abbr:'CB',icon:'🏦'
  },'community america':{
    bg:'#0054A6',fg:'#fff',abbr:'CA',icon:'🏦'
  },'ally':{
    bg:'#6B2D8B',fg:'#fff',abbr:'AL',icon:'🏦'
  },'ally bank':{
    bg:'#6B2D8B',fg:'#fff',abbr:'AL',icon:'🏦'
  },'citizens':{
    bg:'#006747',fg:'#fff',abbr:'CZ',icon:'🏦'
  },'comerica':{
    bg:'#00703C',fg:'#fff',abbr:'CM',icon:'🏦'
  },'e-trade':{
    bg:'#6633CC',fg:'#fff',abbr:'ET',icon:'📈'
  },'keybank':{
    bg:'#C4122E',fg:'#fff',abbr:'KB',icon:'🏦'
  },'m&t bank':{
    bg:'#003366',fg:'#fff',abbr:'MT',icon:'🏦'
  },'navy federal':{
    bg:'#003B71',fg:'#fff',abbr:'NF',icon:'⚓'
  },'santander':{
    bg:'#EC0000',fg:'#fff',abbr:'SN',icon:'🏦'
  },'truist':{
    bg:'#5C068C',fg:'#fff',abbr:'TR',icon:'🏦'
  },'vantage cu':{
    bg:'#005A9C',fg:'#fff',abbr:'VT',icon:'🏦'
  },'schwab':{
    bg:'#00A0DF',fg:'#fff',abbr:'SC',icon:'📈'
  },'discover':{
    bg:'#FF6000',fg:'#fff',abbr:'DS',icon:'🏦'
  },'sofi':{
    bg:'#62D2A2',fg:'#fff',abbr:'SF',icon:'🏦'
  },'marcus':{
    bg:'#003DA5',fg:'#fff',abbr:'GS',icon:'🏦'
  },'us bank':{
    bg:'#0D2C54',fg:'#fff',abbr:'US',icon:'🏦'
  },'us bank biz':{
    bg:'#0D2C54',fg:'#fff',abbr:'UB',icon:'🏢'
  }
  
};

function getBrand(name){
  const n=(name||'').toLowerCase().trim();
  if(BANK_BRANDS[n])return BANK_BRANDS[n];
  for(const[k,v]of Object.entries(BANK_BRANDS)){
    if(n.includes(k)||k.includes(n))return v
  }
  let h=0;
  for(let i=0;i<n.length;i++){
    h=n.charCodeAt(i)+((h<<5)-h)
  }
  const hue=Math.abs(h)%360;
  const a=(name||'X').toUpperCase().replace(/[^A-Z]/g,'');
  return{
    bg:`hsl(${hue},55%,38%)`,fg:'#fff',abbr:(a[0]||'?')+(a[1]||''),icon:'🏦'
  }
  
}

// Curated local copies of identifiable institution marks. Exact family prefixes
// prevent a similarly named bank from inheriting another institution's logo.
const BT_BANK_LOGO_ASSETS=[
 [/^(?:jpmorgan chase|jp morgan chase|chase)(?: |$)/,'chase'],
 [/^(?:citibank|citi)(?: |$)/,'citi'],
 [/^wells fargo(?: |$)/,'wells-fargo'],
 [/^(?:bank of america|boa)(?: |$)/,'bank-of-america'],
 [/^td bank(?: |$)/,'td-bank'],
 [/^bmo(?: |$)/,'bmo'],
 [/^discover(?: |$)/,'discover'],
 [/^hsbc(?: |$)/,'hsbc'],
 [/^pnc(?: bank)?(?: |$)/,'pnc'],
 [/^(?:us bank|u s bank)(?: |$)/,'us-bank'],
 [/^regions(?: bank)?(?: |$)/,'regions-bank'],
 [/^huntington(?: national bank| bank)?(?: |$)/,'huntington-bank'],
 [/^navy federal(?: credit union)?(?: |$)/,'navy-federal-credit-union'],
 [/^(?:charles schwab|schwab)(?: |$)/,'charles-schwab'],
 [/^(?:citizens bank|citizens)(?:$| bank(?: |$))/,'citizens-bank'],
 [/^fidelity(?=$| investments(?: |$)| cma(?: |$))/,'fidelity'],
 [/^capital one(?: |$)/,'capital-one'],
 [/^usaa(?: |$)/,'usaa'],
 [/^first citizens(?: bank)?(?: |$)/,'first-citizens-bank']
];
function bankLogoAsset(name){
  const normalized=String(name||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  return BT_BANK_LOGO_ASSETS.find(([pattern])=>pattern.test(normalized))?.[1]||'';
}
function bankLogo(name,sm){
  const b=getBrand(name),asset=bankLogoAsset(name);
  const cls=(sm?'blogo sm':'blogo')+' bt3729-bankmark'+(asset?' has-logo':'');
  const start=`<div class="${cls}" style="background:${asset?'#F7F9FC':b.bg};color:${b.fg}" aria-hidden="true">`;
  if(!asset)return start+`<span>${esc(b.abbr)}</span></div>`;
  return start+`<img alt="" loading="lazy" decoding="async" src="./bank-logos/${asset}.svg" onerror="this.onerror=null;this.parentElement.classList.add('logo-missing')"><span class="bt3729-logo-fallback">${esc(b.abbr)}</span></div>`;
}

function churnTagHtml(bank,churn){
  const map={
    1:'1YR',2:'2YR',3:'3YR',180:'180D'
  };
  const label=map[churn]||String(churn||'').toUpperCase();
  const cls=String(churn)==='180'?'c180':('c'+String(churn||'1'));
  return '<span class="card-mini-chip '+cls+'">'+esc(label)+'</span>'
}

function nextReopen(e){
  if(!e||isNonRepeatableEntry(e)||!e.closed||!e.churn)return'';
  return e.churn==='180'?addD(e.closed,180):addM(e.closed,parseInt(e.churn)*12)
}

function churnReadyDate(e){
  if(!e||isNonRepeatableEntry(e))return'';
  const nr=nextReopen(e);
  return nr?addD(nr,10):''
}


function daysLeft(e){
  const ready=churnReadyDate(e);
  if(!ready)return null;
  return Math.max(0,dB(td(),ready))
}

function elapsed(e){
  return e.bonusRecd?Math.max(0,dB(e.bonusRecd,td())):null
}

const BUFFER_DAYS=5;

function normalizeCloseRuleBasis(v){
  const s=String(v||'').toLowerCase().replace(/[^a-z]/g,'').trim();
  if(['bonus','bonusreceived','bonusrecd','payout','payment'].includes(s))return'bonus';
  if(['reqmet','requirementmet','requirementsmet','requirement'].includes(s))return'reqmet';
  if(['manual','review','manualreview'].includes(s))return'manual';
  return'opened'
}
function isChaseBusinessCompleteEntry(e){
  if(!e)return false;
  const bank=String(e.bank||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').replace(/\s+/g,' ').trim();
  const acct=String([e.accountType,e.acct,e.accountName,e.productName,e.analysis&&e.analysis.acct].filter(Boolean).join(' ')).toLowerCase();
  const detail=String([e.analyzedTC,e.completeBonusText,e.eligibilityText,e.notes].filter(Boolean).join(' ')).toLowerCase();

  // The saved bank name is the primary identity. This intentionally does not
  // depend on old analyzer/profile wording, which may be stale or incorrect.
  const chaseBrand=/^(jpmorgan )?chase\b/.test(bank)||bank.includes('jp morgan chase');
  if(!chaseBrand)return false;
  // Never let stale analyzer/profile text reclassify an explicitly named Chase Biz entry.
  // Only explicit saved bank/account identity may exclude the business rule.
  const identityText=(bank+' '+acct).trim();
  const explicitPersonal=/\b(chase total checking|secure banking|first checking|private client checking)\b/.test(identityText);
  const explicitOtherBusiness=/\b(platinum business|performance business)\b/.test(identityText);
  if(explicitPersonal||explicitOtherBusiness)return false;

  const businessName=/\b(biz|business|business complete)\b/.test(bank);
  const businessAcct=/\b(biz|business|business complete)\b/.test(acct);
  const businessProduct=/\b(chase business complete|business complete checking)\b/.test(detail);
  return businessName||businessAcct||businessProduct;
}
function knownClosePolicy(e){return null}
function applyKnownClosePolicy(e){
  if(!e)return e;
  if(isChaseBusinessCompleteEntry(e)){
    e.fundedDays=parseInt(e.fundedDays,10)||30;
    e.holdDays=parseInt(e.holdDays,10)||60;
    const stale=/day 91|do not close within 90 days|safer future chase business offer eligibility/i.test(String(e.closeRuleText||''))||e.profileRuleOverride==='chase-business-day91'||e.closeRuleSource==='verified-bank-rule';
    const explicit=['explicit-clawback','minimum-open','payout-only'].includes(String(e.closeRestrictionType||e.analysis?.closeRestrictionType||''));
    if(stale&&!explicit){e.minHoldDays=0;e.closeFeeCountdownDays='';e.closeRuleBasis='bonus';e.closeBufferDays=5;e.closeRuleText='';e.closeRuleSource='current-tc-only';e.profileRuleOverride='';}
  }
  return e;
}
function closeRuleDaysFor(e){
  const p=knownClosePolicy(e);
  if(p)return p.days;
  const n=parseInt(e&&e.minHoldDays,10);
  return Number.isFinite(n)&&n>0?n:0;
}
function closeRuleBasisFor(e){
  const p=knownClosePolicy(e);
  return p?p.basis:normalizeCloseRuleBasis(e&&e.closeRuleBasis||inferCloseRuleBasisFromText(e));
}
function closeRuleBasisLabel(v){
  const b=normalizeCloseRuleBasis(v);
  return b==='bonus'?'Bonus received date':b==='reqmet'?'Requirement met date':b==='manual'?'Manual review':'Opened date'
}
function inferCloseRuleBasisFromText(e){
  const txt=String([e?.closeRuleText,e?.earlyTerminationFeeText,e?.eligibilityText,e?.completeBonusText,e?.analyzedTC].filter(Boolean).join(' ')).toLowerCase();
  if(/after[^.]{0,80}(bonus|cash reward|payout|payment)|bonus[^.]{0,80}(posts|posted|received|paid|payment)/i.test(txt))return'bonus';
  if(/after[^.]{0,80}(requirement|qualif|deposit period)|requirement[^.]{0,80}(met|complete|satisfied)/i.test(txt))return'reqmet';
  return'opened'
}
function closeBufferDaysFor(e){
  const p=knownClosePolicy(e);
  if(p)return p.buffer;
  const n=parseInt(e&&e.closeBufferDays,10);
  return Number.isFinite(n)&&n>=0?n:BUFFER_DAYS
}
function closeBasisDate(e){
  if(!e)return'';
  const b=closeRuleBasisFor(e);
  if(b==='bonus')return e.bonusRecd||'';
  if(b==='reqmet')return e.reqMet||'';
  if(b==='manual')return'';
  return e.opened||''
}
function rawSafeDate(e){
  const hold=window.BTFinancialRules?.closeHoldInfo(e);
  if(hold)return hold.holdUntil;
  const base=closeBasisDate(e);
  const days=closeRuleDaysFor(e);
  return(base&&days>0)?addD(base,days):null
}

function safeCloseDate(e){
  const hold=window.BTFinancialRules?.closeHoldInfo(e);
  // Retention review dates are independent of historical termination-fee fields.
  if(hold)return hold.reviewOn;
  const base=closeBasisDate(e);
  const days=closeRuleDaysFor(e);
  return(base&&days>0)?addD(base,days+closeBufferDaysFor(e)):null
}

function daysUntilSafe(e){
  const s=window.BTFinancialRules?.closeHoldInfo(e)?.reviewOn||safeCloseDate(e);
  return s?Math.max(0,dB(td(),s)):null
}

function closeFeeCountdownMeta(e){
  const d=daysUntilSafe(e);
  if(d===null)return{
    cls:'amber',text:'Set date'
  };
  if(d<=0)return{
    cls:'green',text:'Safe'
  };
  return{
    cls:d<=14?'red':d<=30?'amber':'blue',text:d+'d'
  }
  
}

function isInBuffer(e){
  if(!e.opened||e.minHoldDays<=0||e.closed)return false;
  const raw=rawSafeDate(e);
  const buff=safeCloseDate(e);
  if(!raw||!buff)return false;
  return dB(td(),raw)<=0&&dB(td(),buff)>0
}

function holdProg(e){
  const base=closeBasisDate(e);
  return(base&&e.minHoldDays>0)?Math.min(1,Math.max(0,dB(base,td()))/(e.minHoldDays+closeBufferDaysFor(e))):null
}

// Read-only date projection shared by lifecycle, action guidance and account detail.
// Rule validation still gates financial actions; this helper never edits a rule or event.
function btRequirementDeadlineContext(e,requirement){
  const unknown=reason=>({date:'',confirmed:false,explanation:'Date not confirmed · '+reason});
  const valid=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&isRealDateString(value);
  function project(t){
    if(!t)return unknown('the saved requirement has no exact deadline');
    if(t.unit!=='calendar-days')return unknown('the saved requirement needs its applicable calendar or statement dates');
    if(!Number.isInteger(t.value)||t.value<=0)return unknown('the saved deadline duration needs review');
    let anchor='',label='';
    if(t.basis==='opened'){anchor=e.opened;label='Opened';}
    else if(t.basis==='reqmet'){anchor=e.reqMet;label='Requirements completed';}
    else if(t.basis==='bonus'){anchor=e.bonusRecd;label='Bonus received';}
    else if(t.basis==='enrollment'){
      const dates=[e.offerEnrollmentDate,e.couponEnrollmentDate].filter(Boolean);
      if(new Set(dates).size>1)return unknown('saved enrollment dates conflict');
      anchor=dates[0];label='Offer enrollment';
    }else return unknown('the saved deadline anchor needs review');
    if(!valid(anchor))return unknown(label.toLowerCase()+' date is missing or invalid');
    const due=addD(anchor,t.value);
    return valid(due)?{date:due,confirmed:true,explanation:label+' '+fD(anchor)+' + '+t.value+' calendar days → '+fD(due)}:unknown('the calculated deadline is invalid');
  }
  if(!e)return unknown('account is missing');
  if(requirement!==undefined)return project(requirement?.timing);
  if(e.financialRules!=null){
    const rules=Array.isArray(e.financialRules.requirements)?e.financialRules.requirements:[];
    const contexts=rules.map(r=>project(r?.timing));
    return contexts.filter(c=>c.confirmed).sort((a,b)=>a.date.localeCompare(b.date))[0]||contexts[0]||unknown('saved requirements need review');
  }
  // Legacy calendar-day behavior remains available only without structured rules.
  if(/business days?|statement (?:period|cycle)|billing (?:period|cycle)|\bmonths?\b|\byears?\b/i.test(String(e.requiredDaysText||'')))return unknown('the legacy requirement needs its applicable calendar or statement dates');
  const days=Number(e.reqDays);
  return project({basis:'opened',value:days,unit:'calendar-days'});
}
function reqDeadline(e){return btRequirementDeadlineContext(e).date||null}

function daysToDeadline(e){
  const d=reqDeadline(e);
  return d?dB(td(),d):null
}

function lifecycleTimerKind(t){
  const s=String(t?.text||'').toLowerCase();
  if(/fund|new money|deposit new money|funding/.test(s))return'funding';
  if(/requirement deadline|bonus requirement|complete qualifying|qualifying transaction|qualifying direct|direct deposit|transaction/.test(s))return'requirement';
  if(/payout|bonus watch|waiting bonus|bonus payout/.test(s))return'payout';
  if(/close|safe to close|close review|hold check|maintain required balance|early close|buffer/.test(s))return'close';
  return'custom'
}
function isLifecycleTimerRelevant(e,t){
  if(!e||!t||t.done||!t.date||isDeletedTimer(e,t))return false;
  const kind=lifecycleTimerKind(t);
  if(e.closed)return false;
  if(e.bonusRecd)return kind==='close'||kind==='custom';
  if(e.reqMet)return kind==='payout'||kind==='close'||kind==='custom';
  return true
}
function activeLifecycleTimers(e){
  return sortCustomTimers(normalizeTimerList(e?.customTimers||[]).filter(t=>isLifecycleTimerRelevant(e,t)))
}
function staleLifecycleTimers(e){
  if(!e||e.closed)return[];
  return normalizeTimerList(e.customTimers||[]).filter(t=>{
    if(!t||t.done||!t.date||isDeletedTimer(e,t))return false;
    const kind=lifecycleTimerKind(t);
    return (e.bonusRecd&&(kind==='funding'||kind==='requirement'||kind==='payout')) || (e.reqMet&&(kind==='funding'||kind==='requirement'));
  })
}
function nextActiveTimer(e){
  const timers=activeLifecycleTimers(e);
  return timers[0]||null
}

function status(e){
  // A completed calendar-month hold does not override an unverified service fee.
  const c=e&&!e.closed&&window.BTFinancialRules?.closeHoldInfo(e);
  if(c&&e.bonusRecd){
    if(td()>=c.reviewOn&&window.BTFinancialRules?.paidBalanceReviewPeriods?.(e,td())?.length)return 'BONUS RECEIVED';
    const ready=closeReadiness(e);
    return ready.cls==='safe'?'SAFE TO CLOSE':'WAITING TO CLOSE';
  }
  try{
    if(typeof window.btEvaluateAccount==='function'&&!window.__btStatusEval){
      window.__btStatusEval=true;
      try{const d=window.btEvaluateAccount(e);if(d&&typeof d.legacyStatus==='string')return d.legacyStatus}finally{window.__btStatusEval=false}
    }
  }catch{}
  return statusFromSavedFacts(e);
}
function statusFromSavedFacts(e){

  if(e?.closed&&isNonRepeatableEntry(e))return'ARCHIVED';

  if(!e||!e.bank)return'';

  if(e.closed){
    try{if(typeof window.btRecordedApplicationReached==='function')return window.btRecordedApplicationReached(e)?'TIME TO CHURN!':'WAITING TO CHURN!'}catch{}
    return daysLeft(e)===0?'TIME TO CHURN!':'WAITING TO CHURN!';

  }

  const activeTimer=nextActiveTimer(e);
  const hasReqMet=!!e.reqMet;
  const hasBonus=!!e.bonusRecd;
  const hasHold=!!(e.minHoldDays>0&&e.opened);
  const safeDays=hasHold?daysUntilSafe(e):null;

  // A received bonus moves the bank into the close/hold phase. It should never
  // keep showing the old requirement deadline after this point.
  if(hasBonus){
    if(hasHold){
      if(isInBuffer(e))return'3-DAY BUFFER';
      if(safeDays!==null&&safeDays>0)return'WAITING TO CLOSE';
    }
    return'SAFE TO CLOSE';
  }

  // Requirements met is its own phase. Requirement countdowns stop here.
  if(hasReqMet){
    if(activeTimer)return'CUSTOM TIMER';
    return'REQ MET';
  }

  if(activeTimer)return'CUSTOM TIMER';

  return'WORKING';

}

function sPri(s){
  return s==='TIME TO CHURN!'?0.6:s==='CUSTOM TIMER'?0.8:s==='SAFE TO CLOSE'?1:s==='3-DAY BUFFER'?1.1:s==='WAITING TO CLOSE'?1.2:s==='WORKING'?2:s==='REQ MET'?2.2:s==='WAITING TO CHURN!'?3:s==='BONUS RECEIVED'?3.2:99
}

function sortE(a){
  return[...a].sort((x,y)=>{const px=sPri(status(x)),py=sPri(status(y));if(px!==py)return px-py;return(daysLeft(x)??999999)-(daysLeft(y)??999999)})
}

function bonusPaymentLedger(e,includeVoided=false){
  if(!Array.isArray(e?.bonusPayments))return [];
  return e.bonusPayments.filter(p=>p&&typeof p.id==='string'&&archiveDateValid(p.date)&&Number.isSafeInteger(p.amountCents)&&p.amountCents>0&&(includeVoided||!p.voidedAt));
}
function bonusPaymentLedgerValid(e){
  if(e?.bonusPayments===undefined)return true;
  if(!Array.isArray(e.bonusPayments)||e.bonusPayments.length>200)return false;
  const rows=bonusPaymentLedger(e,true),active=rows.filter(x=>!x.voidedAt),ids=new Set(rows.map(x=>x.id));
  const final=active.filter(x=>x.final);
  return Number.isSafeInteger(active.reduce((sum,x)=>sum+x.amountCents,0))&&rows.length===e.bonusPayments.length&&ids.size===rows.length&&rows.every(x=>x.id&&typeof x.final==='boolean'&&typeof (x.component??'')==='string'&&(!x.voidedAt||typeof x.voidedAt==='string'&&Number.isFinite(Date.parse(x.voidedAt))))&&final.length<=1&&String(e.bonusRecd||'')===String(final[0]?.date||'')&&(!final[0]||active.every(x=>x.date<=final[0].date));
}
function bonusPaidCents(e){
  const rows=bonusPaymentLedger(e);
  return Array.isArray(e?.bonusPayments)?rows.reduce((sum,r)=>sum+r.amountCents,0):e?.bonusRecd?Math.round(Number(e.bonus||0)*100):0;
}
function bonusPaidAmount(e){return bonusPaidCents(e)/100}
function bonusPostedPartialAmount(e,asOf=td()){
 return bonusPaymentLedger(e).filter(p=>p.date<=asOf).reduce((sum,p)=>sum+p.amountCents,0)/100;
}
function bonusRemainingAmount(e,asOf=td()){
 if(e?.bonusRecd||e?.closed)return 0;
 return Math.max(0,Math.round(Number(e?.bonus||0)*100)-Math.round(bonusPostedPartialAmount(e,asOf)*100))/100;
}
function bonusPaymentRowsForCycle(e){
  if(Array.isArray(e?.bonusPayments))return bonusPaymentLedger(e).map(p=>({...e,bonus:p.amountCents/100,bonusRecd:p.date,_taxPaymentId:p.id}));
  return taxReady(e)?[e]:[];
}
function bonusPaymentPanel(e){
  const rows=bonusPaymentLedger(e);
  if(!rows.length&&!e.bonusRecd)return '';
  const receipts=rows.length?rows:[{id:'',date:e.bonusRecd,amountCents:bonusPaidCents(e),final:true}];
  const single=receipts.length===1&&!!e.bonusRecd;
  const attr=value=>esc(JSON.stringify(value)).replace(/"/g,'&quot;');
  const review=p=>'<button type="button" class="bt360-link" onclick="openRcv('+attr(e.id)+',null,'+attr(p.id)+')">Review payment</button>';
  return '<section class="bt3810-card bt-stage-review bt-card-payments" aria-label="Actual bonus payments"><div class="bt3810-heading"><h3>Actual payments</h3><span>'+esc(e.bonusRecd?'Complete':'Partial · more expected')+'</span></div>'+
    (single?'<p>Payment confirmed '+esc(fD(receipts[0].date))+(receipts[0].component?' · '+esc(receipts[0].component):'')+'</p>'+review(receipts[0]):(!e.bonusRecd?'<p><b>'+esc(fM(bonusPaidAmount(e)))+'</b> received so far. Reward completion is not confirmed.</p>':'<p>'+receipts.length+' payments confirmed.</p>')+
    '<details class="bt-card-receipts"'+(window.BT360?.accountSectionIsOpen?.(e.id,'receipts')?' open':'')+' ontoggle="BT360.setAccountSectionOpen('+attr(e.id)+',\'receipts\',this.open)"><summary>View '+receipts.length+' payment '+(receipts.length===1?'receipt':'receipts')+'</summary>'+receipts.map(p=>'<div class="bt-stage-payment"><span>'+esc(fD(p.date))+(p.component?' · '+esc(p.component):'')+(p.final?' · Final confirmed':'')+'</span><b>'+esc(fM(p.amountCents/100))+'</b>'+review(p)+'</div>').join('')+'</details>')+
    '<button type="button" class="bt360-link" onclick="openRcv('+attr(e.id)+',null,'+attr('new')+')">Record another payment</button></section>';
}
function taxReady(e){
  return !!(e&&e.bonusRecd&&(e.bonus||0)>0)
}

function taxYearOf(e){
  const p=isoParts(e&&e.bonusRecd);return p?p.y:null
}

function taxReceiptRows(rows=entries){
  // Read-only receipt projection: a replacement cycle must not hide its history.
  // Deduplicate only the same recorded payout within one account; never merge banks.
  return (Array.isArray(rows)?rows:[]).flatMap((owner,index)=>{
    if(!owner||typeof owner!=='object')return[];
    const seen=new Set(),result=[];
    const cycles=savedAccountCycles(owner);
    cycles.forEach((cycle,cycleIndex)=>{
      if(!cycle||typeof cycle!=='object')return;
      for(const paid of bonusPaymentRowsForCycle(cycle)){
        const row={...paid,bonus:Number(paid.bonus),bank:cycle.bank||owner.bank||'',accountType:cycle.accountType||owner.accountType||'',_taxParentId:owner.id||'',_taxPriorCycle:cycleIndex>0};
        const key=JSON.stringify([row.entryId||row.id||owner.id||index,normalizeBankFamily(row.bank),entryBankType(row),row.opened||'',...(row._taxPaymentId?['component',row._taxPaymentId]:['single',row.bonusRecd,Number(row.bonus)])]);
        if(seen.has(key))continue;
        seen.add(key);result.push(row);
      }
    });
    return result;
  });
}
function receiptYears(defaultYears,selected){
  const actual=taxReceiptRows().filter(e=>archiveDateValid(e.bonusRecd)&&e.bonusRecd<=td()).map(taxYearOf).filter(Number.isInteger);
  return [...new Set([...defaultYears,...actual,...(Number.isInteger(selected)?[selected]:[])])].sort((a,b)=>a-b);
}
function taxEntriesForYear(yr){
  return taxReceiptRows().filter(e=>taxYearOf(e)===Number(yr)&&e.bonusRecd<=td())
}

function taxArchiveReconciliation(e){
  const identity=entryBankIdentity(e),ident=String(e.id||e.entryId||e._taxParentId||'');
  const candidates=termsDisplayBuckets().flatMap(b=>[b.current,...(b.versions||[])]).filter(x=>{
    if(!ident||String(x.entryId||x.id||'')!==ident||entryBankIdentity(x).key!==identity.key)return false;
    if(e.opened&&x.opened)return e.opened===x.opened;
    return !!(e.bonusRecd&&x.bonusRecd===e.bonusRecd);
  });
  const issues=[];
  if(!candidates.length)issues.push('No exact-cycle Archive link');
  if(!e.opened)issues.push('Opening date not recorded');
  if(!e.closed)issues.push('No closure recorded');
  if(!candidates.some(x=>String(x.tcSourceRaw||x.analysis?.rawText||'').trim()))issues.push('Original terms not recorded');
  for(const field of (e._taxPaymentId?['opened','closed']:['opened','closed','bonusRecd']))if(e[field]&&candidates.some(x=>x[field]&&x[field]!==e[field]))issues.push('Saved versions disagree on '+({opened:'opening',closed:'closing',bonusRecd:'payout'}[field])+' date');
  if(e._taxPaymentId){if(!candidates.some(x=>bonusPaymentLedger(x).some(p=>p.id===e._taxPaymentId&&p.date===e.bonusRecd&&p.amountCents===Math.round(e.bonus*100))))issues.push('Exact payment component not linked in Archive');}
  else if(candidates.some(x=>x.bonusRecd&&x.bonusRecd===e.bonusRecd&&Number(x.bonus)>0&&Number(x.bonus)!==Number(e.bonus)))issues.push('Saved versions disagree on received bonus amount');
  return {linked:candidates.length>0,issues};
}

function isEarnedBonus(e){
  return !!(e&&e.bonusRecd&&(e.bonus||0)>0)
}

function isCompleted(e){
  return taxReady(e)
}

function completedYrTotal(yr){
  return taxEntriesForYear(yr).reduce((s,e)=>s+(e.bonus||0),0)
}

function genId(bank,taken){
  const used=taken instanceof Set?taken:new Set();
  const bankName=(bank&&typeof bank==='object')?(bank.bank||''):bank;
  const prefix=bankCode(bankName)+'-'+bankTypeCode(bank)+'-';
  let max=0;
  entries.forEach(e=>{const id=String(e&&e.id||'').toUpperCase();if(!isOfficialEntryId(id))return;if(id.startsWith(prefix)){const num=parseInt(id.slice(prefix.length),10);if(!isNaN(num))max=Math.max(max,num)}});
  let next=max+1;
  let candidate=prefix+String(next).padStart(2,'0');
  while(used.has(candidate)){
    next++;
    candidate=prefix+String(next).padStart(2,'0')
  }
  return candidate
}

function effortScore(e){
  if(!e.bonus)return null;
  let h=1;
  const n=(e.notes||'').toLowerCase();
  if(n.includes('debit'))h++;
  if(n.includes('dd')||n.includes('direct'))h++;
  if(n.includes('balance'))h++;
  if(n.includes('branch'))h+=2;
  if(e.minHoldDays>=180)h++;
  const sc=Math.round(e.bonus/h);
  return{
    score:sc,level:sc>=200?'easy':sc>=100?'med':'hard',label:sc>=200?'Easy':sc>=100?'Medium':'Hard'
  }
  
}

function getCountdown(e){

  const s=status(e);

  if(s==='CUSTOM TIMER'){
    const timer=nextActiveTimer(e);
    if(timer){
      const d=timerCountdownDays(timer);
      if(d!==null)return{
        lbl:timer.text||'Countdown active',days:d,date:timer.date,cls:d<=7?'red':d<=21?'amber':'blue',icon:'\u23F0'
      }

    }

  }

  // Requirement deadline is only relevant before requirements are marked met.
  if(s==='WORKING'&&!e.reqMet&&!e.bonusRecd&&e.opened&&e.reqDays>0){
    const d=daysToDeadline(e);
    if(d!==null)return{
      lbl:'Req deadline',days:d,date:reqDeadline(e),cls:d<0?'red':d<=7?'red':d<=21?'amber':'blue',icon:'\u23F0'
    }

  }
  if(s==='WAITING TO CLOSE'){
    const d=daysUntilSafe(e);
    if(d!==null&&d>0)return{
      lbl:'Safe to close',days:d,date:safeCloseDate(e),cls:d<=14?'red':d<=30?'amber':'blue',icon:'\uD83D\uDEE1\uFE0F'
    }

  }

  if(s==='3-DAY BUFFER'){
    const d=daysUntilSafe(e);
    return{
      lbl:'\uD83D\uDEE1 Buffer '+d+'d remaining',days:d,date:safeCloseDate(e),cls:'amber',icon:'\uD83D\uDEE1\uFE0F'
    }

  }

  if(s==='REQ MET')return{
    lbl:'Waiting for bonus',days:e.reqMet?Math.max(0,dB(e.reqMet,td())):0,date:e.reqMet||'',cls:'blue',icon:'\u2705'
  };

  if(s==='SAFE TO CLOSE')return{
    lbl:'Safe to close!',days:0,date:'',cls:'green',icon:'\u2705'
  };

  if(s==='WAITING TO CHURN!'){
    const dl=daysLeft(e);
    const nr=churnReadyDate(e);
    if(dl>0)return{
      lbl:'Churn ready',days:dl,date:nr,cls:dl<=30?'amber':'blue',icon:'\uD83D\uDD04'
    }

  }

  if(s==='TIME TO CHURN!')return{
    lbl:'Ready now!',days:0,date:'',cls:'green',icon:'\uD83D\uDD25'
  };

  return null
}

function getUrg(e){
  const s=status(e);
  if(s==='TIME TO CHURN!')return'red';
  if(s==='CUSTOM TIMER'){
    const timer=nextActiveTimer(e);
    const d=timerCountdownDays(timer);
    if(d!==null&&d<=7)return'red';
    return'yellow'
  }
  if(s==='SAFE TO CLOSE')return'green';
  if(s==='3-DAY BUFFER')return'yellow';
  if(s==='WAITING TO CLOSE'){
    const d=daysUntilSafe(e);
    if(d!==null&&d<=7)return'red';
    if(d!==null&&d<=30)return'yellow';
    return'blue'
  }
  if(s==='REQ MET'){
    const d=e.reqMet?dB(e.reqMet,td()):0;
    return d>=30?'yellow':'blue'
  }
  if(s==='WAITING TO CHURN!'){
    const dl=daysLeft(e);
    if(dl!==null&&dl<=30)return'yellow'
  }
  if(s==='WORKING')return'blue';
  return'green'
}

function getAttentionSuggestions(){
  const sug=[];
  const push=(e,rsn,pri,days,opts={})=>{
    if(!e||!e.bank||!rsn)return;
    const d=Number.isFinite(days)?Math.max(0,days):999999;
    sug.push({
      bank:e.bank,
      entryId:e.id||'',
      dedupeKey:opts.dedupeKey||(e.id||e.bank),
      rsn,
      bonus:e.bonus||0,
      showBonus:opts.showBonus!==undefined?!!opts.showBonus:!e.closed&&(e.bonus||0)>0,
      pri,
      days:d,
      category:opts.category||''
    });
  };

  entries.forEach(e=>{
    if(!e||!e.bank||e.closed)return;

    // Mini timers are real requirement deadlines. Always consider the next
    // active timer so Needs Attention matches the card countdown instead of
    // falling back to the later 90-day requirement deadline.
    const activeTimers=activeLifecycleTimers(e);
    let hasAttentionTimer=false;
    if(activeTimers.length){
      const next=activeTimers[0];
      const d=timerCountdownDays(next);
      if(d!==null){
        hasAttentionTimer=true;
        const abs=Math.abs(d);
        if(d<0)push(e,'Timer overdue: '+next.text,0,abs,{category:'timer'});
        else if(d===0)push(e,'Timer due today: '+next.text,0.05,0,{category:'timer'});
        else if(d<=3)push(e,d+'d left: '+next.text,0.1,d,{category:'timer'});
        else if(d<=7)push(e,d+'d left: '+next.text,0.2,d,{category:'timer'});
        else if(d<=14)push(e,d+'d left: '+next.text,0.35,d,{category:'timer'});
        else if(d<=30)push(e,d+'d left: '+next.text,1.6,d,{category:'timer'});
        else if(d<=60)push(e,d+'d left: '+next.text,2.4,d,{category:'timer'});
        else push(e,d+'d left: '+next.text,3.4,d,{category:'timer'});
      }
    }

    const st=status(e);
    const calendarHold=window.BTFinancialRules?.closeHoldInfo(e);
    if(calendarHold&&e.bonusRecd){
      const d=dB(td(),calendarHold.reviewOn);
      if(d<=0)push(e,'Review the documented keep-open and bonus-retention conditions before closing.',0.9,0,{category:'close'});
      else if(d<=7)push(e,d+'d until closure review.',2.1,d,{category:'close'});
      else if(d<=30)push(e,d+'d until closure review.',3.2,d,{category:'close'});
      return;
    }

    if(st==='SAFE TO CLOSE'){
      push(e,'Safe to close now.',0.6,0,{category:'close'});
      return;
    }

    // Requirement deadlines are the highest normal priority because missing the
    // requirement can lose the bonus. Sort them by true days remaining.
    // v3.3.83: if an active mini timer exists, do not add the generic reqDays fallback.
    // The timer is the user's deliberate current task and should match the card countdown.
    if(!hasAttentionTimer&&!e.reqMet&&!e.bonusRecd&&e.opened&&e.reqDays>0){
      const d=daysToDeadline(e);
      if(d!==null){
        if(d<0)push(e,'Requirement deadline passed.',0.4,Math.abs(d),{category:'requirement'});
        else if(d===0)push(e,'Requirement deadline is today.',0.5,0,{category:'requirement'});
        else if(d<=14)push(e,d+'d to requirement deadline.',1.2,d,{category:'requirement'});
        else if(d<=30)push(e,d+'d to requirement deadline.',2.0,d,{category:'requirement'});
        else push(e,d+'d to requirement deadline.',3.0,d,{category:'requirement'});
        return;
      }
    }

    if(st==='3-DAY BUFFER'){
      const d=daysUntilSafe(e);
      if(d!==null)push(e,d+'d left in close buffer.',1.4,Math.abs(d),{category:'close'});
      return;
    }

    // Close countdowns are action items, but they come after requirement
    // deadlines unless they are due/overdue.
    if(e.opened&&e.minHoldDays>0){
      const d=daysUntilSafe(e);
      if(d!==null){
        if(d<=0)push(e,'Safe to close now.',0.6,0,{category:'close'});
        else if(d<=14)push(e,d+'d until safe to close.',2.2,d,{category:'close'});
        else if(d<=60)push(e,d+'d until safe to close.',4.0,d,{category:'close'});
        else push(e,d+'d until safe to close.',5.0,d,{category:'close'});
        return;
      }
    }

    // Waiting-for-bonus is not urgent right away. Only surface it after it has
    // been waiting long enough to deserve follow-up.
    if(st==='REQ MET'){
      const d=e.reqMet?Math.max(0,dB(e.reqMet,td())):0;
      if(d>=30)push(e,'Waiting bonus — '+d+'d since req met.',6.0,d,{category:'waiting-bonus'});
      return;
    }

    if(e.bonusRecd){
      const el=elapsed(e);
      push(e,el!==null?el+'d since bonus received — review close timing.':'Bonus received — review close timing.',6.2,el===null?999999:el,{category:'bonus-received'});
      return;
    }

    // Data-quality item: an open entry without an opened date cannot calculate
    // requirement or close deadlines.
    if(!e.opened){
      push(e,'Missing opened date — deadlines cannot be calculated.',7.0,999999,{category:'data-quality'});
      return;
    }

    // If it is open but has no requirement deadline, keep it lower priority.
    if(e.opened&&!e.reqDays){
      const od=dB(e.opened,td());
      push(e,od>0?od+'d open — review bonus requirements.':'Open — review bonus requirements.',7.5,od<0?0:od,{category:'review'});
    }
  });

  // v3.3.83: Needs Attention should feel like a real task list.
  // Old behavior grouped requirement deadlines before safe-close countdowns,
  // so an 86-day requirement appeared above a 58-day safe-close task.
  // New behavior: urgent/overdue first, then closest actionable day across
  // requirements, timers, and safe-close countdowns.
  function attentionUrgencyGroup(s){
    const cat=String(s?.category||'');
    const text=String(s?.rsn||'');
    const d=Number.isFinite(s?.days)?s.days:999999;
    if(/overdue|passed|due today|is due|Safe to close now/i.test(text)||d===0)return 0;
    if(cat==='timer'||cat==='requirement'||cat==='close')return 1;
    if(cat==='waiting-bonus'||cat==='bonus-received')return 2;
    if(cat==='data-quality'||cat==='review')return 3;
    return 4
  }
  function attentionCategoryOrder(s){
    const cat=String(s?.category||'');
    return cat==='requirement'?0:cat==='timer'?1:cat==='close'?2:cat==='waiting-bonus'?3:cat==='bonus-received'?4:cat==='data-quality'?5:cat==='review'?6:9
  }
  function compareAttention(a,b){
    return attentionUrgencyGroup(a)-attentionUrgencyGroup(b)
      || (a.days||999999)-(b.days||999999)
      || attentionCategoryOrder(a)-attentionCategoryOrder(b)
      || (a.pri||99)-(b.pri||99)
      || (b.bonus||0)-(a.bonus||0)
      || String(a.bank||'').localeCompare(String(b.bank||''))
  }

  const bestByEntry=new Map();
  sug.forEach(s=>{
    const key=s.dedupeKey||s.entryId||s.bank;
    const prev=bestByEntry.get(key);
    if(!prev||compareAttention(s,prev)<0)bestByEntry.set(key,s);
  });

  return Array.from(bestByEntry.values()).sort(compareAttention)
}

function getChurnSuggestions(){
  const sug=[];
  entries.forEach(e=>{
    if(!e||!e.bank||!e.closed||isNonRepeatableEntry(e))return;
    let ready='';
    try{
      if(typeof window.churnReadyDate==='function')ready=window.churnReadyDate(e)||'';
      else if(typeof churnReadyDate==='function')ready=churnReadyDate(e)||'';
    }catch{}
    if(!ready)return;
    const dl=Math.max(0,dB(td(),ready));
    let reached=false,checked=false;
    try{if(typeof window.btRecordedApplicationReached==='function'){checked=true;reached=!!window.btRecordedApplicationReached(e)}}catch{}
    sug.push({bank:e.bank,rsn:reached||dl<=0?'Ready to review a new offer.':dl+'d until the next bonus review.',bonus:e.bonus||0,showBonus:false,days:dl,readyDate:ready})
  });
  return sug.sort((a,b)=>a.days-b.days||(b.bonus||0)-(a.bonus||0)||a.bank.localeCompare(b.bank))
}

function chartData(){
  const ms=[];
  for(let m=0;m<12;m++){
    const l=['J','F','M','A','M','J','J','A','S','O','N','D'][m];
    const t=entries.filter(e=>isCompleted(e)&&new Date(e.closed+'T00:00:00').getFullYear()===dashYear&&new Date(e.closed+'T00:00:00').getMonth()===m).reduce((s,e)=>s+(e.bonus||0),0);
    ms.push({l,t})
  }
  return ms
}


/* Bank Identity v3.3.42
   Centralized bank matching. Display names can vary, but duplicate/churn
   matching uses canonical bank family + personal/business type. */
const BANK_IDENTITY_VERSION='3.3.92';
function normBankText(v){return String(v||'').toLowerCase().replace(/[®™℠]/g,'').replace(/&/g,' and ').replace(/\*/g,' ').replace(/[^a-z0-9]+/g,' ').replace(/\s+/g,' ').trim()}
function bankAliasGroups(){return[
  ['chase','CHA',['chase','jpmorgan chase','jp morgan chase','jpmorgan','jp morgan','jpm']],
  ['bank of america','BOA',['bank of america','bofa','boa','merrill']],
  ['u.s. bank','USB',['u s bank','us bank','u s bancorp','us bancorp','usb','bank smartly','smartly checking']],
  ['wells fargo','WFB',['wells fargo','wf bank']],
  ['capital one','CAP',['capital one','cap one','c1 bank']],
  ['citibank','CIT',['citibank','citi bank','citi']],
  ['pnc bank','PNC',['pnc','pnc bank','virtual wallet','performance select']],
  ['regions bank','REG',['regions','regions bank','lifegreen','life green']],
  ['equity bank','EQU',['equity bank','equity bancshares','bloom bonus']],
  ['busey bank','BUS',['busey','busey bank','foundation checking','pillar banking','levelup']],
  ['academy bank','ACA',['academy bank','academy']],
  ['bmo','BMO',['bmo','bmo bank','bank of montreal']],
  ['fifth third','FTH',['fifth third','fifth third bank','53 bank','5 3 bank','5/3 bank']],
  ['td bank','TDB',['td bank','td checking']],
  ['huntington bank','HUN',['huntington','huntington bank']],
  ['central bank','CEN',['central bank']],
  ['community america','CAC',['community america','communityamerica','cacu','community america credit union']],
  ['ally bank','ALY',['ally','ally bank']],
  ['citizens bank','CTZ',['citizens','citizens bank']],
  ['comerica bank','COM',['comerica','comerica bank']],
  ['morgan stanley private bank','MSP',['morgan stanley private bank','morgan stanley','etrade','e trade','e trade bank','max rate checking']],
  ['keybank','KEY',['keybank','key bank']],
  ['m&t bank','MTB',['m t bank','mt bank','m and t bank','mandt bank','m t']],
  ['navy federal','NFC',['navy federal','navy federal credit union','nfcu']],
  ['santander bank','SAN',['santander','santander bank']],
  ['truist','TRU',['truist','truist bank','bb and t','bbt','suntrust']],
  ['vantage credit union','VAN',['vantage cu','vantage credit union','vantage']],
  ['schwab','SCH',['schwab','charles schwab','schwab bank']],
  ['discover bank','DSC',['discover','discover bank']],
  ['sofi','SOF',['sofi','sofi bank']],
  ['marcus','MAR',['marcus','goldman sachs','marcus by goldman sachs']],
  ['simmons bank','SIM',['simmons bank','simmons']],
  ['first national bank','FNB',['first national bank','fnb']]
]}
function aliasMatchFamily(n){
  n=normBankText(n);
  if(!n)return'';
  for(const [family,,aliases] of bankAliasGroups()){
    for(const a of aliases){
      const aa=normBankText(a);
      if(!aa)continue;
      if(n===aa||n.includes(' '+aa+' ')||n.startsWith(aa+' ')||n.endsWith(' '+aa)||n.includes(aa))return family;
    }
  }
  return'';
}
function normalizeAccountType(v){
  const s=String(v||'').toLowerCase().trim();
  if(['business','biz','b','commercial'].includes(s))return'business';
  if(['personal','consumer','individual','p'].includes(s))return'personal';
  return'';
}
function detectAccountTypeFromText(v){
  const n=normBankText(v);
  // Future-proof default: only mark Business when the text clearly says business.
  // Everything else defaults to Personal so there is no Unknown lane.
  if(!n)return'personal';
  if(/\b(biz|business|commercial|merchant|treasury|sboffer|llc|pllc|ein|dba|sole prop|sole proprietor|business complete|business advantage|performance business|enhanced business|basic business|business checking|small business)\b/i.test(n))return'business';
  return'personal';
}
function inferAccountTypeForEntry(e){
  const explicit=normalizeAccountType(e&&e.accountType);
  if(explicit)return explicit;
  const id=String((e&&e.id)||'').toUpperCase();
  const m=id.match(/^[A-Z0-9]{3}-([PB])-\d{2}$/);
  if(m)return m[1]==='B'?'business':'personal';
  const text=[e&&e.bank,e&&e.acct,e&&e.accountName,e&&e.analyzedTC,e&&e.completeBonusText,e&&e.eligibilityText,e&&e.notes].filter(Boolean).join(' ');
  return detectAccountTypeFromText(text);
}
function accountTypeCode(v){
  const t=(v&&typeof v==='object')?inferAccountTypeForEntry(v):(normalizeAccountType(v)||detectAccountTypeFromText(v));
  return t==='business'?'B':'P';
}
function accountTypeLabel(v){
  const t=(v&&typeof v==='object')?inferAccountTypeForEntry(v):(normalizeAccountType(v)||detectAccountTypeFromText(v));
  return t==='business'?'Business':'Personal';
}
function accountTypeChipHtml(e){
  const t=inferAccountTypeForEntry(e);
  const cls=t==='business'?'c2':'c1';
  const label=t==='business'?'BUSINESS':'PERSONAL';
  return '<span class="card-mini-chip acct-type-chip '+cls+'">'+label+'</span>'
}
function normalizeEntryAccountTypeRow(e){
  if(!e||typeof e!=='object')return e;
  const current=normalizeAccountType(e.accountType);
  if(current)return{...e,accountType:current};
  return{...e,accountType:inferAccountTypeForEntry(e)||'personal'};
}
function migrateEntryAccountTypes(rows){
  let changed=false;
  const next=(rows||[]).map(e=>{const before=e&&e.accountType;const row=normalizeEntryAccountTypeRow(e);if((row&&row.accountType)!==before)changed=true;return row});
  return next;
}
function syncModalAccountTypeFromBank(){
  if(!modal)return;
  const cur=normalizeAccountType(modal.accountType);
  if(cur)return;
  modal.accountType=detectAccountTypeFromText([modal.bank,modal.analyzedTC,modal.completeBonusText,modal.eligibilityText].filter(Boolean).join(' '));
}
function bankTypeInfo(name){
  const n=normBankText(name);
  const biz=/\b(biz|business|commercial|merchant|treasury|sboffer|llc|pllc|inc|corp|corporation|company|sole prop|sole proprietor|ein|business complete|business advantage|performance business|enhanced business|basic business|business checking|small business)\b/i.test(n);
  if(biz)return{type:'B',explicit:true,reason:'business'};
  const personal=/\b(personal|consumer|individual|household|total checking|safebalance|advantage plus|advantage relationship|smartly|virtual wallet|life green|lifegreen|bloom|foundation checking|pillar banking|max rate|maxrate|everyday checking|college checking|sapphire checking|premier plus checking|checking and savings combo)\b/i.test(n);
  if(personal)return{type:'P',explicit:true,reason:'personal'};
  return{type:'P',explicit:false,reason:'default-personal'};
}
function bankTypeCode(name){
  if(name&&typeof name==='object'){
    const explicit=normalizeAccountType(name.accountType);
    if(explicit==='business')return'B';
    if(explicit==='personal')return'P';
    const info=bankTypeInfo(name.bank||'');
    if(info.explicit)return info.type;
    const id=String(name.id||'').toUpperCase();
    const m=id.match(/^[A-Z0-9]{3}-([PB])-\d{2}$/);
    return m?m[1]:info.type;
  }
  return bankTypeInfo(name).type
}
function normalizeBankFamily(name){
  let n=normBankText(name);
  const direct=aliasMatchFamily(n);
  if(direct)return direct;
  n=n.replace(/\b(biz|business|commercial|merchant|small business|personal|consumer|checking|savings|account|accounts|bonus|promo|offer|banking|bank)\b/g,' ')
     .replace(/\b(essentials|preferred|complete|advantage|everyday|premier|plus|basic|elite|select|smartly|total|relationship|fundamentals|enhanced|performance|virtual|wallet)\b/g,' ')
     .replace(/\s+/g,' ').trim();
  const second=aliasMatchFamily(n);
  return second||n;
}
function bankCode(name){
  const family=normalizeBankFamily(name);
  const found=bankAliasGroups().find(g=>g[0]===family);
  if(found)return found[1];
  const overrides={'u.s bank':'USB','u.s. bank':'USB','bank of america':'BOA','wells fargo':'WFB','capital one':'CAP','fifth third':'FTH','pnc bank':'PNC','regions bank':'REG'};
  if(overrides[family])return overrides[family];
  const words=family.replace(/[^a-z0-9 ]/g,'').split(' ').filter(Boolean).filter(w=>!['bank','credit','union','financial','federal'].includes(w));
  if(!words.length)return'BNK';
  if(words.length===1)return words[0].slice(0,3).toUpperCase().padEnd(3,'X');
  return (words[0][0]+(words[1]?.[0]||'')+(words[2]?.[0]||words[1]?.[1]||'')).toUpperCase().padEnd(3,'X').slice(0,3);
}
function bankIdentity(name){const family=normalizeBankFamily(name);const typeInfo=bankTypeInfo(name);return{family,code:bankCode(name),type:typeInfo.type,typeExplicit:typeInfo.explicit,key:bankCode(name)+'|'+typeInfo.type,display:String(name||'').trim()}}
function bankKey(name){return bankIdentity(name).key}
function entryBankType(e){
  const explicit=normalizeAccountType(e&&e.accountType);
  if(explicit==='business')return'B';
  if(explicit==='personal')return'P';
  const id=String((e&&e.id)||'').toUpperCase();
  const m=id.match(/^[A-Z0-9]{3}-([PB])-\d{2}$/);
  const nameInfo=bankTypeInfo((e&&e.bank)||e||'');
  if(nameInfo.explicit)return nameInfo.type;
  return m?m[1]:nameInfo.type;
}
function entryBankIdentity(e){const bank=(e&&e.bank)||e||'';const idt=bankIdentity(bank);idt.type=entryBankType(e);idt.key=idt.code+'|'+idt.type;return idt}
function entryBankKey(e){return entryBankIdentity(e).key}
function isOfficialEntryId(id){return /^[A-Z0-9]{3}-[PB]-\d{2}$/i.test(String(id||'').trim())}
function makeDraftId(bank){const bankName=(bank&&typeof bank==='object')?(bank.bank||''):bank;return 'DRAFT-'+bankCode(bankName)+'-'+bankTypeCode(bank)+'-'+Math.random().toString(36).slice(2,6).toUpperCase()}
function officialIdSet(){return new Set(entries.map(e=>e&&e.id).filter(isOfficialEntryId).map(id=>String(id).toUpperCase()))}
function assignEntryIdForCreate(entry){const next=normalizeEntryAccountTypeRow({...entry});next.id=next.opened?genId(next,officialIdSet()):makeDraftId(next);return next}
function promoteDraftEntryId(entry,oldId){const next=normalizeEntryAccountTypeRow({...entry});if(next.opened&&!isOfficialEntryId(next.id)){next.id=genId(next,officialIdSet());if(oldId&&oldId!==next.id)remapEntryReferences(oldId,next.id,next.bank)}return next}
function remapEntryReferences(oldId,newId,bank){if(!oldId||!newId||oldId===newId)return;saveProfileEvents(loadProfileEvents().map(x=>x.entryId===oldId&&bankKey(x.bank)===bankKey(bank)?{...x,entryId:newId}:x));saveUserDatapoints(loadUserDatapoints().map(x=>x.entryId===oldId&&bankKey(x.bank)===bankKey(bank)?{...x,entryId:newId}:x));const reqs=loadReqs();let changed=false;Object.keys(reqs||{}).forEach(k=>{const row=reqs[k];if(row&&row.sourceEntryId===oldId&&bankKey(row.bank||k)===bankKey(bank)){reqs[k]={...row,sourceEntryId:newId};changed=true}});if(changed)saveReqs(reqs)}
function getEntryDisplayId(e){if(!e)return'';if(isOfficialEntryId(e.id))return e.id;return e.opened?'Pending ID refresh':'Pending open date'}
/* Duplicate handling is driven by canonical bank family + personal/business type.
   If the typed name is ambiguous and both personal/business records exist, the
   app shows a picker instead of silently creating or replacing the wrong bank. */
function getBankMatches(bankInput){
  const bankName=(bankInput&&typeof bankInput==='object')?(bankInput.bank||''):bankInput;
  if(!bankName)return[];
  const wanted=(bankInput&&typeof bankInput==='object')?entryBankIdentity(bankInput):bankIdentity(bankName);
  const explicitType=bankInput&&typeof bankInput==='object'&&['personal','business'].includes(normalizeAccountType(bankInput.accountType));
  const sameFamily=entries.filter(e=>e&&e.bank&&entryBankIdentity(e).family===wanted.family&&compatibleAccountProducts(typeof bankInput==='object'?bankInput:{bank:bankName},e));
  if(!sameFamily.length)return[];
  if(wanted.typeExplicit||explicitType)return sameFamily.filter(e=>entryBankType(e)===wanted.type);
  const sameType=sameFamily.filter(e=>entryBankType(e)===wanted.type);
  const types=new Set(sameFamily.map(entryBankType));
  if(types.size>1)return sameFamily;
  return sameType.length?sameType:sameFamily;
}
function isActiveEntry(e){return!!(e&&e.bank&&!e.closed)}
function entryRecencyDate(e){return e?.closed||e?.opened||''}
function findExistingByBank(bankName){
  const matches=getBankMatches({bank:bankName});
  if(!matches.length)return null;
  const active=matches.find(isActiveEntry);
  if(active)return active;
  return [...matches].sort((a,b)=>entryRecencyDate(b).localeCompare(entryRecencyDate(a)))[0]||null;
}
function makeDuplicatePrompt(newData,existingEntry,source='manual'){
  return{newData,existingEntry,mode:isActiveEntry(existingEntry)?'active':'history',source};
}
function entryTypeLabel(x){const t=(x&&typeof x==='object')?entryBankType(x):bankTypeCode(x);return t==='B'?'Business':'Personal'}
function sortMatchChoices(bankName,matches){
  const wanted=bankIdentity(bankName);
  return[...matches].sort((a,b)=>{
    const ai=entryBankIdentity(a),bi=entryBankIdentity(b);
    const aExact=ai.key===wanted.key?0:1;
    const bExact=bi.key===wanted.key?0:1;
    if(aExact!==bExact)return aExact-bExact;
    const aActive=isActiveEntry(a)?0:1;
    const bActive=isActiveEntry(b)?0:1;
    if(aActive!==bActive)return aActive-bActive;
    return entryRecencyDate(b).localeCompare(entryRecencyDate(a));
  });
}
function handleDuplicateFlow(newData,source='manual'){
  const bank=(newData&&newData.bank)||'';
  const matches=sortMatchChoices(bank,getBankMatches(newData));
  if(!matches.length)return false;
  if(matches.length>1){matchPickerPrompt={newData,matches,source,identity:bankIdentity(bank)};return true;}
  overwritePrompt=makeDuplicatePrompt(newData,matches[0],source);return true;
}
function replaceCandidateStatus(e){
  try{return status(e)||''}catch{return''}
}
function isOldReplacementCandidate(e){
  if(!e||!e.bank)return false;
  const st=replaceCandidateStatus(e);
  return !!(e.closed||/CHURN|READY|WAITING/i.test(st)||!isActiveEntry(e))
}
function replacementCandidateScore(newData,e){
  if(!e)return 9999;
  const ni=entryBankIdentity(newData||{}), ei=entryBankIdentity(e);
  let score=0;
  if(ei.family!==ni.family)score+=80;
  if(ei.type!==ni.type)score+=15;
  if(!isOldReplacementCandidate(e))score+=25;
  if(isActiveEntry(e))score+=20;
  if(e.closed)score-=8;
  if(/TIME TO CHURN|READY/i.test(replaceCandidateStatus(e)))score-=12;
  return score
}
function replacementCandidateLabel(e){
  const st=replaceCandidateStatus(e);
  const bits=[];
  bits.push(entryTypeLabel(e)+' · '+accountProductLabel(entryProductType(e)));
  if(st)bits.push(st);
  if(e.opened)bits.push('Opened '+fD(e.opened));
  if(e.closed)bits.push('Closed '+fD(e.closed));
  if(e.bonus)bits.push(fM(e.bonus));
  bits.push('ID '+(getEntryDisplayId(e)||e.id||''));
  return (e.bank||'Unknown')+' — '+bits.join(' · ')
}
function replacementIdentityCompatible(newData,e){
  if(!newData||!e)return false;
  const ni=entryBankIdentity(newData),ei=entryBankIdentity(e);
  if(ni.family!==ei.family||!compatibleAccountProducts(newData,e))return false;
  const explicit=['personal','business'].includes(normalizeAccountType(newData.accountType));
  return !explicit||ni.type===ei.type;
}
function getManualReplacementCandidates(newData,currentId=''){
  return entries
    .filter(e=>e&&e.bank&&e.id!==currentId&&replacementIdentityCompatible(newData,e))
    .sort((a,b)=>replacementCandidateScore(newData,a)-replacementCandidateScore(newData,b)||entryRecencyDate(b).localeCompare(entryRecencyDate(a))||String(a.bank||'').localeCompare(String(b.bank||'')))
    .slice(0,40)
}
function handleManualReplacementPicker(newData,source='manual',currentId=''){
  if(!newData||!newData.bank)return false;
  const candidates=getManualReplacementCandidates(newData,currentId);
  if(!candidates.length)return false;
  replacementPickerPrompt={
    newData,
    candidates,
    selectedId:candidates[0]?.id||'',
    source,
    currentId,
    title:currentId?'Replace old entry from Edit?':'Replace an old entry?',
    message:currentId
      ?'Choose an old/cooldown/ready entry to overwrite with this edited entry. This removes the duplicate you are editing.'
      :'Choose an old/cooldown/ready entry to replace, or create this as a separate new entry.'
  };
  return true
}
function setReplacementPickerTarget(id){if(replacementPickerPrompt){replacementPickerPrompt.selectedId=id;R()}}
function doReplacementPickerReplace(){
  if(!replacementPickerPrompt)return;
  const p=replacementPickerPrompt;
  const picked=p.candidates.find(x=>x.id===p.selectedId);
  if(!picked){alert('Choose an old entry first.');return}
  if(!replacementIdentityCompatible(p.newData,picked)){alert('That entry is not the same bank/product type and cannot be replaced.');return}
  overwritePrompt=makeDuplicatePrompt(p.newData,picked,p.source||'manual-picker');
  overwritePrompt.removeEntryId=p.currentId||'';
  replacementPickerPrompt=null;
  expanded=picked.id;tab='tracker';search='';
  R()
}
function doReplacementPickerCreateSeparate(){
  if(!replacementPickerPrompt)return;
  const p=replacementPickerPrompt;
  const d={...p.newData};
  const next=assignEntryIdForCreate({...d,checklist:[],customTimers:normalizeTimerList(d.customTimers||[]),feeChecked:false});
  hydrateTimersFromOpened(next);Object.assign(next,normalizeLifecycleEntry(next));
  if(window.btVerifiedImportReplacementCheck?.(next)===false){alert('Saved records or terms changed. Nothing was imported; reopen the verified link.');return;}
  entries.push(next);entries=sortE(entries);sv(SK,entries);
  syncProfileEventsFromEntry(next);refreshSavedReqFromEntry(next);learnAnalyzerMemoryFromEntry(next);saveTermsArchiveForNewCycle(next,'new-separate-cycle');
  replacementPickerPrompt=null;modal=null;expanded=next.id;tab='tracker';search='';showInlineAZ=false;inlineResult=null;
  R();
  window.btVerifiedImportSaved?.(next);
}
function doReplacementPickerBack(){
  if(!replacementPickerPrompt)return;
  window.btVerifiedImportCancel?.();
  const p=replacementPickerPrompt;
  modal={...p.newData,checklist:Array.isArray(p.newData?.checklist)?p.newData.checklist:[],_edit:!!p.currentId,id:p.currentId||p.newData.id||'',_skipManualReplacePrompt:true};
  replacementPickerPrompt=null;
  R()
}
function beginManualReplaceFromEdit(){
  if(!modal||!modal._edit){alert('Open an existing entry first.');return}
  const d=collectModalEntryData();
  if(!d)return;
  const targetId=modal._manualReplaceTarget||'';
  const target=entries.find(e=>e.id===targetId);
  if(!target){alert('Choose an old entry to replace.');return}
  if(target.id===modal.id){alert('Choose a different old entry, not the same entry you are editing.');return}
  overwritePrompt=makeDuplicatePrompt(d,target,'edit-manual-replace');
  overwritePrompt.removeEntryId=modal.id||'';
  modal=null;replacementPickerPrompt=null;expanded=target.id;tab='tracker';search='';
  R()
}
function dpSignature(bank,method){return bankKey(bank)+'|'+String(method||'').trim().toLowerCase()}
function syncExistingDatapointsToDB(){const rows=loadUserDatapoints();const seen=new Set(rows.map(r=>dpSignature(r.bank,r.method)));let changed=false;entries.forEach(e=>{if(!e||!e.bank||!e.dataPoint)return;const sig=dpSignature(e.bank,e.dataPoint);if(seen.has(sig))return;rows.push(normalizeUserDatapoint({bank:e.bank,method:e.dataPoint,note:'Imported from tracker history',date:e.closed||e.bonusRecd||e.opened||td(),entryId:e.id||''}));seen.add(sig);changed=true});if(changed)saveUserDatapoints(rows)}
function normalizeCommunityDatapoint(row,i){
 const x=row&&typeof row==='object'?row:{};
 const out={...x,id:String(x.id||('cdp_'+(i||0)+'_'+Math.random().toString(36).slice(2,6))),bank:String(x.bank||'').trim(),method:String(x.method||'').trim(),result:String(x.result||x.note||'').trim(),link:String(x.link||'').trim()};
 for(const k of ['product','accountType','reportedAt','eventDate','threadDate','checkedAt','sourceName','evidenceKind','dateLabel'])out[k]=String(x[k]||'').trim();
 out.outcome=['worked','failed','mixed','pending','unknown'].includes(x.outcome)?x.outcome:'unknown';return out;
}
function untouchedCommunitySeed(x){
 return !Object.keys(x).some(k=>!['id','bank','method','result','link','outcome','product','accountType','reportedAt','eventDate','threadDate','checkedAt','sourceName','evidenceKind','dateLabel'].includes(k))&&!['product','accountType','reportedAt','eventDate','threadDate','checkedAt','sourceName','evidenceKind','dateLabel'].some(k=>x[k])&&(!x.outcome||x.outcome==='unknown')&&DATA_POINTS.some(([bank,method,result,link],i)=>x.id==='cdp_'+i&&x.bank===bank&&x.method===method&&x.result===result&&x.link===link);
}
function isOfferReference(x){return untouchedCommunitySeed(x)&&safeExternalUrl(x.link).includes('doctorofcredit.com/')&&!x.link.includes('/knowledge-base/list-methods-banks-count-direct-deposits/')&&DATA_POINTS.some(([b,m,r,u])=>b===x.bank&&m===x.method&&r===x.result&&u===x.link)}
function communitySig(x){return normalizeBankFamily(x.bank)+'|'+String(x.method||'').trim().toLowerCase()}
function defaultCommunityRows(){return DATA_POINTS.map(([bank,method,result,link],i)=>normalizeCommunityDatapoint({id:'cdp_'+i,bank,method,result,link},i))}
function loadCommunityDatapoints(){
 const saved=ld(COMMUNITY_DP_KEY,[]);
 return (Array.isArray(saved)?saved:[]).map(normalizeCommunityDatapoint).filter(x=>x.bank&&x.method);
}
function saveCommunityDatapoints(rows){sv(COMMUNITY_DP_KEY,(rows||[]).map(normalizeCommunityDatapoint).filter(x=>x.bank&&x.method));try{localStorage.setItem(COMMUNITY_DP_SEED_KEY,'doc_v2')}catch{}}
function getCommunityDatapoints(){
 const saved=loadCommunityDatapoints().filter(x=>!untouchedCommunitySeed(x)),curated=(window.BTCommunityCatalog?.reports||[]).map(normalizeCommunityDatapoint);
 const publicRows=(window.BTCommunityEvidence?.reports||[]).map(normalizeCommunityDatapoint);
 // Collapse only equivalent publisher-index summaries in this view. Dated
 // firsthand reports and all manually recorded evidence remain independent.
 const indexKey=x=>communitySig(x)+'|'+x.outcome+'|'+String(x.sourceName||'').toLowerCase();
 const newer=new Set(publicRows.map(indexKey));
 return [...saved,...curated.filter(x=>x.evidenceKind!=='source-index'||!newer.has(indexKey(x))),...publicRows];
}
function dpEvidenceDate(x){const date=dpValidDate(x.eventDate)||dpValidDate(x.reportedAt)||'';return date<=td()?date:''}
function dpFreshness(x){const raw=dpValidDate(x.eventDate)||dpValidDate(x.reportedAt);if(raw>td())return 'Future date — review';const date=dpEvidenceDate(x);if(!date)return 'Date unknown';return dB(date,td())>90?'Older than 90 days':'Recent'}
function dpMethodConflict(group,row){
 if(!group||!['worked','failed'].includes(row.outcome))return false;
 const method=String(row.method||'').trim().toLowerCase();
 return [...group.user.filter(x=>x.confirmedByUser),...group.community].some(x=>x.id!==row.id&&String(x.method||'').trim().toLowerCase()===method&&['worked','failed'].includes(x.outcome)&&x.outcome!==row.outcome);
}
function dpTrustRank(x,kind){return kind==='personal'&&x.confirmedByUser&&['worked','failed','mixed'].includes(x.outcome)?0:kind==='personal'?2:1}
function dpReportDate(x){return dpValidDate(x.eventDate)||dpValidDate(x.reportedAt)||''}
function dpValidDate(v){const x=String(v||'');if(!/^\d{4}-\d{2}-\d{2}$/.test(x))return'';const d=new Date(x+'T12:00:00Z');return !isNaN(d)&&d.toISOString().slice(0,10)===x?x:''}
function dpOutcome(x){return {worked:'Reported success',failed:'Reported failure',mixed:'Mixed reports',pending:'Still waiting',unknown:'Result not recorded'}[x.outcome]||'Result not recorded'}
function dpFilterRows(rows){return rows.filter(x=>{
 if(dpFilters.result!=='all'&&x.outcome!==dpFilters.result)return false;
 if(dpFilters.type!=='all'&&(x.accountType||'unknown')!==dpFilters.type)return false;
 if(dpFilters.source!=='all'&&(dpFilters.source==='reddit'?!/reddit/i.test(x.sourceName):!/doctor of credit/i.test(x.sourceName)))return false;
 if(dpFilters.dated==='recent'){const d=dpReportDate(x),today=td();if(!d||d>today||(Date.parse(today+'T12:00:00Z')-Date.parse(d+'T12:00:00Z'))>90*86400000)return false;}
 return true;
})}
function resetDPFilters(){dpTaskBankKey='';dpTaskEntryId='';dpFilters={view:'all',scope:'all',result:'all',type:'all',source:'all',dated:'all'};R()}
function setDPFilter(key,value){if(Object.prototype.hasOwnProperty.call(dpFilters,key))dpFilters[key]=value;R()}
function reportSearchMatch(x,q){return [x.method,x.note,x.result,x.product,x.sourceName,x.eventDate,x.reportedAt,x.accountType].join(' ').toLowerCase().includes(q)}
function datapointBankKey(carrier){const id=typeof carrier==='string'?bankIdentity(carrier):entryBankIdentity(carrier);return id.family+'|'+id.type}
function dpAccountLabel(type){return type==='business'?'Business':type==='personal'?'Personal':'Type not specified'}
function buildDatapointGroups(){
 const map=new Map(),ensure=(bank,carrier,isReport=false)=>{
  const identity=carrier?entryBankIdentity(carrier):bankIdentity(bank),type=isReport?(carrier?.accountType==='business'?'business':carrier?.accountType==='personal'?'personal':'unknown'):(identity.type==='B'?'business':'personal');
  const key=identity.family+'|'+(type==='business'?'B':type==='personal'?'P':'U');
  if(!map.has(key))map.set(key,{key,bank:bank||'Unknown bank',accountType:type,user:[],community:[],entryCount:0});return map.get(key);
 };
 entries.forEach(e=>{if(e?.bank)ensure(e.bank,e).entryCount++});
 loadUserDatapoints().forEach(x=>ensure(x.bank,x,true).user.push(x));
 getCommunityDatapoints().forEach(x=>ensure(x.bank,x,true).community.push(x));
 const q=dpSearch.trim().toLowerCase();
 return [...map.values()].filter(g=>!dpTaskBankKey||g.key===dpTaskBankKey).filter(g=>dpFilters.scope!=='mine'||g.entryCount>0).map(g=>{
  let community=dpFilterRows(g.community),user=g.user.filter(x=>
   (dpFilters.result==='all'||x.outcome===dpFilters.result)
   &&(dpFilters.type==='all'||(x.accountType||'unknown')===dpFilters.type));
  if(dpFilters.view==='personal')community=[];
  if(q&&!g.bank.toLowerCase().includes(q)){community=community.filter(x=>reportSearchMatch(x,q));user=user.filter(x=>reportSearchMatch(x,q))}
  community.sort((a,b)=>dpEvidenceDate(b).localeCompare(dpEvidenceDate(a))||a.method.localeCompare(b.method));
  user.sort((a,b)=>Number(b.confirmedByUser)-Number(a.confirmedByUser)||dpEvidenceDate(b).localeCompare(dpEvidenceDate(a)));
  return {...g,community,user};
 }).filter(g=>g.community.length||g.user.length||((!q||g.bank.toLowerCase().includes(q))&&g.entryCount&&dpFilters.result==='all'&&dpFilters.type==='all'&&dpFilters.source==='all'&&dpFilters.dated==='all')).sort((a,b)=>(b.entryCount>0)-(a.entryCount>0)||a.bank.localeCompare(b.bank)||a.accountType.localeCompare(b.accountType));
}
function toggleDPBank(key){dpExpandedBankKey=dpExpandedBankKey===key?'':key;R()}
function addUserDPForBank(bankEnc,accountType){const bank=decodeURIComponent(bankEnc||'');if(!bank)return;dpEditor={type:'user',mode:'new',id:'',bank,method:'',note:'',lastConfirmedAt:'',eventDate:'',outcome:'',confirmedByUser:false,accountType:accountType|| (dpTaskBankKey?buildDatapointGroups().find(g=>g.key===dpTaskBankKey)?.accountType||'':'')};dpExpandedBankKey=datapointBankKey(bank);R()}
function addCommunityDPForBank(bankEnc,accountType){const bank=decodeURIComponent(bankEnc||'');if(!bank)return;dpEditor={type:'community',mode:'new',id:'',bank,method:'',result:'',link:'',accountType:accountType||''};dpExpandedBankKey=datapointBankKey(bank);R()}
function openUserDPEditor(id){const item=loadUserDatapoints().find(r=>r.id===id);if(!item)return;dpEditor={...item,type:'user',mode:'edit',reconfirmed:false,originalFingerprint:JSON.stringify(item)};R()}
function openCommunityDPEditor(id){const item=loadCommunityDatapoints().find(r=>r.id===id);if(!item)return;dpEditor={...item,type:'community',mode:'edit'};R()}
function closeDPEditor(){dpEditor=null;R()}
function dpEvidenceChanged(a,b){
 return ['bank','method','outcome','eventDate','accountType','product','depositAmount'].some(key=>String(a?.[key]??'')!==String(b?.[key]??''));
}
function dpEditorMaterialChange(key,value){
 if(!dpEditor)return;
 const d=dpEditor,changed=String(d[key]??'')!==String(value);
 d[key]=value;
 if(changed&&d.errorField===key){
  delete d.error;delete d.errorField;
  document.getElementById('dp-exp-'+key)?.removeAttribute?.('aria-invalid');
  document.getElementById('dp-experience-error')?.remove?.();
 }
 if(changed&&d.type==='user'){
  d.reconfirmed=false;
  d.confirmedByUser=false;
  const checkbox=document.querySelector('.research-editor .experience-confirm input');
  if(checkbox)checkbox.checked=false;
 }
}
function saveDPEditor(){if(!dpEditor)return;if(dpEditor.link&&!safeExternalUrl(dpEditor.link)){alert('Use a source link beginning with https:// or http://.');return}const bank=String(dpEditor.bank||'').trim();const method=String(dpEditor.method||'').trim();if(!bank||!method){return dpEditorError(!bank?'Enter the receiving bank.':'Enter where the money came from.',!bank?'bank':'method')}if(dpEditor.type==='user'){
 const d=dpEditor,date=dpValidDate(d.eventDate),confirmed=['worked','failed','mixed'].includes(d.outcome);
 if(!['worked','failed','mixed','pending','unknown'].includes(d.outcome))return dpEditorError('Choose whether the bank counted this deposit.','outcome');
 if(method.length>160)return dpEditorError('Keep the deposit source to 160 characters. Put extra details in Notes.','method');
 if(d.eventDate&&(!date||date>td()))return dpEditorError('Choose a valid result date that is not in the future.','eventDate');
 if(confirmed&&!date)return dpEditorError('Enter the date you checked this result.','eventDate');
 if(confirmed&&!d.confirmedByUser)return dpEditorError('Confirm that you checked this result yourself.','confirmed');
 if(d.depositAmount!==undefined&&d.depositAmount!==''&&(!/^\d+(?:\.\d{1,2})?$/.test(String(d.depositAmount))||!Number.isFinite(Number(d.depositAmount))||Number(d.depositAmount)<=0))return dpEditorError('Enter the amount deposited, using up to two decimal places, or leave it blank.','depositAmount');
 const rows=loadUserDatapoints(),idx=d.mode==='edit'?rows.findIndex(r=>r.id===d.id):-1;
 const original=idx>=0?rows[idx]:null;
 if(d.mode==='edit'&&(!original||(d.originalFingerprint&&d.originalFingerprint!==JSON.stringify(original))))return dpEditorError('This report changed. Close it and reopen the latest version.');
 if(date&&d.cycleOpened&&date<d.cycleOpened)return dpEditorError('The result date cannot be before the account opened.','eventDate');
 const materialChange=!!original&&dpEvidenceChanged(original,{...d,bank,method,eventDate:date});
 if(materialChange&&original.confirmedByUser&&d.reconfirmed!==true)return dpEditorError('Confirm the updated result again before saving.','confirmed');
 const attested=confirmed&&d.confirmedByUser===true;
 const newAttestation=attested&&(!original||!original.confirmedByUser||materialChange);
 const record=normalizeUserDatapoint({...original,...d,bank,method,note:String(d.note||'').trim(),eventDate:date,
 confirmedByUser:attested,confirmedAt:attested?(newAttestation?td():original?.confirmedAt||''):'',
 lastConfirmedAt:newAttestation?td():original?.lastConfirmedAt||d.lastConfirmedAt||'',updatedAt:td(),
 revisions:original?[...(original.revisions||[]),{...original,revisions:undefined}]:[]});
 delete record.error;delete record.errorField;delete record.type;delete record.mode;delete record.originalFingerprint;delete record.reconfirmed;
 if(idx>=0)rows[idx]=record;else rows.unshift(record);
 try{saveUserDatapoints(rows)}catch(error){return dpEditorError('Your report could not be saved. Please try again.')}
 dpExpandedBankKey=datapointBankKey(record);dpEditor=null;R();return}
if(dpEditor.eventDate&&(!dpValidDate(dpEditor.eventDate)||dpEditor.eventDate>td()))return dpEditorError('Choose a valid result date that is not in the future.','eventDate');
const rows=loadCommunityDatapoints();if(dpEditor.mode==='edit'&&dpEditor.id){const idx=rows.findIndex(r=>r.id===dpEditor.id);if(idx>=0)rows[idx]={...rows[idx],bank,method,link:String(dpEditor.link||'').trim(),outcome:dpEditor.outcome||'unknown',eventDate:dpValidDate(dpEditor.eventDate)}}else{rows.unshift(normalizeCommunityDatapoint({bank,method,result:String(dpEditor.result||'').trim(),link:String(dpEditor.link||'').trim(),outcome:dpEditor.outcome||'unknown',reportedAt:dpValidDate(dpEditor.reportedAt),eventDate:dpValidDate(dpEditor.eventDate),product:String(dpEditor.product||'').trim(),accountType:dpEditor.accountType||'',sourceName:String(dpEditor.sourceName||'').trim()}))}saveCommunityDatapoints(rows);dpExpandedBankKey=datapointBankKey(bank);dpEditor=null;R()}
function deleteUserDP(id){const rows=loadUserDatapoints();const item=rows.find(r=>r.id===id);if(!item)return;cfm={title:'Delete datapoint',msg:'Remove '+item.method+' from '+item.bank+'?',action:()=>{saveUserDatapoints(rows.filter(r=>r.id!==id));if(dpEditor&&dpEditor.id===id)dpEditor=null;cfm=null;R()}};R()}
function deleteCommunityDP(id){const rows=loadCommunityDatapoints();const item=rows.find(r=>r.id===id);if(!item)return;cfm={title:'Delete community datapoint',msg:'Remove '+item.method+' from '+item.bank+'?',action:()=>{saveCommunityDatapoints(rows.filter(r=>r.id!==id));if(dpEditor&&dpEditor.id===id)dpEditor=null;cfm=null;R()}};R()}
function deleteDPBankGroup(groupKey,bankEnc){
 const bank=decodeURIComponent(bankEnc||'');if(!groupKey)return;
 cfm={title:'Remove saved reports',msg:'Remove your saved reports for '+bank+'? Tracker accounts, saved terms and the public research catalog will stay.',action:()=>btVerifiedMutation(()=>{
 saveUserDatapoints(loadUserDatapoints().filter(x=>datapointBankKey(x)!==groupKey));saveCommunityDatapoints(loadCommunityDatapoints().filter(x=>datapointBankKey(x)!==groupKey));cfm=null;dpEditor=null;R();
 })};R();
}

function newDPReport(){dpEditor={type:'community',mode:'new',bank:'',method:'',result:'',outcome:'unknown'};R()}
function dpEditorError(message,key=''){
 if(!dpEditor)return false;
 dpEditor.error=message;dpEditor.errorField=key;R();
 requestAnimationFrame(()=>document.getElementById(key?'dp-exp-'+key:'dp-experience-error')?.focus());
 return false;
}
function rDpEditor(){
 const d=dpEditor;if(!d)return'';
 const personal=d.type==='user',edit=d.mode==='edit';
 const field=(key,label,placeholder='',type='text',help='')=>{
  const material=personal&&['bank','method','product','eventDate','depositAmount'].includes(key);
  const handler=material?"dpEditorMaterialChange('"+key+"',this.value)":'dpEditor.'+key+'=this.value';
  const id='dp-exp-'+key,invalid=d.errorField===key;
  const limits=type==='date'?' max="'+td()+'"'+(d.cycleOpened?' min="'+esc(d.cycleOpened)+'"':''):type==='number'?' min="0.01" step="0.01" inputmode="decimal"':' maxlength="'+(key==='method'?160:300)+'"';
  return '<div class="fg"><label for="'+id+'">'+label+'</label><input id="'+id+'" name="experience-'+key+'" autocomplete="off" type="'+type+'"'+limits+' value="'+esc(d[key]??'')+'" oninput="'+handler+'" placeholder="'+esc(placeholder)+'"'+(invalid?' aria-invalid="true"':'')+(help?' aria-describedby="'+id+'-help"':'')+'>'+(help?'<small class="experience-help" id="'+id+'-help">'+esc(help)+'</small>':'')+'</div>';
 };
 const select=(key,label,options)=>{
  const handler=personal&&['outcome','accountType'].includes(key)?"dpEditorMaterialChange('"+key+"',this.value)":'dpEditor.'+key+'=this.value';
  return '<div class="fg"><label for="dp-exp-'+key+'">'+label+'</label><select id="dp-exp-'+key+'" name="experience-'+key+'" autocomplete="off" onchange="'+handler+'"'+(d.errorField===key?' aria-invalid="true"':'')+'>'+options.map(([v,t])=>'<option value="'+v+'"'+((d[key]||'')===v?' selected':'')+'>'+t+'</option>').join('')+'</select></div>';
 };
 let h='<div class="ov" onclick="closeDPEditor()"><section class="modal research-editor" role="dialog" aria-modal="true" aria-labelledby="dp-editor-title" onclick="event.stopPropagation()" onkeydown="if(event.key===\'Escape\'){event.preventDefault();closeDPEditor()}"><header class="research-editor-header"><div><h2 id="dp-editor-title">'+(personal?'Deposit experience':'Source report')+'</h2><p>'+(personal?'Record what actually happened. Leave details you don’t know blank.':'Save the deposit method and result.')+'</p></div><button type="button" class="experience-close" aria-label="Close report" onclick="closeDPEditor()">×</button></header><div class="research-editor-body">';
 if(personal){
  if(d.bank)h+='<p class="experience-context"><span>Receiving bank</span><strong>'+esc(d.bank)+'</strong>'+(d.accountType?'<small>'+esc(d.accountType==='business'?'Business account':'Personal account')+'</small>':'')+'</p>';
  else h+=field('bank','Receiving bank','Bank that received the deposit');
  h+=field('method','Where did the money come from?','e.g. Robinhood ACH or employer payroll','text','Enter the sending bank, app, or employer—not the bonus requirements.');
  h+=select('outcome','Did the bank count it?',[["",'Choose a result'],['worked','Yes, the bank counted it'],['failed','No, the bank did not count it'],['pending','Still waiting'],['mixed','Used several methods — not sure which counted'],['unknown','I’m not sure']]);
  h+='<div class="experience-field-grid">'+field('eventDate','Result date','','date','When you checked this result. Required for a confirmed result.')+field('depositAmount','Amount deposited ($) — optional','0.00','number')+'</div>';
  h+='<label class="experience-confirm"><input type="checkbox" id="dp-exp-confirmed" '+(d.confirmedByUser?'checked':'')+' onchange="dpEditor.confirmedByUser=this.checked;dpEditor.reconfirmed=this.checked"><span>I checked this result myself</span></label>';
  if(edit)h+='<p class="experience-help">If you change the source, result, date, or amount, confirm it again.</p>';
  h+='<details class="experience-optional"><summary>Optional details</summary>';
  if(d.bank&&!d.entryId)h+=field('bank','Receiving bank','Bank that received the deposit');
  if(!d.entryId)h+=select('accountType','Account type',[['','Not specified'],['personal','Personal'],['business','Business']]);
  h+=field('product','Account or offer name','e.g. Regular Checking');
  h+='<div class="fg"><label for="dp-exp-note">Notes</label><textarea id="dp-exp-note" name="experience-note" autocomplete="off" rows="3" maxlength="2000" oninput="dpEditor.note=this.value" placeholder="Anything useful about this deposit">'+esc(d.note||'')+'</textarea></div></details>';
 }else{
  if(d.bank)h+='<p class="experience-context"><span>Bank</span><strong>'+esc(d.bank)+'</strong></p>';
  else h+=field('bank','Bank','Bank that received the deposit');
  h+=field('method','Deposit method','e.g. Robinhood ACH or employer payroll');
  h+=select('outcome','Did it count?',[['unknown','Not confirmed'],['worked','Counted'],['failed',"Didn’t count"],['mixed','Mixed results'],['pending','Still waiting']]);
  h+=field('eventDate','Result date (optional)','','date');
  h+=field('link','Source link (optional)','https://…','url');

 }
 if(d.error)h+='<p class="experience-error" role="alert" id="dp-experience-error" tabindex="-1">'+esc(d.error)+'</p>';
 h+='</div><footer class="research-editor-footer"><button type="button" class="btn-p" onclick="saveDPEditor()">'+(personal?'Save experience':'Save report')+'</button><button type="button" class="btn-s" onclick="closeDPEditor()">'+(personal&&!edit?'Not now':'Cancel')+'</button></footer></section></div>';return h;
}

/* -----------------------------
   SMARTER T&C ANALYZER HELPERS
   ----------------------------- */
function normalizeTCText(text){
  return (text||'')
    .replace(/\u00A0/g,' ')
    .replace(/[“”]/g,'"')
    .replace(/[‘’]/g,"'")
    .replace(/[‐‑–—]/g,'-')
    .replace(/[•●▪◦]/g,' • ')
    .replace(/\t/g,' ')
    .replace(/\r/g,'\n')
    .replace(/[ ]{2,}/g,' ')
    .replace(/\n{3,}/g,'\n\n')
    .trim();
}
function tcWordToNumber(tok){
  const words={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10};
  const v=(tok||'').toString().trim().toLowerCase();
  if(/^\d+$/.test(v))return parseInt(v,10);
  return words[v]||null;
}
function tcFmtMoney(v){if(v===null||v===undefined||v==='')return'';return'$'+String(v).replace(/,/g,'');}
function tcUnique(arr){return [...new Set(arr.filter(Boolean))];}
function tcKeywordScore(segment, positives=[], negatives=[]){
  const s=(segment||'').toLowerCase();
  let score=0;
  positives.forEach(k=>{if(s.includes(k))score+=3});
  negatives.forEach(k=>{if(s.includes(k))score-=4});
  if(/[:•-]/.test(segment))score+=1;
  if(segment.length<220)score+=1;
  return score;
}
function tcSegments(text){
  const normalized=normalizeTCText(text);
  const raw=[];
  normalized.split(/\n+/).forEach(line=>{
    const trimmed=line.trim();
    if(!trimmed)return;
    raw.push(trimmed);
    trimmed.split(/(?<=[.;])\s+(?=[A-Z0-9$])/).forEach(part=>{const p=part.trim();if(p&&p!==trimmed)raw.push(p)});
    trimmed.split(/\s+•\s+/).forEach(part=>{const p=part.trim();if(p&&p!==trimmed)raw.push(p)});
  });
  return tcUnique(raw).filter(x=>x.length>2);
}
function tcPickBest(segments, defs, positives=[], negatives=[]){
  const hits=[];
  segments.forEach((seg,idx)=>{
    defs.forEach(def=>{
      const m=seg.match(def.re);
      if(!m)return;
      const value=def.get?def.get(m,seg):m[1];
      if(value===undefined||value===null||value==='')return;
      const score=(def.base||0)+tcKeywordScore(seg,positives,negatives)+(Math.max(0,20-idx)*0.05);
      hits.push({value,seg,score});
    });
  });
  hits.sort((a,b)=>b.score-a.score);
  return hits[0]||null;
}
function tcFindKnownBank(text){
  const lower=normalizeTCText(text).toLowerCase();
  const known=tcUnique([
    ...Object.keys(BANK_BRANDS||{}),
    ...((TEMPLATES||[]).map(x=>(x.bank||'').toLowerCase())),
    ...((RULES||[]).map(x=>((x&&x[0])||'').toLowerCase()))
  ]).filter(Boolean).sort((a,b)=>b.length-a.length);
  for(const name of known){if(name&&lower.includes(name))return name.replace(/\b\w/g,c=>c.toUpperCase())}
  return '';
}
function buildTrackerNotes(r,t){
  const n=[];
  if(r.conflicts&&r.conflicts.length){n.push('* Review needed: '+r.conflicts.join(' | '));n.push('')}
  if(r.bonusAmount)n.push('* Bonus: '+r.bonusAmount+(r.bonusTiers?' (Tiers: '+r.bonusTiers+')':''));
  if(r.acctType)n.push('* Account: '+r.acctType);
  if(r.openWindow)n.push('* Open between: '+r.openWindow);
  if(r.promoCode)n.push('* Promo code: '+r.promoCode);
  if(r.creditCheck)n.push('* Subject to credit approval');
  n.push('');
  n.push('REQUIREMENTS:');
  let step=1;
  if(r.requiresOnlineBanking){n.push('* Step '+step+': Enroll in online/mobile banking');step++}
  if(r.requiresEstatements){n.push('* Step '+step+': Enroll in eStatements');step++}
  if(r.ddAmount){let ddStr='* Step '+step+': Direct deposit '+r.ddAmount;if(r.ddCount)ddStr+=' ('+r.ddCount+' or more deposits)';if(r.ddPerCycle)ddStr+=' per statement cycle';if(r.ddMonthly)ddStr+=' per month';if(r.timeline)ddStr+=' within '+r.timeline;n.push(ddStr);step++}
  if(r.debitTxns){n.push('* Step '+step+': Complete '+r.debitTxns+' debit card transactions');step++}
  if(r.activateDebit){n.push('* Step '+step+': Activate debit card and make at least 1 transaction');step++}
  if(r.maintainDays){n.push('* Step '+step+': Maintain balance for '+r.maintainDays+' consecutive days');step++}
  if(r.cycles)n.push('* Complete within '+r.cycles);
  if(r.ddMustBe.length||r.ddExcluded.length){n.push('');n.push('DIRECT DEPOSIT RULES:');if(r.ddMustBe.length)n.push('* DD must be from: '+r.ddMustBe.join(', '));if(r.ddExcluded.length)n.push('* Does NOT count: '+r.ddExcluded.join(', '))}
  if(r.hasInvestingBonus||r.savingsBonus||r.bundledBonus){n.push('');n.push('ADDITIONAL BONUSES:');if(r.hasInvestingBonus)n.push('* Guided Investing: Fund '+(r.investMin||'minimum')+(r.maintainDays?', maintain for '+r.maintainDays+' days':''));if(r.savingsBonus)n.push('* Savings bonus: '+r.savingsBonus);if(r.bundledBonus)n.push('* Bundled bonus: Extra '+r.bundledBonus+' for completing both')}
  n.push('');
  n.push('FEES & TIMING:');
  if(r.monthlyFee)n.push('* Monthly fee: '+r.monthlyFee);
  if(r.feeWaiver)n.push('* Fee waiver: '+r.feeWaiver);
  if(r.minBalance)n.push('* Min opening deposit: '+r.minBalance);
  if(r.bonusPostTime)n.push('* Bonus posts: '+r.bonusPostTime);
  if(r.earlyCloseDays)n.push('* Min hold: '+r.earlyCloseDays+' days before closing');
  if(r.ccFunding)n.push('* Credit card funding: Available');
  if(r.pullType)n.push('* Credit check: '+r.pullType);
  n.push('');
  n.push('CHURN & TAX:');
  if(r.churnRule==='Once per lifetime')n.push('* Churn cooldown: Once per lifetime');
  else if(r.churnRule)n.push('* Churn cooldown: '+r.churnRule+(r.churnMonths?' ('+r.churnMonths+' months)':''));
  else n.push('* Churn rule: Check fine print');
  if(r.taxForm)n.push('* Tax: '+r.taxForm);
  if(t.includes('limit one'))n.push('* Limit one bonus per account/member');
  if(t.includes('cannot be combined')||t.includes('not be combined'))n.push('* Cannot be combined with other offers');
  if(t.includes('open and in good standing'))n.push('* Account must be open and in good standing at payout');
  return n.filter(x=>x!==undefined).join('\\n');
}
function buildChecklistFromAnalysis(r){
  const checklist=[];
  if(r.promoCode)checklist.push('Use promo code '+r.promoCode);
  if(r.requiresEstatements)checklist.push('Enroll in eStatements');
  if(r.requiresOnlineBanking)checklist.push('Enroll in online banking');
  if(r.ddAmount)checklist.push('Set up DD of '+r.ddAmount);
  if(r.debitTxns)checklist.push(r.debitTxns+' debit transactions');
  if(r.activateDebit)checklist.push('Activate debit card');
  if(r.timeline)checklist.push('Complete within '+r.timeline);
  if(r.earlyCloseDays)checklist.push('Hold account '+r.earlyCloseDays+' days');
  return checklist;
}

/* -----------------------------
   SMARTER T&C ANALYZER HELPERS
   ----------------------------- */
function normalizeTCText(text){
  return(text||'')
    .replace(/\u00A0/g,' ')
    .replace(/[“”]/g,'"')
    .replace(/[‘’]/g,"'")
    .replace(/[•●▪◦‣]/g,' • ')
    .replace(/[–—]/g,'-')
    .replace(/\r/g,'\n')
    .replace(/\t/g,' ')
    .replace(/\n[ \t]+/g,'\n')
    .replace(/[ ]{2,}/g,' ')
    .replace(/\n{3,}/g,'\n\n')
    .trim()
}
function tcParseWordNumber(token){
  if(token===undefined||token===null)return null;
  const raw=String(token).toLowerCase().trim().replace(/[^a-z0-9-]/g,'');
  if(/^\d+$/.test(raw))return parseInt(raw,10);
  const map={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,twenty:20,twentyfour:24,'twenty-four':24,thirty:30,sixty:60,ninety:90,onehundred:100,'one-hundred':100};
  return map[raw]??null
}
function tcMoney(v){if(v===undefined||v===null||v==='')return'';return'$'+String(v).replace(/[^\d.]/g,'').replace(/\B(?=(\d{3})+(?!\d))/g,',')}
function tcSegments(text){
  const normalized=normalizeTCText(text);
  const rawLines=normalized.split(/\n+/).map(s=>s.trim()).filter(Boolean);
  const out=[];const seen=new Set();
  const pushSeg=s=>{const seg=(s||'').trim();if(seg.length<3||seen.has(seg))return;seen.add(seg);out.push(seg)};
  rawLines.forEach(line=>{
    const cleaned=line.replace(/^[\-*•]+\s*/,'').trim();
    if(!cleaned)return;
    pushSeg(cleaned);
    cleaned.split(/(?<=[.!?;:])\s+(?=[A-Z0-9$])/).forEach(pushSeg)
  });
  return out
}
function tcScoreSegment(segment,keywords=[],negativeKeywords=[]){
  const s=(segment||'').toLowerCase();
  let score=0;
  keywords.forEach(k=>{if(s.includes(k))score+=4});
  negativeKeywords.forEach(k=>{if(s.includes(k))score-=5});
  if(/bonus|qualify|requirement|eligibility|fee|direct deposit|transaction|maintain|new money|good standing/.test(s))score+=1;
  return score
}
function tcPickBest(segments,patterns,opts={}){
  const hits=[];
  segments.forEach((segment,idx)=>{
    patterns.forEach((cfg,pIndex)=>{
      const m=segment.match(cfg.pattern);
      if(!m)return;
      let value=cfg.value?cfg.value(m,segment):m[1];
      if(value===undefined||value===null||value==='')return;
      const score=(cfg.base||0)+tcScoreSegment(segment,opts.keywords||[],opts.negativeKeywords||[])-Math.min(idx,20)*0.05-pIndex*0.01;
      hits.push({value,segment,score,match:m[0]})
    })
  });
  hits.sort((a,b)=>b.score-a.score);
  return hits[0]||null
}
function tcCollectDollars(segments,keywords=[],negativeKeywords=[],requireBonusContext=false){
  const vals=[];const seen=new Set();
  segments.forEach(seg=>{
    const low=seg.toLowerCase();
    if(keywords.length&&!keywords.some(k=>low.includes(k)))return;
    if(negativeKeywords.some(k=>low.includes(k)))return;
    if(requireBonusContext&&!/(bonus|credit|incentive)/i.test(seg))return;
    for(const m of seg.matchAll(/\$([\d,]+(?:\.\d+)?)/g)){
      const val=tcMoney(m[1]);
      if(!seen.has(val)){seen.add(val);vals.push(val)}
    }
  });
  return vals
}
function tcBestDays(segments,keywords=[]){
  const hit=tcPickBest(segments,[
    {pattern:/within\s+(\d+)\s+days?/i,value:m=>parseInt(m[1],10),base:18},
    {pattern:/for\s+(\d+)\s+days?/i,value:m=>parseInt(m[1],10),base:16},
    {pattern:/(\d+)\s+days?\s+after/i,value:m=>parseInt(m[1],10),base:17},
    {pattern:/first\s+(\d+)\s+days?/i,value:m=>parseInt(m[1],10),base:14}
  ],{keywords,negativeKeywords:['calendar day of the month']});
  return hit?hit.value:null
}
function tcBestCount(segments,keywords=[]){
  const hit=tcPickBest(segments,[
    {pattern:/(\d+)\s+(?:qualifying\s+)?transactions?/i,value:m=>parseInt(m[1],10),base:18},
    {pattern:/complete\s+(\w+)\s+(?:qualifying\s+)?transactions?/i,value:m=>tcParseWordNumber(m[1]),base:16},
    {pattern:/(\d+)\s+(?:or\s+more\s+)?(?:qualifying\s+)?direct\s+deposits?/i,value:m=>parseInt(m[1],10),base:18},
    {pattern:/at\s+least\s+(\w+)\s+direct/i,value:m=>tcParseWordNumber(m[1]),base:16}
  ],{keywords});
  return hit?hit.value:null
}
function tcKnownBankName(text){
  const low=(text||'').toLowerCase();
  const canonMap={};
  Object.keys(BANK_BRANDS||{}).forEach(k=>{canonMap[k.toLowerCase()]=k});
  (((typeof TEMPLATES!=='undefined'&&TEMPLATES)||[])).forEach(x=>{if(x&&x.bank)canonMap[x.bank.toLowerCase()]=x.bank});
  (((typeof RULES!=='undefined'&&RULES)||[])).forEach(x=>{if(x&&x[0])canonMap[x[0].toLowerCase()]=x[0]});
  const matches=Object.keys(canonMap).filter(name=>name&&low.includes(name)).sort((a,b)=>b.length-a.length);
  if(matches[0]){const hit=canonMap[matches[0]];if(/^u\.?s\.? bank$/i.test(hit))return 'U.S. Bank';if(/^u\.?s\.? bank biz$/i.test(hit))return 'U.S. Bank Biz';return hit.split(' ').map(w=>w?w[0].toUpperCase()+w.slice(1):w).join(' ')}
  if(low.includes('u.s. bank'))return 'U.S. Bank';
  const m=text.match(/(?:new\s+)?([A-Z][\w&.\-\s]{2,40}?)\s+(?:business\s+checking|checking|savings|account)/);
  return m?m[1].trim():''
}
function tcInferChurnRule(months){if(!months)return'';return months<=6?'180 days':months<=12?'1 year':months<=24?'2 years':'3 years'}

function tcPushUnique(arr, value){
  if(!arr) return;
  if(value===undefined || value===null || value==='') return;
  if(!arr.includes(value)) arr.push(value);
}

function tcFindFirstSegment(segments, regex){
  return (segments||[]).find(s => regex.test(s)) || '';
}

function tcAddEvidence(r, label, segment, weight=4){
  if(!r.evidence) r.evidence=[];
  if(!segment) return;
  const entry = `${label}: ${segment}`;
  if(!r.evidence.includes(entry)) r.evidence.push(entry);
  r.hybridScore = (r.hybridScore || 0) + weight;
}

const HYBRID_PROMO_PATTERNS = [
  {
    id:'ach-either-or',
    label:'ACH either/or',
    test:(t)=>/at least one direct deposit or direct debit/i.test(t) && /(ach|automated clearing house)/i.test(t),
    apply:(r,ctx)=>{
      tcPushUnique(r.offerTags,'ACH either/or');
      tcPushUnique(r.qualifyingPaths,'1 ACH direct deposit OR 1 ACH direct debit');
      r.achDirectDebitAllowed = true;
      tcAddEvidence(r,'ACH either/or', tcFindFirstSegment(ctx.segments,/direct deposit or direct debit/i), 8);
    }
  },
  {
    id:'direct-deposit',
    label:'Direct deposit',
    test:(t)=>/direct deposit/i.test(t),
    apply:(r,ctx)=>{
      tcPushUnique(r.offerTags,'Direct deposit');
      tcAddEvidence(r,'Direct deposit', tcFindFirstSegment(ctx.segments,/direct deposit/i), 4);
    }
  },
  {
    id:'new-money-hold',
    label:'New money + hold',
    test:(t)=>/new money/i.test(t) || (/maintain/i.test(t) && /balance/i.test(t)),
    apply:(r,ctx)=>{
      tcPushUnique(r.offerTags,'New money / hold');
      tcAddEvidence(r,'Funding / hold', tcFindFirstSegment(ctx.segments,/new money|maintain.*balance|balance.*maintain/i), 6);
    }
  },
  {
    id:'multi-cycle',
    label:'Statement cycles',
    test:(t)=>/statement cycle/i.test(t),
    apply:(r,ctx)=>{
      tcPushUnique(r.offerTags,'Statement-cycle rules');
      tcAddEvidence(r,'Statement cycle', tcFindFirstSegment(ctx.segments,/statement cycle/i), 5);
    }
  },
  {
    id:'debit-spend',
    label:'Debit / purchase activity',
    test:(t)=>/debit card|purchases?|transactions?/i.test(t),
    apply:(r,ctx)=>{
      tcPushUnique(r.offerTags,'Debit / spend activity');
      tcAddEvidence(r,'Debit / activity', tcFindFirstSegment(ctx.segments,/debit card|purchases?|transactions?/i), 4);
    }
  },
  {
    id:'business',
    label:'Business checking',
    test:(t)=>/business checking|business account|small business/i.test(t),
    apply:(r,ctx)=>{
      tcPushUnique(r.offerTags,'Business bonus');
      tcAddEvidence(r,'Business', tcFindFirstSegment(ctx.segments,/business checking|business account|small business/i), 5);
    }
  },
  {
    id:'bundle',
    label:'Bundle / multiple products',
    test:(t)=>/checking and savings|checking \+ savings|bundle|bundled|roundup/i.test(t),
    apply:(r,ctx)=>{
      tcPushUnique(r.offerTags,'Bundled / multi-product');
      tcAddEvidence(r,'Bundle', tcFindFirstSegment(ctx.segments,/checking and savings|bundle|bundled|roundup/i), 5);
    }
  },
  {
    id:'positive-balance-gate',
    label:'Positive balance / active gate',
    test:(t)=>/positive balance|active and .* bonus payment|good standing/i.test(t),
    apply:(r,ctx)=>{
      tcPushUnique(r.offerTags,'Positive balance / active gate');
      tcAddEvidence(r,'Balance gate', tcFindFirstSegment(ctx.segments,/positive balance|active and .* bonus payment|good standing/i), 5);
    }
  },
  {
    id:'fee-waiver',
    label:'Fee waiver logic',
    test:(t)=>/waive|waived|monthly maintenance fee|service fee/i.test(t),
    apply:(r,ctx)=>{
      tcPushUnique(r.offerTags,'Fee waiver logic');
      tcAddEvidence(r,'Fee waiver', tcFindFirstSegment(ctx.segments,/waive|waived|monthly maintenance fee|service fee/i), 3);
    }
  }
];

function tcApplyHybridPatterns(r, normalized, segments){
  if(!r.offerTags) r.offerTags=[];
  if(!r.evidence) r.evidence=[];
  r.hybridScore = r.hybridScore || 0;
  const t = normalized.toLowerCase();

  HYBRID_PROMO_PATTERNS.forEach(p=>{
    try{
      if(p.test(t, segments, r)) p.apply(r, {t, segments, r});
    }catch(_err){}
  });

  if(r.bonusAmount) r.hybridScore += 10;
  if(r.timeline || r.timelineDays) r.hybridScore += 6;
  if(r.earlyCloseDays) r.hybridScore += 4;
  if(r.churnMonths || r.priorBonusIneligible) r.hybridScore += 4;
  if(r.statementCycleCutoff) r.hybridScore += 4;
  if(r.minDaysOpen || r.mustBePositiveAtQualEnd || r.mustBePositiveAtPayout) r.hybridScore += 6;
  if(r.openBy || r.openWindow) r.hybridScore += 3;
  if(r.monthlyFee) r.hybridScore += 2;

  if(r.hybridScore >= 40) r.hybridConfidence='High';
  else if(r.hybridScore >= 24) r.hybridConfidence='Medium';
  else r.hybridConfidence='Low';

  if(!r.reviewFlags) r.reviewFlags=[];
  if(!r.bonusAmount) tcPushUnique(r.reviewFlags, 'Bonus amount not clearly extracted.');
  if(!r.timeline && !r.timelineDays) tcPushUnique(r.reviewFlags, 'Qualification deadline not clearly extracted.');
  if(r.qualifyingPaths?.length===0 && !r.ddAmount && !r.newMoneyAmount && !r.activityCount && !r.debitTxns) {
    tcPushUnique(r.reviewFlags, 'Qualification path is unclear — review manually.');
  }
  if(r.ddAmount && r.newMoneyAmount) tcPushUnique(r.reviewFlags, 'Contains both direct-deposit and funding/new-money rules.');
}

function tcSplitOfferSections(text){
  const normalized = normalizeTCText(text);
  const parts = normalized
    .split(/(?:^|\n)(?=\d+\s*[A-Z])/m)
    .map(s => s.trim())
    .filter(Boolean);
  return parts.length ? parts : [normalized];
}

function tcChoosePrimaryOffer(results){
  if(!results.length) return null;
  const checking = results.find(r =>
    /checking/i.test(r?.acctType || '') ||
    /checking/i.test(r?.sectionTitle || '') ||
    /checking/i.test(r?.rawSection || '')
  );
  if(checking) return checking;
  return [...results].sort((a,b)=>{
    const av = parseFloat(String(a?.bonusAmount || '').replace(/[^\d.]/g,'')) || 0;
    const bv = parseFloat(String(b?.bonusAmount || '').replace(/[^\d.]/g,'')) || 0;
    return bv-av;
  })[0] || null;
}

function analyzeTC(text){
  if(!text||text.length<20)return null;
  const sections = tcSplitOfferSections(text);
  const results = sections
    .map(sec => analyzeTCSection(sec))
    .filter(Boolean);
  if(!results.length) return null;
  const primary = tcChoosePrimaryOffer(results);
  if(!primary) return null;
  primary.allOffers = results.map(r => ({
    sectionTitle: r.sectionTitle || r.acctType || r.bankName || 'Offer',
    bonusAmount: r.bonusAmount || '',
    acctType: r.acctType || '',
    notesForTracker: r.notesForTracker || ''
  }));
  return primary;
}

function analyzeTCSection(text){

  if(!text||text.length<20)return null;

  // Normalize pasted T&C first so regex works on cleaner text.
  const normalized=normalizeTCText(text);
  const t=normalized.toLowerCase();
  const segments=tcSegments(normalized);
  const r={};
  const review=[];

  r.rawSection=normalized;
  const titleHit=normalized.match(/^\d+\s*([^\n:]+)(?::|$)/m);
  if(titleHit) r.sectionTitle=titleHit[1].trim();

  r.qualifyingPaths=[];
  r.ddExamples=[];
  r.directDebitExamples=[];
  r.eligibilityNotes=[];
  r.payoutConditions=[];
  r.restrictionNotes=[];
  r.offerTags=[];
  r.evidence=[];
  r.hybridScore=0;
  r.hybridConfidence='Low';

  /* ---------- core promo fields ---------- */
  r.bankName=tcKnownBankName(normalized)||undefined;
  const bonusHit=tcPickBest(segments,[
    {pattern:/(?:bonus|credit|incentive|cash\s+bonus)\s+(?:of\s+)?\$([\d,]+)/i,value:m=>tcMoney(m[1]),base:22},
    {pattern:/\$([\d,]+)\s+(?:cash\s+)?(?:bonus|credit|incentive)/i,value:m=>tcMoney(m[1]),base:21},
    {pattern:/(?:earn|receive|get)\s+(?:a\s+)?\$([\d,]+)/i,value:m=>tcMoney(m[1]),base:18},
    {pattern:/\$([\d,]+)\s+(?:will\s+be\s+)?(?:credited|deposited|paid)/i,value:m=>tcMoney(m[1]),base:15}
  ],{keywords:['bonus','credit','incentive','earn','receive'],negativeKeywords:['monthly fee','maintenance fee','opening deposit','minimum opening deposit','maintain','new money','termination fee']});
  if(bonusHit)r.bonusAmount=bonusHit.value;
  const bonusTierSet=new Set();
  segments.forEach(seg=>{for(const m of seg.matchAll(/(?:bonus|credit|incentive)[^$]{0,24}\$([\d,]+)|\$([\d,]+)\s+(?:cash\s+)?(?:bonus|credit|incentive)/gi)){const amt=tcMoney(m[1]||m[2]);if(amt)bonusTierSet.add(amt)}});
  let bonusTiers=[...bonusTierSet];
  if(r.bonusAmount){const base=parseFloat(String(r.bonusAmount).replace(/[^\d.]/g,''))||0;if(base>0)bonusTiers=bonusTiers.filter(v=>{const amt=parseFloat(String(v).replace(/[^\d.]/g,''))||0;return !amt||amt<=Math.max(base*3,1500)})}
  if(bonusTiers.length>1)r.bonusTiers=bonusTiers.join(' / ');

  const promoHit=tcPickBest(segments,[
    {pattern:/promo(?:tional)?\s+code\s*[:\s]*["']?([A-Z0-9-]{4,})["']?/i,value:m=>m[1],base:20},
    {pattern:/promo(?:tional)?\s+code.*?\b([A-Z0-9-]{4,})\b/i,value:m=>m[1],base:18},
    {pattern:/(?:use|enter|apply)\s+(?:the\s+)?(?:promo\s+)?code.*?\b([A-Z0-9-]{4,})\b/i,value:m=>m[1],base:17}
  ],{keywords:['promo code','code','campaign','variant'],negativeKeywords:['1099','tax']});
  if(promoHit)r.promoCode=promoHit.value;

  // Offer section / open-by / qualifying-period signals
  const openByHit=tcPickBest(segments,[
    {pattern:/open .* by ([A-Z][a-z]+ \d{1,2}, \d{4})/i,value:m=>m[1].trim(),base:24},
    {pattern:/by ([A-Z][a-z]+ \d{1,2}, \d{4}) to qualify/i,value:m=>m[1].trim(),base:20}
  ],{keywords:['open','by','qualify']});
  if(openByHit)r.openBy=openByHit.value;

  const qualPeriodHit=tcPickBest(segments,[
    {pattern:/within (\d+)\s+calendar\s+days? of account opening/i,value:m=>parseInt(m[1],10),base:24},
    {pattern:/all requirements must be completed within the (\d+)-day/i,value:m=>parseInt(m[1],10),base:22},
    {pattern:/within (\d+)\s+calendar\s+days?/i,value:m=>parseInt(m[1],10),base:14}
  ],{keywords:['qualifying period','calendar days','account opening']});
  if(qualPeriodHit){
    r.qualifyingPeriodDays=qualPeriodHit.value;
    r.timelineDays=r.timelineDays||qualPeriodHit.value;
    r.timeline=r.timeline||(`${qualPeriodHit.value} days`);
  }

  // ACH either/or path (important for offers like Guaranty)
  if(/at least one direct deposit or direct debit/i.test(t) && /(automated clearing house|ach)/i.test(t)){
    r.qualifyingPaths.push('1 ACH direct deposit OR 1 ACH direct debit');
    r.achDirectDebitAllowed=true;
    r.ddOrDebitCount=1;
  }
  if(/paycheck/i.test(t))r.ddExamples.push('Paycheck');
  if(/pension/i.test(t))r.ddExamples.push('Pension');
  if(/government benefits?/i.test(t))r.ddExamples.push('Government benefits');
  if(/car payment/i.test(t))r.directDebitExamples.push('Car payment');
  if(/mortgage/i.test(t))r.directDebitExamples.push('Mortgage');
  if(/rent payment|\brent\b/i.test(t))r.directDebitExamples.push('Rent');
  if(/household bill/i.test(t))r.directDebitExamples.push('Household bill');

  /* ---------- opening deposit / funding / balance / activity ---------- */
  const openingDepositHit=tcPickBest(segments,[
    {pattern:/minimum\s+opening\s+deposit\s*:?\s*\$([\d,]+)/i,value:m=>tcMoney(m[1]),base:24},
    {pattern:/open(?:ing)?\s+deposit\s*:?\s*\$([\d,]+)/i,value:m=>tcMoney(m[1]),base:18}
  ],{keywords:['opening deposit','open account'],negativeKeywords:['new money','maintain','direct deposit']});
  if(openingDepositHit)r.minOpeningDeposit=openingDepositHit.value;

  const newMoneyHit=tcPickBest(segments,[
    {pattern:/(?:deposit|fund)\s+at\s+least\s+\$([\d,]+)/i,value:m=>tcMoney(m[1]),base:18},
    {pattern:/\$([\d,]+)\s*(?:->|for)\s*(?:for\s+)?\$?[\d,]+\s+bonus/i,value:m=>tcMoney(m[1]),base:16},
    {pattern:/deposit\s+\$([\d,]+)\s+of\s+new\s+money/i,value:m=>tcMoney(m[1]),base:22},
    {pattern:/\$([\d,]+)\s+of\s+new\s+money/i,value:m=>tcMoney(m[1]),base:20},
    {pattern:/maintain\s+at\s+least\s+\$([\d,]+)/i,value:m=>tcMoney(m[1]),base:10}
  ],{keywords:['new money','deposit','fund','bonus qualifications'],negativeKeywords:['opening deposit','monthly fee','termination fee','direct deposit']});
  if(newMoneyHit)r.newMoneyAmount=newMoneyHit.value;
  r.newMoneyDays=tcBestDays(segments.filter(s=>/(new money|deposit|fund)/i.test(s)),['new money','deposit','fund']);

  const maintainBalanceHit=tcPickBest(segments,[
    {pattern:/maintain\s+(?:at\s+least\s+)?\$([\d,]+)/i,value:m=>tcMoney(m[1]),base:24},
    {pattern:/maintain\s+that\s+balance/i,value:()=>r.newMoneyAmount||'',base:16},
    {pattern:/balance\s+requirement.*?\$([\d,]+)/i,value:m=>tcMoney(m[1]),base:18}
  ],{keywords:['maintain','balance requirement','balance'],negativeKeywords:['monthly fee','opening deposit','termination fee']});
  if(maintainBalanceHit&&maintainBalanceHit.value)r.maintainBalance=maintainBalanceHit.value;
  r.maintainDays=tcBestDays(segments.filter(s=>/(maintain|balance)/i.test(s)),['maintain','balance']);

  const activityCount=tcBestCount(segments.filter(s=>/(transaction|purchase|activity|debit card|bill pay|wire|ach|zelle|mobile deposit)/i.test(s)),['transaction','activity','purchase']);
  if(activityCount)r.activityCount=activityCount;
  r.activityDays=tcBestDays(segments.filter(s=>/(transaction|purchase|activity|debit card|bill pay|wire|ach|zelle|mobile deposit)/i.test(s)),['transaction','activity']);
  const qualTypes=[];
  if(t.includes('debit card purchases'))qualTypes.push('Debit card purchases');
  if(t.includes('ach credits')||t.includes('ach debits')||t.includes('ach credits/debits'))qualTypes.push('ACH credits/debits');
  else if(t.includes('ach'))qualTypes.push('ACH');
  if(t.includes('wires'))qualTypes.push('Wires');
  if(t.includes('bill pay'))qualTypes.push('Bill pay');
  if(t.includes('mobile deposits'))qualTypes.push('Mobile deposits');
  if(t.includes('zelle'))qualTypes.push('Zelle');
  if(qualTypes.length)r.qualifyingTxnTypes=qualTypes;

  /* ---------- legacy direct deposit / debit extraction ---------- */
  const ddHit=tcPickBest(segments,[
    {pattern:/direct\s+deposits?\s+(?:totaling|of|that\s+total)\s+(?:at\s+least\s+)?\$([\d,]+)/i,value:m=>tcMoney(m[1]),base:22},
    {pattern:/\$([\d,]+)\s+(?:or\s+more\s+)?in\s+(?:qualifying\s+)?direct\s+deposit/i,value:m=>tcMoney(m[1]),base:18},
    {pattern:/direct\s+deposit\s+of\s+(?:at\s+least\s+)?\$([\d,]+)/i,value:m=>tcMoney(m[1]),base:18}
  ],{keywords:['direct deposit','payroll'],negativeKeywords:['new money','opening deposit','termination fee']});
  if(ddHit)r.ddAmount=ddHit.value;
  const ddCount=tcBestCount(segments.filter(s=>/direct\s+deposit/i.test(s)),['direct deposit']);
  if(ddCount)r.ddCount=ddCount;
  const ddSegments=segments.filter(s=>/direct\s+deposit|payroll/i.test(s));
  if(ddSegments.some(s=>/per statement cycle|per cycle/i.test(s)))r.ddPerCycle=true;
  if(ddSegments.some(s=>/per month|monthly/i.test(s)))r.ddMonthly=true;

  const debitHit=tcPickBest(segments,[
    {pattern:/(\d+)\s+(?:or\s+more\s+)?(?:qualifying\s+)?debit\s+(?:card\s+)?(?:transactions?|purchases?)/i,value:m=>parseInt(m[1],10),base:18},
    {pattern:/debit\s+(?:card\s+)?(?:transactions?|purchases?)\s+(?:totaling|of)\s+(\d+)/i,value:m=>parseInt(m[1],10),base:14},
    {pattern:/(?:make|complete)\s+(\d+)\s+(?:qualifying\s+)?(?:debit|card|purchase)/i,value:m=>parseInt(m[1],10),base:16}
  ],{keywords:['debit','purchase','card'],negativeKeywords:['fee']});
  if(debitHit)r.debitTxns=String(debitHit.value);
  if(t.includes('activate')&&(t.includes('debit card')||t.includes('debit')))r.activateDebit=true;

  /* ---------- generic time / cycle / code ---------- */
  const timelineHit=tcPickBest(segments,[
    {pattern:/within\s+(\d+)\s+days?\s+(?:of|after|from)\s+(?:account\s+)?open/i,value:m=>parseInt(m[1],10),base:18},
    {pattern:/first\s+(\d+)\s+days/i,value:m=>parseInt(m[1],10),base:14},
    {pattern:/within\s+(\d+)\s+days/i,value:m=>parseInt(m[1],10),base:12}
  ],{keywords:['within','days','open'],negativeKeywords:['calendar day of the month']});
  if(timelineHit){r.timeline=timelineHit.value+' days';r.timelineDays=timelineHit.value}
  const cycleHit=tcPickBest(segments,[
    {pattern:/(?:first|within)\s+(\d+)\s+(?:\(\d+\)\s+)?statement\s+cycles?/i,value:m=>m[1]+' statement cycles',base:20},
    {pattern:/(\d+)\s+statement\s+cycles?/i,value:m=>m[1]+' statement cycles',base:16}
  ],{keywords:['statement cycle']});
  if(cycleHit)r.cycles=cycleHit.value;

  /* ---------- fee logic ---------- */
  const monthlyFeeNone=/no monthly fee|no monthly maintenance|\$0 monthly|no service fee/.test(t);
  const monthlyFeeHit=tcPickBest(segments,[
    {pattern:/monthly\s+(?:maintenance\s+|service\s+)?fee\s+(?:of\s+)?\$([\d.]+)/i,value:m=>'$'+m[1],base:22},
    {pattern:/\$([\d.]+)\s+monthly\s+(?:maintenance|service)\s+fee/i,value:m=>'$'+m[1],base:18},
    {pattern:/\$([\d.]+)\s+(?:per\s+)?month\s+(?:service|maintenance)?/i,value:m=>'$'+m[1],base:14}
  ],{keywords:['monthly fee','maintenance fee','service fee'],negativeKeywords:['termination fee','early close']});
  if(monthlyFeeNone)r.monthlyFee='$0 (No fee)';else if(monthlyFeeHit)r.monthlyFee=monthlyFeeHit.value;else if(/fees could reduce earnings/i.test(t))r.monthlyFee='Not clearly stated in pasted T&C';
  const waiverHit=tcPickBest(segments,[
    {pattern:/(?:waived?|avoid|no\s+fee)\s+(?:if|when|by|with).*?\$([\d,]+)/i,value:m=>tcMoney(m[1])+' balance or DD',base:18},
    {pattern:/(?:maintain|average|minimum)\s+(?:daily\s+)?balance\s+(?:of\s+)?\$([\d,]+).*?(?:waive|avoid|no\s+fee)/i,value:m=>tcMoney(m[1])+' balance or DD',base:20},
    {pattern:/direct\s+deposit\s+(?:of\s+)?\$([\d,]+).*?(?:waive|avoid)/i,value:m=>tcMoney(m[1])+' balance or DD',base:18}
  ],{keywords:['waive','avoid','fee']});
  if(waiverHit)r.feeWaiver=waiverHit.value;

  // Fee-only closure service charges cannot generate a bonus hold.
  const retentionSegments=segments.filter(line=>/(?:remain|keep|stay|maintain)[^.]{0,80}\bopen\b|(?:bonus|reward)[^.]{0,90}(?:forfeit|repay|clawback|reclaim|deduct|reverse)|(?:forfeit|repay|clawback|reclaim|deduct|reverse)[^.]{0,90}(?:bonus|reward)/i.test(line));
  const closeDaysHit=tcPickBest(retentionSegments,[
    {pattern:/(?:closed?|termination|closing)\s+(?:the\s+)?(?:account\s+)?within\s+(?:the\s+)?(?:first\s+)?(\d+)\s+days/i,value:m=>parseInt(m[1],10),base:20},
    {pattern:/(\d+)\s+days?\s+(?:of|after|from)\s+(?:account\s+)?open.*?(?:close|terminat)/i,value:m=>parseInt(m[1],10),base:18},
    {pattern:/close.*?(?:less\s+than|within|before)\s+(\d+)\s+days/i,value:m=>parseInt(m[1],10),base:18}
  ],{keywords:['close','termination','early close'],negativeKeywords:['bonus posts','calendar day of the month']});
  if(closeDaysHit)r.earlyCloseDays=closeDaysHit.value;
  /* ---------- churn / eligibility ---------- */
  if(/one per lifetime|once per lifetime/.test(t))r.churnRule='Once per lifetime';
  const churnHit=tcPickBest(segments,[
    {pattern:/(?:not\s+)?(?:eligible|qualify|available).*?(?:within|past|last|preceding)\s+(?:the\s+)?(\d+)\s+months?/i,value:m=>parseInt(m[1],10),base:22},
    {pattern:/(?:had|owned|closed|open).*?(?:account|checking).*?(?:within|past|last)\s+(?:the\s+)?(\d+)\s+months?/i,value:m=>parseInt(m[1],10),base:20},
    {pattern:/(\d+)\s+months?\s+(?:prior|before|from\s+(?:last|previous))/i,value:m=>parseInt(m[1],10),base:16}
  ],{keywords:['eligible','customer','within','months','had one'],negativeKeywords:['bonus posts','calendar']});
  if(churnHit)r.churnMonths=churnHit.value;
  if(!r.churnMonths){if(t.includes('six months')||t.includes('6 months'))r.churnMonths=6;else if(t.includes('twelve months')||t.includes('12 months'))r.churnMonths=12;else if(t.includes('24 months')||t.includes('twenty-four'))r.churnMonths=24;else if(t.includes('36 months')||t.includes('three years'))r.churnMonths=36}
  if(!r.churnRule&&r.churnMonths)r.churnRule=tcInferChurnRule(r.churnMonths);
  if(/limit\s*:?\s*one\s+bonus\s+per\s+(?:business|entity|customer|account|member)|limit one bonus/.test(t))r.limitOneBonus=true;
  if(/account must.*remain open|remain open/.test(t))r.mustRemainOpen=true;
  if(/good standing/.test(t))r.requiresGoodStanding=true;
  if(/missouri resident/i.test(t))r.residency='Missouri residents only';
  if(/current .* consumer checking accountholders .* not eligible/i.test(t))r.currentCustomerIneligible=true;
  if(/paid to the primary owner/i.test(t))r.primaryOwnerOnly=true;
  if(/previously received a new account bonus .* not eligible/i.test(t)){
    r.priorBonusIneligible=true;
    r.eligibilityNotes.push('Previous new-account bonus recipients are not eligible');
  }

  /* ---------- payout / tax ---------- */
  const bonusPostHit=tcPickBest(segments,[
    {pattern:/(\d+)\s+days?\s+following\s+the\s+last\s+calendar\s+day\s+of\s+the\s+month\s+after\s+you\s+have\s+met\s+the\s+qualifications/i,value:m=>m[1]+' days following the last calendar day of the month after qualifications are met',base:30},
    {pattern:/(?:bonus|credit).*?(?:credited?|deposited?|paid?|posted?).*?(?:within|after|by)\s+(\d+)\s+days?/i,value:m=>'Within '+m[1]+' days of qualifying',base:20},
    {pattern:/within\s+(\d+)\s+days?\s+of\s+(?:meeting|completing|qualifying)/i,value:m=>'Within '+m[1]+' days of qualifying',base:18}
  ],{keywords:['bonus','paid','posted','credited','qualifications'],negativeKeywords:['opening']});
  if(bonusPostHit)r.bonusPostTime=bonusPostHit.value;
  const payoutHoldHit=tcPickBest(segments,[
    {pattern:/open for at least (\d+)\s+calendar\s+days/i,value:m=>parseInt(m[1],10),base:24},
    {pattern:/account must also be open for at least (\d+)/i,value:m=>parseInt(m[1],10),base:22}
  ],{keywords:['open','at least','calendar days']});
  if(payoutHoldHit)r.minDaysOpen=payoutHoldHit.value;
  if(/positive balance at the end of the .*qualifying period/i.test(t))r.mustBePositiveAtQualEnd=true;
  if(/active and has a positive balance at the time of the bonus payment/i.test(t)){
    r.accountActiveAtPayout=true;
    r.mustBePositiveAtPayout=true;
  }
  if(/1099-int/.test(t))r.taxForm='1099-INT (Interest)';else if(/1099-misc/.test(t))r.taxForm='1099-MISC (Income)';else if(/reported.*income|bonus is taxable|taxable/.test(t))r.taxForm='Taxable income';

  /* ---------- exclusions / restrictions ---------- */
  const excluded=[];
  const exclusionSegments=segments.filter(s=>/not count|does not count|exclude|excluded|do not qualify|not qualify/i.test(s));
  if(exclusionSegments.some(s=>/person-to-person|p2p|zelle/i.test(s)))excluded.push('Zelle/P2P transfers');
  if(exclusionSegments.some(s=>/micro-deposit|micro deposit/i.test(s)))excluded.push('Micro-deposits (<$1)');
  if(exclusionSegments.some(s=>/venmo/i.test(s)))excluded.push('Venmo');
  if(exclusionSegments.some(s=>/paypal/i.test(s)))excluded.push('PayPal');
  if(exclusionSegments.some(s=>/transfer/i.test(s)))excluded.push('Internal transfers');
  if(segments.some(s=>/existing\s+u\.s\.\s*bank\s+accounts?|already at\s+u\.s\.\s*bank/i.test(s)))excluded.push('Transfers from existing U.S. Bank accounts');
  if(exclusionSegments.some(s=>/external\s+bank/i.test(s)))excluded.push('External bank ACH');
  r.ddExcluded=excluded;
  const ddReqs=[];
  if(/employer/.test(t))ddReqs.push('employer');
  if(/government/.test(t)&&!/not government/.test(t))ddReqs.push('government agency');
  if(/payroll/.test(t))ddReqs.push('payroll');
  r.ddMustBe=ddReqs;
  if(/transactions?\s+must\s+post|posted and settled|not pending/.test(t))r.transactionsMustPost=true;
  if(/last business day of the statement cycle/i.test(t))r.statementCycleCutoff='Must post and settle by the last business day of the statement cycle';
  if(/balance drops below requirement.*disqualif/.test(t))r.balanceDropDisqualifies=true;
  if(/modify or withdraw offer anytime|withdraw offer anytime/.test(t))r.offerMutable=true;

  /* ---------- account / window / setup ---------- */
  const acctHit=tcPickBest(segments,[
    {pattern:/(business essentials(?:®)?(?: checking)?)/i,value:m=>m[1].replace(/®/g,'').trim(),base:24},
    {pattern:/(?:open|new)\s+(?:a\s+)?(?:new\s+)?([\w\s&.\-]+?)\s+(?:checking|savings|account)/i,value:m=>m[1].trim(),base:14}
  ],{keywords:['checking','savings','account','business']});
  if(acctHit)r.acctType=acctHit.value;
  const dateMatch=normalized.match(/between\s+([\w\s,]+?\d{4})\s+and\s+([\w\s,]+?\d{4})/i);
  if(dateMatch)r.openWindow=dateMatch[1].trim()+' - '+dateMatch[2].trim();
  else if(/q2\s*2026|apr.?-?jun.?\s*2026|apr.*jun.*2026/i.test(t))r.openWindow='Q2 2026 (Apr-Jun 2026)';
  if(/enroll in online banking|mobile app|digital banking/.test(t))r.requiresOnlineBanking=true;
  if(/estatement|electronic statement/.test(t))r.requiresEstatements=true;

  /* ---------- bonus variants ---------- */
  if(/guided investing|investment account/.test(t)){r.hasInvestingBonus=true;const gi=tcPickBest(segments,[{pattern:/(?:fund|deposit|invest)\s+(?:the\s+)?(?:account\s+)?(?:with\s+)?(?:a\s+)?(?:minimum\s+)?\$([\d,]+)/i,value:m=>tcMoney(m[1]),base:18}],{keywords:['invest','guided investing','investment']});if(gi)r.investMin=gi.value}
  if(/bundled bonus|bundled|extra bonus|additional bonus/.test(t)){const bb=tcPickBest(segments,[{pattern:/\$([\d,]+)\s+(?:bundled|extra|additional)/i,value:m=>tcMoney(m[1]),base:16},{pattern:/(?:bundled|extra|additional).*?\$([\d,]+)/i,value:m=>tcMoney(m[1]),base:14}],{keywords:['bundled','extra','additional']});if(bb)r.bundledBonus=bb.value}
  if(/savings bonus|savings account.*bonus/.test(t)){const sb=tcPickBest(segments,[{pattern:/savings.*?\$([\d,]+)\s+bonus/i,value:m=>tcMoney(m[1]),base:16},{pattern:/\$([\d,]+)\s+savings\s+bonus/i,value:m=>tcMoney(m[1]),base:16}],{keywords:['savings','bonus']});if(sb)r.savingsBonus=sb.value}
  if(/credit card/.test(t)&&(t.includes('fund')||t.includes('opening deposit')))r.ccFunding=true;
  if(/hard pull|hard inquiry/.test(t))r.pullType='Hard pull';else if(/soft pull|soft inquiry/.test(t))r.pullType='Soft pull';
  if(/credit approval|subject to credit/.test(t))r.creditCheck=true;

  /* ---------- basic review flags ---------- */
  if(monthlyFeeNone&&waiverHit)review.push('Monthly fee language has both no-fee and waiver terms — review manually.');
  if(r.ddAmount&&r.newMoneyAmount)review.push('Promo has both direct deposit and funding-style requirements — check notes summary.');
  if(r.bonusTiers&&!r.bonusAmount)review.push('Tiered bonus detected — confirm which tier you want to track.');
  if(review.length)r.reviewFlags=review;

  tcApplyHybridPatterns(r, normalized, segments);
  /* ---------- tracker-ready notes ---------- */
  const n=[];

  n.push('SIMPLE TERMS:');
  if(r.bonusAmount)n.push(`* Bonus: ${r.bonusAmount}`);
  if(r.acctType)n.push(`* Account: ${r.acctType}`);
  if(r.openBy)n.push(`* Open by: ${r.openBy}`);
  else if(r.openWindow)n.push(`* Open window: ${r.openWindow}`);
  n.push(`* Monthly fee: ${r.monthlyFee || 'Not clearly stated in pasted T&C'}`);
  if(r.feeWaiver)n.push(`* Fee waiver: ${r.feeWaiver}`);
  if(r.bonusPostTime){let bp=`* Bonus posts: ${r.bonusPostTime}`; if(r.mustRemainOpen || r.requiresGoodStanding) bp += ' (account must remain open' + (r.requiresGoodStanding ? ' and in good standing' : '') + ')'; n.push(bp);}
  if(r.earlyCloseDays)n.push(`* Keep account open for ${r.earlyCloseDays} days when documented`);
  if(r.residency)n.push(`* Availability: ${r.residency}`);

  n.push('');
  n.push('HOW TO EARN THE BONUS:');
  let step=1;
  const hasDetailedDaySteps = !!(r.newMoneyDays || r.maintainDays || r.activityDays);
  if(r.minOpeningDeposit)n.push(`* ${step++}. Open the account with ${r.minOpeningDeposit}`);
  else n.push(`* ${step++}. Open the required account`);

  if(r.qualifyingPaths?.length){
    r.qualifyingPaths.forEach(path=>n.push(`* ${step++}. ${path}`));
  }else{
    if(r.ddAmount){
      let ddStr=`* ${step++}. Make direct deposit${r.ddAmount ? ' of ' + r.ddAmount : ''}`;
      if(r.ddCount)ddStr+=` (${r.ddCount}+ deposits)`;
      if(r.ddPerCycle)ddStr+=' per statement cycle';
      if(r.ddMonthly)ddStr+=' per month';
      n.push(ddStr);
    }
    if(r.newMoneyAmount){
      let nm=`* ${step++}. Deposit ${r.newMoneyAmount} of new money`;
      if(r.newMoneyDays)nm+=` within ${r.newMoneyDays} days`;
      n.push(nm);
    }
    if(r.maintainBalance || r.maintainDays){
      let mb=`* ${step++}. Maintain ${r.maintainBalance || 'the required balance'}`;
      if(r.maintainDays)mb+=` for ${r.maintainDays} days`;
      n.push(mb);
    }
    if(r.activityCount){
      let act=`* ${step++}. Complete ${r.activityCount} qualifying transactions`;
      if(r.activityDays)act+=` within ${r.activityDays} days`;
      n.push(act);
    }
    if(r.debitTxns)n.push(`* ${step++}. Complete ${r.debitTxns} debit card transactions`);
  }

  if(r.timeline && !hasDetailedDaySteps)n.push(`* ${step++}. Finish requirements within ${r.timeline}`);
  if(r.statementCycleCutoff)n.push(`* ${step++}. Transactions must post/settle by the statement-cycle cutoff`);
  if(r.mustRemainOpen && !r.accountActiveAtPayout)n.push(`* ${step++}. Keep the account open until bonus payout`);
  if(r.requiresGoodStanding && !r.accountActiveAtPayout)n.push(`* ${step++}. Keep the account in good standing`);
  if(r.minDaysOpen)n.push(`* ${step++}. Keep the account open at least ${r.minDaysOpen} days`);
  if(r.mustBePositiveAtQualEnd)n.push(`* ${step++}. Have a positive balance at the end of the qualifying period`);
  if(r.accountActiveAtPayout)n.push(`* ${step++}. Keep the account active until bonus payout`);
  if(r.mustBePositiveAtPayout)n.push(`* ${step++}. Have a positive balance when the bonus is paid`);

  n.push('');
  n.push('WHAT COUNTS / WHAT DOES NOT:');
  if(r.qualifyingTxnTypes?.length)n.push(`* Qualifying transactions: ${r.qualifyingTxnTypes.join(', ')}`);
  if(r.ddExamples?.length)n.push(`* Direct deposit examples: ${r.ddExamples.join(', ')}`);
  if(r.directDebitExamples?.length)n.push(`* ACH debit examples: ${r.directDebitExamples.join(', ')}`);
  if(r.ddExcluded?.length)n.push(`* Does not count: ${r.ddExcluded.join(', ')}`);
  if(!r.ddExamples?.length && !r.directDebitExamples?.length && !r.ddExcluded?.length)n.push('* Not clearly stated');

  n.push('');
  n.push('ELIGIBILITY / CHURN:');
  if(r.currentCustomerIneligible)n.push('* Current business checking customers are not eligible');
  if(r.churnMonths)n.push(`* Prior closure restriction: ${r.churnMonths} months`);
  if(r.priorBonusIneligible)n.push('* Previous bonus recipients are not eligible');
  if(r.limitOneBonus)n.push(`* Limit one bonus per ${/business/i.test(r.acctType||r.bankName||r.sectionTitle||'') ? 'business/entity' : 'customer/account'}`);
  if(r.primaryOwnerOnly)n.push('* Bonus paid to primary owner');
  if(/cannot be combined|not be combined/.test(t))n.push('* Cannot be combined with other offers');
  if(r.taxForm)n.push(`* Tax form / tax note: ${r.taxForm}`);
  if(!r.currentCustomerIneligible && !r.churnMonths && !r.priorBonusIneligible && !r.limitOneBonus)n.push('* No clear restriction extracted');

  if(r.reviewFlags?.length){
    n.push('');
    n.push('REVIEW / WEIRD WORDING:');
    r.reviewFlags.forEach(x=>n.push(`* ${x}`));
  }

  if(r.allOffers?.length>1){
    n.push('');
    n.push('OTHER OFFERS FOUND IN SAME PASTE:');
    r.allOffers.forEach((offer,idx)=>{
      const label=offer.sectionTitle || offer.acctType || `Offer ${idx+1}`;
      const amt=offer.bonusAmount ? ` — ${offer.bonusAmount}` : '';
      n.push(`* ${label}${amt}`);
    });
  }

  if(r.hybridConfidence==='Low'){
    n.push('');
    n.push('ANALYZER NOTE:');
    n.push('* Confidence is low on this one. Double-check the pasted terms manually.');
  }

  r.notesForTracker=n.filter(Boolean).join('\\n');

  /* ---------- checklist ---------- */
  r.checklist=[];
  if(r.promoCode)r.checklist.push('Use promo code '+r.promoCode);
  if(r.requiresEstatements)r.checklist.push('Enroll in eStatements');
  if(r.requiresOnlineBanking)r.checklist.push('Enroll in online banking');
  if(r.ddAmount)r.checklist.push('Set up DD of '+r.ddAmount+(r.ddCount?' ('+r.ddCount+')':''));
  if(r.newMoneyAmount)r.checklist.push('Deposit '+r.newMoneyAmount+' new money');
  if(r.maintainBalance&&r.maintainDays)r.checklist.push('Maintain '+r.maintainBalance+' for '+r.maintainDays+' days');
  else if(r.maintainDays)r.checklist.push('Maintain balance for '+r.maintainDays+' days');
  if(r.activityCount)r.checklist.push('Complete '+r.activityCount+' qualifying transactions');
  if(r.debitTxns)r.checklist.push(r.debitTxns+' debit transactions');
  if(r.activateDebit)r.checklist.push('Activate debit card');
  if(r.timeline&&!r.newMoneyDays&&!r.activityDays&&!r.ddAmount)r.checklist.push('Complete within '+r.timeline);
  if(r.newMoneyDays)r.checklist.push('Fund within '+r.newMoneyDays+' days');
  if(r.earlyCloseDays)r.checklist.push('Hold account '+r.earlyCloseDays+' days');

  return Object.keys(r).length>1?r:null
}
const DEF=[];
const TEMPLATES=[{bank:"Chase",bonus:300,churn:"2",notes:"$1,000 DD within 90 days. $12/mo waived w/ $500 DD.",minHoldDays:90,earlyCloseFee:0,dataPoint:"Fidelity/Robinhood ACH works",reqDays:90},{bank:"Chase Biz",bonus:500,churn:"2",notes:"$2,000 deposit within 20 biz days.",minHoldDays:0,earlyCloseFee:0,dataPoint:"$2,000 deposit",reqDays:60},{bank:"Bank of America",bonus:300,churn:"1",notes:"$2,000+ DD within 90 days. $12/mo waived w/ $250 DD.",minHoldDays:0,earlyCloseFee:0,dataPoint:"Fidelity ACH works",reqDays:90},{bank:"Wells Fargo",bonus:325,churn:"1",notes:"$1,000+ DD within 90 days. $10/mo waived w/ $500 DD.",minHoldDays:0,earlyCloseFee:0,dataPoint:"Employer DD recommended",reqDays:90},{bank:"U.S. Bank",bonus:450,churn:"1",notes:"$8,000+ DD within 90 days. No early close fee.",minHoldDays:0,earlyCloseFee:0,dataPoint:"Robinhood/Fidelity ACH works",reqDays:90},{bank:"Citi",bonus:300,churn:"1",notes:"Tiered DD. $12/mo fee.",minHoldDays:0,earlyCloseFee:0,dataPoint:"ACH generally works",reqDays:90},{bank:"PNC",bonus:400,churn:"2",notes:"$5,000 DD. $7-25/mo by tier.",minHoldDays:0,earlyCloseFee:0,dataPoint:"Fidelity ACH works",reqDays:60},{bank:"Simmons Bank",bonus:450,churn:"1",notes:"$150x3 cycles. $1k DD + 7 debit txns. $0 fee. MO avail.",minHoldDays:0,earlyCloseFee:0,dataPoint:"$1k DD + 7 debit txns",reqDays:120},{bank:"Equity Bank",bonus:400,churn:"180",notes:"Checking+savings. $1k DD + debit. $400 clawback <180d.",minHoldDays:180,earlyCloseFee:400,dataPoint:"$1k DD + activate debit",reqDays:45},{bank:"Regions",bonus:450,churn:"1",notes:"$1k DD + 10 debit. $25 fee <180d. MO avail.",minHoldDays:180,earlyCloseFee:25,dataPoint:"$1k DD + 10 debit txns",reqDays:90},{bank:"BMO",bonus:600,churn:"1",notes:"$5k+ DD within 90d. CC funding avail.",minHoldDays:0,earlyCloseFee:0,dataPoint:"ACH works + CC funding",reqDays:90},{bank:"Capital One",bonus:250,churn:"1",notes:"2x$500 DD. $0 fee. NOT churnable anymore.",minHoldDays:0,earlyCloseFee:0,dataPoint:"No longer churnable",reqDays:75}];
// Historical shortcuts only. No current offer, fee, churn or qualifying-activity
// assertion may be inferred from TEMPLATES without the applicable official sources.
function quickAddReviewStatus(t){
  const bank=String(t?.bank||'');
  const catalog=window.BTQuickAddCatalog;
  catalog?.refreshWatch?.();
  // The catalog is the only authoritative source for CURRENT research labels.
  // Failure to load catalog never falls back to historical claims.
  return catalog?.status?.(bank)||{status:'Unverified example',short:'Unverified',kind:'unverified',note:'No current offer has been verified for this shortcut.',checked:'',url:'',sources:[],changedFields:[]};
}
function quickAddTemplateCard(t,i){
  const status=quickAddReviewStatus(t);
  const shortStatus=status.short||'Unverified';
  return '<button type="button" class="tbtn bt3658-template" onclick="addFromTpl('+i+')" aria-label="'+esc(t.bank)+' historical example, '+esc(status.status)+'">'+bankLogo(t.bank,true)
    +'<div class="t-info"><div class="nm">'+esc(t.bank)+'</div><div class="bn">Past '+fM(t.bonus)+' · '+esc(shortStatus)+'</div></div></button>';
}
const PHONE_DEFAULTS=[["Ally Bank","1-877-247-2559","1-877-247-2559"],["Bank of America","1-800-432-1000","1-888-287-4637"],["BMO (US)","1-888-340-2265","1-888-340-2265"],["Capital One","1-877-383-4802","1-888-755-2172"],["Central Bank","1-800-876-5500","1-800-876-5500"],["Chase","1-800-935-9935","1-800-242-7338"],["Citibank","1-800-374-9700","1-800-945-4000"],["Citizens","1-888-500-1478","1-888-307-4568"],["Comerica","1-800-266-3742","1-800-266-3742"],["Community America CU","816-656-4700","816-656-4700"],["E-Trade","1-800-387-2331","1-800-387-2331"],["Equity Bank","1-844-611-0777","1-844-611-0777"],["Fifth Third","1-800-972-3030","1-877-534-2264"],["Huntington","1-800-480-2265","1-800-480-2001"],["KeyBank","1-800-539-2968","1-888-539-4249"],["M&T Bank","1-800-724-2440","1-800-724-6070"],["Navy Federal","1-888-842-6328","1-888-842-6328"],["PNC","1-888-762-2265","1-877-287-2654"],["Regions","1-800-734-4667","1-800-787-3905"],["Santander","1-877-768-2265","1-800-493-8219"],["Simmons Bank","1-866-246-2400","1-866-246-2400"],["TD Bank","1-888-751-9000","1-800-450-7318"],["Truist","1-844-487-8478","1-877-495-1044"],["U.S. Bank","1-800-872-2657","1-800-673-3555"],["Vantage CU","314-298-0055","314-298-0055"],["Wells Fargo","1-800-869-3557","1-800-225-5935"]];
function normalizePhoneRow(row){const x=Array.isArray(row)?{bank:row[0],personal:row[1],business:row[2],custom:false}:(row&&typeof row==='object'?row:{});return{bank:String(x.bank||'').trim(),personal:String(x.personal||'').trim(),business:String(x.business||'').trim(),custom:!!x.custom}}
function phoneKey(name){return String(name||'').trim().toLowerCase()}
function defaultPhoneRows(){return PHONE_DEFAULTS.map(r=>normalizePhoneRow(r))}
function loadPhoneEdits(){return ld(PHONE_KEY,[]).map(normalizePhoneRow).filter(r=>r.bank)}
function savePhoneEdits(rows){sv(PHONE_KEY,(rows||[]).map(normalizePhoneRow).filter(r=>r.bank))}
function getPhoneBook(){const map=new Map();defaultPhoneRows().forEach(r=>map.set(phoneKey(r.bank),{...r,custom:false}));loadPhoneEdits().forEach(r=>{const key=phoneKey(r.bank);if(map.has(key))map.set(key,{...map.get(key),...r});else map.set(key,{...r,custom:true})});return Array.from(map.values()).sort((a,b)=>a.bank.localeCompare(b.bank))}
function hasDefaultPhone(bank){return defaultPhoneRows().some(r=>phoneKey(r.bank)===phoneKey(bank))}
function upsertPhoneEdit(row){const clean=normalizePhoneRow(row);if(!clean.bank)return;const rows=loadPhoneEdits();const key=phoneKey(clean.bank);const idx=rows.findIndex(r=>phoneKey(r.bank)===key);if(idx>=0)rows[idx]={...rows[idx],...clean};else rows.push(clean);savePhoneEdits(rows)}
function removePhoneEdit(bank){savePhoneEdits(loadPhoneEdits().filter(r=>phoneKey(r.bank)!==phoneKey(bank)))}
function savePhoneTabRow(bankEnc,idx,custom){const bank=decodeURIComponent(bankEnc);const p=document.getElementById('ph_p_'+idx);const b=document.getElementById('ph_b_'+idx);upsertPhoneEdit({bank,personal:p?p.value:'',business:b?b.value:'',custom:!!custom});R()}
function resetPhoneTabRow(bankEnc){const bank=decodeURIComponent(bankEnc);removePhoneEdit(bank);R()}
function deletePhoneTabRow(bankEnc){const bank=decodeURIComponent(bankEnc);removePhoneEdit(bank);R()}
function addPhoneTabRow(){const bank=(document.getElementById('ph_new_bank')||{}).value?.trim?.()||'';const personal=(document.getElementById('ph_new_personal')||{}).value?.trim?.()||'';const business=(document.getElementById('ph_new_business')||{}).value?.trim?.()||'';if(!bank){alert('Bank name required');return}upsertPhoneEdit({bank,personal,business,custom:!hasDefaultPhone(bank)});showPhoneAdd=false;phoneSearch='';R()}
const RULES=[["Chase","2yr",24,true,true,"None","$12/mo waived $500 DD","2yr from enrollment; 90d close rule"],["Bank of America","1yr",12,true,true,"None","$12/mo waived $250 DD","Tiered $100-$500"],["Wells Fargo","1yr",12,true,true,"None","$10/mo waived $500 DD",""],["U.S. Bank","1yr",12,true,true,"None","$6.95/mo waived $1k DD","No early close fee"],["Citi","1yr",12,true,true,"None","$12/mo waived $1k DD","Offer-specific"],["Simmons Bank","1yr",12,true,true,"None","$0 (Simply Checking)","$150x3 cycles. MO/AR/KS/OK/TN/TX"],["Equity Bank","180d",6,true,true,"$400 clawback","$10/mo waived $2k bal","Must open checking+savings. MO/KS/AR/OK"],["Regions","1yr",12,true,true,"$25 <180d","$8/mo waived $500 DD","10 debit txns. MO available"],["PNC","2yr",24,true,true,"None","$7-25/mo by tier","Tiered $100-$400"],["Central Bank","2yr",24,true,true,"None","$0 free checking","MO/KS/OK/IL"],["Community America","1yr",12,true,true,"None","$0 free checking","KC metro. Guided Investing bonus"],["TD Bank","3yr",36,false,false,"None","$15-25/mo","Many once-per-lifetime"],["Huntington","1yr",12,true,false,"None","$0 (Asterisk Free)","24mo rolling limit"],["BMO","1yr",12,true,true,"None","$5-25/mo","CC funding avail. Nationwide"],["Fifth Third","2yr",24,true,true,"None","$11/mo waived $500 DD","AL/FL/GA/IL/IN/KY/MI/NC/OH/TN"],["Capital One","1yr",12,false,true,"None","$0 free","Not churnable anymore"]];
const LEGACY_COMMUNITY_DEFAULTS=[["Chase","Fidelity ACH"],["Chase","Robinhood ACH"],["Chase","Schwab ACH"],["Bank of America","Fidelity ACH"],["Bank of America","Robinhood ACH"],["U.S. Bank","Robinhood ACH"],["U.S. Bank","Fidelity ACH"],["U.S. Bank","No early close fee"],["Wells Fargo","Employer DD only"],["Citi","ACH transfers"],["PNC","Fidelity ACH"],["Simmons Bank","$1k DD + 7 debit"],["Equity Bank","$1k DD + debit activation"],["Equity Bank","$400 clawback <180d"],["Regions","$1k DD + 10 debit txns"],["Capital One","Not churnable (2025+)"],["BMO","ACH works + CC funding"]];
const DATA_POINTS=[
["Chase","Current personal bonus uses qualifying direct deposit in 90 days","Doctor of Credit current checking post tracks the main personal offer as DD-based within 90 days.","https://www.doctorofcredit.com/chase-400-checking-bonus/"],
  ["Chase","Churn rule: 24 months from last enrollment date","Doctor of Credit churn list says Chase is generally once every 2 years from last enrollment date.","https://www.doctorofcredit.com/a-list-of-churnable-bank-account-bonuses/"],
["Chase","$900 combo offer is live","Doctor of Credit tracks the combo offer with a checking leg plus a savings leg that needs $15,000 for 90 days.","https://www.doctorofcredit.com/targeted-chase-900-checking-savings-bonus/"],
["Chase Biz","$20,000 new money within 30 days","Doctor of Credit current Chase business post tracks a $20k deposit requirement for the larger business bonus tier.","https://www.doctorofcredit.com/chase-business-total-checking-750-bonus-no-direct-deposit-required/"],
["Chase Biz","Keep balance 60 days + complete 5 qualifying transactions","Doctor of Credit says the business bonus needs the balance hold plus 5 qualifying transactions within 90 days.","https://www.doctorofcredit.com/chase-business-total-checking-750-bonus-no-direct-deposit-required/"],
["Chase Biz","No direct deposit required on current business offer","Doctor of Credit frames the current Chase business offer as balance + transaction based rather than payroll-DD based.","https://www.doctorofcredit.com/chase-business-total-checking-750-bonus-no-direct-deposit-required/"],
["Bank of America","$100 / $300 / $500 DD tiers","Doctor of Credit current BofA offer uses total direct deposits in the first 90 days to determine the tier.","https://www.doctorofcredit.com/bank-of-america-100-500-checking-bonus/"],
["Bank of America","90-day qualification window","Doctor of Credit says the direct deposits must land within the first 90 days from opening.","https://www.doctorofcredit.com/bank-of-america-100-500-checking-bonus/"],
["Bank of America Biz","$5,000 or $15,000 new money tiers","Doctor of Credit current business offer uses new-money deposit tiers rather than direct deposit.","https://www.doctorofcredit.com/bank-of-america-400-750-business-checking-bonus/"],
["Wells Fargo","$1,000 qualifying direct deposits in 90 days","Doctor of Credit current Wells Fargo personal offer is tied to $1,000+ qualifying direct deposits in 90 days.","https://www.doctorofcredit.com/wells-fargo-325-checking-bonus-available-online/"],
["Wells Fargo","Bank of America transfers reported as working","Doctor of Credit DD list includes Bank of America datapoints under Wells Fargo.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["Wells Fargo","Chase transfers reported as working","Doctor of Credit DD list includes multiple Chase datapoints under Wells Fargo.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["Wells Fargo","Charles Schwab is commonly reported as working","Doctor of Credit DD list shows a long run of Charles Schwab success datapoints for Wells Fargo.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["Wells Fargo","Wise is mixed / unreliable","Doctor of Credit DD list includes Wise entries that failed for some Wells Fargo readers.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["Wells Fargo Biz","$2,500 or $25,000 balance path","Doctor of Credit current Wells Fargo business offer is balance-based, not payroll-DD based.","https://www.doctorofcredit.com/wells-fargo-400-825-business-checking-bonus/"],
["U.S. Bank","$3k / $5k / $8k DD tiers on current offer","Doctor of Credit current Smartly post tracks direct-deposit tiers up to $450.","https://www.doctorofcredit.com/u-s-bank-450-100-checking-bonus/"],
["U.S. Bank","Wise is mixed / unreliable","Doctor of Credit DD list has both success and failure datapoints for Wise with U.S. Bank.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["U.S. Bank","Ally can be mixed","Doctor of Credit DD list notes Ally failures and at least one case that worked after manual request.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["U.S. Bank","Charles Schwab has failures logged","Doctor of Credit DD list includes Schwab datapoints that did not trigger the requirement for some readers.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["U.S. Bank Biz","$25,000 + 6 transactions for top tier","Doctor of Credit current business post tracks the Platinum business path with a $25k hold and 6 transactions.","https://www.doctorofcredit.com/u-s-bank-400-900-business-checking-bonus/"],
["U.S. Bank Biz","$5,000 tier exists on Silver business package","Doctor of Credit current business post also tracks a lower Silver business tier.","https://www.doctorofcredit.com/u-s-bank-400-900-business-checking-bonus/"],
["Citi","Enhanced Direct Deposits required on current personal offer","Doctor of Credit current Citi personal offer is direct-deposit based.","https://www.doctorofcredit.com/citi-300-checking-bonus/"],
["Citi","2 enhanced direct deposits within 90 days","Doctor of Credit says the current Citi personal offer uses two enhanced DDs inside 90 days.","https://www.doctorofcredit.com/citi-300-checking-bonus/"],
["Citi Biz","No direct deposit required","Doctor of Credit business post frames Citi business as deposit-based with no DD requirement.","https://www.doctorofcredit.com/ymmv-in-branch-citibank-business-up-to-2000-checking-bonus/"],
["PNC","Alliant often works","Doctor of Credit DD list shows many Alliant success datapoints for PNC.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["PNC","Ally often works but is mixed","Doctor of Credit DD list shows many Ally successes for PNC with some failures mixed in.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["PNC","AmEx Serve has several success datapoints","Doctor of Credit DD list includes multiple Serve datapoints for PNC.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["PNC","Current personal bonus uses DD totals in 60 days","Doctor of Credit current PNC personal post uses DD totals inside 60 days for the bonus tiers.","https://www.doctorofcredit.com/pnc-up-to-250-400-checking-bonus/"],
["PNC Biz","Business bonus is balance / hold based","Doctor of Credit business post tracks statement-cycle balance holds rather than payroll DD.","https://www.doctorofcredit.com/pnc-up-to-500-business-checking-bonus-al-dc-de-fl-ga-il-in-ky-md-mi-mo-nc-nj-ny-oh-pa-sc-va-wi-and-wv/"],
["Regions","Alliant works","Doctor of Credit DD list includes Alliant success datapoints for Regions.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["Regions","Ally frequently works","Doctor of Credit DD list has many Ally success datapoints for Regions.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["Regions","Capital One 360 works","Doctor of Credit DD list includes multiple Capital One 360 success datapoints for Regions.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["Regions","Current offer needs online banking + $1,000 ACH DD in 90 days","Doctor of Credit latest Regions personal post tracks the current requirement set.","https://www.doctorofcredit.com/regions-bank-400-checking-bonus-50-referral-al-ar-fl-ga-il-in-ia-ky-la-ms-mo-nc-sc-tn-tx-2/"],
["BMO","Ally worked","Doctor of Credit DD list includes Ally success datapoints for BMO Harris / BMO.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["BMO","Chase is mixed but often works","Doctor of Credit DD list includes multiple Chase successes with some failures for BMO.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["BMO","Discover is mixed","Doctor of Credit DD list includes both positive and negative Discover datapoints for BMO.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["BMO","Current checking offer uses DD tiers in first 90 days","Doctor of Credit current BMO checking post uses qualifying direct-deposit tiers.","https://www.doctorofcredit.com/il-wi-mn-in-az-fl-ks-mo-bmo-harris-350-checking-300-savings-bonus/"],
["BMO Biz","Business bonus is balance based","Doctor of Credit BMO business post tracks balance/hold tiers rather than payroll DD.","https://www.doctorofcredit.com/az-fl-il-ks-mo-mn-wi-bmo-harris-200-500-business-checking-bonus/"],
["Huntington","ACH transfers work","Doctor of Credit DD list includes ACH transfer success datapoints for Huntington.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["Huntington","Ally often works","Doctor of Credit DD list includes multiple Ally successes for Huntington.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["Huntington","Chase often works","Doctor of Credit DD list includes multiple Chase success datapoints for Huntington.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["Huntington","Fidelity often works","Doctor of Credit DD list includes multiple Fidelity success datapoints for Huntington.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["Huntington","Some current offers do not require DD","Doctor of Credit current Huntington personal page tracks Perks / Platinum offers with fee notes and no-DD framing on some offers.","https://www.doctorofcredit.com/oh-mi-pa-ky-wv-huntington-bank-200-checking-promotion-no-direct-deposit-requirement/"],
["Fifth Third","Ally works but is mixed over time","Doctor of Credit DD list includes many Ally successes for Fifth Third, plus some failures over time.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["Fifth Third","Capital One often works","Doctor of Credit DD list includes Capital One success datapoints for Fifth Third.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["Fifth Third","Charles Schwab often works","Doctor of Credit DD list includes Charles Schwab success datapoints for Fifth Third.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["Fifth Third","Current personal offer needs $500 direct deposits in 90 days","Doctor of Credit current Fifth Third personal post tracks the latest DD requirement.","https://www.doctorofcredit.com/fifth-third-200-checking-bonus-fl-ga-il-ky-mi-nc-oh-tn-wv/"],
["TD Bank","$500 or $2,500 DD depending on account tier","Doctor of Credit current TD checking post tracks different DD requirements for Complete vs Beyond Checking.","https://www.doctorofcredit.com/targeted-td-bank-300-checking-200-savings-bonus/"],
["TD Bank","Fidelity worked","Doctor of Credit DD list includes Fidelity success datapoints for TD Bank.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["TD Bank","Robinhood worked","Doctor of Credit DD list includes Robinhood success datapoints for TD Bank.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["TD Bank","Venmo worked","Doctor of Credit DD list includes Venmo success datapoints for TD Bank.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["Capital One","2 direct deposits of $500 within 75 days","Doctor of Credit current 360 Checking post tracks this as the core personal bonus path.","https://www.doctorofcredit.com/capital-one-300-checking-bonus/"],
["Capital One","Targeted $400 version exists","Doctor of Credit tracked a GET400 targeted version using the same general 2x$500 DD framework.","https://www.doctorofcredit.com/ymmv-capital-one-400-checking-bonus/"],
["Capital One","Debit-spend promo also exists","Doctor of Credit also tracked a DEBIT250 version using 20 debit purchases instead of DD.","https://www.doctorofcredit.com/capital-one-250-checking-bonus-direct-deposit-not-required-2/"],
["Capital One Biz","$5,000 balance for 60 days","Doctor of Credit current Capital One business post tracks the $500 tier with a 60-day balance hold.","https://www.doctorofcredit.com/capital-one-500-1000-business-checking-bonus/"],
["Simmons Bank","Ally worked","Doctor of Credit DD list includes an Ally success datapoint for Simmons.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["Simmons Bank","Fidelity worked","Doctor of Credit DD list includes a Fidelity success datapoint for Simmons.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["Simmons Bank","Novo worked","Doctor of Credit DD list includes a Novo success datapoint for Simmons.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["Simmons Bank","Current personal bonus pays $150 per cycle, up to 3 cycles","Doctor of Credit current Simmons personal post tracks the per-cycle structure.","https://www.doctorofcredit.com/ar-tx-tn-ok-mo-ks-simmons-bank-300-checking-bonus/"],
["Equity Bank","$1,000 DD + debit activation in 45 days","Doctor of Credit current Equity personal post tracks the key requirements.","https://www.doctorofcredit.com/ks-mo-ar-ok-ne-equity-bank-400-checking-bonus/"],
["Equity Bank","Checking + savings combo required on current personal offer","Doctor of Credit current Equity personal offer requires both accounts.","https://www.doctorofcredit.com/ks-mo-ar-ok-ne-equity-bank-400-checking-bonus/"],
["Equity Bank","DoC DD list currently shows no ACH workaround datapoints","Doctor of Credit knowledge-base currently shows no DD-method datapoints under Equity Bank.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["Equity Bank Biz","$20,000 deposits + debit activation","Doctor of Credit current Equity business post tracks deposit + debit card use requirements.","https://www.doctorofcredit.com/ks-mo-ar-ok-equity-bank-1000-business-checking-bonus/"],
["Community America","Fidelity worked","Doctor of Credit DD list includes Fidelity success datapoints for CommunityAmerica CU.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["Community America","Novo worked","Doctor of Credit DD list includes a Novo success datapoint for CommunityAmerica CU.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["Community America","RelayFi worked","Doctor of Credit DD list includes a RelayFi success datapoint for CommunityAmerica CU.","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],
["Community America","Current offer needs 2+ direct deposits totaling $2,500 in 90 days","Doctor of Credit current CommunityAmerica personal post tracks the main DD requirement.","https://www.doctorofcredit.com/ks-mo-only-communityamerica-credit-union-300-checking-bonus/"],
["Central Bank","2 or more direct deposits within 90 days","Doctor of Credit current Central Bank personal post tracks the DD requirement window.","https://www.doctorofcredit.com/ok-il-ks-mo-co-only-central-bank-300-800-checking-bonus/"],
["Central Bank","$300 / $800 tiers based on direct-deposit total","Doctor of Credit current Central Bank personal post uses DD tiers.","https://www.doctorofcredit.com/ok-il-ks-mo-co-only-central-bank-300-800-checking-bonus/"],
["Central Bank Biz","$3,000 balance at day 90","Doctor of Credit older Central Bank business post tracked an in-branch business balance datapoint.","https://www.doctorofcredit.com/ok-il-ks-mo-co-in-branch-only-central-bank-500-checking-bonus/"]
];
const DOC_LINKS=[["DD Methods Master List","https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/"],["Churnable Bonuses","https://www.doctorofcredit.com/a-list-of-churnable-bank-account-bonuses/"],["Best Current Bonuses","https://www.doctorofcredit.com/best-bank-account-bonuses/"],["CC Funding List","https://www.doctorofcredit.com/bank-accounts/bank-accounts-that-can-be-funded-with-a-credit-card/"],["BankRewards.io","https://www.bankrewards.io"]];
/* One-time ID repair: safely upgrades legacy/incorrect IDs to the smart
   short format based on each entry's current bank name and type. Only the
   id field is touched; all user data remains intact. */
function repairEntryIds(list){
  const src=Array.isArray(list)?list:[];
  const used=new Set();
  const seqByKey={};
  let changed=false;
  const repaired=src.map((entry,idx)=>{
    const e={...entry};
    const bank=e.bank||'';
    const eType=entryBankType(e);
    const key=bankCode(bank||('Bank '+(idx+1)))+'|'+eType;
    const prefix=bankCode(bank||'Bank')+'-'+eType+'-';
    const rawId=String(e.id||'').toUpperCase().trim();
    if(!e.opened){
      if(rawId&&!isOfficialEntryId(rawId)){e.id=rawId;return e}
      const draft=makeDraftId(bank||'Bank');
      if(e.id!==draft)changed=true;
      e.id=draft;
      return e;
    }
    if(isOfficialEntryId(rawId)&&rawId.startsWith(prefix)&&!used.has(rawId)){
      used.add(rawId);
      seqByKey[key]=Math.max(seqByKey[key]||0,parseInt(rawId.slice(-2),10)||0);
      e.id=rawId;
      return e;
    }
    let next=Math.max((seqByKey[key]||0)+1,1);
    let fixed=prefix+String(next).padStart(2,'0');
    while(used.has(fixed)){
      next++;
      fixed=prefix+String(next).padStart(2,'0');
    }
    seqByKey[key]=next;
    used.add(fixed);
    if(e.id!==fixed)changed=true;
    e.id=fixed;
    return e;
  });
  return{items:repaired,changed};
}
function disableProfileEventStorage(){/* Retired feature: retain historical data in backups; never delete it at startup. */}
function loadProfileEvents(){return[]}
function saveProfileEvents(rows){}
function setProfileEvent(bank,entryId,type,date,label){}
function syncProfileEventsFromEntry(e){}
function getProfileEventsForBank(bank){return[]}
disableProfileEventStorage();
let entries=migrateEntryAccountTypes(ld(SK,DEF)),tab='tracker',expanded=null,modal=null,cfm=null,search='';
try{if(localStorage.getItem(SK)===null)localStorage.setItem(SK,'[]')}catch{}
const __idRepair=repairEntryIds(entries);
entries=__idRepair.items;
syncExistingDatapointsToDB();
migrateLegacyInlineItems();
disableProfileEventStorage();
let dashYear=new Date().getFullYear(),taxYear=new Date().getFullYear();
let showAnalyzer=false,analyzerText='',analyzerResult=null,analyzerIsBiz=false;
let showInlineAZ=false,inlineResult=null;
let phoneSearch='',showPhoneAdd=false;
let storageSearch='';
let dpSearch='',dpExpandedBankKey='',dpFiltersOpen=false,dpTaskBankKey='',dpTaskEntryId='';
let dpFilters={view:'all',scope:'all',result:'all',type:'all',source:'all',dated:'all'};
let profileSearch='',activeProfileKey='';
let inlineUiState={};
let profileSectionUiState={};
let actionCenterOpen=false;
let legacyActionsOpen=false;
function toggleActionCenter(){actionCenterOpen=!actionCenterOpen;R();document.getElementById('bt-action-center-toggle')?.focus({preventScroll:true})}
function profileSectionStateKey(entryId,sectionKey){return String(entryId||'')+'::'+String(sectionKey||'')}
function profileSectionAttr(v){return String(v==null?'':v).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}
function setProfileSectionOpen(entryId,sectionKey,isOpen){profileSectionUiState[profileSectionStateKey(entryId,sectionKey)]=!!isOpen}
function profileSectionIsOpen(entryId,sectionKey,defaultOpen=false){const k=profileSectionStateKey(entryId,sectionKey);return Object.prototype.hasOwnProperty.call(profileSectionUiState,k)?!!profileSectionUiState[k]:!!defaultOpen}
function profileSectionOpenAttr(entryId,sectionKey,defaultOpen=false){return profileSectionIsOpen(entryId,sectionKey,defaultOpen)?' open':''}
function captureProfileSectionState(){
  try{
    document.querySelectorAll('details.profile-section[data-entry-id][data-section-key]').forEach(el=>{
      setProfileSectionOpen(el.getAttribute('data-entry-id')||'',el.getAttribute('data-section-key')||'',!!el.open)
    })
  }catch{}
}
function handleProfileSectionToggle(el){
  if(!el)return;
  setProfileSectionOpen(el.getAttribute('data-entry-id')||'',el.getAttribute('data-section-key')||'',!!el.open)
}
try{
  window.setProfileSectionOpen=setProfileSectionOpen;
  window.profileSectionIsOpen=profileSectionIsOpen;
  window.captureProfileSectionState=captureProfileSectionState;
  window.handleProfileSectionToggle=handleProfileSectionToggle;
}catch{}
let dpEditor=null;
let ddPrompt=null,rcvPrompt=null,reqPrompt=null,depositPrompt=null,showTemplates=false;
let feedItems=null,feedLoading=false;
let undoState=null,undoTimer=null;
function clearLifecycleUndo(){undoState=null;if(undoTimer)clearTimeout(undoTimer);undoTimer=null;}
window.btClearLifecycleUndo=clearLifecycleUndo;
let closePrompt=null;
let overwritePrompt=null;
let matchPickerPrompt=null;
let replacementPickerPrompt=null;

let timerEditModal=null;
const btPostRenderHooks=[];
function btRegisterPostRender(name,fn){if(typeof fn!=='function')return false;const id=String(name||('hook_'+btPostRenderHooks.length));const existing=btPostRenderHooks.find(x=>x.name===id);if(existing){existing.fn=fn;return true}btPostRenderHooks.push({name:id,fn});return true}
function btRunPostRenderHooks(){btPostRenderHooks.slice().forEach(h=>{try{h.fn()}catch(e){console.warn('[BonusTracker post-render]',h.name,e)}})}
try{window.btRegisterPostRender=btRegisterPostRender;window.btRunPostRenderHooks=btRunPostRenderHooks}catch{}
function btCleanStr(v){return String(v==null?'':v).replace(/\s+/g,' ').trim()}
function btMakeLegacyInlineId(prefix,entryId,i){return prefix+'_'+String(entryId||'entry').replace(/[^a-zA-Z0-9_-]/g,'').slice(0,24)+'_'+Date.now().toString(36)+'_'+i+'_'+Math.random().toString(36).slice(2,7)}
function normalizeChecklistItemLocal(item,entryId,i){const x=(item&&typeof item==='object')?{...item}:{text:btCleanStr(item)};if(!btCleanStr(x.id))x.id=btMakeLegacyInlineId('ck',entryId,i);if(!btCleanStr(x.text))x.text=btCleanStr(x.label||x.name||x.title||x.description||x.note||'Checklist step');x.done=!!(x.done||x.checked||x.complete||x.completed);return x}
function migrateLegacyInlineItems(){if(!Array.isArray(entries))return false;let changed=false;entries=entries.map((e,idx)=>{if(!e||typeof e!=='object')return e;const n={...e};const entryId=btCleanStr(n.id)||('row_'+idx);if(Array.isArray(n.customTimers)){const before=JSON.stringify(n.customTimers);n.customTimers=n.customTimers.map((t,i)=>{const x=(t&&typeof t==='object')?{...t}:{text:btCleanStr(t)};if(!btCleanStr(x.id))x.id=btMakeLegacyInlineId('tm',entryId,i);if(!btCleanStr(x.text))x.text=btCleanStr(x.label||x.name||x.title||x.description||'Timer');if(!btCleanStr(x.date))x.date=btCleanStr(x.dueDate||x.due||x.endDate||'');if(!btCleanStr(x.startDate))x.startDate=btCleanStr(x.start||x.opened||'');x.daysRequired=parseInt(x.daysRequired||x.days||x.durationDays||0,10)||0;x.done=!!x.done;return x});if(JSON.stringify(n.customTimers)!==before)changed=true}if(Array.isArray(n.checklist)){const before=JSON.stringify(n.checklist);n.checklist=n.checklist.map((item,i)=>normalizeChecklistItemLocal(item,entryId,i));if(JSON.stringify(n.checklist)!==before)changed=true}return n});return changed}
function inlineStateFor(id){if(!inlineUiState[id])inlineUiState[id]={checklist:false,timer:false,timerEdit:null,timerKind:'due'};if(!('timerEdit' in inlineUiState[id]))inlineUiState[id].timerEdit=null;if(!('timerKind' in inlineUiState[id]))inlineUiState[id].timerKind='due';return inlineUiState[id]}
function isInlineOpen(id,type){return !!inlineStateFor(id)[type]}
let timerChoicePrompt=null;
function openTimerTypePrompt(id){const entry=entries.find(e=>e.id===id);if(!entry)return;timerChoicePrompt={entryId:id,bank:entry.bank||''};R()}
function closeTimerTypePrompt(){timerChoicePrompt=null;R()}
function chooseTimerType(kind){if(!timerChoicePrompt)return;const id=timerChoicePrompt.entryId;const st=inlineStateFor(id);st.timerKind=kind==='days'?'days':'due';st.timerEdit=null;timerChoicePrompt=null;window.__skipTimerPrompt=true;toggleInlineForm(id,'timer',true);window.__skipTimerPrompt=false}
function rTimerChoicePrompt(){if(!timerChoicePrompt)return'';let h='<div class="cbg" onclick="closeTimerTypePrompt()"><div class="dd-box" onclick="event.stopPropagation()">';h+='<h3>Add a timer</h3>';h+='<div class="sub">Choose how to set the due date.</div>';h+='<button class="inline-trigger" style="width:100%;justify-content:flex-start;margin-bottom:8px;text-align:left" onclick="chooseTimerType(\'due\')"><span>📅</span><span><strong>Due date</strong><br><span style="font-size:10px;color:#64748B;font-weight:700">Set a specific due date.</span></span></button>';h+='<button class="inline-trigger" style="width:100%;justify-content:flex-start;text-align:left" onclick="chooseTimerType(\'days\')"><span>⏱️</span><span><strong>Start Date + Days Timer</strong><br><span style="font-size:10px;color:#64748B;font-weight:700">Calculate the due date from a start date and duration.</span></span></button>';h+='<button class="btn-s" onclick="closeTimerTypePrompt()">Cancel</button>';h+='</div></div>';return h}
function toggleInlineForm(id,type,force){const st=inlineStateFor(id);const next=typeof force==='boolean'?force:!st[type];if(type==='timer'&&next&&force===true&&!window.__skipTimerPrompt){openTimerTypePrompt(id);return}st[type]=next;if(type==='timer'&&!next)st.timerEdit=null;R();if(st[type]){setTimeout(()=>{const targetId=type==='checklist'?'ck_'+id:'tm_txt_'+id;const el=document.getElementById(targetId);if(el)el.focus()},0)}}
function clearInlineInputs(id,type){if(type==='checklist'){const inp=document.getElementById('ck_'+id);if(inp)inp.value=''}else{const txt=document.getElementById('tm_txt_'+id);const st=document.getElementById('tm_start_'+id);const ds=document.getElementById('tm_days_'+id);if(txt)txt.value='';if(st)st.value='';if(ds)ds.value='';inlineStateFor(id).timerEdit=null;}}
function findPhone(bank,eid){if(eid){const ee=entries.find(x=>x.id===eid);if(ee&&ee.phoneNum)return ee.phoneNum}const bn=(bank||'').toLowerCase();const isBiz=bn.includes('biz')||bn.includes('business');const row=getPhoneBook().find(r=>{const bl=(r.bank||'').toLowerCase();return bn===bl||bn.includes(bl)||bl.includes(bn)||normalizeBankFamily(bn)===normalizeBankFamily(bl)});if(!row)return null;return isBiz?(row.business||row.personal):(row.personal||row.business)}
function findPhoneLabel(bank){const bn=bank.toLowerCase();return(bn.includes('biz')||bn.includes('business'))?'Business':'Personal'}
function callBank(id){const e=entries.find(x=>x.id===id);if(!e)return;const phone=findPhone(e.bank,id);if(phone)window.location.href='tel:'+phone.replace(/[^0-9+]/g,'');else{cfm={title:'No Number Found',msg:'No phone number found for '+e.bank+'. Check the Phone tab.',green:true,action:()=>{cfm=null;R()}};R()}}
function undoClose(){
  if(!undoState)return false;
  try{
    const current=entries.find(e=>e.id===undoState.id);
    if(!undoState.afterEntry||!undoEqual(current,undoState.afterEntry)||!undoEqual(entries,JSON.parse(localStorage.getItem(SK)||'[]')))throw undoConflict();
    const writes={};
    for(const key of undoStorageKeys()){
      const before=undoState.supportBefore[key],after=undoState.supportAfter[key];
      if(before.exists===after.exists&&before.raw===after.raw)continue;
      const raw=localStorage.getItem(key),value=reverseUndoValue(before.exists?JSON.parse(before.raw):undefined,after.exists?JSON.parse(after.raw):undefined,raw===null?undefined:JSON.parse(raw),true);
      const next=value===undefined?null:JSON.stringify(value);
      if(next!==raw)writes[key]=next;
    }
    const restored=sortE(entries.map(e=>e.id===undoState.id?deepCopy(undoState.entry):e));
    commitEntriesWithArchive(restored,writes);
    entries=restored;
    clearLifecycleUndo();
    window.btCloudBackupChanged?.();
  }catch(error){
    alert(error.code==='UNDO_CONFLICT'?'Undo stopped because the account or supporting history changed. Your newer records were kept. Review the account to correct its dates.':error.rollbackError?'Undo could not be verified. Keep this page open and export a backup before retrying.':'Undo was not saved. Existing records were retained. Check browser storage and retry.');
    R();return false;
  }
  R();return true;
}
let _sp=0;
const I={grid:'<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',doc:'<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>',tips:'<svg viewBox="0 0 24 24"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5M2 12l10 5 10-5"/></svg>',phone:'<svg viewBox="0 0 24 24"><path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6A19.79 19.79 0 012.12 4.18 2 2 0 014.11 2h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z"/></svg>',info:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>',profile:'<svg viewBox="0 0 24 24"><path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 9h.01"/><path d="M15 9h.01"/><path d="M9 13h.01"/><path d="M15 13h.01"/><path d="M12 21v-4"/></svg>',backup:'<svg viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',restore:'<svg viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>',quick:'<svg viewBox="0 0 24 24"><path d="M13 2L3 14h7l-1 8 10-12h-7l1-8z"/></svg>',trash:'<svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>',spark:'<svg viewBox="0 0 24 24"><path d="M12 3l1.9 4.6L18.5 9l-4.6 1.4L12 15l-1.9-4.6L5.5 9l4.6-1.4L12 3z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z"/></svg>',edit:'<svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></svg>',gift:'<svg viewBox="0 0 24 24"><polyline points="20 12 20 22 4 22 4 12"/><rect x="2" y="7" width="20" height="5"/><line x1="12" y1="22" x2="12" y2="7"/><path d="M12 7H7.5a2.5 2.5 0 1 1 0-5C11 2 12 7 12 7z"/><path d="M12 7h4.5a2.5 2.5 0 1 0 0-5C13 2 12 7 12 7z"/></svg>',lock:'<svg viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="10" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',clockShield:'<svg viewBox="0 0 24 24"><path d="M12 3l7 3v6c0 5-3.5 8-7 9-3.5-1-7-4-7-9V6l7-3z"/><circle cx="12" cy="12" r="3.5"/><path d="M12 10.5v1.8l1.2.7"/></svg>',shieldCheck:'<svg viewBox="0 0 24 24"><path d="M12 3l7 3v6c0 5-3.5 8-7 9-3.5-1-7-4-7-9V6l7-3z"/><path d="M9 12l2 2 4-4"/></svg>',refresh:'<svg viewBox="0 0 24 24"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.13-3.36L23 10M1 14l5.36 4.36A9 9 0 0 0 20.49 15"/></svg>',alert:'<svg viewBox="0 0 24 24"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',target:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/></svg>',calendar:'<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',search:'<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',feed:'<svg viewBox="0 0 24 24"><path d="M4 11a9 9 0 0 1 9 9"/><path d="M4 4a16 16 0 0 1 16 16"/><circle cx="5" cy="19" r="1"/></svg>'};
function displayStatusMeta(raw){switch(raw){case'ARCHIVED':return{label:'Archived',cls:'w',icon:I.doc};case'WORKING':return{label:'Working',cls:'w',icon:I.target};case'CUSTOM TIMER':return{label:'Custom Timer',cls:'buf',icon:I.clockShield};case'REQ MET':return{label:'Req Met',cls:'req',icon:I.shieldCheck};case'WAITING TO CLOSE':return{label:'Waiting to Close',cls:'buf',icon:I.clockShield};case'3-DAY BUFFER':return{label:'3-Day Buffer',cls:'buf',icon:I.clockShield};case'SAFE TO CLOSE':return{label:'Safe to Close',cls:'stc',icon:I.shieldCheck};case'WAITING TO CHURN!':return{label:'Waiting to Churn',cls:'wt',icon:I.refresh};case'TIME TO CHURN!':return{label:'Ready to Churn',cls:'ch',icon:I.alert};default:return{label:raw||'Status',cls:'w',icon:I.info}}}
function supportLine(e,countdown){const s=status(e);if(s==='ARCHIVED')return'Closed • not repeatable';if(s==='WAITING TO CHURN!'){const dl=daysLeft(e);return dl!==null?dl+'d left':'Cooling down'}if(s==='TIME TO CHURN!')return'Ready now';if(s==='CUSTOM TIMER'){const timer=nextActiveTimer(e);const d=timerCountdownDays(timer);if(timer&&d!==null){if(d<0)return'Overdue: '+timer.text;if(d===0)return'Due today: '+timer.text;return d+'d left: '+timer.text}return e.reqMet?'Req met • countdown active':'Countdown active'}if(s==='REQ MET'){if(e.reqMet){const d=Math.max(0,dB(e.reqMet,td()));return d>0?'Waiting bonus • '+d+'d since req met':'Waiting bonus'}return'Waiting bonus'}if(s==='WAITING TO CLOSE'){const d=daysUntilSafe(e);let msg=d!==null&&d>0?d+'d until safe to close':'Waiting to close';return msg}if(s==='3-DAY BUFFER'){const d=daysUntilSafe(e);let msg=d!==null&&d>0?d+'d left in buffer':'Almost there';return msg}if(s==='SAFE TO CLOSE'){return e.minHoldDays>0?'Bonus received • review hold first':'Bonus received • review closing terms'}if(s==='WORKING'){if(countdown&&countdown.lbl==='Req deadline'&&countdown.days>0)return countdown.days+'d to requirement deadline';if(countdown&&countdown.lbl==='Req deadline'&&countdown.days===0)return'Requirement deadline today';if(countdown&&countdown.lbl==='Req deadline'&&countdown.days<0)return'Missed requirement deadline';if(e.opened){const openDays=dB(e.opened,td());if(openDays>0)return openDays+'d open'}return'In progress'}return''}
function statusBadgeHtml(e,countdown){const meta=displayStatusMeta(status(e));const support=supportLine(e,countdown);return'<span class="badge '+meta.cls+'">'+meta.icon+'<span>'+esc(meta.label)+'</span></span>'+(support?'<div class="card-subline">'+esc(support)+'</div>':'')}
function quickBtn(cls,icon,label,onclick){return'<button class="qbtn '+cls+'" onclick="'+onclick+'">'+icon+'<span>'+label+'</span></button>'}
function actionBtn(cls,icon,label,onclick){return'<button class="cbtn '+cls+'" onclick="'+onclick+'">'+icon+'<span>'+label+'</span></button>'}
function highlightTC(text){
  if(!text)return'';
  let h=esc(cleanDisplayText(text));
  h=h.replace(/^(REQUIREMENTS:|DIRECT DEPOSIT RULES:|ADDITIONAL BONUSES:|FEES &amp; TIMING:|CHURN &amp; TAX:)/gm,'<span class="hl-section">$1</span>');
  h=h.replace(/\* (Step \d+:)/g,'* <span class="hl-step">$1</span>');
  h=h.replace(/(\$[\d,]+(?:\.\d+)?)/g,'<span class="hl-money">$1</span>');
  h=h.replace(/(\d+\s+(?:days?|months?|weeks?|consecutive\s+days|statement\s+cycles?))/gi,'<span class="hl-days">$1</span>');
  h=h.replace(/(within\s+\d+\s+\w+)/gi,'<span class="hl-days">$1</span>');
  h=h.replace(/(NOT count|does NOT|do not qualify|not eligible|cannot be combined|not be combined|ineligible)/gi,'<span class="hl-warn">$1</span>');
  h=h.replace(/(clawback|penalty|early close|termination fee|fee if closed)/gi,'<span class="hl-fee">$1</span>');
  h=h.replace(/(?:code[:\s]+)([A-Z0-9]{3,})/g,'code: <span class="hl-code">$1</span>');
  h=h.replace(/(\$0 \(No fee\)|No fee|None|Safe anytime|free checking)/gi,'<span class="hl-good">$1</span>');
  h=h.replace(/(Zelle|P2P|Micro-deposits?|person-to-person)/gi,'<span class="hl-warn">$1</span>');
  return h
}
function renderAnalyzedTermsCard(e){
  if(!e||!e.analyzedTC)return'';
  return '<details class="clean-details tc-clean-details"><summary>T&amp;C Analysis <span>View</span></summary><div class="tc-body clean-tc-body">'+highlightTC(e.analyzedTC)+'</div></details>'
}


function profileGroupMatchKey(groupKey, bankName){return bankKey(bankName||'')===groupKey}
function removeProfileReqsByGroupKey(groupKey){
  const reqs=loadReqs()||{};
  const next={};
  Object.entries(reqs).forEach(([k,v])=>{if(!profileGroupMatchKey(groupKey,(v&&v.bank)||k))next[k]=v});
  saveReqs(next);
}
function renameProfileReqsByGroupKey(groupKey,newBank){
  const reqs=loadReqs()||{};
  const next={};
  Object.entries(reqs).forEach(([k,v])=>{if(profileGroupMatchKey(groupKey,(v&&v.bank)||k))return;next[k]=v});
  const current=profileReqForBank(newBank)||{};
  next[String(newBank).toLowerCase()]={...current,bank:newBank,updated:td()};
  saveReqs(next);
}
function renameBankGroup(groupKey,newBank){
  const bank=String(newBank||'').trim();
  if(!bank)return false;
  entries=entries.map(e=>profileGroupMatchKey(groupKey,e.bank)?{...e,bank}:e);
  sv(SK,entries);
  saveUserDatapoints(loadUserDatapoints().map(x=>profileGroupMatchKey(groupKey,x.bank)?{...x,bank}:x));
  saveCommunityDatapoints(loadCommunityDatapoints().map(x=>profileGroupMatchKey(groupKey,x.bank)?{...x,bank}:x));
  saveProfileEvents(loadProfileEvents().map(x=>profileGroupMatchKey(groupKey,x.bank)?{...x,bank}:x));
  savePhoneEdits(loadPhoneEdits().map(x=>profileGroupMatchKey(groupKey,x.bank)?{...x,bank}:x));
  renameProfileReqsByGroupKey(groupKey,bank);
  activeProfileKey=bankKey(bank);
  if(modal&&profileGroupMatchKey(groupKey,modal.bank))modal={...modal,bank};
  if(dpEditor&&profileGroupMatchKey(groupKey,dpEditor.bank))dpEditor={...dpEditor,bank};
  return true;
}
function renameProfileBank(groupKey,bankEnc){
  const oldBank=decodeURIComponent(bankEnc||'');
  const next=prompt('Edit bank name',oldBank||'');
  if(next===null)return;
  const bank=String(next||'').trim();
  if(!bank){alert('Bank name required');return;}
  if(bank===oldBank)return;
  cfm={title:'Rename bank',msg:'Rename '+oldBank+' to '+bank+' across tracker history, saved requirements, datapoints, profile events, and custom phone data?',action:()=>{renameBankGroup(groupKey,bank);cfm=null;R()}};
  R();
}
function resetBankProfile(groupKey,bankEnc){
  const bank=decodeURIComponent(bankEnc||'');
  const entryIds=new Set(entries.filter(e=>profileGroupMatchKey(groupKey,e.bank)).map(e=>e.id));
  cfm={title:'Reset bank profile',msg:'Reset '+bank+'? This removes tracker history, confirmed datapoints, saved requirements, profile events, and custom phone data for this bank. Community reference datapoints will stay.',action:()=>{
    entries=entries.filter(e=>!profileGroupMatchKey(groupKey,e.bank));
    sv(SK,entries);
    saveUserDatapoints(loadUserDatapoints().filter(x=>!profileGroupMatchKey(groupKey,x.bank)));
    saveProfileEvents(loadProfileEvents().filter(x=>!profileGroupMatchKey(groupKey,x.bank)&&!entryIds.has(x.entryId)));
    removeProfileReqsByGroupKey(groupKey);
    savePhoneEdits(loadPhoneEdits().filter(x=>!profileGroupMatchKey(groupKey,x.bank)));
    if(modal&&profileGroupMatchKey(groupKey,modal.bank))modal=null;
    if(dpEditor&&profileGroupMatchKey(groupKey,dpEditor.bank))dpEditor=null;
    if(expanded&&entryIds.has(expanded))expanded=null;
    activeProfileKey='';
    cfm=null;
    R();
  }};
  R();
}
function deleteProfileBank(groupKey,bankEnc){
  const bank=decodeURIComponent(bankEnc||'');
  const entryIds=new Set(entries.filter(e=>profileGroupMatchKey(groupKey,e.bank)).map(e=>e.id));
  cfm={title:'Delete bank',msg:'Delete '+bank+' completely? This removes tracker history, confirmed datapoints, community datapoints, saved requirements, profile events, and custom phone data for this bank.',action:()=>{
    entries=entries.filter(e=>!profileGroupMatchKey(groupKey,e.bank));
    sv(SK,entries);
    saveUserDatapoints(loadUserDatapoints().filter(x=>!profileGroupMatchKey(groupKey,x.bank)));
    saveCommunityDatapoints(loadCommunityDatapoints().filter(x=>!profileGroupMatchKey(groupKey,x.bank)));
    saveProfileEvents(loadProfileEvents().filter(x=>!profileGroupMatchKey(groupKey,x.bank)&&!entryIds.has(x.entryId)));
    removeProfileReqsByGroupKey(groupKey);
    savePhoneEdits(loadPhoneEdits().filter(x=>!profileGroupMatchKey(groupKey,x.bank)));
    if(modal&&profileGroupMatchKey(groupKey,modal.bank))modal=null;
    if(dpEditor&&profileGroupMatchKey(groupKey,dpEditor.bank))dpEditor=null;
    if(expanded&&entryIds.has(expanded))expanded=null;
    activeProfileKey='';
    cfm=null;
    R();
  }};
  R();
}
function clearProfileMilestone(entryId,type){
  const map={opened:'opened',reqMet:'reqMet',bonusReceived:'bonusRecd',closed:'closed'};
  const field=map[type];
  const entry=entries.find(e=>e.id===entryId);
  if(!entry||!field)return;
  cfm={title:'Clear milestone',msg:'Clear '+type+' for '+entry.bank+'?',action:()=>{
    entries=entries.map(e=>e.id===entryId?{...e,[field]:'',...(field==='closed'?{feeChecked:false}:{})}:e);
    sv(SK,entries);
    const updated=entries.find(e=>e.id===entryId);
    if(updated){syncProfileEventsFromEntry(updated);refreshSavedReqFromEntry(updated)}
    cfm=null;
    R();
  }};
  R();
}
function clearProfileRequirements(bankEnc){
  const bank=decodeURIComponent(bankEnc||'');
  const key=bankKey(bank);
  cfm={title:'Clear saved requirements',msg:'Clear saved requirement fields for '+bank+'?',action:()=>{removeProfileReqsByGroupKey(key);cfm=null;R()}};
  R();
}
function openProfileReqEditor(bankEnc){
  const bank=decodeURIComponent(bankEnc||'');
  if(!bank)return;
  const current=profileReqForBank(bank)||{};
  const prompts=[
    ['monthlyFeeYNText','Monthly fee'],
    ['promoCodeText','Promo code'],
    ['avoidMonthlyFeeText','How to avoid the monthly fee'],
    ['completeBonusText','How to complete the bonus'],
        ['eligibilityText','Eligibility / churn'],
    ['expirationDateText','Expiration date of bonus'],
    ['requiredDaysText','How many days required to complete the bonus']
  ];
  const next={...current,bank};
  for(const [field,label] of prompts){
    const resp=prompt(label,current[field]||'');
    if(resp===null)return;
    next[field]=String(resp||'').trim();
  }
  const __manualReqDays=parseRequirementDaysText(next.requiredDaysText);saveReq(bank,{...next,reqDays:__manualReqDays,updated:td()});
  R();
}

function openBankProfileFromBank(bankEnc){const bank=decodeURIComponent(bankEnc||'');if(!bank)return;activeProfileKey=bankKey(bank);profileSearch='';tab='profiles';expanded=null;R();setTimeout(()=>{const sc=document.querySelector('.scroll');if(sc)sc.scrollTop=0},0)}
function openBankProfileFromKey(key){if(!key)return;activeProfileKey=key;profileSearch='';tab='profiles';expanded=null;R();setTimeout(()=>{const sc=document.querySelector('.scroll');if(sc)sc.scrollTop=0},0)}
function closeActiveProfile(){activeProfileKey='';R();setTimeout(()=>{const sc=document.querySelector('.scroll');if(sc)sc.scrollTop=0},0)}
function profileTimelineDate(e){return e?.closed||e?.bonusRecd||e?.opened||''}
function profileRuleForBank(bank){const carrier=(bank&&typeof bank==='object')?bank:{bank};const wanted=entryBankIdentity(carrier);const same=RULES.filter(r=>{const rb=r&&r[0]||'';if(!rb)return false;const ri=entryBankIdentity({bank:rb,accountType:detectAccountTypeFromText(rb)});if(ri.family!==wanted.family)return false;const rowExplicit=bankTypeInfo(rb).explicit;if((carrier.accountType&&['personal','business'].includes(normalizeAccountType(carrier.accountType)))||wanted.typeExplicit&&rowExplicit)return ri.type===wanted.type;return true});return same.sort((a,b)=>{const ai=entryBankIdentity({bank:a[0]||'',accountType:detectAccountTypeFromText(a[0]||'')}),bi=entryBankIdentity({bank:b[0]||'',accountType:detectAccountTypeFromText(b[0]||'')});const ae=ai.key===wanted.key?0:1,be=bi.key===wanted.key?0:1;if(ae!==be)return ae-be;return String(b[0]||'').length-String(a[0]||'').length})[0]||null}
function profileReqForBank(bank){const reqs=Object.values(loadReqs()||{});const carrier=(bank&&typeof bank==='object')?bank:{bank};const wanted=entryBankIdentity(carrier);const explicit=!!(carrier.accountType&&['personal','business'].includes(normalizeAccountType(carrier.accountType)));const matches=reqs.filter(r=>{const rb=r&&r.bank||'';if(!rb)return false;const ri=entryBankIdentity(r);if(ri.family!==wanted.family)return false;if(explicit||wanted.typeExplicit)return ri.type===wanted.type;return true});return matches.sort((a,b)=>{const ai=entryBankIdentity(a),bi=entryBankIdentity(b);const ae=ai.key===wanted.key?0:1,be=bi.key===wanted.key?0:1;if(ae!==be)return ae-be;return String(b.bank||'').length-String(a.bank||'').length})[0]||null}
function profilePhoneForBank(bank){const wanted=bankIdentity(bank);const rows=getPhoneBook().filter(r=>{const rb=r&&r.bank||'';if(!rb)return false;const ri=bankIdentity(rb);if(ri.family!==wanted.family)return false;if(wanted.typeExplicit)return ri.type===wanted.type;return true});return rows.sort((a,b)=>{const ai=bankIdentity(a.bank||''),bi=bankIdentity(b.bank||'');const ae=ai.key===wanted.key?0:1,be=bi.key===wanted.key?0:1;if(ae!==be)return ae-be;return String(b.bank||'').length-String(a.bank||'').length})[0]||null}
function profileMethodFailed(text){return /fail|failed|did not|didn't|didnt|not work|unreliable|rejected|declined|mixed|no longer/i.test(String(text||''))}
function buildProfileGroups(){const map=new Map();const ensure=(bank)=>{const key=bankKey(bank||'Unknown Bank');if(!map.has(key))map.set(key,{key,bank:bank||'Unknown Bank',entries:[],user:[],community:[],rule:null,req:null,phone:null});const cur=map.get(key);if((cur.bank||'').length<(bank||'').length)cur.bank=bank;return cur};entries.forEach(e=>{if(e&&e.bank&&e.opened)ensure(e.bank).entries.push(e)});const getGroup=bank=>map.get(bankKey(bank||''))||null;loadUserDatapoints().forEach(item=>{const g=item&&item.bank?getGroup(item.bank):null;if(g)g.user.push(item)});getCommunityDatapoints().forEach(item=>{const g=item&&item.bank?getGroup(item.bank):null;if(g)g.community.push(item)});RULES.forEach(row=>{const g=getGroup(row&&row[0]);if(g&&(!g.rule||String(row[0]||'').length>String(g.rule?.[0]||'').length))g.rule=row});Object.values(loadReqs()||{}).forEach(r=>{const g=r&&r.bank?getGroup(r.bank):null;if(g&&(!g.req||String(r.bank||'').length>String(g.req?.bank||'').length))g.req=r});getPhoneBook().forEach(r=>{const g=r&&r.bank?getGroup(r.bank):null;if(g&&(!g.phone||String(r.bank||'').length>String(g.phone?.bank||'').length))g.phone=r});return Array.from(map.values()).map(g=>{g.entries=g.entries.sort((a,b)=>profileTimelineDate(b).localeCompare(profileTimelineDate(a)));g.activeEntry=g.entries.find(e=>e&&e.bank&&!e.closed)||null;g.cooldownEntry=g.entries.find(e=>['WAITING TO CHURN!','TIME TO CHURN!'].includes(status(e)))||null;g.rule=g.rule||profileRuleForBank(g.bank);g.req=g.req||profileReqForBank(g.bank);g.phone=g.phone||profilePhoneForBank(g.bank);g.completedEntries=g.entries.filter(e=>taxReady(e));g.receivedEntries=g.entries.filter(e=>isEarnedBonus(e));g.lifetime=g.completedEntries.reduce((s,e)=>s+(e.bonus||0),0);g.currentStatus=g.activeEntry?status(g.activeEntry):(g.cooldownEntry?status(g.cooldownEntry):(g.completedEntries.length?'ARCHIVED':'NO HISTORY'));g.nextReopen=g.cooldownEntry?nextReopen(g.cooldownEntry):'';g.confirmedWorked=g.user.filter(x=>x.confirmedByUser&&x.outcome==='worked');g.confirmedFailed=g.user.filter(x=>x.confirmedByUser&&x.outcome==='failed');g.communityWarnings=g.community.filter(x=>x.outcome!=='worked');g.communityHelpful=g.community.filter(x=>x.outcome==='worked');g.activeCount=g.entries.filter(e=>e&&e.bank&&!e.closed).length;return g}).sort((a,b)=>{const aPri=a.activeCount?0:(a.cooldownEntry?1:2);const bPri=b.activeCount?0:(b.cooldownEntry?1:2);return aPri-bPri||b.lifetime-a.lifetime||b.completedEntries.length-a.completedEntries.length||a.bank.localeCompare(b.bank)})}
function profileHeadline(group){if(group.activeEntry){const st=status(group.activeEntry);if(st==='WORKING')return 'Currently being worked.';if(st==='SAFE TO CLOSE')return 'Safe to close now.';if(st==='3-DAY BUFFER')return 'Inside close buffer.';if(st==='CUSTOM TIMER')return 'Set a reminder or deadline running.'}if(group.cooldownEntry){const st=status(group.cooldownEntry);if(st==='TIME TO CHURN!')return 'Ready to churn again now.';if(st==='WAITING TO CHURN!'){const dl=daysLeft(group.cooldownEntry);return (dl!==null?dl+' days left':'Cooling down')+' until next churn.'}}return group.completedEntries.length?'No active promo right now.':'No tracked history yet.'}
function profileRequirements(group){const src=[group.req||{},group.activeEntry||{},group.cooldownEntry||{}];const pick=(...keys)=>{for(const obj of src){for(const key of keys){const v=obj&&obj[key];if(v!==undefined&&v!==null&&v!=='')return v}}return''};const rows=[];const push=(label,value)=>{if(value!==undefined&&value!==null&&String(value).trim()!=='')rows.push([label,String(value)])};push('Promo code',pick('promoCodeText','promoCode'));push('Monthly fee',pick('monthlyFeeYNText','monthlyFee'));push('Avoid fee',pick('avoidMonthlyFeeText','feeWaiver'));push('How to complete',pick('completeBonusText'));push('Required days',pick('requiredDaysText')||((pick('reqDays')&&Number(pick('reqDays'))>0)?(pick('reqDays')+' days'):''));push('Expiration',pick('expirationDateText','openWindow','openBy'));let eligibility=pick('eligibilityText');if(!eligibility&&group.rule)eligibility=group.rule[1]+' churn rule';push('Eligibility',eligibility);let early=pick('earlyTerminationFeeText');if(!early&&group.rule&&group.rule[5])early=group.rule[5];else if(!early&&pick('earlyCloseFee'))early=fM(parseInt(pick('earlyCloseFee'))||0);push('Early close',early);if(group.rule){push('Rule notes',group.rule[7]||'');push('MO availability',group.rule[4]?'Available in MO':'');}return rows.filter(r=>r[1])}
function profileStatusChip(group){const st=group.currentStatus;if(st==='TIME TO CHURN!')return '<span class="pf-chip red">Ready to churn</span>';if(st==='WAITING TO CHURN!')return '<span class="pf-chip amber">Cooling down</span>';if(st==='SAFE TO CLOSE')return '<span class="pf-chip green">Safe to close</span>';if(st==='3-DAY BUFFER')return '<span class="pf-chip amber">Close buffer</span>';if(st==='CUSTOM TIMER')return '<span class="pf-chip amber">Countdown active</span>';if(st==='WORKING')return '<span class="pf-chip blue">Working</span>';if(st==='ARCHIVED')return '<span class="pf-chip gray">Archived</span>';return '<span class="pf-chip gray">No history</span>'}
function hasDirectDepositRequirement(e){
 try{return (window.BTEligibilityGate?.normalizedRules?.(e)||[]).some(r=>r.kind==='direct-deposit')||/direct[ -]?deposits?|\bpayroll\b|\bq?dd\b/i.test([e?.completeBonusText,...(e?.customTimers||[]).map(t=>t.text),...(e?.checklist||[]).map(t=>t.text)].join(' '))}catch{return false}
}
function dpCycleProduct(e){const name=String(e?.financialRules?.accounts?.find(a=>a.role==='primary')?.label||e?.productName||e?.accountName||'').trim(),type=entryProductType(e);return name||(type!=='unknown'?accountProductLabel(type)+' (category)':'')}
function savedCycleDepositExperiences(e,rows){
 if(!e?.opened||!e.closed||!e.bonusRecd||!bonusPaymentLedgerValid(e)||!bonusPaidAmount(e)||e.bonusRecd>e.closed)return [];
 const existing=new Set(rows.map(x=>x.id)),identity=entryBankIdentity(e),product=dpCycleProduct(e);
 return depositLedgerRows(e).filter(x=>x.purpose!=='balance-funding'&&x.bankConfirmed===true&&x.method&&x.date>=e.opened&&x.date<=e.bonusRecd&&dpValidDate(x.confirmedAt)&&x.confirmedAt<=td()).map(x=>{
  const id='cycle-deposit:'+e.id+':'+e.opened+':'+x.id;
  if(existing.has(id))return null;
  return normalizeUserDatapoint({id,bank:e.bank,entryId:e.id,cycleOpened:e.opened,closedCycleDate:e.closed,accountType:e.accountType|| (identity.type==='B'?'business':'personal'),product,method:x.method,outcome:'worked',confirmedByUser:true,confirmedAt:x.confirmedAt,lastConfirmedAt:x.confirmedAt,eventDate:x.confirmedAt,depositDate:x.date,depositAmount:x.amountCents/100,bonusReceivedDate:e.bonusRecd,evidenceStage:'closed-ledger',sourceDepositId:x.id,note:x.note||'',createdAt:td(),updatedAt:td()});
 }).filter(Boolean);
}
function priorDepositMethods(e){
 const product=dpCycleProduct(e);if(!product)return [];
 const key=datapointBankKey(e), rows=loadUserDatapoints().filter(x=>x.confirmedByUser&&x.product===product&&datapointBankKey(x)===key&&x.cycleOpened&&x.cycleOpened!==e.opened);
 return [...new Set(rows.filter(x=>x.outcome==='worked'&&!rows.some(y=>y.outcome==='failed'&&y.method.toLowerCase()===x.method.toLowerCase())).map(x=>x.method))].slice(0,6);
}
function choosePriorDepositMethod(method){
 if(!depositPrompt)return;depositRecordChanged('method',method);depositPrompt.bankConfirmed=false;depositPrompt.reconfirmed=false;R();
}
function priorDepositMethodsMarkup(p){
 const e=entries.find(x=>x.id===p.entryId);if(!e||p.fundingId||p.recordId)return '';
 const methods=priorDepositMethods(e);if(!methods.length)return '';
 return '<div class="dp-prior-methods"><b>Previously counted for this product or saved category</b><small>Historical results only. Confirm this new deposit separately.</small>'+methods.map(m=>'<button type="button" onclick="choosePriorDepositMethod('+profileSectionAttr(JSON.stringify(m))+')">'+esc(m)+'</button>').join('')+'</div>';
}
function reviewCycleExperience(entryId,stage){
 const e=entries.find(x=>x.id===entryId);if(!e)return;
 const identity=entryBankIdentity(e);
 // Completing a checklist or receiving a bonus does not identify which
 // deposit qualified. Start a fresh report; edit saved reports explicitly.
 dpEditor={type:'user',mode:'new',id:'',
 bank:e.bank,accountType:identity.type==='B'?'business':'personal',entryId:e.id,cycleOpened:e.opened||'',
 product:dpCycleProduct(e),bonusAmount:bonusPaidAmount(e)||e.bonus||0,bonusReceivedDate:e.bonusRecd||'',requirementConfirmedDate:e.reqMet||'',method:'',
 note:'',eventDate:'',outcome:'',depositAmount:'',
 confirmedByUser:false,evidenceStage:stage,originalFingerprint:''};R();
}
function openTaskDatapoints(entryId){
 const e=entries.find(x=>x.id===entryId);if(!e)return;
 const identity=entryBankIdentity(e);
 dpTaskBankKey=datapointBankKey(e);dpTaskEntryId=e.id;dpExpandedBankKey=dpTaskBankKey;dpSearch='';
 dpFilters={view:'all',scope:'all',result:'all',type:'all',source:'all',dated:'all'};
 dpFiltersOpen=false;window.bt366GroupData=false;tab='tips';R();
 setTimeout(()=>{const sc=document.querySelector('.scroll');if(sc)sc.scrollTop=0},0);
}
function goToBankDatapoints(bankEnc){const bank=decodeURIComponent(bankEnc||'');if(!bank)return;dpTaskBankKey='';dpTaskEntryId='';dpExpandedBankKey=datapointBankKey(bank);dpSearch='';tab='tips';R();setTimeout(()=>{const sc=document.querySelector('.scroll');if(sc)sc.scrollTop=0},0)}
function renderProfileDetail(group){
  if(!group)return '<div class="empty"><div class="em">🏦</div><p>Bank profile not found.</p></div>';
  const totalAttempts=group.entries.length;
  const lifetime=fM(group.lifetime||0);
  const churns=group.completedEntries.length;
  const active=group.activeCount;
  const methods=group.confirmedWorked.length;
  const phone=group.phone;
  const reqRows=profileRequirements(group);
  const intelligence=profileIntelligence(group);
  const events=getProfileEventsForBank(group.bank).slice(0,10);
  const typeLabel=group.activeEntry?entryTypeLabel(group.activeEntry.bank):entryTypeLabel(group.bank);
  const phoneText=(phone&&(phone.personal||phone.business))
    ? `${phone.personal?('Personal: '+phone.personal):''}${phone.personal&&phone.business?'\n':''}${phone.business?('Business: '+phone.business):''}`
    : '';
  const phoneCard=(phone&&(phone.personal||phone.business))
    ? `<div class="pf-kv-row"><div class="pf-k">Phone</div><div class="pf-v">${esc(phoneText)}</div></div>`
    : '';
  const nextReopenCard=(group.cooldownEntry&&group.nextReopen)
    ? `<div class="pf-kv-row"><div class="pf-k">Next Reopen</div><div class="pf-v">${esc(fD(group.nextReopen))}</div></div>`
    : '';
  const lastMethodCard=(group.activeEntry&&group.activeEntry.dataPoint)
    ? `<div class="pf-kv-row"><div class="pf-k">Last Saved Method</div><div class="pf-v">${esc(group.activeEntry.dataPoint)}</div></div>`
    : '';
  const callNum=(phone&&(phone.personal||phone.business))
    ? ((group.activeEntry&&findPhone(group.activeEntry.bank,group.activeEntry.id))||(phone.personal||phone.business))
    : '';
  return `
    <div class="pf-shell">
      <div class="pf-topbar">
        <div class="ph-actions" style="margin:0">
          <button class="pf-back" onclick="closeActiveProfile()">← Back to banks</button>
          <button class="ph-mini ph-save" onclick="renameProfileBank('${group.key}','${encodeURIComponent(group.bank)}')">Edit bank name</button>
        </div>
        ${profileStatusChip(group)}
      </div>

      <div class="pf-hero">
        <div class="pf-hero-top">
          ${bankLogo(group.bank)}
          <div class="pf-hero-copy">
            <div class="pf-kicker">Bank profile</div>
            <div class="pf-title">${esc(group.bank)}</div>
            <div class="pf-note">${esc(profileHeadline(group))}</div>
          </div>
          <div class="pf-hero-badge">${lifetime}</div>
        </div>
        <div class="pf-grid">
          <div class="pf-stat"><div class="n">${churns}</div><div class="l">Bonuses</div></div>
          <div class="pf-stat"><div class="n">${active}</div><div class="l">Open entries</div></div>
          <div class="pf-stat"><div class="n">${totalAttempts}</div><div class="l">Tracked attempts</div></div>
          <div class="pf-stat"><div class="n">${methods}</div><div class="l">Confirmed methods</div></div>
        </div>
      </div>

      <div class="pf-sec">
        <div class="pf-sec-h"><div class="pf-sec-t">Bank Intelligence</div></div>
        <div class="pf-kv">
          <div class="pf-kv-row"><div class="pf-k">Best Method</div><div class="pf-v">${esc(intelligence.bestMethod||'Not enough evidence')}</div></div>
          <div class="pf-kv-row"><div class="pf-k">Avg Open → Bonus</div><div class="pf-v">${intelligence.avgToReceive!==null?esc(intelligence.avgToReceive+' days'):'—'}</div></div>
          <div class="pf-kv-row"><div class="pf-k">Avg Bonus → Close</div><div class="pf-v">${intelligence.avgReceiveToClose!==null?esc(intelligence.avgReceiveToClose+' days'):'—'}</div></div>
          <div class="pf-kv-row"><div class="pf-k">Last Churn Rule Used</div><div class="pf-v">${esc(intelligence.lastChurn?({1:'1 Year',2:'2 Years',3:'3 Years',180:'180D'}[intelligence.lastChurn]||intelligence.lastChurn):'—')}</div></div>
          <div class="pf-kv-row"><div class="pf-k">Last Receive Bonus</div><div class="pf-v">${intelligence.lastReceived?.bonusRecd?esc(fD(intelligence.lastReceived.bonusRecd)):'—'}</div></div>
          <div class="pf-kv-row"><div class="pf-k">Last Account Close Date</div><div class="pf-v">${intelligence.lastEntry?.closed?esc(fD(intelligence.lastEntry.closed)):'—'}</div></div>
          <div class="pf-kv-row"><div class="pf-k">Days Remaining To Churn Again</div><div class="pf-v">${intelligence.lastEntry?.closed?esc(String(daysLeft(intelligence.lastEntry)??'—')):'—'}</div></div>
        </div>
      </div>

      <div class="pf-sec">
        <div class="pf-sec-h"><div class="pf-sec-t">Timeline</div></div>
        ${events.length?`<div class="pf-history">${events.map(ev=>`<div class="pf-history-card"><div class="pf-history-top"><div><div class="pf-name">${esc(ev.label||ev.type)}</div><div class="pf-history-id">${esc(ev.entryId)}</div></div><div class="pf-history-bonus">${esc(fD(ev.date))}</div></div><div class="ph-actions"><button class="ph-mini ph-save" onclick="openEdit('${ev.entryId}')">Edit entry</button><button class="ph-mini ph-del" onclick="clearProfileMilestone('${ev.entryId}','${ev.type}')">Clear this</button></div></div>`).join('')}</div>`:'<div class="pf-empty">Saved account dates appear here.</div>'}
      </div>

      <div class="pf-sec">
        <div class="pf-sec-h"><div class="pf-sec-t">Overview</div></div>
        <div class="pf-kv">
          <div class="pf-kv-row"><div class="pf-k">Bank Type</div><div class="pf-v">${esc(typeLabel)}</div></div>
          ${nextReopenCard}
          ${lastMethodCard}
          ${phoneCard}
        </div>
        <div class="pf-actions">
          ${group.activeEntry?`<button class="ph-mini ph-save" onclick="openEdit('${group.activeEntry.id}')">Open active entry</button>`:''}
          ${callNum?`<a class="pf-link" href="tel:${esc(callNum)}">Call bank</a>`:''}
          <button class="ph-mini ph-reset" onclick="goToBankDatapoints('${encodeURIComponent(group.bank)}')">Open datapoints</button>
          <button class="ph-mini ph-save" onclick="renameProfileBank('${group.key}','${encodeURIComponent(group.bank)}')">Rename bank</button>
        </div>
      </div>

      <div class="pf-sec">
        <div class="pf-sec-h">
          <div class="pf-sec-t">Methods That Worked</div>
          <div class="ph-actions" style="margin:0"><button class="ph-mini ph-save" onclick="addUserDPForBank('${encodeURIComponent(group.bank)}')">Add confirmed</button></div>
        </div>
        ${group.confirmedWorked.length
          ? `<div class="pf-history">${group.confirmedWorked.map(x=>`<div class="pf-history-card"><div class="pf-history-top"><div><div class="pf-name">${esc(x.method)}</div><div class="pf-history-id">Confirmed user datapoint</div></div><span class="tag b">Worked</span></div><div class="pf-item-note">${esc(x.note||'No notes.')}</div><div class="ph-help" style="margin-top:6px">Confirmed ${esc(fD(x.confirmedAt||x.eventDate))}</div><div class="ph-actions"><button class="ph-mini ph-save" onclick="openUserDPEditor('${x.id}')">Edit</button><button class="ph-mini ph-del" onclick="deleteUserDP('${x.id}')">Remove</button></div></div>`).join('')}</div>`
          : '<div class="pf-empty">No confirmed methods saved.</div>'}
      </div>

      <div class="pf-sec">
        <div class="pf-sec-h"><div class="pf-sec-t">Failed / Caution Methods</div></div>
        ${group.confirmedFailed.length||group.communityWarnings.length
          ? `<div class="pf-history">${group.confirmedFailed.map(x=>`<div class="pf-history-card"><div class="pf-history-top"><div><div class="pf-name">${esc(x.method)}</div><div class="pf-history-id">Unsuccessful method</div></div><span class="tag n">Caution</span></div><div class="pf-item-note">${esc(x.note||'No notes.')}</div><div class="ph-actions"><button class="ph-mini ph-save" onclick="openUserDPEditor('${x.id}')">Edit</button><button class="ph-mini ph-del" onclick="deleteUserDP('${x.id}')">Remove</button></div></div>`).join('')}${group.communityWarnings.map(renderCommunityReport).join('')}</div>`
          : '<div class="pf-empty">No unsuccessful methods or caution reports saved.</div>'}
      </div>

      <div class="pf-sec">
        <div class="pf-sec-h">
          <div class="pf-sec-t">Saved Requirements</div>
          <div class="ph-actions" style="margin:0"><button class="ph-mini ph-save" onclick="openProfileReqEditor('${encodeURIComponent(group.bank)}')">Edit</button>${reqRows.length?`<button class="ph-mini ph-del" onclick="clearProfileRequirements('${encodeURIComponent(group.bank)}')">Clear</button>`:''}</div>
        </div>
        ${reqRows.length
          ? `<div class="pf-kv">${reqRows.map(([k,v])=>`<div class="pf-kv-row"><div class="pf-k">${esc(k)}</div><div class="pf-v">${esc(v)}</div></div>`).join('')}</div>`
          : '<div class="pf-empty">No saved requirements yet. Analyze terms or update a tracker entry to build this section.</div>'}
      </div>

      <div class="pf-sec">
        <div class="pf-sec-h">
          <div class="pf-sec-t">Community Notes</div>
          <div class="ph-actions" style="margin:0"><button class="ph-mini ph-save" onclick="addCommunityDPForBank('${encodeURIComponent(group.bank)}')">Add community</button></div>
        </div>
        ${group.communityHelpful.length
          ? `<div class="pf-history">${group.communityHelpful.map(renderCommunityReport).join('')}</div>`
          : '<div class="pf-empty">No community reports saved.</div>'}
      </div>

      <div class="pf-sec">
        <div class="pf-sec-h"><div class="pf-sec-t">Close / Reopen History</div></div>
        ${group.entries.length
          ? `<div class="pf-history">${group.entries.map(e=>{const reopen=nextReopen(e);const meta=[];if(e.opened)meta.push('Opened '+fD(e.opened));if(e.bonusRecd)meta.push('Bonus '+fD(e.bonusRecd));if(e.closed)meta.push('Closed '+fD(e.closed));if(reopen)meta.push('Reopen '+fD(reopen));return `<div class="pf-history-card"><div class="pf-history-top"><div><div class="pf-name">${esc(getEntryDisplayId(e)||group.bank)}</div><div class="pf-history-id">${esc(status(e)||'Saved')}</div></div><div class="pf-history-bonus">${(e.bonus||0)?fM(e.bonus):'—'}</div></div><div class="pf-history-meta">${meta.map(m=>`<span class="pf-mini">${esc(m)}</span>`).join('')}</div>${e.dataPoint?`<div class="pf-item-note">Method: ${esc(e.dataPoint)}</div>`:''}${e.notes?`<div class="pf-item-note">${esc(String(e.notes).slice(0,180))}${String(e.notes).length>180?'…':''}</div>`:''}<div class="ph-actions"><button class="ph-mini ph-save" onclick="openEdit('${e.id}')">Edit</button><button class="ph-mini ph-del" onclick="delEntry('${e.id}')">Delete</button></div></div>`}).join('')}</div>`
          : '<div class="pf-empty">No account history saved.</div>'}
      </div>

      <div class="pf-danger">
        <div class="ttl">Danger Zone</div>
        <div class="sub">Reset preserves community reference data. Delete removes the entire bank profile and its records.</div>
        <div class="ph-actions">
          <button class="ph-mini ph-del" onclick="resetBankProfile('${group.key}','${encodeURIComponent(group.bank)}')">Reset Bank</button>
          <button class="ph-mini ph-del" onclick="deleteProfileBank('${group.key}','${encodeURIComponent(group.bank)}')">Delete bank profile</button>
        </div>
      </div>
    </div>`;
}
function rProfiles(){
  const groups=buildProfileGroups();
  if(activeProfileKey){
    const group=groups.find(g=>g.key===activeProfileKey);
    return renderProfileDetail(group);
  }
  const q=(profileSearch||'').toLowerCase().trim();
  const filtered=q?groups.filter(g=>g.bank.toLowerCase().includes(q)||g.confirmedWorked.some(x=>(x.method||'').toLowerCase().includes(q))||g.community.some(x=>(x.method||'').toLowerCase().includes(q)||(x.result||'').toLowerCase().includes(q))):groups;
  const totalLifetime=groups.reduce((s,g)=>s+(g.lifetime||0),0);
  let h='<div class="pf-shell">';
  h+='<div class="pf-summary"><div class="ttl">Bank Profiles</div><div class="sub">This replaces the old rules view with a true bank brain. Open one bank to see lifetime earnings, past churns, methods that worked, failed/caution methods, saved requirements, community notes, and close/reopen history.</div></div>';
  h+='<input class="sinput" placeholder="Search bank or method..." value="'+esc(profileSearch)+'" oninput="profileSearch=this.value;R()">';
  h+='<div class="pf-card"><div class="rcard-row"><div class="nm">Coverage</div><div class="ph2">'+filtered.length+' banks</div></div><div class="sub" style="margin-top:4px">'+fM(totalLifetime)+' Lifetime Bonuses across '+groups.reduce((s,g)=>s+g.completedEntries.length,0)+' bonuses.</div></div>';
  if(!filtered.length){
    h+='<div class="empty"><div class="em">🏦</div><p>No bank profiles matched your search.</p></div>';
  }else{
    filtered.forEach(g=>{
      const next=g.cooldownEntry&&g.nextReopen?('Next reopen '+fD(g.nextReopen)):(g.activeEntry?profileHeadline(g):'No active promo');
      h+=`<div class="pf-card clickable" onclick="openBankProfileFromKey('${g.key}')"><div class="pf-head">${bankLogo(g.bank,true)}<div class="pf-info"><div class="pf-name">${esc(g.bank)}</div><div class="pf-sub">${esc(next)}</div><div class="pf-meta">${profileStatusChip(g)}<span class="pf-chip blue">${fM(g.lifetime||0)} Lifetime Bonuses</span><span class="pf-chip green">${g.completedEntries.length} bonuses</span>${g.confirmedWorked.length?`<span class="pf-chip gray">${g.confirmedWorked.length} methods</span>`:''}</div></div><button class="pf-open" onclick="event.stopPropagation();openBankProfileFromKey('${g.key}')">Open</button></div></div>`;
    });
  }
  h+='</div>';
  return h;
}

function isRealDateString(d){if(!d)return true;const p=isoParts(d);if(!p)return false;const dt=new Date(Date.UTC(p.y,p.m-1,p.d));return dt.getUTCFullYear()===p.y&&dt.getUTCMonth()===p.m-1&&dt.getUTCDate()===p.d}
function healthAdd(list,severity,title,msg,entryId){list.push({severity,title,msg,entryId})}
function getDataHealthIssues(){
  const issues=[];
  const seenIds={};
  entries.forEach(e=>{if(e&&e.id){const k=String(e.id);if(!seenIds[k])seenIds[k]=[];seenIds[k].push(e)}});
  Object.entries(seenIds).forEach(([id,rows])=>{if(rows.length>1)healthAdd(issues,'red','Duplicate record ID',`${id} is used by ${rows.length} entries: ${rows.map(x=>x.bank).join(', ')}.`,rows[0].id)});
  const activeByBank={};
  entries.forEach(e=>{if(!e||!e.bank)return;const key=entryBankKey(e);if(!e.closed){if(!activeByBank[key])activeByBank[key]=[];activeByBank[key].push(e)}});
  Object.values(activeByBank).forEach(rows=>{if(rows.length>1)healthAdd(issues,'amber','Multiple active entries for same bank',`${rows.map(x=>x.bank).join(', ')} are open at the same time. This may be okay, but review for duplicates.`,rows[0].id)});
  const dateFields=[['opened','Opened'],['closed','Closed'],['bonusRecd','Bonus received'],['reqMet','Requirement met']];
  entries.forEach(e=>{
    if(!e||!e.bank)return;
    dateFields.forEach(([key,label])=>{const val=e[key];if(val&&!isRealDateString(val))healthAdd(issues,'red','Invalid date',`${e.bank}: ${label} date is not valid (${val}).`,e.id);else if(val&&dB(td(),val)>0)healthAdd(issues,'amber','Future date check',`${e.bank}: ${label} is in the future (${fD(val)}).`,e.id)});
    if(e.opened&&e.closed&&dB(e.opened,e.closed)<0)healthAdd(issues,'red','Closed before opened',`${e.bank}: Closed date is before opened date.`,e.id);
    if(e.opened&&e.bonusRecd&&dB(e.opened,e.bonusRecd)<0)healthAdd(issues,'amber','Bonus received before opened',`${e.bank}: Bonus received date is before opened date.`,e.id);
    if(e.reqMet&&e.bonusRecd&&dB(e.reqMet,e.bonusRecd)<0)healthAdd(issues,'red','Lifecycle date order',`${e.bank}: Requirement met date is after bonus received date.`,e.id);
    if(e.closed&&isFutureDate(e.closed))healthAdd(issues,'red','Future closed date',`${e.bank}: Closed date is in the future. Clear it unless the bank is already closed.`,e.id);
    if(e.bonusRecd&&!e.reqMet)healthAdd(issues,'amber','Missing requirement met date',`${e.bank}: Bonus is received but Requirement Met date is blank.`,e.id);
    const stale=staleLifecycleTimers(e);
    if(stale.length)healthAdd(issues,'amber','Stale lifecycle timer',`${e.bank}: ${stale.length} old funding/requirement/payout timer(s) are no longer controlling status because the lifecycle moved forward.`,e.id);
    if(!['personal','business'].includes(normalizeAccountType(e.accountType)))healthAdd(issues,'amber','Missing account type',`${e.bank}: Account type was missing and should be set to Personal or Business.`,e.id);
    if(e.closed&&!e.churn&&!isNonRepeatableEntry(e))healthAdd(issues,'red','Missing churn rule',`${e.bank}: Closed entry has no churn rule, so the reopen countdown cannot be trusted.`,e.id);
    if(e.closed&&(e.bonus||0)>0&&!e.bonusRecd)healthAdd(issues,'red','Tax-ready data missing',`${e.bank}: Closed with a bonus amount but missing Bonus Received date.`,e.id);
    if(e.closed&&e.bonusRecd&&!(e.bonus>0))healthAdd(issues,'amber','Closed with $0 bonus',`${e.bank}: Closed and has a received date, but bonus amount is $0.`,e.id);
    if(!e.opened&&!e.closed)healthAdd(issues,'blue','Draft entry',`${e.bank}: Missing opened date. It will stay as a draft until opened date is added.`,e.id);
    if(!e.closed&&!e.bonusRecd&&e.opened&&e.reqDays>0&&daysToDeadline(e)<0)healthAdd(issues,'red','Requirement deadline passed',`${e.bank}: Requirement deadline appears overdue by ${Math.abs(daysToDeadline(e))} day(s).`,e.id);
    if(!e.closed&&e.bonusRecd&&!(e.minHoldDays>0)&&!e.feeChecked)healthAdd(issues,'amber','Review close timing',`${e.bank}: Bonus received. Use Record closure only after the account is actually closed.`,e.id);
    if(!e.closed&&(e.bonus||0)>0&&!e.churn&&!isNonRepeatableEntry(e))healthAdd(issues,'amber','Missing churn rule',`${e.bank}: Bonus amount is set but churn rule is blank.`,e.id);
  });
  const rank={red:0,amber:1,blue:2};
  return issues.sort((a,b)=>(rank[a.severity]-rank[b.severity])||(a.title||'').localeCompare(b.title||''));
}
// Reconciliation is deliberately a read-only projection of account records and
// retained cycles, not a financial rule engine or a repair/migration. An
// intentional different product, audience or offer vintage must remain distinct.
function recordReconciliationIssues(rows=entries,today=td()){
  const records=(Array.isArray(rows)?rows:[]).filter(e=>e&&typeof e==='object'&&e.bank);
  const issues=[],idGroups=new Map(),openGroups=new Map(),receiptGroups=new Map(),policyGroups=new Map();
  const add=(priority,kind,title,detail,owners,cycle=null)=>issues.push({priority,kind,title,detail,owners:[...new Set(owners)],cycle});
  const insert=(map,key,value)=>{if(!map.has(key))map.set(key,[]);map.get(key).push(value)};
  const identity=e=>{
    const product=entryProductType(e),audience=normalizeAccountType(e.accountType),family=normalizeBankFamily(e.bank);
    return family&&['personal','business'].includes(audience)&&product!=='unknown'?JSON.stringify([family,audience,product]):'';
  };
  const dateFields=[['opened','Opening'],['closed','Closing'],['bonusRecd','Bonus payment'],['reqMet','Requirements completion'],['couponEnrollmentDate','Coupon enrollment'],['offerEnrollmentDate','Offer enrollment'],['bonusOfferReceived','Offer receipt'],['offerReceivedDate','Offer receipt']];
  const gate=window.BTEligibilityGate;
  function signature(v){
    // Equivalent month/year periods compare equal. Day counts are not rounded
    // to calendar months; evidence prose and rule ordering are not conflicts.
    const rules=[...new Set((v.rules||[]).map(r=>JSON.stringify([
      r.basis,r.period?.unit==='years'?r.period.value*12:r.period?.value,r.period?.unit==='years'?'months':r.period?.unit,
      r.anchorFallback||'',r.condition?.type||'',r.condition?.expected??null
    ])))].sort();
    return JSON.stringify([v.decision,!!v.currentCustomerExcluded,!!v.mustCloseBeforeReapply,rules]);
  }
  for(const owner of records){
    if(typeof owner.id==='string'&&owner.id.trim())insert(idGroups,owner.id,owner);
    else add(0,'identity','Account identity missing','Review the saved record with its original account information. No replacement ID is assigned.',[owner]);
    const key=identity(owner);
    const local=gate?.recorded?.(owner);
    if(key&&local?.ok)insert(policyGroups,key,{owner,stamp:eligibilityPolicyRecordedAt(owner),signature:signature(local)});
    // One owner may contain several legitimate historical account cycles. Only
    // compare separate top-level records for duplicate signals.
    savedAccountCycles(owner).forEach((cycle,index)=>{
      const past=index>0,context=past?'Prior cycle':'Current account';
      const cycleRef=past?{opened:archiveDateValid(cycle.opened)?cycle.opened:'',bonusRecd:archiveDateValid(cycle.bonusRecd)?cycle.bonusRecd:''}:null;
      const issue=(priority,kind,title,detail)=>add(priority,kind,title,context+': '+detail,[owner],cycleRef);
      const invalid=[],future=[];
      for(const [field,label] of dateFields){
        if(cycle[field]===undefined||cycle[field]===null||cycle[field]==='')continue;
        if(!archiveDateValid(cycle[field]))invalid.push(label);
        else if(cycle[field]>today)future.push(label);
      }
      if(invalid.length)issue(0,'invalid-date','Invalid saved date',[...new Set(invalid)].join(', ')+' — check the actual date.');
      if(future.length)issue(0,'future-date','Future milestone date',[...new Set(future)].join(', ')+' — confirm this already occurred, not an expected date.');
      const earlier=(a,b)=>archiveDateValid(cycle[a])&&archiveDateValid(cycle[b])&&cycle[a]<cycle[b];
      const sequence=[];
      if(earlier('closed','opened'))sequence.push('Closure precedes opening');
      if(earlier('bonusRecd','opened'))sequence.push('Bonus payment precedes opening');
      if(earlier('bonusRecd','reqMet'))sequence.push('Bonus payment precedes recorded requirements completion');
      if(sequence.length)issue(0,'date-order','Review date sequence',sequence.join('; ')+'. Compare the original records.');
      // Drafts intentionally omit an opening date. A later actual milestone is
      // positive evidence that an opening date is relevant.
      const missing=[],historical=[];
      if(!cycle.opened&&(cycle.closed||cycle.reqMet||cycle.bonusRecd))(cycle.closed?historical:missing).push('Opening date');
      if(cycle.closed&&Number(cycle.bonus)>0&&!cycle.bonusRecd&&!cycle.lifecycleReview?.closure)missing.push('Bonus payment date (only if paid)');
      for(const [stage,review] of Object.entries(cycle.lifecycleReview||{})){if(review?.mode==='exception'&&(stage!=='opening'||lifecycleOpeningIssues(cycle).length))issue(1,'lifecycle-exception','Lifecycle follow-up',stage+' — '+(review.issues?.[0]||'Review actual source facts')+'.');}
      if(!bonusPaymentLedgerValid(cycle))issue(0,'payment-ledger','Payment history needs review','The saved receipt history is inconsistent. Verify records before estimating taxes.');
      if(cycle.bonusRecd&&!cycle.reqMet)(cycle.closed?historical:missing).push('Requirements completion date (if applicable)');
      if(cycle.bonusRecd&&!(Number(cycle.bonus)>0))missing.push('Received bonus amount');
      if(missing.length)issue(1,'missing-milestone','Missing recorded information',missing.join(' · ')+'. Check bank records; do not guess.');
      if(historical.length)issue(2,'historical-gap','Optional historical information',historical.join(' · ')+'. Preserve the actual history if available. Any missing date needed by a current eligibility rule is flagged separately.');
      const cycleKey=identity(cycle);
      if(cycleKey&&archiveDateValid(cycle.opened)&&cycle.opened<=today)insert(openGroups,JSON.stringify([cycleKey,cycle.opened]),{owner,cycle});
      if(cycleKey&&archiveDateValid(cycle.bonusRecd)&&cycle.bonusRecd<=today&&Number.isFinite(Number(cycle.bonus))&&Number(cycle.bonus)>0)
        insert(receiptGroups,JSON.stringify([cycleKey,cycle.bonusRecd,Number(cycle.bonus)]),{owner,cycle});
    });
    if(owner.closed&&gate?.recorded){
      const policy=eligibilityPolicyEntry(owner),current=gate.recorded(policy);
      if(!current.ok){
        // The canonical legacy fallback is still valid where it can compute a
        // date. This review must not override it or suppress an offer.
        if(!window.btLegacyChurnFallbackDate?.(owner))add(1,'missing-rule','Repeat-bonus rule needs review','No complete recorded eligibility rule is available. Check the enrolled and current offer terms.',[owner]);
      }else if(current.decision==='repeatable'){
        const dates=gate.recordedEligibilityDates(policy,addD,addM);
        const need=dates.filter(r=>r.conditionState==='active'&&!archiveDateValid(r.anchorDate)).map(r=>gate.anchorLabel(r.basis));
        if(need.length)add(1,'missing-anchor','Eligibility start date needs review','Missing or invalid '+[...new Set(need)].join(', ')+' date. Review the actual milestone before relying on a countdown.',[owner]);
        if(dates.some(r=>r.conditionState==='unknown'))add(1,'missing-condition','Eligibility condition needs review','A recorded waiting rule depends on an account condition that has not been confirmed.',[owner]);
      }
    }
  }
  for(const group of idGroups.values())if(group.length>1)add(0,'duplicate-id','Duplicate record identity','Multiple saved accounts share the same ID. Back up your data and verify their histories before editing. No records were merged.',group);
  const seenMatches=new Set();
  const indices=new Map(records.map((e,i)=>[e,i]));
  for(const [groups,kind,reason] of [[openGroups,'possible-duplicate','Matching bank, account type, product category and opening date.'],[receiptGroups,'possible-duplicate-receipt','Matching bank, account type, product category, payment date and amount.']]){
    for(const group of groups.values()){
      const owners=[...new Set(group.map(x=>x.owner))];
      if(owners.length<2)continue;
      const same=owners.map(x=>indices.get(x)).sort((a,b)=>a-b).join('|');
      if(seenMatches.has(same))continue;
      seenMatches.add(same);
      add(1,kind,'Possible duplicate cycle',reason+' These may be legitimate separate records; compare their history before making changes.',owners);
    }
  }
  for(const group of policyGroups.values()){
    if(group.length<2)continue;
    // A changed promotion in a later cycle is normal. Only flag unresolved
    // ties at the latest recorded vintage; never override the canonical rule.
    const latest=group.map(x=>x.stamp).sort().at(-1);
    const tied=group.filter(x=>x.stamp===latest);
    if(new Set(tied.map(x=>x.signature)).size>1)add(1,'conflicting-rule','Conflicting saved eligibility rules','Saved rules of the same latest vintage disagree. Compare the correct product and current promotion; no eligibility calculation was changed.',tied.map(x=>x.owner));
  }
  return issues.sort((a,b)=>a.priority-b.priority||String(a.owners[0]?.bank||'').localeCompare(String(b.owners[0]?.bank||''))||a.kind.localeCompare(b.kind));
}
function healthSeverityLabel(s){return s==='red'?'Fix first':s==='amber'?'Review':'Info'}
function openHealthEntry(id){if(!id)return;tab='tracker';search='';expanded=id;R()}
function rHealth(){
  const issues=getDataHealthIssues();
  const red=issues.filter(x=>x.severity==='red').length;
  const amber=issues.filter(x=>x.severity==='amber').length;
  const blue=issues.filter(x=>x.severity==='blue').length;
  let h='<div class="health-shell">';
  h+='<div class="health-card '+(!issues.length?'health-ok':'')+'"><div class="health-top"><div><div class="health-title">'+(!issues.length?'Data Health: Clean':'Data Health Checker')+'</div><div class="health-sub">'+(!issues.length?'No major tracker issues found. Still export a backup before big edits.':'Review these items before tax export, account closing, or restore/import.')+'</div></div><button class="health-btn" onclick="requestBackupExport()">Backup</button></div></div>';
  h+='<div class="health-counts"><div class="health-stat"><div class="n" style="color:var(--red)">'+red+'</div><div class="l">Fix First</div></div><div class="health-stat"><div class="n" style="color:var(--amber)">'+amber+'</div><div class="l">Review</div></div><div class="health-stat"><div class="n" style="color:var(--accent)">'+blue+'</div><div class="l">Info</div></div></div>';
  if(!issues.length){h+='<div class="health-card health-ok"><div class="health-title">Everything looks good</div><div class="health-sub">Closed bonuses have the required tax fields, churn countdowns have rules, and no duplicate record IDs were detected.</div></div>'}
  else{h+='<div class="health-card"><div class="health-title">Issues Found</div><div class="health-sub">'+issues.length+' item(s) detected.</div></div>';issues.forEach((it,i)=>{h+='<div class="health-issue '+it.severity+'"><div class="health-top"><div><div class="health-issue-title">'+esc(it.title)+'</div><div class="health-issue-msg">'+esc(it.msg)+'</div></div><span class="pf-chip '+(it.severity==='red'?'red':it.severity==='amber'?'amber':'blue')+'">'+healthSeverityLabel(it.severity)+'</span></div>';if(it.entryId)h+='<div class="health-actions"><button class="health-btn" onclick="openHealthEntry(\''+esc(it.entryId)+'\')">Open entry</button></div>';h+='</div>'})}
  h+='</div>';
  return h;
}

function deepCopy(v){
  try{return JSON.parse(JSON.stringify(v))}
  catch{return v}
}
function undoStorageKeys(){return [DP_USER_KEY,DD_KEY,REQ_KEY,OFFER_HIST_KEY,PROFILE_EVT_KEY];}
function undoEqual(a,b){return JSON.stringify(a)===JSON.stringify(b);}
function undoConflict(){return Object.assign(new Error('Undo conflicts with newer records.'),{code:'UNDO_CONFLICT'});}
function reverseUndoValue(before,after,current,root=false){
  if(undoEqual(before,after)||undoEqual(before,current))return current;
  if(undoEqual(current,after))return before;
  const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
  if(root&&before===undefined){
    if(Array.isArray(after)&&Array.isArray(current))before=[];
    else if(object(after)&&object(current))before={};
  }
  if(object(before)&&object(after)&&object(current)){
    const out=Object.assign(Object.create(null),current);
    for(const key of new Set([...Object.keys(before),...Object.keys(after)])){
      const value=reverseUndoValue(before[key],after[key],current[key]);
      if(value===undefined)delete out[key];else out[key]=value;
    }
    return out;
  }
  const identified=rows=>Array.isArray(rows)&&rows.every(x=>object(x)&&typeof x.id==='string'&&x.id)&&new Set(rows.map(x=>x.id)).size===rows.length;
  if(identified(before)&&identified(after)&&identified(current)){
    const map=rows=>new Map(rows.map(x=>[x.id,x]));
    const a=map(before),b=map(after),c=map(current),out=[];
    for(const id of new Set([...c.keys(),...a.keys(),...b.keys()])){
      const value=reverseUndoValue(a.get(id),b.get(id),c.get(id));
      if(value!==undefined)out.push(value);
    }
    return out;
  }
  throw undoConflict();
}
function closeUndoSnapshot(entry){
  return {id:entry.id,bank:entry.bank||'',entry:deepCopy(entry),supportBefore:window.BTPersistence.capture(localStorage,undoStorageKeys())};
}
function sealCloseUndo(snapshot){
  return {...snapshot,afterEntry:deepCopy(entries.find(e=>e.id===snapshot.id)),supportAfter:window.BTPersistence.capture(localStorage,undoStorageKeys())};
}
function isFutureDate(d){
  return !!(d&&dB(td(),d)>0)
}
function closeRiskDate(e){
  return e&&e.opened&&e.minHoldDays>0?safeCloseDate(e):''
}
function closeRiskWarnings(e,closeDate){
  const w=[];
  if(!e)return w;
  const calendarHold=window.BTFinancialRules?.closeHoldInfo(e);
  if(calendarHold&&closeDate&&dB(closeDate,calendarHold.reviewOn)>0)w.push('Closing before the saved retention period and safety buffer ends can affect the bonus. Review on '+fD(calendarHold.reviewOn)+'.');
   if(!e.opened)w.push('Opened date is blank, so hold/churn history may be less reliable.');
  const safe=closeRiskDate(e);
  if(safe&&closeDate&&dB(closeDate,safe)>0){
    w.push('Close date is before the hold review date '+fD(safe)+'.');
  }
  if(e.bonusRecd&&closeDate&&dB(e.bonusRecd,closeDate)<0)w.push('Close date is before the bonus received date.');
  return w
}
function bonusReceiveWarnings(e,date){
  const w=[];
  if(!date)w.push('Bonus received date is blank.');
  if(date&&isFutureDate(date))w.push('Bonus received date is in the future.');
  if(e?.opened&&date&&dB(e.opened,date)<0)w.push('Bonus received date is before the opened date.');
  if(e?.closed&&date&&dB(date,e.closed)<0)w.push('Bonus received date is after the closed date.');
  return w
}
function closeActualWarnings(e,p){
  const actual=Number(p?.actualBonus||0);
  const projected={...(e||{}),bonusRecd:(actual>0?(p?.bonusDate||e?.bonusRecd||''):(e?.bonusRecd||'')),reqMet:(actual>0?(p?.reqDate||e?.reqMet||''):(e?.reqMet||'')),monthlyFeeChecked:!!p?.monthlyFeeChecked};
  const w=closeSafetyWarnings(e,p);
  closeRiskWarnings(projected,p?.closeDate).forEach(x=>w.push(x));
  if(isFutureDate(p?.closeDate))w.push('Close date is in the future. The app will still mark it closed using the picked date.');
  if(actual>0){
    if(!p.bonusDate)w.push('Bonus received date is blank.');
    if(p.bonusDate&&p.closeDate&&dB(p.bonusDate,p.closeDate)<0)w.push('Bonus received date is after the close date.');
    if(e?.opened&&p.bonusDate&&dB(e.opened,p.bonusDate)<0)w.push('Bonus received date is before the opened date.');
    if(p.reqDate&&p.bonusDate&&dB(p.reqDate,p.bonusDate)<0)w.push('Requirement met date is after the bonus received date.');
    if(e?.opened&&p.reqDate&&dB(e.opened,p.reqDate)<0)w.push('Requirement met date is before the opened date.');
  }
  closeReadiness(projected,p?.closeDate).warnings.forEach(x=>w.push(x));
  if(p&&p.monthlyFeeChecked===false)w.push('Monthly fee was not checked before close.');
  return Array.from(new Set(w.filter(Boolean)))
}
function closeSafetyWarnings(e,p){
  const w=[];
  if(!e)w.push('Original tracker entry was not found.');
  if(!p.closeDate)w.push('Close date is blank.');
  if(e?.opened&&p.closeDate&&dB(e.opened,p.closeDate)<0)w.push('Close date is before the opened date.');
  if(e?.closed)w.push('This entry already has a closed date.');
  if(e?.bonus&&Number(p.actualBonus||0)===0)w.push('Expected bonus is '+fM(e.bonus)+' but actual bonus is $0.');
  if((p.actualBonus||0)>0&&!e?.bank)w.push('Bank name is missing.');
  if((p.actualBonus||0)>0&&!p.closeDate)w.push('Bonus cannot be tax-ready without a close date.');
  if(e&&!churnEligibilityValidation(e)?.ok&&!isNonRepeatableEntry(e))w.push('No repeat-bonus waiting period is recorded, so the next review date is unavailable.');
  return w;
}


function closeRuleLooksLikeMonthlyFee(e){
  const txt=String([e?.closeRuleText,e?.earlyTerminationFeeText,e?.monthlyFeeYNText,e?.avoidMonthlyFeeText,e?.monthlyFeeAmountText,e?.monthlyFeeWaiverText].filter(Boolean).join(' '));
  return /(monthly account fee|monthly service fee|monthly maintenance fee|monthly fee|service charge|maintenance fee|average monthly balance|fee waived|waived with|avoid monthly|paper statement fee|statement fee)/i.test(txt)
}

function firstPositiveInt(){
  for(let i=0;i<arguments.length;i++){
    const v=parseInt(arguments[i],10);
    if(Number.isFinite(v)&&v>0)return v;
  }
  return 0
}
function closeHoldDisplayValue(e){
  const a=parseInt(e?.closeFeeCountdownDays,10);
  if(Number.isFinite(a)&&a>0)return String(a);
  const b=parseInt(e?.minHoldDays,10);
  if(Number.isFinite(b)&&b>0)return String(b);
  return ''
}
function closeHoldRelevantText(e){
  return String([
    e?.closeRuleText,
    e?.earlyTerminationFeeText,
    e?.notes,
    e?.dataPoint,
    e?.analyzedTC,
    e?.eligibilityText,
    e?.completeBonusText
  ].filter(Boolean).join(' ')).replace(/\s+/g,' ').trim()
}
function inferCloseHoldDaysFromEntry(e){
  // A termination-service-fee window is not a bonus-retention period.
  // Only explicit keep-open or bonus-forfeiture days can generate a hold.
  const source=String([e?.closeRuleText,e?.closeRuleSourceSentence,
    e?.completeBonusText,e?.earlyTerminationFeeText,e?.analyzedTC].filter(Boolean).join('\n'));
  const lines=source.split(/(?<=[.!?])\s+|\n+|;/).map(s=>s.trim()).filter(Boolean);
  const keepOpen=/(?:remain|keep|stay|maintain)[^.]{0,65}\bopen\b|\baccount\b[^.]{0,65}\bmust\b[^.]{0,45}\bopen\b/i;
  const forfeit=/(?:bonus|reward)[^.]{0,90}(?:forfeit|clawback|repay|reclaim|deduct|reverse|taken back)|(?:forfeit|clawback|repay|reclaim|deduct|reverse|taken back)[^.]{0,90}(?:bonus|reward)/i;
  for(const line of lines){
    if(/(?:not eligible|ineligible|prior bonus|previously received)/i.test(line)&&!forfeit.test(line))continue;
    const keep=keepOpen.test(line),clawback=forfeit.test(line);
    if(!keep&&!clawback)continue;
    const matched=keep
      ?line.match(/(?:remain|keep|stay|maintain)[^.]{0,95}\bopen\b[^0-9.]{0,55}(\d{1,3})\s*(?:calendar\s*)?days?\b/i)
       ||line.match(/(?:at least|for)\s*(\d{1,3})\s*(?:calendar\s*)?days?[^.]{0,65}(?:remain|keep|stay|maintain)[^.]{0,30}\bopen\b/i)
      :line.match(/(?:close|closed|closing|terminate)[^.]{0,80}(?:within|before|first|less than)[^0-9.]{0,25}(\d{1,3})\s*(?:calendar\s*)?days?/i);
    const n=matched?parseInt(matched[1],10)||0:0;
    if(n>0&&n<=730)return n;
  }
  return 0;
}
function repairManualCloseHoldFields(x){
  if(!x||typeof x!=='object')return x;
  let n=firstPositiveInt(x.minHoldDays,x.closeFeeCountdownDays);
  if(!n)n=inferCloseHoldDaysFromEntry(x);
  if(n>0&&n<=730){
    x.minHoldDays=n;
    x.closeFeeCountdownDays=String(n);
    if(!x.closeBufferDays)x.closeBufferDays=BUFFER_DAYS;
    if(!x.closeRuleBasis)x.closeRuleBasis='opened';
  }
  return x
}
function sanitizeCloseFieldsForEntry(x){
  if(!x||typeof x!=='object')return x;
  repairManualCloseHoldFields(x);
  const n=parseInt(x.minHoldDays||x.closeFeeCountdownDays||0,10)||0;
  const txt=String(x.closeRuleText||'');
  const hasCloseWording=/(close|closed|closing|remain open|keep[^.]{0,40}open|maintain[^.]{0,40}open|forfeit|clawback|good standing|restricted|default|early termination|early close|fee if closed)/i.test(txt+' '+closeHoldRelevantText(x));
  if(n&&(n>730||closeRuleLooksLikeMonthlyFee(x)&&!hasCloseWording)){
    x.minHoldDays=0;
    x.closeFeeCountdownDays='';
    if(closeRuleLooksLikeMonthlyFee(x))x.closeRuleText='';
    if(normalizeCloseRuleBasis(x.closeRuleBasis)==='opened')x.closeRuleBasis='bonus';
    x.closeBufferDays=x.closeBufferDays||BUFFER_DAYS;
  }
  if(n>0&&n<=730){
    x.minHoldDays=n;
    x.closeFeeCountdownDays=String(n);
  }
  return x
}
function normalizeLifecycleEntry(e){
  const x=(e&&typeof e==='object')?{...e}: {};
  x.bank=String(x.bank||'').trim();
  x.accountType=normalizeAccountType(x.accountType)||inferAccountTypeForEntry(x)||'personal';
  x.opened=x.opened||'';
  x.closed=x.closed||'';
  x.bonusRecd=x.bonusRecd||'';
  x.reqMet=x.reqMet||'';
  x.history=normalizeEntryHistoryList(x.history);
  x.analysis=(x.analysis&&typeof x.analysis==='object')?x.analysis:null;
  x.analyzerHistory=normalizeAnalyzerHistoryList(x.analyzerHistory);
  x.closeRuleBasis=normalizeCloseRuleBasis(x.closeRuleBasis||inferCloseRuleBasisFromText(x));
  const configuredBuffer=parseInt(x.closeBufferDays,10);
  const hadConfiguredBuffer=Object.prototype.hasOwnProperty.call(e||{},'closeBufferDays')&&Number.isFinite(configuredBuffer)&&configuredBuffer>=0;
  if(hadConfiguredBuffer)x.closeBufferDays=configuredBuffer;
  x.closeRuleText=String(x.closeRuleText||'').trim();
  x.closeRestrictionType=String(x.closeRestrictionType||x.analysis?.closeRestrictionType||'none').trim()||'none';
  repairManualCloseHoldFields(x);
  sanitizeCloseFieldsForEntry(x);
  applyKnownClosePolicy(x);
  if(knownClosePolicy(x))x.closeRuleSource='verified-bank-rule';
  else if(!x.closeRuleSource)x.closeRuleSource=x.closeRuleText?'saved-entry':'manual-review';
  x.monthlyFeeChecked=!!x.monthlyFeeChecked;
  try{
    const feeStruct=deriveMonthlyFeeStructure(x);
    x.monthlyFeeAmountText=x.monthlyFeeAmountText||feeStruct.monthlyFeeAmountText||'';
    x.monthlyFeeFrequency=x.monthlyFeeFrequency||feeStruct.monthlyFeeFrequency||'';
    x.monthlyFeeWaiverType=x.monthlyFeeWaiverType||feeStruct.monthlyFeeWaiverType||'';
    x.monthlyFeeWaiverAmountText=x.monthlyFeeWaiverAmountText||feeStruct.monthlyFeeWaiverAmountText||'';
    x.monthlyFeeWaiverText=x.monthlyFeeWaiverText||feeStruct.monthlyFeeWaiverText||'';
    x.monthlyFeeNoMonthlyServiceFee=!!(x.monthlyFeeNoMonthlyServiceFee||feeStruct.monthlyFeeNoMonthlyServiceFee);
  }catch{}
  x.customTimers=normalizeTimerList(x.customTimers||[]);
  // Saved requirement and payout dates are separate facts. Never copy one into the other.
  x.reqMet=(e&&e.reqMet)||'';
  x.bonusRecd=(e&&e.bonusRecd)||'';
  if(hadConfiguredBuffer)x.closeBufferDays=configuredBuffer;
  hydrateTimersFromOpened(x);
  applyChurnDecisionFields(x);
  normalizeNonRepeatableEntry(x);
  return x
}
function normalizeLifecycleEntries(rows){
  return (rows||[]).map(normalizeLifecycleEntry)
}

function lifecycleViewForEntry(e){
  try{if(typeof window.btLifecycleStageForEntry==='function')return window.btLifecycleStageForEntry(e)}catch{}
  const raw=status(e);
  if(e?.closed){
    if(raw==='ARCHIVED')return{code:'ARCHIVED',label:'Archived',support:'Completed · non-repeatable offer'};
    return raw==='TIME TO CHURN!'?{code:'ELIGIBLE',label:'Eligible',support:'Eligible to reapply'}:{code:'COOLDOWN',label:'Cooldown',support:'Waiting for eligibility'};
  }
  if(raw==='SAFE TO CLOSE')return{code:'READY_TO_CLOSE',label:'Ready to Close',support:'All close restrictions cleared'};
  if(raw==='WAITING TO CLOSE'||raw==='3-DAY BUFFER')return{code:'HOLD_OPEN',label:'Hold Open',support:'Keep account open'};
  if(e?.bonusRecd)return{code:'BONUS_RECEIVED',label:'Bonus Received',support:'Review close rules'};
  if(e?.reqMet)return{code:'AWAITING_BONUS',label:'Awaiting Bonus',support:'Requirements complete · waiting for payout'};
  return{code:'IN_PROGRESS',label:'In Progress',support:'Complete bonus requirements'}
}
function bonusPipelineMetrics(rows,year){
  const out={collected:completedYrTotal(year),awaiting:0,inProgress:0,actionNeeded:0,openCount:0,cooldownCount:0,eligibleCount:0,readyCloseCount:0,actionCount:0,awaitingCount:0};
  (rows||[]).forEach(e=>{
    if(!e||!e.bank)return;
    const st=lifecycleViewForEntry(e),bonus=bonusRemainingAmount(e);
    if(!e.closed&&archiveDateValid(e.opened))out.openCount++;
    if(!e.closed&&!archiveDateValid(e.opened)&&!e.reqMet&&!e.bonusRecd){out.actionCount++;return;}
    if(st.code==='COOLDOWN')out.cooldownCount++;
    if(st.code==='ELIGIBLE')out.eligibleCount++;
    if(st.code==='READY_TO_CLOSE')out.readyCloseCount++;
    if(e.closed||e.bonusRecd)return;
    if(st.code==='ACTION_NEEDED'){out.actionNeeded+=bonus;out.actionCount++;return}
    if(st.code==='AWAITING_BONUS'||st.code==='REQUIREMENTS_MET'){out.awaiting+=bonus;out.awaitingCount++;return}
    out.inProgress+=bonus
  });
  out.active=out.awaiting+out.inProgress+out.actionNeeded;
  return out
}
function renderTrackerEvidenceAlerts(e){
  if(!e||e.closed)return'';
  const items=[];
  const days=e.opened&&!e.reqMet&&!e.bonusRecd?daysToDeadline(e):null;
  if(Number.isFinite(days)&&days>=0&&days<=7)items.push('Requirements pending · '+days+' days until deadline');
  if(e.bonusRecd&&status(e)==='SAFE TO CLOSE'&&safeCloseDate(e))items.push('Safe-close date reached · verify bank conditions');
  return items.length?'<div class="bt-tracker-alerts" role="note">'+items.map(s=>'<span>'+esc(s)+'</span>').join('')+'</div>':'';
}
function renderCardProgressLine(e){
  if(!e||e.closed)return'';
  const tasks=Array.isArray(e.checklist)?e.checklist.filter(x=>x&&String(x.text||'').trim()):[];
  const done=tasks.filter(x=>x.done).length+(e.reqMet?1:0)+(e.bonusRecd?1:0),total=tasks.length+2;
  const pending=e.reqMet?(e.bonusRecd?'Milestones recorded':'Bonus: review pending'):'Deposits / requirements: review pending';
  return '<div class="card-progressline"><span>'+done+' of '+total+' tasks complete · '+esc(pending)+'</span><i><b style="width:'+Math.round(done/total*100)+'%"></b></i></div>'
}
function openAccountFromActionCenter(id){
  if(!entries.some(e=>e.id===id))return;
  expanded=id;
  search='';
  tab='tracker';
  R();
  const identity=document.querySelector('.bt360-detail-header h2');
  if(identity){
    const scroller=document.querySelector('.scroll');
    if(scroller)scroller.scrollTop=0;
    _sp=0;
    identity.setAttribute('tabindex','-1');
    identity.focus({preventScroll:true});
    return;
  }
  const card=Array.from(document.querySelectorAll('.card[data-bt-entry-id]')).find(el=>el.getAttribute('data-bt-entry-id')===id);
  if(!card)return;
  card.scrollIntoView({block:'start',behavior:'auto'});
  const header=card.querySelector('.card-h');
  if(header){header.setAttribute('tabindex','-1');header.focus({preventScroll:true})}
}
function clearTrackerSearch(){
  search='';
  if(window.BT360){window.BT360.openAccountSearch(true);return}
  R();
  requestAnimationFrame(()=>document.getElementById('tracker-search')?.focus({preventScroll:true}));
}
function clearTrackerFilters(){
  window.BT360?.setAudience('all');
  clearTrackerSearch();
}
function renderAccountEmptyState(query){
  if(query)return '<div class="empty bt3654-account-empty"><div class="em">No matching accounts</div><p>No account matches “'+esc(query)+'”.</p><button type="button" class="btn-s" onclick="clearTrackerSearch()">Clear search</button></div>';
  if(entries.length&&(window.BT360?.selectedStage||['personal','business'].includes(window.BT360?.audience)))return '<div class="empty bt3654-account-empty"><div class="em">No accounts in this view</div><p>Try another account type or clear the filters.</p><button type="button" class="btn-s" onclick="clearTrackerFilters()">Show all accounts</button></div>';
  if(entries.some(isArchivedTrackerEntry))return '<div class="empty bt3654-account-empty"><div class="em">No active accounts</div><p>Completed, non-repeatable offers are saved in Archived accounts.</p><button type="button" class="btn-s" onclick="switchMainTab(\'archive\')">View archived accounts</button></div>';
  if(entries.length)return '<div class="empty bt3654-account-empty"><div class="em">No open accounts</div><p>Closed accounts and saved terms remain in Archive.</p><button type="button" class="btn-s" onclick="switchMainTab(\'archive\')">View Archive</button></div>';
  return '<div class="empty bt3654-account-empty"><div class="em">No accounts yet</div><p>Add an account or restore a backup.</p></div>';
}

function runNextAccountMilestone(id){
  const e=entries.find(e=>e.id===id);if(!e)return;
  const next=window.btNextActionForEntry?.(e);
  expanded=id;search='';tab='tracker';
  if(next?.kind==='requirements')openReqMet(id);
  else if(next?.kind==='bonus')openRcv(id);
  else if(next?.kind==='close')startCloseFlow(id,'actual');
  else openAccountFromActionCenter(id);
}
function runNextAccountAction(id){
  const e=entries.find(e=>e.id===id);if(!e)return;
  const next=window.btNextActionForEntry?.(e);
  if(!next?.task||next.task.target==='milestone'){runNextAccountMilestone(id);return}
  setProfileSectionOpen(id,'lifecycle',true);openAccountFromActionCenter(id);
  const card=Array.from(document.querySelectorAll('.card[data-bt-entry-id]')).find(el=>el.getAttribute('data-bt-entry-id')===id);
  const section=card?.querySelector('details[data-section-key="lifecycle"]');
  if(section){section.open=true;setProfileSectionOpen(id,'lifecycle',true)}
  const task=card?.querySelector('.ops-task-current');
  if(task){task.scrollIntoView({block:'center',behavior:'auto'});task.focus({preventScroll:true})}
}
function renderCurrentAccountTask(e){
  const next=window.btNextActionForEntry?.(e),task=next?.task;if(!task)return'';
  let h='<div class="ops-task-current" tabindex="-1"><b>'+esc(task.title)+'</b><p>'+esc(String(task.detail||'').slice(0,700))+'</p>';
  if(next.kind==='requirements'&&task.target!=='milestone')h+='<button type="button" class="btn-s" onclick="runNextAccountMilestone('+profileSectionAttr(JSON.stringify(String(e.id)))+')">Confirm all requirements</button>';
  return h+'</div>';
}
function renderActionCenter(){
  let rows=[];try{rows=typeof window.getAttentionSuggestions==='function'?(window.getAttentionSuggestions()||[]):[]}catch{}
  const header='<button type="button" id="bt-action-center-toggle" class="ops-section-head ops-action-toggle" aria-expanded="'+actionCenterOpen+'" aria-controls="bt-action-center-body" aria-label="'+(actionCenterOpen?'Collapse':'Expand')+' Action Center" onclick="toggleActionCenter()"><span class="ops-action-title">Action Center</span><svg class="ops-action-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>';
  const body='<div id="bt-action-center-body" class="ops-action-body"'+(actionCenterOpen?'':' hidden')+'>';
  if(!rows.length)return'<div class="ops-action-center clear">'+header+body+'<div class="ops-empty">No actions pending.</div></div></div>';
  const visible=rows.slice(0,8);
  let h='<div class="ops-action-center">'+header+body+'<div class="ops-action-list">';
  visible.forEach(x=>{
    const entryId=String(x.entryId||'');
    const stage=String(x.stageCode||'IN_PROGRESS').toLowerCase().replace(/_/g,'-');
    const proof=x.dateContext;
    const stageLabel=x.task?.title||x.stageLabel||'Review saved requirements';
    let indicator='';
    if(proof?.confirmed&&proof.date){const days=dB(td(),proof.date);indicator=Number.isFinite(days)?(days<0?'Overdue':days===0?'Due today':days+'d left'):'Date needs review'}
    else if(proof&&!proof.confirmed&&stage!=='awaiting-bonus')indicator='Date needs review';
    const label=x.task?.cta||x.actionLabel||'View requirements';
    const miniLabel=label;
    h+='<div class="ops-action-item ops-action-tile stage-'+esc(stage)+'"><button type="button" class="ops-action-row" aria-label="'+esc('Open '+x.bank+' account')+'" onclick="event.stopPropagation();openAccountFromActionCenter('+profileSectionAttr(JSON.stringify(entryId))+')"><span class="ops-tile-top">'+bankLogo(x.bank,true)+(x.showBonus&&x.bonus?'<strong>'+fM(x.bonus)+'</strong>':'')+'</span><b class="ops-tile-bank">'+esc(x.bank)+'</b><span class="ops-tile-status">'+esc(stageLabel)+'</span>'+(indicator?'<span class="ops-tile-countdown">'+esc(indicator)+'</span>':'')+'</button>';
    h+='<div class="ops-action-controls"><button type="button" class="ops-next-action" aria-label="'+esc(label)+'" onclick="event.stopPropagation();runNextAccountAction('+profileSectionAttr(JSON.stringify(entryId))+')">'+esc(miniLabel)+'</button></div></div>'
  });
  h+='</div>';
  if(rows.length>visible.length)h+='<div class="ops-action-more">'+(rows.length-visible.length)+' more account'+(rows.length-visible.length!==1?'s':'')+' continue below in the tracker.</div>';
  return h+'</div></div>'
}
function switchMainTab(value){
  if(value==='finances'){tab='tracker';R();window.btNotify?.('Finance has been removed. Your bank-bonus records remain available in Tracker.');return;}
  if(!['tracker','bonuses','tax','tips','storage','archive'].includes(value))return;
  if(value==='storage'&&window.BT360){window.BT360.goArchive('saved');return}
  if(value==='archive'&&window.BT360){window.BT360.goArchive('waiting');return}
  if(value==='bonuses')window.btRadarClearExactOnEntry?.();
  window.bt362AddOpen=false;expanded=null;tab=value;search='';_sp=0;
  const current=document.querySelector('.scroll');if(current)current.scrollTop=0;
  R();
}
const btSearchIds=new Set(['tracker-search','archive-search','datapoints-search','radar-search','terms-search','phs']);
function btRetainSearchFocus(id,cursor,previous){
  const field=document.getElementById(id);
  if(!field)return;
  // Real typing has already moved the cursor. Do not refocus or collapse a
  // selection in the same live node (especially during iOS IME composition).
  if(field===previous&&document.activeElement===field)return;
  field.focus({preventScroll:true});
  try{const position=Number.isInteger(cursor)?Math.min(cursor,field.value.length):field.value.length;field.setSelectionRange(position,position)}catch{}
}
function btRenderWithConnectedSearch(root,markup,active){
  if(!active||!btSearchIds.has(active.id)||!root?.contains?.(active)||active.isConnected!==true||btNavigationRestoring)return false;
  // The fresh render is detached until we prove its search is the same
  // control in the same ancestor path. Never transplant a live input:
  // removing/reinserting it would dismiss the physical iOS keyboard.
  const freshRoot=document.createElement('div');freshRoot.innerHTML=markup;
  const matches=freshRoot.querySelectorAll('#'+active.id);
  if(matches.length!==1)return false;
  const fresh=matches[0];
  if(fresh.tagName!==active.tagName||fresh.type!==active.type||fresh.value!==active.value)return false;
  const path=(node,container)=>{const result=[];while(node&&node!==container){result.push(node);node=node.parentNode}return node===container?result:null};
  const before=path(active,root),after=path(fresh,freshRoot);
  if(!before||!after||before.length!==after.length)return false;
  // Attribute comparison is conservative. Value is the only permitted
  // variation on the input itself; all ancestors must remain the same route
  // and structure. If the route actually changes, use the ordinary render.
  const attributes=(el,isInput)=>Array.from(el.attributes||[]).filter(x=>!isInput||x.name!=='value').map(x=>[x.name,x.value]).sort((a,b)=>a[0].localeCompare(b[0]));
  for(let i=0;i<before.length;i++){
    const old=before[i],next=after[i];
    if(old.tagName!==next.tagName||old.id!==next.id||JSON.stringify(attributes(old,i===0))!==JSON.stringify(attributes(next,i===0)))return false;
  }
  // Refresh siblings on both sides, from the input outward. The entire live
  // path remains connected, the actual focused DOM node never changes.
  for(let i=0;i<before.length;i++){
    const old=before[i],next=after[i],parent=old.parentNode,source=next.parentNode;
    while(old.previousSibling)parent.removeChild(old.previousSibling);
    while(source.firstChild!==next)parent.insertBefore(source.firstChild,old);
    while(old.nextSibling)parent.removeChild(old.nextSibling);
    while(next.nextSibling)parent.appendChild(next.nextSibling);
  }
  // Keep the live input's DOM attribute synchronized without changing its
  // native value, selection, or active composition.
  if(active.getAttribute('value')!==fresh.getAttribute('value'))active.setAttribute('value',fresh.getAttribute('value')||'');
  return true;
}
function updateViewSearch(kind,value,cursor){
  const id=kind==='tracker'?(tab==='archive'?'archive-search':'tracker-search'):kind==='datapoints'?'datapoints-search':kind==='terms'?'terms-search':'';
  if(!id)return;
  if(kind==='tracker')search=value;
  else if(kind==='datapoints')dpSearch=value;
  else storageSearch=value;
  // Search results change, but the focused search input must NEVER leave the
  // live document during its own input event. Replacing the entire app blurs
  // Chromium's fill/keyboard action even when focus is restored afterwards.
  // Refresh only siblings AFTER the existing Tracker/Archive search input.
  const active=document.activeElement?.id===id?document.activeElement:null;
  if(kind==='tracker'&&active&&!expanded&&typeof window.rTracker==='function'){
    const freshRoot=document.createElement('div');
    freshRoot.innerHTML=window.rTracker(sortE(entries),tab==='archive');
    const freshInput=freshRoot.querySelector('#'+id);
    const parent=active.parentNode;
    if(freshInput&&parent){
      for(let node=active.nextSibling;node;){const next=node.nextSibling;node.remove();node=next;}
      while(freshInput.nextSibling)parent.appendChild(freshInput.nextSibling);
      btNavigationCaptureCurrent();
      return;
    }
  }
  R();
  btRetainSearchFocus(id,cursor,active);
}
function toggleTrackerAddMenu(value){
  const open=typeof value==='boolean'?value:!window.bt362AddOpen;
  window.bt362AddOpen=open;
  R();
  requestAnimationFrame(()=>{
    if(!!window.bt362AddOpen!==open)return;
    document.querySelector(open?'#bt-add-actions button':'.bt362-add-fab')?.focus({preventScroll:true});
  });
}
function trackerAddKey(event){
  if(event.key!=='Escape'||!window.bt362AddOpen)return;
  event.preventDefault();event.stopPropagation();toggleTrackerAddMenu(false);
}
function openTrackerTool(kind){
  window.bt362AddOpen=false;
  expanded=null;
  showTemplates=kind==='quick-add';
  showAnalyzer=kind==='promo-terms';
  R();
  const id=showTemplates?'bt-quick-add-panel':showAnalyzer?'bt-promo-terms-panel':'';
  if(!id)return;
  requestAnimationFrame(()=>{
    const panel=document.getElementById(id);
    if(!panel)return;
    panel.scrollIntoView({behavior:'smooth',block:'start'});
    panel.focus({preventScroll:true});
  });
}
function closeTrackerTool(kind){
  if(kind==='quick-add')showTemplates=false;
  if(kind==='promo-terms'){
    const input=document.getElementById('az_input');
    if(input)analyzerText=input.value;
    showAnalyzer=false;
  }
  R();
  requestAnimationFrame(()=>document.querySelector('.bt362-add-fab')?.focus({preventScroll:true}));
}
// Native Safari/Chromium history for in-app screens. History state contains
// only an opaque session/slot; account identifiers, queries and filters remain
// in bounded RAM. Navigation never snapshots or restores financial records.
const btNavigationSession=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
const btNavigationViews=new Map();
let btNavigationSlot=0,btNavigationNext=0,btNavigationRestoring=false,btNavigationGesture=false,btNavigationCaptureSlot=null;
function btNavigationView(){
  const design=window.BT360?.navigationView?.()||{},radar=window.btRadarNavigationView?.()||{};
  const detail=['tracker','archive'].includes(tab)?expanded:null;
  const route=JSON.stringify([tab,detail,
    tab==='tracker'&&!detail?[design.accountListOpen,showTemplates,showAnalyzer,design.heroMonth]:null,
    tab==='archive'?design.archiveFocus:null,
    tab==='bonuses'?radar.focus:null,
    tab==='tips'?[dpTaskEntryId,dpExpandedBankKey]:null]);
  return {route,tab,detail,search,storageSearch,dashYear,taxYear,showTemplates,showAnalyzer,
    design,radar,dpSearch,dpExpandedBankKey,dpTaskBankKey,dpTaskEntryId,
    dpFilters:{...dpFilters},dpFiltersOpen:document.querySelector('.research-filters')?.open??dpFiltersOpen,groupData:!!window.bt366GroupData,
    scroll:document.querySelector('.scroll')?.scrollTop||0};
}
function btNavigationRemember(slot,view){
  btNavigationViews.set(slot,view);
  while(btNavigationViews.size>100)btNavigationViews.delete(btNavigationViews.keys().next().value);
}
function btNavigationMark(){
  if(btNavigationRestoring||!window.BT360||!window.history?.pushState||!window.history?.replaceState||window.location?.hash)return;
  try{
    const view=btNavigationView(),marker=window.history.state;
    const known=marker?.btView===btNavigationSession&&btNavigationViews.has(marker.slot);
    if(!known){
      btNavigationSlot=++btNavigationNext;window.history.replaceState({btView:btNavigationSession,slot:btNavigationSlot},'');
    }else{
      btNavigationSlot=marker.slot;
      const previous=btNavigationViews.get(btNavigationSlot);
      if(previous.route!==view.route&&btNavigationGesture){
        btNavigationSlot=++btNavigationNext;window.history.pushState({btView:btNavigationSession,slot:btNavigationSlot},'');
      }
    }
    btNavigationRemember(btNavigationSlot,view);
  }catch{} // The visible app remains usable if the browser disables history.
}
function btNavigationCaptureCurrent(){
  if(btNavigationRestoring||!window.BT360)return;
  try{
    const marker=window.history?.state;
    if(marker?.btView===btNavigationSession&&marker.slot===btNavigationSlot&&btNavigationViews.has(marker.slot))btNavigationRemember(marker.slot,btNavigationView());
  }catch{}
}
function btNavigationScheduleCapture(event){
  if(!event.isTrusted||btNavigationRestoring||!window.BT360)return;
  if(event.type==='input'&&!btSearchIds.has(event.target?.id))return;
  if(event.type==='scroll'&&!event.target?.classList?.contains('scroll'))return;
  if(event.type==='toggle'&&!event.target?.matches?.('.research-filters,.bt362-offer-filter-disclosure,.bt362-about-sources,details[data-radar-key],.bt-record-review,.bt360-archived-tools'))return;
  const slot=btNavigationSlot;
  if(!btNavigationViews.has(slot)||btNavigationCaptureSlot===slot)return;
  btNavigationCaptureSlot=slot;
  requestAnimationFrame(()=>{
    if(btNavigationCaptureSlot===slot)btNavigationCaptureSlot=null;
    if(slot===btNavigationSlot)btNavigationCaptureCurrent();
  });
}
function btNavigationBeforeInteraction(event){
  if(!event.isTrusted||btNavigationRestoring||!window.BT360)return;
  if(event.type==='change'&&btSearchIds.has(event.target?.id)){btNavigationScheduleCapture(event);return;}
  btNavigationGesture=true;
  // Capture the source's exact scroll and current filters before inline handlers
  // change the screen, including handlers which reset the scroll themselves.
  try{
    const marker=window.history?.state;
    if(marker?.btView===btNavigationSession&&btNavigationViews.has(marker.slot))
      btNavigationRemember(marker.slot,btNavigationView());
  }catch{}
  setTimeout(()=>{btNavigationGesture=false},0);
}
function btNavigationRestore(event){
  const marker=event.state;
  if(marker?.btView!==btNavigationSession||!btNavigationViews.has(marker.slot))return;
  const view=btNavigationViews.get(marker.slot);
  if(btNavigationSlot!==marker.slot&&btNavigationViews.has(btNavigationSlot)){
    try{btNavigationRemember(btNavigationSlot,btNavigationView())}catch{}
  }
  btNavigationCaptureSlot=null;
  btNavigationGesture=false;btNavigationRestoring=true;btNavigationSlot=marker.slot;
  try{
    // Dismiss unsaved transient forms; do not replay a confirmation callback,
    // reopen a stale financial draft or roll back previously saved edits.
    modal=cfm=ddPrompt=rcvPrompt=reqPrompt=depositPrompt=closePrompt=overwritePrompt=matchPickerPrompt=replacementPickerPrompt=timerEditModal=dpEditor=timerChoicePrompt=null;
    showInlineAZ=false;inlineResult=null;window.__btBankActionPrompt=null;window.bt362AddOpen=false;
    window.bt360SettingsOpen=false;window.bt360PhonebookOpen=false;
    resetModalValidation();
    if(window.btTaxLinkPending){taxSetupLinkReview=null;window.btTaxLinkPending=false;}
    tab=view.tab;search=view.search;storageSearch=view.storageSearch;
    dashYear=view.dashYear;taxYear=view.taxYear;
    const entry=entries.find(e=>e.id===view.detail);
    expanded=entry&&((tab==='archive'&&entry.closed)||(tab==='tracker'&&!isArchivedTrackerEntry(entry)))?entry.id:null;
    // A recorded account can change lifecycle while we visit another screen.
    // Restore only a currently applicable detail, never an old record object.
    showTemplates=view.showTemplates;showAnalyzer=view.showAnalyzer;
    window.BT360?.restoreNavigationView?.(view.design,expanded);
    window.btRadarRestoreNavigationView?.(view.radar);
    dpSearch=view.dpSearch;dpExpandedBankKey=view.dpExpandedBankKey;
    dpTaskEntryId=entries.some(e=>e.id===view.dpTaskEntryId)?view.dpTaskEntryId:'';
    dpTaskBankKey=dpTaskEntryId?view.dpTaskBankKey:'';
    dpFilters={...view.dpFilters};dpFiltersOpen=view.dpFiltersOpen;window.bt366GroupData=view.groupData;
    R();
    const scroller=document.querySelector('.scroll');if(scroller)scroller.scrollTop=view.scroll;
    _sp=view.scroll;
    btNavigationRemember(marker.slot,btNavigationView());
  }finally{btNavigationRestoring=false}
}
try{
  document.addEventListener('click',btNavigationBeforeInteraction,true);
  document.addEventListener('change',btNavigationBeforeInteraction,true);
  document.addEventListener('input',btNavigationScheduleCapture,true);
  document.addEventListener('scroll',btNavigationScheduleCapture,true);
  document.addEventListener('toggle',btNavigationScheduleCapture,true);
  if(window.history&&'scrollRestoration' in window.history)window.history.scrollRestoration='manual';
  window.addEventListener('popstate',btNavigationRestore);
}catch{}
function R(){
  // Never paint the legacy renderer during script startup. The redesign module
  // initializes after the canonical model and performs the first full render.
  if(!window.BT360)return;
  if(reqPrompt?.autoCheck&&(tab!=='tracker'||expanded!==reqPrompt.entryId))reqPrompt=null;
  // Entries may have been edited in place by legacy flows. Rebuild the small
  // policy index once for this render, then reuse it for every card and date.
  invalidateEligibilityPolicyCache();
  const focusedBeforeRender=btNavigationRestoring?null:document.activeElement;
  const searchFocus=focusedBeforeRender&&btSearchIds.has(focusedBeforeRender.id)?{id:focusedBeforeRender.id,start:focusedBeforeRender.selectionStart,end:focusedBeforeRender.selectionEnd,direction:focusedBeforeRender.selectionDirection}:null;
  if(tab==='finances')tab='tracker';
  if(!btNavigationRestoring){captureProfileSectionState();window.btCaptureRadarDisclosures?.();}
  const el=document.querySelector('.scroll');if(el)_sp=el.scrollTop;
  if(tab==='profiles'||tab==='health')tab='tracker';
  // Tombstoned/legacy timers are a presentation projection, never an in-memory
  // rewrite that a subsequent unrelated save could accidentally persist.
  const viewEntries=entries.map(e=>({...e,customTimers:Array.isArray(e.customTimers)?normalizeTimerList(e.customTimers).filter(t=>!isDeletedTimer(e,t)):[]}));
  const sorted=sortE(viewEntries),thisYr=new Date().getFullYear();
  const bt360Detail=!!(expanded&&sorted.some(e=>e.id===expanded)&&(['tracker','archive'].includes(tab)));
  document.body.classList.toggle('bt360-detail-active',bt360Detail);
  let h='',overview='';
  h+='<div class="hdr"><div class="hdr-shell"><div class="hdr-row"><div class="hdr-brand"><h1><em>Bonus</em>Tracker</h1><span class="app-version" aria-label="App version">v'+APP_VERSION+'</span></div>';
  if(tab==='tracker')h+='<label class="bt362-year-pill">Year <select id="bt362-year" aria-label="Collected year" onchange="dashYear=Number(this.value);BT360.clearHeroMonth();R()">'+receiptYears([thisYr-1,thisYr,thisYr+1],dashYear).map(y=>'<option value="'+y+'"'+(dashYear===y?' selected':'')+'>'+y+'</option>').join('')+'</select></label>';
  else h+='<span class="mobile-page-caption">'+esc({bonuses:'Bank offers',tax:'Tax',tips:'Datapoints',storage:'Terms archive',archive:'Account archive'}[tab]||'')+'</span>';
  h+='<button type="button" class="bt360-header-bell" aria-label="Notifications" onclick="BT360.openNotifications()"><svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></svg></button><button type="button" class="bt360-header-settings" aria-label="Settings" onclick="BT360.openSettings()">•••</button>';
  h+='<details id="bt-data-menu" class="header-data-menu"><summary aria-label="Data and backup menu" title="Data and backup menu"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg></summary><div class="header-data-panel" role="group" aria-label="Data and recovery actions"><h3>Data & recovery</h3><button onclick="this.closest(\'details\').open=false;switchMainTab(\'archive\')"><strong>Archived accounts</strong><small>Completed, non-repeatable offers and their history</small></button><button onclick="this.closest(\'details\').open=false;btOpenCloudBackup()"><strong>'+(window.BTICloudBackup?.isManualBackup?.()?'iCloud Drive backup':'Cloud backup & recovery')+'</strong><small>'+(window.BTICloudBackup?.isManualBackup?.()?'Save or restore a full backup file':'Automatic protection and recovery versions')+'</small></button><button onclick="this.closest(\'details\').open=false;requestBackupExport()"><strong>Export backup file</strong><small>Save a dated full copy to iCloud Drive</small></button><button onclick="this.closest(\'details\').open=false;importBackup()"><strong>Import backup file</strong><small>Review and restore a downloaded copy</small></button><button class="data-menu-danger" onclick="this.closest(\'details\').open=false;resetAllData()"><strong>Reset this device</strong><small>Requires confirmation and a safety backup</small></button></div></details></div>';

  if(tab==='tracker'&&!bt360Detail&&!showTemplates&&!showAnalyzer){
    const metrics=bonusPipelineMetrics(sorted,dashYear);
    overview=window.BT360?window.BT360.home(sorted,dashYear,metrics):'<div class="hero ops-hero"><div class="hero-value">'+fM(metrics.active)+'</div></div>';
  }
  h+='</div></div><div class="scroll">';
  if(tab==='tracker'){if(!showTemplates&&!showAnalyzer)h+='<section class="tracker-overview" aria-label="Bonus totals">'+overview+'</section>';const trackerRenderer=(typeof window.rTracker==='function'?window.rTracker:rTrackerLegacy);h+=trackerRenderer(sorted)}
  else if(tab==='archive'){h+=window.BT360?window.BT360.archive(sorted):rTrackerLegacy(sorted,true)}
  else if(tab==='tax')h+=rTax();
  else if(tab==='tips')h+=rTips();
  else if(tab==='storage')h+=rTermsStorage();
  else if(tab==='bonuses')h+=typeof rBankBonuses==='function'?rBankBonuses():'<p>Bank bonus feed is loading.</p>';
  // The action bar is a sibling of .scroll, never inside clipped account content.
  let detailActionBar='';
  if(bt360Detail&&!window.__btBankActionPrompt&&window.BT360?.detailFooter){
    const record=sorted.find(e=>e.id===expanded);
    if(record)detailActionBar=window.BT360.detailFooter(record);
  }
  h+='</div>';
  h+=detailActionBar;
  if(tab==='tracker'&&!bt360Detail&&!showTemplates&&!showAnalyzer){
    if(window.bt362AddOpen)h+='<div id="bt-add-actions" class="bt362-add-menu" role="group" aria-label="Add bonus actions" onkeydown="trackerAddKey(event)"><button type="button" onclick="openTrackerTool(\'quick-add\')">Quick Add</button><button type="button" onclick="openTrackerTool(\'promo-terms\')">Review promo terms</button><button type="button" onclick="window.bt362AddOpen=false;openAdd()">Add account manually</button></div>';
    h+='<div class="bt3652-add-dock" role="region" aria-label="Add bonus controls"><button class="fab bt362-add-fab" type="button" aria-label="Add bonus" aria-expanded="'+!!window.bt362AddOpen+'" aria-controls="bt-add-actions" onkeydown="trackerAddKey(event)" onclick="toggleTrackerAddMenu()"><span aria-hidden="true">＋</span>Add bonus</button></div>';
  }
  h+='<div class="tabs">';
  ['tracker','bonuses','tax','tips','archive'].forEach((t,i)=>{const full=['Tracker','Bank Bonuses','Tax','Datapoints','Archive'][i],short=['Tracker','Bonuses','Tax','Data','Archive'][i];h+='<button class="tb'+(tab===t?' on':'')+'" aria-label="'+full+'" aria-current="'+(tab===t?'page':'false')+'" onclick="switchMainTab(\''+t+'\')">'+[I.grid,I.tips,I.doc,I.tips,I.lock][i]+'<span>'+short+'</span></button>'});
  h+='</div>';
  if(window.bt360PhonebookOpen)h+='<div class="bt360-sheet-backdrop" onclick="BT360.closePhonebook()"><section class="bt360-sheet" onclick="event.stopPropagation()"><button onclick="BT360.closePhonebook()">← Settings</button>'+rPhone()+'</section></div>';
  if(window.bt360SettingsOpen&&window.BT360)h+=window.BT360.settings();
  if(window.BT360?.notificationsOpen)h+=window.BT360.notifications(sorted);
  if(modal)h+=(modal._verifiedLink&&window.btVerifiedImportReview?window.btVerifiedImportReview(modal):rModal());if(cfm)h+=rCfm();if(ddPrompt)h+=rDD();if(rcvPrompt)h+=rRcv();if(reqPrompt)h+=rReqMet();if(depositPrompt)h+=rDepositRecord();if(closePrompt)h+=rClose();if(overwritePrompt)h+=rOverwrite();if(matchPickerPrompt)h+=rMatchPicker();if(replacementPickerPrompt)h+=rReplacementPicker();if(timerEditModal)h+=rTimerEdit();if(dpEditor)h+=rDpEditor();if(timerChoicePrompt)h+=rTimerChoicePrompt();
  if(undoState)h+='<div class="undo-bar"><span>'+esc(undoState.undoLabel||('Change saved for '+undoState.bank+' — Undo restores everything for 60 seconds.'))+'</span><button onclick="undoClose()">Undo</button></div>';
  const root=document.getElementById('app');
  const keptSearch=!!searchFocus&&btRenderWithConnectedSearch(root,h,focusedBeforeRender);
  if(!keptSearch)root.innerHTML=h;
  const ns=document.querySelector('.scroll');if(ns)ns.scrollTop=_sp;
  btRunPostRenderHooks()
  renderModalErrors();renderTermsReviewFeedback();
  if(searchFocus&&!keptSearch){const field=document.getElementById(searchFocus.id);if(field){field.focus({preventScroll:true});try{field.setSelectionRange(searchFocus.start,searchFocus.end,searchFocus.direction)}catch{}}}
  btNavigationMark();
}
function rTrackerLegacy(sorted){
  const archiveView=arguments[1]===true;
  sorted=sorted.filter(e=>isArchivedTrackerEntry(e)===archiveView);
  const q=search.toLowerCase();
  const f=q?sorted.filter(e=>(e.bank||'').toLowerCase().includes(q)||(e.id||'').toLowerCase().includes(q)):sorted;
  let h='';
  const bkd=daysSinceBk();

  h += '<div class="qbar">';
  h += quickBtn('blue',I.backup,'Backup','requestBackupExport()');
  h += quickBtn('green',I.restore,'Restore','importBackup()');
  h += quickBtn('purple',I.quick,'Quick Add','showTemplates=!showTemplates;R()');
  h += quickBtn('red',I.trash,'Reset','resetAllData()');
  h += '</div>';

  if(showTemplates){
    h += '<div class="sec">Quick add templates</div><div class="tgrid">';
    TEMPLATES.forEach((t,i)=>{
      h += quickAddTemplateCard(t,i);
    });
    h += '</div>';
  }

  h += `<input class="sinput" type="text" id="tracker-search" aria-label="Search accounts" placeholder="Search banks..." value="${esc(search)}" oninput="updateViewSearch('tracker',this.value,this.selectionStart)">`;
  h += `<button class="tc-btn" onclick="showAnalyzer=!showAnalyzer;R()">${I.spark}<span>${showAnalyzer?'Hide analyzer':'Review promo terms'}</span></button>`;
  if(showAnalyzer) h += rAnalyzer();

  if(!f.length){
    return h + '<div class="empty"><div class="em">No accounts yet</div><p>Add an account or restore a backup.</p></div>';
  }

  h += '<div class="sec">Your banks</div>';

  f.forEach(e=>{
    const s=status(e), isX=expanded===e.id, nr=nextReopen(e), countdown=getCountdown(e), urg=getUrg(e);
    h += `<div class="card u-${urg}">`;
    h += `<div class="card-h" onclick="expanded=expanded==='${e.id}'?null:'${e.id}';R()">`;
    h += `<div class="card-logo-col">${bankLogo(e.bank)}${accountTypeChipHtml(e)}${e.churn?churnTagHtml(e.bank,e.churn):''}</div>`;
    h += `<div class="card-left"><div class="card-name">${esc(e.bank)}</div><div class="card-row">${statusBadgeHtml(e,countdown)}</div></div>`;
    h += '<div class="card-right"><div class="card-right-main">';
    if(!e.closed&&e.bonus) h += `<div class="card-bonus">${fM(e.bonus)}</div>`;
    h += `<div class="card-id">${esc(getEntryDisplayId(e))}</div></div>`;
    h += '</div></div>';

    if(isX){
      h += '<div class="card-exp"><div class="card-grid">';
      if(e.opened) h += `<div class="cf"><div class="k">Opened</div><div class="v">${fD(e.opened)}</div></div>`;
      if(e.closed) h += `<div class="cf"><div class="k">Closed</div><div class="v">${fD(e.closed)}</div></div>`;
      if(e.bonusRecd) h += `<div class="cf"><div class="k">Received</div><div class="v ok">${fD(e.bonusRecd)}</div></div>`;
      if(nr) h += `<div class="cf"><div class="k">Reopen</div><div class="v">${fD(nr)}</div></div>`;
      if(e.reqMet) h += `<div class="cf"><div class="k">Req Met</div><div class="v">${fD(e.reqMet)}</div></div>`;
      if(isCompleted(e)) h += '<div class="cf"><div class="k">Tax</div><div class="v ok">Logged</div></div>';
      if(e.referralBonus) h += `<div class="cf"><div class="k">Referral</div><div class="v"><span class="ref-b">+${fM(e.referralBonus)}</span></div></div>`;
      const calendarHold=window.BTFinancialRules?.closeHoldInfo(e);
      if(calendarHold&&!e.closed){
        h += `<div class="cf"><div class="k">Hold Until</div><div class="v warn">${fD(calendarHold.holdUntil)}</div></div>`;
        h += `<div class="cf"><div class="k">Closure Review</div><div class="v warn">${fD(calendarHold.reviewOn)}</div></div>`;
      }
      if(e.minHoldDays>0&&!e.closed){
        const scd=rawSafeDate(e);
        const safeDays=daysUntilSafe(e);
        h += `<div class="cf"><div class="k">Hold Until</div><div class="v${safeDays<=0?' ok':' warn'}">${fD(scd)}</div></div>`;
      }
           if(e.minHoldDays>0&&!e.closed){
        const __feeMeta=closeFeeCountdownMeta(e);
        const __feeTitle=safeCloseDate(e)?`Safe close: ${fD(safeCloseDate(e))}`:'Add opened date to calculate';
        h += `<div class="cf"><div class="k">Hold Countdown</div><div class="v" style="padding-top:2px"><span class="tm-pill ${__feeMeta.cls}" title="${esc(__feeTitle)}" style="margin-left:6px">${esc(__feeMeta.text)}</span></div></div>`;
      }
      h += '</div>';

      if(!e.closed){
        h += '<div class="sec" style="margin-top:6px">Checklist</div><ul class="ck">';
        if(e.checklist&&e.checklist.length){
          e.checklist.forEach((c,ci)=>{
            h += `<li><button type="button" role="checkbox" aria-checked="${!!c.done}" aria-label="${esc(c.text)}" class="ckb${c.done?' dn':''}" onclick="event.stopPropagation();toggleCk('${e.id}',${ci})"></button><span class="ck-text${c.done?' dn':''}">${esc(c.text)}</span><button type="button" aria-label="Remove checklist task" class="ck-del" onclick="event.stopPropagation();rmCk('${e.id}',${ci})">×</button></li>`;
          });
        }
        h += '</ul><div class="ck-add-shell">';
        h += isInlineOpen(e.id,'checklist')
          ? `<div class="inline-form" onclick="event.stopPropagation()"><div class="ck-add"><input id="ck_${e.id}" placeholder="Add step..." onclick="event.stopPropagation()" onkeydown="if(event.key==='Enter'){event.stopPropagation();addCk('${e.id}')}" /></div><div class="inline-actions"><button class="inline-btn primary" onclick="event.stopPropagation();addCk('${e.id}')">Add</button><button class="inline-btn secondary" onclick="event.stopPropagation();clearInlineInputs('${e.id}','checklist')">Reset</button><button class="inline-btn ghost" onclick="event.stopPropagation();toggleInlineForm('${e.id}','checklist',false)">Cancel</button></div></div>`
          : `<button class="inline-trigger" onclick="event.stopPropagation();toggleInlineForm('${e.id}','checklist',true)">+ Add checklist step</button>`;
        h += '</div>';
        h += '<div class="sec" style="margin-top:8px">Mini Countdown Timers</div><ul class="tm">';
        const __timers=sortCustomTimers(normalizeTimerList(e.customTimers||[]).filter(t=>!isDeletedTimer(e,t)));
        const __timerEditId=inlineStateFor(e.id).timerEdit||'';
        const __editTimer=__timers.find(t=>t.id===__timerEditId)||null;
        if(__timers.length){
          __timers.forEach((t)=>{const meta=timerCountdownMeta(t);h += `<li><button type="button" role="checkbox" aria-checked="${!!t.done}" aria-label="${esc(t.text||'Timer')}" class="ckb${t.done?' dn':''}" onclick="event.stopPropagation();toggleTimer('${e.id}','${t.id||''}')"></button><div class="tm-main"><div class="tm-title${t.done?' dn':''}">${esc(t.text||'Timer')}</div><div class="tm-sub">${timerMetaLine(t)}</div></div><span class="tm-pill ${meta.cls}">${esc(meta.text)}</span><button type="button" class="tm-edit-btn" onclick="event.stopPropagation();openTimerEditor('${e.id}','${t.id||''}')">Edit</button><button type="button" aria-label="Remove timer" class="ck-del" onclick="event.stopPropagation();rmTimer('${e.id}','${t.id||''}')">×</button></li>`;});
        }else{
          h += '<li><div class="tm-main"><div class="tm-sub">Add a custom due date for bank-specific requirements.</div></div></li>';
        }
        h += '</ul><div class="tm-add-shell">';
        const __timerKind=inlineStateFor(e.id).timerKind==='days'?'days':'due';
        const __timerKindLabel=__timerKind==='days'?'Start Date + Days Timer':'Due date';
        const __timerHelp=__timerKind==='days'?'Use this when the bank says “hold for 60 days” or “complete within 90 days.”':'Use this when you already know the exact deadline date.';
        h += isInlineOpen(e.id,'timer')
          ? `<div class="inline-form"><div class="tc-label timer-kind-label" style="margin-bottom:8px">${__timerKindLabel}</div><div class="tm-add" style="${__timerKind==='due'?'grid-template-columns:minmax(0,1fr) minmax(0,.75fr)':''}"><input id="tm_txt_${e.id}" placeholder="${__timerKind==='days'?'e.g. 60-day hold ends':'e.g. Last day to deposit'}"><input id="tm_start_${e.id}" type="date" title="${__timerKind==='days'?'Start date':'Due date'}"><input id="tm_days_${e.id}" type="${__timerKind==='days'?'number':'hidden'}" inputmode="numeric" min="1" placeholder="Days" onkeydown="if(event.key==='Enter'){upsertTimer('${e.id}')}"></div><div class="tm-sub timer-kind-help" style="margin-top:6px">${__timerHelp}</div><div class="inline-actions"><button class="inline-btn primary" onclick="upsertTimer('${e.id}')">Add timer</button><button class="inline-btn secondary" onclick="clearInlineInputs('${e.id}','timer')">Reset</button><button class="inline-btn ghost" onclick="toggleInlineForm('${e.id}','timer',false)">Cancel</button></div></div>`
          : `<button class="inline-trigger" onclick="toggleInlineForm('${e.id}','timer',true)">+ Add mini timer</button>`;
        h += '</div>';
      }

      if(e.notes) h += `<div class="card-notes" style="white-space:pre-wrap;font-size:12px;line-height:1.6">${esc(e.notes)}</div>`;
      h += renderAnalyzedTermsCard(e);
      h += '';

      h += '<div class="card-btns">';
      h += actionBtn('edit',I.edit,'Edit',`event.stopPropagation();openEdit('${e.id}')`);
      if(!e.closed&&!e.bonusRecd) h += actionBtn('rcv',I.shieldCheck,(e.reqMet?'Update Req':'Req Met'),`event.stopPropagation();openReqMet('${e.id}')`);
      if(!e.closed) h += actionBtn('rcv',I.gift,(e.bonusRecd?'Update bonus receipt':'Received'),`event.stopPropagation();openRcv('${e.id}')`);
      if(!e.closed) h += actionBtn('cls',I.lock,'Close',`event.stopPropagation();closeAcct('${e.id}')`);
      h += actionBtn('del',I.trash,'Delete',`event.stopPropagation();delEntry('${e.id}')`);
      h += '</div></div>';
    }

    h += '</div>';
  });

  const attentionSug=getAttentionSuggestions();
  const churnSug=getChurnSuggestions();
  if(attentionSug.length||churnSug.length){
    h += '<div class="sec">Suggested next</div>';
    h += '<div class="sug-split">';
    h += '<div class="sug-panel"><div class="sug-panel-h">Needs attention • '+attentionSug.length+' item'+(attentionSug.length!==1?'s':'')+'</div>'+(attentionSug.length?attentionSug.map(s=>`<div class="sug-c">${bankLogo(s.bank,true)}<div class="s-info"><div class="nm">${esc(s.bank)}</div>${s.showBonus&&s.bonus?`<div class="sub">${fM(s.bonus)}</div>`:''}<div class="rsn">${esc(s.rsn)}</div></div></div>`).join(''):'<div class="sug-empty">No urgent items.</div>')+'</div>';
    h += '<div class="sug-panel"><div class="sug-panel-h">Least days to churn</div>'+(churnSug.length?churnSug.map(s=>`<div class="sug-c">${bankLogo(s.bank,true)}<div class="s-info"><div class="nm">${esc(s.bank)}</div>${s.showBonus&&s.bonus?`<div class="sub">${fM(s.bonus)}</div>`:''}<div class="rsn">${esc(s.rsn)}</div></div></div>`).join(''):'<div class="sug-empty">Nothing cooling down yet.</div>')+'</div>';
    h += '</div>';
  }

  return h;
}

/* Tax estimates are read-only projections. Inputs are memory-only unless the
 * user explicitly remembers that year's scenario on this device. The optional
 * profile is separate from account history, backups, CSV, AI and cloud sync. */
const TAX_ESTIMATE_PROFILE_KEY='bt_tax_estimate_profile_v1';
const taxEstimateDrafts=Object.create(null);
const taxProfileFields=['filingStatus','otherIncome','excludedBonus','deduction','withholding','payments','qualifiedOvertime','stateResidence','stateWithholding','statePayments','stateDeduction'];
function emptyTaxDraft(){return Object.fromEntries(taxProfileFields.map(k=>[k,'']))}
function validateTaxProfile(year,value){
 if(!window.BTFederalTax?.years.includes(Number(year))||!value||typeof value!=='object'||Array.isArray(value))return null;
 const d=emptyTaxDraft(),at=Date.parse(value.savedAt);
 if(!Number.isFinite(at)||at>Date.now()+60000||!Object.hasOwn(window.BTFederalTax.status,value.filingStatus))return null;
 for(const k of taxProfileFields){const v=value[k]??'';if(typeof v!=='string'||v.length>32)return null;
  if(k==='filingStatus'){if(!Object.hasOwn(window.BTFederalTax.status,v))return null}
  else if(k==='stateResidence'){if(!['','MO-full-year','other'].includes(v))return null}
  else if(v!==''&&(!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(v)||!Number.isFinite(Number(v))||Number(v)>1000000000))return null;
  d[k]=v;
 }
 if(d.otherIncome==='')return null;
 return{...d,savedAt:new Date(at).toISOString()};
}
function taxProfileStore(){try{const o=JSON.parse(localStorage.getItem(TAX_ESTIMATE_PROFILE_KEY)||'{}');return o.schemaVersion===1&&o&&typeof o==='object'?o:{schemaVersion:1,years:{},returnBases:{}}}catch{return{schemaVersion:1,years:{},returnBases:{}}}}
function taxReadProfiles(){const o=taxProfileStore(),out={};for(const y of window.BTFederalTax?.years||[]){const valid=validateTaxProfile(y,o.years?.[y]);if(valid)out[y]=valid}return out}
function validateReturnBasis(o,year){
 if(!o||typeof o!=='object'||Number(o.year)!==Number(year)||!window.BTFederalTax?.returnYears.includes(Number(year))||Number(year)>=new Date().getFullYear()||!['MO','other'].includes(o.state))return null;
 const f=String(o.federalRate),s=String(o.stateRate);
 if(!['10','12','22','24','32','35','37'].includes(f)||!(/^(?:\d{1,3}(?:\.\d{1,2})?|\.\d{1,2})$/.test(s))||Number(s)+Number(f)>100)return null;
 if(o.state==='MO'&&(!['0','2','2.5','3','3.5','4','4.5',Number(year)===2024?'4.8':'4.7'].includes(s)||Number(year)>2026))return null;
 return{year:Number(year),federalRate:f,stateRate:s,state:o.state};
}
function taxReadReturnBases(){const out={},o=taxProfileStore().returnBases;for(const y of window.BTFederalTax?.returnYears||[]){const v=validateReturnBasis(o?.[y],y);if(v)out[y]=v}return out}
function taxReturnBasis(year=taxYear){const bases=taxReadReturnBases(),latest=Object.keys(bases).map(Number).filter(y=>y<=Number(year)).sort((a,b)=>b-a)[0];return bases[latest]||null}
function taxWriteProfileStore(years,returnBases){
 if(Object.keys(years).length||Object.keys(returnBases).length)localStorage.setItem(TAX_ESTIMATE_PROFILE_KEY,JSON.stringify({schemaVersion:1,years,returnBases}));
 else localStorage.removeItem(TAX_ESTIMATE_PROFILE_KEY);
}
function taxGetProfile(year){return taxReadProfiles()[year]||null}
function taxEstimateDraft(year=taxYear){
 if(!taxEstimateDrafts[year]){const saved=taxGetProfile(year);taxEstimateDrafts[year]={...emptyTaxDraft(),...Object.fromEntries(taxProfileFields.map(k=>[k,saved?.[k]||'']))}}
 return taxEstimateDrafts[year];
}
let taxProfileNotice='';
function taxRememberEstimate(){
 const draft=taxEstimateDraft(),profile=validateTaxProfile(taxYear,{...draft,savedAt:new Date().toISOString()});
 if(!profile||!taxEstimateInputs().ok){taxProfileNotice='Enter valid filing status and annual income before remembering.';R();return false}
 try{const years=taxReadProfiles();years[taxYear]=profile;taxWriteProfileStore(years,taxReadReturnBases());if(JSON.stringify(taxGetProfile(taxYear))!==JSON.stringify(profile))throw Error('readback');taxProfileNotice='Saved on this device only.';R();return true}catch{taxProfileNotice='Could not save on this device. Your estimate is still available in this session.';R();return false}
}
function taxForgetEstimate(year){try{const years=taxReadProfiles();if(Object.hasOwn(years,year))delete years[year];else return true;taxWriteProfileStore(years,taxReadReturnBases());return !taxGetProfile(year)}catch{return false}}
function taxProfileCaption(){
 const saved=taxGetProfile(taxYear);
 if(!saved)return'Inputs are not saved unless you choose Remember on this device.';
 const date=saved.savedAt.slice(0,10),dirty=taxProfileFields.some(k=>String(taxEstimateDraft()[k]||'')!==saved[k]);
 return 'Saved locally · '+date+(dirty?' · unsaved changes':Date.now()-Date.parse(saved.savedAt)>30*86400000?' · review assumptions':'')+'.';
}
/* Private tax setup: consume only a bounded URL fragment, never network or
 * bank data. Require review before writing the existing excluded local key. */
let taxSetupLinkReview=null,taxSetupLinkNotice='';
function taxSetupLinkStage(payload){
 const v=window.BTTaxPayImport.readSetup(payload);
 taxSetupLinkReview=v;taxSetupLinkNotice='';window.btTaxLinkPending=true;
 taxYear=v.taxYear;expanded=null;tab='tax';_sp=0;
 const current=document.querySelector('.scroll');if(current)current.scrollTop=0;
 R();return true;
}
function taxSetupLinkHandle(){
 const h=String(window.location?.hash||'');
 if(!h.startsWith('#bttax='))return false;
 // Strip the sensitive fragment before rendering any UI. Fragments are not
 // included in HTTP requests; no raw fragment is saved or logged by this app.
 try{window.history.replaceState(window.history.state??null,'',window.location.pathname+window.location.search);
  if(window.location.hash)throw Error('fragment not cleared');
 }catch{taxSetupLinkReview=null;window.btTaxLinkPending=false;taxSetupLinkNotice='Could not safely clear this setup link. Close it and try again.';tab='tax';R();return false}
 try{return taxSetupLinkStage(window.BTTaxPayImport.decodeSetupHash(h))}
 catch{taxSetupLinkReview=null;window.btTaxLinkPending=false;taxSetupLinkNotice='This private tax setup link is invalid or expired. Request a new link.';tab='tax';R();return false}
}
function taxSetupLinkCancel(){
 taxSetupLinkReview=null;taxSetupLinkNotice='Setup dismissed. No tax inputs or bank records changed.';window.btTaxLinkPending=false;R();
}
function taxSetupLinkApply(){
 const p=taxSetupLinkReview;if(!p)return false;
 try{window.BTTaxPayImport.readSetup(p)}catch{return false}
 const year=p.taxYear,candidate={...taxEstimateDraft(year),filingStatus:p.filingStatus,stateResidence:p.stateResidence,otherIncome:String(p.annualOrdinaryIncome)};
 const bonusAmount=taxEntriesForYear(year).reduce((sum,e)=>sum+Number(e.bonus||0),0);
 const basis=window.BTFederalTax.estimate({year,...candidate,bonusAmount:Math.round(bonusAmount*100)/100});
 const profile=validateTaxProfile(year,{...candidate,savedAt:new Date().toISOString()});
 if(!basis.ok||!profile){taxSetupLinkNotice='Your existing adjustments need review before this estimate can be saved. No changes were made.';R();return false}
 let previous,readBefore=false;
 try{
  previous=localStorage.getItem(TAX_ESTIMATE_PROFILE_KEY);readBefore=true;
  const years=taxReadProfiles(),returns=taxReadReturnBases();years[year]=profile;
  taxWriteProfileStore(years,returns);
  if(JSON.stringify(taxGetProfile(year))!==JSON.stringify(profile))throw Error('readback');
 }catch{
  if(readBefore)try{if(previous===null)localStorage.removeItem(TAX_ESTIMATE_PROFILE_KEY);else localStorage.setItem(TAX_ESTIMATE_PROFILE_KEY,previous)}catch{}
  taxSetupLinkNotice='Could not verify the device save. Review your settings and try again.';R();return false;
 }
 taxEstimateDrafts[year]={...candidate};delete taxPayAccepted[year];taxPayImportState=null;
 taxSetupLinkReview=null;window.btTaxLinkPending=false;taxSetupLinkNotice='Income estimate saved on this device. Bonus taxes now update automatically.';
 taxProfileNotice='Saved on this device only.';taxYear=year;R();return true;
}
function renderTaxSetupLinkReview(){
 const p=taxSetupLinkReview;
 if(!p)return taxSetupLinkNotice?'<p class="bt-tax-link-note" role="status">'+esc(taxSetupLinkNotice)+'</p>':'';
 const old=taxEstimateDraft(p.taxYear),money=taxPayMoney;
 const residence=p.stateResidence==='MO-full-year'?'Missouri, full year':'Other / part-year or multi-state';
 const previous=old.otherIncome!==''?'<p class="bt-tax-help">Replaces the existing '+p.taxYear+' income estimate ('+esc(money(Number(old.otherIncome)))+'), filing status and residence. Existing withholding, deductions, other years and bank records stay unchanged.</p>':'<p class="bt-tax-help">Only the selected year’s income estimate, filing status and residence will be saved. No bank records are modified.</p>';
 return '<section class="bt-tax-link-review" aria-label="Review private tax setup"><span class="bt-tax-eyebrow">PRIVATE TAX SETUP · '+p.taxYear+'</span><h2>Review and apply your pay estimate</h2><p>Projected annual non-bonus taxable income before standard deduction, based on pay through '+esc(p.asOfDate)+'.</p><strong>'+money(p.annualOrdinaryIncome)+'</strong><div class="bt-tax-link-assumptions"><span>Filing status <b>'+esc(window.BTFederalTax.status[p.filingStatus])+'</b></span><span>State residence <b>'+esc(residence)+'</b></span></div>'+previous+
 '<p class="bt-tax-help">Confirm these assumptions are correct. This estimate is not a filed return or actual tax bill. The private link has been removed from the address bar.</p>'+
 '<button type="button" class="bt-tax-profile-button" onclick="taxSetupLinkApply()">Apply &amp; remember on this device</button><button type="button" class="bt-tax-quick-reset" onclick="taxSetupLinkCancel()">Cancel</button>'+(taxSetupLinkNotice?'<p class="bt-tax-link-note" role="alert">'+esc(taxSetupLinkNotice)+'</p>':'')+'</section>';
}
if(typeof window.addEventListener==='function'){
 window.addEventListener('hashchange',taxSetupLinkHandle);
 // App markup, tax estimator and renderer must all be ready before staging.
 setTimeout(taxSetupLinkHandle,0);
}
/* Paycheck JSON imports are temporary, review-first and never written to
 * tracker, archive, financial history, localStorage or R2. */
let taxPayImportState=null;
const taxPayAccepted=Object.create(null); // session-only: no storage or cloud sync
function taxPayMoney(n){return new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:2}).format(n)}
function taxPayDelta(value){return (value>=0?'+':'−')+taxPayMoney(Math.abs(value))}
function taxPayCurrentPrevious(year){return taxPayAccepted[year]||null}
function taxPayProjection(row){
 return window.BTTaxPayImport.project(row,{previous:taxPayCurrentPrevious(row.taxYear)?.row});
}
function taxPayRender(){
 const node=document.getElementById('bt-tax-pay-upload');
 if(node)node.innerHTML=renderTaxJsonPanel();
}
function taxPayImportError(message){
 taxPayImportState={error:String(message||'Could not read this pay file.')};
 taxPayRender();
}
function taxLoadJsonFile(input){
 const file=input?.files?.[0];
 if(input)input.value='';
 if(!file)return;
 if(file.size>16384||file.size===0){taxPayImportError('Choose a JSON pay snapshot file under 16 KB.');return}
 if(!/\.json$/i.test(file.name)){taxPayImportError('Choose a .json pay snapshot file.');return}
 const reader=new FileReader();
 reader.onload=()=>{
  try{
   const row=window.BTTaxPayImport.read(JSON.parse(reader.result));
   const previous=taxPayCurrentPrevious(row.taxYear);
   const projection=taxPayProjection(row);
   taxPayImportState={row,projection,previous,stale:!!(previous&&row.asOfDate<previous.row.asOfDate),
    scheduleDraft:{payFrequency:row.payFrequency||'',nextPayDate:row.nextPayDate||'',
     federalTaxableWagesPerPaycheck:row.federalTaxableWagesPerPaycheck??'',
     federalIncomeTaxWithheldPerPaycheck:row.federalIncomeTaxWithheldPerPaycheck??''}};
   taxPayRender();
  }catch(error){taxPayImportError(error?.message||'Invalid pay JSON.')}
 };
 reader.onerror=()=>taxPayImportError('Could not open the file. Please select it again.');
 reader.readAsText(file);
}
function taxPayUpdateRow(fields){
 const state=taxPayImportState;
 const row=window.BTTaxPayImport.read({...state.row,...fields});
 state.row=row;state.projection=taxPayProjection(row);state.applied=false;
 state.stale=!!(state.previous&&row.asOfDate<state.previous.row.asOfDate);
 return row;
}
function taxPayWageOverride(value){
 const state=taxPayImportState;
 if(!state?.row)return false;
 try{
  const raw=String(value??'').trim();
  if(raw&&!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(raw))throw Error('Enter nonnegative dollars and cents.');
  taxPayUpdateRow({federalTaxableWagesYtd:raw?Number(raw):null});
  state.wageError='';
 }catch(err){state.wageError=String(err?.message||'Check the wages amount.');}
 taxPayRender();
 return !state.wageError;
}
function taxPayScheduleField(field,value){
 const state=taxPayImportState;
 if(!state?.row||!['payFrequency','nextPayDate','federalTaxableWagesPerPaycheck','federalIncomeTaxWithheldPerPaycheck'].includes(field))return false;
 const d=state.scheduleDraft||(state.scheduleDraft={payFrequency:'',nextPayDate:'',federalTaxableWagesPerPaycheck:'',federalIncomeTaxWithheldPerPaycheck:''});
 d[field]=String(value??'').trim();
 state.applied=false;
 try{
  const hasFreq=!!d.payFrequency,hasDate=!!d.nextPayDate;
  if(hasFreq!==hasDate){
   state.scheduleError='Add both pay frequency and your next payday, or clear both.';
  }else{
   const fields={payFrequency:hasFreq?d.payFrequency:null,nextPayDate:hasDate?d.nextPayDate:null};
   for(const key of ['federalTaxableWagesPerPaycheck','federalIncomeTaxWithheldPerPaycheck']){
    const v=d[key];
    if(v&&!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(v))throw Error('Per-paycheck amounts must be nonnegative dollars and cents.');
    fields[key]=v?Number(v):null;
   }
   taxPayUpdateRow(fields);state.scheduleError='';
  }
 }catch(err){state.scheduleError=String(err?.message||'Check the pay schedule.');}
 taxPayRender();
 return !state.scheduleError;
}
function taxPayEstimateFor(projection,year){
 const d=taxEstimateDraft(year),yrE=taxEntriesForYear(year);
 return window.BTFederalTax?.estimate({year,filingStatus:d.filingStatus||'',otherIncome:projection.annualIncome,
   bonusAmount:yrE.reduce((sum,e)=>sum+Number(e.bonus||0),0),
   excludedBonus:d.excludedBonus,deduction:d.deduction,qualifiedOvertime:d.qualifiedOvertime,
   withholding:projection.annualFederalWithholding===null?'':projection.annualFederalWithholding,
   payments:d.payments})||{ok:false};
}
function taxPayApply(){
 const st=taxPayImportState;
 if(!st?.row||!st.projection||st.wageError||st.scheduleError||st.stale)return false;
 const {row,projection}=st;
 const d=taxEstimateDraft(row.taxYear);
 d.otherIncome=String(projection.annualIncome);
 d.withholding=projection.annualFederalWithholding===null?'':String(projection.annualFederalWithholding);
 taxPayAccepted[row.taxYear]={row,projection};
 taxPayImportState={...st,applied:true};
 taxYear=row.taxYear;
 R();
 return true;
}
function taxPayRemove(){taxPayImportState=null;taxPayRender()}
function renderTaxJsonPanel(){
 const st=taxPayImportState||{};
 let h='<div class="bt-tax-pay"><div class="bt-tax-pay-head"><div><strong>Update paycheck estimate</strong><small>Send a pay screenshot to ChatGPT, then import its reviewed JSON.</small></div></div>';
 h+='<input type="file" id="bt-tax-file" accept=".json,application/json" aria-label="Choose pay snapshot JSON" hidden onchange="taxLoadJsonFile(this)">';
 h+='<button type="button" class="bt-tax-pay-choose" onclick="document.getElementById(\'bt-tax-file\').click()">Choose JSON file</button>';
 if(st.error)h+='<p class="bt-tax-pay-error" role="alert">'+esc(st.error)+'</p>';
 if(st.row&&st.projection){
  const x=st.row,p=st.projection,d=st.scheduleDraft||{};
  const basis=p.wageBasis==='federal-taxable-wages'?'Federal taxable wages on pay file':p.wageBasis==='gross-less-pretax-proxy'?'Gross less reported pre-tax deductions (approximation)':'Gross pay only (rough proxy)';
  h+='<div class="bt-tax-pay-review"><div class="bt-tax-pay-date"><b>Pay snapshot · '+esc(x.asOfDate)+'</b><span>'+esc(String(x.taxYear))+' YTD</span></div><dl>';
  h+='<div><dt>Gross pay YTD</dt><dd>'+taxPayMoney(x.grossPayYtd)+'</dd></div>';
  if(x.preTaxDeductionsYtd!==null)h+='<div><dt>Pre-tax deductions YTD</dt><dd>'+taxPayMoney(x.preTaxDeductionsYtd)+'</dd></div>';
  h+='<div><dt>Federal withholding YTD</dt><dd>'+(x.federalIncomeTaxWithheldYtd===null?'Not shown':taxPayMoney(x.federalIncomeTaxWithheldYtd))+'</dd></div></dl>';
  h+='<details class="bt-tax-wage-review"'+(st.wageError?' open':'')+'><summary>Have exact federal taxable wages? <small>Optional</small></summary><label for="bt-tax-wage-ytd">Federal taxable wages YTD (from paystub)<input id="bt-tax-wage-ytd" aria-label="Federal taxable wages year to date" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Leave blank for estimated wages" value="'+(x.federalTaxableWagesYtd??'')+'" onchange="taxPayWageOverride(this.value)"></label><small>Enter this only when your paystub lists it separately. It can differ from gross less pre-tax deductions.</small>'+(st.wageError?'<p class="bt-tax-pay-error" role="alert">'+esc(st.wageError)+'</p>':'')+'</details>';
  h+='<details class="bt-tax-pay-schedule"'+(st.scheduleError?' open':'')+'><summary>Improve year-end projection <small>Optional</small></summary><p>For a pay-period estimate, enter your schedule and next payday. Exact per-paycheck amounts can be entered if your stub shows them. Otherwise, a newer snapshot can establish a recent trend.</p>';
  h+='<div class="bt-tax-pay-fields"><label>Pay frequency<select id="bt-tax-frequency" aria-label="Pay frequency" onchange="taxPayScheduleField(\'payFrequency\',this.value)"><option value="">Not provided</option>'+[['weekly','Every week'],['biweekly','Every two weeks'],['monthly','Once a month']].map(([v,n])=>'<option value="'+v+'"'+(d.payFrequency===v?' selected':'')+'>'+n+'</option>').join('')+'</select></label>';
  h+='<label>Next payday<input id="bt-tax-next-pay" aria-label="Next payday" type="date" value="'+esc(d.nextPayDate||'')+'" onchange="taxPayScheduleField(\'nextPayDate\',this.value)"></label>';
  h+='<label>Expected taxable wages / paycheck<input type="number" id="bt-tax-pay-wage" aria-label="Expected taxable wages per paycheck" min="0" step="0.01" inputmode="decimal" placeholder="Optional" value="'+esc(d.federalTaxableWagesPerPaycheck??'')+'" onchange="taxPayScheduleField(\'federalTaxableWagesPerPaycheck\',this.value)"></label>';
  h+='<label>Expected federal withholding / paycheck<input type="number" id="bt-tax-pay-fed" aria-label="Expected federal withholding per paycheck" min="0" step="0.01" inputmode="decimal" placeholder="Optional" value="'+esc(d.federalIncomeTaxWithheldPerPaycheck??'')+'" onchange="taxPayScheduleField(\'federalIncomeTaxWithheldPerPaycheck\',this.value)"></label></div>';
  if(st.scheduleError)h+='<p class="bt-tax-pay-error" role="alert">'+esc(st.scheduleError)+'</p>';
  h+='</details>';
  const method=p.projectionMethod==='pay-period-entered'?'Paycheck-based · amounts provided':p.projectionMethod==='pay-period-trend'?'Paycheck-based · recent YTD trend':p.projectionMethod==='pay-period-withholding-only'?'Calendar wage average; paycheck withholding':'Calendar-day average';
  h+='<div class="bt-tax-pay-projection"><strong>Year-end projection</strong><span>'+esc(method)+'</span><p><b>Annual wages:</b> '+taxPayMoney(p.annualIncome)+'<br><b>Annual federal withholding:</b> '+(p.annualFederalWithholding===null?'Not available':taxPayMoney(p.annualFederalWithholding))+'</p></div>';
  h+='<p class="bt-tax-pay-note">Income basis: '+esc(basis)+'. '+(p.remainingPaychecks!==null?p.remainingPaychecks+' scheduled paycheck(s) remain in '+x.taxYear+'. ':'')+(p.projectionMethod==='calendar-average'?'Estimated using '+p.daysElapsed+' elapsed days of '+p.daysInYear+'. ':'')+'Future wages, bonuses, payroll changes and withholding may differ. Exact W-2 wages are not confirmed by this projection.</p>';
  if(st.previous){
   const o=st.previous;
   if(st.stale)h+='<p class="bt-tax-pay-error" role="alert">This is older than the last accepted snapshot ('+esc(o.row.asOfDate)+'). Import a newer or same-date correction instead.</p>';
   else {
    h+='<div class="bt-tax-pay-compare"><b>Change since '+esc(o.row.asOfDate)+'</b><div><span>YTD wages</span><strong>'+taxPayDelta(p.wageYtd-o.projection.wageYtd)+'</strong></div>';
    if(p.federalWithheldYtd!==null&&o.projection.federalWithheldYtd!==null)h+='<div><span>YTD federal withholding</span><strong>'+taxPayDelta(p.federalWithheldYtd-o.projection.federalWithheldYtd)+'</strong></div>';
    h+='<div><span>Projected annual wages</span><strong>'+taxPayDelta(p.annualIncome-o.projection.annualIncome)+'</strong></div>';
    if(p.annualFederalWithholding!==null&&o.projection.annualFederalWithholding!==null)h+='<div><span>Projected annual withholding</span><strong>'+taxPayDelta(p.annualFederalWithholding-o.projection.annualFederalWithholding)+'</strong></div>';
    const before=taxPayEstimateFor(o.projection,x.taxYear),after=taxPayEstimateFor(p,x.taxYear);
    if(before.ok&&after.ok&&before.balance!==null&&after.balance!==null)h+='<div><span>Potential federal balance change</span><strong>'+taxPayDelta(after.balance-before.balance)+'</strong></div>';
    h+='<small>YTD changes are differences, not additional income to add to earlier snapshots. Projected balance uses your current tax inputs and recorded bonuses.</small></div>';
   }
  }
  if(!st.applied&&!st.wageError&&!st.scheduleError&&!st.stale)h+='<button class="bt-tax-pay-apply" type="button" onclick="taxPayApply()">Use this estimate</button>';
  else if(st.applied)h+='<p class="bt-tax-pay-success" role="status">Pay snapshot applied. Your tax settings remain editable below.</p>';
  h+='<button type="button" class="bt-tax-pay-remove" onclick="taxPayRemove()">Dismiss pay snapshot</button></div>';
 }
 return h+'</div>';
}
function taxEstimateSet(field,value){
 if(!taxProfileFields.includes(field))return false;
 taxEstimateDraft()[field]=String(value??'');
 taxProfileNotice='';
 const node=document.getElementById('bt-tax-live');
 if(node)node.innerHTML=renderTaxEstimateResult();
 const quick=document.getElementById('bt-bonus-tax-live');if(quick)quick.innerHTML=renderQuickTaxResult();
 const status=document.getElementById('bt-tax-profile-caption');
 if(status)status.textContent=taxProfileCaption();
 return true;
}
function taxEstimateReset(){const cleared=taxForgetEstimate(taxYear);taxEstimateDrafts[taxYear]=emptyTaxDraft();delete taxPayAccepted[taxYear];taxPayImportState=null;taxProfileNotice=cleared?'':'Inputs cleared for this session, but the saved device copy could not be removed.';R()}
function taxEstimateScenario(){
 const d=taxEstimateDraft(),receipts=taxEntriesForYear(taxYear);
 const income=Math.round(receipts.reduce((sum,e)=>sum+Number(e.bonus||0),0)*100)/100;
 return{year:taxYear,...d,bonusAmount:income,receiptCount:receipts.length};
}
function taxEstimateInputs(){return window.BTFederalTax?.estimate(taxEstimateScenario())||{ok:false,reason:'unavailable'}}
// Quick view shows only bonus increment. A current-year scenario explicitly
// entered by the user wins over a confirmed prior-return marginal-rate basis.
// No income/filing/residence fact or default tax rate is invented.
let taxReturnDraft={year:'',filingStatus:'',federalTaxable:'',state:'',stateTaxable:'',stateRate:''};
let taxQuickNotice='',taxQuickOpen=false;
function taxQuickPlan(){
 const input=taxEstimateScenario(),f=window.BTFederalTax?.estimate(input),m=window.BTFederalTax?.estimateMissouri(input),prior=taxReturnBasis();
 if(f?.ok){
  const state=m?.ok?m.bonusTax:null,federal=f.bonusTax,combined=state===null?null:Math.round((federal+state)*100)/100;
  return{ok:true,gross:input.bonusAmount,federal,state,combined,net:combined===null?null:Math.round((input.bonusAmount-combined)*100)/100,basis:'current',stateReason:m?.reason};
 }
 const r=window.BTFederalTax?.bonusReserve({bonusAmount:input.bonusAmount,federalRate:prior?.federalRate??'',stateRate:prior?.stateRate??''})||{ok:false};
 return{...r,basis:prior?'return':'none',prior};
}
function taxReturnSet(field,value){
 if(!Object.hasOwn(taxReturnDraft,field))return;
 taxReturnDraft[field]=String(value??'');taxQuickNotice='';
 if(field==='state'||field==='year')R();
}
function taxReturnRemember(){
 const result=window.BTFederalTax?.lastReturnRates(taxReturnDraft),v=validateReturnBasis(result,result?.year);
 if(!result?.ok||!v){taxQuickNotice='Enter a completed return year, filing status, federal taxable income and applicable state details.';R();return false}
 try{const bases=taxReadReturnBases();bases[v.year]=v;taxWriteProfileStore(taxReadProfiles(),bases);
 if(JSON.stringify(taxReadReturnBases()[v.year])!==JSON.stringify(v))throw Error('readback');
 taxReturnDraft={year:'',filingStatus:'',federalTaxable:'',state:'',stateTaxable:'',stateRate:''};taxQuickNotice='Filed-return bracket estimates saved on this device.';R();return true}catch{taxQuickNotice='Could not save the return-based estimate.';R();return false}
}
function taxReturnClear(){
 const prior=taxReturnBasis();if(!prior)return;
 try{const bases=taxReadReturnBases();delete bases[prior.year];taxWriteProfileStore(taxReadProfiles(),bases);taxQuickNotice='Selected filed-return estimate removed.'}catch{taxQuickNotice='Could not remove the saved estimate.'}R();
}
function taxOpenPaySetup(){
 for(const selector of ['.bt-tax-advanced','.bt-tax-setup','.bt-tax-import']){const el=document.querySelector(selector);if(el)el.open=true}
 document.getElementById('bt-tax-status')?.scrollIntoView({block:'center',behavior:'smooth'});
}
function renderQuickTaxResult(){
 const r=taxQuickPlan(),money=taxPayMoney;
 if(!r.ok)return '<div class="bt-tax-wait">Check recorded bonus amounts.</div>';
 const fmt=n=>n===null?'Not estimated':money(n);
 const basis=r.basis==='current'?'Based on your '+taxYear+' income estimate and deductions':r.basis==='return'?'Based on your '+r.prior.year+' filed-return tax brackets':'No confirmed tax basis yet';
 const fNote=r.basis==='return'?r.prior.federalRate+'% prior-return marginal rate':r.basis==='current'?'Incremental federal income tax':'Set up income or filed return';
 const sNote=r.basis==='return'?r.prior.stateRate+'% prior-return marginal rate'+(r.prior.state==='MO'?' · Missouri':''):r.basis==='current'?(r.state===null?taxStateReason(r.stateReason):'Incremental Missouri income tax'):'Set up applicable state tax';
 return '<div class="bt-bonus-tax-net"><span>Estimated take-home from bonuses</span><strong>'+fmt(r.net)+'</strong><small>'+esc(basis)+'</small></div>'+
 '<div class="bt-bonus-tax-lines"><div><span>Gross paid bonuses</span><b>'+money(r.gross)+'</b></div>'+
 '<div><span>Federal tax <small>'+esc(fNote)+'</small></span><b>'+fmt(r.federal)+'</b></div>'+
 '<div><span>State tax <small>'+esc(sNote)+'</small></span><b>'+fmt(r.state)+'</b></div>'+
 '<div class="bt-bonus-tax-total"><span>Estimated total tax to set aside</span><b>'+fmt(r.combined)+'</b></div></div>'+
 (r.combined===null?'<p class="bt-tax-help">Add your latest filed return below or use a current-year income estimate with confirmed state residency.</p><button type="button" class="bt-tax-profile-button" onclick="taxOpenPaySetup()">Use current-year pay snapshot</button>':'')+
 '<p class="bt-tax-help">Planning estimate only. Your actual additional tax may differ if income, brackets, deductions, state residence or tax rules change.</p>';
}
function renderQuickTaxSettings(){
 const d=taxReturnDraft,prior=taxReturnBasis(),years=(window.BTFederalTax?.returnYears||[]).filter(y=>y<new Date().getFullYear());
 const opts=(list,value)=>list.map(([v,label])=>'<option value="'+esc(v)+'"'+(String(v)===value?' selected':'')+'>'+esc(label)+'</option>').join('');
 const select=(key,label,id,options)=>'<label class="bt-tax-field" for="'+id+'"><span>'+label+'</span><select id="'+id+'" onchange="taxReturnSet(\''+key+'\',this.value)"><option value="">Choose</option>'+opts(options,d[key])+'</select></label>';
 const field=(key,label,id,limit)=>'<label class="bt-tax-field" for="'+id+'"><span>'+label+'</span><input id="'+id+'" type="number" min="0" max="'+limit+'" step="0.01" inputmode="decimal" placeholder="Enter amount" value="'+esc(d[key])+'" oninput="taxReturnSet(\''+key+'\',this.value)"></label>';
 let h='<details class="bt-tax-quick-settings"'+(taxQuickOpen?' open':'')+' ontoggle="taxDisclosure(this,\'quick\')"><summary>'+ (prior?'Latest filed return · '+prior.year:'Set up latest filed return')+' <small>One-time, private to this device</small></summary>';
 if(prior)h+='<p class="bt-tax-help">Saved '+prior.year+' marginal brackets: federal '+esc(prior.federalRate)+'%, state '+esc(prior.stateRate)+'%. Only rates and year are stored.</p>';
 h+='<div class="bt-tax-config">'+select('year','Filed tax return year','bt-tax-return-year',years.map(y=>[String(y),String(y)]))+select('filingStatus','Filing status on return','bt-tax-return-status',Object.entries(window.BTFederalTax?.status||{}))+field('federalTaxable','Federal taxable income (1040 line 15)','bt-tax-return-fed',1000000000)+select('state','State on return','bt-tax-return-state',[['MO','Missouri'],['other','Other state / confirmed rate']]);
 if(d.state==='MO')h+=field('stateTaxable','MO taxable income (your line 29Y or 29S)','bt-tax-return-mo',1000000000);
 if(d.state==='other')h+=field('stateRate','State marginal tax rate on return (%)','bt-tax-return-rate',100);
 h+='</div><p class="bt-tax-help">Use the latest completed return, not gross salary or the effective tax percentage. For Missouri use your own taxable-income column, not the combined spouse total. This is a prior-return rate estimate; a current-year income scenario, if provided, takes priority.</p><button type="button" class="bt-tax-profile-button" onclick="taxReturnRemember()">Save latest filed return basis</button>';
 if(prior)h+='<button type="button" class="bt-tax-quick-reset" onclick="taxReturnClear()">Remove this saved return basis</button>';
 return h+'<div class="bt-tax-foot"><a href="https://www.irs.gov/filing/federal-income-tax-rates-and-brackets" target="_blank" rel="noopener noreferrer">IRS rates ↗</a><a href="https://dor.mo.gov/taxation/individual/tax-types/income/year-changes/" target="_blank" rel="noopener noreferrer">Missouri rates ↗</a></div><p class="bt-tax-help" role="status">'+esc(taxQuickNotice)+'</p></details>';
}
function taxBalanceCard(label,result,money,state=false){
 if(!result.ok)return '<div class="bt-tax-due-card"><span>'+esc(label)+'</span><strong>Needs review</strong><small>'+esc(state?taxStateReason(result.reason):'Set up income estimate')+'</small></div>';
 const has=result.balance!==null,refund=has&&result.balance<0;
 const title=state?(has?(refund?'Possible Missouri refund':'Possible Missouri balance to pay'):'Missouri balance or refund'):(has?(refund?'Possible federal refund':'Possible federal balance to pay'):'Possible IRS balance or refund');
 return '<div class="bt-tax-due-card'+(state?'':' bt-tax-primary-balance')+'"><span>'+title+'</span><strong>'+(has?money(Math.abs(result.balance)):(state?'Enter MO withholding':'Enter projected withholding'))+'</strong><small>'+(state?'Estimated total Missouri income tax':'Estimated total federal income tax')+': '+money(state?result.stateTax:result.federalTax)+'</small></div>';
}
function taxStateReason(reason){
 return({'unsupported-state-year':'Missouri schedule not verified for this year.','state-residency':'Confirm full-year Missouri residency.','joint-allocation':'Combined MO return needs separate spouse income allocations.','state-deduction-needed':'Enter applicable Missouri deduction separately.','state-deduction':'Check Missouri deduction.','state-prepayments':'Check Missouri withholding and payments.'})[reason]||'Add valid annual income and filing status.';
}
function renderTaxEstimateResult(){
 const input=taxEstimateScenario(),result=window.BTFederalTax?.estimate(input)||{ok:false,reason:'unavailable'},state=window.BTFederalTax?.estimateMissouri(input)||{ok:false,reason:'unavailable'},money=taxPayMoney;
 if(!window.BTFederalTax?.years.includes(Number(taxYear)))return '<div class="bt-tax-wait">No IRS calculator for '+esc(taxYear)+' yet. Your bonus receipts remain available below; no future-year rates are assumed.</div>';
 const need={'filing-status':'Choose a filing status to begin.','other-income':'Enter your estimated full-year non-bonus ordinary income to calculate.','excluded-bonus':'Excluded bonus amount must be between $0 and recorded bonuses.','deduction':'Enter a valid deduction amount.','prepayments':'Check the withholding and payment amounts.','bonus-amount':'Check recorded bonus amounts.','qualified-overtime':'Enter a valid qualified overtime premium amount.','overtime-filing-status':'Married filing separately cannot claim this overtime deduction.'};
 if(!result.ok)return '<div class="bt-tax-wait" role="status">'+esc(need[result.reason]||'Add valid inputs to calculate.')+' <small>Open estimate settings below. No tax or refund is assumed.</small></div>';
 const accepted=taxPayAccepted[taxYear],p=accepted?.projection;
 const payrollMatches=p&&String(p.annualIncome)===input.otherIncome&&String(p.annualFederalWithholding??'')===input.withholding;
 const payrollSource=payrollMatches?(p.projectionMethod==='pay-period-trend'?'Recent paycheck trend':p.projectionMethod==='pay-period-entered'?'Paycheck amounts':p.projectionMethod==='pay-period-withholding-only'?'Paycheck withholding + calendar wages':'Calendar-average projection'):'Manual annual estimate';
 let h='<div class="bt-tax-result" aria-label="Estimated federal and Missouri tax summary"><div class="bt-tax-summary-label">Estimated additional tax on tracked bonuses</div>';
 h+='<div class="bt-tax-calc-grid"><div><span>Federal · IRS</span><strong>'+money(result.bonusTax)+'</strong><small>Additional tax on tracked bonuses</small></div>';
 h+='<div><span>Missouri · state</span><strong>'+(state.ok?money(state.bonusTax):'—')+'</strong><small>'+esc(state.ok?'Additional state income tax':taxStateReason(state.reason))+'</small></div></div>';
 if(state.ok)h+='<div class="bt-tax-reserve"><span>Estimated combined tax on bonuses</span><strong>'+money(result.bonusTax+state.bonusTax)+'</strong></div>';
 h+='<div class="bt-tax-summary-label">Estimated full-year balance</div><div class="bt-tax-due-grid">'+taxBalanceCard('Federal',result,money)+taxBalanceCard('Missouri',state,money,true)+'</div>';
 const savedProfile=taxGetProfile(taxYear);
 h+='<div class="bt-tax-result-trust"><span>Basis: '+esc(payrollSource)+(payrollMatches?' · YTD '+esc(accepted.row.asOfDate):'')+(savedProfile?' · '+esc(taxProfileCaption()):'')+'</span><small>All recorded Personal + Business bonus receipts. Withholding is required for a balance or refund estimate. Not a tax bill.</small></div>';
 if(result.qualifiedOvertime>0)h+='<p class="bt-tax-overtime-result">Estimated qualified overtime deduction: <b>'+money(result.overtimeDeduction)+'</b> from '+money(result.qualifiedOvertime)+' of reported eligible premium.'+(result.overtimePhaseoutEstimated?' Income exceeds the phaseout threshold; approximate MAGI needs review.':'')+'</p>';
 h+='<details class="bt-tax-math"><summary>How was this calculated?</summary><div>Federal ordinary taxable income: '+money(result.taxable)+'. Deduction: '+money(result.deduction)+(result.usedStandard?' (standard)':' (custom)')+'. Top bracket reached: '+Math.round(result.marginalRate*100)+'%. Bonus tax compares liability with and without '+money(result.taxableBonus)+' of recorded taxable bonuses.';
 if(state.ok)h+=' Missouri adjusted gross income proxy: '+money(state.agi)+'. State taxable income '+money(state.taxable)+'. Federal tax liability deduction '+money(state.federalDeduction)+' (not federal withholding). State chart rounded to whole dollars. Missouri does not use the federal overtime deduction here.';
 h+=' This is ordinary-income planning, not a prepared return.</div></details></div>';
 return h;
}
let taxSetupOpen=false,taxImportOpen=false,taxOptionsOpen=false,taxAdvancedOpen=false;
// Reproject dated receipts when a suspended browser tab becomes visible on
// another local day; never fetch, write or replace account history.
let taxRenderedDay='';
document.addEventListener?.('visibilitychange',()=>{if(!document.hidden&&tab==='tax'&&taxRenderedDay!==td())R()});

function taxDisclosure(el,name){if(!el?.isConnected)return;if(name==='setup')taxSetupOpen=el.open;else if(name==='import')taxImportOpen=el.open;else if(name==='options')taxOptionsOpen=el.open;else if(name==='quick')taxQuickOpen=el.open;else if(name==='advanced')taxAdvancedOpen=el.open}
function renderTaxEstimator(yrE,audience){
 const d=taxEstimateDraft();
 const keyById={'bt-tax-other':'otherIncome','bt-tax-exclude':'excludedBonus','bt-tax-deduct':'deduction','bt-tax-withheld':'withholding','bt-tax-paid':'payments','bt-tax-ot':'qualifiedOvertime','bt-tax-mo-withheld':'stateWithholding','bt-tax-mo-paid':'statePayments','bt-tax-mo-deduct':'stateDeduction'};
 const field=(id,label,desc,value)=>'<label class="bt-tax-field" for="'+id+'"><span>'+label+'</span><input id="'+id+'" type="number" min="0" max="1000000000" step="0.01" inputmode="decimal" placeholder="0.00" value="'+esc(value)+'" '+(desc?'aria-describedby="'+desc+'" ':'')+'oninput="taxEstimateSet(\''+keyById[id]+'\',this.value)"></label>';
 let h='<section class="bt-tax-estimator" aria-label="Federal and Missouri tax estimate"><div class="bt-tax-title"><div><span class="bt-tax-eyebrow">INCOME TAX · '+taxYear+'</span><h2>Bonus tax estimate</h2></div><span class="bt-tax-chip">Estimate only</span></div>';
 const scenario=taxEstimateScenario();
 h+='<p class="bt-tax-lead">Auto-updated from '+scenario.receiptCount+' paid receipt'+(scenario.receiptCount===1?'':'s')+' · Personal + Business. View filters do not change estimates.</p><div id="bt-bonus-tax-live" aria-live="polite">'+renderQuickTaxResult()+'</div>'+renderQuickTaxSettings();
 h+='<details class="bt-tax-advanced"'+(taxAdvancedOpen?' open':'')+' ontoggle="taxDisclosure(this,\'advanced\')"><summary>Use current-year income or pay snapshot <small>Optional · overrides prior-return rates</small></summary><div id="bt-tax-live" aria-live="polite">'+renderTaxEstimateResult()+'</div>';
 h+='<details class="bt-tax-setup"'+(taxSetupOpen?' open':'')+' ontoggle="taxDisclosure(this,\'setup\')"><summary>Estimate settings <small>Enter once, recalculate automatically</small></summary><div class="bt-tax-setup-body">';
 h+='<div class="bt-tax-config"><label class="bt-tax-field" for="bt-tax-status"><span>Filing status</span><select id="bt-tax-status" onchange="taxEstimateSet(\'filingStatus\',this.value)"><option value="">Choose status</option>'+Object.entries(window.BTFederalTax?.status||{}).map(([v,label])=>'<option value="'+v+'"'+(d.filingStatus===v?' selected':'')+'>'+esc(label)+'</option>').join('')+'</select></label>';
 h+=field('bt-tax-other','Annual non-bonus ordinary income','bt-tax-income-help',d.otherIncome)+'</div>';
 h+='<p class="bt-tax-help" id="bt-tax-income-help">Expected full-year ordinary taxable income before deduction, excluding tracked bonuses. Use taxable wages, not take-home pay.</p><label class="bt-tax-field" for="bt-tax-residence"><span>State tax residence</span><select id="bt-tax-residence" onchange="taxEstimateSet(\'stateResidence\',this.value)"><option value="">Confirm residency</option><option value="MO-full-year"'+(d.stateResidence==='MO-full-year'?' selected':'')+'>Missouri, full year</option><option value="other"'+(d.stateResidence==='other'?' selected':'')+'>Other / part-year or multi-state</option></select></label>';
 h+='<details class="bt-tax-options"'+(taxOptionsOpen?' open':'')+' ontoggle="taxDisclosure(this,\'options\')"><summary>Withholding &amp; adjustments <span>Optional</span></summary><div class="bt-tax-option-body"><p>Enter full-year withholding and payments if you want to estimate a balance or refund.</p>';
 h+='<div class="bt-tax-config">'+field('bt-tax-withheld','Federal income tax withheld','',d.withholding)+field('bt-tax-paid','Federal estimated payments','',d.payments)+field('bt-tax-mo-withheld','Missouri income tax withheld','',d.stateWithholding)+field('bt-tax-mo-paid','Missouri estimated payments','',d.statePayments)+field('bt-tax-exclude','Exclude receipts ($)','',d.excludedBonus)+field('bt-tax-deduct','Custom federal deduction ($)','',d.deduction)+field('bt-tax-mo-deduct','Custom Missouri deduction ($)','',d.stateDeduction)+field('bt-tax-ot','Qualified overtime premium ($) · optional','bt-tax-ot-help',d.qualifiedOvertime)+'</div>';
 h+='<p class="bt-tax-help" id="bt-tax-ot-help">Enter only eligible overtime premium above regular pay, not the full paycheck. Leave blank if unknown. Only exclude receipts you determined aren’t taxable; standard deductions are used unless changed. Special deductions or itemizing may require separate review.</p></div></details>';
 h+='<details class="bt-tax-import"'+(taxImportOpen?' open':'')+' ontoggle="taxDisclosure(this,\'import\')"><summary>Optional paycheck JSON import</summary><div id="bt-tax-pay-upload">'+renderTaxJsonPanel()+'</div></details>';
 h+='<div class="bt-tax-save-profile"><p id="bt-tax-profile-caption">'+esc(taxProfileCaption())+'</p><button type="button" class="bt-tax-profile-button" onclick="taxRememberEstimate()">Remember on this device</button>'+(taxProfileNotice?'<p role="status">'+esc(taxProfileNotice)+'</p>':'')+'</div></div></details>';
 h+='<p class="bt-tax-caveat">Ordinary-income planning only. No credits, investment gains, FICA, self-employment tax, AMT, NIIT or multi-state adjustments. Business bonuses may have different treatment. Check your 1099s and actual return. Saved estimate inputs never enter tracker backups or exports.</p>';
 h+='<div class="bt-tax-foot"><a href="https://www.irs.gov/filing/federal-income-tax-rates-and-brackets" target="_blank" rel="noopener noreferrer">IRS rates ↗</a><a href="https://dor.mo.gov/taxation/individual/tax-types/income/year-changes/" target="_blank" rel="noopener noreferrer">Missouri rates ↗</a><a href="https://www.irs.gov/taxtopics/tc403" target="_blank" rel="noopener noreferrer">Interest reporting ↗</a><button type="button" onclick="taxEstimateReset()">Clear tax inputs</button></div></details></section>';
 return h;
}
function rTax(){
  const invalidPayments=entries.flatMap(savedAccountCycles).filter(e=>!bonusPaymentLedgerValid(e)).length;
 taxRenderedDay=td();
 const previousSetup=document.querySelector('.bt-tax-setup');
 if(previousSetup){taxQuickOpen=document.querySelector('.bt-tax-quick-settings')?.open||false;taxAdvancedOpen=document.querySelector('.bt-tax-advanced')?.open||false;taxSetupOpen=previousSetup.open;taxImportOpen=document.querySelector('.bt-tax-import')?.open||false;taxOptionsOpen=document.querySelector('.bt-tax-options')?.open||false;}
 else{taxQuickOpen=false;taxAdvancedOpen=false;taxSetupOpen=false;taxImportOpen=false;taxOptionsOpen=false;}
 const yrs=receiptYears(Array.from({length:16},(_,i)=>2025+i),taxYear);
 const audience=window.BT360?.audience||'all';
 const yrE=taxEntriesForYear(taxYear).filter(e=>!window.BT360||window.BT360.scope(e));
 const yrA=yrE.reduce((sum,e)=>sum+Number(e.bonus||0),0);
 let h=(window.BT360?.segments()||'')+'<div class="bt360-page-copy">Bonus income and tax planning</div>'+renderTaxSetupLinkReview()+'<div class="ybar bt360-tax-years">';
 yrs.forEach(y=>{h+='<button class="ypill'+(taxYear===y?' on':'')+'" onclick="taxYear='+y+';R()">'+y+'</button>'});
 h+='</div><section class="bt360-tax-summary"><span>'+(audience==='all'?'PERSONAL + BUSINESS':audience.toUpperCase())+' · '+taxYear+'</span><strong>'+fM(yrA)+'</strong><small>'+yrE.length+' recorded payouts · includes saved prior cycles, excludes future dates</small></section>';
 h+=renderTaxEstimator(yrE,audience);
 const linkage=yrE.map(taxArchiveReconciliation),linked=linkage.filter(x=>x.linked).length,review=linkage.filter(x=>x.issues.length).length;
 h+='<p class="bt360-footnote">Archive links: '+linked+' of '+yrE.length+' receipts'+(review?' · '+review+' need date or source review':'. Saved dates and source text are available.')+'</p>';
 h+='<button class="export-btn bt360-primary" onclick="promptExportYear()">Export tax CSV</button><p class="bt360-footnote">CSV includes all Personal and Business bonuses, even when a view filter is active. Estimator inputs are not included.</p><div class="sec">Received in '+taxYear+' <small>by date</small></div>';
 if(!yrE.length)h+='<div class="bt360-empty">No received bonuses in '+taxYear+'.</div>';
 yrE.slice().sort((a,b)=>String(b.bonusRecd||'').localeCompare(String(a.bonusRecd||''))).forEach(e=>{
  h+='<details class="bt360-tax-record"><summary class="bt360-list-row bt360-tax-row">'+bankLogo(e.bank,true)+'<span class="bt360-grow"><b>'+esc(e.bank)+'</b><small>Received '+fD(e.bonusRecd)+' · '+(entryBankType(e)==='B'?'Business':'Personal')+(e._taxPriorCycle?' · Prior cycle':'')+'</small><small>'+(e.opened?'Opened '+fD(e.opened):'Opening date not recorded')+'</small><small>Account history ▾</small></span><strong>'+fM(e.bonus)+'</strong></summary>';
  h+='<div class="bt360-tax-history">'+window.BT360.infoRow('Opened',e.opened?fD(e.opened):'Not recorded')+window.BT360.infoRow('Bonus received',fD(e.bonusRecd))+window.BT360.infoRow('Closed',e.closed?fD(e.closed):'No closure recorded')+window.BT360.infoRow('Account ID',e.id||e._taxParentId||'Not recorded')+window.BT360.infoRow('Record source',e._taxPriorCycle?'Prior cycle · saved history':'Current account record');
  if(!e.opened)h+='<p class="bt360-footnote">Opening date not recorded. Review the account history or bank statement; the bonus date is not its opening date.</p>';
  if(e._taxParentId)h+='<button type="button" class="bt360-secondary" onclick="BT360.openHeroBonus('+profileSectionAttr(JSON.stringify(e._taxParentId))+')">'+(e._taxPriorCycle?'View current account':'View account')+'</button>';
  const reconciliation=taxArchiveReconciliation(e);
  h+='<p class="bt360-footnote">'+(reconciliation.linked?'Linked to the same cycle in Archive. ':'Archive link needs review. ')+esc(reconciliation.issues.join(' · '))+'</p>';
  h+='<details class="research-help"><summary>Saved terms for this cycle</summary>'+renderTermsCycle(e)+'</details></div></details>';
 });
 if(invalidPayments)h+='<p role="alert" class="close-warnings compact">Some saved payment histories need review. Tax totals may be incomplete until their actual receipts are verified.</p>';
 return h+'<p class="bt360-footnote">Bank-account rewards are often taxable interest; reporting varies. Check 1099-INT/1099-MISC and your actual records. A form threshold is not a tax exemption.</p>';
}
function dpSelect(key,label,options){return '<label class="research-filter">'+esc(label)+'<select aria-label="'+esc(label)+'" onchange="setDPFilter(\''+key+'\',this.value)">'+options.map(([v,t])=>'<option value="'+v+'"'+(dpFilters[key]===v?' selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>'}
function dpSimpleOutcome(item,personal=false){
 if(personal&&!item.confirmedByUser)return item.outcome==='pending'?'Pending':'Not confirmed';
 return {worked:'Counted',failed:"Didn't count",mixed:'Mixed results',pending:'Pending'}[item.outcome]||'Not confirmed';
}
function renderSimpleReport(item,personal=false){
 const link=safeExternalUrl(item.link),curated=!personal&&(item.publicIndex===true||(window.BTCommunityCatalog?.reports||[]).some(x=>x.id===item.id));
 let h='<article class="research-report'+(personal?' personal':'')+(personal&&item.confirmedByUser&&item.outcome==='worked'?' verified-experience':'')+'"><div class="research-report-top"><h3>'+esc(item.method||'Deposit method not specified')+'</h3><span class="research-result '+esc(personal&&!item.confirmedByUser&&item.outcome!=='pending'?'unknown':item.outcome||'unknown')+'">'+esc(dpSimpleOutcome(item,personal))+'</span></div>';
 if(dpValidDate(item.eventDate))h+='<time class="experience-help" datetime="'+esc(item.eventDate)+'">'+esc(fD(item.eventDate))+'</time>';
 if(personal)h+='<span class="dp-provenance '+(item.confirmedByUser?'confirmed':'')+'">'+(item.confirmedByUser?'Confirmed by me':item.outcome==='pending'?'Awaiting bank result':'My unconfirmed note')+'</span>';
 else h+='<span class="dp-provenance">'+(item.evidenceKind==='source-index'?'Publisher index · outcome date unknown':'Community report · not bank-approved')+'</span>';
 if(item.publicIndex){h+='<small class="dp-index-checked">Index checked '+esc(fD(item.checkedAt))+' · individual result not independently verified</small>';}
 if((personal||item.evidenceKind)&&item.product)h+='<small class="dp-product-scope">'+esc(item.product)+' · '+esc(['personal','business'].includes(item.accountType)?dpAccountLabel(item.accountType):'Scope unverified')+'</small>';
 if((personal&&item.note)||(!personal&&item.evidenceKind&&item.result))h+='<details class="dp-evidence-description"><summary>Evidence details</summary><p>'+esc(personal?item.note:item.result)+'</p></details>';
 if(personal&&item.cycleOpened)h+='<small class="dp-product-scope">Cycle opened '+esc(fD(item.cycleOpened))+(item.closedCycleDate?' · closed '+esc(fD(item.closedCycleDate)):'')+'</small>';
 if(personal&&item.evidenceStage==='closed-ledger'&&item.confirmedByUser&&item.outcome==='worked')h+='<div class="dp-memory-label">✓ Saved from confirmed deposit · successful past cycle. Recheck for future offers.</div>';
 if(personal&&!item.confirmedByUser)h+='<button type="button" class="dp-confirm-result" onclick="openUserDPEditor('+profileSectionAttr(JSON.stringify(item.id))+')">Confirm result →</button>';
 if(link)h+='<a class="research-source" href="'+esc(link)+'" target="_blank" rel="noopener noreferrer">View source ↗</a>';
 if(!curated)h+='<details class="dp-report-manage"><summary aria-label="Manage report">⋯</summary><div class="ph-actions"><button class="ph-mini" onclick="'+(personal?'openUserDPEditor':'openCommunityDPEditor')+'('+profileSectionAttr(JSON.stringify(item.id))+')">Edit</button><button class="ph-mini" onclick="'+(personal?'deleteUserDP':'deleteCommunityDP')+'('+profileSectionAttr(JSON.stringify(item.id))+')">Remove</button></div></details>';
 return h+'</article>';
}
function renderCommunityReport(item,group){return renderSimpleReport(item)}
function dpBankSummary(g){
 const confirmed=g.user.filter(x=>x.confirmedByUser&&['worked','failed','mixed'].includes(x.outcome)),yes=confirmed.filter(x=>x.outcome==='worked').length,no=confirmed.filter(x=>x.outcome==='failed').length;
 const communityYes=g.community.filter(x=>x.outcome==='worked').length,communityNo=g.community.filter(x=>x.outcome==='failed').length,dated=g.community.map(dpEvidenceDate).filter(Boolean).sort().at(-1)||'';
 const personalMixed=confirmed.length-yes-no,personalOpen=g.user.length-confirmed.length,communityOther=g.community.length-communityYes-communityNo,undated=g.community.filter(x=>!dpEvidenceDate(x)).length;
 const latest=dated?'Latest dated public report: '+fD(dated)+(dB(dated,td())>90?' · older than 90 days':''):'No dated public result';
 return '<span class="dp-bank-evidence-summary"><span class="dp-my-summary"><b>My confirmed</b> '+yes+' counted · '+no+' failed'+(personalMixed?' · '+personalMixed+' mixed':'')+(personalOpen?' · '+personalOpen+' unconfirmed/pending':'')+'</span><span><b>Community</b> '+communityYes+' reported counted · '+communityNo+' reported failed'+(communityOther?' · '+communityOther+' other':'')+'</span><small>'+esc(latest)+(undated?' · '+undated+' undated':'')+'</small></span>';
}
function renderPublicEvidenceStatus(){
 const api=window.BTCommunityEvidence,snapshot=api?.snapshot;
 const doc=snapshot?.sources.find(x=>x.id==='doc'),reddit=snapshot?.sources.find(x=>x.id==='reddit');
 const check=doc?.lastSuccessfulAt?new Date(doc.lastSuccessfulAt).toLocaleString('en-US',{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'}):'not yet available';
 const label=doc?.status==='ok'?(api.stale()?'Older public index':'Daily publisher index checked'):doc?.status==='restricted'?'Publisher access restricted':doc?.status==='unavailable'?'Publisher check unavailable':'First publisher check pending';
 const redditLabel=reddit?.status==='restricted'?'Reddit automated access restricted':reddit?.status==='needs-review'?'Reddit source needs manual review':'Reddit automated check pending/unavailable';
 return '<section class="dp-public-status" aria-label="Public evidence update"><div><span class="dp-public-eyebrow">PUBLIC EVIDENCE · DAILY CHECK</span><b>'+esc(label)+'</b><small>Last successful index check: '+esc(check)+'</small></div><button type="button" class="ph-mini" onclick="BTCommunityEvidence.refresh()" '+(api?.busy?'disabled':'')+'>'+(api?.busy?'Checking…':'Refresh')+'</button><p>'+esc(redditLabel)+' · current and older reports are not bank confirmation. '+(api?.error?esc(api.error):'Checking the index does not reset report dates.')+'</p></section>';
}
function dpBankSections(groups){
 const banks=new Map();
 groups.forEach(g=>{
  const key=g.key.split('|')[0];
  if(!banks.has(key))banks.set(key,{...g,key,accountType:'',types:[],community:[],user:[],entryCount:0});
  const bank=banks.get(key);bank.community.push(...g.community);bank.user.push(...g.user);bank.entryCount+=g.entryCount;
  if(!bank.types.includes(g.accountType))bank.types.push(g.accountType);
 });
 banks.forEach(g=>{g.community.sort((a,b)=>dpEvidenceDate(b).localeCompare(dpEvidenceDate(a)));g.user.sort((a,b)=>Number(b.confirmedByUser)-Number(a.confirmedByUser)||dpEvidenceDate(b).localeCompare(dpEvidenceDate(a)));if(g.types.length===1&&g.types[0]!=='unknown')g.accountType=g.types[0]});
 return [...banks.values()].sort((a,b)=>Number(b.entryCount>0)-Number(a.entryCount>0)||b.user.filter(x=>x.confirmedByUser).length-a.user.filter(x=>x.confirmedByUser).length||a.bank.localeCompare(b.bank));
}
function rTips(){
 window.BTCommunityEvidence?.ensure?.();
 const groups=buildDatapointGroups(),catalog=window.BTCommunityCatalog||{};
 if(window.bt366GroupData===undefined)window.bt366GroupData=true;
 if(!btNavigationRestoring)dpFiltersOpen=document.querySelector('.research-filters')?.open??dpFiltersOpen;
 let h='<div class="research-shell dp-shell bt362-data-view">';
 if(dpTaskBankKey){
  const e=entries.find(x=>x.id===dpTaskEntryId),g=groups[0];
  h+='<button type="button" class="research-text-button" onclick="resetDPFilters()">All banks ‹</button><p class="research-caveat">Community reports do not guarantee a qualifying deposit. Follow your saved offer terms.</p>';
  if(e&&g){const match=window.BTBankBonusFeed?.offerReviewCandidates?.(entries)?.find(o=>o.entryIds.includes(e.id));
   h+='<section class="dp-focused-summary"><b>'+esc(e.bank)+' · '+esc(dpAccountLabel(g.accountType))+'</b><small>'+esc(accountProductLabel(entryProductType(e)))+' · saved account context</small>'+dpBankSummary(g)+'<div class="dp-focus-links"><button type="button" class="ph-mini" onclick="BT360.openHeroBonus('+profileSectionAttr(JSON.stringify(e.id))+')">Saved account</button>'+(match?'<button type="button" class="ph-mini" onclick="btRadarOpenExact('+profileSectionAttr(JSON.stringify(match.sourceUrl))+','+profileSectionAttr(JSON.stringify(match.title))+')">Matching offer</button>':'')+'</div></section>';
   const unscoped=getCommunityDatapoints().filter(x=>normalizeBankFamily(x.bank)===normalizeBankFamily(e.bank)&&!['personal','business'].includes(x.accountType));
   if(unscoped.length)h+='<details class="research-help dp-unscoped"><summary>Public reports with unspecified account type · '+unscoped.length+'</summary><p>Separate context only. Not matched to your product or audience.</p>'+unscoped.map(x=>renderSimpleReport(x,false)).join('')+'</details>';
  }
 }
 if(dpTaskBankKey){const bank=groups[0]?.bank||'';if(bank)h+='<details class="research-help"><summary>Find newer reports</summary><a class="research-source" target="_blank" rel="noopener noreferrer" href="https://www.reddit.com/r/churning/search/?q='+encodeURIComponent(bank+' direct deposit')+'&amp;restrict_sr=1&amp;sort=new">Newest Reddit results ↗</a><a class="research-source" target="_blank" rel="noopener noreferrer" href="https://www.doctorofcredit.com/?s='+encodeURIComponent(bank+' direct deposit')+'">Search Doctor of Credit ↗</a><p>Live search results are external reports, not verified personal experiences.</p></details>';}
 h+='<input class="sinput dp-search" id="datapoints-search" aria-label="Search datapoints" placeholder="Search bank, method, or note..." value="'+esc(dpSearch)+'" oninput="updateViewSearch(\'datapoints\',this.value,this.selectionStart)">';
 h+='<div class="bt360-data-pills" role="group" aria-label="Datapoint outcomes">'+[['all','All reports'],['worked','Counted'],['failed','Didn\'t count']].map(([v,t])=>'<button type="button" aria-pressed="'+(dpFilters.result===v)+'" class="'+(dpFilters.result===v?'active':'')+'" onclick="setDPFilter(\'result\',\''+v+'\')">'+t+'</button>').join('')+'</div>';

 h+=renderPublicEvidenceStatus();
 h+='<div class="research-coverage"><b>'+groups.reduce((n,g)=>n+g.community.length,0)+' reports &amp; summaries</b><span>'+groups.length+' bank'+(groups.length===1?'':'s')+' shown · Catalog checked '+esc(catalog.checkedAt?fD(catalog.checkedAt):'date unavailable')+'</span></div>';
 h+='<div class="bt362-data-actions"><button type="button" class="dp-add research-new-report" onclick="newDPReport()">+ Add a report</button><button type="button" class="research-text-button" onclick="switchMainTab(\'storage\')">Saved bank terms ›</button></div>';
 h+='<p class="research-caveat">Your confirmed experiences first, then dated community reports. Older results may no longer apply.</p>';

 h+='<details class="research-filters"'+(dpFiltersOpen?' open':'')+'><summary>More filters and saved notes</summary>';
 h+='<div class="bt366-dp-toggle"><span class="bt360-muted">'+(window.bt366GroupData?'Grouped by bank':'Individual reports')+'</span><button type="button" aria-pressed="'+!!window.bt366GroupData+'" onclick="window.bt366GroupData=!window.bt366GroupData;R()">'+(window.bt366GroupData?'Show individual reports':'Group by bank')+'</button></div>';
 h+='<div class="research-switch" role="group" aria-label="Report view">'+[['all','All reports'],['personal','My saved notes']].map(([v,t])=>'<button aria-pressed="'+(dpFilters.view===v)+'" onclick="setDPFilter(\'view\',\''+v+'\')">'+t+'</button>').join('')+'</div>';
 h+='<div class="research-filter-grid">';
 h+=dpSelect('scope','Banks',[['all','All banks'],['mine','My tracked banks']]);
 h+=dpSelect('result','Result',[['all','All results'],['worked','Reported success'],['failed','Reported failure'],['mixed','Mixed reports'],['pending','Still waiting'],['unknown','Not recorded']]);
 h+=dpSelect('source','Source',[['all','All sources'],['reddit','Reddit'],['doc','Doctor of Credit']]);
 h+=dpSelect('dated','Dates',[['all','All dates'],['recent','Dated within 90 days']]);
 h+='</div><button class="research-text-button" onclick="resetDPFilters()">Reset filters</button><p class="research-caveat">Result and account-type filters include your experiences. Source and date filters apply to community reports.</p></details>';
 if(!groups.length)h+='<div class="research-empty">No matching reports. Try another bank or reset the filters.</div>';
 if(!window.bt366GroupData){
   const items=groups.flatMap(g=>[
     ...g.community.map(x=>({g,x,kind:'community',when:dpReportDate(x)||x.threadDate||''})),
     ...g.user.map(x=>({g,x,kind:'personal',when:x.lastConfirmedAt||''}))
   ]).sort((a,b)=>dpTrustRank(a.x,a.kind)-dpTrustRank(b.x,b.kind)||dpEvidenceDate(b.x).localeCompare(dpEvidenceDate(a.x)));
   if(!items.length)h+='<div class="research-empty">No reports match this view. Add your experience when you have a result to record.</div>';
   items.forEach(({g,x,kind})=>{
     const report=kind==='community',label=dpSimpleOutcome(x,!report);
     h+='<details class="bt366-dp-item"><summary>'+bankLogo(g.bank,true)+'<span class="bt366-dp-main"><b>'+esc(g.bank)+'</b><small>'+esc(x.method||'Deposit method not specified')+'</small></span><span class="bt360-chip">'+esc(label)+'</span></summary>'+renderSimpleReport(x,!report)+'</details>';

   });
 }else{
 dpBankSections(groups).forEach(g=>{
 const open=dpExpandedBankKey.split('|')[0]===g.key;
 h+='<section class="dp-bank research-bank"><button class="dp-head" type="button" aria-expanded="'+open+'" onclick="toggleDPBank(\''+g.key+'\')">'+bankLogo(g.bank,true)+'<span class="dp-info"><span class="dp-name">'+esc(g.bank)+'</span><span class="dp-meta">'+g.community.length+' community · '+g.user.length+' saved'+(g.entryCount?' · Tracked':'')+'</span>'+dpBankSummary(g)+'</span><span class="dp-arrow" aria-hidden="true">'+(open?'−':'+')+'</span></button>';
 if(open){
 h+='<div class="dp-body"><div class="research-add"><button class="dp-add" onclick="addUserDPForBank('+profileSectionAttr(JSON.stringify(encodeURIComponent(g.bank)))+','+profileSectionAttr(JSON.stringify(g.accountType))+')">+ My experience</button><button class="dp-add" onclick="addCommunityDPForBank('+profileSectionAttr(JSON.stringify(encodeURIComponent(g.bank)))+','+profileSectionAttr(JSON.stringify(g.accountType))+')">+ Source report</button></div>';
 if(g.user.length){h+='<h3 class="research-section-label">Your experiences</h3>';g.user.forEach(x=>h+=renderSimpleReport(x,true))}

 if(g.community.length){h+='<h3 class="research-section-label">Community reports</h3>';g.community.forEach(x=>h+=renderCommunityReport(x,g))}else h+='<div class="research-empty">No reports match this view. Add your experience when you have a result to record.</div>';
 h+='</div>';
 }h+='</section>';
 });
 }
 h+='<details class="research-help"><summary>Find more reports</summary><p>Open these sources to look for reports published after the catalog date.</p><a class="research-source" href="https://www.reddit.com/r/churning/search/?q=Bank%20Bonus%20Weekly&amp;restrict_sr=1&amp;sort=new" target="_blank" rel="noopener noreferrer">Reddit bank bonus threads ↗</a><a class="research-source" href="https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/" target="_blank" rel="noopener noreferrer">Doctor of Credit transfer reports ↗</a></details>';
 h+='<details class="research-help"><summary>How to read these reports</summary><p>Reported success means a person received a payment or reported a qualifying result. Mixed reports means people had different results. Still waiting does not mean failure.</p><p>DD means direct deposit, such as a paycheck. An ACH push is a bank transfer started from the sending account. A bank transfer is not automatically a qualifying direct deposit.</p><p>'+esc(catalog.coverage||'Coverage is limited to sources shown.')+'</p><p>Source checked is the research date, not the transaction date. Community reports never change your saved offer rules or deadlines.</p></details>';
 h+='</div>';
 h+='<p class="bt360-footnote">Reports never change your eligibility or requirements.</p>';
 return h;
}
function rPhone(){const rows=getPhoneBook();const q=(phoneSearch||'').toLowerCase().trim();const filtered=q?rows.filter(r=>r.bank.toLowerCase().includes(q)||r.personal.toLowerCase().includes(q)||r.business.toLowerCase().includes(q)):rows;let h='<div class="sec">Customer Service Numbers</div>';h+='<input class="sinput" aria-label="Search bank names or phone numbers" placeholder="Search banks or phone numbers..." value="'+esc(phoneSearch||'')+'" oninput="phoneSearch=this.value;R()" id="phs">';h+='<button class="tc-btn" style="height:auto;padding:14px 16px;margin-bottom:10px" onclick="showPhoneAdd=!showPhoneAdd;R()">'+I.phone+'<span>'+(showPhoneAdd?'Hide add bank form':'Add new bank phone')+'</span></button>';if(showPhoneAdd){h+='<div class="ph-add-card"><div class="ph-top"><div><div class="nm">Add Bank</div><div class="ph-help">Create a phone entry manually with separate personal and business numbers.</div></div></div><div class="fg" style="margin-bottom:8px"><label>Bank Name</label><input id="ph_new_bank" class="ph-field" placeholder="e.g. Guaranty Bank"></div><div class="ph-edit-grid"><div><span class="ph-label">Personal</span><input id="ph_new_personal" class="ph-field" placeholder="1-800-000-0000"></div><div><span class="ph-label">Business</span><input id="ph_new_business" class="ph-field" placeholder="1-800-000-0000"></div></div><div class="ph-actions"><button class="ph-mini ph-save" onclick="addPhoneTabRow()">Save</button><button class="ph-mini ph-reset" onclick="showPhoneAdd=false;R()">Cancel</button></div></div>'}if(!filtered.length)return h+'<div class="empty"><div class="em">📞</div><p>No phone entries found.</p></div>';filtered.forEach((row,idx)=>{const bankEnc=encodeURIComponent(row.bank);const isCustom=!!row.custom&&!hasDefaultPhone(row.bank);h+='<div class="ph-card">'+bankLogo(row.bank,false)+'<div style="flex:1"><div class="ph-top"><div><div class="nm">'+esc(row.bank)+'</div><div class="ph-help">Edit and save personal/business numbers from this tab.</div></div>'+(isCustom?'<span class="tag b">Custom</span>':'')+'</div><div class="ph-edit-grid"><div><span class="ph-label">Personal</span><input id="ph_p_'+idx+'" class="ph-field" value="'+esc(row.personal||'')+'" placeholder="No personal number"></div><div><span class="ph-label">Business</span><input id="ph_b_'+idx+'" class="ph-field" value="'+esc(row.business||'')+'" placeholder="No business number"></div></div><div class="ph-actions"><button class="ph-mini ph-save" onclick="savePhoneTabRow(\''+bankEnc+'\','+idx+','+(isCustom?'true':'false')+')">Save</button>'+(hasDefaultPhone(row.bank)?'<button class="ph-mini ph-reset" onclick="resetPhoneTabRow(\''+bankEnc+'\')">Reset</button>':'<button class="ph-mini ph-del" onclick="deletePhoneTabRow(\''+bankEnc+'\')">Delete</button>')+(row.personal?'<a href="tel:'+esc(row.personal)+'" class="ph-mini ph-reset" style="text-decoration:none;display:inline-flex;align-items:center;justify-content:center">Call Personal</a>':'')+(row.business?'<a href="tel:'+esc(row.business)+'" class="ph-mini ph-reset" style="text-decoration:none;display:inline-flex;align-items:center;justify-content:center">Call Business</a>':'')+'</div></div></div>'});return h}
function rRules(){let h='<div class="sec">Churn Rules \u2014 MO + Nationwide</div><input class="sinput" placeholder="Search..." oninput="this.dataset.q=this.value;R()" id="rs">';const q=(document.getElementById('rs')||{}).value||'';const fl=q?RULES.filter(r=>r[0].toLowerCase().includes(q.toLowerCase())):RULES;h+='<div class="rcard" style="margin-bottom:8px"><div class="nm">Tracker Bonus Display Rule</div><div class="sub" style="margin-top:4px">On the Tracker tab, the $ bonus amount shows only when a bank has a saved bonus amount and the status is Working or Countdown Active.</div></div>';fl.forEach(([bank,rule,mo,churnable,moAvail,closeFee,maint,notes])=>{h+='<div class="rcard" style="display:flex;align-items:flex-start;gap:10px">'+bankLogo(bank,false)+'<div style="flex:1"><div class="rcard-row"><div class="nm">'+esc(bank)+'</div><div style="text-align:right"><div class="ph">'+esc(rule)+'</div><div class="ph2">'+mo+'mo</div></div></div><div style="margin-top:3px;display:flex;flex-wrap:wrap;gap:2px">';h+=churnable?'<span class="tag y">\u2705 Churnable</span>':'<span class="tag n">\u274C Not Churnable</span>';if(moAvail)h+='<span class="tag m">\uD83D\uDCCD MO</span>';if(closeFee&&closeFee!=='None')h+='<span class="tag f">\u26A0 '+esc(closeFee)+'</span>';h+='<span class="tag '+(maint.includes('$0')||maint.includes('free')?'b':'f')+'">'+esc(maint)+'</span>';h+='</div>';if(notes)h+='<div class="sub">'+esc(notes)+'</div>';h+='</div></div>'});return h}
function entryNeedsNegativeBalanceClosureAnswer(e){
  try{
    const rules=window.BTEligibilityGate?.normalizedRules?.(e)||[];
    return rules.some(r=>window.BTEligibilityGate?.normalizeCondition?.(r.condition)?.type==='closed-with-negative-balance')
  }catch{return false}
}
function closeReviewRows(e,p){
  const rows=[];
  const push=(k,v,cls='')=>rows.push('<div class="close-review-row"><span>'+esc(k)+'</span><b class="'+esc(cls)+'">'+esc(v||'—')+'</b></div>');
  push('Bank',p.bank||e?.bank||'');
  push('Close date',p.closeDate?fD(p.closeDate):'Missing',p.closeDate?'':'bad');
  if(entryNeedsNegativeBalanceClosureAnswer(e))push('Closed with negative balance',p.closedWithNegativeBalance===true?'Yes':p.closedWithNegativeBalance===false?'No':'Not answered',typeof p.closedWithNegativeBalance==='boolean'?'':'bad');
  push('Bonus received',p.bonusDate?fD(p.bonusDate):'Not saved',(p.actualBonus||0)>0&&!p.bonusDate?'bad':'');
  push('Requirement met',p.reqDate?fD(p.reqDate):'Not saved',(p.actualBonus||0)>0&&!p.reqDate?'warn':'');
  push('Bonus amount',fM(p.actualBonus||0));
  push('Monthly fee checked',p.monthlyFeeChecked?'Yes':'No',p.monthlyFeeChecked?'':'warn');
  return rows.join('')
}
function closeReviewWarnings(e,p){
  return Array.from(new Set((closeActualWarnings(e,p)||[]).filter(Boolean)))
}
function renderCloseReadinessList(e,p){
  const ready=closeReadiness(e,p?.closeDate);
  const important=ready.items.filter(it=>!it.ok||/bonus|requirement|hold period|monthly fee/i.test(it.label)).slice(0,4);
  let h='<div class="close-check-list compact">';
  important.forEach(it=>{h+='<div class="close-check '+(it.ok?'ok':(it.level==='danger'?'bad':'warn'))+'"><i>'+(it.ok?'✓':'!')+'</i><div><b>'+esc(it.label)+'</b><span>'+esc(it.detail||'')+'</span></div></div>'});
  h+='</div>';
  return h
}
function renderCloseDepositResult(p){
 const input=(key,label,type='text',placeholder='')=>'<div class="fg"><label for="close-dp-'+key+'">'+label+'</label><input id="close-dp-'+key+'" type="'+type+'" '+(type==='date'?'max="'+td()+'"':'maxlength="'+(key==='method'?160:300)+'"')+' value="'+esc(p['report'+key]||'')+'" placeholder="'+esc(placeholder)+'" oninput="if(closePrompt)closePrompt.report'+key+'=this.value"></div>';
 return '<details class="close-deposit-result"><summary>Deposit result (optional)</summary><p class="experience-help">Choose a result and its actual checked date to personally confirm it. Leave blank if you cannot identify which deposit counted.</p>'+input('method','Deposit method','text','e.g. Robinhood ACH or employer payroll')+'<div class="fg"><label for="close-dp-outcome">Did it count?</label><select id="close-dp-outcome" onchange="if(closePrompt)closePrompt.reportoutcome=this.value">'+[['','Choose a result'],['worked','I checked: counted'],['failed','I checked: didn’t count'],['mixed','I checked: mixed results'],['pending','Still waiting'],['unknown','Not sure']].map(([value,label])=>'<option value="'+value+'"'+(p.reportoutcome===value?' selected':'')+'>'+label+'</option>').join('')+'</select></div>'+input('date','Result date (optional)','date')+input('link','Source link (optional)','url','https://…')+'</details>';
}
function closeDepositResult(e,p){
 const method=String(p.reportmethod||'').trim(),outcome=p.reportoutcome||'',date=String(p.reportdate||''),link=String(p.reportlink||'').trim();
 if(!method&&!outcome&&!date&&!link)return {};
 if(!method||method.length>160)return {error:'Enter a deposit method, up to 160 characters, or clear the deposit result section.'};
 if(!['worked','failed','mixed','pending','unknown'].includes(outcome))return {error:'Choose whether the deposit counted.'};
 if(date&&(!dpValidDate(date)||date>td()||(e.opened&&date<e.opened)))return {error:'Use the actual result date, between account opening and today, or leave it blank.'};
 if(link&&!safeExternalUrl(link))return {error:'Use a source link beginning with https:// or http://.'};
 const identity=entryBankIdentity(e),confirmed=!!date&&['worked','failed','mixed'].includes(outcome);
 return {record:normalizeUserDatapoint({id:p.reportId||(p.reportId=dpId()),bank:e.bank,entryId:e.id,cycleOpened:e.opened||'',accountType:['personal','business'].includes(e.accountType)?e.accountType:identity.typeExplicit?(identity.type==='B'?'business':'personal'):'',method,product:dpCycleProduct(e),closedCycleDate:p.closeDate,outcome,eventDate:date,link,confirmedByUser:confirmed,confirmedAt:confirmed?td():'',createdAt:td(),updatedAt:td(),evidenceStage:'closure'})};
}
function closeCostsMarkup(e,p){
  return '<div id="close-costs-preview">'+(window.BT360?.closureCosts?.(e,p.closeDate,true)||'')+'</div>';
}
function updateCloseDatePreview(value){
  if(!closePrompt)return;
  closePrompt.closeDate=value;closePrompt.simpleCloseConfirmed=false;const confirmed=document.getElementById('cp_closed_confirm');if(confirmed)confirmed.checked=false;
  const e=entries.find(entry=>entry.id===closePrompt.entryId);
  const preview=document.getElementById('close-costs-preview');
  if(preview)preview.innerHTML=window.BT360?.closureCosts?.(e,value,true)||'';
  refreshStageReview('closure');
}
function rClose(){
  if(!closePrompt)return'';
  const p=closePrompt;
  const e=entries.find(x=>x.id===p.entryId);
  let h='<div class="cbg" onclick="cancelClose()"><div class="close-modal compact-close" onclick="event.stopPropagation()">';
  if(p.step==='stillopen'){
    h+='<h3>↩️ Reopen account record</h3><div class="sub">Use this only if the saved closed date was wrong and the account is still open.</div>';
    h+='<div class="close-review-card"><div class="close-review-row"><span>Old closed date</span><b>'+esc(p.closeDate?fD(p.closeDate):'Missing')+'</b></div><div class="close-review-row"><span>New status</span><b class="warn">Open / active</b></div><div class="close-review-row"><span>Churn countdown</span><b>Stopped</b></div></div>';
    h+='<div style="display:flex;gap:6px;margin-top:12px"><button class="c-c" onclick="cancelClose()">Cancel</button><button class="c-g" onclick="finishStillOpen()">Clear Closed Date</button></div>';
  }else if(p.step==='review'){
    const ready=closeReadiness(e,p.closeDate);
    const warnings=closeReviewWarnings(e,p).slice(0,4);
    h+='<h3>🔒 Record closure</h3><div class="sub">Save only after the bank account has closed.</div>';
    h+='<div class="close-ready '+esc(ready.cls)+'"><b>'+esc(ready.label)+'</b><span>'+esc(closeFlowModeReason(e,'actual'))+'</span></div>';
    h+='<div class="close-review-card">'+closeReviewRows(e,p)+'</div>';
    h+=renderArchiveHistoryReview(closeCycleForSave(e,p));
    h+='<p class="research-caveat">Saving preserves this cycle’s recorded facts and earlier revisions on this device. Save a backup file to iCloud Drive after important changes.</p>';
    if((p.opened||e?.opened)&&!e?.couponEnrollmentDate&&!e?.offerEnrollmentDate)h+='<label class="archive-enrollment-choice"><input type="checkbox" id="cp_enrollment_opened" '+(p.enrollmentAtOpening?'checked ':'')+'onchange="if(closePrompt)closePrompt.enrollmentAtOpening=this.checked"> I enrolled in the promotion when this account opened</label>';
    h+=renderCloseReadinessList(e,p);
    h+=closeCostsMarkup(e,p);
    if(warnings.length)h+='<div class="close-warnings compact"><b>Review</b>'+warnings.map(x=>'<span>• '+esc(x)+'</span>').join('')+'</div>';
    h+=renderCloseDepositResult(p);
    if(p.error)h+='<p role="alert" class="close-warnings compact">'+esc(p.error)+'</p>';
    h+='<div class="close-review-actions"><button class="c-c" onclick="closeBack()">Back</button><button class="c-g" onclick="finishClose()">Save Closed</button></div>';
  }else if(p.step==='date'){
    if(e){
      h+='<h3>Record account closed</h3><div class="sub">Only use this after the bank confirms the account is closed. This updates BonusTracker, not your bank.</div>';
      h+='<label for="cp_date">Date the bank closed it</label><input type="date" id="cp_date" value="'+esc(p.closeDate||'')+'" oninput="updateCloseDatePreview(this.value)">';
      if(entryNeedsNegativeBalanceClosureAnswer(e)){
        h+='<label for="cp_negative_balance">Was there a negative balance at closing?</label><select id="cp_negative_balance" onchange="if(closePrompt)closePrompt.closedWithNegativeBalance=this.value===\'yes\'?true:this.value===\'no\'?false:null"><option value=""'+(typeof p.closedWithNegativeBalance!=='boolean'?' selected':'')+'>Choose</option><option value="no"'+(p.closedWithNegativeBalance===false?' selected':'')+'>No</option><option value="yes"'+(p.closedWithNegativeBalance===true?' selected':'')+'>Yes</option></select>';
      }
      h+=closeCostsMarkup(e,p);
      h+='<label class="bt-simple-check"><input type="checkbox" id="cp_monthly_checked" '+(p.monthlyFeeChecked?'checked ':'')+'onchange="if(closePrompt){closePrompt.monthlyFeeChecked=this.checked;refreshStageReview(\'closure\')}"><span>I checked monthly/companion fees and pending transactions</span></label>';
      h+='<label class="bt-simple-check"><input type="checkbox" id="cp_closed_confirm" '+(p.simpleCloseConfirmed?'checked ':'')+'onchange="if(closePrompt){closePrompt.simpleCloseConfirmed=this.checked;closePrompt.error=\'\'}"><span>The bank confirmed this account is closed</span></label>';
      h+=lifecycleExceptionField(p,'closure',lifecycleCloseIssues(e,p.closeDate,p.monthlyFeeChecked));
      h+=renderCloseDepositResult(p);
      if(p.error)h+='<p role="alert" class="close-warnings compact">'+esc(p.error)+'</p>';
      h+='<div class="close-review-actions"><button class="c-c" onclick="cancelClose()">Cancel</button><button class="c-g" onclick="saveSimpleClose()">Save closure</button></div>';
    }else{
    const ready=closeReadiness(e,p.closeDate);
    h+='<h3>🔒 Record closure</h3><div class="sub">Record the actual date the bank account was closed.</div>';
    h+='<div class="close-ready '+esc(ready.cls)+'"><b>'+esc(ready.label)+'</b><span>'+esc(ready.warnings[0]||'Closure is recorded separately from the T&C eligibility clock.')+'</span></div>';
    h+='<label>Actual Close Date</label><input type="date" id="cp_date" oninput="updateCloseDatePreview(this.value)" value="'+esc(p.closeDate||'')+'">';
    h+=closeCostsMarkup(e,p);
    h+='<label>Account opening date</label><input type="date" id="cp_opened" oninput="if(closePrompt)closePrompt.opened=this.value" value="'+esc(p.opened===undefined?(e?.opened||''):p.opened)+'"><div class="sub">Use your actual opening date. Leave unknown dates blank; the history review will flag them.</div>';
    if(entryNeedsNegativeBalanceClosureAnswer(e)){
      h+='<label>Was this account closed with a negative balance?</label><select id="cp_negative_balance"><option value=""'+(typeof p.closedWithNegativeBalance!=='boolean'?' selected':'')+'>Select</option><option value="no"'+(p.closedWithNegativeBalance===false?' selected':'')+'>No</option><option value="yes"'+(p.closedWithNegativeBalance===true?' selected':'')+'>Yes</option></select>';
      h+='<div class="sub">This answer only activates conditional churn restrictions that explicitly depend on a negative-balance closure.</div>';
    }
    h+='<label>Monthly Fee Checked?</label><select id="cp_monthly_checked"><option value="no"'+(!p.monthlyFeeChecked?' selected':'')+'>No</option><option value="yes"'+(p.monthlyFeeChecked?' selected':'')+'>Yes</option></select>';
    h+='<div style="display:flex;gap:6px;margin-top:12px"><button class="c-c" onclick="cancelClose()">Cancel</button><button class="c-g" onclick="closeNext()">Next</button></div>';
    }
  }else if(p.step==='bonus'){
    h+='<h3>💰 Bonus Check</h3><div class="sub">Confirm payout details before closing '+esc(p.bank)+'.</div>';
    h+='<div class="bonus-row"><button class="bonus-opt'+(p.gotFull?' sel':'')+'" onclick="closePrompt.gotFull=true;closePrompt.actualBonus=closePrompt.bonus;R()">Full '+fM(p.bonus)+'</button><button class="bonus-opt'+(!p.gotFull?' sel':'')+'" onclick="closePrompt.gotFull=false;R()">Partial / none</button></div>';
    if(!p.gotFull)h+='<label>Actual bonus amount</label><input type="number" inputmode="numeric" id="cp_amt" oninput="if(closePrompt)closePrompt.actualBonus=this.value" value="'+(p.actualBonus||0)+'" placeholder="0">';
    if((p.actualBonus||0)>0||p.gotFull){
      h+='<label>Bonus Received Date</label><input type="date" id="cp_bonus_date" oninput="if(closePrompt)closePrompt.bonusDate=this.value" value="'+esc(p.bonusDate||'')+'">';
      h+='<label>Requirement Met Date</label><input type="date" id="cp_req_date" oninput="if(closePrompt)closePrompt.reqDate=this.value" value="'+esc(p.reqDate||'')+'">';
    }
    h+='<div style="display:flex;gap:6px;margin-top:12px"><button class="c-c" onclick="closeBack()">Back</button><button class="c-g" onclick="closeNext()">Next</button></div>';
  }else if(p.step==='dp'){
    h+='<h3>📋 Trigger Method</h3><div class="sub">Optional. Save the DD/ACH/action that triggered the bonus.</div>';
    h+='<input id="cp_dp" oninput="if(closePrompt)closePrompt.dp=this.value" value="'+esc(p.dp)+'" placeholder="e.g. Employer DD or ACH push" onclick="event.stopPropagation()">';
    h+='<div style="display:flex;gap:6px;margin-top:12px"><button class="c-c" onclick="closeBack()">Back</button><button class="c-c" onclick="cancelClose()">Cancel</button><button class="c-g" onclick="closeNext()">Review</button></div>';
  }
  h+='</div></div>';
  return h
}

/* v3.3.83 mobile focus rule: do not call R() inside text input oninput handlers inside modal; iOS Safari drops keyboard when modal redraws. */
function rModal(){const e=modal;const churnDecision=churnDecisionForEntry(e);const oi=k=>' oninput="modal[\''+k+'\']=this.value" ';const on=k=>' oninput="modal[\''+k+'\']=parseInt(this.value)||0" ';let h='<div class="ov" onclick="closeModal()"><div class="modal" onclick="event.stopPropagation()">';h+='<div class="m-bar"></div><div class="m-hdr"><h2>'+(e._edit?'Edit':'New')+' Entry</h2>'+(e._edit?'<span class="m-id">'+esc(e.id||'')+'</span>':'')+'</div>';h+='<div class="fg"><label>Bank Name *</label><input value="'+esc(e.bank||'')+'" oninput="modal.bank=this.value;if(!modal.accountType||modal.accountType===\'unknown\')syncModalAccountTypeFromBank()" onblur="applyModalBankMemory();R()" placeholder="e.g. Chase"></div>';h+='<div class="fg"><label>Account Type</label><select onchange="modal.accountType=this.value"><option value="personal"'+((normalizeAccountType(e.accountType)||inferAccountTypeForEntry(e))==='personal'?' selected':'')+'>Personal</option><option value="business"'+((normalizeAccountType(e.accountType)||inferAccountTypeForEntry(e))==='business'?' selected':'')+'>Business</option></select></div>';h+='<div class="fg"><label for="account-product-type">Deposit product</label><select id="account-product-type" onchange="modal.productType=this.value">'+['unknown','checking','savings','money-market','combined','certificate','investment'].map(v=>'<option value="'+v+'"'+(entryProductType(e)===v?' selected':'')+'>'+accountProductLabel(v)+'</option>').join('')+'</select><small>Choose only the enrolled product. Unknown stays unverified.</small></div>';if(e._edit){const repl=getManualReplacementCandidates(e,e.id||'');if(repl.length){h+='<div class="m-sec">Replace an existing record</div>';h+='<div style="font-size:10px;color:var(--muted);margin-bottom:6px">Review the existing record before replacing it.</div>';h+='<div class="fg"><label>Record to replace</label><select onchange="modal._manualReplaceTarget=this.value"><option value="">Choose old entry…</option>'+repl.map(c=>'<option value="'+esc(c.id)+'"'+(modal._manualReplaceTarget===c.id?' selected':'')+'>'+esc(replacementCandidateLabel(c))+'</option>').join('')+'</select></div>';h+='<button class="btn-s" style="margin-top:0;margin-bottom:8px" onclick="beginManualReplaceFromEdit()">Replace Selected Old Entry</button>';}}h+='<div class="m-sec">Bonus</div>';h+='<div class="fg"><label>Amount $</label><input type="number" inputmode="numeric" value="'+(e.bonus||'')+'"'+on('bonus')+'placeholder="300"></div>';h+='<div class="m-sec">Repeat eligibility *</div>';h+='<div style="font-size:10px;color:var(--muted);margin-bottom:6px">Choose whether to track another bonus after this account closes.</div>';h+='<div class="fg"><label>Can this bonus be earned again? *</label><select id="future_eligibility" onchange="setModalChurnability(this.value)"><option value=""'+(!churnDecision?' selected':'')+'>Choose one</option><option value="repeatable"'+(churnDecision==='repeatable'?' selected':'')+'>Yes — Repeatable</option><option value="nonrepeatable"'+(churnDecision==='nonrepeatable'?' selected':'')+'>No — Non-repeatable</option></select></div>';if(churnDecision==='repeatable'){h+='<div class="fg"><label>Waiting period before another bonus *</label><select id="future_churn_rule" onchange="setModalChurnRule(this.value)"><option value=""'+(!e.churn?' selected':'')+'>Choose waiting period</option><option value="180"'+(e.churn==='180'?' selected':'')+'>180 Days</option><option value="1"'+(e.churn==='1'?' selected':'')+'>1 Year</option><option value="2"'+(e.churn==='2'?' selected':'')+'>2 Years</option><option value="3"'+(e.churn==='3'?' selected':'')+'>3 Years</option></select></div><div style="padding:8px 10px;border-radius:10px;background:#EFF6FF;color:#1D4ED8;font-size:10px;font-weight:700;margin-bottom:8px">After closing, the countdown will start automatically from the actual close date.</div>'}else if(churnDecision==='nonrepeatable'){h+='<div style="padding:8px 10px;border-radius:10px;background:#F0FDF4;color:#166534;font-size:10px;font-weight:700;margin-bottom:8px">After closing, this entry will be Archived. No waiting period for another bonus will be tracked.</div>'}else{h+='<div style="padding:8px 10px;border-radius:10px;background:#FEF3C7;color:#92400E;font-size:10px;font-weight:700;margin-bottom:8px">The analyzer did not confirm future eligibility. Choose Repeatable or Non-repeatable before adding this bank.</div>'}h+='<div class="m-sec">Simple Terms Auto-Fill</div>';h+='<div class="frow"><div class="fg"><label>Monthly Fee (Yes / No)</label><input value="'+esc(e.monthlyFeeYNText||'')+'" oninput="modal.monthlyFeeYNText=this.value" placeholder="Yes or No"></div><div class="fg"><label>Promo Code</label><input value="'+esc(e.promoCodeText||'')+'" oninput="modal.promoCodeText=this.value" placeholder="leave blank if missing"></div></div>';h+='<div class="frow"><div class="fg"><label>Deposit method or report</label><input value="'+esc(e.dataPoint||'')+'" oninput="modal.dataPoint=this.value" placeholder="e.g. Employer DD, ACH, payroll"></div><div class="fg"><label>Promo Expiration / Open By</label><input value="'+esc(e.expirationDateText||'')+'" oninput="modal.expirationDateText=this.value" placeholder="leave blank if missing"></div></div>';h+='<div class="frow"><div class="fg"><label>Days allowed to add money</label><input type="number" inputmode="numeric" min="0" value="'+esc(String(e.fundedDays||''))+'" oninput="modal.fundedDays=parseInt(this.value)||0" placeholder="e.g. 30"></div><div class="fg"><label>Deposit amount / bonus tier</label><input value="'+esc(e.fundingAmountText||(e.fundingAmount?fM(e.fundingAmount):''))+'" oninput="modal.fundingAmountText=this.value;modal.fundingAmount=parseCloseFeeAmount(this.value)" placeholder="e.g. $2,000 for $500 tier"></div></div>';h+='<div class="fg"><label>Payout Timing</label><input value="'+esc(e.payoutTimingText||'')+'" oninput="modal.payoutTimingText=this.value" placeholder="e.g. within 15 days after requirements are met"></div>';h+='<div class="fg"><label>How to Avoid the Monthly Fee</label><input value="'+esc(e.avoidMonthlyFeeText||'')+'" oninput="modal.avoidMonthlyFeeText=this.value" placeholder="leave blank if missing"></div>';h+='<div class="fg"><label>How to Complete the Bonus</label><textarea rows="3" oninput="modal.completeBonusText=this.value" placeholder="leave blank if missing">'+esc(e.completeBonusText||'')+'</textarea></div>';h+='<div class="frow"><div class="fg"><label>Days to keep the account open</label><input type="number" inputmode="numeric" min="0" value="'+esc(closeHoldDisplayValue(e))+'" oninput="modal.closeFeeCountdownDays=this.value;modal.minHoldDays=parseInt(this.value)||0;modal.feeChecked=false" placeholder="e.g. 180"></div></div>';h+='<div class="frow"><div class="fg"><label>When the waiting period starts</label><select onchange="modal.closeRuleBasis=this.value"><option value="opened"'+(normalizeCloseRuleBasis(e.closeRuleBasis)==='opened'?' selected':'')+'>Opened date</option><option value="bonus"'+(normalizeCloseRuleBasis(e.closeRuleBasis)==='bonus'?' selected':'')+'>Bonus received date</option><option value="reqmet"'+(normalizeCloseRuleBasis(e.closeRuleBasis)==='reqmet'?' selected':'')+'>Requirement met date</option><option value="manual"'+(normalizeCloseRuleBasis(e.closeRuleBasis)==='manual'?' selected':'')+'>Manual review</option></select></div><div class="fg"><label>Extra days before closing</label><input type="number" inputmode="numeric" min="0" value="'+esc(String(e.closeBufferDays??BUFFER_DAYS))+'" oninput="modal.closeBufferDays=parseInt(this.value)||0" placeholder="5"></div></div>';h+='<div class="frow"><div class="fg"><label>Monthly Fee Checked</label><select onchange="modal.monthlyFeeChecked=this.value===\'yes\'"><option value="no"'+(!e.monthlyFeeChecked?' selected':'')+'>No</option><option value="yes"'+(e.monthlyFeeChecked?' selected':'')+'>Yes</option></select></div><div class="fg"><label>Close Rule Wording</label><input value="'+esc(e.closeRuleText||'')+'" oninput="modal.closeRuleText=this.value" placeholder="e.g. keep open 180 days after opening"></div></div>';h+='<div class="fg"><label>Rules for earning another bonus</label><textarea rows="2" oninput="modal.eligibilityText=this.value" placeholder="leave blank if missing">'+esc(e.eligibilityText||'')+'</textarea></div>';h+='<div class="fg"><label>How Many Days Required to Complete the Bonus?</label><input value="'+esc(e.requiredDaysText||(e.reqDays>0?String(e.reqDays):''))+'" oninput="modal.requiredDaysText=this.value;modal.reqDays=parseRequirementDaysText(this.value)" placeholder="e.g. 90"></div>';h+='<div class="m-sec">Dates</div>';const df=(lbl,id,k,v)=>'<div class="fg"><label>'+lbl+'</label><div class="date-wrap"><input type="date" value="'+(v||'')+'"'+oi(k)+'><button class="date-clr" type="button" onclick="modal.'+k+'=\'\';this.previousElementSibling.value=\'\'">\u2715</button></div></div>';h+='<div class="frow">'+df('Opened','fo','opened',e.opened)+df('Closed','fc','closed',e.closed)+'</div>';h+='<div class="frow">'+df('Bonus Received','fb','bonusRecd',e.bonusRecd)+df('Requirements completed','fr','reqMet',e.reqMet)+'</div>';h+='<div class="m-sec">Your Notes</div>';h+='<div style="font-size:10px;color:var(--muted);margin-bottom:3px">Your personal notes — never overwritten by analyzer</div>';h+='<div class="fg"><textarea rows="3" style="font-size:13px;line-height:1.5;min-height:60px"'+oi('notes')+'placeholder="Your personal notes, tips, reminders...">'+esc(e.notes||'')+'</textarea></div>';if(modal.analyzedTC){h+='<div class="m-sec">Analyzed T&C Summary</div>';h+='<div style="font-size:10px;color:var(--muted);margin-bottom:3px">Auto-generated from T&C analyzer — re-analyze to update</div>';h+='<div class="fg"><textarea rows="6" style="font-size:12px;line-height:1.6;min-height:120px;background:#F8FAFC;border:1.5px solid #E2E8F0" oninput="modal.analyzedTC=this.value" placeholder="Analyzed T&C will appear here...">'+esc(modal.analyzedTC)+'</textarea></div>'}h+='<button type="button" class="tc-btn" onclick="showInlineAZ=!showInlineAZ;R()">\uD83E\uDDE0 '+(showInlineAZ?'Hide Terms review':'Paste T&C to Review')+'</button>';if(showInlineAZ){h+='<div class="az-area"><textarea id="inline_tc" placeholder="Paste T&C here..."></textarea><button class="az-go" onclick="event.preventDefault();runInlineAnalyze()">Review with Analyzer</button>'+(inlineResult?'<div style="margin-top:4px;font-size:10px;color:var(--green);font-weight:600">\u2705 Reviewed</div>':'')+'</div>'}h+='<button type="button" class="btn-p" onclick="saveEntryFromButton(this,event)">\uD83D\uDCBE '+(e._edit?'Save Changes':'Add Entry')+'</button>';h+='<button class="btn-s" onclick="closeModal()">Cancel</button>';if(e._edit)h+='<button class="btn-d" onclick="clearFields()">Clear All Fields</button>';h+='</div></div>';return h}
function cancelCfm(){const onCancel=cfm?.onCancel;cfm=null;if(typeof onCancel==='function')onCancel();R()}
function rCfm(){return'<div class="cbg" onclick="cancelCfm()"><div class="cbox" onclick="event.stopPropagation()"><h3>'+cfm.title+'</h3><p>'+cfm.msg+'</p><div class="crow"><button class="c-c" onclick="cancelCfm()">Cancel</button><button class="'+(cfm.green?'c-g':'c-r')+'" onclick="cfm.action()">'+(cfm.confirmLabel||(cfm.green?'Confirm':'Delete'))+'</button></div></div></div>'}
function rDD(){const p=ddPrompt;const common=['Employer DD','Robinhood ACH','Fidelity ACH','Schwab ACH','Venmo DD','PayPal DD','Melio Bill Pay','Cash App DD','No DD Required','Debit Card Only'];let h='<div class="cbg" onclick="skipDD()"><div class="dd-box" onclick="event.stopPropagation()"><h3>\uD83D\uDCCB What triggered the bonus?</h3><div class="sub">Select DD method(s) for '+esc(p.bank)+'. Optional \u2014 tap Skip to close without saving.</div><div class="dd-chips">';common.forEach(m=>{h+='<button class="dd-chip'+(p.sel.includes(m)?' sel':'')+'" onclick="event.stopPropagation();toggleDDChip(\''+esc(m)+'\')">'+esc(m)+'</button>'});h+='</div><input class="dd-input" id="dd_custom" placeholder="Other methods, comma separated..." onclick="event.stopPropagation()">';h+='<div class="crow"><button class="c-c" onclick="skipDD()">Skip</button><button class="c-g" onclick="submitDD()">\uD83D\uDCBE Save</button></div></div></div>';return h}
function rRcv(){
  const p=rcvPrompt;
  if(!p)return'';
  let h='<div class="cbg" onclick="skipRcv()"><div class="rcv-box" role="dialog" aria-modal="true" aria-labelledby="rcv-title" onclick="event.stopPropagation()">';
  h+='<h3 id="rcv-title">Record bonus payment</h3><div class="sub">Record an actual posted amount for '+esc(p.bank)+'. Partial payments do not complete the reward.</div>';
  h+='<label>Actual bonus amount ($)</label><input class="dd-input" type="number" min="0" step="0.01" id="rcv_amount" oninput="stageDraftChanged(\'payment\',\'bonus\',Number(this.value))" value="'+esc(String(p.bonus||0))+'" onclick="event.stopPropagation()">';
  if(p.fromCandidate)h+='<p class="sub">Possible payout only. Review before confirming. The Tax tab will display the confirmed amount and date for review.</p>';
  h+='<label>Bonus Received Date</label><input class="dd-input" type="date" id="rcv_date" max="'+td()+'" oninput="stageDraftChanged(\'payment\',\'date\',this.value)" value="'+(p.date||'')+'" onclick="event.stopPropagation()">';
  h+='<label>Requirement Met Date</label><input class="dd-input" type="date" id="rcv_req_date" readonly value="'+(p.reqDate||'')+'" onclick="event.stopPropagation()">';
  h+='<label for="rcv_mode">Payment status</label><select id="rcv_mode" onchange="stageDraftChanged(\'payment\',\'paymentMode\',this.value)"><option value=""'+(!p.paymentMode?' selected':'')+'>Choose</option><option value="partial"'+(p.paymentMode==='partial'?' selected':'')+'>Partial payment — more expected</option><option value="final"'+(p.paymentMode==='final'?' selected':'')+'>All reward components paid</option></select>';
  h+='<label class="bt-simple-check"><input type="checkbox" id="rcv_confirmed" '+(p.confirmed?'checked ':'')+'onchange="rcvPrompt.confirmed=this.checked"><span>I confirm this actual amount and posting date. Final means every reward component was paid.</span></label>';
  h+=lifecycleExceptionField(p,'payment',[...lifecyclePaymentIssues(entries.find(e=>e.id===p.entryId),p.date),...(p.paymentMismatch?['Actual total differs from selected reward.']:[])]);
  h+='<details class="bt-stage-terms"><summary>Optional payment details</summary><label for="rcv_component">Reward component</label><input class="dd-input" id="rcv_component" maxlength="120" value="'+esc(p.component||'')+'" oninput="rcvPrompt.component=this.value" placeholder="e.g. checking or companion reward"><label for="rcv_dp">Triggering DD / Method</label><input class="dd-input" id="rcv_dp" oninput="if(rcvPrompt)rcvPrompt.dp=this.value" value="'+esc(p.dp||'')+'" placeholder="e.g. Employer DD, ACH push, debit transactions" onclick="event.stopPropagation()"></details>';
  if(p.error)h+='<p class="bt3655-field-error" role="alert" id="rcv-clear-error" tabindex="-1">'+esc(p.error)+'</p>';
  h+='<div class="crow"><button class="c-c" onclick="skipRcv()">Cancel</button>'+(p.paymentId?'<button class="c-r" onclick="confirmVoidPayment()">Void</button>':p.hasExisting?'<button class="c-r" onclick="confirmClearRcv()">Clear</button>':'')+'<button class="c-g" onclick="rcvSubmit()">Save</button></div>';
  h+='</div></div>';
  return h
}

// Per-cycle direct-deposit evidence lives inside the existing backed-up entry.
// Neither a recorded transaction nor a user assertion changes reqMet or bonusRecd.
function depositLedgerRows(e,includeVoided=false){
 if(!e||!e.opened||!Array.isArray(e.depositEvidence))return [];
 return e.depositEvidence.filter(x=>x&&x.cycleOpened===e.opened&&
   Number.isSafeInteger(x.amountCents)&&x.amountCents>0&&archiveDateValid(x.date)&&
   (includeVoided||!x.voidedAt));
}
function depositProgress(e,asOf=td()){
 const rows=depositLedgerRows(e).filter(x=>x.purpose!=='balance-funding');
 const totalCents=rows.reduce((n,x)=>n+x.amountCents,0);
 const confirmed=rows.filter(x=>x.bankConfirmed===true);
 const confirmedCents=confirmed.reduce((n,x)=>n+x.amountCents,0);
 const rules=Array.isArray(e?.financialRules?.requirements)?e.financialRules.requirements.filter(r=>r?.kind==='direct-deposit'):[];
 const rule=rules.length===1?rules[0]:null;
 const target=Number(rule?.amount),aggregate=window.BTFinancialRules?.directDepositAggregate?.(rule);
 const hasSimpleTarget=!!rule&&!rule.recurrence&&!(Number(rule.count)>1)&&Number.isFinite(target)&&target>0;
 const targetCents=(hasSimpleTarget||aggregate)?Math.round(target*100):0;
 const targetCount=aggregate?.count||0;
 const due=rule?btRequirementDeadlineContext(e,rule):null;
 const seen=new Set();
 const tracked=targetCount?confirmed.filter(x=>{
  if(!x.id||seen.has(x.id)||x.date<e.opened||x.date>td()||x.date>asOf||(due?.confirmed&&x.date>due.date))return false;
  seen.add(x.id);return true;
 }):confirmed;
 const trackedCents=tracked.reduce((n,x)=>n+x.amountCents,0),trackedCount=tracked.length;
 const amountPercent=targetCents?Math.min(trackedCents<targetCents?99:100,Math.round(100*trackedCents/targetCents)):0;
 const countPercent=targetCount?Math.min(100,Math.floor(100*trackedCount/targetCount)):100;
 const percent=Math.min(amountPercent,countPercent);
 return {rows,totalCents,confirmedCents,recordedCount:rows.length,confirmedCount:confirmed.length,targetCents,targetCount,trackedCents,trackedCount,percent};
}
function openDepositRecord(entryId,recordId='',requirementId=''){
 const e=entries.find(x=>x.id===entryId);
 if(!e||!e.opened){if(window.btNotify)btNotify('Record the actual account opening date first.',{title:'Opening date required',tone:'warning'});return false}
 const original=recordId?depositLedgerRows(e).find(x=>x.id===recordId):null;
 if(recordId&&!original)return false;
 const fundingId=original?.purpose==='balance-funding'?original.requirementId:requirementId;
 if(fundingId&&!original&&!window.BTFinancialRules?.bonusBalancePeriods(e,td()).some(x=>x.requirementId===fundingId))return false;
 depositPrompt={entryId,fundingId,recordId:original?.id||'',bank:e.bank,cycleOpened:e.opened,
   date:original?.date||'',amount:original?String(original.amountCents/100):'',
   method:original?.method||'',note:original?.note||'',bankConfirmed:original?.bankConfirmed===true,
   reconfirmed:false,originalFingerprint:original?JSON.stringify(original):'',error:''};
 R();return true;
}
function depositRecordChanged(key,value){
 if(!depositPrompt)return;
 const p=depositPrompt,changed=String(p[key]??'')!==String(value);
 p[key]=value;
 if(changed&&p.recordId&&['date','amount','method'].includes(key)){
   p.bankConfirmed=false;p.reconfirmed=false;
   const checkbox=document.getElementById('dep_confirmed');
   if(checkbox)checkbox.checked=false;
 }
}
function closeDepositRecord(){depositPrompt=null;R()}
function depositError(message){
 if(!depositPrompt)return false;
 depositPrompt.error=message;R();
 requestAnimationFrame(()=>document.getElementById('dep_amount')?.focus?.({preventScroll:true}));
 return false;
}
function depositMutate(entryId,mutator){
 const original=deepCopy(entries);
 let snapshot=null;
 try{
   snapshot=window.BTPersistence.capture(localStorage,getBackupStorageKeys());
   entries=entries.map(e=>{
     if(e.id!==entryId)return e;
     const replacement={...e,depositEvidence:mutator(Array.isArray(e.depositEvidence)?deepCopy(e.depositEvidence):[],e)};
     return replacement;
   });
   if(sv(SK,entries)!==true)throw Error('Deposit evidence could not be committed');
   if(!Array.isArray(JSON.parse(localStorage.getItem(SK)||'[]').find(x=>x.id===entryId)?.depositEvidence))
     throw Error('Deposit evidence could not be read back');
   return {ok:true};
 }catch(error){
   let recovered=false;
   if(snapshot){try{window.BTPersistence.rollback(localStorage,snapshot);recovered=true}catch{}}
   entries=original;window.btCloudBackupChanged?.();
   return {ok:false,error:recovered?'Deposit not saved; earlier records were restored. Retry.':'Deposit save/recovery could not be verified. Export a backup before retrying.'};
 }
}
function saveDepositRecord(){
 const p=depositPrompt;if(!p)return false;
 for(const [key,id] of [['date','dep_date'],['amount','dep_amount'],['method','dep_method'],['note','dep_note']]){
   const el=document.getElementById(id);if(el)p[key]=el.value;
 }
 const checkbox=document.getElementById('dep_confirmed');if(checkbox)p.bankConfirmed=checkbox.checked;
 const e=entries.find(x=>x.id===p.entryId);
 if(!e||e.opened!==p.cycleOpened)return depositError('Account opening cycle changed. Reopen this form.');
 if(!archiveDateValid(p.date)||p.date>td())return depositError('Enter a valid deposit date that is not in the future.');
 if(p.date<e.opened)return depositError('Deposit date cannot precede the account opening date.');
 const amount=String(p.amount).trim();
 if(!/^(?:[0-9]+)(?:\.[0-9]{1,2})?$/.test(amount))return depositError('Enter a positive dollar amount with up to two decimals.');
 const cents=Math.round(Number(amount)*100);
 if(!Number.isSafeInteger(cents)||cents<=0||cents>100000000)return depositError('Deposit amount must be between $0.01 and $1,000,000.');
 const method=String(p.method||'').trim().slice(0,100),note=String(p.note||'').trim().slice(0,300);
 if(!method)return depositError('Identify the deposit source or method.');
 const original=p.recordId?depositLedgerRows(e).find(x=>x.id===p.recordId):null;
 if(p.recordId&&(!original||JSON.stringify(original)!==p.originalFingerprint))return depositError('This deposit changed. Reopen it before editing.');
 const materiallyChanged=!!original&&(original.date!==p.date||original.amountCents!==cents||original.method!==method);
 if(materiallyChanged&&original.bankConfirmed&&p.bankConfirmed&&!p.reconfirmed)return depositError('Confirm again if the bank counted this revised deposit.');
 const id=original?.id||'de_'+dpId(),now=td();
 const record={...original,id,cycleOpened:e.opened,date:p.date,amountCents:cents,method,note,
   ...(p.fundingId?{purpose:'balance-funding',requirementId:p.fundingId}:{}),
   bankConfirmed:p.bankConfirmed===true,confirmedAt:p.bankConfirmed?(original?.bankConfirmed&&!materiallyChanged?original.confirmedAt:now):'',
   recordedAt:original?.recordedAt||now,updatedAt:now,
   revisions:original?[...(original.revisions||[]),{...original,revisions:undefined}]:[]};
 const result=depositMutate(e.id,rows=>{
   const index=rows.findIndex(x=>x.id===id);
   if(index>=0)rows[index]=record;else rows.push(record);
   return rows;
 });
 if(!result.ok)return depositError(result.error);
 depositPrompt=null;R();return true;
}
function voidDepositRecord(entryId,recordId){
 const e=entries.find(x=>x.id===entryId),row=depositLedgerRows(e).find(x=>x.id===recordId);
 if(!row)return false;
 cfm={title:'Void deposit record?',msg:'Mark this deposit record as void? It will stop counting toward progress, but its evidence history remains saved.',confirmLabel:'Void record',action:()=>{
   const result=depositMutate(entryId,rows=>rows.map(x=>x.id!==recordId?x:{
     ...x,voidedAt:td(),revisions:[...(x.revisions||[]),{...x,revisions:undefined}]}));
   cfm=null;if(!result.ok){if(window.btNotify)btNotify(result.error,{title:'Save failed',tone:'danger'})}
   R();
 }};R();return true;
}
function rDepositRecord(){
 const p=depositPrompt;if(!p)return'';
 return '<div class="ov" onclick="closeDepositRecord()"><section class="modal research-editor" role="dialog" aria-modal="true" aria-labelledby="deposit-record-title" onclick="event.stopPropagation()">'+
 '<header class="research-editor-header"><h2 id="deposit-record-title">'+(p.recordId?'Correct recorded deposit':p.fundingId?'Record qualifying funding':'Record direct deposit')+'</h2><p>'+esc(p.bank)+' · opened '+esc(fD(p.cycleOpened))+'</p></header>'+
 '<div class="research-editor-body"><p class="research-caveat">A recorded deposit is not proof of qualification. Bank-counted status is based only on your explicit confirmation; completing bonus requirements is a separate action.</p>'+
 '<div class="fg"><label for="dep_date">Actual deposit date</label><input class="dd-input" type="date" id="dep_date" max="'+td()+'" min="'+esc(p.cycleOpened)+'" value="'+esc(p.date)+'" oninput="depositRecordChanged(\'date\',this.value)"></div>'+
 '<div class="fg"><label for="dep_amount">Amount ($)</label><input class="dd-input" id="dep_amount" type="number" inputmode="decimal" min="0.01" max="1000000" step="0.01" value="'+esc(p.amount)+'" oninput="depositRecordChanged(\'amount\',this.value)"></div>'+
 priorDepositMethodsMarkup(p)+
 '<div class="fg"><label for="dep_method">Source / method</label><input class="dd-input" id="dep_method" maxlength="100" value="'+esc(p.method)+'" placeholder="e.g. Employer payroll" oninput="depositRecordChanged(\'method\',this.value)"></div>'+
 '<div class="fg"><label for="dep_note">Notes (optional)</label><textarea class="dd-input" id="dep_note" maxlength="300" rows="2" oninput="depositRecordChanged(\'note\',this.value)">'+esc(p.note)+'</textarea></div>'+
 '<label class="experience-confirm"><input type="checkbox" id="dep_confirmed" '+(p.bankConfirmed?'checked':'')+' onchange="depositPrompt.bankConfirmed=this.checked;depositPrompt.reconfirmed=this.checked"><span>'+(p.fundingId?'I verified this deposit qualifies to start the balance period':'I verified the bank counted this deposit')+'</span></label>'+
 (p.error?'<p class="bt3655-field-error" role="alert" id="dep-error">'+esc(p.error)+'</p>':'')+
 '</div><footer class="research-editor-footer"><button type="button" class="btn-p" onclick="saveDepositRecord()">Save deposit</button><button type="button" class="btn-s" onclick="closeDepositRecord()">Cancel</button></footer></section></div>';
}

function rReqMet(){
  const p=reqPrompt;
  if(!p)return'';
  let h='<div class="cbg" onclick="skipReq()"><div class="rcv-box" role="dialog" aria-modal="true" aria-labelledby="req-title" onclick="event.stopPropagation()">';
  h+='<h3 id="req-title">Requirement completed</h3><div class="sub" id="req-help">When did you finish every requirement for '+esc(p.bank)+'? This will not mark the bonus as paid.</div>';
  if(p.autoCheck)h+='<p class="bt3855-review-note"><b>Final requirement selected</b><br>Confirm completion to save your last check and date. Cancel leaves only this step unchecked.</p>';
  h+='<label for="req_date">Completion date</label><input class="dd-input" type="date" id="req_date" max="'+td()+'" aria-describedby="req-help'+(p.error?' req-date-error':'')+'"'+(p.error?' aria-invalid="true"':'')+' oninput="if(reqPrompt){reqPrompt.date=this.value;reqPrompt.confirmed=false;const confirm=document.getElementById(\'req_confirmed\');if(confirm)confirm.checked=false;reqPrompt.error=\'\';reqPrompt.warningReviewed=false;this.removeAttribute?.(\'aria-invalid\');this.setAttribute?.(\'aria-describedby\',\'req-help\');document.getElementById(\'req-date-error\')?.remove?.();refreshStageReview(\'requirements\')}" value="'+esc(p.date||'')+'" onclick="event.stopPropagation()">';
  const entry=entries.find(e=>e.id===p.entryId);
  const rules=entry?.financialRules?.requirements||[];
  h+='<details class="bt-stage-terms"><summary>Applicable reward requirements</summary><p>Confirm only the selected reward and applicable alternatives, including qualifying sources/counts, recurring periods, balance/standing and companion conditions.</p><ul>'+rules.map(r=>{const due=btRequirementDeadlineContext(entry,r);const label=window.BTFinancialRules?.requirementActionLabel?.(r);return '<li>'+(label&&label!==r.text?'<b>'+esc(label)+'</b><br>':'')+esc(r.text)+(due.confirmed?' · '+esc('Recorded deadline '+fD(due.date)):'')+'</li>'}).join('')+'</ul>'+(!rules.length?'<p>'+esc(entry?.completeBonusText||'Saved offer requirements need verification.')+'</p>':'')+'</details>';
  h+='<label class="bt-simple-check"><input type="checkbox" id="req_confirmed" '+(p.confirmed?'checked ':'')+'onchange="reqPrompt.confirmed=this.checked"><span>I confirm this actual completion date and that all applicable bonus requirements were met.</span></label>';
  h+=lifecycleExceptionField(p,'requirements',lifecycleRequirementIssues(entry,p.date));
  if(p.error)h+='<p class="bt3655-field-error" role="alert" id="req-date-error">'+esc(p.error)+'</p>';
  h+='<div class="crow"><button type="button" class="c-c" onclick="skipReq()">Cancel</button>'+(p.hasExisting?'<button type="button" class="c-r" onclick="confirmClearReqMet()">Clear</button>':'')+'<button type="button" class="c-g" onclick="reqSubmit()">Save date</button></div>';
  h+='</div></div>';
  return h
}
function replacementDisplayStatus(e){
  try{const stage=window.btLifecycleStageForEntry?.(e);if(stage?.label)return stage.label}catch{}
  const raw=replaceCandidateStatus(e);
  try{return displayStatusMeta(raw,e)?.label||'Review required'}catch{return'Review required'}
}
function replacementAccountCard(e){
  const ref=getEntryDisplayId(e)||'';
  let h='<div class="replacement-account">'+bankLogo(e.bank,true)+'<div class="replacement-account-info"><div class="replacement-account-name">'+esc(e.bank||'Account')+'</div><div class="replacement-account-meta">'+esc(entryTypeLabel(e))+' · '+esc(replacementDisplayStatus(e))+'</div></div>';
  if(e.bonus>0)h+='<div class="replacement-account-amount">'+fM(e.bonus)+'</div>';
  h+='<dl class="replacement-account-dates">';
  if(e.opened)h+='<div><dt>Opened</dt><dd>'+fD(e.opened)+'</dd></div>';
  if(e.closed)h+='<div><dt>Closed</dt><dd>'+fD(e.closed)+'</dd></div>';
  if(ref&&!/pending/i.test(ref))h+='<div><dt>Record</dt><dd>'+esc(ref)+'</dd></div>';
  return h+'</dl></div>';
}
function rOverwrite(){
  if(!overwritePrompt)return'';
  const p=overwritePrompt,ex=p.existingEntry,isHistory=!isActiveEntry(ex);
  let h='<div class="cbg" onclick="window.btVerifiedImportCancel?.();overwritePrompt=null;R()"><div class="ow-box replacement-dialog" role="dialog" aria-modal="true" aria-labelledby="replacement-confirm-title" onclick="event.stopPropagation()">';
  h+='<h3 id="replacement-confirm-title">'+(p.removeEntryId?'Replace and remove duplicate?':isHistory?'Start a new cycle?':'Replace this account?')+'</h3>';
  h+='<div class="sub">'+(p.removeEntryId?'Replace the account below and remove the duplicate you were editing.':isHistory?'Use your new offer details for this account. The previous cycle will be retained in its history.':'Replace the account below with your new offer details. Review the existing account before confirming.')+'</div>';
  h+=replacementAccountCard(ex);
  h+='<div class="replacement-new-offer"><span>New offer</span><strong>'+esc(p.newData.bank)+(p.newData.bonus>0?' · '+fM(p.newData.bonus):'')+'</strong>'+(p.newData.opened?'<span>Opened '+fD(p.newData.opened)+'</span>':'')+'</div>';
  h+='<div class="replacement-actions">';
  h+='<button type="button" class="btn-p" onclick="doOverwrite()">'+(isHistory?'Start new cycle':'Confirm replacement')+'</button>';
  h+='<button type="button" class="btn-s" onclick="doOpenExisting()">View existing account</button>';
  h+='<button type="button" class="btn-s" onclick="doAddNew()">Add separate account</button>';
  h+='<button type="button" class="replacement-back" onclick="window.btVerifiedImportCancel?.();overwritePrompt=null;R()">Cancel</button>';
  return h+'</div></div></div>';
}
function rMatchPicker(){
  if(!matchPickerPrompt)return'';
  const p=matchPickerPrompt;
  let h='<div class="cbg" onclick="matchPickerPrompt=null;R()"><div class="ow-box replacement-dialog" role="dialog" aria-modal="true" aria-labelledby="replacement-match-title" onclick="event.stopPropagation()">';
  h+='<h3 id="replacement-match-title">Choose a matching account</h3><div class="sub">Select the correct account type for '+esc(p.newData.bank)+'.</div><div class="replacement-options">';
  p.matches.forEach(m=>{h+='<button type="button" class="replacement-match" data-entry-id="'+esc(encodeURIComponent(m.id))+'" onclick="chooseMatch(decodeURIComponent(this.dataset.entryId))">'+replacementAccountCard(m)+'</button>'});
  h+='</div><div class="replacement-actions"><button type="button" class="btn-s" onclick="skipMatchPickerToNew()">Add separate account</button><button type="button" class="replacement-back" onclick="matchPickerPrompt=null;R()">Cancel</button></div></div></div>';
  return h;
}
function rReplacementPicker(){
  if(!replacementPickerPrompt)return'';
  const p=replacementPickerPrompt,selected=p.selectedId||p.candidates[0]?.id||'';
  let h='<div class="cbg" onclick="window.btVerifiedImportCancel?.();replacementPickerPrompt=null;R()"><div class="ow-box replacement-dialog" role="dialog" aria-modal="true" aria-labelledby="replacement-picker-title" onclick="event.stopPropagation()">';
  h+='<h3 id="replacement-picker-title">Replace an old entry?</h3><div class="sub">'+(p.currentId?'Choose the account to replace. The duplicate you were editing will be removed after confirmation.':'Choose the account for your new offer. Review the replacement before saving.')+'</div>';
  h+='<fieldset class="replacement-options"><legend>Matching account'+(p.candidates.length===1?'':'s')+'</legend>';
  p.candidates.forEach(c=>{
    h+='<label class="replacement-choice'+(c.id===selected?' selected':'')+'"><input type="radio" name="replacement-account" value="'+esc(c.id)+'" data-entry-id="'+esc(encodeURIComponent(c.id))+'"'+(c.id===selected?' checked':'')+' onchange="setReplacementPickerTarget(decodeURIComponent(this.dataset.entryId))">'+replacementAccountCard(c)+'</label>';
  });
  h+='</fieldset><div class="replacement-actions"><button type="button" class="btn-p" onclick="doReplacementPickerReplace()">Review replacement</button>';
  if(!p.currentId)h+='<button type="button" class="btn-s" onclick="doReplacementPickerCreateSeparate()">Add separate account</button>';
  h+='<button type="button" class="replacement-back" onclick="doReplacementPickerBack()">Back to entry</button>';
  return h+'</div></div></div>';
}
function rAnalyzer(){let h='<div class="bt3651-terms-review"><div class="bt3651-tool-head"><div><h2>Review promo terms</h2><p>Paste the full offer terms to review the requirements.</p></div><button type="button" class="bt3651-tool-close" aria-label="Close promo terms" onclick="closeTrackerTool(\'promo-terms\')">×</button></div><label class="bt3651-input-label" for="az_input">Offer terms</label><textarea id="az_input" class="bt3651-terms-input" oninput="analyzerText=this.value" placeholder="Paste the promotion terms and conditions…">'+esc(analyzerText)+'</textarea><div class="bt3651-tool-actions"><button type="button" class="bt360-secondary" onclick="closeTrackerTool(\'promo-terms\')">Close</button><button type="button" class="bt360-primary" onclick="runMainAnalyze()">Review terms</button></div>';if(analyzerResult){const r=analyzerResult;h+='<div style="margin-top:8px">';if(r.notesForTracker){h+='<div class="tc-box" style="padding:12px;border-radius:12px"><div class="tc-body" style="font-size:13px;line-height:1.8">'+highlightTC(r.notesForTracker)+'</div></div>'}else{h+='<div style="padding:12px;background:var(--bg);border-radius:12px;font-size:13px;line-height:1.8">';if(r.bonusAmount)h+='<div>* Bonus: '+esc(r.bonusAmount)+'</div>';if(r.ddAmount)h+='<div>* DD: '+esc(r.ddAmount)+(r.ddCount?' (x'+r.ddCount+')':'')+'</div>';if(r.debitTxns)h+='<div>* Debit Txns: '+esc(r.debitTxns)+'</div>';if(r.timeline)h+='<div>* Timeline: '+esc(r.timeline)+'</div>';if(r.monthlyFee)h+='<div>* Monthly Fee: '+esc(r.monthlyFee)+'</div>';if(r.promoCode)h+='<div>* Promo: '+esc(r.promoCode)+'</div>';if(r.churnRule)h+='<div>* Churn: '+esc(r.churnRule)+'</div>';if(r.earlyCloseFee)h+='<div>* Close Fee: '+esc(r.earlyCloseFee)+'</div>';h+='</div>'}h+='<button class="btn-p" style="margin-top:8px;font-size:13px;padding:12px" onclick="fillFromAI()">\u2B07 Review & Create Entry</button>';h+='</div>'}h+='</div>';return h}
function openAdd(){window.btVerifiedImportCancel?.();resetModalValidation();modal={bank:'',accountType:'unknown',bonus:0,churn:'',churnable:null,churnability:'',churnReason:'',churnDecisionSource:'',opened:'',closed:'',bonusRecd:'',reqMet:'',notes:'',analyzedTC:'',minHoldDays:0,earlyCloseFee:null,closeFeeCountdownDays:'',dataPoint:'',reqDays:0,referralBonus:0,checklist:[],phoneNum:'',feeChecked:false,monthlyFeeYNText:'',promoCodeText:'',avoidMonthlyFeeText:'',eligibilityText:'',expirationDateText:'',requiredDaysText:'',completeBonusText:'',earlyTerminationFeeText:'',fundedDays:0,fundingAmount:0,fundingAmountText:'',payoutTimingText:'',customTimers:[],analysis:null,analyzerHistory:[],history:[]};overwritePrompt=null;matchPickerPrompt=null;replacementPickerPrompt=null;showInlineAZ=false;inlineResult=null;R()}
try{window.openAdd=openAdd}catch{}
function formatAnalyzedBankName(name,isBiz){let bank=(name||'').trim();if(!bank)return isBiz?'Biz':'';bank=bank.replace(/\s+/g,' ').trim();if(isBiz){if(/\bbiz\b/i.test(bank))return bank;if(/\bbusiness\b/i.test(bank))return bank.replace(/\bbusiness\b/i,'Biz').replace(/\s+/g,' ').trim();return bank+' Biz'}return bank}
function openEdit(id){const e=entries.find(x=>x.id===id);if(e){resetModalValidation();modal={...e,analysis:e.analysis||null,analyzerHistory:normalizeAnalyzerHistoryList(e.analyzerHistory),history:normalizeEntryHistoryList(e.history),analyzedTC:e.analyzedTC||'',requiredDaysText:e.requiredDaysText||(e.reqDays>0?String(e.reqDays):''),earlyTerminationFeeText:e.earlyTerminationFeeText||(e.earlyCloseFee>0?String(e.earlyCloseFee):''),closeFeeCountdownDays:closeHoldDisplayValue(e),_manualReplaceTarget:'',_edit:true};showInlineAZ=false;inlineResult=null;R()}}
function closeModal(){if(!entrySaveBusy&&!replacementPickerPrompt&&!overwritePrompt)window.btVerifiedImportCancel?.();resetModalValidation();modal=null;showInlineAZ=false;inlineResult=null;R()}
function clearFields(){if(!modal)return;modal.accountType='personal';delete modal.productType;['bonus','churn','churnability','churnReason','churnDecisionSource','opened','closed','bonusRecd','reqMet','dataPoint','notes','phoneNum','monthlyFeeYNText','promoCodeText','avoidMonthlyFeeText','completeBonusText','earlyTerminationFeeText','eligibilityText','expirationDateText','requiredDaysText','closeFeeCountdownDays'].forEach(k=>{modal[k]=''});modal.customTimers=[];['reqDays','minHoldDays','earlyCloseFee','referralBonus'].forEach(k=>{modal[k]=0});modal.bonus=0;modal.churnable=null;modal.feeChecked=false;R()}
function parseCloseFeeAmount(text){const raw=String(text||'').trim();if(!raw)return 0;if(/^(none|no|n\/a)$/i.test(raw))return 0;const m=raw.match(/\$?([\d,]+(?:\.\d+)?)/);return m?parseInt(String(m[1]).replace(/,/g,''),10)||0:0}
function parseRequirementDaysText(v){
  const raw=String(v??'').trim();
  if(/^\d{1,4}$/.test(raw))return parseInt(raw,10);
  // Amounts, dates, business days and calendar months are not calendar-day counts.
  // A range or competing durations needs explicit review rather than its first number.
  if(/\d\s*[-–—]\s*\d+\s*(?:calendar\s+)?days?\b/i.test(raw))return 0;
  const counts=[...raw.matchAll(/\b(\d{1,4})\s+(?:calendar\s+)?days?\b/gi)]
    .filter(m=>!/[\d,$.]$/.test(raw.slice(0,m.index)))
    .map(m=>parseInt(m[1],10));
  const unique=[...new Set(counts)];
  return unique.length===1?unique[0]:0;
}
function syncRequiredDaysFromModal(d){const raw=String(modal.requiredDaysText??'').trim();const parsed=parseRequirementDaysText(raw);if(raw){d.requiredDaysText=raw;d.reqDays=parsed}else if((modal.reqDays||0)>0){d.reqDays=parseInt(modal.reqDays,10)||0;d.requiredDaysText=String(d.reqDays)}else{d.requiredDaysText='';d.reqDays=0}return d.reqDays}
function applyCountdownFromModal(d){const raw=String(modal.closeFeeCountdownDays??'').trim();if(raw===''){d.minHoldDays=0;d.closeFeeCountdownDays='';d.feeChecked=false;return true}const wanted=Math.max(0,parseInt(raw,10)||0);if(wanted===0){d.minHoldDays=0;d.closeFeeCountdownDays='';d.feeChecked=false;return true}d.minHoldDays=wanted;d.closeFeeCountdownDays=String(wanted);d.feeChecked=false;return true}

let modalValidationErrors=Object.create(null),termsReviewBusy=false,termsReviewError='';
function resetModalValidation(){modalValidationErrors=Object.create(null)}
function modalErrorRow(field){
 const labels={bank:/^Bank Name/i,eligibility:/^Can this bonus be earned again/i,churn:/^(?:Eligibility Reset \/ Churn Rule|Waiting period before another bonus)/i};
 return Array.from(document.querySelectorAll('.modal .fg')).find(row=>labels[field]?.test((row.querySelector('label')?.textContent||'').trim()))||null;
}
function renderModalErrors(){
 const box=document.querySelector('.modal');if(!box)return;
 Object.entries(modalValidationErrors).forEach(([field,message])=>{
  const row=modalErrorRow(field),base=row||box.querySelector('.m-hdr');if(!base)return;
  const id='bt3655-error-'+field;let p=box.querySelector('#'+id);
  if(!p){p=document.createElement('p');p.id=id;p.className=field==='general'?'bt3655-form-alert':'bt3655-field-error';p.setAttribute('role','alert');if(row)row.appendChild(p);else base.insertAdjacentElement('afterend',p)}
  p.textContent=message;
  const input=row?.querySelector('input,select,textarea');
  if(input){input.setAttribute('aria-invalid','true');input.setAttribute('aria-describedby',id)}
 });
}
function modalError(field,message){
 modalValidationErrors[field]=String(message);renderModalErrors();
 const focus=modalErrorRow(field)?.querySelector('input,select,textarea')||document.getElementById('bt3655-error-general');
 focus?.focus?.({preventScroll:true});focus?.scrollIntoView?.({block:'center'});return false;
}
function renderTermsReviewFeedback(){
 const input=document.getElementById('az_input');if(!input)return;
 const actions=input.parentElement?.querySelector('.bt3651-tool-actions');if(!actions)return;
 let p=document.getElementById('bt3655-terms-feedback');
 if(!p){p=document.createElement('p');p.id='bt3655-terms-feedback';p.setAttribute('role','status');p.setAttribute('aria-live','polite');actions.parentNode.insertBefore(p,actions)}
 p.className='bt3655-terms-feedback'+(termsReviewError?' is-error':'');p.textContent=termsReviewError;
 input.setAttribute('aria-describedby',p.id);
 if(termsReviewError)input.setAttribute('aria-invalid','true');else input.removeAttribute('aria-invalid');
 const button=actions.querySelector('button[onclick="runMainAnalyze()"]');
 if(button){button.id='bt3655-review-terms';button.disabled=termsReviewBusy;button.textContent=termsReviewBusy?'Reviewing…':'Review terms';button.setAttribute('aria-busy',termsReviewBusy?'true':'false')}
}
function termsError(message){
 termsReviewError=message;renderTermsReviewFeedback();
 document.getElementById('az_input')?.focus({preventScroll:true});return false;
}
function onFormInput(event){
 const input=event.target;
 if(input?.id==='az_input'){
  analyzerText=input.value;termsReviewError='';analyzerResult=null;renderTermsReviewFeedback();
  const panel=input.closest('.bt3651-terms-review'),actions=panel?.querySelector('.bt3651-tool-actions');
  if(actions?.nextElementSibling)actions.nextElementSibling.hidden=true;
  return;
 }
 const row=input?.closest?.('.modal .fg');if(!row)return;
 const label=(row.querySelector('label')?.textContent||'').trim();
 const field=/^Bank Name/i.test(label)?'bank':/^Can this bonus be earned again/.test(label)?'eligibility':/^Eligibility Reset \/ Churn Rule/.test(label)?'churn':'';
 if(field){delete modalValidationErrors[field];row.querySelector('#bt3655-error-'+field)?.remove();const el=row.querySelector('input,select,textarea');el?.removeAttribute('aria-invalid');el?.removeAttribute('aria-describedby')}
 if(modalValidationErrors.general){delete modalValidationErrors.general;document.getElementById('bt3655-error-general')?.remove()}
}
document.addEventListener('input',onFormInput,true);
document.addEventListener('change',onFormInput,true);

let entrySaveBusy=false;
function modalControlValueByLabel(labelRe){
  const box=document.querySelector('.modal');
  if(!box)return null;
  const rows=Array.from(box.querySelectorAll('.fg'));
  for(const row of rows){
    const label=(row.querySelector('label')?.textContent||'').replace(/\s+/g,' ').trim();
    if(!labelRe.test(label))continue;
    const control=row.querySelector('input,textarea,select');
    if(control)return control.value;
  }
  return null;
}
function syncModalFromEditDOM(){
  if(!modal)return;
  try{document.activeElement&&document.activeElement.blur&&document.activeElement.blur()}catch{}
  const setStr=(key,re)=>{const v=modalControlValueByLabel(re);if(v!==null)modal[key]=v};
  const setNum=(key,re)=>{const v=modalControlValueByLabel(re);if(v!==null)modal[key]=parseInt(v,10)||0};
  setStr('bank',/^Bank Name/i);
  setStr('accountType',/^Account Type/i);
  setStr('productType',/^Deposit product/i);
  setNum('bonus',/^Amount/i);
  setStr('churn',/^(?:Churn Rule|Waiting period before another bonus)/i);
  setStr('monthlyFeeYNText',/^Monthly Fee/i);
  setStr('promoCodeText',/^Promo Code/i);
  setStr('dataPoint',/^(?:Known DD|Deposit method or report)/i);
  setStr('expirationDateText',/^Promo Expiration/i);
  setNum('fundedDays',/^(?:Funding Deadline Days|Days allowed to add money)/i);
  setStr('fundingAmountText',/^(?:Funding Amount|Deposit amount \/ bonus tier)/i);
  const fundingRaw=modalControlValueByLabel(/^(?:Funding Amount|Deposit amount \/ bonus tier)/i);
  if(fundingRaw!==null)modal.fundingAmount=parseCloseFeeAmount(fundingRaw);
  setStr('payoutTimingText',/^Payout Timing/i);
  setStr('avoidMonthlyFeeText',/^How to Avoid/i);
  setStr('completeBonusText',/^How to Complete/i);
  const holdRaw=modalControlValueByLabel(/^(?:Close (Fee Days After Opened|Hold Days)|Days to keep the account open)/i);
  if(holdRaw!==null){
    modal.closeFeeCountdownDays=holdRaw;
    modal.minHoldDays=parseInt(holdRaw,10)||0;
    modal.feeChecked=false;
  }
  setStr('closeRuleBasis',/^(?:Close Rule Basis|When the waiting period starts)/i);
  setNum('closeBufferDays',/^(?:Close Buffer Days|Extra days before closing)/i);
  const mfv=modalControlValueByLabel(/^Monthly Fee Checked/i);
  if(mfv!==null)modal.monthlyFeeChecked=String(mfv).toLowerCase()==='yes';
  setStr('closeRuleText',/^Close Rule Wording/i);
  setStr('eligibilityText',/^(?:Eligibility|Rules for earning another bonus)/i);
  const reqRaw=modalControlValueByLabel(/^How Many Days Required/i);
  if(reqRaw!==null){
    modal.requiredDaysText=reqRaw;
    modal.reqDays=parseRequirementDaysText(reqRaw);
  }
  setStr('opened',/^Opened$/i);
  setStr('closed',/^Closed$/i);
  setStr('bonusRecd',/^Bonus Received/i);
  setStr('reqMet',/^(?:Req Met|Requirements completed)/i);
  setStr('notes',/^Your Notes/i);
  setStr('analyzedTC',/^Analyzed T&C Summary/i);
}
function saveEntriesStrict(rows){
  try{
    commitEntriesWithArchive(rows||[]);
    window.btCloudBackupChanged?.();
    return true;
  }catch(err){
    console.error('Bank Bonus Tracker save failed',err);
    alert('Save failed. Your browser did not confirm the data was stored. Please export a backup, free storage if needed, then try again.');
    return false;
  }
}
function saveEntryFromButton(btn,ev){
 if(ev){ev.preventDefault();ev.stopPropagation()}
 if(entrySaveBusy||!modal)return false;
 entrySaveBusy=true;const old=btn?.innerHTML||'';
 if(btn){btn.disabled=true;btn.setAttribute('aria-busy','true');btn.textContent='Saving…'}
 setTimeout(()=>{
  try{
   syncModalFromEditDOM();const result=saveEntry();
   if(result===true)window.btNotify?.('Entry saved.');
   else if(result!=='duplicate-prompt'&&!Object.keys(modalValidationErrors).length&&modal)modalError('general','Could not save. Your draft remains here; review and retry.');
  }catch(error){console.error('Entry save failed',error);if(modal)modalError('general','Unable to save. Your draft is preserved; retry.')}
  finally{entrySaveBusy=false;if(btn&&document.body.contains(btn)){btn.disabled=false;btn.removeAttribute('aria-busy');btn.innerHTML=old}}
 },0);return false;
}
function collectModalEntryData(){
  syncModalFromEditDOM();
  const bank=(modal.bank||'').trim();
  if(!bank)return modalError('bank','Enter the bank or credit union name.');
  syncModalAccountTypeFromBank();
  const d={bank,accountType:normalizeAccountType(modal.accountType)||'personal',bonus:modal.bonus||0,churn:modal.churn||'',opened:modal.opened||'',closed:modal.closed||'',bonusRecd:modal.bonusRecd||'',reqMet:modal.reqMet||'',notes:modal.notes||'',analyzedTC:modal.analyzedTC||'',minHoldDays:modal.minHoldDays||0,closeFeeCountdownDays:modal.closeFeeCountdownDays||'',earlyCloseFee:modal.earlyCloseFee??null,reqDays:modal.reqDays||0,referralBonus:modal.referralBonus||0,dataPoint:modal.dataPoint||'',fundedDays:modal.fundedDays||0,fundingAmount:modal.fundingAmount||0,fundingAmountText:modal.fundingAmountText||'',payoutTimingText:modal.payoutTimingText||'',phoneNum:modal.phoneNum||'',feeChecked:modal.feeChecked||false,monthlyFeeYNText:modal.monthlyFeeYNText||'',monthlyFeeAmountText:modal.monthlyFeeAmountText||'',monthlyFeeFrequency:modal.monthlyFeeFrequency||'',monthlyFeeWaiverType:modal.monthlyFeeWaiverType||'',monthlyFeeWaiverAmountText:modal.monthlyFeeWaiverAmountText||'',monthlyFeeWaiverText:modal.monthlyFeeWaiverText||'',promoCodeText:modal.promoCodeText||'',avoidMonthlyFeeText:modal.avoidMonthlyFeeText||'',completeBonusText:modal.completeBonusText||'',earlyTerminationFeeText:modal.earlyTerminationFeeText||'',eligibilityText:modal.eligibilityText||'',expirationDateText:modal.expirationDateText||'',requiredDaysText:modal.requiredDaysText||'',closeRuleBasis:normalizeCloseRuleBasis(modal.closeRuleBasis),closeBufferDays:(Number.isFinite(parseInt(modal.closeBufferDays,10))&&parseInt(modal.closeBufferDays,10)>=0?parseInt(modal.closeBufferDays,10):BUFFER_DAYS),closeRuleText:modal.closeRuleText||'',closeRestrictionType:modal.closeRestrictionType||'',monthlyFeeChecked:!!modal.monthlyFeeChecked,schemaVersion:parseInt(modal.schemaVersion||0,10)||0,financialRules:modal.financialRules?JSON.parse(JSON.stringify(modal.financialRules)):null,feeScheduleRaw:modal.feeScheduleRaw||'',eligibilityRules:Array.isArray(modal.eligibilityRules)?modal.eligibilityRules.map(r=>({...r})):[],couponEnrollmentDate:modal.couponEnrollmentDate||'',offerEnrollmentDate:modal.offerEnrollmentDate||'',eligibilityScope:modal.eligibilityScope||modal.analysis?.eligibilityScope||'',eligibilityEvidenceText:modal.eligibilityEvidenceText||modal.analysis?.eligibilityEvidenceText||modal.eligibilityText||'',eligibilityAnchorEvidenceText:modal.eligibilityAnchorEvidenceText||modal.analysis?.eligibilityAnchorEvidenceText||'',currentCustomerEvidenceText:modal.currentCustomerEvidenceText||modal.analysis?.currentCustomerEvidenceText||'',reapplicationAction:modal.reapplicationAction||modal.analysis?.reapplicationAction||'',promoSourceUrl:modal.promoSourceUrl||'',feeScheduleSourceUrl:modal.feeScheduleSourceUrl||'',termsVerifiedAt:modal.termsVerifiedAt||'',eligibilityEvidenceSource:modal.eligibilityEvidenceSource||modal.analysis?.eligibilityEvidenceSource||(modal.tcSourceId?'saved-tc':''),churnPeriodValue:parseInt(modal.churnPeriodValue||modal.analysis?.churnPeriodValue||0,10)||0,churnPeriodUnit:modal.churnPeriodUnit||modal.analysis?.churnPeriodUnit||'',tcSourceRaw:modal.tcSourceRaw||'',tcSourceId:modal.tcSourceId||'',tcSourceUpdatedAt:modal.tcSourceUpdatedAt||'',analysis:(modal.analysis&&typeof modal.analysis==='object')?modal.analysis:null,analyzerHistory:normalizeAnalyzerHistoryList(modal.analyzerHistory),history:normalizeEntryHistoryList(modal.history),customTimers:normalizeTimerList(modal.customTimers)};
  if(modal.churnable===false||modal.analysis?.churnable===false)d.churnable=false;
  else if(modal.churnable===true||modal.analysis?.churnable===true||modal.churn)d.churnable=true;
  d.churnability=modal.churnability||modal.analysis?.churnability||(d.churnable===false?'not-repeatable':d.churn?'repeatable':'');
  d.churnBasis=modal.churnBasis||modal.analysis?.churnBasis||'';
  d.sourceEligibilityBasis=modal.sourceEligibilityBasis||modal.analysis?.sourceEligibilityBasis||(d.churnBasis==='bonus'?'bonus-received':d.churnBasis==='opened'?'account-opened':d.churnBasis==='closed'?'account-closed':'');
  d.churnReason=modal.churnReason||modal.analysis?.churnReason||'';
  d.churnDecisionSource=modal.churnDecisionSource||modal.analysis?.churnDecisionSource||(modal.analysis?'analyzer-reviewed':'user-confirmed');
  d.churnDecisionConfirmedAt=modal.churnDecisionConfirmedAt||td();
  d.productType=normalizeProductType(modal.productType)||entryProductType(modal);
  const inheritedPolicy=eligibilityPolicyEntry(d);
  if(inheritedPolicy!==d)ELIGIBILITY_POLICY_FIELDS.forEach(key=>{
    if(Object.prototype.hasOwnProperty.call(inheritedPolicy,key))d[key]=inheritedPolicy[key];
  });
  applyChurnDecisionFields(d);
  try{if(window.BTEligibilityGate&&typeof window.BTEligibilityGate.stamp==='function')Object.assign(d,window.BTEligibilityGate.stamp(d))}catch{}
  sanitizeCloseFieldsForEntry(d);
  syncRequiredDaysFromModal(d);
  if(String(modal.earlyTerminationFeeText||'').trim())delete d.closeTimerClearedWithoutFeeVerification;
  applyCountdownFromModal(d);
  hydrateTimersFromOpened(d);
  Object.assign(d,normalizeLifecycleEntry(d));
  return d
}
function saveEntry(){
  const d=collectModalEntryData();
  if(!d)return false;
  if(modal._verifiedLink&&window.btVerifiedImportCheck?.(d)===false){alert('Reviewed terms changed during save projection. No entry was saved; use the regular JSON review.');return false;}
  const financial=window.BTFinancialRules?.validate(d);
  if(d.schemaVersion===3&&!d.financialRules||financial&&!financial.ok)return modalError('general','Financial rules need verification before saving. '+(financial?.issues.map(x=>x.message).join(' ')||'Structured rules are missing.'))
  const original=modal._edit?entries.find(e=>e.id===modal.id):null;
  if(d.opened&&(!archiveDateValid(d.opened)||d.opened>td()))return modalError('general','Use an actual opening date, today or earlier, or leave this as an unopened draft.');
  if(!modal._entryFileImport&&['reqMet','bonusRecd','closed'].some(k=>String(d[k]||'')!==String(original?.[k]||'')))return modalError('general','Record or correct requirements, payments and closure separately through their actual-event reviews.');
  if(d.opened&&(!original||original.opened!==d.opened)&&!d.offerEnrollmentDate&&!d.couponEnrollmentDate&&document.getElementById('bt_same_day_enrollment')?.checked===true){
    d.offerEnrollmentDate=d.opened;d.couponEnrollmentDate=d.opened;
  }
  if(d.opened&&(!original||original.opened!==d.opened)){
    const issues=lifecycleOpeningIssues(d),reason=String(modal._openingExceptionReason||'').trim().slice(0,1000);
    if(issues.length&&!reason)return modalError('general','Verify the offer and enrollment, or enter why you are recording the actual opening before those checks are resolved.');
    if(issues.length||reason){d.lifecycleReview={...(original?.lifecycleReview||{})};lifecycleRecordReview(d,'opening',d.opened,reason,issues);}
  }
  if(!modal._edit){
    d.churnDecisionConfirmedAt=d.churnDecisionConfirmedAt||td();
    d.churnDecisionSource=d.churnDecisionSource||'recorded-rule';
  }
  if(!modal._edit&&!modal._skipManualReplacePrompt&&handleManualReplacementPicker(d,'manual','')){closeModal();R();return 'duplicate-prompt'}
  if(!modal._edit&&!modal._skipDuplicateCheck&&handleDuplicateFlow(d,'manual')){closeModal();R();return 'duplicate-prompt'}
  const beforeEntries=entries.map(e=>({...e,checklist:Array.isArray(e.checklist)?[...e.checklist]:[],customTimers:normalizeTimerList(e.customTimers)}));
  const beforeStorage=window.BTPersistence.capture(localStorage,getBackupStorageKeys());
  try{
  let savedEntry=null;
  if(modal._edit){
    const targetId=modal.id;let promotedId='';
    entries=entries.map(e=>{if(e.id!==targetId)return e;let next={...e,...d,checklist:e.checklist||[],customTimers:(d.customTimers&&d.customTimers.length)?d.customTimers:(e.customTimers||[])};hydrateTimersFromOpened(next);Object.assign(next,normalizeLifecycleEntry(next));const beforeId=next.id;next=promoteDraftEntryId(next,beforeId);promotedId=next.id;return next});
    savedEntry=entries.find(e=>e.id===promotedId)||entries.find(e=>e.id===targetId)||null;
  }else{
    const next=assignEntryIdForCreate({...d,checklist:[],customTimers:d.customTimers||[]});hydrateTimersFromOpened(next);Object.assign(next,normalizeLifecycleEntry(next));entries.push(next);savedEntry=next;
  }
  entries=sortE(entries);
  if(!saveEntriesStrict(entries)){entries=beforeEntries;return false}
  if(savedEntry){syncProfileEventsFromEntry(savedEntry);refreshSavedReqFromEntry(savedEntry);learnAnalyzerMemoryFromEntry(savedEntry);saveTermsArchiveForNewCycle(savedEntry,modal._edit?'updated-enrolled-terms':modal._entryFileImport?'verified-json-new-cycle':'new-cycle')}
  const verifiedLinkSave=!!modal._verifiedLink;
  closeModal();
  if(verifiedLinkSave)window.btVerifiedImportSaved?.(savedEntry);
  return true;
  }catch(error){
    try{window.BTPersistence.rollback(localStorage,beforeStorage);}catch(rollbackError){alert('Save recovery needs attention. Keep this page open and export a backup.');}
    entries=beforeEntries;
    alert('The account update was not completed. Previous stored records were restored where possible.');
    return false;
  }
}
function normalizeNewCycleData(d,existing){
  d={...(d||{})}; existing=existing||{};
  const next={...existing,...d};
  next.id=existing.id||d.id||next.id;
  next.bank=d.bank||existing.bank||'';
  next.accountType=normalizeAccountType(d.accountType)||normalizeAccountType(existing.accountType)||inferAccountTypeForEntry(next)||'personal';
  next.productType=normalizeProductType(d.productType)||entryProductType(d);
  next.bonus=(d.bonus||d.bonus===0)?d.bonus:(existing.bonus||0);
  next.churn=d.churn||existing.churn||'';
  next.opened=d.opened||'';
  next.closed='';
  next.closedWithNegativeBalance=null;
  next.bonusRecd='';
  next.reqMet='';
  next.closeRuleBasis=normalizeCloseRuleBasis(d.closeRuleBasis||existing.closeRuleBasis||inferCloseRuleBasisFromText(next));
  const rawBuffer=d.closeBufferDays??existing.closeBufferDays;const parsedBuffer=parseInt(rawBuffer,10);next.closeBufferDays=Number.isFinite(parsedBuffer)&&parsedBuffer>=0?parsedBuffer:BUFFER_DAYS;
  next.closeRuleText=d.closeRuleText||existing.closeRuleText||'';
  next.monthlyFeeChecked=!!d.monthlyFeeChecked;
  // A new account cycle cannot inherit the old fee-period date.
  next.feeCycleDates={};
  next.phoneNum=d.phoneNum||existing.phoneNum||'';
  next.notes=d.notes||'';
  next.checklist=[];
  next.customTimers=normalizeTimerList(d.customTimers||[]);
  hydrateTimersFromOpened(next);
  next.feeChecked=false;
  next.referralBonus=d.referralBonus||0;
  next.dataPoint=d.dataPoint||'';
  next.fundedDays=d.fundedDays||0;
  next.fundingAmount=d.fundingAmount||0;
  next.fundingAmountText=d.fundingAmountText||'';
  next.payoutTimingText=d.payoutTimingText||'';
  next.reqDays=d.reqDays||0;
  next.minHoldDays=d.minHoldDays||0;
  next.closeFeeCountdownDays=d.closeFeeCountdownDays||String(next.minHoldDays||'');
  next.analyzedTC=d.analyzedTC||'';
  next.monthlyFeeYNText=d.monthlyFeeYNText||'';
  next.promoCodeText=d.promoCodeText||'';
  next.avoidMonthlyFeeText=d.avoidMonthlyFeeText||'';
  next.completeBonusText=d.completeBonusText||'';
  next.earlyTerminationFeeText=d.earlyTerminationFeeText||'';
  next.eligibilityText=d.eligibilityText||'';
  next.eligibilityRules=Array.isArray(d.eligibilityRules)?d.eligibilityRules.map(r=>({...r})):[];
  next.couponEnrollmentDate=d.couponEnrollmentDate||'';
  next.offerEnrollmentDate=d.offerEnrollmentDate||'';
  next.tcSourceRaw=d.tcSourceRaw||d.analysis?.rawText||d.analyzedTC||'';
  next.schemaVersion=parseInt(d.schemaVersion||0,10)||0;
  next.financialRules=d.financialRules?JSON.parse(JSON.stringify(d.financialRules)):null;
  next.feeScheduleRaw=d.feeScheduleRaw||'';
  next.eligibilityScope=d.eligibilityScope||'';
  next.eligibilityEvidenceText=d.eligibilityEvidenceText||'';
  next.eligibilityAnchorEvidenceText=d.eligibilityAnchorEvidenceText||'';
  next.eligibilityEvidenceSource=d.eligibilityEvidenceSource||'';
  next.currentCustomerEvidenceText=d.currentCustomerEvidenceText||'';
  next.promoSourceUrl=d.promoSourceUrl||'';
  next.feeScheduleSourceUrl=d.feeScheduleSourceUrl||'';
  next.termsVerifiedAt=d.termsVerifiedAt||'';
  next.sourceEligibilityBasis=d.sourceEligibilityBasis||'';
  next.churnPeriodValue=parseInt(d.churnPeriodValue||0,10)||0;
  next.churnPeriodUnit=d.churnPeriodUnit||'';
  next.expirationDateText=d.expirationDateText||'';
  next.requiredDaysText=d.requiredDaysText||'';
  next.analysis=(d.analysis&&typeof d.analysis==='object')?d.analysis:((existing.analysis&&typeof existing.analysis==='object')?existing.analysis:null);
  next.analyzerHistory=normalizeAnalyzerHistoryList(d.analyzerHistory&&d.analyzerHistory.length?d.analyzerHistory:existing.analyzerHistory);
  next.history=normalizeEntryHistoryList(d.history&&d.history.length?d.history:existing.history);
  next.previousCycles=Array.isArray(existing.previousCycles)?existing.previousCycles.slice():[];
  delete next.bonusPayments;if(d.lifecycleReview)next.lifecycleReview=deepCopy(d.lifecycleReview);else delete next.lifecycleReview;
  return normalizeLifecycleEntry(next);
}
function chooseMatch(id){
  if(!matchPickerPrompt)return;
  const picked=matchPickerPrompt.matches.find(m=>m.id===id);
  if(!picked)return;
  const d=matchPickerPrompt.newData||{};
  overwritePrompt=makeDuplicatePrompt(d,picked,matchPickerPrompt.source||'analyzer');
  matchPickerPrompt=null;
  tab='tracker';search='';expanded=picked.id;
  R();
}
function skipMatchPickerToNew(){if(!matchPickerPrompt)return;modal={...matchPickerPrompt.newData,checklist:[],_skipDuplicateCheck:true};matchPickerPrompt=null;tab='tracker';search='';R()}
function doOpenExisting(){
  if(!overwritePrompt||!overwritePrompt.existingEntry)return;
  const ex={...overwritePrompt.existingEntry};
  overwritePrompt=null;
  modal={...ex,analyzedTC:ex.analyzedTC||'',closeFeeCountdownDays:ex.minHoldDays>0?ex.minHoldDays:'',_edit:true};
  expanded=ex.id;tab='tracker';search='';showInlineAZ=false;inlineResult=null;
  R();
}
function doOverwrite(){
  if(!overwritePrompt)return;
  const p=overwritePrompt;
  const d=p.newData||{};
  if(window.btVerifiedImportReplacementCheck?.(normalizeNewCycleData(d,p.existingEntry))===false){alert('Saved records or terms changed. Nothing was replaced; reopen the verified link.');return;}
  const removeId=p.removeEntryId&&p.removeEntryId!==p.existingEntry.id?p.removeEntryId:'';
  let savedId=p.existingEntry.id;
  entries=entries.filter(e=>!removeId||e.id!==removeId).map(e=>{
    if(e.id!==p.existingEntry.id)return e;
    const oldCycle=archivedCycleSnapshot(e);
    saveOfferVersionFromEntry(e,'archived-before-replace');
    let next=normalizeNewCycleData(d,e);
    if(oldCycle)next.previousCycles=[oldCycle,...(Array.isArray(e.previousCycles)?e.previousCycles:[])];
    next=promoteDraftEntryId(next,e.id);
    savedId=next.id;
    return next;
  });
  entries=sortE(entries);sv(SK,entries);
  const saved=entries.find(e=>e.id===savedId)||null;
  if(saved){syncProfileEventsFromEntry(saved);refreshSavedReqFromEntry(saved);learnAnalyzerMemoryFromEntry(saved);saveTermsArchiveForNewCycle(saved,'replacement-cycle')}
  overwritePrompt=null;modal=null;expanded=savedId;tab='tracker';search='';showInlineAZ=false;inlineResult=null;
  R();
  window.btVerifiedImportSaved?.(saved);
}
function doAddNew(){
  if(!overwritePrompt)return;
  const p=overwritePrompt;
  const d={...p.newData};
  const next=assignEntryIdForCreate({...d,checklist:[],customTimers:normalizeTimerList(d.customTimers||[]),feeChecked:false});
  if(window.btVerifiedImportReplacementCheck?.(next)===false){alert('Saved records or terms changed. Nothing was imported; reopen the verified link.');return;}
  entries.push(next);entries=sortE(entries);sv(SK,entries);
  syncProfileEventsFromEntry(next);refreshSavedReqFromEntry(next);learnAnalyzerMemoryFromEntry(next);saveTermsArchiveForNewCycle(next,'new-separate-cycle');
  overwritePrompt=null;modal=null;expanded=next.id;tab='tracker';search='';showInlineAZ=false;inlineResult=null;
  R();
  window.btVerifiedImportSaved?.(next);
}
function getBackupStorageKeys(){return[SK,TK,DD_KEY,REQ_KEY,OFFER_HIST_KEY,TC_ARCHIVE_KEY,PHONE_KEY,DP_USER_KEY,COMMUNITY_DP_KEY,COMMUNITY_DP_SEED_KEY,PROFILE_EVT_KEY,BK_KEY,ANALYZER_MEMORY_KEY,ANALYZER_TRAINING_KEY,ANALYZER_RULES_KEY,'bt_hosting_usage_settings_v1','bt_tc_entry_sources_v3','bt_credit_cards_v1']}
function parseBackupStorageValue(raw){try{return JSON.parse(raw)}catch{return raw}}
function storageValueForRestore(val){return typeof val==='string'?val:JSON.stringify(val)}
function countBackupEntries(d){if(Array.isArray(d?.entries))return d.entries.length;const arr=backupArrayFromStorage(d,SK);return arr.length}
function countBackupUserDatapoints(d){if(Array.isArray(d?.userDatapoints))return d.userDatapoints.length;if(Array.isArray(d?.ddMethods))return d.ddMethods.length;const arr=backupArrayFromStorage(d,DP_USER_KEY);return arr.length||backupArrayFromStorage(d,DD_KEY).length}
function countBackupCommunityDatapoints(d){if(Array.isArray(d?.communityDatapoints))return d.communityDatapoints.length;return backupArrayFromStorage(d,COMMUNITY_DP_KEY).length}
function countBackupProfileEvents(d){if(Array.isArray(d?.profileEvents))return d.profileEvents.length;if(Array.isArray(d?.storageSnapshot?.[PROFILE_EVT_KEY]))return d.storageSnapshot[PROFILE_EVT_KEY].length;const raw=d?.localStorage?.[PROFILE_EVT_KEY];try{const p=JSON.parse(raw||'[]');return Array.isArray(p)?p.length:0}catch{return 0}}
function countBackupReqs(d){if(d?.bankReqs&&typeof d.bankReqs==='object')return Object.keys(d.bankReqs).length;const obj=backupObjectFromStorage(d,REQ_KEY);return Object.keys(obj).length}
function countBackupOfferHistory(d){if(d?.offerHistory&&typeof d.offerHistory==='object')return Object.values(d.offerHistory).reduce((s,v)=>s+(Array.isArray(v)?v.length:0),0);const obj=backupObjectFromStorage(d,OFFER_HIST_KEY);return Object.values(obj||{}).reduce((s,v)=>s+(Array.isArray(v)?v.length:0),0)}
function countBackupPhones(d){if(Array.isArray(d?.phoneBook))return d.phoneBook.length;return backupArrayFromStorage(d,PHONE_KEY).length}
function captureBackupStorage(){
  const snap={};
  // A read failure is never an absent key. A complete file must not be
  // created from only the accessible subset of persisted records.
  for(const key of getBackupStorageKeys()){
    let raw;try{raw=localStorage.getItem(key)}catch{throw Error('Backup stopped: saved tracker storage could not be read. No complete file was created.')}
    if(raw!==null)snap[key]=raw;
  }
  if(!Object.hasOwn(snap,SK)){
    if(Array.isArray(entries)&&entries.length===0)snap[SK]='[]';
    else throw Error('Backup stopped: saved account storage is missing. Do not overwrite your records.');
  }
  return snap;
}
function buildStorageSnapshot(){return Object.fromEntries(Object.entries(captureBackupStorage()).map(([key,raw])=>[key,parseBackupStorageValue(raw)]))}
function restoreStorageSnapshot(snapshot){
  // Compatibility helper is additive and transactional, not a second restore
  // implementation. Unknown keys and private device preferences never enter it.
  if(!backupObject(snapshot))throw Error('Invalid backup storage snapshot.');
  const known=normalizeBackupStorageSnapshot({storageSnapshot:snapshot});
  validateBackupStorageShapes(known);
  const writes=Object.fromEntries(Object.entries(known).map(([key,value])=>[key,storageValueForRestore(value)]));
  return window.BTPersistence.commit(localStorage,writes);
}
function backupTimestamp(){const dt=new Date();const pad=n=>String(n).padStart(2,'0');return dt.getFullYear()+pad(dt.getMonth()+1)+pad(dt.getDate())+'_'+pad(dt.getHours())+pad(dt.getMinutes())+pad(dt.getSeconds())}
function downloadBlob(blob,filename){const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();document.body.removeChild(a);URL.revokeObjectURL(url)}
async function deliverBackupFile(blob,filename,preferShare){if(preferShare&&typeof File!=='undefined'&&navigator?.share){try{const file=new File([blob],filename,{type:'application/json'});if(!navigator.canShare||navigator.canShare({files:[file]})){await navigator.share({files:[file],title:'Bank Bonus Tracker backup',text:'Save this full backup to Files, iCloud Drive, Google Drive, or email so you can restore later on any device.'});return 'shared'}}catch(err){if(err?.name==='AbortError')throw err;}}downloadBlob(blob,filename);return 'downloaded'}
// Explicit, read-only eligibility handoff. No raw records, secrets, or balances.
const ELIGIBILITY_EXPORT_RECEIPT='bt_eligibility_export_receipt_v2';
function buildEligibilitySummary(){
  const date=v=>{if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return null;const d=new Date(v+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v?v:null};
  const label=v=>String(v||'').replace(/https?:\/\/\S+|\b[^\s@]+@[^\s@]+\.[^\s@]+\b|\d{4,}/gi,'[redacted]').trim().slice(0,120);
  const amount=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null;
  const pick=(v,choices)=>choices.includes(v)?v:null;
  const bases=['offer-enrollment','bonus-offer-received','account-ownership-ended','bonus-received','account-opened','account-closed'];
  const units=['calendar-days','business-days','calendar-months','statement-cycles'];
  const kinds=['direct-deposit','new-money','balance-hold','transactions','enrollment','relationship','other'];
  const periods=['one-time','calendar-month','statement-cycle','calendar-quarter','calendar-year'];
  const metrics=['minimum-daily-balance','average-daily-balance','statement-ending-balance','minimum-beginning-day-balance','average-beginning-day-balance'];
  const gate=window.BTEligibilityGate,financial=window.BTFinancialRules;
  const clocks=(e,verification)=>{
    const projected=gate?.recordedEligibilityDates?.(e,addD,addM)||[];
    return (verification?.rules||[]).map((r,i)=>({basis:pick(r.basis,bases),periodValue:amount(r.period?.value),periodUnit:pick(r.period?.unit,['day','month','year','days','months','years']),conditional:!!r.condition,
      conditionType:pick(r.condition?.type,['closed-with-negative-balance']),conditionExpected:typeof r.condition?.expected==='boolean'?r.condition.expected:null,
      conditionState:pick(projected[i]?.conditionState,['active','inactive','unknown']),anchorDate:date(projected[i]?.anchorDate||r.anchorDate),
      anchorFallback:pick(r.anchorFallback,['account-opened']),clearsOn:date(projected[i]?.eligibleDate)}));
  };
  const timing=t=>t?{basis:pick(t.basis,['opened','reqmet','bonus','enrollment','qualifying-period-end']),value:amount(t.value),unit:pick(t.unit,units)}:null;
  const waiver=w=>!w?null:{operator:pick(w.operator,['all','any','none']),conditions:(w.conditions||[]).map(c=>c.operator!==undefined?waiver(c):({kind:pick(c.kind,kinds),amount:amount(c.amount),count:amount(c.count),period:pick(c.period,periods),metric:pick(c.metric,metrics)}))};
  const financialSummary=e=>{
    const validated=financial?.validate?.(e),r=validated?.ok?validated.rules:null;
    const arrival=financial?.estimatedArrival?.(e),arrivalRule=financial?.arrivalRule?.(e);
    const hold=financial?.closeHoldInfo?.(e),clawback=financial?.bonusClawbackInfo?.(e);
    const countdown=window.BT360?.holdCountdown?.(e);
    const checkProgress=window.BT360?.requirementProgress?.(e);
    const applicable=Array.isArray(r?.accounts)?r.accounts:[];
    const deposits=depositProgress(e);const funding=depositLedgerRows(e).filter(x=>x.purpose==='balance-funding');
    const balanceEntry=Array.isArray(e.depositEvidence)?e:{...e,depositEvidence:[]};
    return {status:!validated?'unresolved':!validated.ok?'invalid':r?'validated':'legacy',termsVerifiedAt:date(e.termsVerifiedAt),
      requirementDeadline:validated?.ok?date(reqDeadline(e)):null,
      legacyRecordedHints:validated?.mode==='legacy'?{requirementDays:amount(e.reqDays)||null,fundingDays:amount(e.fundedDays)||null,requiredFundingAmount:amount(e.fundingAmount)||null,minimumHoldDays:amount(e.minHoldDays)||null,feeChecked:typeof e.monthlyFeeChecked==='boolean'?e.monthlyFeeChecked:null}:null,
      depositEvidenceSummary:{recordedCount:deposits.recordedCount,bankConfirmedCount:deposits.confirmedCount,bankConfirmedAmount:deposits.confirmedCents/100,fundingRecordCount:funding.length,bankConfirmedFundingAmount:funding.filter(x=>x.bankConfirmed===true).reduce((n,x)=>n+x.amountCents,0)/100},
      balancePeriods:r?(financial.bonusBalancePeriods(balanceEntry,td())||[]).map(b=>({requiredAmount:amount(b.amount),start:date(b.start),end:date(b.end),days:amount(b.days),firstDay:amount(b.firstDay),lastDay:amount(b.lastDay),metric:pick(b.metric,metrics)})):[],
      requirements:r?r.requirements.map(q=>({passiveHold:!!financial.waitingRequirementPeriod(e,q),separateRetention:!!financial.retentionRequirement(e,q),userChecked:!!window.BT360?.requirementRecord?.(e,q)?.done,accountRole:pick(applicable.find(a=>a.id===q.accountId)?.role,['primary','companion']),kind:pick(q.kind,kinds),requiredAmount:amount(q.amount),requiredCount:amount(q.count),recurrence:q.recurrence?{period:pick(q.recurrence.period,periods),count:amount(q.recurrence.count)}:null,timing:timing(q.timing),deadline:date(btRequirementDeadlineContext(e,q).date)})):[],
      fees:r?applicable.map(a=>({role:pick(a.role,['primary','companion']),required:a.required===true,requiredMinimum:amount(a.minimumBalance?.amount),feeAmount:amount(a.fee?.amount),frequency:pick(a.fee?.frequency,['monthly','statement-cycle','quarterly','annually','none']),waiver:waiver(a.fee?.waiver)})):[],
      payoutRule:arrivalRule?{basis:pick(arrivalRule.basis,['opened','reqmet','enrollment','qualifying-period-end']),unit:pick(arrivalRule.unit,units),min:amount(arrivalRule.min),max:amount(arrivalRule.max)}:null,
      payoutEstimate:arrival?{start:arrivalRule?.min===0?null:date(arrival.start),end:date(arrival.end),anchor:date(arrival.anchor),basis:pick(arrival.basis,['opened','reqmet','enrollment','qualifying-period-end'])}:null,
      retention:r?{type:pick(r.closure?.restrictionType,['minimum-open','explicit-clawback','payout-only','manual-review']),basis:pick(r.closure?.basis,['opened','bonus','reqmet','manual']),minimumDays:amount(r.closure?.minHoldDays),hold:r.closure?.hold?timing(r.closure.hold):null}:null,
      holdCountdown:countdown?{state:pick(countdown.state,['pending','active','elapsed','closed']),endsOn:date(countdown.ending),reviewOn:date(countdown.review)}:null,
      checkProgress:checkProgress?{total:amount(checkProgress.total),done:amount(checkProgress.done),remaining:amount(checkProgress.remaining)}:null,
      feePeriods:(window.BT360?.feeCycleRows?.(e)||[]).map(a=>({role:pick(applicable.find(x=>x.id===a.key)?.role||(a.key==='legacy-primary'?'primary':null),['primary','companion']),feeAmount:amount(a.amount),end:date(a.end)})),
      holdEndsOn:date(hold?.holdUntil||countdown?.ending),holdReviewOn:date(hold?.reviewOn||countdown?.review),holdMonths:amount(hold?.months),holdBufferDays:amount(hold?.bufferDays),clawbackEndsOn:date(clawback?.endsOn),safeCloseReviewDate:!e.closed&&validated?.ok?date(safeCloseDate(e)):null};
  };
  const rows=[];
  for(const [group,owner] of entries.entries()){
    if(!owner?.bank)continue;
    for(const [index,e] of savedAccountCycles(owner).entries()){
      const closed=date(e.closed),opened=date(e.opened),received=date(e.bonusRecd);
      const policy=window.btEligibilityPolicyEntry?.(e)||e,verification=window.btEligibilityVerification?.(e),own=gate?.recorded?.(e);
      const rules=clocks(policy,verification),recordedRules=clocks(e,own);
      const reviewDate=closed?date(window.churnReadyDate?.(e)):null;
      const identityExplicit=!!normalizeAccountType(e.accountType)||bankTypeInfo(e.bank).explicit||/^[A-Z0-9]{3}-[PB]-\d{2}$/i.test(String(e.id||e.entryId||''));
      rows.push({bank:label(e.bank),bankFamily:label(entryBankIdentity(e).family),accountType:entryBankType(e)==='B'?'business':'personal',accountTypeConfidence:identityExplicit?'recorded':'inferred-default',productType:entryProductType(e),
        cycle:index===0?'current':'previous',recordGroup:group+1,cycleIndex:index,opened,closed,bonusReceived:received,bonusAmount:amount(e.bonus),
        requirementsCompleted:date(e.reqMet),offerEnrollmentDate:date(e.offerEnrollmentDate),couponEnrollmentDate:date(e.couponEnrollmentDate),bonusOfferReceived:date(e.bonusOfferReceived),offerReceivedDate:date(e.offerReceivedDate),
        closedWithNegativeBalance:typeof e.closedWithNegativeBalance==='boolean'?e.closedWithNegativeBalance:null,
        status:closed?'closed':opened?'open':'opening-not-recorded',bonusStatus:received?'received':'not-recorded',
        repeatability:['repeatable','nonrepeatable'].includes(verification?.decision)?verification.decision:'unknown',
        ruleStatus:verification?.ok?'recorded':reviewDate?'legacy':'unresolved',rules,recordedRules,
        officialReviewDate:closed?date(window.btOfficialEligibilityDate?.(e)):null,
        nextReviewDate:reviewDate,safetyBufferDays:closed?amount(window.churnBufferDaysFor?.(e)):null,
        currentCustomerExcluded:typeof verification?.currentCustomerExcluded==='boolean'?verification.currentCustomerExcluded:null,
        mustCloseBeforeReapply:typeof verification?.mustCloseBeforeReapply==='boolean'?verification.mustCloseBeforeReapply:null,
        financial:financialSummary(e)});
    }
  }
  return {kind:'BonusTrackerEligibilitySummary',schemaVersion:2,generatedAt:new Date().toISOString(),asOfLocalDate:td(),appVersion:APP_VERSION,
    note:'Recorded device history only. Required amounts are saved promotion requirements; deposit evidence totals are user-recorded aggregates, not bank balances or proof every qualifying period was met. Review dates do not establish eligibility for a current promotion. This file is not a restorable backup.',
    coverage:{current:rows.filter(e=>e.cycle==='current').length,previous:rows.filter(e=>e.cycle==='previous').length,unknownProduct:rows.filter(e=>e.productType==='unknown').length,unresolvedRule:rows.filter(e=>e.ruleStatus==='unresolved').length},accounts:rows};
}
// Device-only receipt: digest of the exact exported account projection, never a second record copy.
function eligibilityExportReceipt(){try{const v=JSON.parse(localStorage.getItem(ELIGIBILITY_EXPORT_RECEIPT)||'null');return v&&v.schemaVersion===2&&/^[a-f0-9]{64}$/.test(v.digest||'')&&Number.isFinite(Date.parse(v.generatedAt))?v:null}catch{return null}}
async function eligibilitySummaryDigest(data){return window.BTCloudCore.digest(JSON.stringify({schemaVersion:data.schemaVersion,accounts:data.accounts}));}
async function rememberEligibilityExport(data){try{const digest=await eligibilitySummaryDigest(data);const current=eligibilityExportReceipt();if(current&&Date.parse(current.generatedAt)>Date.parse(data.generatedAt))return;localStorage.setItem(ELIGIBILITY_EXPORT_RECEIPT,JSON.stringify({schemaVersion:data.schemaVersion,generatedAt:data.generatedAt,digest}));updateEligibilityExportStatus();}catch{/* The file still exists; freshness stays unconfirmed. */}}
async function eligibilityExportFreshness(data){
  const receipt=eligibilityExportReceipt();if(!receipt)return{state:'none',generatedAt:null};
  try{if(!data)data=buildEligibilitySummary();const age=Date.now()-Date.parse(receipt.generatedAt);return{state:await eligibilitySummaryDigest(data)!==receipt.digest?'changed':age>86400000?'old':age<0?'unknown':'current',generatedAt:receipt.generatedAt};}catch{return{state:'unknown',generatedAt:receipt.generatedAt};}
}
function updateEligibilityExportStatus(){
  const node=document.getElementById('bt-eligibility-export-status');if(!node)return;
  eligibilityExportFreshness().then(result=>{if(document.getElementById('bt-eligibility-export-status')!==node)return;const when=result.generatedAt?new Date(result.generatedAt).toLocaleString():'';
    node.textContent=result.state==='none'?'No export recorded on this device':result.state==='changed'?'Records changed since '+when+' · export again':result.state==='old'?'Last exported '+when+' · refresh before sharing':result.state==='current'?'Last exported '+when+' · records unchanged':'Last exported '+when+' · freshness not confirmed';node.dataset.state=result.state;
  }).catch(()=>{node.textContent='Export freshness not confirmed';});
}
btRegisterPostRender('eligibility-export-freshness',updateEligibilityExportStatus);
async function exportEligibilitySummary(){
  try{
    const data=buildEligibilitySummary(),filename='BonusTracker_Eligibility_'+backupTimestamp()+'.json';
    const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
    if(typeof File!=='undefined'&&navigator?.share){
      const file=new File([blob],filename,{type:'application/json'});
      if(!navigator.canShare||navigator.canShare({files:[file]})){
        try{await navigator.share({files:[file],title:'Private eligibility summary',text:'Share only in a private conversation or keep in private storage.'});await rememberEligibilityExport(data);return}
        catch(error){if(error?.name==='AbortError')return;}
      }
    }
    downloadBlob(blob,filename);await rememberEligibilityExport(data);
    window.btNotify?.('Share this summary only in a private chat or store it privately.',{title:'Eligibility summary downloaded'});
  }catch(error){window.btNotify?.('Could not export the eligibility summary. Your records were not changed.',{title:'Export failed',tone:'danger'});}
}
function buildResetSafetyBackupPayload(){const data=buildPortableBackupPayload();data.reason='pre-reset-safety-backup';return data}
async function requestBackupExport(){try{return await exportBackup(true)}catch(error){if(error?.name!=='AbortError')window.btNotify?.('Backup stopped. Saved data could not be verified or the file was not created.',{title:'Backup not saved',tone:'danger'});return null}}
async function exportBackup(preferShare=true,customData=null,customFilename=''){const data=customData||buildPortableBackupPayload();validateFullPortableBackup(data);const filename=customFilename||('BankBonusTracker_FullBackup_'+backupTimestamp()+'.json');const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});const mode=await deliverBackupFile(blob,filename,preferShare);setLastBk();return{mode,filename,data}}
function performHardReset(){entries=[];profileSectionUiState={};sv(SK,[]);try{getBackupStorageKeys().forEach(k=>localStorage.removeItem(k));localStorage.removeItem(PROFILE_EVT_KEY);localStorage.removeItem(BK_KEY);localStorage.removeItem('bt_cloud_recovery_v1');localStorage.removeItem(ELIGIBILITY_EXPORT_RECEIPT);localStorage.removeItem(TAX_ESTIMATE_PROFILE_KEY);for(const y of Object.keys(taxEstimateDrafts))delete taxEstimateDrafts[y];taxReturnDraft={year:'',filingStatus:'',federalTaxable:'',state:'',stateTaxable:'',stateRate:''};taxQuickNotice='';taxSetupLinkReview=null;taxSetupLinkNotice='';window.btTaxLinkPending=false;for(const y of Object.keys(taxPayAccepted))delete taxPayAccepted[y];taxPayImportState=null}catch{}dashYear=new Date().getFullYear();taxYear=new Date().getFullYear();expanded=null;modal=null;search='';showTemplates=false;showAnalyzer=false;analyzerText='';analyzerResult=null;inlineResult=null;showInlineAZ=false;phoneSearch='';showPhoneAdd=false;storageSearch='';dpSearch='';dpExpandedBankKey='';dpEditor=null;profileSearch='';activeProfileKey='';overwritePrompt=null;matchPickerPrompt=null;ddPrompt=null;rcvPrompt=null;closePrompt=null;undoState=null;if(undoTimer)clearTimeout(undoTimer);R()}
function resetAllData(){cfm={title:'⚠️ Reset All Data',msg:'This will permanently delete ALL tracker rows, datapoints, saved bank requirements, and saved phone data from this device.\n\nFor safety, the app will export one final full backup first so you can save it to Files/iCloud/Drive before the wipe finishes.',action:()=>{cfm={title:'🚨 Final confirmation',msg:'Continue with the full reset? A recovery backup file will be created first, then this device will be wiped.',action:async()=>{cfm=null;R();try{await window.btCloudBeforeDestructive?.('pre-reset');await exportBackup(false,buildResetSafetyBackupPayload(),'BankBonusTracker_PreReset_'+backupTimestamp()+'.json')}catch(err){alert('Reset stopped: the recovery backup was not confirmed. '+err.message);return}performHardReset();cfm={title:'Reset Complete',msg:'This device has been cleared. Keep the exported pre-reset backup file somewhere safe so you can restore later.',green:true,action:()=>{cfm=null;R()}};R()}};R()}};R()}
function delEntry(id){const e=entries.find(x=>x.id===id);if(!e)return;cfm={title:'Delete account Entry?',msg:'Delete '+e.bank+' '+(e.id||'')+' from the tracker?\n\nThis cannot be undone.',action:()=>{entries=entries.filter(x=>x.id!==id);Object.keys(profileSectionUiState).forEach(k=>{if(k.startsWith(id+'::'))delete profileSectionUiState[k]});sv(SK,entries);expanded=null;cfm={title:'Bank Entry Deleted',msg:e.bank+' was deleted from the tracker.',green:true,action:()=>{cfm=null;R()}};R()}};R()}
function closeAcct(id){startCloseFlow(id,'actual')}
function startCloseFlow(id,preferredMode='actual'){
  const e=entries.find(x=>x.id===id);
  if(!e)return;
  // Recording an ACTUAL bank closure is independent of proving a future bonus
  // eligibility date. The latter must remain unconfirmed until supported.
  // Closing risks and account dates are reviewed separately in this flow.
  closePrompt={
    entryId:id,
    bank:e.bank,
    bonus:e.bonus||0,
    step:'date',
    closeDate:'',
    bonusDate:e.bonusRecd||'',
    reqDate:e.reqMet||'',
    gotFull:true,
    actualBonus:e.bonus||0,
    dp:e.dataPoint||'',
    monthlyFeeChecked:!!e.monthlyFeeChecked,
    closedWithNegativeBalance:typeof e.closedWithNegativeBalance==='boolean'?e.closedWithNegativeBalance:btFactDefaults().positiveClosure?false:null,
    mode:'actual',
    reviewOnly:false,
    recommendedMode:'actual'
  };
  R()
}
function closeModeSelect(mode){
  startCloseFlow(closePrompt?.entryId,'actual')
}
function closeCollectDateFields(){
  const p=closePrompt;
  if(!p)return;
  const d=document.getElementById('cp_date');
  if(d)p.closeDate=d.value;
  const opened=document.getElementById('cp_opened');
  if(opened)p.opened=opened.value;
  const mf=document.getElementById('cp_monthly_checked');
  if(mf)p.monthlyFeeChecked=mf.type==='checkbox'?mf.checked:mf.value==='yes';
  const nb=document.getElementById('cp_negative_balance');
  if(nb)p.closedWithNegativeBalance=nb.value==='yes'?true:nb.value==='no'?false:null;
}
function closeNext(){
  const p=closePrompt;
  if(!p)return;
  if(p.step==='date'){
    closeCollectDateFields();
    if(!p.closeDate){alert('Close date is required.');return}
    const e=entries.find(x=>x.id===p.entryId);
    if((p.opened||e?.opened)&&dB(p.opened||e.opened,p.closeDate)<0){alert('Close date cannot be before the opened date.');return}
    if(entryNeedsNegativeBalanceClosureAnswer(e)&&typeof p.closedWithNegativeBalance!=='boolean'){alert('Answer whether the account was closed with a negative balance so conditional churn rules can be calculated correctly.');return}
    p.step='bonus';
    R();
    return
  }
  if(p.step==='bonus'){
    if(!p.gotFull){
      const v=document.getElementById('cp_amt');
      if(v)p.actualBonus=parseInt(v.value)||0
    }else p.actualBonus=p.bonus||0;
    const bd=document.getElementById('cp_bonus_date');
    if(bd)p.bonusDate=bd.value;
    const rd=document.getElementById('cp_req_date');
    if(rd)p.reqDate=rd.value;
    if((p.actualBonus||0)>0&&!p.bonusDate){alert('Bonus received date is required for tax tracking when an actual bonus amount is saved.');return}
    p.step='dp';
    R();
    return
  }
  if(p.step==='dp'){
    const dp=document.getElementById('cp_dp');
    if(dp)p.dp=dp.value.trim();
    p.step='review';
    R()
  }
}
function saveSimpleClose(){
  const p=closePrompt;
  if(!p||p.step!=='date')return;
  const e=entries.find(x=>x.id===p.entryId);
  if(!e)return;
  closeCollectDateFields();
  if(!archiveDateValid(p.closeDate)||p.closeDate>td()||(e.opened&&p.closeDate<e.opened)){
    p.error='Enter the actual closing date, between opening and today.';R();return;
  }
  if(!p.simpleCloseConfirmed){p.error='Confirm that the bank actually closed this account.';R();return;}
  const issues=lifecycleCloseIssues(e,p.closeDate,p.monthlyFeeChecked);
  if(entryNeedsNegativeBalanceClosureAnswer(e)&&typeof p.closedWithNegativeBalance!=='boolean')issues.push('Negative-balance closure condition still needs review.');
  const reason=lifecycleExceptionReason(p,'closure');
  if(issues.length&&!reason){p.error='Resolve the closing checks, or record the actual bank closure with an exception reason.';R();return;}
  p.exceptionReason=reason;p.stageCloseIssues=issues;p.error='';
  finishClose();
}
function closeBack(){
  const p=closePrompt;
  if(!p)return;
  if(p.step==='review')p.step='dp';
  else if(p.step==='dp')p.step='bonus';
  else if(p.step==='bonus')p.step='date';
  else cancelClose();
  R()
}

function finishClose(){
  const p=closePrompt;
  if(!p)return;
  const e=entries.find(x=>x.id===p.entryId);
  if(!e)return;
  if(!lifecycleReviewValid(e)||!bonusPaymentLedgerValid(e)){alert('Saved history needs verification before recording closure.');return false;}
  if(!archiveDateValid(p.closeDate)||p.closeDate>td()){alert('Use a valid actual close date, today or earlier.');return}
  if(p.simpleCloseConfirmed){const issues=lifecycleCloseIssues(e,p.closeDate,p.monthlyFeeChecked);if(entryNeedsNegativeBalanceClosureAnswer(e)&&typeof p.closedWithNegativeBalance!=='boolean')issues.push('Negative-balance closure condition still needs review.');if(issues.length&&!String(p.exceptionReason||'').trim()){p.error='Resolve the closing checks or enter the actual closure exception reason.';R();return false;}p.stageCloseIssues=issues;}
  const projected=closeCycleForSave(e,p);
  if(projected.opened&&!archiveDateValid(projected.opened)){alert('Use the actual opening date or leave it blank if unknown.');return}
  if(projected.opened&&dB(projected.opened,p.closeDate)<0){alert('Close date cannot be before the opened date.');return}
  if(!p.simpleCloseConfirmed&&projected.bonus>0&&!projected.bonusRecd){alert('Confirm the bonus received date or correct the actual bonus amount.');return}
  const report=closeDepositResult(e,p);
  if(report.error){p.error=report.error;R();return false;}
  const beforeEntries=deepCopy(entries),beforeStorage=window.BTPersistence.capture(localStorage,getBackupStorageKeys());
  const nextUndo=closeUndoSnapshot(e),oldUndo=undoState;
  nextUndo.undoLabel='Closed saved for '+(e.bank||p.bank||'this bank')+' — Undo this change within 60 seconds.';
  try{
  entries=entries.map(x=>{
    if(x.id===p.entryId){
      x={...x,...projected};
      if(entryNeedsNegativeBalanceClosureAnswer(x))x.closedWithNegativeBalance=typeof p.closedWithNegativeBalance==='boolean'?p.closedWithNegativeBalance:null;
      if(!p.simpleCloseConfirmed)x.bonus=Number(p.actualBonus||0);
      if(!p.simpleCloseConfirmed&&Number(p.actualBonus||0)>0){
        x.bonusRecd=p.bonusDate||x.bonusRecd||'';
        x.reqMet=p.reqDate||x.reqMet||'';
      }
      if(!p.simpleCloseConfirmed&&p.dp)x.dataPoint=p.dp;
      x.monthlyFeeChecked=!!p.monthlyFeeChecked;
      if(!p.simpleCloseConfirmed)x.feeChecked=true;
      if(p.simpleCloseConfirmed)lifecycleRecordReview(x,'closure',p.closeDate,p.exceptionReason,p.stageCloseIssues||[]);
      appendEntryHistory(x,'actual_close','Closed '+fD(p.closeDate)+(x.bonusRecd?' · bonus received '+fD(x.bonusRecd):'')+(entryNeedsNegativeBalanceClosureAnswer(x)?(' · negative balance: '+(typeof x.closedWithNegativeBalance==='boolean'?(x.closedWithNegativeBalance?'yes':'no'):'unknown')):'')+'.');
      return normalizeLifecycleEntry(x)
    }
    return x
  });
  const e2=entries.find(x=>x.id===p.entryId);
  const autoMethod=(p.dp||e2?.dataPoint||'').trim();
  if(!report.record&&!p.simpleCloseConfirmed&&e2&&Number(p.actualBonus||0)>0&&autoMethod&&p.bonusDate)addDD(p.bank,autoMethod,Number(p.actualBonus||0),p.bonusDate,{entryId:p.entryId,accountType:e2.accountType,note:'Auto-saved from successful close'});
  if(e2){syncProfileEventsFromEntry(e2);refreshSavedReqFromEntry(e2)}
  entries=sortE(entries);sv(SK,entries);
  closePrompt=null;
  expanded=e2?e2.id:null;
  if(e2&&isNonRepeatableEntry(e2)){
    cfm={title:'Closed & Archived',msg:e2.bank+' closed on '+fD(p.closeDate)+'.\n\nArchive status: Non-repeatable offer.\nNo churn countdown or reopen date was created.\n\nUndo is available for 60 seconds at the bottom of the app.',green:true,confirmLabel:'OK',action:()=>{cfm=null;R()}};
  }else{
    const recordedNextCycle=e2&&churnEligibilityValidation(e2).ok?churnReadyDate(e2):'';
    const nextCycleLabel=recordedNextCycle?fD(recordedNextCycle):'Add eligibility rule';
    cfm={title:'Closed Saved',msg:(e2?e2.bank:'This bank')+' closed on '+fD(p.closeDate)+'.\n\nNext bonus review: '+nextCycleLabel+'.\nStatus: '+(e2?status(e2):'Waiting to Churn')+'.\n\nUndo is available for 60 seconds at the bottom of the app.',green:true,confirmLabel:'OK',action:()=>{cfm=null;R()}};
  }
  const issues=archiveHistoryIssues(e2);
  if(p.simpleCloseConfirmed)cfm.msg=(e2?.bank||'Account')+' closed on '+fD(p.closeDate)+'.'+(p.exceptionReason?' Review the unresolved closure facts.':'')+(e2&&churnEligibilityValidation(e2).ok&&churnReadyDate(e2)?'\nNext bonus review: '+fD(churnReadyDate(e2))+'.':'\nNext bonus review: Add eligibility rule.')+'\nYou can undo this change for 60 seconds.';
  else cfm.msg+='\n\nHistory: '+(issues.length?'Incomplete — '+issues.join('; ')+'.':'Core records saved locally.')+'\nSave a new backup file to iCloud Drive to keep this update.';
  const currentExperiences=loadUserDatapoints();
  const savedExperiences=savedCycleDepositExperiences(e2,currentExperiences);
  if(savedExperiences.length){saveUserDatapoints([...savedExperiences,...currentExperiences]);cfm.msg+='\nConfirmed deposit history saved for future cycles.'}
  if(report.record){
    saveUserDatapoints([report.record,...loadUserDatapoints().filter(x=>x.id!==report.record.id)]);
    cfm.msg+='\nDeposit result saved in Data.';
    cfm.confirmLabel='View datapoint';
    const bank=report.record.bank;
    cfm.action=()=>{cfm=null;dpSearch=bank;dpTaskBankKey='';dpExpandedBankKey=datapointBankKey(bank);dpFilters={view:'all',scope:'all',result:'all',type:'all',source:'all',dated:'all'};window.bt366GroupData=true;tab='tips';R()};
  }
  undoState=sealCloseUndo(nextUndo);
  if(undoTimer)clearTimeout(undoTimer);
  undoTimer=setTimeout(()=>{undoState=null;R()},60000);
  }catch(error){
    let restored=true;
    try{window.BTPersistence.rollback(localStorage,beforeStorage)}catch{restored=false}
    entries=beforeEntries;undoState=oldUndo;closePrompt=p;cfm=null;
    window.btCloudBackupChanged?.();
    alert(restored?'Closure was not saved. The previous records were restored. Keep this review open, export a backup and retry.':'Closure could not be verified and recovery needs attention. Keep this page open and export a backup before retrying.');
    R();return false;
  }
  R();return true;
}
function confirmClearCloseDate(id){
  const e=entries.find(x=>x.id===id);
  if(!e||!e.closed)return;
  closePrompt={entryId:id,bank:e.bank,bonus:e.bonus||0,step:'stillopen',closeDate:e.closed,bonusDate:e.bonusRecd||'',reqDate:e.reqMet||'',moveClosedToPlan:false,monthlyFeeChecked:!!e.monthlyFeeChecked,mode:'stillopen'};
  R()
}
function finishStillOpen(){
  const p=closePrompt;
  if(!p)return;
  const e=entries.find(x=>x.id===p.entryId);
  if(!e)return;
  const oldClosed=e.closed||p.closeDate||'';
  const beforeEntries=deepCopy(entries),beforeStorage=window.BTPersistence.capture(localStorage,getBackupStorageKeys()),oldUndo=undoState;
  const nextUndo=closeUndoSnapshot(e);
  nextUndo.undoLabel='Closed date removed for '+(e.bank||'this bank')+' — Undo this change within 60 seconds.';
  try{
  entries=entries.map(x=>{
    if(x.id===p.entryId){
      x.closed='';
      x.closedWithNegativeBalance=null;
      if(x.lifecycleReview){const review={...x.lifecycleReview};delete review.closure;x.lifecycleReview=review;}
      x.feeChecked=false;
          appendEntryHistory(x,'still_open','Removed closed date '+(oldClosed?fD(oldClosed):'')+'.');
      return normalizeLifecycleEntry(x)
    }
    return x
  });
  const e2=entries.find(x=>x.id===p.entryId);
  if(e2){syncProfileEventsFromEntry(e2);refreshSavedReqFromEntry(e2)}
  entries=sortE(entries);if(!sv(SK,entries))throw Error('Reopening record save failed.');
  undoState=sealCloseUndo(nextUndo);
  if(undoTimer)clearTimeout(undoTimer);
  undoTimer=setTimeout(()=>{undoState=null;R()},60000);
  closePrompt=null;
  expanded=e2?e2.id:null;
  cfm={title:'Marked Still Open',msg:(e2?e2.bank:'This bank')+' is active/open again. Closed date was cleared completely.'+'\n\nUndo is available for 60 seconds at the bottom of the app.',green:true,confirmLabel:'OK',action:()=>{cfm=null;R()}};
  }catch(error){
    let restored=true;
    try{window.BTPersistence.rollback(localStorage,beforeStorage)}catch{restored=false}
    entries=beforeEntries;undoState=oldUndo;closePrompt=p;cfm=null;window.btCloudBackupChanged?.();
    alert(restored?'The open-account correction was not saved. Previous records were restored; keep this review open and retry.':'The open-account correction could not be verified. Keep this page open and export a backup before retrying.');
    R();return false;
  }
  R();return true;
}
function clearCloseDate(id,keepAsPlanned){
  const e=entries.find(x=>x.id===id);
  if(!e)return;
  closePrompt={entryId:id,bank:e.bank,bonus:e.bonus||0,step:'stillopen',closeDate:e.closed||'',bonusDate:e.bonusRecd||'',reqDate:e.reqMet||'',moveClosedToPlan:false,monthlyFeeChecked:!!e.monthlyFeeChecked,mode:'stillopen'};
  finishStillOpen()
}
function cancelClose(){closePrompt=null;R()}
function addFromTpl(i){
  const t=TEMPLATES[i];if(!t)return false;
  resetModalValidation();
  // The historical example is never an authoritative source for enrollment,
  // fee, closing, eligibility or qualifying-deposit rules.
  const newData={
    bank:t.bank,accountType:/\bBiz\b/i.test(t.bank)?'business':'personal',
    bonus:0,churn:'',churnable:null,churnability:'',opened:'',closed:'',
    bonusRecd:'',reqMet:'',notes:'',analyzedTC:'',
    minHoldDays:0,earlyCloseFee:null,closeFeeCountdownDays:'',
    dataPoint:'',reqDays:0,requiredDaysText:'',referralBonus:0,
    phoneNum:'',feeChecked:false,monthlyFeeChecked:false,
    monthlyFeeYNText:'',monthlyFeeAmountText:'',avoidMonthlyFeeText:'',
    earlyTerminationFeeText:'',eligibilityText:'',promoCodeText:'',
    completeBonusText:'',payoutTimingText:'',customTimers:[],checklist:[],
    _fromTemplate:true,_wizardStep:1
  };
  if(handleDuplicateFlow(newData,'template')){showTemplates=false;R();return true}
  modal=newData;showTemplates=false;R();return true
}
function toggleCk(id,i){let completedDD=false;entries=entries.map(e=>{if(e.id===id&&e.checklist&&e.checklist[i]){e.checklist[i].done=!e.checklist[i].done;if(e.checklist[i].done&&/direct[ -]?deposits?|\bpayroll\b|\bq?dd\b/i.test(e.checklist[i].text))completedDD=true;appendEntryHistory(e,e.checklist[i].done?'checklist_completed':'checklist_reopened',e.checklist[i].text||'Checklist item')}return e});sv(SK,entries);expanded=id;R();if(completedDD)reviewCycleExperience(id,'requirement')}
function addCk(id){const inp=document.getElementById('ck_'+id);if(!inp||!inp.value.trim())return;const text=inp.value.trim();entries=entries.map(e=>{if(e.id===id){if(!e.checklist)e.checklist=[];e.checklist.push({text,done:false});appendEntryHistory(e,'checklist_added',text)}return e});sv(SK,entries);toggleInlineForm(id,'checklist',false)}
function rmCk(id,i){entries=entries.map(e=>{if(e.id===id&&e.checklist)e.checklist.splice(i,1);return e});sv(SK,entries);R()}
function timerId(){return 'tmr_'+Math.random().toString(36).slice(2,8)+Date.now().toString(36).slice(-5)}
function normalizeTimer(item){const x=(item&&typeof item==='object')?{...item}:{};const text=String(x.text||'').trim();const startDate=String(x.startDate||'').trim();const daysRequired=parseInt(x.daysRequired||0,10)||0;const date=String(x.date||timerDueFromStart(startDate,daysRequired)||'').trim();return{id:String(x.id||timerId()),text,startDate,daysRequired,date,done:!!x.done}}
function timerCleanText(v){return String(v||'').replace(/\s+/g,' ').trim()}
function timerCategory(t){
  const s=timerCleanText(t?.text||'').toLowerCase();
  if(/promo|expiration|open[- ]?by/.test(s))return'openby';
  if(/close review|review after payout|safe close/.test(s))return'close-review';
  if(/payout|bonus payment|bonus watch|expected around day/.test(s))return'payout';
  if(/maintain|required balance|hold check|hold deadline|new-money hold/.test(s))return'hold';
  if(/funding deadline|fund the account|funded within|deposit new money|new money funding/.test(s))return'funding';
  if(/requirement|direct deposit|\bdd\b|ach dd|qualifying transactions|debit transactions|recurring income/.test(s))return'requirement';
  return s.slice(0,40)||'timer'
}
function timerPriority(t){
  const s=timerCleanText(t?.text||'').toLowerCase();
  let p=50;
  if(/bonus requirement deadline|bonus payout watch$|suggested timer|deadline$/.test(s))p+=20;
  if(/direct deposit|\bdd\b|recurring income|ach|transactions|expected around day|funding deadline|close review/.test(s))p-=15;
  if(/\$|[0-9]/.test(s))p-=5;
  return p
}
function normalizedTimerKey(t){return timerCategory(t)+'|'+String(parseInt(t?.daysRequired||0,10)||0)+'|'+String(t?.date||'')}
function dedupeTimerList(list){
  const map=new Map();
  (Array.isArray(list)?list:[]).forEach(item=>{
    const t=normalizeTimer(item);
    if(!t.text&&!t.date)return;
    const k=normalizedTimerKey(t);
    const cur=map.get(k);
    if(!cur||timerPriority(t)<timerPriority(cur))map.set(k,t)
  });
  return Array.from(map.values())
}
function normalizeTimerList(list){return dedupeTimerList(list)}

function hydrateTimersFromOpened(entry){if(!entry)return entry;const opened=String(entry.opened||'').trim();entry.customTimers=normalizeTimerList(entry.customTimers||[]).map(t=>{const days=parseInt(t.daysRequired||0,10)||0;if(opened&&days>0&&(!t.startDate||!t.date)){return normalizeTimer({...t,startDate:t.startDate||opened,date:t.date||timerDueFromStart(t.startDate||opened,days)})}return t});return entry}
const TIMER_DELETE_KEY_PREFIX='bt_deleted_timer_keys_v1:';
function normTimerVal(v){return String(v||'').replace(/\s+/g,' ').trim()}
function normTimerLower(v){return normTimerVal(v).toLowerCase()}
function timerDeleteSignature(t){if(!t)return'';return[normTimerLower(t.text||''),normTimerVal(t.date||''),normTimerVal(t.startDate||''),String(parseInt(t.daysRequired||0,10)||0)].join('|')}
function timerDeleteTextKey(t){return'text::'+normTimerLower(t?.text||'')}
function timerDeleteIdKey(t){return'id::'+normTimerVal(t?.id||'')}
function deletedTimerKeyStore(entryId){try{const raw=localStorage.getItem(TIMER_DELETE_KEY_PREFIX+entryId);const arr=raw?JSON.parse(raw):[];return Array.isArray(arr)?arr:[]}catch{return[]}}
function saveDeletedTimerKeyStore(entryId,keys){try{localStorage.setItem(TIMER_DELETE_KEY_PREFIX+entryId,JSON.stringify(Array.from(new Set(keys)).slice(-250)))}catch{}}
function deletedTimerKeys(e){const own=Array.isArray(e?.deletedTimerKeys)?e.deletedTimerKeys:[];const store=e?.id?deletedTimerKeyStore(e.id):[];return new Set([...own,...store].filter(Boolean))}
function saveDeletedTimerKeys(e,keys){if(!e)return;e.deletedTimerKeys=Array.from(keys).slice(-250);if(e.id)saveDeletedTimerKeyStore(e.id,e.deletedTimerKeys)}
function addDeletedTimerKeys(e,t){if(!e||!t)return;const keys=deletedTimerKeys(e);[timerDeleteSignature(t),timerDeleteTextKey(t),timerDeleteIdKey(t)].forEach(k=>{if(k&&k!=='text::'&&k!=='id::')keys.add(k)});saveDeletedTimerKeys(e,keys)}
function clearDeletedTimerKeys(e,t){if(!e||!t)return;const keys=deletedTimerKeys(e);[timerDeleteSignature(t),timerDeleteTextKey(t),timerDeleteIdKey(t)].forEach(k=>keys.delete(k));saveDeletedTimerKeys(e,keys)}
function isDeletedTimer(e,t){if(!e||!t)return false;const keys=deletedTimerKeys(e);return keys.has(timerDeleteSignature(t))||keys.has(timerDeleteTextKey(t))||keys.has(timerDeleteIdKey(t))}
function sanitizeEntryTimers(e){if(!e||!Array.isArray(e.customTimers))return false;const before=e.customTimers.length;e.customTimers=normalizeTimerList(e.customTimers).filter(t=>!isDeletedTimer(e,t));return e.customTimers.length!==before}
function sanitizeAllTimers(save){let changed=false;entries.forEach(e=>{if(sanitizeEntryTimers(e))changed=true});if(changed&&save)sv(SK,entries);return changed}
function timerEditorDraft(){
  const p=timerEditModal;
  if(!p)return null;
  const value=(id,fallback)=>String(document.getElementById(id)?.value??fallback??'').trim();
  return {...p,text:value('tem_text',p.text),startDate:value('tem_start',p.startDate),daysRequired:value('tem_days',p.daysRequired)}
}
function focusTimerDescription(){const el=document.getElementById('tem_text');if(el)el.focus()}
function openNewTimerEditor(id,mode='due'){const entry=entries.find(e=>e.id===id);if(!entry)return;const fallbackDate=entry.opened||td();timerEditModal={entryId:id,timerId:'',isNew:true,text:'',mode:mode==='days'?'days':'due',startDate:fallbackDate,daysRequired:''};R();focusTimerDescription()}
function openTimerEditor(id,timerIdValue){const entry=entries.find(e=>e.id===id);if(!entry)return;const timer=normalizeTimerList(entry.customTimers).find(t=>t.id===timerIdValue);if(!timer)return;timerEditModal={entryId:id,timerId:timer.id,isNew:false,text:timer.text||'',mode:timer.daysRequired>0?'days':'due',startDate:(timer.daysRequired>0?timer.startDate:timer.date)||'',daysRequired:timer.daysRequired?String(timer.daysRequired):''};R();focusTimerDescription()}
function closeTimerEditor(){timerEditModal=null;R()}
function switchTimerEditMode(mode){if(!timerEditModal)return;const draft=timerEditorDraft()||timerEditModal;timerEditModal={...draft,mode:mode==='days'?'days':'due'};if(timerEditModal.mode==='due')timerEditModal.daysRequired='';R();focusTimerDescription()}
// Both timer editors use the same persistence and history path.
function saveEntryTimer(entryId,draft){
  const e=entries.find(e=>e.id===entryId);
  if(!e)return false;
  const timers=normalizeTimerList(e.customTimers).filter(t=>!isDeletedTimer(e,t));
  const index=timers.findIndex(t=>t.id===draft.id);
  const next=normalizeTimer({...timers[index],...draft,done:index>=0?!!timers[index].done:false});
  clearDeletedTimerKeys(e,next);
  if(index>=0)timers[index]=next;
  else timers.push(next);
  e.customTimers=timers;
  appendEntryHistory(e,index>=0?'timer_updated':'timer_added',next.text+' · due '+next.date);
  sv(SK,entries);
  return true
}
function saveTimerEditor(){
  const draft=timerEditorDraft();
  if(!draft)return;
  const text=draft.text,start=draft.startDate;
  const days=draft.mode==='days'?(parseInt(draft.daysRequired,10)||0):0;
  if(!text||!start){alert(draft.mode==='days'?'Add a description and start date.':'Add a description and due date.');return}
  if(draft.mode==='days'&&days<=0){alert('Add the number of days for a Start Date + Days timer.');return}
  const saved=saveEntryTimer(draft.entryId,{
    id:draft.timerId||timerId(),text,startDate:days>0?start:'',daysRequired:days,
    date:days>0?timerDueFromStart(start,days):start
  });
  if(!saved){alert('Could not find the bank entry for this timer.');return}
  expanded=draft.entryId;
  timerEditModal=null;
  R()
}
function rTimerEdit(){if(!timerEditModal)return'';const p=timerEditModal;const isDays=p.mode==='days';const isNew=!!p.isNew||!p.timerId;let h='<div class="cbg" onclick="closeTimerEditor()"><div class="dd-box" onclick="event.stopPropagation()">';h+='<h3>'+(isNew?'Add countdown timer':'Edit countdown timer')+'</h3>';h+='<div class="sub">'+(isNew?'Create a custom countdown. Use an exact due date, or switch to start date + days.':'Keep it as an exact due date, or switch to start date + days.')+'</div>';h+='<div class="dd-chips"><button type="button" class="dd-chip '+(!isDays?'sel':'')+'" onclick="event.stopPropagation();switchTimerEditMode(\'due\')">Due Date</button><button type="button" class="dd-chip '+(isDays?'sel':'')+'" onclick="event.stopPropagation();switchTimerEditMode(\'days\')">Start + Days</button></div>';h+='<div class="fg"><label>Description</label><input id="tem_text" oninput="if(timerEditModal)timerEditModal.text=this.value" value="'+esc(p.text||'')+'" placeholder="e.g. Deposit deadline"></div>';if(isDays){h+='<div class="frow"><div class="fg"><label>Start date</label><input id="tem_start" oninput="if(timerEditModal)timerEditModal.startDate=this.value" type="date" value="'+esc(p.startDate||'')+'"></div><div class="fg"><label>Days</label><input id="tem_days" oninput="if(timerEditModal)timerEditModal.daysRequired=this.value" type="number" inputmode="numeric" min="1" value="'+esc(String(p.daysRequired||''))+'" placeholder="60"></div></div>'}else{h+='<div class="fg"><label>Due date</label><input id="tem_start" oninput="if(timerEditModal)timerEditModal.startDate=this.value" type="date" value="'+esc(p.startDate||'')+'"><input id="tem_days" oninput="if(timerEditModal)timerEditModal.daysRequired=this.value" type="hidden" value=""></div>'}h+='<div class="crow"><button type="button" class="c-c" onclick="closeTimerEditor()">Cancel</button><button type="button" class="c-g" onclick="saveTimerEditor()">'+(isNew?'Add timer':'Save')+'</button></div>';h+='</div></div>';return h}

function toggleTimer(id,timerId){let completedDD=false;entries=entries.map(e=>{if(e.id===id){let changed=null;e.customTimers=normalizeTimerList(e.customTimers).filter(t=>!isDeletedTimer(e,t)).map(t=>{if(t.id!==timerId)return t;changed={...t,done:!t.done};if(changed.done&&/direct[ -]?deposits?|\bpayroll\b|\bq?dd\b/i.test(changed.text))completedDD=true;return changed});if(changed)appendEntryHistory(e,changed.done?'timer_completed':'timer_reopened',changed.text||'Timer')}return e});sv(SK,entries);expanded=id;R();if(completedDD)reviewCycleExperience(id,'requirement')}
function upsertTimer(id){
  const text=document.getElementById('tm_txt_'+id)?.value.trim();
  const start=document.getElementById('tm_start_'+id)?.value;
  const ui=inlineStateFor(id),kind=ui.timerKind==='days'?'days':'due';
  const days=kind==='days'?(parseInt(document.getElementById('tm_days_'+id)?.value,10)||0):0;
  if(!text||!start){alert(kind==='days'?'Add a timer name and start date.':'Add a timer name and due date.');return}
  if(kind==='days'&&days<=0){alert('Add the number of days for this timer.');return}
  if(!saveEntryTimer(id,{id:ui.timerEdit||timerId(),text,startDate:days>0?start:'',daysRequired:days,date:days>0?timerDueFromStart(start,days):start}))return;
  expanded=id;
  ui.timerEdit=null;
  window.__skipTimerPrompt=true;
  try{toggleInlineForm(id,'timer',false)}finally{window.__skipTimerPrompt=false}
}
function rmTimer(id,timerId){const entry=entries.find(e=>e.id===id);if(!entry)return;const timer=normalizeTimerList(entry.customTimers).find(t=>t.id===timerId);const label=timer?.text?('Delete mini timer “'+timer.text+'”?'):'Delete this mini timer?';cfm={title:'Delete mini timer',msg:label,action:()=>{entries=entries.map(e=>{if(e.id===id){const timers=normalizeTimerList(e.customTimers);const target=timers.find(t=>t.id===timerId);if(target)addDeletedTimerKeys(e,target);e.customTimers=timers.filter(t=>t.id!==timerId)}return e});const st=inlineStateFor(id);if(st.timerEdit===timerId)st.timerEdit=null;sv(SK,entries);cfm=null;R()}};R()}
function toggleDDChip(m){if(!ddPrompt)return;const i=ddPrompt.sel.indexOf(m);if(i>=0)ddPrompt.sel.splice(i,1);else ddPrompt.sel.push(m);R()}
function submitDD(){if(!ddPrompt)return;const c=document.getElementById('dd_custom');const all=[...ddPrompt.sel];if(c&&c.value)c.value.split(',').forEach(x=>{const t=x.trim();if(t)all.push(t)});all.forEach(m=>addDD(ddPrompt.bank,m,ddPrompt.bonus,td()));ddPrompt=null;R()}
function skipDD(){ddPrompt=null;R()}
function confirmMarkReceived(id){const e=entries.find(x=>x.id===id);if(!e)return;cfm={title:e.bonusRecd?'Update Bonus Received?':'Mark Bonus Received?',msg:(e.bonusRecd?'Update the bonus received date for ':'Mark the bonus as received for ')+e.bank+'?\n\nYou can review received date, requirement met date, and the triggering method before saving.',green:true,action:()=>{cfm=null;openRcv(id)}};R()}
function openRcv(id,candidate=null,paymentId=''){
  const e=entries.find(x=>x.id===id);if(!e)return;
  const rows=bonusPaymentLedger(e),observed=candidate&&Number(candidate.amount)>0&&Number.isFinite(candidate.posted);
  const selected=paymentId&&paymentId!=='new'?rows.find(x=>x.id===paymentId):paymentId!=='new'&&e.bonusRecd?rows.find(x=>x.final):null;
  if(paymentId&&paymentId!=='new'&&!selected)return;
  const originalLegacy=!rows.length&&e.bonusRecd&&paymentId!=='new';
  rcvPrompt={entryId:id,bank:e.bank,date:selected?.date||(observed?new Date(candidate.posted*1000).toISOString().slice(0,10):originalLegacy?e.bonusRecd:''),
    reqDate:e.reqMet||'',dp:e.dataPoint||'',bonus:selected?selected.amountCents/100:observed?Number(candidate.amount):originalLegacy?e.bonus:(rows.length?0:e.bonus||0),
    fromCandidate:!!observed,hasExisting:!!e.bonusRecd,paymentId:selected?.id||'',additional:paymentId==='new',
    paymentMode:selected?(selected.final?'final':'partial'):originalLegacy?'final':'',component:selected?.component||'',confirmed:false,exceptionReason:''};R();
}
window.btReviewBonusCandidate=(id,candidate)=>openRcv(id,candidate);
function confirmVoidPayment(){
  const p=rcvPrompt,e=entries.find(x=>x.id===p?.entryId),row=bonusPaymentLedger(e).find(x=>x.id===p?.paymentId);
  if(!row)return;
  rcvPrompt=null;cfm={title:'Void incorrect payment?',msg:'This marks the selected '+fM(row.amountCents/100)+' receipt dated '+fD(row.date)+' as incorrect, not deleted. Tax totals and final-payment confirmation will be updated. Actual history is preserved.',confirmLabel:'Void receipt',onCancel:()=>{rcvPrompt=p},action:()=>{
    cfm=null;const current=entries.find(x=>x.id===p.entryId),same=bonusPaymentLedger(current).find(x=>x.id===row.id);
    if(!same||JSON.stringify(same)!==JSON.stringify(row)){rcvPrompt=p;alert('The payment changed; reopen its review.');R();return}
    const before=deepCopy(entries);let saved=null;try{
      saved=window.BTPersistence.capture(localStorage,getBackupStorageKeys());
      entries=entries.map(item=>{if(item.id!==p.entryId)return item;item.bonusPayments=bonusPaymentLedger(item,true).map(x=>x.id===row.id?{...x,final:false,voidedAt:new Date().toISOString()}:x);item.bonusRecd='';item.bonusPayments=item.bonusPayments.map(x=>({...x,final:false}));if(item.lifecycleReview){const review={...item.lifecycleReview};delete review.payment;item.lifecycleReview=review;}appendEntryHistory(item,'bonus_payment_voided',fM(row.amountCents/100)+' receipt on '+fD(row.date)+' marked incorrect. Final reward needs explicit reconfirmation.');return normalizeLifecycleEntry(item)});
      const changed=entries.find(x=>x.id===p.entryId);syncProfileEventsFromEntry(changed);refreshSavedReqFromEntry(changed);
      entries=sortE(entries);if(sv(SK,entries)!==true)throw Error('Payment void not verified');
      cfm={title:'Receipt voided',msg:'The incorrect payment is retained in history and no longer counted in tax totals. Confirm final payment again when applicable.',green:true,confirmLabel:'OK',action:()=>{cfm=null;R()}};
    }catch(err){let restored=!!saved;if(saved)try{window.BTPersistence.rollback(localStorage,saved)}catch{restored=false}entries=before;rcvPrompt=p;alert(restored?'Payment void was not saved. Previous records restored.':'Payment void could not be verified. Export a backup before retrying.');}R();
  }};R();
}
function rcvNext(){}
function rcvSubmit(){
  const p=rcvPrompt;if(!p)return false;
  const d=document.getElementById('rcv_date'),dp=document.getElementById('rcv_dp'),amt=document.getElementById('rcv_amount'),mode=document.getElementById('rcv_mode'),confirm=document.getElementById('rcv_confirmed'),component=document.getElementById('rcv_component');
  if(d)p.date=d.value;if(dp)p.dp=dp.value;if(amt)p.bonus=Number(amt.value);if(mode)p.paymentMode=mode.value;if(confirm)p.confirmed=confirm.checked;if(component)p.component=component.value;
  const fail=message=>{p.error=message;R();return false};
  const cents=Math.round(Number(p.bonus)*100);
  if(!Number.isSafeInteger(cents)||cents<=0||Math.abs(Number(p.bonus)-cents/100)>0.000001)return fail('Enter the actual positive amount in dollars and cents.');
  if(!archiveDateValid(p.date)||p.date>td())return fail('Enter the actual payment posting date, today or earlier.');
  if(!p.confirmed||!['partial','final'].includes(p.paymentMode))return fail('Confirm the actual payment amount and date, then choose partial or final payment.');
  const e=entries.find(x=>x.id===p.entryId);
  if(!e)return fail('Account not found. Reopen the payment review.');
  if(!bonusPaymentLedgerValid(e)||!lifecycleReviewValid(e))return fail('The saved payment history or stage review needs verification before changing it.');
  const issues=lifecyclePaymentIssues(e,p.date);
  const reason=lifecycleExceptionReason(p,'payment');
  if(issues.length&&!reason)return fail('Resolve prior checks, or give an explicit actual-payment exception reason. A payment does not establish the requirements completion date.');
  let ledger=bonusPaymentLedger(e,true).map(x=>({...x}));
  const selectedReward=Number(e.financialRules?.bonus?.amount??e.bonus);
  const useLedger=Array.isArray(e.bonusPayments)||p.paymentMode==='partial'||p.additional||!!p.paymentId||(!!e.financialRules&&Number(p.bonus)!==selectedReward);
  if(useLedger){
    if(!ledger.length&&e.bonusRecd&&p.additional)ledger.push({id:'legacy-'+e.bonusRecd,date:e.bonusRecd,amountCents:Math.round(Number(e.bonus)*100),component:'Previously recorded payment',final:false});
    const existing=p.paymentId&&ledger.find(x=>x.id===p.paymentId&&!x.voidedAt);
    if(p.paymentId&&!existing)return fail('This payment changed. Reopen it before editing.');
    const label=String(p.component||'').trim().slice(0,120);
    if(ledger.some(x=>!x.voidedAt&&x.id!==p.paymentId&&x.date===p.date&&x.amountCents===cents&&(!label||!x.component||String(x.component).trim().toLowerCase()===label.toLowerCase())))return fail('This amount and date are already recorded. Review that payment, or name a distinct reward component.');
    if(!existing&&ledger.length>=200)return fail('Payment history is full; review saved payments before adding another.');
    const row={id:existing?.id||'pay-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8),date:p.date,amountCents:cents,component:label,final:p.paymentMode==='final'};
    if(p.paymentMode==='final'||p.additional)ledger=ledger.map(x=>({...x,final:false}));
    ledger=ledger.filter(x=>x.id!==row.id).concat(row);
    if(ledger.filter(x=>x.final&&!x.voidedAt).length>1)return fail('Only one explicitly final payment may be recorded.');
    const final=ledger.find(x=>x.final&&!x.voidedAt);if(final&&ledger.some(x=>!x.voidedAt&&x.date>final.date))return fail('Final payment date cannot precede a later saved payment.');
  }
  const total=useLedger?ledger.filter(x=>!x.voidedAt).reduce((a,x)=>a+x.amountCents,0):cents;
  if(!Number.isSafeInteger(total))return fail('Actual payment total exceeds the supported exact-cent range.');
  p.paymentMismatch=!!(e.financialRules&&p.paymentMode==='final'&&Number.isFinite(selectedReward)&&total!==Math.round(selectedReward*100));
  if(p.paymentMismatch){issues.push('Actual total differs from the selected source reward. Verify the tier or bank-confirmed final amount.');if(!reason)return fail('Explain why the actual final total differs from the selected reward before recording it as an exception.');}
  const beforeEntries=deepCopy(entries);let beforeStorage=null;
  try{
    beforeStorage=window.BTPersistence.capture(localStorage,getBackupStorageKeys());
    entries=entries.map(item=>{
      if(item.id!==p.entryId)return item;
      if(useLedger){item.bonusPayments=ledger;item.bonusRecd=ledger.find(x=>x.final&&!x.voidedAt)?.date||'';if(item.financialRules)item.bonus=selectedReward;}
      else{item.bonusRecd=p.date;item.bonus=Number(p.bonus);}
      if(p.dp)item.dataPoint=p.dp;
      lifecycleRecordReview(item,'payment',p.date,reason,issues);
      appendEntryHistory(item,p.paymentMode==='final'?'bonus_received':'bonus_payment_partial',fM(cents/100)+' posted '+fD(p.date)+(p.paymentMode==='final'?' · all reward components confirmed.':' · more reward components expected.'));
      return normalizeLifecycleEntry(item);
    });
    const e2=entries.find(item=>item.id===p.entryId);
    if(e2&&p.dp&&p.paymentMode==='final')addDD(e2.bank,p.dp,bonusPaidAmount(e2),p.date,{entryId:e2.id,accountType:e2.accountType,note:'Auto-saved from confirmed bonus payment'});
    if(e2){syncProfileEventsFromEntry(e2);refreshSavedReqFromEntry(e2)}
    entries=sortE(entries);if(sv(SK,entries)!==true)throw Error('Payment persistence not verified');
    rcvPrompt=null;
    cfm={title:p.paymentMode==='partial'?'Partial payment saved':'Bonus Received Saved',msg:(e2?e2.bank:'This bank')+' payment saved for '+fD(p.date)+'. '+(p.paymentMode==='partial'?'More payments expected; the final reward remains unconfirmed.':reason?'Actual payment recorded; resolve the saved review before normal closure.':'All reward components confirmed.')+'\n\nCycle history saved on this device. Save a new backup file to iCloud Drive.',green:true,confirmLabel:p.paymentMode==='final'?'Review experience':'OK',action:()=>{cfm=null;if(p.paymentMode==='final')reviewCycleExperience(p.entryId,'bonus');else R()}};
    R();return true;
  }catch(error){
    let restored=!!beforeStorage;
    if(beforeStorage)try{window.BTPersistence.rollback(localStorage,beforeStorage)}catch{restored=false}
    entries=beforeEntries;rcvPrompt=p;cfm=null;window.btCloudBackupChanged?.();
    return fail(restored?'Bonus payment was not saved. Previous records were restored. Keep this review open and retry.':'Bonus payment could not be verified. Keep this page open and export a backup before retrying.');
  }
}
// Keep milestone clearing transactional across account, archived terms and companion history.
function atomicClearMilestone(p,field){
  if(!['reqMet','bonusRecd'].includes(field))throw Error('Unsupported milestone');
  const prior=entries.find(item=>item.id===p?.entryId);
  if(!prior)return{ok:false,error:'Account not found. Close this review and reopen the account.'};
  if(!prior[field])return{ok:false,error:'This date has already changed. Close this review and reopen the account before clearing.'};
  const beforeEntries=deepCopy(entries);
  let beforeStorage=null;
  try{
    beforeStorage=window.BTPersistence.capture(localStorage,getBackupStorageKeys());
    entries=entries.map(item=>{
      if(item.id!==p.entryId)return item;
      item[field]='';
      if(field==='bonusRecd'&&Array.isArray(item.bonusPayments))item.bonusPayments=item.bonusPayments.map(x=>({...x,final:false}));
      if(item.lifecycleReview){const reviews={...item.lifecycleReview};delete reviews[field==='reqMet'?'requirements':'payment'];item.lifecycleReview=reviews;}
      appendEntryHistory(item,field==='reqMet'?'req_met_cleared':'bonus_received_cleared',
        field==='reqMet'?'Cleared requirement met date.':'Cleared bonus received date.');
      return normalizeLifecycleEntry(item);
    });
    const updated=entries.find(item=>item.id===p.entryId);
    syncProfileEventsFromEntry(updated);
    refreshSavedReqFromEntry(updated);
    entries=sortE(entries);
    if(sv(SK,entries)!==true)throw Error('Milestone clear persistence not verified');
    return{ok:true,entry:updated};
  }catch(error){
    let restored=!!beforeStorage;
    if(beforeStorage){try{window.BTPersistence.rollback(localStorage,beforeStorage)}catch{restored=false}}
    entries=beforeEntries;
    window.btCloudBackupChanged?.();
    return{ok:false,error:restored
      ?'Date was not cleared. Previous records were restored. Review storage and retry Clear.'
      :'Date was not cleared and recovery could not be verified. Keep this review open and export a backup before retrying.'};
  }
}
function confirmClearRcv(){
  const p=rcvPrompt;
  if(!p)return;
  const id=p.entryId, bank=p.bank;
  rcvPrompt=null;
  cfm={title:'Clear Bonus Received?',msg:'Clear the bonus received date for '+bank+'?\n\nThis changes the final payment confirmation and close timing. Saved partial payment records remain in tax history; a legacy single receipt date is cleared. Requirement Met stays unless cleared separately.',confirmLabel:'Clear',onCancel:()=>{rcvPrompt=p},action:()=>{cfm=null;rcvPrompt={...p,entryId:id,bank,hasExisting:true,error:''};clearRcv()}};
  R()
}
function clearRcv(){
  const p=rcvPrompt;
  if(!p)return false;
  const result=atomicClearMilestone(p,'bonusRecd');
  if(!result.ok){
    p.error=result.error;rcvPrompt=p;cfm=null;R();
    requestAnimationFrame(()=>document.getElementById('rcv-clear-error')?.focus?.({preventScroll:true}));
    return false;
  }
  rcvPrompt=null;
  cfm={title:'Bonus Received Cleared',msg:result.entry.bank+' no longer has a bonus received date.',green:true,confirmLabel:'OK',action:()=>{cfm=null;R()}};
  R();return true;
}
function skipRcv(){rcvPrompt=null;R()}
// Stage review is deliberately read-only until a confirmed actual event is saved.
function stageDraftChanged(stage,key,value){
  const p=stage==='payment'?rcvPrompt:reqPrompt;
  if(!p)return;p[key]=value;p.confirmed=false;p.paymentMismatch=false;
  const node=document.getElementById(stage==='payment'?'rcv_confirmed':'req_confirmed');if(node)node.checked=false;
  refreshStageReview(stage);
}
// Owner-confirmed event facts are always device-local until explicit Apply.
const BT_FACT_DEFAULTS_KEY='bt_confirmed_event_defaults_v1';
function btFactDefaults(){
 try{const d=JSON.parse(localStorage.getItem(BT_FACT_DEFAULTS_KEY)||'{}');return {sameDayEnrollment:d.sameDayEnrollment===true,positiveClosure:d.positiveClosure===true};}
 catch{return {sameDayEnrollment:false,positiveClosure:false}}
}
function btFactCorrectionPlan(p){
 const keys=['kind','bank','accountType','productType','opened','closed','sameDayEnrollment','closedWithNegativeBalance','rememberDefaults'];
 if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).some(k=>!keys.includes(k))||p.kind!=='BonusTrackerFacts'||typeof p.bank!=='string'||!p.bank.trim()||p.bank.length>150||!['personal','business'].includes(p.accountType)||('productType' in p&&!normalizeProductType(p.productType))||!archiveDateValid(p.opened)||!archiveDateValid(p.closed)||p.opened>p.closed||p.closed>td()||p.sameDayEnrollment!==true||p.closedWithNegativeBalance!==false||typeof p.rememberDefaults!=='boolean')throw Error('Invalid correction link.');
 const match=e=>e.bank===p.bank&&e.accountType===p.accountType&&e.opened===p.opened&&e.closed===p.closed&&(!Object.hasOwn(p,'productType')||entryProductType(e)===p.productType);
 const candidates=entries.filter(match);
 if(candidates.length!==1||entries.some(e=>savedAccountCycles(e).slice(1).some(match)))throw Error('Could not identify one exact current cycle. No records changed.');
 const e=candidates[0];
 if(!e.id||entries.filter(x=>x.id===e.id).length!==1||[e.offerEnrollmentDate,e.couponEnrollmentDate].some(d=>d!==undefined&&d!==null&&d!==''&&d!==p.opened)||(e.closedWithNegativeBalance!==null&&e.closedWithNegativeBalance!==undefined&&e.closedWithNegativeBalance!==false))throw Error('Saved actual facts conflict. Review this record manually.');
 const patch={};
 for(const k of ['offerEnrollmentDate','couponEnrollmentDate'])if(!e[k])patch[k]=p.opened;
 if(e.closedWithNegativeBalance!==false)patch.closedWithNegativeBalance=false;
 return {e,patch,product:entryProductType(e)};
}
function btReviewFactCorrection(p){
 try{
 const plan=btFactCorrectionPlan(p),raw=localStorage.getItem(SK),prior=JSON.stringify(plan.e);
 cfm={title:'Review confirmed account facts',msg:esc(plan.e.bank+' · '+plan.e.accountType+' · '+accountProductLabel(plan.product)+'\nOpened: '+p.opened+' · Closed: '+p.closed+'\nEnrollment occurred on opening date. Account did not close with a negative balance. Existing facts and offer terms are preserved. '+(p.rememberDefaults?'Remember these choices as suggestions for future confirmed events.':'')+'\nOnly this device changes; this is not a new eligibility determination.'),green:true,confirmLabel:'Apply confirmed facts',action:()=>{
  let before;const previousEntries=entries;
  try{
   const current=btFactCorrectionPlan(p);
   if(JSON.stringify(current.e)!==prior||localStorage.getItem(SK)!==raw)throw Error('Account changed after review.');
   before=window.BTPersistence.capture(localStorage,[...getBackupStorageKeys(),BT_FACT_DEFAULTS_KEY]);
   const next=entries.map(e=>{
    if(e!==current.e||!Object.keys(current.patch).length)return e;
    const updated={...e,...current.patch};
    // Preserve all existing audit events rather than trimming a full history.
    if(Array.isArray(e.history)&&e.history.length>=80)throw Error('Full event history needs manual review.');
    appendEntryHistory(updated,'confirmed_event_facts','Owner confirmed same-day enrollment and no negative balance at closing.');
    return updated;
   });
   if(Object.keys(current.patch).length)commitEntriesWithArchive(next);
   if(p.rememberDefaults)window.BTPersistence.commit(localStorage,{[BT_FACT_DEFAULTS_KEY]:JSON.stringify({sameDayEnrollment:true,positiveClosure:true})});
   entries=next;cfm=null;expanded=current.e.id;tab='tracker';R();
   if(Object.keys(current.patch).length)window.btCloudBackupChanged?.();
   alert('Confirmed facts saved on this device. Saved offer rules remain unchanged.');
  }catch(error){entries=previousEntries;if(before)try{window.BTPersistence.rollback(localStorage,before)}catch{}cfm=null;R();alert('Correction stopped. Saved records need review; no confirmed correction was completed.');}
 }};
 R();return true;
 }catch(error){alert(String(error.message||'Invalid correction link.'));return false}
}
window.btReviewFactCorrection=btReviewFactCorrection;
function lifecycleOpeningIssues(e){
  const issues=[];
  if(!archiveDateValid(e?.opened)||e.opened>td())issues.push('Actual account opening date is missing or invalid.');
  const financial=window.BTFinancialRules?.validate(e);
  const eligibility=window.BTEligibilityGate?.validate?.(e);
  const legacyVerified=e?.schemaVersion===2&&eligibility?.ok&&e.promoSourceUrl&&e.feeScheduleSourceUrl&&e.termsVerifiedAt&&String(e.tcSourceRaw||'').trim().length>=120;
  if(!financial?.ok||(financial.mode!=='structured'&&!legacyVerified))issues.push('Verify the exact enrolled offer and fee terms.');
  else if(!eligibility?.ok)issues.push('Verify the offer eligibility rules.');
  const enrollment=e?.financialRules?.payout?.window?.basis==='enrollment'||(e?.financialRules?.requirements||[]).some(r=>r.timing?.basis==='enrollment')||
    (e?.eligibilityRules||[]).some(r=>r.basis==='offer-enrollment'&&!r.anchorDate&&r.anchorFallback!=='account-opened');
  if(enrollment){
    const dates=[e.offerEnrollmentDate,e.couponEnrollmentDate].filter(Boolean);
    if(!dates.length||new Set(dates).size!==1||dates.some(x=>!archiveDateValid(x)||x>td()))issues.push('Record the actual offer enrollment date.');
  }
  return issues;
}
function lifecycleRequirementIssues(e,date){
  const issues=lifecycleOpeningIssues(e);
  if(date)issues.push(...reqMetWarnings(e,date));
  const progress=depositProgress(e,date||td());
  // The local ledger may be incomplete: do not overturn actual bank
  // confirmation, but an insufficient recorded count requires explicit review.
  if(progress.targetCount&&progress.recordedCount&&date){
    if(progress.trackedCount<progress.targetCount)issues.push('Only '+progress.trackedCount+' of '+progress.targetCount+' required direct deposits are confirmed in the saved records by this date. Review missing deposits with the bank.');
    if(progress.trackedCents<progress.targetCents)issues.push('The saved confirmed direct deposits do not yet total the required amount. Review missing deposits with the bank.');
  }
  // Overall completion is not an actual date for each individual requirement.
  // Earlier independently completed steps (or unchosen alternatives) cannot be
  // labelled late by comparing them with this final date. Exact per-rule
  // deadlines are displayed in the confirmation; recorded checks are not
  // converted into invented completion dates.
  return [...new Set(issues)];
}
function lifecyclePriorIssues(e){
  if(!e)return ['Account record unavailable.'];
  const issues=[];
  if(!archiveDateValid(e.opened)||e.opened>td())issues.push('Actual opening date needs review.');
  if(!archiveDateValid(e.reqMet)||e.reqMet>td())issues.push('Actual requirements completion date still needs review.');
  if(e.lifecycleReview?.opening?.mode==='exception'&&lifecycleOpeningIssues(e).length)issues.push('Review the unresolved opening/offer facts.');
  if(e.lifecycleReview?.requirements?.mode==='exception')issues.push('Review the unresolved requirements confirmation.');
  if(e.reqMet&&e.bonusRecd&&e.reqMet>e.bonusRecd)issues.push('Requirement completion is after payment.');
  return issues;
}
window.btLifecyclePriorIssues=lifecyclePriorIssues;
function lifecyclePaymentIssues(e,date){
  return [...new Set([...lifecycleOpeningIssues(e),...lifecyclePriorIssues(e),...(date?bonusReceiveWarnings(e,date):[]),...(archiveDateValid(e?.reqMet)&&archiveDateValid(date)&&date<e.reqMet?['Payment was posted before recorded requirement completion.']:[])])];
}
function lifecycleMonthlyFeeNeedsReview(e){
  if(e?.monthlyFeeChecked)return false;
  const structured=window.BTFinancialRules?.summarize(e);
  if(structured?.mode==='structured')return structured.feeRisk===true;
  if(e?.monthlyFeeNoMonthlyServiceFee||/^(no|none)$/i.test(String(e?.monthlyFeeYNText||'').trim()))return false;
  return /(?:yes|monthly|maintenance|service)\b|\$[1-9]/i.test(String(e?.monthlyFeeYNText||'')+' '+String(e?.avoidMonthlyFeeText||''));
}
window.btLifecycleMonthlyFeeNeedsReview=lifecycleMonthlyFeeNeedsReview;
function lifecycleCloseIssues(e,date,checked){
  const projected={...e,monthlyFeeChecked:!!checked};
  const issues=[...lifecyclePriorIssues(e)];
  if(!e?.bonusRecd)issues.push('Bonus payment is not confirmed complete.');
  if(e?.lifecycleReview?.payment?.mode==='exception')issues.push('Review the unresolved payment confirmation.');
  const ready=window.btEvaluateAccount?.(projected)?.close;
  if(ready?.status!=='ready')issues.push('Bonus retention, payout or hold conditions are not cleared.');
  if(window.BTFinancialRules?.paidBalanceReviewPeriods?.(projected,date||td())?.length)issues.push('Review the saved balance window with the bank before closing.');
  issues.push(...closeRiskWarnings(projected,date));
  if(lifecycleMonthlyFeeNeedsReview(projected))issues.push('Check monthly/companion fees and pending activity before closing.');
  return [...new Set(issues)];
}
function lifecycleReviewValid(e){
  const value=e?.lifecycleReview;
  return value===undefined||!!value&&typeof value==='object'&&!Array.isArray(value)&&Object.entries(value).every(([k,x])=>['opening','requirements','payment','closure'].includes(k)&&x&&typeof x==='object'&&archiveDateValid(x.date)&&['confirmed','exception'].includes(x.mode)&&typeof x.reason==='string'&&Array.isArray(x.issues)&&x.issues.every(i=>typeof i==='string'));
}
function lifecycleRecordReview(e,stage,date,reason,issues=[]){
  const value=String(reason||'').trim().slice(0,1000);
  e.lifecycleReview={...(e.lifecycleReview||{}),[stage]:{date,mode:value?'exception':'confirmed',reason:value,issues:value?[...issues]:[]}};
  if(value)appendEntryHistory(e,'stage_exception',stage+' recorded as actual event on '+fD(date)+'; review needed: '+value+' · '+issues.join('; '));
}
function stageReviewWarnings(issues){
  return issues.length?'<div class="close-warnings compact" role="note"><b>Review before advancing</b>'+issues.map(x=>'<span>• '+esc(x)+'</span>').join('')+'</div>':'';
}
function refreshStageReview(stage){
  const prompt=stage==='requirements'?reqPrompt:stage==='payment'?rcvPrompt:closePrompt;
  const host=document.getElementById(stage+'_stage_review');
  if(!prompt||!host)return;
  const entry=entries.find(e=>e.id===prompt.entryId);
  const issues=stage==='requirements'?lifecycleRequirementIssues(entry,prompt.date):stage==='payment'?[...lifecyclePaymentIssues(entry,prompt.date),...(prompt.paymentMismatch?['Actual total differs from selected reward.']:[])]:lifecycleCloseIssues(entry,prompt.closeDate,prompt.monthlyFeeChecked);
  const prior=!!host.firstElementChild;
  host.innerHTML=stageReviewWarnings(issues);
  const details=host.nextElementSibling;
  if(details?.classList?.contains('bt-stage-exception')){
    if(issues.length)details.open=true;
    else if(prior&&!prompt.exceptionReason)details.open=false;
  }
}
function lifecycleExceptionField(prompt,stage,issues){
  const control=stage==='requirements'?'reqPrompt':stage==='payment'?'rcvPrompt':'closePrompt';
  return '<div id="'+stage+'_stage_review">'+stageReviewWarnings(issues)+'</div>'+
    '<details class="bt-stage-exception"'+(issues.length||prompt.exceptionReason?' open':'')+'><summary>Already happened / details unresolved</summary><label>Why are you recording this actual event before the checks are resolved?</label><textarea rows="2" maxlength="1000" id="'+stage+'_exception_reason" oninput="'+control+'.exceptionReason=this.value" placeholder="Actual bank confirmation or reason for missing details">'+esc(prompt.exceptionReason||'')+'</textarea><small>Actual dates are saved; the unresolved checks remain visible.</small></details>';
}
function lifecycleExceptionReason(p,stage){const control=document.getElementById(stage+'_exception_reason');return String(control?control.value:p.exceptionReason||'').trim().slice(0,1000)}
function lifecycleReviewPanel(e){
  const groups=[];
  if(!lifecycleReviewValid(e))return '<section class="bt3810-card bt-stage-review" role="alert"><h3>Review needed</h3><p>Saved stage review history could not be verified. Preserve the record and review the backup.</p></section>';
  if(e.opened&&(!e.closed&&!e.reqMet&&!e.bonusRecd||e.lifecycleReview?.opening?.mode==='exception')){const issues=lifecycleOpeningIssues(e);if(issues.length)groups.push({name:'Opening / offer review',issues,reason:e.lifecycleReview?.opening?.reason});}
  for(const [stage,label] of [['requirements','Requirements'],['payment','Payment'],['closure','Closure']]){
    const x=e.lifecycleReview?.[stage];if(x?.mode==='exception')groups.push({name:label+' review',issues:x.issues||[],reason:x.reason});
  }
  if(e.bonusRecd&&!e.closed&&!e.reqMet&&!groups.some(x=>x.name==='Requirements review'))groups.push({name:'Requirements review',issues:['Actual completion date not recorded.']});
  if(!bonusPaymentLedgerValid(e))groups.push({name:'Payment record review',issues:['Saved payment history cannot be verified.']});
  if(!groups.length)return '';
  return '<section class="bt3810-card bt-stage-review" aria-label="Lifecycle follow-up"><h3>Review needed</h3>'+groups.map(g=>'<p><b>'+esc(g.name)+'</b> · '+esc(g.issues[0]||'Confirm actual details.')+'</p><details><summary>Review details</summary><ul>'+g.issues.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>'+(g.reason?'<p>'+esc(g.reason)+'</p>':'')+'</details>').join('')+'</section>';
}
function reqMetInputError(value){
  const raw=String(value||'').trim();
  if(!raw)return 'Enter the actual date all requirements were completed.';
  if(dpValidDate(raw)!==raw)return 'Enter a valid calendar date.';
  if(isFutureDate(raw))return 'The completion date cannot be in the future.';
  return '';
}
function showReqMetInputError(message){
  if(!reqPrompt)return false;
  reqPrompt.error=message;
  reqPrompt.warningReviewed=false;
  R();
  requestAnimationFrame(()=>{
    const field=document.getElementById('req_date');
    field?.focus?.({preventScroll:true});
    field?.scrollIntoView?.({block:'nearest'});
  });
  return false;
}
function reqMetWarnings(e,date){
  const w=[];
  if(!date)w.push('Requirement met date is blank.');
  if(date&&isFutureDate(date))w.push('Requirement met date is in the future.');
  if(e?.opened&&date&&dB(e.opened,date)<0)w.push('Requirement met date is before the opened date.');
  const periods=window.BTFinancialRules?.bonusBalancePeriods(e,td())||[];
  for(const r of e?.financialRules?.requirements||[]){
    // The current schema records source wording, not a typed selected branch
    // for an either/or requirement. Never impose unchosen minimum periods.
    if(window.BTFinancialRules?.isAlternativeRequirement?.(r))continue;
    const wait=window.BTFinancialRules?.waitingRequirementPeriod?.(e,r);
    if(wait?.until&&!window.BTFinancialRules?.retentionRequirement?.(e,r)&&date&&date<wait.until)w.push('The saved '+wait.days+'-day account-standing period ends '+fD(wait.until)+'. Confirm the bank allowed completion before that date.');
    const period=window.BTFinancialRules?.balanceMeasurementWindow?.(e,r)||periods.find(p=>p.requirementId===r.id);
    if(period&&date&&(!period.end||date<=period.end))w.push(period.end?'The saved balance period runs through '+fD(period.end)+'. Verify completion with the bank.':'Record the qualifying funding date to calculate the balance period.');
  }
  if(e?.bonusRecd&&date&&dB(date,e.bonusRecd)<0)w.push('Requirement met date is after the bonus received date.');
  if(e?.closed&&date&&dB(date,e.closed)<0)w.push('Requirement met date is after the closed date.');
  return w
}
function confirmMarkReqMet(id){const e=entries.find(x=>x.id===id);if(!e)return;cfm={title:e.reqMet?'Update Requirement Met?':'Mark Requirement Met?',msg:(e.reqMet?'Update the requirement met date for ':'Mark requirements complete for ')+e.bank+'?\n\nThis stops requirement/funding timers from controlling the main card status, but bonus received stays separate.',green:true,action:()=>{cfm=null;openReqMet(id)}};R()}
function openReqMet(id,autoCheck=null){const e=entries.find(x=>x.id===id);if(!e||reqPrompt?.autoCheck||(autoCheck&&reqPrompt))return;reqPrompt={entryId:id,bank:e.bank,date:e.reqMet||'',hasExisting:!!e.reqMet,confirmed:false,exceptionReason:'',autoCheck};R();document.getElementById('req_date')?.focus({preventScroll:true})}
function reqSubmit(){
  const p=reqPrompt;
  if(!p)return false;
  const d=document.getElementById('req_date');
  if(d)p.date=d.value;
  const inputError=reqMetInputError(p.date);
  if(inputError)return showReqMetInputError(inputError);
  p.error='';
  const e=entries.find(x=>x.id===p.entryId);
  if(!e)return showReqMetInputError('This account was not found. Close the review and reopen the account.');
  if(p.autoCheck&&!window.BT360?.automaticCheckValid(e,p))return showReqMetInputError('The account changed during review. Cancel and reopen to confirm the current requirements.');
  if(!lifecycleReviewValid(e))return showReqMetInputError('Saved stage review history needs verification before editing it.');
  // Editing an already-confirmed date must not create duplicate history or
  // re-save an unchanged bank record. Give a visible, actionable response.
  if(e.reqMet===p.date&&e.lifecycleReview?.requirements?.mode!=='exception'){
    reqPrompt=null;
    cfm={title:'Already saved',msg:'Requirements were already marked complete on '+fD(p.date)+'. You can record the bonus when it reaches your account.',green:true,confirmLabel:'OK',action:()=>{cfm=null;R()}};
    R();return true;
  }
  const checked=document.getElementById('req_confirmed');if(checked)p.confirmed=checked.checked;
  const issues=lifecycleRequirementIssues(e,p.date);
  const reason=lifecycleExceptionReason(p,'requirements');
  if(!p.confirmed)return showReqMetInputError('Confirm the actual completion date and applicable requirements before saving.');
  if(issues.length&&!reason)return showReqMetInputError('Review the missing facts and enter an actual-event exception reason if the bank already confirmed completion.');
  const beforeEntries=deepCopy(entries);
  let beforeStorage=null;
  try{
    beforeStorage=window.BTPersistence.capture(localStorage,getBackupStorageKeys());
    entries=entries.map(item=>{
      if(item.id!==p.entryId)return item;
      if(p.autoCheck)item=window.BT360.commitAutomaticCheck(item,p);
      item.reqMet=p.date;
      lifecycleRecordReview(item,'requirements',p.date,reason,issues);
      appendEntryHistory(item,'req_met','Requirement met '+fD(p.date)+'.');
      return normalizeLifecycleEntry(item);
    });
    const e2=entries.find(item=>item.id===p.entryId);
    if(e2){syncProfileEventsFromEntry(e2);refreshSavedReqFromEntry(e2)}
    entries=sortE(entries);
    if(sv(SK,entries)!==true)throw Error('Requirement persistence not verified');
    p.warningReviewed=false;
    reqPrompt=null;
    cfm={title:'Requirements saved',msg:'Requirements completed on '+fD(p.date)+'. Your bonus is not marked as paid. '+(reason?'Follow-up: resolve the saved review before normal progression.':'Next: record the payment when it arrives.')+'',green:true,confirmLabel:hasDirectDepositRequirement(e2)?'Review deposit result':'OK',action:()=>{cfm=null;if(hasDirectDepositRequirement(e2))reviewCycleExperience(p.entryId,'requirement');else R()}};
    R();return true;
  }catch(error){
    let restored=!!beforeStorage;
    if(beforeStorage){try{window.BTPersistence.rollback(localStorage,beforeStorage)}catch{restored=false}}
    entries=beforeEntries;reqPrompt=p;cfm=null;window.btCloudBackupChanged?.();
    return showReqMetInputError(restored
      ?'Requirement date not saved. Previous records were restored. Check storage and retry.'
      :'Requirement date not saved or recovery could not be verified. Keep this review open and export a backup before retrying.');
  }
}
function confirmClearReqMet(){
  const p=reqPrompt;
  if(!p)return;
  const id=p.entryId, bank=p.bank;
  reqPrompt=null;
  cfm={title:'Clear Requirement Met?',msg:'Clear the requirement met date for '+bank+'?\n\nThe date will remain unknown until you explicitly record it. Any timing that depends on it will require review.',confirmLabel:'Clear',onCancel:()=>{reqPrompt=p},action:()=>{cfm=null;reqPrompt={...p,entryId:id,bank,hasExisting:true,error:''};clearReqMet()}};
  R()
}
function clearReqMet(){
  const p=reqPrompt;
  if(!p)return false;
  const result=atomicClearMilestone(p,'reqMet');
  if(!result.ok){
    reqPrompt=p;cfm=null;
    return showReqMetInputError(result.error);
  }
  reqPrompt=null;
  cfm={title:'Requirement Met Cleared',msg:result.entry.bank+' requirement met date was cleared.',green:true,confirmLabel:'OK',action:()=>{cfm=null;R()}};
  R();return true;
}
function skipReq(){const p=reqPrompt;reqPrompt=null;R();if(p?.autoCheck&&expanded===p.entryId&&tab==='tracker'){const rule=Array.from(document.querySelectorAll('.bt3810-task [role="checkbox"],.bt3611-requirement [role="checkbox"]')).find(b=>b.getAttribute('aria-label')===p.autoCheck.label);rule?.focus({preventScroll:true})}}
try{document.addEventListener('keydown',event=>{if(event.key==='Escape'&&reqPrompt&&!cfm){event.preventDefault();event.stopPropagation();skipReq()}},true)}catch{}
function looksLikeActualDateText(s){
  if(!s) return false;
  return /(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},\s+\d{4}/i.test(s) || /^\d{4}-\d{2}-\d{2}$/.test(String(s).trim());
}
function normalizePromoWindowText(s){
  if(!s) return '';
  const raw=String(s).trim();
  const m=raw.match(/^Q[1-4]\s+\d{4}\s*\(([^)]+)\)$/i);
  
  if(m) return m[1].trim();
  
  return looksLikeActualDateText(raw) ? raw : '';
  
}

function buildSimpleAutoFill(r){
  
  const steps=[];
  
  if(r.minOpeningDeposit) steps.push('Open with '+r.minOpeningDeposit);
  
  else steps.push('Open the required account');
  
  if(r.qualifyingPaths?.length){
    
    steps.push(...r.qualifyingPaths);
    
  }
  else{
    
    if(r.ddAmount) steps.push('Direct deposit '+r.ddAmount+(r.ddCount?' ('+r.ddCount+'+ deposits)':''));
    
    if(r.newMoneyAmount) steps.push('Deposit '+r.newMoneyAmount+' of new money'+(r.newMoneyDays?' within '+r.newMoneyDays+' days':''));
    
    if(r.maintainBalance||r.maintainDays) steps.push('Maintain '+(r.maintainBalance||'required balance')+(r.maintainDays?' for '+r.maintainDays+' days':''));
    
    if(r.activityCount) steps.push('Complete '+r.activityCount+' qualifying transactions'+(r.activityDays?' within '+r.activityDays+' days':''));
    
    if(r.debitTxns) steps.push('Complete '+r.debitTxns+' debit card transactions');
    
  }
  
  if(r.mustRemainOpen) steps.push('Keep account open until bonus payout');
  
  if(r.requiresGoodStanding) steps.push('Keep account in good standing');
  
  const elig=[];
  
  if(r.residency) elig.push(r.residency);
  
  if(r.currentCustomerIneligible) elig.push('Current customers not eligible');
  
  if(r.churnMonths) elig.push(r.churnMonths+'-month restriction');
  
  if(r.priorBonusIneligible) elig.push('Previous bonus recipients not eligible');
  
  if(r.limitOneBonus) elig.push(/business/i.test(r.acctType||r.bankName||'') ? 'One bonus per business/entity' : 'One bonus per customer/account');
  
  if(r.primaryOwnerOnly) elig.push('Bonus paid to primary owner only');
  
  let monthlyFeeYN='';
  
  const mf=String(r.monthlyFee||'').trim();
  
  if(mf){
    
    if(mf==='$0 (No fee)' || /no fee/i.test(mf)) monthlyFeeYN='No';
    
    else if(mf!=='Not clearly stated in pasted T&C') monthlyFeeYN='Yes';
    
  }
   else if(r.feeWaiver){
     monthlyFeeYN='Yes';
    
  }
  
  const requiredDays=Math.max(parseInt(r.timelineDays||0,10)||0,parseInt(r.newMoneyDays||0,10)||0,parseInt(r.maintainDays||0,10)||0,parseInt(r.activityDays||0,10)||0,parseInt(r.minDaysOpen||0,10)||0);
  
  return {
    
    monthlyFeeYNText: monthlyFeeYN,
    promoCodeText: r.promoCode || '',
    avoidMonthlyFeeText: r.feeWaiver || '',
    completeBonusText: steps.map((s,i)=>(i+1)+'. '+s).join('\\n'),
    eligibilityText: elig.join(' | '),
    expirationDateText: normalizePromoWindowText(r.openBy || r.openWindow || ''),
    requiredDaysText: requiredDays ? String(requiredDays) : ''
  };
  
}

function runMainAnalyze(){
 if(termsReviewBusy)return false;
 const input=document.getElementById('az_input');if(!input)return false;
 analyzerText=input.value;
 if(analyzerText.trim().length<20)return termsError('Paste at least 20 characters of the promotion terms.');
 termsReviewBusy=true;termsReviewError='';renderTermsReviewFeedback();const reviewedText=analyzerText;
 setTimeout(()=>{
  try{
   const result=analyzeTC(reviewedText);
   if(!result||Object.keys(result).length<2){analyzerResult=null;termsError('Not enough details found. Paste the full promotion terms and retry.');return}
   if(reviewedText!==analyzerText){termsError('Terms changed during review. Review the updated draft again.');return}
   analyzerResult=result;analyzerIsBiz=/\bbusiness\b/i.test(reviewedText)||/\bbusiness\b/i.test(result.acctType||'')||/\bbusiness\b/i.test(result.bankName||'');
   if(result.bankName)saveReq(formatAnalyzedBankName(result.bankName||result.acctType||'Unknown',analyzerIsBiz),result);
   termsReviewError='';R();
  }catch(error){console.error('Terms review failed',error);analyzerResult=null;termsError('Review failed. Your pasted terms are preserved; retry.')}
  finally{termsReviewBusy=false;renderTermsReviewFeedback()}
 },0);return true;
}

function timerCountdownDays(item){
  if(!item||!item.date||item.done)return null;
  return dB(td(),item.date)
}

function timerCountdownMeta(item){
  if(item?.done)return{
    cls:'gray',text:'Done'
  };
  if(!item||!item.date)return{
    cls:'amber',text:'No date'
  };
  const days=timerCountdownDays(item);
  if(days===null)return{
    cls:'amber',text:'No date'
  };
  if(days<0)return{
    cls:'red',text:`Overdue ${Math.abs(days)}d`
  };
  if(days===0)return{
    cls:'red',text:'Due today'
  };
  if(days<=7)return{
    cls:'red',text:`${days}d left`
  };
  if(days<=14)return{
    cls:'amber',text:`${days}d left`
  };
  return{
    cls:'green',text:`${days}d left`
  }
  
}

function sortCustomTimers(list){
  const src=normalizeTimerList(list);
  return [...src].sort((a,b)=>{const ad=a?.done?1:0,bd=b?.done?1:0;if(ad!==bd)return ad-bd;return (a?.date||'9999-12-31').localeCompare(b?.date||'9999-12-31')})
}

function timerDueFromStart(startDate,daysRequired){
  const n=parseInt(daysRequired,10)||0;
  if(!startDate||n<=0)return'';
  return addD(startDate,n)
}

function timerMetaLine(t){
  const due=t?.date||'';
  const start=t?.startDate||'';
  const days=parseInt(t?.daysRequired||0,10)||0;
  if(start&&days&&due)return 'Start + Days: '+fD(start)+' • '+days+'d • Due: '+fD(due);
  if(due)return 'Due Date: '+fD(due);
  return 'No date set'
}

function runInlineAnalyze(){
  const el=document.getElementById('inline_tc');
  if(!el||el.value.length<20){
    alert('Paste more T&C text');
    return
  }
  if(typeof window.tcV3Analyze==='function'){
    const r=window.tcV3Analyze(el.value,{noGlobalFallback:true});
    inlineResult=r;
    if(r){
      if(window.tcV3ApplyToModal)window.tcV3ApplyToModal(r);
      else{
        if(r.bank&&!modal.bank)modal.bank=r.bank;
        if(r.bonus&&!modal.bonus)modal.bonus=parseInt(r.bonus)||0;
        if(r.reqDays)modal.reqDays=parseInt(r.reqDays)||0;
        if(r.reqMoney&&!modal.dataPoint)modal.dataPoint='DD '+fM(r.reqMoney)+(r.reqDays?' within '+r.reqDays+' days':'');
        if(r.code&&!modal.promoCodeText)modal.promoCodeText=r.code;
        if(r.openBy&&!modal.expirationDateText)modal.expirationDateText=fD(r.openBy);
        if(r.fee&&!modal.monthlyFeeYNText)modal.monthlyFeeYNText='Yes — '+fM(r.fee)+' monthly fee';
        if(r.waivers?.length&&!modal.avoidMonthlyFeeText)modal.avoidMonthlyFeeText=r.waivers.join('\\n');
        if(r.actionPlan&&!modal.completeBonusText)modal.completeBonusText=r.actionPlan;
        if(r.reqDays&&!modal.requiredDaysText)modal.requiredDaysText=String(r.reqDays);
      }
      if(!modal.analyzedTC){
        modal.analyzedTC=['Analyzer result',r.actionPlan||'',r.reviewFlags?.length?('Review: '+r.reviewFlags.join(' | ')):''].filter(Boolean).join('\\n');
      }
      R();
      return;
    }
  }
  inlineResult=analyzeTC(el.value);
  if(inlineResult){
    if(inlineResult.notesForTracker)modal.analyzedTC=inlineResult.notesForTracker;
    if(inlineResult.bonusAmount&&!modal.bonus)modal.bonus=parseInt(String(inlineResult.bonusAmount).replace(/[$,]/g,''))||0;
    if(inlineResult.churnMonths&&!modal.churn)modal.churn=inlineResult.churnMonths<=6?'180':inlineResult.churnMonths<=12?'1':inlineResult.churnMonths<=24?'2':'3';
    if(inlineResult.earlyCloseDays)modal.minHoldDays=parseInt(inlineResult.earlyCloseDays)||0;
    if(inlineResult.ddAmount||inlineResult.debitTxns)modal.dataPoint=[inlineResult.ddAmount?'DD '+inlineResult.ddAmount:'',inlineResult.debitTxns?inlineResult.debitTxns+' debit txns':''].filter(Boolean).join(' + ');
    if(inlineResult.promoCode&&!modal.dataPoint)modal.dataPoint='Promo: '+inlineResult.promoCode;
    if(inlineResult.timelineDays)modal.reqDays=inlineResult.timelineDays;
    if(inlineResult.minDaysOpen&&!modal.minHoldDays)modal.minHoldDays=inlineResult.minDaysOpen;
    const __simple=buildSimpleAutoFill(inlineResult);
    if(__simple.monthlyFeeYNText&&!modal.monthlyFeeYNText)modal.monthlyFeeYNText=__simple.monthlyFeeYNText;
    if(__simple.promoCodeText&&!modal.promoCodeText)modal.promoCodeText=__simple.promoCodeText;
    if(__simple.avoidMonthlyFeeText&&!modal.avoidMonthlyFeeText)modal.avoidMonthlyFeeText=__simple.avoidMonthlyFeeText;
    if(__simple.completeBonusText&&!modal.completeBonusText)modal.completeBonusText=__simple.completeBonusText;
    if(__simple.eligibilityText&&!modal.eligibilityText)modal.eligibilityText=__simple.eligibilityText;
    if(__simple.expirationDateText&&!modal.expirationDateText)modal.expirationDateText=__simple.expirationDateText;
    if(__simple.requiredDaysText&&!modal.requiredDaysText)modal.requiredDaysText=__simple.requiredDaysText;
    if(inlineResult.bankName&&!modal.bank)modal.bank=inlineResult.bankName
  }
  else{
    alert('Could not extract data. Paste more of the full T&C.')
  }
  R()
}

function normalizeRestoredEntry(e){
  const x=(e&&typeof e==='object')?{
    ...e
  }
  :{};
  x.bank=String(x.bank||'').trim();
  x.bonus=parseInt(x.bonus||0,10)||0;
  x.churn=x.churn||'';
  x.opened=x.opened||'';
  x.closed=x.closed||'';
  x.bonusRecd=x.bonusRecd||'';
  x.reqMet=x.reqMet||'';
  x.notes=x.notes||'';
  x.analyzedTC=x.analyzedTC||'';
  x.minHoldDays=parseInt(x.minHoldDays||0,10)||0;
  x.dataPoint=x.dataPoint||'';
  x.reqDays=parseInt(x.reqDays||0,10)||0;
  x.referralBonus=parseInt(x.referralBonus||0,10)||0;
  x.phoneNum=x.phoneNum||'';
  x.feeChecked=!!x.feeChecked;
  x.monthlyFeeYNText=x.monthlyFeeYNText||'';
  x.promoCodeText=x.promoCodeText||'';
  x.avoidMonthlyFeeText=x.avoidMonthlyFeeText||'';
  x.completeBonusText=x.completeBonusText||'';
  x.earlyTerminationFeeText=x.earlyTerminationFeeText||'';
  x.eligibilityText=x.eligibilityText||'';
  x.expirationDateText=x.expirationDateText||'';
  x.requiredDaysText=x.requiredDaysText||'';
  x.checklist=Array.isArray(x.checklist)?x.checklist:[];
  x.customTimers=normalizeTimerList(x.customTimers);
  return normalizeLifecycleEntry(x)
}


function backupIntegrityReport(data){
  const rows=Array.isArray(data?.entries)?data.entries:(Array.isArray(entries)?entries:[]);
  const warnings=[];
  const ids=new Set();
  let duplicateIds=0, missingAccountType=0, missingOpenDate=0, closedNoChurn=0, receivedNoReq=0, monthlyFeeNeedsReview=0;
  rows.forEach(e=>{
    if(!e||!e.bank)return;
    if(e.id){if(ids.has(e.id))duplicateIds++;ids.add(e.id)}
    if(!normalizeAccountType(e.accountType))missingAccountType++;
    if(!e.opened&&!e.closed)missingOpenDate++;
    if(e.closed&&!e.churn&&!isNonRepeatableEntry(e))closedNoChurn++;
    if(e.bonusRecd&&!e.reqMet)receivedNoReq++;
    const hasMonthlyRisk=/(yes|\$|monthly|maintenance|service fee|service charge|quarterly|statement fee|paper statement)/i.test(String(e.monthlyFeeYNText||'')+' '+String(e.avoidMonthlyFeeText||'')+' '+String(e.notes||''));
    if(hasMonthlyRisk&&!e.monthlyFeeChecked&&!deriveMonthlyFeeStructure(e).monthlyFeeWaiverText&&!deriveMonthlyFeeStructure(e).monthlyFeeWaiverAmountText)monthlyFeeNeedsReview++;
  });
  if(duplicateIds)warnings.push(duplicateIds+' duplicate entry ID issue(s)');
  if(missingAccountType)warnings.push(missingAccountType+' entr'+(missingAccountType===1?'y':'ies')+' missing Personal/Business type');
  if(missingOpenDate)warnings.push(missingOpenDate+' open entr'+(missingOpenDate===1?'y':'ies')+' missing opened date');
  if(closedNoChurn)warnings.push(closedNoChurn+' closed entr'+(closedNoChurn===1?'y':'ies')+' missing churn rule');
  if(receivedNoReq)warnings.push(receivedNoReq+' entr'+(receivedNoReq===1?'y':'ies')+' has bonus received but missing Req Met date');
  if(monthlyFeeNeedsReview)warnings.push(monthlyFeeNeedsReview+' entr'+(monthlyFeeNeedsReview===1?'y':'ies')+' may need monthly fee waiver review');
  // Report only on the supplied file or record projection. Previewing or
  // exporting a backup must not run live loaders that can migrate storage.
  const reqs=backupObject(data?.bankReqs)?data.bankReqs:{};
  const userDatapoints=Array.isArray(data?.userDatapoints)?data.userDatapoints:[];
  const profileEvents=Array.isArray(data?.profileEvents)?data.profileEvents:[];
  const offerHistory=backupObject(data?.offerHistory)?data.offerHistory:{};
  return{
    ok:warnings.length===0,
    warnings,
    checkedAt:new Date().toISOString(),
    entries:rows.length,
    closed:rows.filter(e=>e&&e.closed).length,
    received:rows.filter(e=>e&&e.bonusRecd).length,
    reqs:Object.keys(reqs||{}).length,
    userDatapoints:userDatapoints.length,
    profileEvents:profileEvents.length,
    offerHistoryVersions:countBackupOfferHistory({offerHistory})
  }
}
function backupIntegritySummary(data){
  const r=data?.backupIntegrity||backupIntegrityReport(data||{entries});
  if(!r)return'Backup integrity: not checked';
  return r.ok?'Backup integrity: looks complete':('Backup warnings: '+(r.warnings||[]).slice(0,4).join('; '))
}
// Version 12 exports exact saved copies from one read-only captured snapshot.
// Legacy logical views can normalize records for display, but an export must
// not run a migration, assign a date, or silently drop an unreadable key.
function backupCopiesFromSnapshot(snapshot){
  return {
    entries:snapshot[SK]||[],userDatapoints:snapshot[DP_USER_KEY]?.length?snapshot[DP_USER_KEY]:(snapshot[DD_KEY]||[]),
    ddMethods:snapshot[DD_KEY]||[],communityDatapoints:snapshot[COMMUNITY_DP_KEY]||[],
    bankReqs:snapshot[REQ_KEY]||{},phoneBook:snapshot[PHONE_KEY]||[],profileEvents:snapshot[PROFILE_EVT_KEY]||[],
    offerHistory:snapshot[OFFER_HIST_KEY]||{},termsArchive:snapshot[TC_ARCHIVE_KEY]||{}
  };
}
function buildPortableBackupPayload(){
  const snapshot=buildStorageSnapshot();
  validateBackupStorageShapes(snapshot);
  const copies=backupCopiesFromSnapshot(snapshot);
  const data={
    app:'Bank Bonus Tracker',appVersion:APP_VERSION,backupType:'full-fidelity-portable',
    schemaVersion:'v12-backup-integrity',exportedAt:new Date().toISOString(),
    entryCount:copies.entries.length,userDatapointCount:copies.userDatapoints.length,
    communityDatapointCount:copies.communityDatapoints.length,requirementCount:Object.keys(copies.bankReqs).length,
    phoneCount:copies.phoneBook.length,profileEventCount:copies.profileEvents.length,
    offerHistoryCount:countBackupOfferHistory(copies),
    backupIntegrity:backupIntegrityReport(copies),prefs:{dashYear,taxYear},
    ...deepCopy(copies),storageSnapshot:snapshot,
    manifest:{
      includesProfiles:false,includesProfileHistory:true,includesTrackerEntries:true,
      includesUserDatapoints:true,includesCommunityDatapoints:true,includesSavedRequirements:true,
      includesPhoneBook:true,includesProfileEvents:true,includesOfferHistory:true,
      includesTermsArchive:true,includesStorageSnapshot:true,storageKeys:Object.keys(snapshot)
    }
  };
  // Fail before any share/download dialog or last-backup timestamp.
  validateFullPortableBackup(data);
  return data;
}


function describeBackupPayload(d){
  if(isFullPortableBackup(d))d={...d,...backupCopiesFromSnapshot(normalizeBackupStorageSnapshot(d)),backupIntegrity:null};
  const when=(d?.exportedAt||d?.createdAt)?new Date(d.exportedAt||d.createdAt).toLocaleString():'';
  const type=d?.backupType||d?.backupVersion||d?.kind||'unknown';
  return['Backup date: '+(when||'Unknown'),'Backup type: '+type,'Entries: '+countBackupEntries(d),'Your datapoints: '+countBackupUserDatapoints(d),'Community datapoints: '+countBackupCommunityDatapoints(d),'Saved bank requirements: '+countBackupReqs(d),'Offer history versions: '+countBackupOfferHistory(d),'Saved phone entries: '+countBackupPhones(d),'Profile events: '+countBackupProfileEvents(d),backupIntegritySummary(d)].join('\\n')
}


function normalizeBackupStorageSnapshot(d){
  const source=(d&&typeof d==='object')?(d.storageSnapshot||d.localStorage||d.storage||null):null;
  const out={};
  if(!backupObject(source))return out;
  Object.entries(source).forEach(([key,val])=>{
    if(!getBackupStorageKeys().includes(key))return;
    out[key]=typeof val==='string'?parseBackupStorageValue(val):val;
  });
  return out;
}
function backupArrayFromStorage(d,key){
  const snap=normalizeBackupStorageSnapshot(d);
  const v=snap[key];
  if(Array.isArray(v))return v;
  if(typeof v==='string'){try{const p=JSON.parse(v);return Array.isArray(p)?p:[]}catch{}}
  return [];
}
function backupObjectFromStorage(d,key){
  const snap=normalizeBackupStorageSnapshot(d);
  const v=snap[key];
  if(v&&typeof v==='object'&&!Array.isArray(v))return v;
  if(typeof v==='string'){try{const p=JSON.parse(v);return p&&typeof p==='object'&&!Array.isArray(p)?p:{}}catch{}}
  return {};
}
function backupObject(value){return !!value&&typeof value==='object'&&!Array.isArray(value)}
function backupInvalid(message){throw Object.assign(Error(message),{code:'BACKUP_INVALID'})}
function backupEqual(a,b){
  if(a===b)return true;
  if(Array.isArray(a)||Array.isArray(b))return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((x,i)=>backupEqual(x,b[i]));
  if(!backupObject(a)||!backupObject(b))return false;
  const keys=Object.keys(a);
  return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&backupEqual(a[k],b[k]));
}
function validateBackupStorageShapes(snapshot){
  if(!backupObject(snapshot))backupInvalid('Backup storage snapshot is invalid.');
  const arrays=new Set([SK,DD_KEY,DP_USER_KEY,COMMUNITY_DP_KEY,PROFILE_EVT_KEY,ANALYZER_TRAINING_KEY,ANALYZER_RULES_KEY]);
  const objects=new Set([REQ_KEY,OFFER_HIST_KEY,TC_ARCHIVE_KEY,ANALYZER_MEMORY_KEY,'bt_hosting_usage_settings_v1','bt_tc_entry_sources_v3']);
  // Retired timers and credit-card history have had multiple structured shapes;
  // they remain opaque preserved data rather than newly interpreted records.
  const opaque=new Set([TK,'bt_credit_cards_v1']);
  for(const [key,value] of Object.entries(snapshot)){
    if(!getBackupStorageKeys().includes(key))continue;
    let valid=true;
    if(arrays.has(key))valid=Array.isArray(value)&&value.every(backupObject);
    else if(objects.has(key))valid=backupObject(value);
    else if(opaque.has(key))valid=Array.isArray(value)||backupObject(value);
    else if(key===PHONE_KEY)valid=Array.isArray(value)&&value.every(row=>backupObject(row)||(Array.isArray(row)&&row.length>0&&typeof row[0]==='string'));
    else if(key===BK_KEY||key===COMMUNITY_DP_SEED_KEY)valid=typeof value==='string';
    if(valid&&key===SK)valid=value.every(row=>savedAccountCycles(row).every(c=>bonusPaymentLedgerValid(c)&&lifecycleReviewValid(c)));
    if(valid&&key===REQ_KEY)valid=Object.values(value).every(backupObject);
    if(valid&&key===OFFER_HIST_KEY)valid=Object.values(value).every(rows=>Array.isArray(rows)&&rows.every(backupObject));
    if(valid&&key===TC_ARCHIVE_KEY)valid=Object.values(value).every(bucket=>backupObject(bucket)&&(bucket.current==null||backupObject(bucket.current)&&bonusPaymentLedgerValid(bucket.current)&&lifecycleReviewValid(bucket.current))&&(bucket.versions===undefined||Array.isArray(bucket.versions)&&bucket.versions.every(row=>backupObject(row)&&bonusPaymentLedgerValid(row)&&lifecycleReviewValid(row))));
    if(valid&&key==='bt_tc_entry_sources_v3')valid=Object.values(value).every(backupObject);
    if(!valid)backupInvalid('Backup has invalid saved '+(({
      [SK]:'account records',[DD_KEY]:'direct-deposit methods',[DP_USER_KEY]:'personal datapoints',[COMMUNITY_DP_KEY]:'community datapoints',
      [PROFILE_EVT_KEY]:'activity history',[REQ_KEY]:'bank requirements',[OFFER_HIST_KEY]:'offer history',[TC_ARCHIVE_KEY]:'terms archive',
      [PHONE_KEY]:'phone book',[ANALYZER_TRAINING_KEY]:'analyzer examples',[ANALYZER_RULES_KEY]:'analyzer rules',
      'bt_tc_entry_sources_v3':'source documents'
    })[key]||'backup data')+'.');
  }
}
function isFullPortableBackup(d){
  return backupObject(d)&&(d.backupType==='full-fidelity-portable'||d.manifest?.includesStorageSnapshot===true||/^v(?:10-no-profile|11-backup-restore-hardened|12-backup-integrity)$/.test(String(d.schemaVersion||'')));
}
function backupAccountCopiesMatch(saved,copy){
  if(!Array.isArray(saved)||!Array.isArray(copy)||saved.length!==copy.length)return false;
  const byId=new Map(copy.map(row=>[row?.id,row]));
  return byId.size===copy.length&&saved.every(row=>backupEqual(row,byId.get(row.id)));
}
function legacyBackupText(value){return String(value||'').trim()}
function legacyBackupRowsMatch(raw,copy,kind,asOf){
  if(!Array.isArray(raw)||!Array.isArray(copy)||!copy.every(backupObject))return false;
  const text=legacyBackupText;
  const clean=raw.filter(x=>kind==='profile'?text(x.bank)&&text(x.type):text(x.bank)&&text(x.method||(kind==='community'?'':x.text)));
  if(clean.length!==copy.length)return false;
  // Normalization in v10/v11 was a presentation projection. Compare factual
  // fields without materializing random IDs, today dates, or inferred
  // confirmations. New v12 requires exact structural copies instead.
  return clean.every((x,i)=>{
    const y=copy[i],has=(key)=>Object.hasOwn(y,key);
    if(text(x.bank)!==text(y.bank)||(x.id&&String(x.id)!==String(y.id||'')))return false;
    if(kind==='profile'){
      return ['entryId','type','date','label'].every(k=>text(x[k])===text(y[k]))&&(!x.createdAt||String(x.createdAt)===String(y.createdAt||''));
    }
    if(text(x.method||x.text)!==text(y.method||y.text))return false;
    if(kind==='community'){
      if(text(x.result||x.note)!==text(y.result||y.note)||text(x.link)!==text(y.link))return false;
      for(const k of ['product','accountType','reportedAt','eventDate','threadDate','checkedAt','sourceName','evidenceKind','dateLabel'])if(has(k)&&text(x[k])!==text(y[k]))return false;
    }else {
      if(text(x.note||x.notes)!==text(y.note||y.notes)||text(x.entryId)!==text(y.entryId))return false;
      const created=x.createdAt||x.date,updated=x.updatedAt||created,last=x.lastConfirmedAt||x.date||created;
      if(kind==='dd'){
        if((last||updated)&&String(last||updated)!==String(y.date||''))return false;
        if(has('bonus')&&Number(y.bonus)!==0)return false;
      }else {
        for(const [key,value] of [['createdAt',created],['updatedAt',updated],['lastConfirmedAt',last]])if(value&&String(value)!==String(y[key]||''))return false;
      }
      for(const k of ['eventDate','cycleOpened','confirmedAt'])if(has(k)&&dpValidDate(x[k])!==dpValidDate(y[k]))return false;
      if(has('accountType')&&(['personal','business'].includes(x.accountType)?x.accountType:'')!==text(y.accountType))return false;
      if(has('product')&&String(x.product||'')!==String(y.product||''))return false;
      if(has('confirmedByUser')){
        const event=dpValidDate(x.eventDate),applicable=x.confirmedByUser===true&&['worked','failed','mixed'].includes(x.outcome)&&!!event;
        const boundary=applicable&&Math.abs(dB(event,asOf))<=1;
        if(typeof y.confirmedByUser!=='boolean'||(!boundary&&y.confirmedByUser!==(applicable&&event<=asOf)))return false;
      }
    }
    if(has('outcome')){
      const outcomes=kind==='community'?['worked','failed','mixed','pending','unknown']:['worked','failed','pending','mixed'];
      if((outcomes.includes(x.outcome)?x.outcome:'unknown')!==y.outcome)return false;
    }
    // Current normalized views spread unknown saved fields; older versions
    // omitted them. A field present in both copies must never contradict.
    const normalized=new Set(['id','bank','method','text','note','notes','entryId','result','link','createdAt','updatedAt','lastConfirmedAt','date','source','outcome','confirmedByUser','eventDate','cycleOpened','confirmedAt','accountType','product','reportedAt','threadDate','checkedAt','sourceName','evidenceKind','dateLabel']);
    if(kind==='dd')normalized.add('bonus');
    return Object.keys(x).every(k=>normalized.has(k)||!has(k)||backupEqual(x[k],y[k]));
  });
}
function verifyLegacyFullCopies(d,snapshot){
  const copies=backupCopiesFromSnapshot(snapshot),manifest=d.manifest;
  const need=(field,flag)=>Object.hasOwn(d,field)||manifest?.[flag]===true;
  const asOf=archiveDateValid(String(d.exportedAt||'').slice(0,10))?String(d.exportedAt).slice(0,10):td();
  const fail=()=>backupInvalid('Backup logical copies do not match. Choose a consistent full backup.');
  if(['userDatapoints','ddMethods','communityDatapoints','bankReqs','phoneBook'].some(key=>!Object.hasOwn(d,key)))fail();
  if(need('userDatapoints','includesUserDatapoints')&&!backupEqual(d.userDatapoints,copies.userDatapoints)&&!legacyBackupRowsMatch(copies.userDatapoints,d.userDatapoints,'user',asOf))fail();
  if(Object.hasOwn(d,'ddMethods')&&!backupEqual(d.ddMethods,copies.ddMethods)&&!legacyBackupRowsMatch(copies.userDatapoints,d.ddMethods,'dd',asOf))fail();
  if(need('communityDatapoints','includesCommunityDatapoints')&&!backupEqual(d.communityDatapoints,copies.communityDatapoints)&&!legacyBackupRowsMatch(copies.communityDatapoints,d.communityDatapoints,'community',asOf))fail();
  if(need('phoneBook','includesPhoneBook')){
    if(!Array.isArray(d.phoneBook)||!d.phoneBook.every(row=>backupObject(row)||(Array.isArray(row)&&row.length>0))||!backupEqual(copies.phoneBook.map(normalizePhoneRow).filter(x=>x.bank),d.phoneBook.map(normalizePhoneRow).filter(x=>x.bank)))fail();
  }
  for(const [field,flag] of [['bankReqs','includesSavedRequirements'],['offerHistory','includesOfferHistory'],['termsArchive','includesTermsArchive']])if(need(field,flag)&&!backupEqual(copies[field],d[field]))fail();
  if(need('profileEvents','includesProfileEvents')){
    // The retired v11 UI intentionally returned [] while retaining the raw
    // activity key. Preserve that raw history; never re-enable the UI.
    if(!Array.isArray(d.profileEvents)||(!backupEqual(d.profileEvents,copies.profileEvents)&&d.profileEvents.length!==0&&!legacyBackupRowsMatch(copies.profileEvents,d.profileEvents,'profile',asOf)))fail();
  }
}
function validateFullPortableBackup(d){
  if(!backupObject(d)||d.backupType!=='full-fidelity-portable'||!backupObject(d.manifest)||!backupObject(d.storageSnapshot))backupInvalid('Full backup manifest or storage snapshot is missing.');
  const version=String(d.schemaVersion||'');
  if(version==='v10-no-profile'&&d.manifest.includesStorageSnapshot===undefined){
    // v10 exported the manifest key list but not the inclusion flag.
  }else if(d.manifest.includesStorageSnapshot!==true)backupInvalid('Full backup storage manifest is incomplete.');
  const declared=d.manifest.storageKeys,actual=Object.keys(d.storageSnapshot);
  if(!Array.isArray(declared)||declared.some(k=>typeof k!=='string'||!k)||new Set(declared).size!==declared.length||declared.length!==actual.length||actual.some(k=>!declared.includes(k))||!declared.includes(SK))
    backupInvalid('Full backup manifest does not match its saved storage keys.');
  // Compare the raw manifest first, including retired/unknown historical keys.
  // Only the explicit allowlist is decoded and restored, never credentials,
  // private tax profiles, unknown keys, or arbitrary localStorage properties.
  const snapshot=normalizeBackupStorageSnapshot(d),saved=snapshot[SK];
  validateBackupStorageShapes(snapshot);
  if(!Array.isArray(saved)||!Array.isArray(d.entries))backupInvalid('Full backup account records are missing.');
  const ids=new Set();
  for(const e of saved){
    if(!backupObject(e)||typeof e.bank!=='string'||!e.bank.trim()||typeof e.id!=='string'||!e.id.trim()||ids.has(e.id))backupInvalid('Full backup contains invalid or duplicate account identities.');
    ids.add(e.id);
  }
  if(!backupAccountCopiesMatch(saved,d.entries))backupInvalid('Backup account copies do not match. Choose a consistent full backup.');
  if(version==='v12-backup-integrity'){
    const copies=backupCopiesFromSnapshot(snapshot);
    if(Object.keys(copies).some(key=>!backupEqual(copies[key],d[key])))backupInvalid('Backup logical copies do not match. Choose a consistent full backup.');
  }else verifyLegacyFullCopies(d,snapshot);
  for(const [field,copy] of [['entryCount','entries'],['userDatapointCount','userDatapoints'],['communityDatapointCount','communityDatapoints'],['phoneCount','phoneBook'],['profileEventCount','profileEvents']]){
    if(Object.hasOwn(d,field)&&(!Array.isArray(d[copy])||d[field]!==d[copy].length))backupInvalid('Backup record counts do not match its saved data.');
  }
  if(Object.hasOwn(d,'requirementCount')&&(!backupObject(d.bankReqs)||d.requirementCount!==Object.keys(d.bankReqs).length))backupInvalid('Backup requirement count does not match its saved data.');
  if(Object.hasOwn(d,'offerHistoryCount')&&(!backupObject(d.offerHistory)||d.offerHistoryCount!==countBackupOfferHistory(d)))backupInvalid('Backup offer history count does not match its saved data.');
  return snapshot;
}
function validateLegacyPortableInput(d){
  if(!backupObject(d)||!Array.isArray(d.entries)||d.entries.some(x=>!backupObject(x)||typeof x.bank!=='string'||!x.bank.trim()))backupInvalid('Backup contains invalid account records.');
  for(const key of ['storageSnapshot','localStorage','storage'])if(Object.hasOwn(d,key)&&!backupObject(d[key]))backupInvalid('Backup storage snapshot is invalid.');
  validateBackupStorageShapes(normalizeBackupStorageSnapshot(d));
  const listed={userDatapoints:DP_USER_KEY,ddMethods:DD_KEY,communityDatapoints:COMMUNITY_DP_KEY,bankReqs:REQ_KEY,phoneBook:PHONE_KEY,profileEvents:PROFILE_EVT_KEY,offerHistory:OFFER_HIST_KEY,termsArchive:TC_ARCHIVE_KEY};
  validateBackupStorageShapes(Object.fromEntries(Object.entries(listed).filter(([key])=>Object.hasOwn(d,key)).map(([key,storageKey])=>[storageKey,d[key]])));
}
function normalizePortableBackupInput(d){
  if(!backupObject(d))backupInvalid('Invalid backup file.');
  for(const key of ['storageSnapshot','localStorage','storage'])if(Object.hasOwn(d,key)&&!backupObject(d[key]))backupInvalid('Backup storage snapshot is invalid.');
  if(Array.isArray(d.entries))return d;
  const snapshot=normalizeBackupStorageSnapshot(d);
  if(Array.isArray(snapshot[SK])){
    return{
      app:d.app||'Bank Bonus Tracker',
      appVersion:d.appVersion||d.version||'legacy',
      backupType:d.backupType||d.backupVersion||'legacy-full-storage',
      schemaVersion:d.schemaVersion||'legacy-storage',
      exportedAt:d.exportedAt||d.createdAt||'',
      prefs:d.prefs||{},
      entries:snapshot[SK]||[],
      userDatapoints:snapshot[DP_USER_KEY]||snapshot[DD_KEY]||[],
      ddMethods:snapshot[DD_KEY]||[],
      communityDatapoints:snapshot[COMMUNITY_DP_KEY]||[],
      bankReqs:snapshot[REQ_KEY]||{},
      phoneBook:snapshot[PHONE_KEY]||[],
      profileEvents:snapshot[PROFILE_EVT_KEY]||[],
      offerHistory:snapshot[OFFER_HIST_KEY]||{},
      termsArchive:snapshot[TC_ARCHIVE_KEY]||{},
      storageSnapshot:snapshot,
      legacySource:true
    };
  }
  throw new Error('Backup file is missing entries.');
}
function normalizedRestoreProfileEvents(rows){
  return (rows||[]).map(x=>({id:String(x?.id||('evt_'+Math.random().toString(36).slice(2,8))),bank:String(x?.bank||'').trim(),entryId:String(x?.entryId||''),type:String(x?.type||'').trim(),date:String(x?.date||''),label:String(x?.label||'').trim(),createdAt:String(x?.createdAt||td())})).filter(x=>x.bank&&x.type)
}
function stagePortableRestore(d){
  // Complete app-generated files restore saved values, not legacy defaults.
  // Recognize full files before normalization, so a damaged manifest cannot
  // send them through the permissive legacy conversion path.
  if(isFullPortableBackup(d)){
    const snapshot=validateFullPortableBackup(d),saved=snapshot[SK];
    const writes=Object.fromEntries(getBackupStorageKeys().map(key=>[key,null]));
    Object.entries(snapshot).forEach(([key,value])=>{writes[key]=storageValueForRestore(value)});
    writes[BK_KEY]=td();writes.bt_last_restore=new Date().toISOString();
    const nowYear=new Date().getFullYear();
    return{source:d,entries:deepCopy(saved),writes,prefs:{
      dashYear:Number.isFinite(Number(d.prefs?.dashYear))?Number(d.prefs.dashYear):nowYear,
      taxYear:Number.isFinite(Number(d.prefs?.taxYear))?Number(d.prefs.taxYear):nowYear
    },idRepairs:0};
  }
  d=normalizePortableBackupInput(d);
  validateLegacyPortableInput(d);
  const restoredEntries=Array.isArray(d.entries)?d.entries:(Array.isArray(d?.storageSnapshot?.[SK])?d.storageSnapshot[SK]:null);
  if(!Array.isArray(restoredEntries))throw new Error('Backup file is missing entries.');
  const cleaned=restoredEntries.map(normalizeRestoredEntry).filter(e=>e.bank);
  const repaired=repairEntryIds(cleaned);
  const stagedEntries=sortE(normalizeLifecycleEntries(repaired.items));

  const userSource=Array.isArray(d.userDatapoints)?d.userDatapoints:(Array.isArray(d.ddMethods)?d.ddMethods:backupArrayFromStorage(d,DP_USER_KEY));
  const userPoints=(userSource||[]).map(normalizeUserDatapoint).filter(x=>x.bank&&x.method);
  const ddMethods=userPoints.map(x=>({id:x.id,bank:x.bank,method:x.method,bonus:0,date:x.lastConfirmedAt||x.updatedAt||x.createdAt,note:x.note||'',entryId:x.entryId||''}));
  const communityRows=(Array.isArray(d.communityDatapoints)?d.communityDatapoints:backupArrayFromStorage(d,COMMUNITY_DP_KEY)).map(normalizeCommunityDatapoint).filter(x=>x.bank&&x.method);
  const reqRows=d.bankReqs&&typeof d.bankReqs==='object'&&!Array.isArray(d.bankReqs)?d.bankReqs:backupObjectFromStorage(d,REQ_KEY);
  const phoneRows=(Array.isArray(d.phoneBook)?d.phoneBook:backupArrayFromStorage(d,PHONE_KEY)).map(normalizePhoneRow).filter(r=>r.bank);
  const profileRows=normalizedRestoreProfileEvents(Array.isArray(d.profileEvents)?d.profileEvents:backupArrayFromStorage(d,PROFILE_EVT_KEY));
  const offerRows=d.offerHistory&&typeof d.offerHistory==='object'&&!Array.isArray(d.offerHistory)?d.offerHistory:backupObjectFromStorage(d,OFFER_HIST_KEY);
  const termsRows=d.termsArchive&&typeof d.termsArchive==='object'&&!Array.isArray(d.termsArchive)?d.termsArchive:backupObjectFromStorage(d,TC_ARCHIVE_KEY);

  const writes={};
  const snap=normalizeBackupStorageSnapshot(d);
  Object.entries(snap).forEach(([key,val])=>{if(getBackupStorageKeys().includes(key))writes[key]=storageValueForRestore(val)});
  writes[SK]=JSON.stringify(stagedEntries);
  writes[DP_USER_KEY]=JSON.stringify(userPoints);
  writes[DD_KEY]=JSON.stringify(ddMethods);
  writes[COMMUNITY_DP_KEY]=JSON.stringify(communityRows);
  writes[COMMUNITY_DP_SEED_KEY]='doc_v2';
  writes[REQ_KEY]=JSON.stringify(reqRows||{});
  writes[PHONE_KEY]=JSON.stringify(phoneRows);
  writes[PROFILE_EVT_KEY]=JSON.stringify(profileRows);
  writes[OFFER_HIST_KEY]=JSON.stringify(offerRows||{});
  writes[TC_ARCHIVE_KEY]=JSON.stringify(termsRows||{});
  writes[BK_KEY]=td();
  writes.bt_last_restore=new Date().toISOString();

  const nowYear=new Date().getFullYear();
  return{
    source:d,
    entries:stagedEntries,
    writes,
    prefs:{
      dashYear:d.prefs&&Number.isFinite(parseInt(d.prefs.dashYear,10))?parseInt(d.prefs.dashYear,10):nowYear,
      taxYear:d.prefs&&Number.isFinite(parseInt(d.prefs.taxYear,10))?parseInt(d.prefs.taxYear,10):nowYear
    },
    idRepairs:repaired.changed||0
  }
}
function commitPortableRestorePlan(plan){
  if(!plan||!plan.writes)throw new Error('Restore plan is missing.');
  if(!window.BTPersistence||typeof window.BTPersistence.commit!=='function')throw new Error('Persistence transaction core is unavailable.');
  return window.BTPersistence.commit(localStorage,plan.writes)
}
function applyPortableRestore(d){
  const plan=stagePortableRestore(d);
  const previousEntries=entries;
  const previousDashYear=dashYear,previousTaxYear=taxYear;
  let tx=null;
  try{
    tx=commitPortableRestorePlan(plan);
    entries=plan.entries;
    dashYear=plan.prefs.dashYear;
    taxYear=plan.prefs.taxYear;
  }catch(err){
    entries=previousEntries;
    dashYear=previousDashYear;
    taxYear=previousTaxYear;
    console.error('Bank Bonus Tracker restore failed and was rolled back',err);
    throw err;
  }
  clearLifecycleUndo();
  const restoredCopies=backupCopiesFromSnapshot(Object.fromEntries(Object.entries(plan.writes).filter(([key,value])=>value!==null&&getBackupStorageKeys().includes(key)).map(([key,value])=>[key,parseBackupStorageValue(value)])));
  cfm={
    title:'Restore Complete',msg:`${entries.length} entries restored.\n${restoredCopies.userDatapoints.length} datapoints restored.\n${restoredCopies.profileEvents.length} profile events restored.\n${backupIntegritySummary(restoredCopies)}\n\nAll restore writes were verified before the tracker switched to this backup.`,green:true,action:()=>{
      cfm=null;
      R()
    }

  };
  R();
  return{ok:true,transaction:tx,idRepairs:plan.idRepairs}
}
try{Object.assign(window,{stagePortableRestore,commitPortableRestorePlan})}catch{}

async function restoreFromObject(obj){
  stagePortableRestore(obj);
  const ok=await window.btConfirmDialog(`Restore this full backup?\n\n${describeBackupPayload(obj)}\n\nA safety backup of the current device data will be exported first.`,{title:'Restore Backup',kicker:'Data safety',confirmLabel:'Restore Backup',danger:true});
  if(!ok)return false;
  try{
    await window.btCloudBeforeDestructive?.('pre-restore');
    await exportBackup(false,buildPortableBackupPayload(),'BankBonusTracker_PreRestore_'+backupTimestamp()+'.json');
  }catch(err){
    alert('Restore stopped. '+(err.message||'The safety backup could not be completed.')+' Your existing data was not replaced.');
    return false;
  }
  return applyPortableRestore(obj)
}

function importBackup(){
  const inp=document.createElement('input');
  inp.type='file';
  inp.accept='.json';
  inp.onchange=function(ev){
    const f=ev.target.files&&ev.target.files[0];
    if(!f)return;
    if(Number.isFinite(f.size)&&f.size>20*1024*1024){alert('Backup file is too large. Existing data was not changed.');return;}
    const reader=new FileReader();
    reader.onload=async function(e){
      try{
        const data=JSON.parse(e.target.result);
        await restoreFromObject(data)
      }
      catch(err){
        const msg=String(err&&err.message||err||'');
        if(err?.code==='BACKUP_INVALID')alert(msg+' Existing data was not changed.');
        else if(/transaction|rollback|persistence|write verification/i.test(msg))alert('Restore failed safely. The app could not verify every storage write, so the previous device data was restored. No partial restore was kept.');
        else alert('Invalid or unsupported backup file. Existing data was not changed.')
      }
      
    };
    reader.onerror=()=>alert('Backup file could not be read. Existing data was not changed.');
    reader.readAsText(f)
  };
  inp.click()
}

function csvCell(value){
  let s=String(value??'');
  if(/^[\u0000-\u0020]*[=+\-@]/.test(s))s="'"+s;
  return '"'+s.replace(/"/g,'""')+'"'
}
function csvRow(values){return values.map(csvCell).join(',')}
function buildTaxCSV(yr){
  if(entries.flatMap(savedAccountCycles).some(e=>!bonusPaymentLedgerValid(e)))throw Error('Tax export stopped: saved payment history needs review.');
  const yrE=taxEntriesForYear(yr),rows=[csvRow(['Bank','Bonus','Received','Opened','Closed','Data Point','Account ID','Record source'])];
  yrE.forEach(e=>rows.push(csvRow([e.bank,e.bonus,fD(e.bonusRecd),fD(e.opened),e.closed?fD(e.closed):'',e.dataPoint||'',e.id||e._taxParentId||'',(e._taxPriorCycle?'Prior cycle':'Current account')+(e._taxPaymentId?' · payment component':'')])));
  rows.push('',csvRow(['Total',yrE.reduce((sum,e)=>sum+(e.bonus||0),0),'','','','','','']));
  return rows.join('\r\n')+'\r\n'
}
function exportCSV(yr){try{const csv=buildTaxCSV(yr),blob=new Blob([csv],{type:'text/csv;charset=utf-8'});downloadBlob(blob,'BonusTracker_'+yr+'.csv')}catch(error){alert(error.message||'Tax export stopped. Review actual receipts.');return false}}
function promptExportYear(){const raw=window.prompt('Enter the year you want to export:', String(taxYear||new Date().getFullYear()));if(raw===null)return;const yr=parseInt(String(raw).trim(),10);if(!Number.isFinite(yr)||yr<1900||yr>2100){alert('Please enter a valid 4-digit year.');return}exportCSV(yr)}
function loadFeed(){feedLoading=true;R();fetch('https://api.allorigins.win/get?url='+encodeURIComponent('https://www.doctorofcredit.com/category/bank-account-bonuses/feed/')).then(r=>r.json()).then(d=>{const p=new DOMParser(),x=p.parseFromString(d.contents,'text/xml'),items=x.querySelectorAll('item');feedItems=[];items.forEach((it,i)=>{if(i>=12)return;feedItems.push({title:it.querySelector('title')?.textContent||'',link:it.querySelector('link')?.textContent||'',date:it.querySelector('pubDate')?.textContent||''})});feedLoading=false;R()}).catch(()=>{feedItems=null;feedLoading=false;R()})}
entries=sortE(entries); // First visible render is owned by BT360 at the end of the script bundle.

/* === Consolidated core module: Core UI stability (moved into app.js in v3.3.36) === */
/*
 * filename: scripts/ui-stability-module.js
 * version: 3.3.16
 * consolidated-purpose: Safari crash-safe UI module and v3-aware smoke check.
 * last-touched: 2026-05-02
 */
(function(){
  const VER = '3.3.16';

  function entriesReady(){
    try { return Array.isArray(entries); } catch { return Array.isArray(window.entries); }
  }

  window.btSmokeCheck = function(){
    return {
      version: VER,
      appRoot: !!document.getElementById('app'),
      storageReady: typeof sv === 'function' && typeof SK !== 'undefined',
      entriesReady: entriesReady(),
      renderReady: typeof R === 'function',
      analyzerEngineReady: typeof tcV3Analyze === 'function' || typeof tcStrictAnalyze === 'function',
      analyzerProReady: typeof tcOpenPro === 'function' && typeof tcRunPro === 'function' && typeof tcApplyPro === 'function',
      analyzerTimerReady: typeof tcCreateTimers === 'function' || typeof tcV3CreateTimers === 'function',
      analyzerSourceReady: typeof tcV3ResolveSource === 'function' && typeof tcV3SaveSourceForCurrentEntry === 'function',
      bankActionsReady: typeof openBankActions === 'function' && typeof runBankAction === 'function',
      timerModalReady: typeof openTimerEditor === 'function' && typeof saveTimerEditor === 'function'
    };
  };

  if (!document.getElementById('ui_stability_module_style')) {
    const st = document.createElement('style');
    st.id = 'ui_stability_module_style';
    st.textContent = `
      .tca-box .tm-pill{min-width:8px!important;width:8px!important;height:8px!important;padding:0!important;border-radius:999px!important;font-size:0!important;overflow:hidden!important;vertical-align:middle!important;margin-left:4px!important;display:inline-block!important}
      .tca-box .tm-pill::before{content:'';display:block;width:8px;height:8px;border-radius:999px}.tca-box .tm-pill.green::before{background:#10B981}.tca-box .tm-pill.amber::before{background:#F59E0B}.tca-box .tm-pill.red::before{background:#EF4444}
      .tcr-bg{align-items:flex-end!important;overflow:hidden!important}
      .tcr-sheet{max-height:calc(100dvh - max(env(safe-area-inset-top,0px),8px))!important;overflow-y:auto!important;-webkit-overflow-scrolling:touch!important;contain:paint!important;transform:translateZ(0)!important}
      .tcr-actions{position:static!important;display:flex!important;gap:10px!important;margin:16px 0 8px!important;padding:0 0 calc(10px + env(safe-area-inset-bottom,0px))!important;background:transparent!important;box-shadow:none!important;z-index:auto!important}
      .tcr-actions button{min-height:56px!important;border-radius:16px!important;flex:1!important}
      @media(max-width:700px){
        .tcr-sheet{max-width:100%!important;border-radius:22px 22px 0 0!important;padding:9px 12px calc(18px + env(safe-area-inset-bottom,0px))!important}
        .tcr-grid{grid-template-columns:1fr!important;gap:8px!important}
        .tcr-summary{grid-template-columns:1fr 1fr!important;gap:7px!important}
        .tcr-field,.tcr-field.wide{grid-column:1/-1!important;margin-bottom:9px!important}
        .tcr-field input,.tcr-field textarea,.tcr-field select{font-size:16px!important;min-height:52px!important;line-height:1.35!important;white-space:normal!important;text-overflow:clip!important;overflow:visible!important}
        .tcr-field textarea{min-height:132px!important;max-height:220px!important;overflow-y:auto!important;resize:none!important}
        .tcr-section{border-radius:18px!important;padding:12px!important;margin:10px 0!important}
        .tcr-hero{border-radius:20px!important;padding:13px!important}
        .tcr-hero h3{font-size:18px!important}
        .tcr-hero p{font-size:11px!important}
        .tcr-chip b{font-size:12px!important}
      }
    `;
    document.head.appendChild(st);
  }
})();
/* === End consolidated core module: Core UI stability === */

/* === Consolidated core module: Reviewed-entry field polish (moved into app.js in v3.3.36) === */
/*
 * filename: scripts/field-polish-module.js
 * version: 2.7.9
 * consolidated-purpose: Rename promo date label to Promo Expiration / Open-by Date with crash-safe one-time polish.
 * last-touched: unknown
 */
(function(){
  const VER = '2.7.9';
  const qsa = (sel, root=document) => Array.from(root.querySelectorAll(sel));
  const clean = v => String(v || '').replace(/\s+/g, ' ').trim();
  const money = n => '$' + Number(n || 0).toLocaleString();
  const num = v => {
    const m = String(v || '').replace(/[$,\s]/g,'').match(/-?\d+(?:\.\d+)?/);
    const n = m ? parseFloat(m[0]) : 0;
    return Number.isFinite(n) ? n : 0;
  };

  function addDaysIso(start, days){
    try { if (typeof timerDueFromStart === 'function') return timerDueFromStart(start, days); } catch {}
    try { if (typeof addD === 'function') return addD(start, days); } catch {}
    const d = new Date(String(start) + 'T00:00:00');
    d.setDate(d.getDate() + (parseInt(days,10) || 0));
    return d.toISOString().split('T')[0];
  }
  function payoutDaysFromText(txt){
    txt = String(txt || '');
    if(/within\s+15|fifteen/i.test(txt)) return 15;
    if(/within\s+30|thirty|up to\s+30/i.test(txt)) return 30;
    if(/within\s+60|sixty/i.test(txt)) return 60;
    if(/120th day|day\s*120/i.test(txt)) return 120;
    return 0;
  }
  function timerIdLocal(){
    try { if (typeof timerId === 'function') return timerId(); } catch {}
    return 'tm_' + Math.random().toString(36).slice(2,8) + Date.now().toString(36).slice(-4);
  }
  function makeTimer(text, date, startDate='', daysRequired=0){
    const raw = { id:timerIdLocal(), text, startDate:startDate || '', daysRequired:Number(daysRequired || 0), date:date || '', done:false };
    try { return typeof normalizeTimer === 'function' ? normalizeTimer(raw) : raw; } catch { return raw; }
  }
  function getVal(id){ return document.getElementById(id)?.value || ''; }
  function getNum(id){ return num(getVal(id)); }
  function checked(id){ return !!document.getElementById(id)?.checked; }
  function rawTerms(){
    const values = qsa('textarea').map(a => a.value || '').filter(v => /bonus|qualifying|direct deposit|monthly service fee|monthly account fee|offer|promo|checking/i.test(v));
    values.sort((a,b)=>b.length-a.length);
    return values[0] || '';
  }
  function inferHoldDays(){
    const payout = clean(getVal('tcr_payout'));
    const explicit = parseInt(getVal('tcr_holddays'),10) || 0;
    if (explicit) return explicit;
    if (/120/.test(payout)) return 120;
    return 0;
  }
  function pretty(iso){
    if (!iso) return '';
    try { return typeof fD === 'function' ? fD(iso) : iso; } catch { return iso; }
  }
  function inferBank(raw){
    const text = String(raw || '');
    if (/Morgan Stanley Private Bank|E\*TRADE/i.test(text)) return 'Morgan Stanley Private Bank';
    if (/Wells Fargo/i.test(text)) return 'Wells Fargo';
    if (/U\.S\. Bank|US Bank/i.test(text)) return 'U.S. Bank';
    if (/Bank of America|BofA/i.test(text)) return 'Bank of America';
    if (/Capital One/i.test(text)) return 'Capital One';
    if (/Chase/i.test(text)) return 'Chase';
    if (/Citi(?:bank)?/i.test(text)) return 'Citibank';
    if (/PNC/i.test(text)) return 'PNC Bank';
    const m = text.match(/(?:from|with|by)\s+([A-Z][A-Za-z&.'’\- ]{2,80}?(?:Bank|Credit Union|Private Bank))/);
    return m ? clean(m[1]) : 'New Bank Bonus';
  }
  function newRecordId(bank){
    try { if (typeof genId === 'function') return genId(bank, new Set((entries || []).map(e => e.id))); } catch {}
    return 'BNK-P-' + Date.now().toString().slice(-6);
  }
  function textPlan(){
    const lines = [];
    const promo = clean(getVal('tcr_promo'));
    const fundedDays = parseInt(getVal('tcr_funded_days'), 10) || 0;
    const count = parseInt(getVal('tcr_dd_count'), 10) || 0;
    const reqMoney = getNum('tcr_req_money');
    const reqDays = parseInt(getVal('tcr_req_days'), 10) || 0;
    const payout = clean(getVal('tcr_payout'));
    lines.push(`1. Open one eligible account${promo ? ` using promo code ${promo}` : ''}.`);
    if (fundedDays) lines.push(`${lines.length + 1}. Fund the account within ${fundedDays} days to keep it open.`);
    lines.push(`${lines.length + 1}. Receive ${count ? `at least ${count} ` : ''}qualifying Direct Deposits${reqMoney ? ` of ${money(reqMoney)}+ each` : ''}${reqDays ? ` within ${reqDays} days of account opening` : ''}.`);
    lines.push(`${lines.length + 1}. Bonus payout: ${payout || 'review payout timing'}.`);
    lines.push(`${lines.length + 1}. Keep account open and in good standing until payout.`);
    return lines.join('\\n');
  }
  function buildTimers(){
    const timers = [];
    const opened = clean(getVal('tcr_opened'));
    const raw = rawTerms();
    let parsed = {};
    try { if (typeof tcStrictAnalyze === 'function') parsed = tcStrictAnalyze(raw); } catch {}
    if (checked('tcr_timer_promo') && parsed.openBy) timers.push(makeTimer('Promo expiration / open-by deadline', parsed.openBy));
    const reqDays = parseInt(getVal('tcr_req_days'), 10) || 0;
    const fundedDays = parseInt(getVal('tcr_funded_days'), 10) || 0;
    const holdDays = inferHoldDays();
    if (checked('tcr_timer_fund') && fundedDays) timers.push(makeTimer('Deposit new money / funding deadline', opened ? addDaysIso(opened, fundedDays) : '', opened, fundedDays));
    if (checked('tcr_timer_payout') && holdDays) timers.push(makeTimer('Maintain required balance / hold check', opened ? addDaysIso(opened, holdDays) : '', opened, holdDays));
    if (checked('tcr_timer_req') && reqDays) timers.push(makeTimer(parsed.requirementType==='transactions'?'Complete qualifying transactions':'Bonus requirement deadline', opened ? addDaysIso(opened, reqDays) : '', opened, reqDays));
    const payoutDays = payoutDaysFromText(clean(getVal('tcr_payout')));
    if (reqDays && payoutDays) timers.push(makeTimer('Bonus payout watch', opened ? addDaysIso(opened, reqDays + payoutDays) : '', opened, reqDays + payoutDays));
    if (reqDays && payoutDays) timers.push(makeTimer('Close review after payout', opened ? addDaysIso(opened, reqDays + payoutDays + 5) : '', opened, reqDays + payoutDays + 5));
    const seen = new Set();
    return timers.filter(t => { const k=(t.text||'').toLowerCase()+'|'+(t.daysRequired||'')+'|'+(t.date||''); if(seen.has(k))return false; seen.add(k); return true; });
  }

  function renamePromoDateLabel(){
    const sheet = document.querySelector('.tcr-sheet');
    if (!sheet || !sheet.textContent.includes('Review & Create Entry')) return;
    const openBy = document.getElementById('tcr_openby');
    const label = openBy?.closest('.tcr-field')?.querySelector('label');
    if (label) label.textContent = 'Promo Expiration / Open-by Date';
    qsa('.tcr-timer-row b', sheet).forEach(b => {
      if (/promo\/open-by deadline/i.test(b.textContent || '')) b.textContent = 'Promo expiration / open-by deadline';
    });
  }

  function ensureHiddenCompatFields(){
    const sheet = document.querySelector('.tcr-sheet');
    if (!sheet || !sheet.textContent.includes('Review & Create Entry')) return;
    renamePromoDateLabel();
    if (!document.getElementById('tcr_earlyfee')) sheet.insertAdjacentHTML('beforeend','<input id="tcr_earlyfee" type="hidden" value="0">');
    if (!document.getElementById('tcr_holddays')) {
      const payout = clean(getVal('tcr_payout'));
      const defaultHold = /120/.test(payout) ? 120 : '';
      sheet.insertAdjacentHTML('beforeend',`<input id="tcr_holddays" type="hidden" value="${defaultHold}">`);
    }
  }

  function createReviewedEntry(){
    const sheet = document.querySelector('.tcr-sheet');
    if (!sheet || !sheet.textContent.includes('Review & Create Entry')) return false;
    ensureHiddenCompatFields();
    const raw = rawTerms();
    let parsed = {};
    try { if (typeof tcStrictAnalyze === 'function') parsed = tcStrictAnalyze(raw); } catch {}
    const bank = clean(getVal('tcr_bank')) || parsed.bank || inferBank(raw);
    const bonus = getNum('tcr_bonus');
    if (!bank) { alert('Bank name is required.'); return true; }
    if (!bonus) { alert('Bonus amount is missing. Review before saving.'); return true; }

    const reqDays = parseInt(getVal('tcr_req_days'), 10) || 0;
    const holdDays = inferHoldDays();
    const earlyFee = getNum('tcr_earlyfee');
    const payout = clean(getVal('tcr_payout'));
    const notCounts = clean(getVal('tcr_not_counts'));
    const notesParts = ['Created from Terms review Pro Review Form. Review all fields before opening/applying.'];
    if (notCounts) notesParts.push('Does NOT count: ' + notCounts.replace(/\n/g, '; '));
    if (payout) notesParts.push('Payout: ' + payout);
    if (holdDays) notesParts.push('Hold until: ' + holdDays + ' days after opening before closing.');

    const fundedDays = parseInt(getVal('tcr_funded_days'), 10) || 0;
    const fundingAmount = getNum('tcr_funding_amount') || getNum('tcr_requirement_amount');
    const entry = {
      bank, accountType:normalizeAccountType(parsed.accountType)||inferAccountTypeForEntry({bank,analyzedTC:raw})||'personal', bonus, churn: parsed.prior ? 1 : '',
      opened: clean(getVal('tcr_opened')), bonusRecd: '', closed: '', dataPoint: clean(getVal('tcr_counts')),
      notes: notesParts.join('\\n'), reqDays, minHoldDays: holdDays, earlyCloseFee: earlyFee,
      fundedDays, fundingAmount, fundingAmountText: fundingAmount ? money(fundingAmount) : '', payoutTimingText: payout,
      feeChecked: false, customTimers: buildTimers(),
      monthlyFeeYNText: getNum('tcr_fee') ? `Yes — ${money(getNum('tcr_fee'))} monthly fee` : 'Not clearly stated in pasted T&C',
      promoCodeText: clean(getVal('tcr_promo')),
      avoidMonthlyFeeText: clean(getVal('tcr_waivers')),
      completeBonusText: clean(getVal('tcr_complete')) || textPlan(),
      earlyTerminationFeeText: earlyFee ? String(earlyFee) : '0',
      eligibilityText: clean(getVal('tcr_eligibility')),
      expirationDateText: clean(getVal('tcr_openby')) ? pretty(clean(getVal('tcr_openby'))) : '',
      requiredDaysText: reqDays ? String(reqDays) : ''
    };

    try {
      hydrateTimersFromOpened(entry);
      if (typeof handleDuplicateFlow === 'function' && handleDuplicateFlow(entry,'analyzer-review')) {
        document.getElementById('tc_review_overlay')?.remove();
        if (typeof R === 'function') R();
        setTimeout(() => alert('Matching bank found. Choose replace existing, edit existing, or create separate entry.'), 80);
        return true;
      }
      const next = typeof assignEntryIdForCreate === 'function' ? assignEntryIdForCreate({...entry,checklist:[],customTimers:normalizeTimerList(entry.customTimers||[])}) : {...entry,id:newRecordId(bank),checklist:[]};
      hydrateTimersFromOpened(next);
      const before = Array.isArray(entries) ? entries.map(e=>({...e})) : [];
      entries.unshift(next);
      entries = typeof sortE === 'function' ? sortE(entries) : entries;
      const savedOk = typeof saveEntriesStrict === 'function' ? saveEntriesStrict(entries) : (typeof sv === 'function' && typeof SK !== 'undefined' ? (sv(SK, entries), true) : true);
      if(!savedOk){ entries = before; return true; }
      if (typeof syncProfileEventsFromEntry === 'function') syncProfileEventsFromEntry(next);
      if (typeof refreshSavedReqFromEntry === 'function') refreshSavedReqFromEntry(next);
      if (typeof saveTermsArchiveForNewCycle === 'function') saveTermsArchiveForNewCycle(next,'reviewed-tc-new-cycle');
      document.getElementById('tc_review_overlay')?.remove();
      if (typeof R === 'function') R();
      setTimeout(() => alert('New entry created for ' + next.bank + (next.customTimers.length ? ` with ${next.customTimers.length} mini timer(s).` : '. Add Opened Date later to auto-create requirement timers.') + ' Review the entry before opening/applying.'), 80);
    } catch (err) {
      console.error('[field-polish-module]', err);
      alert('Could not create the entry. Refresh and try again.');
    }
    return true;
  }

  document.addEventListener('click', e => {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (/Create Entry \+ Timers/i.test(btn.textContent || '') && document.querySelector('.tcr-sheet')?.textContent.includes('Review & Create Entry')) {
      e.preventDefault(); e.stopImmediatePropagation(); createReviewedEntry(); return;
    }
    setTimeout(ensureHiddenCompatFields, 120);
    setTimeout(renamePromoDateLabel, 320);
  }, true);

  if (!document.getElementById('field_polish_module_style')) {
    const st = document.createElement('style');
    st.id = 'field_polish_module_style';
    st.textContent = `.app-version::after{content:' · Safe';opacity:.78}.manual-record-pill{display:inline-flex;align-items:center;gap:4px;margin:0 0 8px 2px;padding:6px 9px;border-radius:999px;background:#EEF2FF;color:#475569;font-size:10px;font-weight:900;letter-spacing:.5px}`;
    document.head.appendChild(st);
  }
})();
/* === End consolidated core module: Reviewed-entry field polish === */

/* === Consolidated core module: Action button safety and full backup helpers (moved into app.js in v3.3.36) === */
/*
 * filename: scripts/action-button-safety-fix.js
 * version: 3.3.2
 * consolidated-purpose: Stable action safety + full device-transfer backup/restore. No version badge control.
 * last-touched: unknown
 */
(function(){
  const VER='3.3.46';
  const BACKUP_KIND='bonus-tracker-full-device-backup';

  function addStyle(){
    let st=document.getElementById('bt_action_button_safety_style');
    if(!st){st=document.createElement('style');st.id='bt_action_button_safety_style';document.head.appendChild(st);}
    st.textContent=`button,[role="button"],a,input[type="button"],input[type="submit"]{touch-action:manipulation}`;
  }
  function cleanup(){
    const menu=document.getElementById('bt_tools_folder_menu');
    if(!menu||menu.hasAttribute('hidden')) document.getElementById('bt_tools_backdrop')?.remove();
  }
  function buttonInfo(){
    return Array.from(document.querySelectorAll('button,a,[role="button"],input[type="button"],input[type="submit"]')).map((el,i)=>{
      const r=el.getBoundingClientRect();
      const s=getComputedStyle(el);
      const text=(el.textContent||el.value||el.getAttribute('aria-label')||el.getAttribute('title')||'').trim().replace(/\s+/g,' ').slice(0,60);
      return {i,text,tag:el.tagName,id:el.id||'',class:String(el.className||''),visible:r.width>0&&r.height>0&&s.display!=='none'&&s.visibility!=='hidden',pointerEvents:s.pointerEvents,rect:{x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)}};
    }).filter(x=>x.visible);
  }

  function todayStamp(){const d=new Date();const p=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+'-'+p(d.getHours())+p(d.getMinutes());}
  function hashString(str){let h=2166136261;for(let i=0;i<str.length;i++){h^=str.charCodeAt(i);h+=(h<<1)+(h<<4)+(h<<7)+(h<<8)+(h<<24);}return (h>>>0).toString(16).padStart(8,'0');}
  function safeJson(v,d){try{return JSON.parse(v)}catch{return d}}
  function storageSnapshot(){
    // Compatibility health payload only: read exact allowlisted storage, not
    // the browser's arbitrary keys, session tokens, URL fragment, or tax profile.
    const raw=captureBackupStorage();
    validateBackupStorageShapes(Object.fromEntries(Object.entries(raw).map(([key,value])=>[key,parseBackupStorageValue(value)])));
    return raw;
  }
  function countFrom(storage,key){const parsed=safeJson(storage[key],null);if(Array.isArray(parsed))return parsed.length;if(parsed&&typeof parsed==='object')return Object.keys(parsed).length;return 0;}
  function makeBackupPayload(reason='manual'){
    const localStorageData=storageSnapshot();
    const summary={
      entries:countFrom(localStorageData,'bt_e_v4'),
      taxOrTimers:countFrom(localStorageData,'bt_t_v4'),
      datapoints:countFrom(localStorageData,'bt_user_datapoints_v1'),
      phoneContacts:countFrom(localStorageData,'bt_phone_book_v1'),
      profileEvents:countFrom(localStorageData,'bt_profile_events_v1'),
      totalStorageKeys:Object.keys(localStorageData).length
    };
    const payload={kind:BACKUP_KIND,backupVersion:'full-v1',app:'BonusTracker',appVersion:(window.BT_APP_VERSION||(typeof APP_VERSION!=='undefined'?APP_VERSION:VER)),createdAt:new Date().toISOString(),reason,summary,localStorage:localStorageData};
    payload.checksum=hashString(JSON.stringify(payload));
    return payload;
  }
  function downloadJson(obj,name){
    const blob=new Blob([JSON.stringify(obj,null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();
    setTimeout(()=>{URL.revokeObjectURL(url);a.remove();},1500);
  }
  function exportFullBackup(reason='manual'){
    if(typeof exportBackup!=='function')throw Error('Verified backup export is unavailable.');
    return exportBackup(true);
  }
  function chooseRestoreFile(){
    if(typeof importBackup!=='function')throw Error('Verified backup restore is unavailable.');
    return importBackup();
  }
  function buttonText(el){return (el.textContent||el.value||el.getAttribute('aria-label')||el.getAttribute('title')||'').trim().replace(/\s+/g,' ');}
  function hookBackupRestoreButtons(){
    if(window.__btFullBackupButtonsHooked)return;
    document.addEventListener('click',function(e){
      const btn=e.target?.closest?.('button,a,[role="button"],input[type="button"],input[type="submit"]');
      if(!btn||btn.closest?.('#bt_confirm_overlay,.cloud-overlay'))return;
      const txt=buttonText(btn).toLowerCase();
      if(txt==='backup'){e.preventDefault();e.stopImmediatePropagation();if(typeof requestBackupExport==='function')requestBackupExport();else exportFullBackup('manual-button');return;}
      if(txt==='restore'){e.preventDefault();e.stopImmediatePropagation();if(typeof importBackup==='function')importBackup();else chooseRestoreFile();return;}
    },true);
    window.__btFullBackupButtonsHooked=true;
  }
  function boot(){addStyle();cleanup();hookBackupRestoreButtons();}

  window.btActionButtonSafetyFixVersion=VER;
  window.btActionButtonHealthCheck=function(){cleanup();return {version:VER,buttons:buttonInfo(),tools:window.btToolsButtonHealthCheck?window.btToolsButtonHealthCheck():null,backup:window.btFullBackupHealthCheck?window.btFullBackupHealthCheck():null};};
  window.btFullBackupExport=(reason='manual')=>typeof exportBackup==='function'?exportBackup(true):exportFullBackup(reason);
  window.btFullBackupRestore=()=>typeof importBackup==='function'?importBackup():chooseRestoreFile();
  window.btFullBackupMakePayload=makeBackupPayload;
  window.btFullBackupHealthCheck=function(){const p=makeBackupPayload('health-check');return {version:VER,kind:BACKUP_KIND,summary:p.summary,checksum:p.checksum,keys:Object.keys(p.localStorage).length};};

  boot();
  if(typeof window.btRegisterPostRender==='function') window.btRegisterPostRender('action-button-safety',()=>{cleanup();hookBackupRestoreButtons();});
})();
/* === End consolidated core module: Action button safety and full backup helpers === */

/* Quick Add remains the native + button; T&C Archive is a bottom tab. */



/* === Consolidated core module: Tracker card bank actions renderer (moved into app.js in v3.3.36) === */
/*
 * filename: scripts/tracker-card-source-actions.js
 * version: 3.3.34
 * consolidated-purpose: Compact source-rendered per-bank Actions menu using core checklist/timer modals.
 * last-touched: 2026-05-02
 */
(function(){
  const VER='3.3.34';
  let checklistModal=null;

  window.__btBankActionPrompt=window.__btBankActionPrompt||null;

  function ensureBankActionCompactStyle(){ /* styles now live in redesign-v360.css */ }

  function saveEntries(){
    try{
      if(typeof sv==='function'&&typeof SK!=='undefined'){
        sv(SK,entries);
        return;
      }
    }catch{}
    try{localStorage.setItem('bt_e_v4',JSON.stringify(entries));}catch{}
  }

  function todayIso(){
    try{return typeof td==='function'?td():new Date().toISOString().split('T')[0]}catch{return new Date().toISOString().split('T')[0]}
  }

  function getEntry(id){
    try{return entries.find(function(e){return e&&e.id===id})||null}catch{return null}
  }

  function clearInlineState(id){
    try{
      const st=inlineStateFor(id);
      st.checklist=false;
      st.timer=false;
      st.timerEdit=null;
    }catch{}
  }

  function removeChecklistModal(){
    const old=document.getElementById('bt_checklist_modal');
    if(old)old.remove();
  }

  function closeChecklistModal(){
    checklistModal=null;
    removeChecklistModal();
  }

  function saveChecklistModal(){
    if(!checklistModal)return;
    const input=document.getElementById('bt_checklist_modal_text');
    const text=(input&&input.value?input.value:'').trim();
    if(!text){alert('Add a checklist description.');return;}
    const id=checklistModal.entryId;
    entries=entries.map(function(e){
      if(e&&e.id===id){
        if(!Array.isArray(e.checklist))e.checklist=[];
        e.checklist.push({text:text,done:false});
      }
      return e;
    });
    saveEntries();
    try{expanded=id}catch{}
    closeChecklistModal();
    R();
  }

  function showChecklistModal(){
    removeChecklistModal();
    if(!checklistModal)return;

    const overlay=document.createElement('div');
    overlay.id='bt_checklist_modal';
    overlay.className='cbg';
    overlay.addEventListener('click',closeChecklistModal);

    const box=document.createElement('div');
    box.className='dd-box';
    box.addEventListener('click',function(ev){ev.stopPropagation();});

    const title=document.createElement('h3');
    title.textContent='Add checklist step';

    const sub=document.createElement('div');
    sub.className='sub';
    sub.textContent='Add one requirement task for '+(checklistModal.bank||'this bank')+'.';

    const fg=document.createElement('div');
    fg.className='fg';

    const label=document.createElement('label');
    label.textContent='Description';

    const input=document.createElement('input');
    input.id='bt_checklist_modal_text';
    input.placeholder='e.g. Make 1 debit card transaction';
    input.addEventListener('keydown',function(ev){
      if(ev.key==='Enter')saveChecklistModal();
    });

    fg.appendChild(label);
    fg.appendChild(input);

    const row=document.createElement('div');
    row.className='crow';

    const cancel=document.createElement('button');
    cancel.className='c-c';
    cancel.textContent='Cancel';
    cancel.addEventListener('click',closeChecklistModal);

    const save=document.createElement('button');
    save.className='c-g';
    save.textContent='Save';
    save.addEventListener('click',saveChecklistModal);

    row.appendChild(cancel);
    row.appendChild(save);

    box.appendChild(title);
    box.appendChild(sub);
    box.appendChild(fg);
    box.appendChild(row);
    overlay.appendChild(box);
    document.body.appendChild(overlay);

    setTimeout(function(){try{input.focus()}catch{}},30);
  }

  function openChecklistModal(id){
    const e=getEntry(id);
    window.__btBankActionPrompt=null;
    if(!e){R();return;}
    clearInlineState(id);
    try{expanded=id}catch{}
    checklistModal={entryId:id,bank:e.bank||''};
    R();
    showChecklistModal();
  }

  function openNewTimerModal(id){
    const e=getEntry(id);
    window.__btBankActionPrompt=null;
    if(!e){R();return;}
    clearInlineState(id);
    try{expanded=id}catch{}
    if(typeof openNewTimerEditor==='function'){
      openNewTimerEditor(id,'due');
      return;
    }
    try{
      timerEditModal={entryId:id,timerId:'',isNew:true,text:'',mode:'due',startDate:e.opened||todayIso(),daysRequired:''};
    }catch{}
    R();
  }

  function openBankActions(id){
    window.__btBankActionPrompt=id;
    R();
  }
  function closeBankActions(){
    window.__btBankActionPrompt=null;
    R();
  }
  function runBankAction(id,action){
    const e=getEntry(id);
    window.__btBankActionPrompt=null;
    if(!e){R();return}
    expanded=id;
    if(action==='activity'){R();window.BT360?.openActivity(id);return}
    if(action==='askai'){R();window.btOpenBonusAI(id);return}
    if(action==='edit'){openEdit(id);return}
    if(action==='reqmet'){confirmMarkReqMet(id);return}
    if(action==='received'){confirmMarkReceived(id);return}
    if(action==='recordclose'||action==='close'){startCloseFlow(id,'actual');return}
    if(action==='clearclose'){confirmClearCloseDate(id);return}
    if(action==='delete'){delEntry(id);return}
    if(action==='checklist'){
      openChecklistModal(id);
      return;
    }
    if(action==='timer'){
      // Route to the canonical editor that owns timer persistence. The old
      // source-menu wrapper can be unavailable after the lightweight detail
      // navigation mounts, but saved timers must remain editable.
      if(typeof openNewTimerEditor==='function')openNewTimerEditor(id,'due');
      else {R();window.btNotify?.('Reminder editor is unavailable. Try again.');}
      return;
    }
    R();
  }
  function bankActionSheetButton(id,action,icon,title,sub,danger=false){
    return `<button class="bt-ba-mini ${danger?'danger':''}" onclick="event.stopPropagation();runBankAction('${id}','${action}')"><span class="ico">${icon}</span><span><b>${esc(title)}</b>${sub?`<small>${esc(sub)}</small>`:''}</span></button>`;
  }

  function bankActionIcon(name){
    const shapes={
      check:'<circle cx="12" cy="12" r="9"/><path d="m8 12 2.6 2.6L16 9"/>',
      edit:'<path d="m4 20 4.5-1 10.7-10.7a2.1 2.1 0 0 0-3-3L5.5 16 4 20Z"/><path d="m14 6 4 4"/>',
      task:'<path d="M8 6h12M8 12h8M8 18h12"/><path d="m3 5 1 1 2-2M3 12h3M4.5 10.5v3M3 18h3"/>',
      timer:'<circle cx="12" cy="13" r="8"/><path d="M12 13V9m0 4 3 2M9 2h6M12 5V3"/>',
      activity:'<path d="M3 12h4l3-7 4 14 3-7h4"/>',
      trash:'<path d="M4 7h16M10 4h4M6 7l1 13h10l1-13M10 11v5m4-5v5"/>',
      reopen:'<path d="M3 11a9 9 0 1 1 3 7M3 4v7h7"/>',
      receipt:'<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3ZM9 8h6M9 12h5"/>',
      close:'<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
      ai:'<path d="m12 2 1.7 6.3L20 10l-6.3 1.7L12 18l-1.7-6.3L4 10l6.3-1.7L12 2ZM20 17l.6 2.4L23 20l-2.4.6L20 23l-.6-2.4L17 20l2.4-.6L20 17Z"/>'
    };
    return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">'+(shapes[name]||shapes.task)+'</svg>';
  }
  function bankActionsHumanStage(e){
    const stage=window.btLifecycleStageForEntry?.(e);
    if(stage?.label&&!/^[A-Z_ ]{4,}$/.test(stage.label))return stage.label;
    const code=String(stage?.code||status(e)||'');
    const names={'REQ MET':'Requirements met',REQUIREMENTS_MET:'Requirements met',
      READY_TO_CLOSE:'Ready to close',READY:'Ready to close',
      AWAITING_BONUS:'Awaiting bonus',BONUS_RECEIVED:'Bonus received',
      IN_PROGRESS:'In progress',ACTION_NEEDED:'Action needed',
      HOLD_OPEN:'Holding open',COOLDOWN:'Cooling down',
      ELIGIBLE:'Eligible again',CLOSED:'Closed'};
    return names[code]||'Review account';
  }
  function rBankActions(){
    const e=entries.find(x=>x.id===window.__btBankActionPrompt);
    if(!e)return'';
    let h='<div class="bt-ba-backdrop" role="presentation" onclick="closeBankActions()"><section class="modal bt-ba-compact" role="dialog" aria-modal="true" aria-label="Account actions" onclick="event.stopPropagation()">';
    h+='<div class="m-bar" aria-hidden="true"></div>';
    h+='<div class="bt-ba-head"><div class="bt-ba-identity">'+bankLogo(e.bank,true)
      +'<div class="bt-ba-bank"><div class="bt-ba-name">'+esc(e.bank||'Account')+'</div>'
      +'<span class="bt-ba-stage">'+esc(bankActionsHumanStage(e))+'</span></div></div>'
      +'<button class="bt-ba-close" type="button" aria-label="Close account actions" onclick="closeBankActions()">×</button></div>';
    h+='<div class="bt-ba-list" role="group" aria-label="Account tools">';
    h+=bankActionSheetButton(e.id,'edit',bankActionIcon('edit'),'Edit account','Update saved dates and details');
    if(e.closed){
      h+=bankActionSheetButton(e.id,'clearclose',bankActionIcon('reopen'),'Correct closure','If the closed date was wrong');
    }else if(e.bonusRecd){
      h+=bankActionSheetButton(e.id,'recordclose',bankActionIcon('close'),'Record closure','Only after the bank confirms closure');
    }else if(e.reqMet){
      h+=bankActionSheetButton(e.id,'received',bankActionIcon('receipt'),'Record bonus payment','Only after it posts');
    }else{
      h+=bankActionSheetButton(e.id,'checklist',bankActionIcon('task'),'Add task','Track a required step');
      h+=bankActionSheetButton(e.id,'timer',bankActionIcon('timer'),'Add reminder','Optional date reminder');
    }
    h+='</div><div class="bt-ba-delete" role="group" aria-label="Delete account action">';
    h+=bankActionSheetButton(e.id,'delete',bankActionIcon('trash'),'Delete account','Delete after confirmation',true);
    h+='</div></section></div>';
    return h;
  }

  function rTracker(sorted){
    const archiveView=arguments[1]===true;
    sorted=sorted.filter(e=>isArchivedTrackerEntry(e)===archiveView || (archiveView&&window.bt360ArchiveDetailId===e.id));
    if(window.BT360)sorted=sorted.filter(e=>window.BT360.scope(e));
    // Cooldown accounts are kept in Archive > Waiting to churn; the Tracker
    // lists only open account cards. The eligibility summaries still use all entries.
    if(window.BT360&&!archiveView)sorted=sorted.filter(e=>!e.closed||e.id===expanded);
    const q=search.toLowerCase();
    const filtered=q?sorted.filter(e=>(e.bank||'').toLowerCase().includes(q)||(e.id||'').toLowerCase().includes(q)):sorted;
    const f=!q&&expanded&&sorted.some(e=>e.id===expanded)?sorted.filter(e=>e.id===expanded):(window.BT360?.selectedStage&&!archiveView?filtered.filter(e=>(window.BT360.dashboardStage?.(e)||lifecycleViewForEntry(e)).code===window.BT360.selectedStage):filtered);
    let h='';
    const bkd=daysSinceBk();
    if(window.BT360&&sorted.length&&!archiveView&&!expanded&&!q&&!window.BT360.selectedStage&&!showTemplates&&!showAnalyzer&&!window.BT360.accountListOpen){
      return '<div class="bt3641-directory"><button type="button" class="bt3642-search-launcher" aria-expanded="false" aria-controls="bt-tracker-directory" onclick="BT360.openAccountSearch()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg><span>Search '+sorted.length+' account'+(sorted.length===1?'':'s')+'</span><span aria-hidden="true">⌄</span></button></div>'+rBankActions();
    }

    if(archiveView){
      h+='<button type="button" class="btn-s" onclick="BT360.back()">Back to Archive</button><div class="sec">Archived accounts</div><div class="sub">Completed, non-repeatable offers. Records, received bonuses and enrolled terms remain available for history, tax and recovery.</div>';
    }else{
    if(!expanded&&!showTemplates&&!showAnalyzer)h+='<div class="bt360-search-tools" id="bt-tracker-directory"><button type="button" class="bt360-link" aria-expanded="true" onclick="BT360.closeAccountSearch()">Hide accounts</button></div>';

    if(showTemplates&&!expanded){
      h += '<section id="bt-quick-add-panel" class="bt362-tool-panel" tabindex="-1" aria-label="Quick Add" onkeydown="if(event.key===\'Escape\'){event.preventDefault();closeTrackerTool(\'quick-add\')}"><div class="bt3651-tool-head"><div><h2>Quick Add</h2><p>Sample offers only. Verify current terms and record your actual opening date.</p></div><button type="button" class="bt3651-tool-close" aria-label="Close Quick Add" onclick="closeTrackerTool(\'quick-add\')">×</button></div><div class="tgrid">';
      TEMPLATES.forEach((t,i)=>{
        h += quickAddTemplateCard(t,i);
      });
      h += '</div></section>';
    }

    }
    if(!expanded&&(archiveView||!showTemplates&&!showAnalyzer))h += `<input class="sinput" type="text" id="${archiveView?'archive-search':'tracker-search'}" aria-label="${archiveView?'Search archived accounts':'Search accounts'}" placeholder="${archiveView?'Search archived accounts...':'Search accounts...'}" value="${esc(search)}" oninput="updateViewSearch('tracker',this.value,this.selectionStart)"${archiveView?'':' onkeydown="if(event.key===\'Escape\'){event.preventDefault();BT360.closeAccountSearch()}"'}>`;
    if(!archiveView){
    if(showAnalyzer&&!expanded) h += '<section id="bt-promo-terms-panel" class="bt362-tool-panel" tabindex="-1" aria-label="Review promo terms" onkeydown="if(event.key===\'Escape\'){event.preventDefault();closeTrackerTool(\'promo-terms\')}">'+rAnalyzer()+'</section>';
    if(!archiveView&&!expanded&&(showTemplates||showAnalyzer))return h+rBankActions();
    if(!window.BT360&&!expanded)h += '<details class="bt360-legacy-actions"'+(legacyActionsOpen?' open':'')+' ontoggle="legacyActionsOpen=this.open"><summary>All Action Center tools</summary>'+renderActionCenter()+'</details>';
    }

    if(!f.length){
      return h + (archiveView?'<div class="empty">'+(search?'No archived account matches your search.':'No completed, non-repeatable accounts to archive.')+'</div>':renderAccountEmptyState(search)) + rBankActions();
    }

    if(!archiveView&&!expanded)h += '<div class="sec bt360-account-title">Accounts</div>';

    f.forEach(e=>{
      const isX=expanded===e.id, nr=nextReopen(e), countdown=getCountdown(e), urg=getUrg(e);
      if(!isX&&window.BT360&&!archiveView){h+=window.BT360.compactRow(e);return;}
      if(isX&&window.BT360)h+=window.BT360.detailHead(e);
      h += `<div class="card u-${urg}${isX?' bt360-detail-card':''}" data-bt-entry-id="${profileSectionAttr(e.id)}">`;
      if(!isX||!window.BT360){
      h += `<div class="card-h" onclick="expanded=expanded==='${e.id}'?null:'${e.id}';R()">`;
      h += `<div class="card-logo-col">${bankLogo(e.bank)}${accountTypeChipHtml(e)}${e.churn?churnTagHtml(e.bank,e.churn):''}</div>`;
      h += `<div class="card-left"><div class="card-name">${esc(e.bank)}</div><div class="card-row">${statusBadgeHtml(e,countdown)}</div>${renderCardProgressLine(e)}</div>`;
      h += '<div class="card-right"><div class="card-right-main">';
      if(e.bonus) h += `<div class="card-bonus"><span>Bonus</span>${fM(e.bonus)}</div>`;
      h += `<div class="card-id">${esc(getEntryDisplayId(e))}</div></div>`;
      h += '</div></div>';
      h += renderTrackerEvidenceAlerts(e);
      }

      if(isX){
        h += '<div class="card-exp">';
        if(window.BT360)h+=window.BT360.detailPanels(e);
        if(!window.BT360){
        h += '<button type="button" class="bonus-ai-open" aria-label="Ask AI about this bonus" onclick="btOpenBonusAI(\''+esc(e.id)+'\')">Ask AI</button>';
        h += renderBankProfileSummary(e);
        h += renderClosePlan(e);
        h += renderMonthlyFeePlan(e);
        h += '<details class="profile-section" data-entry-id="'+profileSectionAttr(e.id)+'" data-section-key="lifecycle"'+profileSectionOpenAttr(e.id,'lifecycle')+' ontoggle="handleProfileSectionToggle(this)"><summary><span>'+(e.closed?'Lifecycle':'Lifecycle & Tasks')+'</span><em>View</em></summary><div class="profile-section-body">';
        h += renderCurrentAccountTask(e);
        h += renderLifecycleStepper(e);

        if(!e.closed){
          h += '<div class="sec" style="margin-top:6px">Checklist</div><ul class="ck">';
          if(e.checklist&&e.checklist.length){
            e.checklist.forEach((c,ci)=>{
              h += `<li><button type="button" role="checkbox" aria-checked="${!!c.done}" aria-label="${esc(c.text)}" class="ckb${c.done?' dn':''}" onclick="event.stopPropagation();toggleCk('${e.id}',${ci})"></button><span class="ck-text${c.done?' dn':''}">${esc(c.text)}</span><button type="button" aria-label="Remove checklist task" class="ck-del" onclick="event.stopPropagation();rmCk('${e.id}',${ci})">×</button></li>`;
            });
          }
          h += '</ul><div class="ck-add-shell">';
          h += isInlineOpen(e.id,'checklist')
            ? `<div class="inline-form" onclick="event.stopPropagation()"><div class="ck-add"><input id="ck_${e.id}" placeholder="Add step..." onclick="event.stopPropagation()" onkeydown="if(event.key==='Enter'){event.stopPropagation();addCk('${e.id}')}" /></div><div class="inline-actions"><button class="inline-btn primary" onclick="event.stopPropagation();addCk('${e.id}')">Add</button><button class="inline-btn secondary" onclick="event.stopPropagation();clearInlineInputs('${e.id}','checklist')">Reset</button><button class="inline-btn ghost" onclick="event.stopPropagation();toggleInlineForm('${e.id}','checklist',false)">Cancel</button></div></div>`
            : '';
          h += '</div>';
          h += '<div class="sec" style="margin-top:8px">Mini Countdown Timers</div><ul class="tm">';
          const __timers=sortCustomTimers(e.customTimers||[]);
          if(__timers.length){
            __timers.forEach((t)=>{const meta=timerCountdownMeta(t);h += `<li><button type="button" role="checkbox" aria-checked="${!!t.done}" aria-label="${esc(t.text||'Timer')}" class="ckb${t.done?' dn':''}" onclick="event.stopPropagation();toggleTimer('${e.id}','${t.id||''}')"></button><div class="tm-main"><div class="tm-title${t.done?' dn':''}">${esc(t.text||'Timer')}</div><div class="tm-sub">${timerMetaLine(t)}</div></div><span class="tm-pill ${meta.cls}">${esc(meta.text)}</span><button type="button" class="tm-edit-btn" onclick="event.stopPropagation();openTimerEditor('${e.id}','${t.id||''}')">Edit</button><button type="button" aria-label="Remove timer" class="ck-del" onclick="event.stopPropagation();rmTimer('${e.id}','${t.id||''}')">×</button></li>`;});
          }else{
            h += '<li><div class="tm-main"><div class="tm-sub">Add a custom due date for bank-specific requirements.</div></div></li>';
          }
          h += '</ul><div class="tm-add-shell">';
          h += isInlineOpen(e.id,'timer')
            ? `<div class="inline-form"><div class="tm-add"><input id="tm_txt_${e.id}" placeholder="e.g. Use debit card once"><input id="tm_start_${e.id}" type="date"><input id="tm_days_${e.id}" type="number" inputmode="numeric" min="1" placeholder="Days" onkeydown="if(event.key==='Enter'){upsertTimer('${e.id}')}"></div><div class="inline-actions"><button class="inline-btn primary" onclick="upsertTimer('${e.id}')">Add timer</button><button class="inline-btn secondary" onclick="clearInlineInputs('${e.id}','timer')">Reset</button><button class="inline-btn ghost" onclick="toggleInlineForm('${e.id}','timer',false)">Cancel</button></div></div>`
            : '';
          h += '</div>';
        }
        h += '</div></details>';
        }

        let historyHtml='';
        if(e.notes&&!window.BT360) historyHtml += `<div class="card-notes" style="white-space:pre-wrap;font-size:12px;line-height:1.6">${esc(e.notes)}</div>`;
        historyHtml += renderEntryHistory(e);
        historyHtml += renderAnalyzerHistory(e);
        historyHtml += renderOfferHistory(e);
        historyHtml += renderAnalyzedTermsCard(e);
        if(historyHtml&&!window.BT360)h += '<details class="profile-section" data-entry-id="'+profileSectionAttr(e.id)+'" data-section-key="history"'+profileSectionOpenAttr(e.id,'history')+' ontoggle="handleProfileSectionToggle(this)"><summary><span>Activity & Analysis</span><em>View</em></summary><div class="profile-section-body">'+historyHtml+'</div></details>';

        if(!window.BT360){h += '<div class="card-btns">';
        if(!e.closed&&e.bonusRecd) h += actionBtn('cls',I.lock,'Record closure',`event.stopPropagation();startCloseFlow('${e.id}','actual')`);
        h += actionBtn('edit',I.quick,'Manage',`event.stopPropagation();openBankActions('${e.id}')`);
        h += '</div>'}
        h += '</div>';
      }

      h += '</div>';
    });

    return h + rBankActions();
  }

  window.confirmMarkReceived=confirmMarkReceived;
  window.confirmMarkReqMet=confirmMarkReqMet;
  window.openBankActions=openBankActions;
  window.closeBankActions=closeBankActions;
  window.runBankAction=runBankAction;
  window.rBankActions=rBankActions;
  window.rTracker=rTracker;
  window.btCloseChecklistActionModal=closeChecklistModal;
  window.btSourceBankActionsVersion=VER;

  setTimeout(()=>{try{ensureBankActionCompactStyle();R();}catch(e){console.error('Account actions source renderer failed',e);}},0);
})();
/* === End consolidated core module: Tracker card bank actions renderer === */

(function(){try{const st=document.createElement('style');st.textContent="\n/* legacy close intelligence polish */\n.close-intel.safe{border-color:#bbf7d0;background:#f0fdf4}\n.close-intel.warn,.close-intel.plan{border-color:#fde68a;background:#fffbeb}\n.close-intel.danger{border-color:#fecaca;background:#fff7f7}\n.close-ready{padding:10px 12px;border-radius:14px;margin:10px 0 12px;border:1px solid #e5e7eb;background:#f8fafc;font-size:12px;line-height:1.35}\n.close-ready b{display:block;font-size:13px;margin-bottom:2px}\n.close-ready.safe{background:#f0fdf4;border-color:#bbf7d0;color:#14532d}\n.close-ready.warn,.close-ready.plan{background:#fffbeb;border-color:#fde68a;color:#78350f}\n.close-ready.danger{background:#fff1f2;border-color:#fecaca;color:#7f1d1d}\n.close-final-note{font-size:11px;color:#475569;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:9px 10px;margin-top:10px;line-height:1.35}\n.close-mode-row{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:10px 0}\n.close-mode{border:1px solid #e2e8f0;background:#f8fafc;border-radius:14px;padding:10px 9px;text-align:left;font-family:'DM Sans',system-ui,sans-serif;color:#334155;cursor:pointer}\n.close-mode b{display:block;font-size:12px;line-height:1.05;color:#0f172a}\n.close-mode span{display:block;font-size:9px;line-height:1.2;color:#64748b;font-weight:800;margin-top:3px}\n.close-mode.sel{background:#eff6ff;border-color:#93c5fd;box-shadow:0 0 0 2px rgba(59,130,246,.10)}\n";document.head.appendChild(st)}catch{}})();

(function(){try{const st=document.createElement('style');st.textContent="\n/* legacy fee box compatibility */\n.monthly-fee-plan.safe{border-color:#bbf7d0;background:#f0fdf4}\n.monthly-fee-plan.warn{border-color:#fde68a;background:#fffbeb}\n.monthly-fee-plan .tc-label{letter-spacing:.11em}\n";document.head.appendChild(st)}catch{}})();

window.btStorageWritesReady=true;
// Archive existing enrolled cycles on upgrade, including previously closed ones.
// Cloud recovery already allowlists this key and queues an upload after local save.
setTimeout(()=>{try{backfillStoredTermsArchive()}catch{}},1000);


function btVerifiedMutation(action){
  let before,previousEntries;
  try{before=window.BTPersistence.capture(localStorage,getBackupStorageKeys());previousEntries=JSON.parse(JSON.stringify(entries));}
  catch(error){window.btNotify?.('Changes were stopped because local storage could not be read.',{title:'Save failed',tone:'danger'});return false;}
  try{return action();}
  catch(error){
    let recovered=true;try{window.BTPersistence.rollback(localStorage,before);}catch{recovered=false;}
    entries=previousEntries;R();
    window.btNotify?.(recovered?'Changes were not saved. Your previous records were restored.':'Save recovery could not be verified. Keep this page open and export a backup.',{title:'Save failed',tone:'danger'});
    return false;
  }
}
const btOriginalOverwrite=doOverwrite;
doOverwrite=function(){return btVerifiedMutation(()=>btOriginalOverwrite());};
const btOriginalToggleCk=toggleCk;
toggleCk=function(id,i){return btVerifiedMutation(()=>btOriginalToggleCk(id,i));};
const btOriginalToggleTimer=toggleTimer;
toggleTimer=function(id,timerId){return btVerifiedMutation(()=>btOriginalToggleTimer(id,timerId));};

/* Finance and provider-linked Tracker evidence have been retired. */
