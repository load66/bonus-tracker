'use strict';
const fs=require('fs');
const vm=require('vm');

class ElementStub{
  constructor(tag='div'){
    this.tagName=String(tag).toUpperCase();this.children=[];this.style={setProperty(){}};this.dataset={};this.attributes={};this.value='';this.checked=false;this.textContent='';this._html='';this.id='';this.scrollTop=0;this.tabIndex=0;
    const classes=new Set();
    this.classList={add:(...x)=>x.forEach(v=>classes.add(v)),remove:(...x)=>x.forEach(v=>classes.delete(v)),toggle:v=>classes.has(v)?(classes.delete(v),false):(classes.add(v),true),contains:v=>classes.has(v)};
  }
  set innerHTML(v){this._html=String(v)} get innerHTML(){return this._html}
  set textContent(v){this._text=String(v);this._html=this._text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}
  get textContent(){return this._text||''}
  appendChild(x){this.children.push(x);return x} prepend(x){this.children.unshift(x);return x}
  remove(){} focus(){} blur(){} click(){} select(){} querySelector(){return null} querySelectorAll(){return []} closest(){return null} contains(){return false}
  setAttribute(k,v){this.attributes[k]=String(v)} getAttribute(k){return this.attributes[k]??null}
  addEventListener(){} removeEventListener(){}
}

const app=new ElementStub('div');app.id='app';
const document={
  head:new ElementStub('head'),body:new ElementStub('body'),documentElement:new ElementStub('html'),readyState:'complete',activeElement:null,
  createElement:t=>new ElementStub(t),createTextNode:t=>({textContent:String(t)}),getElementById:id=>id==='app'?app:null,
  querySelector:s=>s==='#app'||s==='.app'?app:null,querySelectorAll:()=>[],eventListeners:[],addEventListener(type,fn,capture){this.eventListeners.push({type,fn,capture})},removeEventListener(){}
};
const storage=new Map();
const localStorage={getItem:k=>storage.has(k)?storage.get(k):null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k),clear:()=>storage.clear(),key:i=>[...storage.keys()][i]||null,get length(){return storage.size}};
const errors=[];
const testConsole={
  log:console.log,
  warn:(...a)=>{errors.push('WARN '+a.map(String).join(' '));console.warn(...a)},
  error:(...a)=>{errors.push('ERROR '+a.map(String).join(' '));console.error(...a)}
};
class MutationObserverStub{constructor(cb){this.cb=cb}observe(){}disconnect(){}}
const sandbox={
  console:testConsole,document,localStorage,sessionStorage:localStorage,innerHeight:844,
  navigator:{userAgent:'iPhone Safari BonusTracker CI',serviceWorker:{register:()=>Promise.resolve({update(){}}),getRegistration:()=>Promise.resolve(null),addEventListener(){},removeEventListener(){},controller:null},clipboard:{writeText:()=>Promise.resolve()}},
  location:{href:'https://example.test/index.html',origin:'https://example.test',reload(){}},history:{pushState(){},replaceState(){}},
  alert(){},confirm(){return true},prompt(){return''},requestAnimationFrame:fn=>setTimeout(fn,0),cancelAnimationFrame:clearTimeout,
  setTimeout,clearTimeout,setInterval,clearInterval,Blob,URL,Date,Math,JSON,Map,Set,WeakMap,WeakSet,Array,Object,String,Number,Boolean,RegExp,Error,TypeError,Promise,Intl,parseInt,parseFloat,isNaN,
  crypto:require('crypto').webcrypto,matchMedia:()=>({matches:false,addEventListener(){},removeEventListener(){}}),getComputedStyle:()=>({}),Event:class{},CustomEvent:class{},FileReader:class{readAsText(){this.result='';this.onload&&this.onload()}},HTMLElement:ElementStub,Node:ElementStub,MutationObserver:MutationObserverStub,
  visualViewport:{height:760,offsetTop:0,addEventListener(){},removeEventListener(){}},addEventListener(){},removeEventListener(){}
};
sandbox.window=sandbox;sandbox.globalThis=sandbox;sandbox.self=sandbox;
vm.createContext(sandbox);

const html=fs.readFileSync('index.html','utf8');
const scripts=[...html.matchAll(/<script[^>]+src="\.\/([^"?]+)(?:\?[^\"]*)?"/g)].map(m=>m[1]);
const loaded=[];
for(const file of scripts){
  vm.runInContext(fs.readFileSync(file,'utf8'),sandbox,{filename:file,timeout:8000});
  loaded.push(file);
}

function assert(ok,msg){if(!ok)throw new Error(msg)}

module.exports={sandbox,document,app,storage,errors};

if(require.main===module)setTimeout(()=>{
  try{
    assert(loaded.length===scripts.length,'Not every index script loaded');
    assert(sandbox.BT_APP_VERSION==='3.8.48',`Unexpected app version ${sandbox.BT_APP_VERSION}`);
    assert(sandbox.btReleaseVersion==='3.8.48',`Unexpected mobile release version ${sandbox.btReleaseVersion}`);
    const trackerRender=sandbox.BT360;
    const settingsMarkup=trackerRender.settings();
    assert(!/Historical review|History repair|requirements date matches|Review missing history/i.test(settingsMarkup),'Internal history diagnostics must not clutter Settings');
    assert(settingsMarkup.includes('ICLOUD DRIVE BACKUP')&&settingsMarkup.includes('Notifications')&&!/CLOUD PROTECTION|HOSTING & USAGE|MOVE TO ICLOUD/.test(settingsMarkup),'Everyday Settings controls must remain visible');
    assert(typeof sandbox.btHistoricalIntegrityFindings==='function','Internal integrity detection must stay available');
    assert(typeof sandbox.BTHistoryRepair?.open==='function','Opt-in repair engine must remain installed');
    assert(trackerRender.audience==='all','Fresh installations and migrated personal/business sessions must show all accounts by default');
    assert(trackerRender.segments().includes('All accounts')&&trackerRender.segments().includes('Personal')&&trackerRender.segments().includes('Business'),'Combined view and optional filters must be available');
    assert(trackerRender.stages([]).includes('aria-label="Filter by stage"'),'Stage group missing');
    assert(!/class="bt360-stage stage-/.test(trackerRender.stages([])),'Zero-count stage chip leaked');
    const initialSuggestions=sandbox.getAttentionSuggestions;
    try{
      const rows=[{id:'fixture-a',bank:'Synthetic Bank',accountType:'personal',bonus:100},{id:'fixture-b',bank:'Synthetic Bank 2',accountType:'personal',bonus:200}];
      const task=(id)=>({entryId:id,bank:'Synthetic Bank',stageLabel:'Review',stageCode:'ACTION_NEEDED',task:{title:'Verify requirements'}});
      sandbox.getAttentionSuggestions=()=>[task('fixture-a')];
      assert(trackerRender.tasks(rows).includes('>1 task</span>'),'Singular Needs you label is wrong');
      sandbox.getAttentionSuggestions=()=>[task('fixture-a'),task('fixture-b')];
      assert(trackerRender.tasks(rows).includes('>2 tasks</span>'),'Plural Needs you label is wrong');
    }finally{sandbox.getAttentionSuggestions=initialSuggestions}

    // v3.6.1: panel titles must remain escaped text; trusted badge markup
    // belongs in the accessory slot rather than appearing as literal tags.
    const needsMarkup=sandbox.BT360.tasks([]);
    assert(needsMarkup.includes('<h3>Needs you</h3><span class="bt360-count">0 tasks</span>'),'Needs you count badge is rendered as text instead of markup');
    assert(!needsMarkup.includes('&lt;span'),'Needs you shows escaped HTML in the visible heading');
    const archiveMarkup=sandbox.BT360.archive([]);
    assert(archiveMarkup.includes('<h3>Still waiting</h3><span class="bt360-subtitle">soonest first</span>'),'Archive subtitle is rendered as literal HTML');
    assert(!archiveMarkup.includes('Still waiting &lt;span'),'Archive heading exposes escaped HTML');
    assert(sandbox.tcV3FourLeafRulesVersion==='3.4.13',`Unexpected FourLeaf rule version ${sandbox.tcV3FourLeafRulesVersion}`);
    assert(sandbox.tcV3WellsConsumerRulesVersion==='3.5.2',`Unexpected Wells consumer rule version ${sandbox.tcV3WellsConsumerRulesVersion}`);
    assert(sandbox.btChurnCloseDatePolicyVersion==='3.8.48',`Unexpected churn close-date policy version ${sandbox.btChurnCloseDatePolicyVersion}`);
    assert(sandbox.BTCloseRules?.VERSION==='3.8.48',`Unexpected close-rule core version ${sandbox.BTCloseRules?.VERSION}`);
    assert(sandbox.BTEligibilityGate?.VERSION==='1.4.0',`Unexpected eligibility gate version ${sandbox.BTEligibilityGate?.VERSION}`);
    assert(sandbox.btLifecycleStatusVersion==='3.4.74-status1',`Unexpected lifecycle status version ${sandbox.btLifecycleStatusVersion}`);
    assert(sandbox.btSmartAttentionVersion==='3.4.74-action1',`Unexpected Action Center version ${sandbox.btSmartAttentionVersion}`);
    assert(sandbox.btUiFeedbackVersion==='3.4.74-feedback1',`Unexpected UI feedback version ${sandbox.btUiFeedbackVersion}`);
    const lifecycleSamples=[
      {bank:'Progress Bank',opened:'2026-09-01',dataPoint:'Make a qualifying direct deposit',customTimers:[]},
      {bank:'Await Bank',reqMet:'2026-09-20',payoutTimingText:'within 30 calendar days',customTimers:[]},
      {bank:'Ready Bank',bonus:300,bonusRecd:'2026-09-20',customTimers:[],closeRestrictionType:'payout-only'}
    ];
    for(const sample of lifecycleSamples){
      const html=sandbox.statusBadgeHtml(sample,null);
      assert(!/CUSTOM TIMER|Custom Timer|Deadline Active|WORKING|WAITING TO CHURN|TIME TO CHURN/.test(html),'Legacy/internal lifecycle status leaked to full app card: '+html);
    }
    assert(app.innerHTML.length>1000,'Tracker did not render meaningful HTML');
    assert(app.innerHTML.includes('COLLECTED IN'),'Collected-year summary did not render');
    assert(app.innerHTML.includes('Needs you')&&!app.innerHTML.includes('All Action Center tools'),'Compact task summary must render without the redundant legacy Action Center disclosure');
    sandbox.R();
    for(const retired of ['learning-inbox-conflict.js','profile-library-selftest.js','profile-library-selftest-academy.js','profile-db.js']){
      assert(!html.includes('src="./'+retired+'"')&&!fs.readFileSync('sw.js','utf8').includes("'./"+retired+"'"),'Retired add-on remains loaded or cached: '+retired);
    }
    assert(!app.innerHTML.includes('v31_profile_btn')&&!app.innerHTML.includes('v32_inbox_btn'),'Retired floating shortcuts must be absent');
    assert(app.innerHTML.includes('aria-label="Tracker"')&&app.innerHTML.includes('aria-label="Archive"'),'Tracker and combined archive navigation remains');
    assert(app.innerHTML.includes('aria-label="Archive"')&&app.innerHTML.includes('<span>Archive</span>'),'Archive tab retains its accessible name');
    const appSource=fs.readFileSync('app.js','utf8');
    const timerClickMatches=appSource.match(/onclick="event\.stopPropagation\(\);toggleTimer\(/g)||[];
    assert(timerClickMatches.length>=2,'Mini timer checkboxes can still bubble to the card header and collapse the expanded entry');
    assert(appSource.includes("function toggleTimer(id,timerId)")&&appSource.includes("sv(SK,entries);expanded=id;R();if(completedDD)reviewCycleExperience(id,'requirement')}"),'Timer toggle does not explicitly preserve the expanded bank');
    assert(appSource.includes("function toggleCk(id,i)")&&appSource.includes("sv(SK,entries);expanded=id;R();if(completedDD)reviewCycleExperience(id,'requirement')}"),'Checklist toggle does not explicitly preserve the expanded bank');
    const sectionStateRegression=vm.runInContext(`(function(){
      const oldEntries=entries, oldExpanded=expanded, oldSearch=search, oldTab=tab;
      const id='SS01';
      entries=[{id,bank:'Section State Bank',accountType:'personal',opened:'2026-09-01',bonus:100,churn:'1',checklist:[{id:'ck_test',text:'Test requirement',done:false}],customTimers:[]}];
      expanded=id;search='';tab='tracker';
      setProfileSectionOpen(id,'lifecycle',true);
      const attrBefore=profileSectionOpenAttr(id,'lifecycle');
      const rendererSource=String(window.rTracker||'');
      const directBefore=window.rTracker(entries);
      R();
      const before=document.getElementById('app').innerHTML;
      toggleCk(id,0);
      const after=document.getElementById('app').innerHTML;
      const lifecycleTag=html=>{
        const sectionNeedle='data-section-key="lifecycle"';
        const at=html.indexOf(sectionNeedle);
        if(at<0)return '';
        const start=html.lastIndexOf('<details',at);
        const end=html.indexOf('>',at);
        if(start<0||end<0)return '';
        return html.slice(start,end+1);
      };
      const lifecycleTagOpen=html=>{
        const tag=lifecycleTag(html);
        return !!tag&&tag.includes('data-section-key="lifecycle"')&&(' '+tag.replace(/\s+/g,' ')+' ').includes(' open ');
      };
      const result={
        attrBefore,
        rendererHasSectionState:rendererSource.includes('profileSectionOpenAttr'),
        directTag:lifecycleTag(directBefore),
        stateBefore:profileSectionIsOpen(id,'lifecycle'),
        directOpen:lifecycleTagOpen(directBefore),
        beforeOpen:lifecycleTagOpen(before),
        afterOpen:lifecycleTagOpen(after),
        stateAfter:profileSectionIsOpen(id,'lifecycle'),
        beforeModern:before.includes('bt3810-status')&&before.includes('bt3810-requirements'),
        afterModern:after.includes('bt3810-status')&&after.includes('bt3810-requirements')&&after.includes('aria-checked="true"'),
        checked:!!entries[0].checklist[0].done,
        expandedStill:expanded===id
      };
      entries=oldEntries;expanded=oldExpanded;search=oldSearch;tab=oldTab;R();
      return result;
    })()`,sandbox);
    assert(sectionStateRegression.attrBefore===' open','profileSectionOpenAttr did not report open before render: '+sectionStateRegression.attrBefore);
    assert(sectionStateRegression.rendererHasSectionState,'Registered window.rTracker is not the section-state-aware renderer');
    assert(sectionStateRegression.stateBefore,'Centralized lifecycle state was not open before toggle');
    assert(!sectionStateRegression.directOpen,'Removed 7-step lifecycle must not render even when its saved section state is open');
    assert(sectionStateRegression.beforeModern,'R() must render the simple status and Requirements card');
    assert(sectionStateRegression.stateAfter,'Centralized lifecycle state was lost after checklist toggle/full render cycle');
    assert(sectionStateRegression.afterModern,'Requirements checkbox and simple status must remain after checklist toggle');
    assert(sectionStateRegression.checked,'Checklist state did not toggle during lifecycle persistence regression');
    assert(sectionStateRegression.expandedStill,'Bank card did not remain expanded during lifecycle persistence regression');
    assert(appSource.split('function rTracker(sorted)').length-1===1,'Active tracker renderer count is not exactly one');
    assert(appSource.split('function rTrackerLegacy(sorted)').length-1===1,'Legacy tracker fallback count is not exactly one');
    assert(appSource.includes("typeof window.rTracker==='function'?window.rTracker:rTrackerLegacy"),'R() does not explicitly select the active tracker renderer');
    assert(appSource.includes('if(!btNavigationRestoring){captureProfileSectionState();window.btCaptureRadarDisclosures?.();}'), 'R() does not snapshot nested section state before rebuilding HTML');
    const stateRoundTrip=vm.runInContext(`(function(){
      setProfileSectionOpen('UI-STATE-1','lifecycle',true);
      const before=profileSectionIsOpen('UI-STATE-1','lifecycle')&&profileSectionOpenAttr('UI-STATE-1','lifecycle')===' open';
      const oldQS=document.querySelectorAll;
      document.querySelectorAll=function(sel){
        if(sel==='details.profile-section[data-entry-id][data-section-key]'){
          return [{open:true,getAttribute:function(k){return k==='data-entry-id'?'UI-STATE-2':(k==='data-section-key'?'history':'')}}];
        }
        return [];
      };
      captureProfileSectionState();
      document.querySelectorAll=oldQS;
      return before&&profileSectionIsOpen('UI-STATE-2','history');
    })()`,sandbox);
    assert(stateRoundTrip,'Profile subsection open state does not survive capture/restore');
    const activeRendererState=vm.runInContext(`(function(){
      const oldEntries=entries,oldExpanded=expanded,oldSearch=search;
      const sample={id:'UI-STATE-3',bank:'State Bank',accountType:'personal',opened:'2026-09-01',closed:'',bonus:100,checklist:[{text:'Test requirement',done:false}],customTimers:[],notes:'',churnable:true};
      entries=[sample];expanded=sample.id;search='';
      setProfileSectionOpen(sample.id,'lifecycle',true);
      const before=window.rTracker(entries).includes('bt3810-detail')&&!window.rTracker(entries).includes('data-section-key="lifecycle" open');
      toggleCk(sample.id,0);
      const after=expanded===sample.id&&profileSectionIsOpen(sample.id,'lifecycle')&&document.getElementById('app').innerHTML.includes('bt3810-detail')&&document.getElementById('app').innerHTML.includes('aria-checked="true"');
      entries=oldEntries;expanded=oldExpanded;search=oldSearch;
      return before&&after;
    })()`,sandbox);
    assert(activeRendererState,'Redesigned Requirements must preserve completed checklist after rerender without reintroducing legacy lifecycle');
    const contrastCss=fs.readFileSync('style.css','utf8');
    assert(contrastCss.includes('v3.4.29 interaction + dark prompt contrast hardening'),'Dark prompt contrast hardening marker missing');
    for(const selector of ['.cbox,.dd-box,.rcv-box,.ow-box,.fee-box,.close-modal','.dd-input,.rcv-box input','.crow .c-c','.crow .c-g','.ckb.dn']){
      assert(contrastCss.includes(selector),'Dark prompt/checklist contrast coverage missing: '+selector);
    }
    assert(!app.innerHTML.includes('<span>Phone</span>'),'Phone bottom tab is still rendered');
    const darkCss=fs.readFileSync('style.css','utf8');
    assert(darkCss.includes('v3.4.29 Midnight professional dark theme'),'Midnight dark theme release marker missing');
    assert(darkCss.includes('--bg:#060A11')&&darkCss.includes('--card:#0D1420')&&darkCss.includes('color-scheme:dark'),'Core dark theme palette is incomplete');
    assert(darkCss.includes('.modal,.dd-box')&&darkCss.includes('.clean-plan-card')&&darkCss.includes('.dp-summary'),'Dark theme does not cover modal, T&C archive, and datapoint surfaces');
    assert(darkCss.includes('v3.4.29 expanded bank detail dark-surface hardening'),'Expanded bank detail dark theme marker missing');
    for(const selector of ['.profile-section,.profile-section-body','.bt-life,.bt-life-step','.profile-summary-item','.ck li,.tm li']){
      assert(darkCss.includes(selector),'Expanded bank detail dark coverage missing: '+selector);
    }
    const churnListNoLegacy=vm.runInContext(`(function(){
      const old=entries;
      const wording='Not eligible if you closed a consumer checking account within the past 12 months.';
      entries=[
        {bank:'Eligibility Rule Bank',accountType:'personal',opened:'2026-01-01',closed:'2026-02-01',bonus:250,churnable:true,churnability:'repeatable',tcSourceRaw:wording,eligibilityRules:[{id:'closed12',basis:'account-closed',periodValue:12,periodUnit:'months',scope:'consumer-checking',evidenceText:wording,evidenceSource:'official-promotion-terms'}]},
        {bank:'Legacy Cooldown Bank',accountType:'personal',closed:'2026-03-01',bonus:300,churn:'2',churnable:true,churnability:'repeatable'}
      ];
      const out=getChurnSuggestions();
      entries=old;
      return out;
    })()`,sandbox);
    assert(churnListNoLegacy.length===2&&churnListNoLegacy.some(x=>x.bank==='Eligibility Rule Bank')&&churnListNoLegacy.some(x=>x.bank==='Legacy Cooldown Bank'),'Least-days-to-churn did not combine verified eligibility entries with closed legacy cooldown records');
    const localNow=new Date(),pad=n=>String(n).padStart(2,'0'),localToday=`${localNow.getFullYear()}-${pad(localNow.getMonth()+1)}-${pad(localNow.getDate())}`;
    assert(vm.runInContext('td()',sandbox)===localToday,'Today default is not based on the local calendar date');
    assert(vm.runInContext("addD('2026-03-08',1)",sandbox)==='2026-03-09','Calendar-day addition failed across DST start');
    assert(vm.runInContext("addD('2026-11-01',1)",sandbox)==='2026-11-02','Calendar-day addition failed across DST end');
    assert(vm.runInContext("addM('2026-01-31',1)",sandbox)==='2026-02-28','Month-end addition did not clamp to February');
    assert(vm.runInContext("taxReady({bonus:250,bonusRecd:'2026-09-01',closed:''})",sandbox)===true,'Received bonus on an open account was omitted from tax export');
    const safeCell=vm.runInContext("csvCell('=HYPERLINK(\"https://bad.test\")')",sandbox);
    assert(safeCell.startsWith("\"'="),'CSV formula-injection guard failed');
    const quotedCell=vm.runInContext("csvCell('Bank \"Quoted\"\\nLine')",sandbox);
    assert(quotedCell.includes('""Quoted""')&&quotedCell.includes('\n'),'CSV quote/line-break escaping failed');
    const openTaxCsv=vm.runInContext(`(function(){const old=entries;entries=[{bank:'Open Bonus Bank',bonus:275,bonusRecd:'2026-09-01',opened:'2026-08-01',closed:'',dataPoint:'DD'}];const out=buildTaxCSV(2026);entries=old;return out})()`,sandbox);
    assert(openTaxCsv.includes('Open Bonus Bank')&&!openTaxCsv.includes('—'),'Open-account received bonus did not export cleanly');
    const beforeRestoreStage=localStorage.getItem('bt_e_v4');
    const restorePlan=sandbox.stagePortableRestore({entries:[{id:'CIT-P-01',bank:'Citi',accountType:'personal',bonus:100,opened:'2026-01-01',bonusRecd:'2026-02-01',churn:'1',churnable:true,churnability:'repeatable',churnBasis:'bonus',sourceEligibilityBasis:'bonus-received'}],userDatapoints:[],communityDatapoints:[],bankReqs:{},phoneBook:[],profileEvents:[],offerHistory:{}});
    assert(restorePlan.entries.length===1&&restorePlan.entries[0].id==='CIT-P-01','Restore staging did not preserve an existing entry ID');
    assert(localStorage.getItem('bt_e_v4')===beforeRestoreStage,'Restore staging wrote storage before commit');
    const multiRuleDate=vm.runInContext(`(function(){
      const e={churnable:true,churnability:'repeatable',bonusRecd:'2026-06-01',closed:'2027-08-01',eligibilityRules:[
        {id:'bonus24',basis:'bonus-received',periodValue:24,periodUnit:'months',evidenceText:'Not eligible if you received a checking bonus within the past 24 months.',evidenceSource:'official-promotion-terms'},
        {id:'closed12',basis:'account-closed',periodValue:12,periodUnit:'months',evidenceText:'Not eligible if you closed a checking account within the past 12 months.',evidenceSource:'official-promotion-terms'}
      ]};
      return {official:btOfficialEligibilityDate(e),safe:nextReopen(e),policy:normalizeLifecycleEntry({...e}).churnTrackingPolicy};
    })()`,sandbox);
    assert(multiRuleDate.official==='2028-08-01'&&multiRuleDate.safe==='2028-08-03'&&/multi-rule/.test(multiRuleDate.policy),'Multi-rule churn countdown did not use the latest actual clearing date');

    const lafBuffer=sandbox.normalizeLifecycleEntry({bank:'Lafayette Federal Credit Union',opened:'2026-10-31',bonus:250,analyzedTC:'Boost300 qualified direct deposit'});
    assert(sandbox.BTCloseRules.ruleDays(lafBuffer)===0&&!sandbox.safeCloseDate(lafBuffer),'Lafayette fee-only terms must not generate a contractual bonus-retention hold');

    const replacementIds=vm.runInContext(`(function(){
      const keep=entries;
      entries=[
        {id:'WF-P-OLD',bank:'Wells Fargo',accountType:'personal',opened:'2025-01-01',closed:'2025-03-01'},
        {id:'WF-B-OLD',bank:'Wells Fargo Business Checking',accountType:'business',opened:'2025-01-01',closed:'2025-03-01'},
        {id:'CITI-P-OLD',bank:'Citi',accountType:'personal',opened:'2025-01-01',closed:'2025-03-01'}
      ];
      const ids=getManualReplacementCandidates({bank:'Wells Fargo',accountType:'personal'},'').map(x=>x.id);
      entries=keep;return ids;
    })()`,sandbox);
    assert(replacementIds.length===1&&replacementIds[0]==='WF-P-OLD','Re-churn replacement picker exposed a different bank or account type');

    const tcStorageLifecycle=vm.runInContext(`(function(){
      localStorage.removeItem('bt_tc_archive_v1');
      const t1='Storage Test Bank consumer checking offer. Not eligible if you received a Storage Test Bank checking bonus within the past 12 months. Complete qualifying requirements after account opening. Official promotional terms and fee schedule were reviewed for this cycle.';
      const e1={id:'ST-P-01',bank:'Storage Test Bank',accountType:'personal',opened:'2026-01-01',bonus:200,churnable:true,churnability:'repeatable',tcSourceRaw:t1,termsVerifiedAt:'2026-01-01',promoSourceUrl:'https://example.test/promo1',feeScheduleSourceUrl:'https://example.test/fees1',eligibilityRules:[{id:'bonus12',basis:'bonus-received',periodValue:12,periodUnit:'months',scope:'consumer-checking',evidenceText:'Not eligible if you received a Storage Test Bank checking bonus within the past 12 months.',evidenceSource:'official-promotion-terms'}]};
      const first=saveTermsArchiveForNewCycle(e1,'new-cycle');
      const editAttempt=saveTermsArchiveForNewCycle({...e1,notes:'edited existing cycle'},'edit-existing');
      const t2='Storage Test Bank consumer checking offer for a later cycle. Not eligible if you received a Storage Test Bank checking bonus within the past 24 months. Complete qualifying requirements after account opening. Official promotional terms and fee schedule were reviewed for the new cycle.';
      const e2={...e1,opened:'2028-02-01',bonus:300,tcSourceRaw:t2,termsVerifiedAt:'2028-02-01',promoSourceUrl:'https://example.test/promo2',eligibilityRules:[{id:'bonus24',basis:'bonus-received',periodValue:24,periodUnit:'months',scope:'consumer-checking',evidenceText:'Not eligible if you received a Storage Test Bank checking bonus within the past 24 months.',evidenceSource:'official-promotion-terms'}]};
      const replaced=saveTermsArchiveForNewCycle(e2,'replacement-cycle');
      const bucket=termsArchiveRows()[0];
      return{first,editAttempt,replaced,currentOpened:bucket?.current?.opened,currentBonus:bucket?.current?.bonus,versions:bucket?.versions?.length||0,oldText:bucket?.versions?.[0]?.tcSourceRaw||'',newText:bucket?.current?.tcSourceRaw||'',view:rTermsStorage()};
    })()`,sandbox);
    assert(tcStorageLifecycle.first===true&&tcStorageLifecycle.editAttempt===true,'Existing-cycle correction must preserve a new revision');
    assert(tcStorageLifecycle.replaced===true&&tcStorageLifecycle.currentOpened==='2028-02-01'&&tcStorageLifecycle.currentBonus===300,'New bonus cycle did not replace Current T&C');
    assert(tcStorageLifecycle.versions===2&&/12 months/.test(tcStorageLifecycle.oldText)&&/24 months/.test(tcStorageLifecycle.newText),'Original terms and corrected cycle must both survive replacement');
    assert(/T&C Archive/.test(tcStorageLifecycle.view)&&/Previous T&C cycles/.test(tcStorageLifecycle.view),'T&C Archive tab did not render current and historical terms');

    const report=sandbox.btRunFullRegressionTests();
    assert(report.ok,`Full regression failed: ${JSON.stringify(report)}`);
    assert(report.total>=9,`Core close-rule checks must include fee-only retirement and genuine clawback coverage: ${report.total}`);
    const academyValid='Academy Bank Elite Investment Checking. $100 opening balance required. To receive $500 bonus, open a new Elite Investment Checking Account, make at least four direct deposits totaling $10,000 and enroll in Online Banking within 90 days of account opening. The bonus will be deposited within 60 days. Offer expires May 15, 2026.';
    const academyOk=sandbox.tcV3Analyze(academyValid,{noGlobalFallback:true});
    assert(academyOk.bank==='Academy Bank'&&academyOk.bonus===500&&(academyOk.bankRulesApplied||[]).includes('Academy Bank Elite Investment Checking'),'Valid Academy saved offer did not match');
    const academyNegated=sandbox.tcV3Analyze('Academy Bank Elite Investment Checking. There is no $500 bonus. $100 opening balance required. Make four direct deposits totaling $10,000 and enroll in Online Banking within 90 days.',{noGlobalFallback:true});
    assert(Number(academyNegated.bonus||0)===0&&!(academyNegated.bankRulesApplied||[]).includes('Academy Bank Elite Investment Checking'),'Negated Academy offer still produced a bonus');
    const academyAltered=sandbox.tcV3Analyze('Academy Bank Elite Investment Checking. Earn a $300 bonus. $100 opening balance required. Make four direct deposits totaling $10,000 and enroll in Online Banking within 90 days.',{noGlobalFallback:true});
    assert(Number(academyAltered.bonus||0)!==500&&!(academyAltered.bankRulesApplied||[]).includes('Academy Bank Elite Investment Checking'),'Altered Academy offer incorrectly reused the saved $500 profile');
    const moneyPassOther=sandbox.tcV3Analyze('Ally Bank checking with MoneyPass access. $100 opening balance required. Make four direct deposits totaling $10,000 and enroll in Online Banking within 90 days.',{noGlobalFallback:true});
    assert(moneyPassOther.bank!=='Academy Bank'&&!(moneyPassOther.bankRulesApplied||[]).includes('Academy Bank Elite Investment Checking'),'MoneyPass cross-bank text falsely matched Academy');
    const academyConditional=sandbox.tcV3Analyze(academyValid+' Offer is not available to existing customers who received a checking bonus in the past 12 months.',{noGlobalFallback:true});
    assert(academyConditional.bonus===500,'Legitimate conditional Academy exclusion was mistaken for a no-bonus offer');
    const wells='Wells Fargo business checking offer. To receive the $400 bonus, bonus offer code must be used when opening a new eligible business checking account by May 5, 2026. Eligible accounts include Initiate Business Checking, Navigate Business Checking or Optimize Business Checking. Deposit $2,500 or more by day 30 from account opening and maintain a minimum daily collected balance of $2,500 through day 60 after account opening. Bonus deposited within 30 days after the 60-day qualification period.';
    const wr=sandbox.tcV3Analyze(wells,{noGlobalFallback:true});
    assert(wr.bank==='Wells Fargo','Wells Fargo rule failed');
    assert(!(wr.bankRulesApplied||[]).includes('Chase Business Checking'),'Chase rule contaminated Wells Fargo analysis');
    sandbox.tcV3ClearChurnProfiles();
    const businessProfile=sandbox.tcV3Analyze(wells,{noGlobalFallback:true});
    sandbox.tcV3SaveChurnProfile(businessProfile);
    assert(sandbox.tcV3FindChurnProfile('Wells Fargo','consumer checking','personal')===null,'Business analyzer memory leaked into personal Wells profile lookup');
    const wellsConsumer='Account opening bonus disclosure. To be eligible: Offer is for new consumer checking customers only. Offer is not available to customers that received a bonus for a Wells Fargo consumer checking account within the past 12 months, are Wells Fargo employees, or are non-resident aliens or foreign entities signing IRS Form W-8. To receive the $400 bonus: you must use your bonus offer code when opening a new Wells Fargo consumer checking account by August 18, 2026 and receive $1,000 or more in qualifying electronic deposits within 90 calendar days of account opening. A qualifying electronic deposit is a posted direct deposit through ACH, an instant payment through RTP or FedNow, or an electronic credit from a third party service to your debit card using the Visa or Mastercard network. Transfers from one account to another, mobile deposits, Zelle, or deposits made at a branch or ATM are not considered a qualifying electronic deposit. Once you have met all requirements, we will deposit the bonus into your new account within 30 calendar days. Your new account must stay open through the time we attempt to deposit the bonus. See the Consumer Account Fee and Information Schedule for the applicable monthly service fee and options to avoid it. The actions required for this bonus are separate from the actions available to avoid the monthly service fee.';
    const wc=sandbox.tcV3Analyze(wellsConsumer,{noGlobalFallback:true});
    assert(wc.bank==='Wells Fargo'&&wc.accountType==='personal'&&wc.bonus===400,'Wells consumer identification failed');
    assert(wc.reqMoney===1000&&wc.reqIsTotal===true&&wc.reqDays===90,'Wells consumer $1,000 / 90-day requirement failed');
    assert(Number(wc.fundedDays||0)===0&&Number(wc.holdDays||0)===0&&Number(wc.minHoldDays||0)===0,'Wells consumer received false funding/hold requirements');
    assert(wc.closeRestrictionType==='payout-only'&&wc.closeBufferDays===0,'Wells consumer payout-only close rule failed');
    assert(wc.churnable===true&&wc.churnability==='repeatable'&&wc.churn==='1'&&wc.churnBasis==='bonus'&&wc.sourceEligibilityBasis==='bonus-received'&&wc.churnBufferDays===2,'Wells tracker churn countdown is not anchored to the source bonus-received rule');
    assert(/not stated in bonus disclosure/i.test(wc.monthlyFeeYNText||''),'Wells fee disclosure was invented instead of deferred to the separate fee schedule');
    const wt=sandbox.tcV3MakeSuggestedTimers(wc,'2026-08-10');
    assert(wt.some(t=>/\$1,000 qualifying electronic deposits/i.test(t.text)&&Number(t.daysRequired)===90),'Wells requirement timer missing');
    assert(!wt.some(t=>/funding|maintain|required balance|hold/i.test(t.text)),'Wells false funding/hold timer survived');
    assert(!wt.some(t=>/payout/i.test(t.text)&&t.startDate==='2026-08-10'),'Payout timing was incorrectly anchored to account opening');
    assert(!wt.some(t=>sandbox.timerCategory(t)==='openby'),'Offer open-by timer remained active after the account was already opened');
    const payoutAfterMet=sandbox.tcV3MakeSuggestedTimers({...wc,reqMet:'2026-08-20'},'2026-08-10');
    assert(payoutAfterMet.some(t=>sandbox.timerCategory(t)==='payout'&&t.startDate==='2026-08-20'&&Number(t.daysRequired)===30),'Wells payout deadline was not anchored to requirement-met date');
    const repaired=sandbox.normalizeLifecycleEntry({bank:'Wells Fargo',accountType:'personal',bonus:400,opened:'2026-08-10',dataPoint:'DD $1,000 within 90 days',reqDays:90,analyzedTC:'Wells Fargo consumer checking $400 bonus. $1,000 qualifying electronic deposits within 90 calendar days. Bonus within 30 calendar days after requirements are met. Received a Wells Fargo consumer checking bonus within past 12 months.',fundedDays:30,holdDays:60,minHoldDays:60,customTimers:[{text:'Deposit new money / funding deadline',startDate:'2026-08-10',daysRequired:30,date:'2026-09-09'},{text:'Maintain required balance / hold check',startDate:'2026-08-10',daysRequired:60,date:'2026-10-09'},{text:'Bonus requirement deadline',startDate:'2026-08-10',daysRequired:90,date:'2026-11-08'},{text:'Bonus payout watch',startDate:'2026-08-10',daysRequired:120,date:'2026-12-08'}]});
    assert(repaired.fundedDays===0&&Number(repaired.holdDays||0)===0&&repaired.minHoldDays===0,'Existing Wells consumer record was not repaired');
    assert(repaired.customTimers.length===1&&sandbox.timerCategory(repaired.customTimers[0])==='requirement','Existing Wells bad timers were not cleaned');
    assert(sandbox.timerStatusMeta(repaired).label==='Requirement Due','Custom Timer badge was not replaced with semantic status');
    assert(!sandbox.lifecycleSteps(repaired).some(x=>x.key==='funded'),'Optional Funded lifecycle step still appears for Wells');
    assert(sandbox.requirementSummaryForEntry(repaired).includes('$1,000'),'Professional requirement summary missing');
    assert(sandbox.monthlyFeePlanForEntry(repaired).chip==='Fee Schedule','Wells separate fee schedule was not shown professionally');
    const preBonusPlan=sandbox.closePlanForEntry(repaired);
    assert(preBonusPlan.rows.some(x=>x.label==='Earliest close'&&x.value==='After $400 posts'),'Wells earliest-close summary is still contradictory');
    const eligibility=sandbox.normalizeLifecycleEntry({...repaired,reqMet:'2026-08-20',bonusRecd:'2026-09-01',closed:'2026-09-10'});
    assert(sandbox.nextReopen(eligibility)==='2027-09-03'&&sandbox.churnReadyDate(eligibility)==='2027-09-03','Wells churn countdown did not start from the source bonus-received date');
    const genericRepeat=sandbox.normalizeLifecycleEntry({bank:'Generic Repeat Bank',accountType:'personal',bonus:200,opened:'2026-01-01',bonusRecd:'2026-02-01',closed:'2026-03-05',churnable:true,churnability:'repeatable',churn:'2',churnPeriodValue:24,churnPeriodUnit:'months',churnBasis:'bonus',sourceEligibilityBasis:'bonus-received',churnBufferDays:10,eligibilityEvidenceText:'Not eligible if you received a Generic Repeat Bank checking bonus within the past 24 months.',eligibilityEvidenceSource:'official-promotion-terms'});
    assert(genericRepeat.churnBasis==='bonus'&&genericRepeat.sourceEligibilityBasis==='bonus-received'&&genericRepeat.churnBufferDays===2,'Repeatable entry did not preserve source eligibility basis + buffer');
    assert(sandbox.nextReopen(genericRepeat)==='2028-02-03','Generic churn timer did not start from its saved bonus-received basis');
    const legacyUnknownBasis=sandbox.normalizeLifecycleEntry({bank:'Pending Eligibility Bank',bonus:100,bonusRecd:'2026-04-01',closed:'2026-04-10',churnable:true,churnability:'repeatable',churn:'1'});
    assert(sandbox.nextReopen(legacyUnknownBasis)==='2027-04-12','Closed legacy churn record did not fall back conservatively from its saved close date');
    sandbox.openAdd();
    sandbox.btModalSet('bank','Wells Fargo');sandbox.btModalSet('accountType','personal');sandbox.btModalSet('bonus','400','number');sandbox.setModalChurnability('repeatable');sandbox.setModalChurnRule('1');sandbox.setModalChurnBasis('bonus');sandbox.btModalSet('opened','2026-08-10');sandbox.btModalSet('monthlyFeeYNText','Not stated in bonus disclosure — separate Wells Fargo fee schedule applies');sandbox.btModalSet('avoidMonthlyFeeText','Review the Wells Fargo Consumer Account Fee and Information Schedule.');vm.runInContext("modal.churnPeriodValue=12;modal.churnPeriodUnit='months';modal.eligibilityEvidenceText='Not eligible if you received a Wells Fargo consumer checking bonus within the past 12 months.';modal.eligibilityEvidenceSource='official-promotion-terms'",sandbox);
    sandbox.btWizardStep(1);
    const wizardBasics=sandbox.rModal();
    assert(/Can this bonus be earned again\? \*/.test(wizardBasics)&&/(?:Eligibility clock starts from|Restriction 1 clock)/.test(wizardBasics)&&/Edit eligibility rules/.test(wizardBasics)&&/Eligibility rule/.test(wizardBasics)&&!/Churn T&C (?:verified|not verified)/.test(wizardBasics),'Guided editor did not show the recorded eligibility rule cleanly');
    sandbox.btWizardStep(4);
    const wizardReview=sandbox.rModal();
    assert(/Future eligibility/.test(wizardReview)&&/12 months after bonus payout received \+ 2-day safety buffer/.test(wizardReview),'Guided review did not show the recorded source-based eligibility policy');

    const fourLeaf='FourLeaf Checking Up to $550 Bonus Offer. Open a Free Checking, Smart Checking, or Student Checking account between February 2, 2026 and December 31, 2026. Have a Qualifying Direct Deposit post within ninety (90) calendar days of account opening. A Qualifying Direct Deposit is a recurring electronic deposit of a paycheck, pension, or government benefits of $500.00 or more. The First Direct Deposit Bonus of $350 will be deposited within sixty (60) calendar days following the initial Qualifying Direct Deposit. Continue to have a Qualifying Direct Deposit for twelve (12) consecutive months for an additional $100 and twenty-four (24) consecutive months for another $100. The checking account must remain open and in good standing up to and including the date each bonus is deposited. You must not have previously received a new checking account opening related bonus from FourLeaf.';
    const fr=sandbox.tcV3Analyze(fourLeaf,{noGlobalFallback:true});
    assert(fr.bank==='FourLeaf','FourLeaf bank identification failed');
    assert(fr.bonus===550,'FourLeaf bonus amount failed');
    assert(fr.reqMoney===500&&fr.reqDays===90,'FourLeaf $500 / 90-day requirement failed');
    assert(fr.closeRestrictionType==='payout-only'&&Number(fr.minHoldDays||0)===0,'FourLeaf payout-only close rule failed');
    assert(fr.churnable===false&&fr.churnability==='not-repeatable','FourLeaf lifetime-like churn restriction failed');
    assert(/24 consecutive/i.test(fr.actionPlan||''),'FourLeaf 24-month milestone plan missing');
    assert(typeof sandbox.churnDecisionForEntry==='function'&&typeof sandbox.hasSavedChurnDecision==='function','Churnability intake helpers missing');
    assert(sandbox.hasSavedChurnDecision({bank:'Repeat Bank',churnable:true,churnability:'repeatable',churn:'2',churnPeriodValue:24,churnPeriodUnit:'months',sourceEligibilityBasis:'bonus-received',eligibilityEvidenceText:'Not eligible if you received a Repeat Bank checking bonus within the past 24 months.',eligibilityEvidenceSource:'official-promotion-terms'})===true,'T&C-backed repeatable decision was not recognized');
    assert(sandbox.hasSavedChurnDecision({bank:'Repeat Bank',churnable:true,churnability:'repeatable',churn:'2',sourceEligibilityBasis:'bonus-received'})===true,'A structurally complete recorded rule still required separate verification evidence');
    assert(sandbox.hasSavedChurnDecision({bank:'Unknown Bank',churn:'',churnability:''})===false,'Unknown churnability was incorrectly accepted');
    const gate=vm.runInContext(`(function(){
      const before=entries.length;
      openAdd();modal.bank='Gate No Rule Bank';modal.bonus=100;modal._skipDuplicateCheck=true;modal._skipManualReplacePrompt=true;
      const noRuleSaved=saveEntry();const noRule=entries.find(x=>x.bank==='Gate No Rule Bank');
      openAdd();modal.bank='Gate Recorded Bank';modal.bonus=100;modal.opened='2026-01-01';modal._openingExceptionReason='Synthetic legacy opening confirmed';modal._skipDuplicateCheck=true;modal._skipManualReplacePrompt=true;
      modal.churnable=true;modal.churnability='repeatable';modal.churn='2';modal.churnPeriodValue=24;modal.churnPeriodUnit='months';setModalChurnBasis('bonus');
      const recordedSaved=saveEntry();const recordId=entries.find(x=>x.bank==='Gate Recorded Bank')?.id;if(recordId){openRcv(recordId);rcvPrompt.date='2026-02-01';rcvPrompt.confirmed=true;rcvPrompt.paymentMode='final';rcvPrompt.exceptionReason='Synthetic actual receipt with unknown completion date';rcvSubmit();cfm=null;}const recorded=entries.find(x=>x.bank==='Gate Recorded Bank');
      return{before,noRuleSaved,noRule,recordedSaved,recorded,noRuleDate:churnReadyDate(noRule),recordedDate:churnReadyDate(recorded)};
    })()`,sandbox);
    assert(gate.noRuleSaved===true&&gate.noRule&&gate.noRuleDate==='','A bank without an eligibility rule was blocked or received an invented date');
    assert(gate.recordedSaved===true&&gate.recorded?.churnability==='repeatable'&&gate.recorded?.churnBasis==='bonus','A complete recorded repeatable rule was not saved');
    assert(gate.recordedDate==='2028-02-03','A complete recorded rule did not calculate without a separate verification step');
    const nonrepeat=vm.runInContext(`(function(){
      openAdd();modal.bank='Lifetime Unique Credit Union';modal.bonus=50;modal._skipDuplicateCheck=true;modal._skipManualReplacePrompt=true;modal.churnable=false;modal.churnability='not-repeatable';modal.churnReason='One-time offer';modal.eligibilityEvidenceText='This bonus is available once per lifetime and is not repeatable.';modal.eligibilityEvidenceSource='official-promotion-terms';
      const saved=saveEntry();const created=entries.find(x=>x.bank==='Lifetime Unique Credit Union');return{saved,created};
    })()`,sandbox);
    assert(nonrepeat.saved===true&&nonrepeat.created?.churnable===false&&nonrepeat.created?.churn==='', 'Non-repeatable decision was not saved correctly');
    const closedFourLeaf=sandbox.normalizeLifecycleEntry({
      bank:'FourLeaf Bank',accountType:'personal',id:'FOURLEAF-ARCHIVE',
      opened:'2026-07-21',reqMet:'2026-07-25',bonusRecd:'2026-08-01',closed:'2026-08-06',
      bonus:350,churn:'2',churnable:false,churnability:'not-repeatable',
      eligibilityText:'Not eligible if you previously received a new checking account opening related bonus from FourLeaf.',eligibilityEvidenceText:'Not eligible if you previously received a new checking account opening related bonus from FourLeaf.',eligibilityEvidenceSource:'official-promotion-terms'
    });
    assert(closedFourLeaf.archived===true&&closedFourLeaf.lifecycleState==='archived-nonrepeatable','Closed FourLeaf record was not marked archived');
    assert(closedFourLeaf.churn==='', 'Archived FourLeaf record kept a churn rule');
    assert(sandbox.status(closedFourLeaf)==='ARCHIVED','Closed non-repeatable entry did not show Archived');
    assert(sandbox.nextReopen(closedFourLeaf)==='','Archived entry received a reopen date');
    assert(sandbox.churnReadyDate(closedFourLeaf)==='','Archived entry received a churn-ready date');
    assert(sandbox.closeReadiness(closedFourLeaf).label==='Closed / Archived','Archived close-readiness label is incorrect');
    const archivedPlan=sandbox.closePlanForEntry(closedFourLeaf);
    assert(archivedPlan?.chip==='Archived'&&archivedPlan?.rows?.some(x=>x.value==='Non-repeatable offer'),'Archived close plan is incorrect');
    const integrity=sandbox.backupIntegrityReport({entries:[closedFourLeaf]});
    assert(!(integrity.warnings||[]).some(x=>/missing churn rule/i.test(String(x))),'Archive incorrectly requires a churn rule');
    const close=sandbox.BTCloseRules.sanitizeEntry({bank:'Chase Biz',accountType:'business',opened:'2026-05-07',reqMet:'2026-05-29',bonusRecd:'2026-07-14',minHoldDays:90,closeFeeCountdownDays:'90',closeRuleBasis:'bonus',closeBufferDays:5,closeRestrictionType:'payout-only',closeRuleText:'Keep the account open until the bonus posts.'});
    assert(close.minHoldDays===0,'Stale Chase close countdown survived');
    assert(sandbox.BTCloseRules.safeCloseDate(close)==='2026-07-14','Payout-only close date is incorrect');
    if(typeof sandbox.R==='function')sandbox.R();
    assert(app.innerHTML.length>1000,'Tracker failed to render after regression run');
    assert(!errors.some(x=>x.startsWith('ERROR ')),`Runtime console errors: ${errors.join(' | ')}`);
    console.log(`Full app smoke passed: ${scripts.length} runtime scripts · ${report.passed}/${report.total} regression checks · transactional restore, recorded eligibility policy, Wells consumer accuracy, FourLeaf archive, and mobile Safari release verified`);
  }catch(err){console.error(err.stack||err);process.exitCode=1}
},2200);

// The app smoke job also verifies the new one-account AI context contract.
if(require.main===module)require('./bonus-ai.test.js');
