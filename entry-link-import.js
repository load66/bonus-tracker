/* BonusTracker v3.4.74 — strict verified JSON import with professional in-app review and conditional multi-rule churn. */
(function(){
  'use strict';
  const VER='3.8.50';
  const LINK_LIMIT=24000;
  const LINK_VERSION='v1.';
  const fileLimit=2000000;
  const HASH_KEY='btadd=';
  const ALLOWED=[
    'bank','accountType','bonus','churn','churnable','churnability','churnBasis','churnBufferDays','churnReason','sourceEligibilityBasis','churnTrackingPolicy','churnDecisionSource','churnDecisionConfidence','churnDecisionConfirmedAt','churnPeriodValue','churnPeriodUnit','eligibilityRules','couponEnrollmentDate','offerEnrollmentDate','closedWithNegativeBalance','eligibilityScope','eligibilityEvidenceText','eligibilityAnchorEvidenceText','eligibilityEvidenceSource','eligibilityVerified','eligibilityVerifiedAt','eligibilityVerificationStatus','eligibilityVerificationReason','currentCustomerExcluded','currentCustomerEvidenceText','mustCloseBeforeReapply','reapplicationAction','promoSourceUrl','feeScheduleSourceUrl','termsVerifiedAt','schemaVersion','tcSourceRaw','tcSourceId','tcSourceUpdatedAt',
    'opened','closed','bonusRecd','reqMet','notes','analyzedTC','minHoldDays','closeFeeCountdownDays','earlyCloseFee','reqDays','referralBonus','dataPoint',
    'fundedDays','fundingAmount','fundingAmountText','payoutTimingText','phoneNum','feeChecked','monthlyFeeYNText','monthlyFeeAmountText','monthlyFeeFrequency',
    'monthlyFeeWaiverType','monthlyFeeWaiverAmountText','monthlyFeeWaiverText','promoCodeText','avoidMonthlyFeeText','completeBonusText','earlyTerminationFeeText',
    'eligibilityText','expirationDateText','requiredDaysText','closeRuleBasis','closeBufferDays','closeRuleText','closeRestrictionType','monthlyFeeChecked','customTimers',
    'analysis','analyzerHistory','history','financialRules','feeScheduleRaw'
  ];


  function decode(raw,limit=LINK_LIMIT){
    if(typeof raw!=='string'||!raw.length||raw.length>limit||!(/^[A-Za-z0-9_-]+$/).test(raw)||raw.length%4===1)throw Error('Invalid or oversized import link. Use the JSON entry file instead.');
    let s=raw.replace(/-/g,'+').replace(/_/g,'/');
    while(s.length%4)s+='=';
    const bin=atob(s);
    const bytes=Uint8Array.from(bin,c=>c.charCodeAt(0));
    const txt=typeof TextDecoder==='function'?new TextDecoder('utf-8',{fatal:true}).decode(bytes):decodeURIComponent(Array.from(bytes,b=>'%'+b.toString(16).padStart(2,'0')).join(''));
    return JSON.parse(txt);
  }
  function strictLinkPayload(raw){
    if(!raw.startsWith(LINK_VERSION))throw Error('Unsupported import link version.');
    const p=decode(raw.slice(LINK_VERSION.length));
    const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
    if(!object(p)||p.kind!=='BonusTrackerEntry'||p.schemaVersion!==3||!object(p.entry)||!object(p.verification)||Object.keys(p).some(k=>!['kind','schemaVersion','entry','verification'].includes(k)))throw Error('Verified links require the strict BonusTrackerEntry schema 3 envelope.');
    if(Object.keys(p.verification).some(k=>!['promoSourceUrl','feeScheduleSourceUrl','termsVerifiedAt'].includes(k)))throw Error('Unsupported source verification fields.');
    const scan=(v,depth=0)=>{
      if(depth>20)throw Error('Import fields nested too deeply.');
      if(v&&typeof v==='object')for(const k of Object.keys(v)){
        if(['__proto__','constructor','prototype'].includes(k))throw Error('Unsafe import field.');
        scan(v[k],depth+1);
      }
    };scan(p);
    const e=p.entry;
    for(const key of ['promoSourceUrl','feeScheduleSourceUrl','termsVerifiedAt'])if(e[key]!==undefined&&e[key]!==p.verification[key])throw Error('Entry and envelope source verification conflict.');
    if(e.verification!==undefined)throw Error('Only envelope verification fields are allowed in the verified link.');
    for(const key of ['reqMet','bonusRecd','closed','notes','phoneNum','analysis','analyzerHistory','history','closedWithNegativeBalance','feeChecked','monthlyFeeChecked']){
      if(e[key]!==undefined&&e[key]!==null&&e[key]!==''&&e[key]!==false&&!(Array.isArray(e[key])&&!e[key].length))throw Error('One-tap links are new account terms only; private history and later account events need the file workflow.');
    }
    if(!['personal','business'].includes(e.accountType)||typeof e.bonus!=='number'||!Number.isFinite(e.bonus)||e.bonus<=0)throw Error('Exact account type and selected reward are required.');
    for(const key of ['opened','couponEnrollmentDate','offerEnrollmentDate'])if(key==='opened'||e[key]){
      const d=e[key];
      if(typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d)||!Number.isFinite(+new Date(d+'T00:00:00Z'))||new Date(d+'T00:00:00Z').toISOString().slice(0,10)!==d||d>(typeof td==='function'?td():new Date().toISOString().slice(0,10)))throw Error('Use confirmed actual opening/enrollment dates, not future projections.');
    }
    return p;
  }
  function cleanPayload(p){
    const envelope=(p&&typeof p==='object'&&!Array.isArray(p))?p:{};
    const src=(envelope.entry||envelope.payload)||p;
    const out={};if(!src||typeof src!=='object'||Array.isArray(src))return out;
    const verification=(envelope.verification&&typeof envelope.verification==='object'?envelope.verification:(src.verification&&typeof src.verification==='object'?src.verification:{}));
    out.schemaVersion=parseInt(envelope.schemaVersion||src.schemaVersion||1,10)||1;
    out.promoSourceUrl=String(verification.promoSourceUrl||src.promoSourceUrl||'').trim();
    out.feeScheduleSourceUrl=String(verification.feeScheduleSourceUrl||src.feeScheduleSourceUrl||'').trim();
    out.termsVerifiedAt=String(verification.termsVerifiedAt||src.termsVerifiedAt||'').trim();
    ALLOWED.forEach(k=>{if(src[k]!==undefined)out[k]=src[k]});
    out.bank=String(out.bank||'').trim();
    out.accountType=String(out.accountType||'personal').toLowerCase()==='business'?'business':'personal';
    out.opened=String(out.opened||'').trim();
    out.closed=String(out.closed||'').trim();
    out.bonusRecd=String(out.bonusRecd||'').trim();
    out.reqMet=String(out.reqMet||'').trim();
    out.bonus=Number(out.bonus||0);
    out.reqDays=Math.max(0,parseInt(out.reqDays||0,10)||0);
    out.minHoldDays=Math.max(0,parseInt(out.minHoldDays||0,10)||0);
    out.closeBufferDays=Math.max(0,parseInt(out.closeBufferDays||0,10)||0);
    out.churnBufferDays=0;
    out.churnPeriodValue=Math.max(0,parseInt(out.churnPeriodValue||0,10)||0);
    out.churnPeriodUnit=String(out.churnPeriodUnit||'').toLowerCase().trim();
    out.eligibilityRules=Array.isArray(out.eligibilityRules)?out.eligibilityRules.filter(r=>r&&typeof r==='object').map(r=>({...r})):[];
    out.couponEnrollmentDate=String(out.couponEnrollmentDate||'').trim();
    out.offerEnrollmentDate=String(out.offerEnrollmentDate||'').trim();
    if(typeof out.closedWithNegativeBalance!=='boolean')out.closedWithNegativeBalance=null;
    out.customTimers=typeof normalizeTimerList==='function'?normalizeTimerList(out.customTimers||[]):(Array.isArray(out.customTimers)?out.customTimers:[]);
    return out;
  }
  function validatePayload(payload){
    if(payload?.kind==='BonusTrackerResearchDraft'||payload?.importable===false)throw new Error('This is a review draft, not an importable entry. Use the validated BonusTrackerEntry JSON file.');
    if(payload?.schemaVersion!==undefined&&payload?.entry?.schemaVersion!==undefined&&payload.schemaVersion!==payload.entry.schemaVersion)throw new Error('Envelope and entry schema versions conflict.');
    let next=cleanPayload(payload);
    if(![1,2,3].includes(next.schemaVersion))throw new Error('This import schema version is unsupported.');
    if(!next.bank)throw new Error('Bank name is missing.');
    if(!next.opened)throw new Error('Opened date is missing.');
    if(next.schemaVersion>=2){
      if(!next.promoSourceUrl)throw new Error('Strict JSON is missing the official promotion source URL.');
      if(!next.feeScheduleSourceUrl)throw new Error('Strict JSON is missing the official fee-schedule source URL.');
      if(!next.termsVerifiedAt)throw new Error('Strict JSON is missing the verification date.');
      if(String(next.tcSourceRaw||'').trim().length<120)throw new Error('Strict JSON must include the full pasted T&C so eligibility rules can be cross-checked.');
      if(next.churnable===true||String(next.churnability||'').toLowerCase()==='repeatable'){
        if(!next.eligibilityRules.length)throw new Error('Strict JSON must list every churn restriction in eligibilityRules.');
        if(next.eligibilityRules.some(r=>!String(r.scope||r.eligibilityScope||'').trim()))throw new Error('Every strict JSON eligibility rule must define its product/customer scope.');
        const enrollRules=next.eligibilityRules.filter(r=>window.BTEligibilityGate?.normalizeBasis?.(r.basis||r.sourceEligibilityBasis||r.churnBasis)==='offer-enrollment');
        if(enrollRules.some(r=>!String(r.anchorDate||'').trim()&&!next.couponEnrollmentDate&&!next.offerEnrollmentDate&&String(r.anchorFallback||r.anchorFallbackBasis||'')!=='account-opened'))
          throw new Error('Coupon/offer enrollment rule needs an explicit enrollment date or anchorFallback account-opened.');
      }
    }
    if(next.schemaVersion===3&&!next.financialRules)throw new Error('JSON v3 requires an evidence-backed financialRules package.');
    if(next.schemaVersion===3){
      const src=payload.entry||payload.payload||payload;
      const unknown=Object.keys(src).filter(k=>!ALLOWED.includes(k)&&k!=='verification');
      if(unknown.length)throw new Error('JSON v3 contains unsupported entry fields: '+unknown.join(', '));
    }
    if(next.financialRules){
      if(!window.BTFinancialRules)throw new Error('The financial-rule validator is unavailable.');
      const rules=window.BTFinancialRules.validate(next);
      if(!rules.ok)throw new Error('Financial rules need verification: '+rules.issues.map(x=>x.path+': '+x.message).join('; '));
      next.financialRules=JSON.parse(JSON.stringify(next.financialRules));
    }
    if(!window.BTEligibilityGate||typeof window.BTEligibilityGate.validate!=='function')throw new Error('Churn eligibility validator is unavailable.');
    const verified=window.BTEligibilityGate.validate(next);
    if(!verified.ok)throw new Error('Strict JSON eligibility source validation failed: '+verified.reason);
    next=window.BTEligibilityGate.stamp(next);
    if(typeof normalizeLifecycleEntry==='function')next=normalizeLifecycleEntry(next)||next;
    if(next.financialRules){const result=window.BTFinancialRules.validate(next);if(!result.ok)throw new Error('Normalized tracker fields conflict with financial rules: '+result.issues.map(x=>x.message).join('; '));}
    return next;
  }
  function extractHashPayload(text){
    const raw=String(text||'');
    const m=raw.match(/#btadd=([A-Za-z0-9_.-]+)/i);
    return m?(m[1].startsWith(LINK_VERSION)?strictLinkPayload(m[1]):decode(m[1],fileLimit)):null;
  }
  function readEntryFilePayload(text){
    const raw=String(text||'').trim();
    if(!raw)throw new Error('The selected file is empty.');
    let parsed=null;
    try{parsed=JSON.parse(raw)}catch{}
    if(!parsed)parsed=extractHashPayload(raw);
    if(!parsed)throw new Error('This is not a supported BonusTracker entry file. Use the JSON/HTML entry file created for BonusTracker.');
    return parsed;
  }
  function parseEntryFileText(text,fileName=''){
    const out=validatePayload(readEntryFilePayload(text));
    out._importFileName=String(fileName||'').trim();
    return out;
  }
  function clearHash(){
    try{history.replaceState(history.state,'',location.pathname+location.search)}catch{try{location.hash=''}catch{}}
  }
  function stageEntryForReview(payload,source='entry-file',fileName=''){
    const next=validatePayload(payload);
    if(typeof openAdd!=='function')throw new Error('New Entry editor is not ready.');
    openAdd();
    if(typeof modal==='undefined'||!modal)throw new Error('New Entry editor could not be opened.');
    Object.assign(modal,next);
    modal._edit=false;
    modal.id='';
    modal._skipManualReplacePrompt=false;
    modal._skipDuplicateCheck=false;
    modal._manualReplaceTarget='';
    modal._entryFileImport=true;
    modal._entryFileName=String(fileName||next._importFileName||'').trim();
    modal.importSource=source;
    if(source==='verified-link'){modal._verifiedLink=true;reviewStorage=localStorage.getItem(SK);window.btVerifiedLinkPending=true;}
    modal.importedAt=typeof td==='function'?td():new Date().toISOString().slice(0,10);
    // A generated/imported file may carry fee facts, but "Checked" is a user verification action.
    // Always require the user to confirm the monthly-fee review in the New Entry screen.
    modal.monthlyFeeChecked=false;
    modal.feeChecked=false;
    try{if(typeof showTemplates!=='undefined')showTemplates=false}catch{}
    try{if(typeof showInlineAZ!=='undefined')showInlineAZ=false}catch{}
    try{if(typeof inlineResult!=='undefined')inlineResult=null}catch{}
    if(typeof R==='function')R();
    return{status:'review',entry:next};
  }
  function preview(p){
    const bonus='$'+Number(p.bonus||0).toLocaleString();
    const schema=p.schemaVersion===3?'Structured JSON v3':p.schemaVersion>=2?'Verified JSON v2':'Legacy-compatible JSON';
    const future=window.BTEligibilityGate&&typeof window.BTEligibilityGate.summary==='function'?window.BTEligibilityGate.summary(p):(p.churnability==='not-repeatable'?'Non-repeatable':'T&C verification required');
    return `Load ${p.bank} ${bonus} into New Entry?\n${schema}\n\nOpened: ${p.opened}\nRequirement: ${p.dataPoint||'See saved terms'}\nFuture eligibility: ${future}\n\nNothing is saved or replaced yet. Review the entry, then tap Add Entry. If this bank has an older churn/cooldown record, the normal replacement screen will still appear before anything is replaced.`;
  }
  async function confirmImportReview(p,source='entry-file'){
    const message=preview(p);
    if(typeof window.btConfirmDialog==='function'){
      return window.btConfirmDialog(message,{
        title:'Review imported bonus',
        kicker:source==='one-click-link'?'One-click import':'Verified entry import',
        confirmLabel:'Review Entry'
      })
    }
    return true
  }
  function readFileText(file){
    if(file&&typeof file.text==='function')return file.text();
    return new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(String(reader.result||''));
      reader.onerror=()=>reject(reader.error||new Error('Could not read the selected file.'));
      reader.readAsText(file);
    });
  }
  async function importEntryFile(file){
    if(!file)throw new Error('No file selected.');
    if(file.size>fileLimit)throw Error('Entry file exceeds the 2 MB limit.');
    const text=await readFileText(file);
    if(text.length>fileLimit)throw Error('Entry file exceeds the 2 MB limit.');
    const payload=parseEntryFileText(text,file.name||'');
    if(!(await confirmImportReview(payload,'entry-file')))return{status:'cancelled'};
    // Revalidate the original external data, not the normalized preview with runtime-only metadata.
    return stageEntryForReview(readEntryFilePayload(text),'entry-file',file.name||'');
  }
  function chooseEntryFile(){
    const input=document.createElement('input');
    input.type='file';
    input.accept='.json,.html,application/json,text/html';
    input.style.display='none';
    input.onchange=async()=>{
      const file=input.files&&input.files[0];
      try{if(file)await importEntryFile(file)}catch(err){alert('Could not import this entry file: '+(err&&err.message?err.message:err))}
      setTimeout(()=>{try{input.remove()}catch{}},50);
    };
    document.body.appendChild(input);
    input.click();
  }
  function importIcon(){
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v11"/><path d="m8 10 4 4 4-4"/><path d="M5 18v2h14v-2"/></svg>';
  }
  function injectQuickAddImport(){
    const grid=document.querySelector('.tgrid');
    if(!grid||document.getElementById('bt_import_entry_file'))return;
    const btn=document.createElement('button');
    btn.id='bt_import_entry_file';
    btn.type='button';
    btn.className='tbtn';
    btn.style.gridColumn='1 / -1';
    btn.innerHTML='<div class="blogo sm" style="background:#0F172A">'+importIcon()+'</div><div class="t-info"><div class="nm">Import Entry File</div><div class="bn">JSON / HTML · review before save</div></div>';
    btn.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();chooseEntryFile()});
    grid.prepend(btn);
    const note=document.createElement('div');
    note.id='bt_import_entry_note';
    note.style.cssText='grid-column:1/-1;font-size:9px;line-height:1.45;color:var(--muted);padding:0 4px 4px';
    note.textContent='Strict import: the file must contain T&C-backed churn eligibility before it can open as a New Entry. Existing churn records still use the normal Replace Old Entry flow.';
    btn.insertAdjacentElement('afterend',note);
  }
  // A single local projection of the validated terms; source text remains authoritative.
  const U='Not specified';
  const txt=v=>typeof v==='string'&&v.trim()?v.trim():'';
  const join=parts=>parts.filter(Boolean).join(' · ')||U;
  const amount=n=>typeof n==='number'?'$'+n.toLocaleString('en-US'):U;
  const deadline=t=>t?String(t.value)+' '+t.unit+' from '+t.basis:'';
  function requirement(r){
    return join([txt(r.text),deadline(r.timing)]);
  }
  function waiver(w){if(!w)return 'Waiver '+U;if(w.operator==='none')return 'No waiver';return (w.operator==='all'?'ALL':'ANY')+': '+(w.conditions||[]).map(c=>c.operator?'('+waiver(c)+')':txt(c.text)||U).join(w.operator==='all'?' AND ':' OR ')}
  function summaryRows(e){
    const f=e.financialRules||{},accounts=f.accounts||[],req=f.requirements||[];
    const primary=accounts.find(a=>a.role==='primary');
    const kind=k=>req.filter(r=>k.includes(r.kind)).map(requirement).join('; ');
    const elig=(e.eligibilityRules||[]).map(r=>txt(r.evidenceText)||U).join('; ');
    return [
      ['Bank / product / reward',join([e.bank,primary?.label,e.accountType,amount(e.bonus),e.promoCodeText?'Code: '+e.promoCodeText:'Code: '+U])],
      ['Expiry / geography / targeting',join(['Expires: '+(txt(e.expirationDateText)||U),'Eligibility: '+(txt(e.eligibilityText)||U)])],
      ['Prior accounts / bonuses',join([elig,txt(e.currentCustomerEvidenceText),txt(e.eligibilityScope)])],
      ['Opening deposit / deadline',join([txt(e.fundingAmountText),e.fundedDays?e.fundedDays+' days (see terms)':'',kind(['new-money'])])],
      ['Direct deposits',kind(['direct-deposit'])||U],
      ['Balance / maintenance period',kind(['balance-hold'])||U],
      ['Other activity',kind(['transactions','enrollment','relationship','other'])||U],
      ['Fees / waivers / companion',accounts.map(a=>join([a.label+(a.required?'':' (optional)'),a.fee?.amount===0?'No recurring fee':a.fee?.amount===null||a.fee?.amount===undefined?U:amount(a.fee.amount)+' / '+a.fee.frequency,a.fee?.amount>0?waiver(a.fee.waiver):'',a.minimumBalance?.text])).join('; ')||U],
      ['Payout timing / trigger',join([txt(f.payout?.text),txt(e.payoutTimingText)!==txt(f.payout?.text)?txt(e.payoutTimingText):''])],
      ['Keep open / clawback',join([txt(f.closure?.text),txt(e.closeRuleText)!==txt(f.closure?.text)?txt(e.closeRuleText):''])],
      ['Repeat eligibility anchors',join([e.churnability,...(e.eligibilityRules||[]).map(r=>join([r.periodValue&&r.periodUnit?r.periodValue+' '+r.periodUnit+' from '+r.basis:'',txt(r.scope)])),txt(e.reapplicationAction)])],
      ['Official terms / fee sources',join([e.termsVerifiedAt,'Terms: '+sourceDomain(e.promoSourceUrl),'Fees: '+sourceDomain(e.feeScheduleSourceUrl)])]
    ];
  }
  function sourceDomain(url){try{return new URL(url).hostname}catch{return U}}
  const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function fullSummary(e){
    return summaryRows(e).map(([k,v])=>k+': '+v).join('\n\n')+'\n\nConfirmed opening: '+e.opened+'\nPromotion source: '+(e.promoSourceUrl||U)+'\nFee schedule: '+(e.feeScheduleSourceUrl||U)+'\n\nStructured rules (exact entry data)\n'+JSON.stringify(e.financialRules,null,2)+'\n\nEligibility rules\n'+JSON.stringify(e.eligibilityRules,null,2)+'\n\nOriginal promotion terms\n'+(e.tcSourceRaw||U)+'\n\nOriginal fee schedule\n'+(e.feeScheduleRaw||U);
  }
  function downloadSummary(e){
    const url=URL.createObjectURL(new Blob([fullSummary(e)],{type:'text/plain;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='BonusTracker-verified-terms.txt';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function content(e,receipt){
    return '<div class="bt-vimport-head"><b>'+escape(receipt?'Saved entry receipt':'Review verified bonus')+'</b><small>Opened '+escape(e.opened)+' · '+(receipt?'Read from saved record':'No changes until you add')+'</small></div>'+
      '<div class="bt-vimport-grid">'+summaryRows(e).map(([k,v])=>'<div><b>'+escape(k)+'</b><span>'+escape(v)+'</span></div>').join('')+'</div>'+
      '<details><summary>Full original terms &amp; sources</summary><pre>'+escape(fullSummary(e))+'</pre></details><p class="bt-vimport-note">Source-backed terms are not confirmation of personal eligibility or completed requirements.</p>';
  }
  function duplicate(e){
    if(typeof entries==='undefined'||typeof replacementIdentityCompatible!=='function')return false;
    let stored;try{stored=JSON.parse(localStorage.getItem(SK)||'[]');if(!Array.isArray(stored))throw Error();}catch{return true}
    return [...entries,...stored].some(old=>[old,...(old.previousCycles||[]).map(c=>({...c,bank:c.bank||old.bank,accountType:c.accountType||old.accountType}))].some(c=>c.opened===e.opened&&replacementIdentityCompatible(e,c)));
  }
  let pending=null,reviewStorage=null;
  function unchanged(){try{return localStorage.getItem(SK)===reviewStorage}catch{return false}}
  function persisted(id){
    try{const rows=JSON.parse(localStorage.getItem(SK)||'[]');return rows.find(e=>e.id===id)||null}catch{return null}
  }
  function sameTerms(a,b){
    return ['bank','accountType','bonus','opened','financialRules','eligibilityRules','tcSourceRaw','feeScheduleRaw','promoSourceUrl','feeScheduleSourceUrl','termsVerifiedAt'].every(k=>JSON.stringify(a[k])===JSON.stringify(b[k]))&&['couponEnrollmentDate','offerEnrollmentDate','promoCodeText','fundingAmountText','payoutTimingText','expirationDateText','requiredDaysText','completeBonusText','eligibilityText','closeRuleText','monthlyFeeWaiverText'].every(k=>txt(a[k])===txt(b[k]));
  }
  function saved(e){
    if(!pending||!e)return;
    const expected=pending;pending=null;window.btVerifiedLinkPending=false;
    const actual=persisted(e.id);
    if(!actual||!sameTerms(actual,expected)){alert('The saved terms do not match the reviewed import. Reopen the record to inspect it; no receipt was issued.');return;}
    try{showReceipt(e.id)}catch{alert('Entry saved. Reopen the account for its persisted terms receipt.');}
  }
  function showReceipt(id){
    const e=persisted(id);if(!e||e.schemaVersion!==3)return;
    document.getElementById('bt-verified-receipt')?.remove();
    const dialog=document.createElement('dialog');
    dialog.id='bt-verified-receipt';dialog.className='bt-vimport';
    dialog.innerHTML=content(e,true)+'<div class="bt-vimport-actions"><button type="button" data-download>Download full summary</button><button type="button" data-close>Done</button></div>';
    dialog.querySelector('[data-download]').onclick=()=>downloadSummary(e);
    dialog.querySelector('[data-close]').onclick=()=>dialog.close();
    dialog.addEventListener('close',()=>dialog.remove());document.body.appendChild(dialog);dialog.showModal();
  }
  window.btVerifiedImportSummary=summaryRows;
  window.btVerifiedImportReadLink=raw=>{const entry=validatePayload(strictLinkPayload(raw));const issues=typeof lifecycleOpeningIssues==='function'?lifecycleOpeningIssues(entry):[];if(issues.length)throw Error('Opening review required: '+issues.join(' '));return entry};
  window.btVerifiedImportCheck=(d)=>!!pending&&sameTerms(d,pending)&&!duplicate(d)&&unchanged();
  window.btVerifiedImportReplacementCheck=(d)=>!pending||(sameTerms(d,pending)&&!duplicate(d)&&unchanged());
  window.btVerifiedImportSaved=saved;
  window.btVerifiedImportCancel=()=>{pending=null;reviewStorage=null;window.btVerifiedLinkPending=false};
  window.btVerifiedImportOpenReceipt=showReceipt;
  window.btVerifiedImportDownload=()=>{if(modal?._verifiedLink)downloadSummary(modal)};
  window.btVerifiedImportReview=e=>'<div class="ov"><div class="md bt-vimport" role="dialog" aria-modal="true" aria-label="Review verified bonus">'+content(e,false)+
    (duplicate(e)?'<p role="alert">A matching opening already exists, or saved records could not be read. No duplicate will be created. Use the regular JSON review if this is a distinct account.</p><button type="button" class="btn-s" onclick="closeModal()">Close</button>':
    '<div class="bt-vimport-actions bt-vimport-review-actions"><button type="button" onclick="closeModal()">Cancel</button><button type="button" onclick="btVerifiedImportDownload()">Download summary</button><button type="button" onclick="btVerifiedImportAdd(this,event)">Add Entry</button></div>')+'</div></div>';
  window.btVerifiedImportAdd=(btn,event)=>{
    if(!modal?._verifiedLink||duplicate(modal)||!unchanged()){alert('Saved records changed, cannot be read, or this opening already exists. No import was made.');return;}
    pending=JSON.parse(JSON.stringify(modal));saveEntryFromButton(btn,event);
  };
  async function runHash(){
    const h=String(location.hash||'').replace(/^#/,'');
    if(h.startsWith('btfix=')){
      clearHash();
      try{
        if(location.hash)throw Error('Could not safely clear correction link.');
        const raw=h.slice('btfix='.length);if(!raw.startsWith(LINK_VERSION))throw Error('Unsupported correction version.');
        const p=decode(raw.slice(LINK_VERSION.length),2048);
        const show=()=>window.btReviewFactCorrection(p);
        if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',show,{once:true});else show();
      }catch{alert('Invalid or expired account facts link. No records changed.');}
      return;
    }
    if(!h.startsWith(HASH_KEY))return;
    // Remove private payload from the URL before validation, dialogs, or rendering.
    window.btVerifiedLinkPending=true;clearHash();
    const load=async()=>{try{
      const raw=h.slice(HASH_KEY.length);
      if(raw.startsWith(LINK_VERSION)){
        const p=strictLinkPayload(raw);window.btVerifiedImportReadLink(raw);
        stageEntryForReview(p,'verified-link','');
      }else{
        const p=decode(raw);
        const payload=validatePayload(p);
        if(!(await confirmImportReview(payload,'one-click-link'))){window.btVerifiedLinkPending=false;return;}
        stageEntryForReview(p,'one-click-link','');window.btVerifiedLinkPending=false;
      }
    }catch(err){window.btVerifiedLinkPending=false;alert('Could not load this bank entry: '+(err&&err.message?err.message:err));}};
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',load,{once:true});else await load();
  }

  window.btAddEntryFromPayload=(payload)=>stageEntryForReview(payload,'payload','');
  window.btStageEntryPayload=stageEntryForReview;
  window.btParseEntryFileText=parseEntryFileText;
  window.btImportEntryFile=chooseEntryFile;
  window.btImportEntryFileObject=importEntryFile;
  window.btEntryLinkImportVersion=VER;
  if(typeof window.btRegisterPostRender==='function')window.btRegisterPostRender('entry-file-import',injectQuickAddImport);
  injectQuickAddImport();
  runHash();if(typeof window.addEventListener==='function')window.addEventListener('hashchange',runHash);
})()
