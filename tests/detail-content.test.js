'use strict';
const assert=require('node:assert/strict');
const {sandbox,storage}=require('./full-app-smoke.test.js');
const {fixture}=require('./fixtures/financial-rules.cjs');
const before=JSON.stringify([...storage]);
const e=fixture();
Object.assign(e,{
  id:'CHA-P-01',bank:'Chase Total Checking',bonus:300,opened:'2026-10-15',
  reqDays:90,requiredDaysText:'90 calendar days',checklist:[],reqMet:'',
  customTimers:[
    {id:'req',text:'Bonus requirement deadline · complete all qualifying direct deposits',date:'2027-01-13',startDate:'2026-10-15',daysRequired:90,done:false},
    {id:'payout',text:'Payout review after direct deposits qualify',date:'2027-02-10',done:false}
  ]
});
e.financialRules.requirements=[{
  id:'dd10k',accountId:'checking',kind:'direct-deposit',amount:10000,
  text:'Receive qualifying direct deposits totaling $10,000 within 90 calendar days of opening.',
  timing:{basis:'opened',unit:'calendar-days',value:90}
}];
e.financialRules.accounts[0].fee={
  amount:15,currency:'USD',frequency:'monthly',
  evidence:{source:'fee-schedule',quote:'A $15 monthly fee applies.'},
  waiver:{operator:'any',evidence:{source:'fee-schedule',quote:'Fee waived with $500 electronic deposits, or $1,500 minimum daily balance, or linked checking.'},
    conditions:[
      {kind:'direct-deposit',amount:500,text:'Qualifying electronic deposits'},
      {kind:'balance-hold',metric:'minimum-daily-balance',amount:1500,text:'Minimum daily balance'},
      {kind:'relationship',text:'Linked checking'}
    ]}
};
e.monthlyFeeWaiverText='Fee waived with $500 electronic deposits, or $1,500 minimum daily balance, or linked checking.';
e.financialRules.closure.earlyCloseFee=null;
e.financialRules.closure.feeEvidence=null;
e.earlyCloseFee=0;
e.earlyTerminationFeeText='';

const requirements=sandbox.BT360.requirementRows(e);
assert.equal(requirements.count,1,'A structured requirement exists without checklist tasks');
assert.match(requirements.html,/Direct deposits totaling \$10,000/);
assert.match(requirements.html,/Due Jan 13, 2027/);
assert.doesNotMatch(requirements.html,/\$0 of \$10,000 · 0 recorded/,'Unknown actual deposit amount must not be fabricated');
assert.doesNotMatch(requirements.html,/role="progressbar"/,'Only actual deposit records may drive a progress meter');
assert.match(requirements.html,/BT360.toggleRequirement/,'Structured requirement completion is scoped to one rule');
assert.doesNotMatch(requirements.html,/Mark all requirements completed/,'One requirement cannot record all requirements done');
assert.doesNotMatch(requirements.html,/No checklist tasks saved yet/);
assert.match(sandbox.BT360.detailPanels(e),/Direct deposits totaling \$10,000/);
assert.doesNotMatch(sandbox.BT360.detailPanels(e),/bt3810-cycle|Add eligibility rule|Next bonus<\/span>/,'Active bank details must not duplicate Archive future eligibility');
assert.doesNotMatch(sandbox.BT360.detailPanels({...e,bonusRecd:'2026-11-01'}),/bt3810-cycle|Next bonus<\/span>/,'Paid but still open accounts do not show the next cycle');

// v3.8.13: open-account Key dates never shows a permanently empty Closed cell.
// Closed/cooling-down records still expose the actual date in historical details.
{
 const storedBefore=JSON.stringify([...storage]);
 const original=JSON.stringify(e);
 const dateBlock=entry=>{
  const match=sandbox.BT360.detailPanels(entry).match(/<section class="bt3810-card bt3810-dates[^"]*"[^>]*>[\s\S]*?<\/section>/);
  assert(match,'Shared Key dates card must render');
  return match[0];
 };
 const open=dateBlock({...e,closed:''});
 assert.equal((open.match(/<dt>/g)||[]).length,3,'Open account should show only opening, requirements and payment dates');
 assert.match(open,/bt3810-dates--open/,'Three-date styling is applied only to open accounts');
 assert.doesNotMatch(open,/<dt>Closed<\/dt>/,'Do not render an empty Closed date for an open bank');
 const closed=dateBlock({...e,closed:'2026-11-10'});
 assert.equal((closed.match(/<dt>/g)||[]).length,4,'Closed account keeps all four actual milestones');
 assert.match(closed,/<dt>Closed<\/dt><dd[^>]*>Nov 10, 2026<\/dd>/);
 assert.doesNotMatch(closed,/bt3810-dates--open/);
 assert.doesNotMatch(dateBlock({...e,closed:''}),/<dt>Closed<\/dt>/,'Correcting a closure restores the active display');
 assert.equal(JSON.stringify(e),original,'Date projection must not alter account history');
 assert.equal(JSON.stringify([...storage]),storedBefore,'Reading account dates must not persist any changes');
}



// v3.6.82: derived reminders and churn planner are read-only and cycle aware.
{
 const now=sandbox.td(),add=sandbox.addD;
 const requirement={id:'SYN-ALERT-REQUIREMENT',bank:'Synthetic Urgent Bank',accountType:'personal',
  opened:add(now,-2),reqDays:3,completeBonusText:'Receive qualifying direct deposits.',customTimers:[],checklist:[]};
 const waiting={id:'SYN-ALERT-PAYOUT',bank:'Synthetic Waiting Bank',accountType:'business',
  opened:add(now,-10),reqMet:add(now,-2),payoutTimingText:'Review scheduled bonus payout.',
  customTimers:[{id:'pay',kind:'payout',text:'Bonus payout review',date:add(now,2),done:false}],checklist:[]};
 const ended={...requirement,id:'SYN-ALERT-DONE',bank:'Synthetic Finished Bank',reqMet:now,bonusRecd:now};
 const fee={id:'SYN-ALERT-FEE',bank:'Synthetic Fee Bank',opened:add(now,-1),
  reqMet:now,customTimers:[{id:'fee',text:'Monthly fee review',date:add(now,2),done:false}],checklist:[]};
 const unknown={id:'SYN-ALERT-UNKNOWN',bank:'Synthetic Unknown Reopening',closed:now,bonusRecd:add(now,-20),
  opened:add(now,-50),eligibilityRules:[],customTimers:[],checklist:[]};
 const rows=[requirement,waiting,ended,fee,unknown],beforeRows=JSON.stringify(rows),beforeStorage=JSON.stringify([...storage]);
 const alerts=sandbox.BT360.upcomingReminders(rows);
 assert(alerts.some(x=>x.entryId===requirement.id&&x.kind==='requirement'), 'Upcoming confirmed requirement date missing');
 assert(alerts.some(x=>x.entryId===waiting.id&&x.kind==='payout'), 'Pending payout review missing');
 assert(alerts.some(x=>x.entryId===fee.id&&x.kind==='fee'), 'Saved fee-check reminder missing');
 assert(!alerts.some(x=>x.entryId===ended.id), 'Completed milestones still generated a reminder');
 assert(!alerts.some(x=>x.entryId===unknown.id&&x.kind==='reopen'), 'Unverified churn became an eligible alert');
 assert.equal(new Set(alerts.map(x=>x.entryId+'|'+x.kind)).size,alerts.length,'Duplicate reminder created');
 const plan=sandbox.BT360.churnReviewPlan(rows);
 assert.equal(plan.length,0,'Unverified closed account must not enter automation results');
 const markup=sandbox.BT360.churnReviewMarkup(rows);
 assert.equal(markup,'','Automation-first Archive must not render any review chores without a verified offer');
 const oldMatcher=sandbox.BTBankBonusFeed.automaticChurnMatches;
 try{
  sandbox.BTBankBonusFeed.automaticChurnMatches=()=>[{bank:unknown.bank,audience:'personal',bonus:325,officialUrl:'https://accountoffers.wellsfargo.com/checkingoffer/'}];
  const matchMarkup=sandbox.BT360.churnReviewMarkup(rows);
  assert.match(matchMarkup,/New bonus matches/);
  assert.match(matchMarkup,/\$325 potential signup bonus/);
  assert.match(matchMarkup,/Current official reward, fees and location checked/);
  assert.doesNotMatch(matchMarkup,/Next reopening reviews|Rule review needed|Review in/);
  assert(sandbox.BT360.upcomingReminders(rows).some(x=>x.kind==='offer'),'Source-verified potential new offer must produce notification');
 }finally{sandbox.BTBankBonusFeed.automaticChurnMatches=oldMatcher;}
 assert.match(sandbox.BT360.notifications(rows),/No background or push delivery/);
 assert.equal(JSON.stringify(rows),beforeRows,'Reminder or churn planner mutated financial records');
 assert.equal(JSON.stringify([...storage]),beforeStorage,'Reminder or churn planner persisted data');
}

// v3.6.21: projection-only derived deadlines and explicit global confirmation.
const syntheticDerived={...e,customTimers:[]};
const generated=sandbox.BT360.timerRows(syntheticDerived);
assert.match(generated,/data-source="saved-requirement"/,'Saved structured requirement yields a timer even without manually added timers');
assert.match(generated,/Requirement due/);
assert.match(generated,/Jan 13, 2027 · from saved offer terms/);
assert.match(generated,/not an added reminder/);
assert.match(generated,/Receive qualifying direct deposits totaling \$10,000/,'Original evidence text remains accessible');
const manual=sandbox.BT360.timerRows(e);
assert.doesNotMatch(manual,/data-source="saved-requirement"/,'Manually scheduled matching requirement deadline is not duplicated');
assert.match(sandbox.BT360.detailPanels(e),/BT360.toggleRequirement/,'Independent requirements have their own completion control');
assert.doesNotMatch(sandbox.BT360.detailPanels(e),/aria-label="Mark all requirements completed"/,'Individual evidence rows cannot mark all conditions complete');
const tasksOnly={...e,reqDays:0,completeBonusText:'',checklist:[{text:'Call bank',done:false}],financialRules:{...e.financialRules,requirements:[]}};
assert.doesNotMatch(sandbox.BT360.detailPanels(tasksOnly),/bt3621-confirm-all/,'Checklist-only records must not expose the offer-level completion action');
assert.match(sandbox.BT360.detailPanels(tasksOnly),/Call bank/,'Standalone checklist tasks remain fully accessible');
assert.equal(typeof sandbox.runBankAction,'function','Checklist edit handler remains installed');

/* v3.6.24: anchored requirement deadlines appear in the lifecycle banner
   without overriding unsupported clocks or completed milestones. */
const structuredOnly={...e,reqDays:0,requiredDaysText:'',customTimers:[]};
const structuredBanner=sandbox.BT360.detailPanels(structuredOnly);
assert.match(structuredBanner,/Due Jan 13, 2027/,'Structured deadline stays visible on the active requirement');
assert.equal((structuredBanner.match(/bt-card-deadline/g)||[]).length,1,'One exact deadline countdown is attached to the actionable task');
const doneRequirement={...structuredOnly,reqMet:'2026-10-17'};
assert.match(sandbox.BT360.detailPanels(doneRequirement),/Waiting for bonus/);
assert.match(sandbox.BT360.detailFooter(doneRequirement),/>Edit<\/button>/,'Edit retains date correction');
assert.doesNotMatch(sandbox.BT360.detailPanels(doneRequirement),/No single nonrecurring deposit target|No deposits recorded for this account cycle/);
assert.notEqual(sandbox.BT360.primaryAction(doneRequirement).label,'Mark requirements done','Already saved requirement must never ask to save again');
assert.doesNotMatch(sandbox.BT360.timerRows(doneRequirement),/data-source="saved-requirement"/,'Completed requirements cannot generate overdue pending reminders');
assert.doesNotMatch(sandbox.BT360.detailPanels(doneRequirement),/Due Jan 13, 2027/,'Completed requirement cannot appear pending');
const paidRequirement={...structuredOnly,bonusRecd:'2026-10-17'};
assert.doesNotMatch(sandbox.BT360.timerRows(paidRequirement),/data-source="saved-requirement"/,'Received bonus suppresses derived requirement reminders');

// v3.8.11: A completed bonus displays one simple next action and no
// previous-cycle clutter. All old timer facts remain available in storage.
{
 const oldTimers=[
  {id:'old-requirement',text:'Bonus requirement deadline · complete all direct deposits',date:'2026-11-08',done:false},
  {id:'old-payout',kind:'payout',text:'Bonus payout review',date:'2026-11-18',done:false},
  {id:'fee',kind:'fee',text:'Monthly service fee review',date:'2026-11-20',done:false}
 ];
 const paid={...structuredOnly,id:'SYN-PAID-CYCLE',bank:'Synthetic Checking',reqMet:'2026-10-20',
  bonusRecd:'2026-10-28',customTimers:oldTimers,eligibilityRules:[],churn:'',churnable:undefined};
 const saved=JSON.stringify(paid),beforeStorage=JSON.stringify([...storage]);
 const awaitingPayment={...paid,bonusRecd:''};
 const awaitingTile=sandbox.BT360.compactRow(awaitingPayment);
 assert.match(awaitingTile,/Waiting for bonus/,'Completed bonus shows payment as its next step');
 assert.doesNotMatch(awaitingTile,/Bonus requirement deadline|Nov 8, 2026|Overdue/,'Saved old requirement timer is not a new action');
 const paidTile=sandbox.BT360.compactRow(paid);
 assert.match(paidTile,/Bonus received/,'Paid account visibly shows its saved milestone');
 assert.doesNotMatch(paidTile,/Bonus requirement deadline|Overdue/,'Paid account has no stale requirement prompt');
 const timers=sandbox.BT360.timerRows(paid);
 assert.doesNotMatch(timers,/Nov 8, 2026|Nov 18, 2026|Requirement due|Bonus pending/);
 assert.match(timers,/Monthly service fee review/,'Recurring fee check is still available');
 const detail=sandbox.BT360.detailPanels(paid);
 assert.doesNotMatch(detail,/Next bonus|Add eligibility rule/,'Current details defer next-cycle projections to Archive');
 assert.match(detail,/Oct 28, 2026/,'Payment milestone stays recorded');
 assert.doesNotMatch(detail,/Oct 30, 2027/,'Future eligibility date belongs only in Archive');
 assert.doesNotMatch(detail,/Closing early/,'Unknown early-close fee must not appear as a warning in everyday details');
 assert.doesNotMatch(detail,/Documents &amp; activity|Previous cycle reminders|See saved requirements|Review rule|Saved terms|Activity|Advanced/);
 assert.match(sandbox.BT360.detailFooter(paid),/Review closing checks/);
 assert.match(detail,/Already closed\? Record actual closure/);
 const unverified={id:'SYN-UNVERIFIED-PAID',bank:'Unverified Synthetic Bank',opened:'2026-10-15',
  reqMet:'2026-10-20',bonusRecd:'2026-10-28',customTimers:[],checklist:[]};
 const uncertain=sandbox.BT360.detailPanels(unverified);
 assert.match(uncertain,/Not confirmed/,'Unknown next cycle must remain unconfirmed');
 assert.doesNotMatch(uncertain,/Oct 30, 2027|Rule review needed|Eligibility rule missing/);
 assert.match(sandbox.BT360.detailPanels(unverified),/startCloseFlow\(&quot;SYN-UNVERIFIED-PAID&quot;\)/,
  'An unknown future bonus rule cannot block recording an actual closure');
 assert.equal(sandbox.BT360.primaryAction(paid).label,'Review closing checks');
 const closed={...paid,closed:'2026-11-10'};
 assert.match(sandbox.BT360.detailPanels(closed),/Nov 10, 2026/);
 assert.doesNotMatch(sandbox.BT360.detailPanels(closed),/bt3810-fees|bt3810-requirements/);
 assert.doesNotMatch(sandbox.BT360.timerRows(closed),/Requirement due/);
 const pending={...paid,reqMet:'',bonusRecd:'',closed:''};
 assert.match(sandbox.BT360.timerRows(pending),/Requirement due/);
 assert.doesNotMatch(sandbox.BT360.detailFooter(pending),/Record closure/);
 assert.deepEqual(paid.customTimers,oldTimers,'The UI must not delete any old timers');
 assert.equal(JSON.stringify(paid),saved,'View projection must not change bank data');
 assert.equal(JSON.stringify([...storage]),beforeStorage,'View projection must not write storage');
}
const unanchoredTiming={...e,reqDays:90,requiredDaysText:'90 days',financialRules:{...e.financialRules,requirements:[{...e.financialRules.requirements[0],timing:{basis:'opened',unit:'business-days',value:90}}]}};
assert.doesNotMatch(sandbox.BT360.detailPanels(unanchoredTiming),/Due Jan 13, 2027/,'Do not invent a due date from an unsupported business-day clock');
assert.doesNotMatch(sandbox.BT360.timerRows({...unanchoredTiming,customTimers:[]}),/data-source="saved-requirement"/,'Unsupported clock never generates a dated timer');
const beforeBannerEntry=JSON.stringify(structuredOnly);
sandbox.BT360.detailPanels(structuredOnly);
assert.equal(JSON.stringify(structuredOnly),beforeBannerEntry,'Rendering deadline summaries never mutates saved entries');


// v3.6.25: match in-progress PDF section ordering without hiding existing actions.
const inProgressLayout=sandbox.BT360.detailPanels(e);
const sectionHeadings=[...inProgressLayout.matchAll(/<h3>([^<]+)<\/h3>/g)].map(match=>match[1]);
const reqIndex=sectionHeadings.indexOf('Requirements'),feeIndex=sectionHeadings.indexOf('Fees');
assert(reqIndex>=0&&feeIndex>reqIndex,'Simple detail must show active requirements before fees');
assert.equal(sectionHeadings.filter(title=>title==='Fees').length,1,'Monthly and required companion charges share one concise fees card');
assert.match(inProgressLayout,/Add deposit/,'Direct-deposit recorder remains available for active offers');
assert.match(inProgressLayout,/bt-card-secondary[^>]*><summary>Other active reminders/,'Secondary saved reminders are collapsed');
assert.doesNotMatch(inProgressLayout,/Previous cycle reminders/,'Prior-cycle timers do not clutter active detail');
assert.equal(typeof sandbox.runBankAction,'function','Existing reminder handler remains intact');

const fees=sandbox.BT360.feeDetail(e);
assert.match(fees,/Monthly fee<\/span><div><b[^>]*>\$15<\/b>/);
assert.match(fees,/Meet any one: \$500\+ electronic deposits/);
assert.match(fees,/View saved fee terms/);
assert.match(fees,/Fee waived with \$500 electronic deposits/,'Original fee quote stays available');
assert.match(sandbox.BT360.feeDetail(require('./fixtures/financial-rules.cjs').fixture()),/Also required: Share Savings: \$10 · membership minimum \$50/,'Companion account costs remain distinct from primary checking fee');
assert.doesNotMatch(fees,/Early closing fee|Closing early/,'Retired closing-charge rows must not appear');
assert.doesNotMatch(fees,/>This month<|Waiver not confirmed/,'Monthly/companion waiver information stays concise');
assert.doesNotMatch(fees,/Waiver on track/,'Never claim a monthly waiver from unlinked evidence');
assert.equal((fees.match(/class="bt3613-fee-line"/g)||[]).length,1,'Only recurring maintenance fees remain in the fee detail');

/* v3.8.15: historic charge values never produce a closing-fee row,
   a fee-only warning, or a localStorage write. Monthly fee stays intact. */
{
 const stored=JSON.stringify([...storage]);
 const base={...e,closed:'',bonusRecd:'',earlyCloseFee:null,earlyTerminationFeeText:''};
 const original=JSON.stringify(base);
 const feesFor=entry=>sandbox.BT360.detailPanels(entry);
 for(const fee of [null,0,25,400]){
  const record={...base,earlyCloseFee:fee,
   earlyTerminationFeeText:fee===null?'':fee===0?'No early closing fee.':'$'+fee+' early closing service fee.',
   financialRules:{...base.financialRules,closure:{...base.financialRules.closure,earlyCloseFee:fee,
    feeEvidence:{quote:fee===0?'No early closing fee.':'$'+fee+' early closing service fee.'}}}};
  assert.match(feesFor(record),/<span>Checking monthly fee<\/span><b>\$15<\/b>/,'Monthly fee must remain visible');
  assert.doesNotMatch(feesFor(record),/Closing early|Early closing fee|early-close fee|bt3810-caution/,'No closing-service-fee row for any historic charge');
  assert.doesNotMatch(sandbox.BT360.feeDetail(record),/Early closing fee|early-close fee/);
 }
 assert.equal(JSON.stringify(base),original,'No early-fee projection changes historical records');
 assert.equal(JSON.stringify([...storage]),stored,'Fee projections remain read-only');
}

// Legacy imported terms must still render after migrating to v3.6.14.
const legacy={...e,financialRules:{accounts:[{role:'primary'}],closure:{}},
 monthlyFeeAmountText:'$8 per month',monthlyFeeWaiverText:'',
 avoidMonthlyFeeText:'Waived with $500 ACH direct deposits or $1,500 average balance',
 earlyCloseFee:0,earlyTerminationFeeText:'Early account closing: $25 fee if closed within 180 days of opening.',
 closeRuleText:'',feeScheduleSourceUrl:'https://www.regions.com/personal-banking/checking/lifegreen-checking-account'};
const legacyMarkup=sandbox.BT360.feeDetail(legacy);
assert.match(legacyMarkup,/Monthly fee<\/span><div><b[^>]*>\$8<\/b>/);
assert.match(legacyMarkup,/Meet any one: Waived with \$500 ACH direct deposits · \$1,500 average balance/);
assert.doesNotMatch(legacyMarkup,/early-close fee|Early closing fee/,'Historical service charges do not return as current fee rows');
assert.doesNotMatch(legacyMarkup,/View saved closing terms/,'Original source text remains in Archive instead');
assert.match(legacyMarkup,/Fee schedule/);
assert.doesNotMatch(legacyMarkup,/>This month<|Waiver on track/);
assert.equal((legacyMarkup.match(/class="bt3613-fee-line"/g)||[]).length,1);
const savedZero={...legacy,earlyTerminationFeeText:'No early closing fee.',monthlyFeeAmountText:'No monthly service fee',
  monthlyFeeNoMonthlyServiceFee:true,avoidMonthlyFeeText:''};
assert.doesNotMatch(sandbox.BT360.feeDetail(savedZero),/No early-closing fee/);
assert.match(sandbox.BT360.feeDetail(savedZero),/>Monthly fee<\/span><div><b[^>]*>\$0<\/b>/);
const clawback={...legacy,earlyTerminationFeeText:'If the account is closed within six months, the bank will deduct the $900 bonus at closing.'};
assert.doesNotMatch(sandbox.BT360.feeDetail(clawback),/Early closing fee/,'Clawback is not a service fee');
assert.doesNotMatch(sandbox.BT360.feeDetail(clawback),/The bank may also take back the bonus/,'Clawback is evaluated in retention rules, not a monthly-fee panel');
assert.doesNotMatch(sandbox.BT360.feeDetail(clawback),/\$900 early-close fee/);
const conditionalNoFee={...legacy,earlyTerminationFeeText:'No early close fee after 180 days.'};
assert.doesNotMatch(sandbox.BT360.feeDetail(conditionalNoFee),/No early close fee|Early closing fee/,'Conditional fee-only wording is not tracked');
const cooldownNoDate={
 id:'SYNT-P-84',bank:'Synthetic Churn Test',accountType:'personal',bonus:400,
 opened:'2026-01-10',closed:'2026-05-12',churnability:'repeatable',
 eligibilityText:'A previous checking bonus within 12 months is ineligible.'
};
const coolingList=sandbox.BT360.archive([cooldownNoDate]);
assert.match(coolingList,/Last saved \$400 bonus/);
assert.match(coolingList,/A previous checking bonus within 12 months is ineligible/);
assert.match(coolingList,/Details/);
assert.doesNotMatch(coolingList,/Needs review · verify eligibility rules/);
const coolingDetail=sandbox.BT360.detailPanels(cooldownNoDate);
assert.match(coolingDetail,/Next bonus review[\s\S]*Date needs review/,'Historical account shows unknown review rather than asserting eligibility');
assert.doesNotMatch(coolingDetail,/previous checking bonus within 12 months/,'Long rule excerpts stay in Archive, not the everyday detail');
const estimatedPast={...cooldownNoDate,id:'SYNT-P-85',opened:'2020-01-01',closed:'2021-01-01',
 churn:'1',eligibilityText:'Legacy saved one-year rule, no verified supporting source.'};
const estimatedList=sandbox.BT360.archive([estimatedPast]);
assert.match(estimatedList,/<strong>0<\/strong><small>Review offer<\/small>/,'A completed recorded waiting period must be ready for current-offer review');

/* v3.8.14: direct account details retain recorded-date countdowns. */
assert.match(require('node:fs').readFileSync('app.js','utf8'),/const APP_VERSION='3\.8\.60';/,'The on-screen app version reflects this release');
assert.match(require('node:fs').readFileSync('index.html','utf8'),/app\.js\?v=3\.8\.60/,'The version label is refreshed on clients');
const archiveFutureDate='2030-01-01';
const recordedFuture=sandbox.BT360.archiveCountdown({eligible:archiveFutureDate,recorded:true});
assert(recordedFuture&&recordedFuture.days>0&&recordedFuture.caption==='days left','A recorded future date must show its countdown');
const passedRecorded=sandbox.BT360.archiveCountdown({eligible:'2020-01-01',recorded:true});
assert.equal(passedRecorded.days,0);
assert.equal(passedRecorded.caption,'Review offer','A completed waiting period must lead to a current-offer review');
assert.equal(sandbox.BT360.archiveCountdown({eligible:'',recorded:false}),null,'Missing date still uses Details');
const previewEstimate=sandbox.BT360.archive([estimatedPast]);
assert.match(previewEstimate,/class="bt3727-countdown is-recorded"/,'Saved recorded date has a prominent right-hand countdown');
assert.match(previewEstimate,/>0<\/strong><small>Review offer<\/small>/,'A completed recorded period requires review of the current offer');
assert.match(previewEstimate,/openArchived\(&quot;SYNT-P-85&quot;\)/,'Countdown remains linked to account details');
assert.match(previewEstimate,/latest eligibility rule recorded for each bank/,'The archive explains the centralized policy');
assert.equal((previewEstimate.match(/class="bt360-list-row bt3727-archive-row"/g)||[]).length,1,'Each recorded date appears only once across Archive sections');
const beforeArchiveCountdown=JSON.stringify([...storage]);
sandbox.BT360.archive([estimatedPast,cooldownNoDate]);
assert.equal(JSON.stringify([...storage]),beforeArchiveCountdown,'Countdown presentation cannot mutate stored financial records');

// Unified view regression: scope is a display filter only.
const oldAudience=sandbox.BT360.audience;
const samplePersonal={...estimatedPast,id:'VIEW-P-01',accountType:'personal'};
const sampleBusiness={...estimatedPast,id:'VIEW-B-01',accountType:'business'};
const beforeUnified=JSON.stringify([...storage]);
const originalViewPreference=storage.get('bt3628_audience_session');
try{
 sandbox.BT360.setAudience('all');
 assert(sandbox.BT360.scope(samplePersonal)&&sandbox.BT360.scope(sampleBusiness));
 assert.match(sandbox.BT360.compactRow(sampleBusiness),/bt3628-kind business/);
 assert.match(sandbox.BT360.detailHead(sampleBusiness),/Business account/);
 assert.match(sandbox.BT360.detailHead(samplePersonal),/Personal account/);
 const both=sandbox.BT360.archive([samplePersonal,sampleBusiness]);
 assert.match(both,/bt3628-kind personal/);
 assert.match(both,/bt3628-kind business/);
 sandbox.BT360.setAudience('personal');
 assert(sandbox.BT360.scope(samplePersonal)&&!sandbox.BT360.scope(sampleBusiness));
 sandbox.BT360.setAudience('business');
 assert(!sandbox.BT360.scope(samplePersonal)&&sandbox.BT360.scope(sampleBusiness));
}finally{
 sandbox.BT360.setAudience(oldAudience);
 // The test sandbox shares its Map between sessionStorage and localStorage.
 // Restore the legitimate UI-only selection preference before asserting no financial writes.
 if(originalViewPreference===undefined)storage.delete('bt3628_audience_session');
 else storage.set('bt3628_audience_session',originalViewPreference);
}
assert.equal(JSON.stringify([...storage]),beforeUnified,'View filters cannot mutate records');
const archiveRecord={...legacy,closed:'2026-10-17',bonusRecd:'2026-10-17'};
assert.doesNotMatch(sandbox.BT360.detailPanels(archiveRecord),/bt3810-fees/,'Closed records omit current-cycle fee actions');
assert.doesNotMatch(sandbox.BT360.feeDetail(archiveRecord),/\$25 early-close fee/,'Archive keeps underlying terms without a fee-service projection');

// Cooldown history uses account-specific archived evidence before newer bank
// versions, shows last-saved provenance, and never upgrades live enrolled data.
const termsBackup=storage.get('bt_tc_archive_v1');
try{
 const archivedPersonal={bank:'Synthetic Cooldown CU',accountType:'personal',entryId:'SYN-CLOSE-1',
  opened:'2026-01-01',monthlyFeeAmountText:'$8 per month',
  monthlyFeeWaiverText:'$500 monthly ACH direct deposits or $1,500 average balance',
  earlyTerminationFeeText:'$25 early closing fee within 180 days.'};
 const newerPersonal={...archivedPersonal,entryId:'SYN-NEW-2',opened:'2026-09-01',
  monthlyFeeAmountText:'$14 per month',earlyTerminationFeeText:'$35 early closing fee.'};
 const otherBusiness={...archivedPersonal,accountType:'business',monthlyFeeAmountText:'$99 per month'};
 storage.set('bt_tc_archive_v1',JSON.stringify({
  personal:{current:newerPersonal,versions:[archivedPersonal]},
  business:{current:otherBusiness,versions:[]}
 }));
 const closed={id:'SYN-CLOSE-1',bank:'Synthetic Cooldown CU',accountType:'personal',
  opened:'2026-01-01',closed:'2026-08-01',earlyCloseFee:0,financialRules:null};
 const cooldown=sandbox.BT360.feeDetail(closed);
 assert.match(cooldown,/Last saved · saved enrolled terms/,'Historical sources must be labeled');
 assert.match(cooldown,/>Monthly fee<\/span><div><b[^>]*>\$8<\/b>/,'Exact-cycle fee wins over newer version');
 assert.doesNotMatch(cooldown,/\$25 early-close fee/,'Historical source may be retained without a closing-charge UI row');
 assert.doesNotMatch(cooldown,/\$14|\$35|\$99|Not confirmed|Waiver not confirmed/,
  'Newer-cycle and business fees must not leak into the historical offer');
 assert.equal((cooldown.match(/class="bt3613-fee-line"/g)||[]).length,1);
 const latestOnly={...closed,id:'SYN-OLDER-0',opened:'2025-01-01'};
 assert.match(sandbox.BT360.feeDetail(latestOnly),/Last saved · last saved bank terms/);
 assert.match(sandbox.BT360.feeDetail(latestOnly),/\$14/,'No cycle-specific terms: use labeled last saved bank info');
 const empty={...closed,bank:'Synthetic Missing Fee CU'};
 assert.match(sandbox.BT360.feeDetail(empty),/Not listed in saved terms/);
 assert.doesNotMatch(sandbox.BT360.feeDetail(empty),/>Not confirmed<\/b>/);
 const active={...closed,closed:''};
 assert.match(sandbox.BT360.feeDetail(active),/Not confirmed/,'Open accounts do not borrow different-cycle fee terms');
 assert.doesNotMatch(sandbox.BT360.feeDetail(active),/Last saved ·/);
 const historicalSnapshot=JSON.stringify(closed);
 sandbox.BT360.feeDetail(closed);
 assert.equal(JSON.stringify(closed),historicalSnapshot,'Rendering historical terms never mutates account records');
}finally{
 if(termsBackup===undefined)storage.delete('bt_tc_archive_v1');
 else storage.set('bt_tc_archive_v1',termsBackup);
}
const legacyCompanion={...legacy,financialRules:null,monthlyFeeAmountText:'$10',
 monthlyFeeYNText:'Personal checking: $0 monthly maintenance fee. Required Share Savings: $10/month if the $50 minimum balance is not maintained.',
 monthlyFeeWaiverText:'Keep $50 in Share Savings to avoid the fee.'};
const shareMarkup=sandbox.BT360.feeDetail(legacyCompanion);
assert.match(shareMarkup,/>Monthly fee<\/span><div><b[^>]*>\$0<\/b>/,'Checking fee stays $0');
assert.match(shareMarkup,/Also required: Share Savings: \$10\/month/,'Share Savings fee remains separate');
const bonusClawback={...legacy,bank:'Synthetic Equity',bonus:400,earlyCloseFee:400,
 earlyTerminationFeeText:'400',notes:'180 day clawback',closed:'2026-09-16'};
const bonusClawbackMarkup=sandbox.BT360.feeDetail(bonusClawback);
assert.doesNotMatch(bonusClawbackMarkup,/The bank may take back up to \$400/,'Bonus clawback is separate from monthly/companion fees');
assert.doesNotMatch(bonusClawbackMarkup,/\$400 early-close fee/,
 'A clawback is not a bank early-closing service charge');

assert.equal(JSON.stringify([...storage]),before,'Fee projections never write stored records');


// Retired service fees cannot change hold or bonus-retention checks.
{
 const beforeServiceFees=JSON.stringify([...storage]);
 const base={...e,bonusRecd:'2026-10-12',closeRuleText:'Keep the account open until the bonus posts.'};
 const view=entry=>sandbox.BT360.closeCheckPresentation(entry);
 const free=view({...base,earlyCloseFee:0,earlyTerminationFeeText:'No early closing fee.'});
 const charged=view({...base,earlyCloseFee:25,earlyTerminationFeeText:'$25 closing service fee within 180 days.'});
 const unknown=view({...base,earlyCloseFee:null,earlyTerminationFeeText:''});
 for(const rows of [free,charged,unknown])assert(!rows.some(x=>/early.close fee|closing fee|service fee/i.test(x.label)),'No service-fee readiness check may reappear');
 assert.deepEqual(free.map(x=>x.ok),charged.map(x=>x.ok),'A service charge must not alter retained holding or clawback checks');
 assert.deepEqual(free.map(x=>x.ok),unknown.map(x=>x.ok),'Missing service-charge evidence must not block independently supported closure checks');
 assert.equal(JSON.stringify([...storage]),beforeServiceFees,'Service-fee retirement is read-only');
}

// A payout must not silently clear the bonus-retention check without evidence.
const payoutForRetention={...e,bonusRecd:'2026-10-12',
 financialRules:{...e.financialRules,closure:{...e.financialRules.closure,restrictionType:'payout-only',
  evidence:{source:'promotion',quote:'Keep the account open until the bonus posts.'}}}};
const retained=entry=>sandbox.BT360.closeCheckPresentation(entry).find(item=>item.label==='Bonus kept after closing');
assert.equal(retained(payoutForRetention).ok,true,'Payout-only evidence with received bonus can clear its documented restriction');
const noRetentionEvidence={...payoutForRetention,closeRuleText:'',closeRuleSourceSentence:'',
 closeRestrictionType:'none',financialRules:{...payoutForRetention.financialRules,closure:{...payoutForRetention.financialRules.closure,restrictionType:'none',evidence:null}}};
assert.equal(retained(noRetentionEvidence).ok,false,'No saved closure evidence cannot prove the bonus will be retained');
const feeOnlyRetention={...noRetentionEvidence,closeRuleText:'No early closing fee.'};
assert.equal(retained(feeOnlyRetention).ok,false,'An early-close service fee is not evidence against bonus clawback');
assert.equal(sandbox.BT360.closeCheckPresentation(feeOnlyRetention).find(x=>x.label==='Bonus kept after closing').ok,false,'No-fee alone cannot prove no clawback');
const explicitRetention={...noRetentionEvidence,closeRuleText:'No bonus clawback applies after closing.'};
assert.equal(retained(explicitRetention).ok,true,'Explicit saved no-clawback evidence may confirm retention');
assert.equal(retained({...payoutForRetention,bonusRecd:''}).ok,false,'Without received payout the retention check stays open');
assert.equal(JSON.stringify([...storage]),before,'Retention evidence review does not write stored data');
assert(!sandbox.BT360.closeCheckPresentation(noRetentionEvidence).some(x=>/closing fee|early.close fee/i.test(x.label)));


const timers=sandbox.BT360.timerRows(e);
assert.match(timers,/Requirement due/);
assert.match(timers,/Jan 13, 2027 · 90 days after opening/);
assert.match(timers,/bt3611-timer-body/);
assert.match(timers,/Bonus pending/);
assert.doesNotMatch(timers,/Due Date:|Start \+ Days:/);
assert.match(timers,/Bonus requirement deadline · complete all qualifying direct deposits/,'Full timer text preserved when expanded');

const details=sandbox.BT360.detailPanels(e);
assert.match(details,/Requirements/,'Active requirements remain visible without closure speculation');
assert.doesNotMatch(details,/After bonus payment/,'Future cycle does not crowd an active bonus');
assert.doesNotMatch(details,/Review rule/,'Known rules awaiting payout should not require needless editing');
assert.doesNotMatch(details,/>This month</);
const payoutOnly={...e,customTimers:[],payoutTimingText:'Expected within 15 days after requirements',financialRules:{...e.financialRules,payout:{text:'Expected within 15 days after requirements',timing:{basis:'reqmet',value:15,unit:'calendar-days'}}}};
assert.doesNotMatch(sandbox.BT360.timerRows(payoutOnly),/Estimated bonus arrival/,'Incomplete structured evidence must not generate a range');
assert.doesNotMatch(sandbox.BT360.timerRows(payoutOnly),/After qualification/,'Do not add a placeholder status label');
assert.doesNotMatch(sandbox.BT360.timerRows(payoutOnly),/Payout on track|Bonus received/);

assert.match(details,/<h3>Fees<\/h3>/);
assert.doesNotMatch(details,/\b(?:null|structured rule|anchor|verified \$0|provenance)\b/i);
assert.equal(typeof sandbox.BT360.openRuleEditor,'function');
assert.equal(typeof sandbox.BT360.openActivity,'function');
assert.equal(JSON.stringify([...storage]),before,'The new detail functions may not write account data');
const priorSuggestions=sandbox.getAttentionSuggestions;
sandbox.getAttentionSuggestions=()=>[{entryId:e.id,bank:e.bank,stageCode:'AWAITING_BONUS',stageLabel:'Awaiting Bonus',task:{title:'Confirm bonus payment'},dateContext:{date:'',confirmed:false}}];
try{
 const needs=sandbox.BT360.tasks([e]);
 assert.match(needs,/Waiting for bonus/,'Show actual lifecycle stage instead of missing-date status');
 assert.match(needs,/Payment date not saved/,'Missing payout clock must be separately explained');
 assert.doesNotMatch(needs,/>Needs review<\/span>/,'No generic review badge replacing lifecycle stage');
}finally{sandbox.getAttentionSuggestions=priorSuggestions}

console.log('Bonus detail v3.6.17 passed: Chase requirement, due date, zero recorded progress, compact timers, fee summary, unconfirmed close fee, rule editor, read-only data');


/* The Manage sheet must be read-only and use the same underlying action handlers. */
const vm=require('node:vm'),fs=require('node:fs');
const sheetRecord={...e,id:'CHA-P-01',bank:'Chase',reqMet:'2026-10-18',bonusRecd:'',closed:'',checklist:[],customTimers:[]};
const originalEntries=vm.runInContext('entries',sandbox),previousPrompt=sandbox.__btBankActionPrompt;
sandbox.__manageFixture=sheetRecord;
vm.runInContext('entries=[__manageFixture];window.__btBankActionPrompt=__manageFixture.id;',sandbox);
try{
  const sheet=sandbox.rBankActions();
  assert.match(sheet,/role="dialog" aria-modal="true" aria-label="Account actions"/);
  assert.match(sheet,/bt-ba-backdrop/);
  assert.match(sheet,/bt-ba-bank/);
  const footerLabel=sandbox.BT360.primaryAction(sheetRecord).label;
  assert.equal(footerLabel,'Record bonus payment','Completed requirements advance straight to the payout action');
  assert.match(sheet,/Edit account/,'Saved facts remain editable');
  assert.match(sheet,/Delete account/,'Protected deletion remains available');
  assert.doesNotMatch(sheet,/Activity|Advanced tracker tools|More account controls|<details class="bt-ba-more"/,
   'Account actions must not contain nested advanced or redundant menus');
  assert.doesNotMatch(sheet,/Add requirement|Add reminder/,'Completed bonuses should not ask for more tasks');
  assert.match(sheet,/<svg viewBox="0 0 24 24"/);
  assert.doesNotMatch(sheet,/\bREQ MET\b|REQ_MET/);
  assert.doesNotMatch(sheet,/[\u{1F300}-\u{1FAFF}]/u,'Simple account actions cannot use emoji');
  assert(sheet.lastIndexOf('Delete account')>sheet.indexOf('Edit account'),'Delete must remain separate and last');
  const theme=fs.readFileSync('redesign-v360.css','utf8');
  assert(theme.includes('#12141C')&&theme.includes('.bt-ba-delete'),'Dark manage sheet style absent');
  assert(theme.includes('env(safe-area-inset-bottom'),'iPhone safe-area inset missing');
  assert.equal(JSON.stringify([...storage]),before,'Previewing Manage wrote storage');
  assert.equal(typeof sandbox.runBankAction,'function','Existing handler must be retained');
}finally{
  sandbox.__originalEntries=originalEntries;
  vm.runInContext('entries=__originalEntries;window.__btBankActionPrompt=null;',sandbox);
  delete sandbox.__originalEntries;delete sandbox.__manageFixture;
  sandbox.__btBankActionPrompt=previousPrompt;
}
console.log('Manage sheet v3.6.13 passed: human stage, SVG icons, safe-area layout contract, no duplicate actions or storage writes');


/* v3.6.29: bank-first attention hierarchy and verified local logo registry. */
const chaseMark=sandbox.bankLogo('Chase Total Checking',true);
assert.match(chaseMark,/bank-logos\/chase\.svg/,'Chase variants share their local institution mark');
assert.match(sandbox.bankLogo('Citi Checking',true),/bank-logos\/citi\.svg/);
assert.match(sandbox.bankLogo('Wells Fargo Everyday',true),/bank-logos\/wells-fargo\.svg/);
assert.match(sandbox.bankLogo('Bank of America Business Advantage',true),/bank-logos\/bank-of-america\.svg/);
assert.match(sandbox.bankLogo('Citizens Bank',true),/bank-logos\/citizens-bank\.svg/,'Citizens receives its own logo, never Citi');
assert.doesNotMatch(sandbox.bankLogo('Citizen City Credit Union',true),/<img /,'Similar generic words do not borrow institution marks');
assert.match(sandbox.bankLogo('PNC Virtual Wallet',true),/bank-logos\/pnc\.svg/);
assert.match(sandbox.bankLogo('U.S. Bank Smartly',true),/bank-logos\/us-bank\.svg/);
assert.match(sandbox.bankLogo('Regions Bank',true),/bank-logos\/regions-bank\.svg/);
assert.match(sandbox.bankLogo('Huntington National Bank',true),/bank-logos\/huntington-bank\.svg/);
assert.doesNotMatch(sandbox.bankLogo('Fidelity Bank',true),/<img /,'Independent Fidelity-named bank must not inherit brokerage logo');
assert.doesNotMatch(sandbox.bankLogo('Central Bank of America',true),/<img /,'Embedded names are not authoritative identities');
assert.match(sandbox.bankLogo('Unknown Local Credit Union',true),/blogo/,'Unknown institutions retain initials fallback');
const originalAttention=sandbox.getAttentionSuggestions;
sandbox.getAttentionSuggestions=()=>[
 {entryId:'logo-chase',bank:'Chase',stageCode:'IN_PROGRESS',stageLabel:'In progress',task:{title:'Receive $10,000 in qualifying direct deposits'},dateContext:{confirmed:true,date:'2026-10-22'}},
 {entryId:'logo-citi',bank:'Citi',stageCode:'AWAITING_BONUS',stageLabel:'Awaiting bonus',task:{title:'Confirm bonus payment'},dateContext:{confirmed:false,date:''}}
];
try{
 const chaseRow={...e,id:'logo-chase',bank:'Chase',bonus:900,checklist:[],financialRules:{...e.financialRules,requirements:[]}};
 const citiRow={...e,id:'logo-citi',bank:'Citi',bonus:325,checklist:[],reqMet:'2026-10-10'};
 const attention=sandbox.BT360.tasks([chaseRow,citiRow]);
 assert.match(attention,/bt3729-bank-name">Chase<\/b>/,'Bank name leads the featured card');
 assert.match(attention,/bt3729-bank-name">Citi<\/b>/,'Bank name leads regular card');
 assert.match(attention,/Receive \$10,000 in qualifying direct deposits/,'Requirement remains under bank');
 assert.match(attention,/Personal · Requirement deadline: Oct 22, 2026/,'Account type and due date share the metadata line');
 assert.equal((attention.match(/\$900/g)||[]).length,1,'Featured bonus amount must not repeat in subtitles');
 assert.equal((attention.match(/\$325/g)||[]).length,1,'Regular bonus amount must not repeat in subtitles');
 assert.doesNotMatch(attention,/bt360-actions|>Details<|runNextAccountAction/,'Dashboard bank cards contain no separate action buttons');
 assert.equal((attention.match(/onclick="openAccountFromActionCenter/g)||[]).length,2,'Every current bank card opens the same detail route');
}finally{sandbox.getAttentionSuggestions=originalAttention;}
assert.equal(JSON.stringify([...storage]),before,'Logo and attention projections are read-only');
console.log('Bank logo and attention hierarchy regression passed');

{
 const original=sandbox.btLifecycleStageForEntry;
 try{
  const sample={...doneRequirement,closed:'',bonusRecd:'',checklist:[{id:'ongoing',text:'Ongoing task',done:false}]};
  const before=JSON.stringify(sample);
  sandbox.btLifecycleStageForEntry=()=>({code:'ACTION_NEEDED',kind:'requirement',label:'Action needed'});
  const footer=sandbox.BT360.detailFooter(sample);
  assert.match(footer,/Record bonus payment/);assert.match(footer,/openRcv\(/);assert.doesNotMatch(footer,/View remaining tasks/);
  assert.match(sandbox.BT360.detailPanels(sample),/Record your bonus when it appears in your account/);
  assert.equal(JSON.stringify(sample),before,'Showing payment action cannot complete tasks or create payment dates');
 }finally{sandbox.btLifecycleStageForEntry=original}
}

// Fee badge projection uses real evidence validation and never mutates records.
{
 const fs=require('node:fs'),vm=require('node:vm');
 const source=fs.readFileSync(require.resolve('../redesign-v360.js'),'utf8');
 const model=source.slice(source.indexOf('function inactiveFeePresentation'),source.indexOf('function monthlyFeeBadge'));
 const engine=require('../financial-rules.js');
 const ctx={window:{BTFinancialRules:engine},amount:n=>'$'+n,feeSnapshot:()=>({monthly:'$0',monthlyKnown:true,companions:[],closeMain:'Not confirmed',closeNote:'Review',noEarlyCloseFee:false})};
 vm.createContext(ctx);vm.runInContext(model,ctx);
 const evaluate=entry=>JSON.parse(JSON.stringify(ctx.accountFeeWarnings(entry)));
 const sample=fixture(),saved=JSON.stringify(sample);
 assert.deepEqual(evaluate(sample).map(x=>x.label),['Share Savings: $10/month']);
 assert.equal(JSON.stringify(sample),saved);
 for(const [frequency,word,label] of [['statement-cycle','per statement period','/statement'],['quarterly','quarterly','/quarter'],['annually','annually','/year']]){
  const f=fixture(),a=f.financialRules.accounts[1];
  a.fee.frequency=frequency;a.fee.evidence.quote='Share Savings has a $10 '+word+' maintenance fee.';f.feeScheduleRaw+=' '+a.fee.evidence.quote;
  assert(evaluate(f).some(x=>x.label==='Share Savings: $10'+label));
 }
 const conflict=fixture();conflict.financialRules.accounts[1].fee.frequency='annually';
 assert(evaluate(conflict).some(x=>x.label==='Share Savings: Check fee'));
 const unsupported=fixture();unsupported.financialRules.accounts[1].fee.amount=50;
 assert(evaluate(unsupported).some(x=>x.label==='Share Savings: Check fee'));
 const missing=fixture();missing.financialRules.accounts[1].fee.amount=null;
 assert(evaluate(missing).some(x=>x.label==='Share Savings: Check fee'));
 const badEvidence=fixture();badEvidence.financialRules.accounts[1].fee.evidence.quote='Unsupported $10 monthly fee.';
 assert(evaluate(badEvidence).some(x=>x.label==='Share Savings: Check fee'));
 const close=fixture();close.earlyCloseFee=25;close.financialRules.closure.earlyCloseFee=25;
 close.financialRules.closure.feeEvidence.quote='An early closing fee of $25 applies within 90 days.';
 close.feeScheduleRaw+=' '+close.financialRules.closure.feeEvidence.quote;
 assert.deepEqual(evaluate(close).map(x=>x.label),['Share Savings: $10/month'],'A documented closing-service fee never creates a badge');
 close.financialRules.closure.earlyCloseFee=null;
 assert.deepEqual(evaluate(close).map(x=>x.label),['Share Savings: $10/month'],'Unknown service fees never create badges');
 const optional=fixture();optional.financialRules.accounts[1].required=false;
 assert.deepEqual(evaluate(optional),[]);
 assert.deepEqual(evaluate({...sample,closed:'2026-10-01'}),[]);
 const unrelated=fixture();unrelated.financialRules.payout.text='Conflicting payout';
 assert(evaluate(unrelated).some(x=>x.label==='Share Savings: $10/month'));
 console.log('Maintenance fee badge regressions passed: source evidence, frequency, companion scope, no retired service-charge badge, and no mutation');
}

{
 const fs=require('node:fs'),vm=require('node:vm');
 const code=fs.readFileSync(require.resolve('../redesign-v360.js'),'utf8');
 const env={window:{BTFinancialRules:require('../financial-rules.js')},amount:n=>'$'+n,
 feeSnapshot:()=>({monthly:'$0',monthlyKnown:true,companions:[],closeMain:'No early-closing fee',noEarlyCloseFee:true,explicitClawback:true})};
 vm.createContext(env);vm.runInContext(code.slice(code.indexOf('function inactiveFeePresentation'),code.indexOf('function monthlyFeeBadge')),env);
 assert(!env.accountFeeWarnings({}).some(x=>/clawback/i.test(x.label)),'Unconfirmed legacy clawback stays blank');
 const e=fixture(),q='We will reclaim the bonus if the account is closed within 90 days.';
 e.tcSourceRaw+=' '+q;e.financialRules.closure.restrictionType=e.closeRestrictionType='explicit-clawback';
 e.financialRules.closure.text=q;e.financialRules.closure.evidence.quote=q;
 assert(!env.accountFeeWarnings(e).some(x=>/clawback|early.close/i.test(x.label)),'Bonus clawback is independent of monthly-fee badges');
 assert(sandbox.BT360.closeCheckPresentation(e).some(x=>x.label==='Bonus kept after closing'),
   'Bonus retention remains a separate close-review requirement');
}

{
 const e=fixture();
 e.opened='2026-10-31';
 e.feeScheduleRaw+='\nAccount Closure | $25 if closed within 6 months of account opening';
 const rules=require('../financial-rules.js');
 assert.equal(rules.earlyClosureFeeInfo(e).endsOn,'2027-04-30');
 assert.equal(rules.earlyClosureFeeInfo(e).amount,25);
 assert.match(sandbox.BT360.detailPanels(e),/Early closure fee · \$25/);
 const review=sandbox.BT360.closureCosts(e,'2027-04-29');
 assert.match(review,/Within the period on selected date/);
 assert.match(sandbox.BT360.closureCosts(e,'2027-04-30'),/Period ended by selected date/);
 assert.doesNotMatch(review,/Bonus clawback/);
 assert.equal(rules.earlyClosureFeeInfo({...e,feeScheduleRaw:'Account Closure: $25 if closed within 6 business days of account opening'}),null);
 assert.equal(rules.earlyClosureFeeInfo({...e,feeScheduleSourceUrl:''}),null);
}

{
 const e=fixture(), rules=require('../financial-rules.js');
 const quote='The credit union may reclaim the bonus if the account is closed within 90 calendar days of account opening.';
 e.tcSourceRaw+=' '+quote;
 e.minHoldDays=90;
 e.closeRuleBasis='opened';
 e.closeRestrictionType='explicit-clawback';
 Object.assign(e.financialRules.closure,{restrictionType:'explicit-clawback',basis:'opened',minHoldDays:90,text:quote,evidence:{source:'promotion',quote}});
 assert.equal(rules.bonusClawbackInfo(e).endsOn,'2026-05-01');
 assert.match(sandbox.BT360.closureCosts(e),/Bonus clawback/);
 assert.match(sandbox.BT360.closureCosts(e),/Early closure fee · No fee/);
 assert.match(sandbox.BT360.closureCosts({...e,feeScheduleSourceUrl:''}),/Early closure fee · Not verified/);
 e.tcSourceRaw=e.tcSourceRaw.replace(quote,'');
 assert.equal(rules.bonusClawbackInfo(e),null,'An unsupported clawback is omitted');
}

{
 const rules=require('../financial-rules.js');
 const older={...fixture(),bank:'Lafayette Federal Credit Union',opened:'2026-09-11',
  bonusRecd:'2026-10-30',feeScheduleRaw:'Share Savings has a $10 monthly maintenance fee.'};
 const fee=rules.earlyClosureFeeInfo(older);
 assert.equal(fee.amount,25);
 assert.equal(fee.endsOn,'2027-03-11');
 const detail=sandbox.BT360.detailPanels(older);
 assert(detail.indexOf('Early closure fee')>=0&&detail.indexOf('Early closure fee')>detail.indexOf('Key dates'));
 assert.match(detail,/Official fee schedule/);
 assert.doesNotMatch(detail,/Bonus clawback/);
 assert.equal(rules.earlyClosureFeeInfo({...older,accountType:'business'}),null);
 assert.equal(rules.earlyClosureFeeInfo({...older,feeScheduleRaw:'No early closing fee applies.'}),null);
 assert.equal(rules.earlyClosureFeeInfo({...older,feeScheduleRaw:'Fee Type Account Closure | Fee Details $30 if closed within 90 days of account opening'}).amount,30);
}

{
 const now=sandbox.td();
 const legacy={id:'SYNTH-CALENDAR-CARD',bank:'Synthetic Calendar Bank',accountType:'personal',bonus:150,
  opened:sandbox.addD(now,-1),bonusRecd:now,closeBufferDays:3,minHoldDays:180,checklist:[],
  closeRuleText:'If the account is closed within six calendar months of account opening, the bonus will be reclaimed.',
  promoSourceUrl:'https://example-bank.test/promo'};
 const original=JSON.stringify(legacy),stored=JSON.stringify([...storage]);
 const review=sandbox.BTFinancialRules.closeHoldInfo(legacy);
 assert(review?.reviewOn>now);
 assert.equal(sandbox.btEvaluateAccount(legacy).close.status,'hold');
 for(const html of [sandbox.BT360.compactRow(legacy),sandbox.BT360.detailPanels(legacy)])
  assert.match(html,/Keep the account open until/);
 const costs=sandbox.BT360.closureCosts(legacy);
 assert.match(costs,/Early closure fee · Not verified/);
 assert.match(costs,/Bonus clawback/);
 assert.match(costs,/href="https:\/\/example-bank.test\/promo"/);
 assert.doesNotMatch(sandbox.BT360.closureCosts({...legacy,promoSourceUrl:'javascript:alert(1)'}),/javascript:/);
 const unresolved={...legacy,opened:''};
 assert.notEqual(sandbox.btEvaluateAccount(unresolved).close.status,'ready');
 const clear=fixture();
 assert.match(sandbox.BT360.closureCosts(clear),/Early closure fee · No fee/);
 assert.match(sandbox.BT360.closureCosts(clear),/href="https:\/\/example-bank.test\/fees"/);
 assert.match(sandbox.BT360.closureCosts({...clear,feeScheduleSourceUrl:''}),/Early closure fee · Not verified/);
 assert.equal(JSON.stringify(legacy),original);
 assert.equal(JSON.stringify([...storage]),stored);
}

/* v3.8.51 clarity matrix: real clock anchors, source scopes, no storage writes. */
{
 const today=sandbox.td(),add=sandbox.addD,fmt=sandbox.fD;
 const stored=JSON.stringify([...storage]);
 const source=fixture();
 Object.assign(source,{bank:'Synthetic Clarity Credit Union',id:'SYN-CLARITY',opened:add(today,-45),reqMet:'',bonusRecd:'',closed:'',customTimers:[],checklist:[]});
 const quote='For days 31-90 after opening your checking account, keep a combined average daily balance of $10,000.';
 source.tcSourceRaw+=' '+quote;
 source.financialRules.requirements.push({id:'balance',accountId:'checking',kind:'balance-hold',amount:10000,text:quote,evidence:{source:'promotion',quote}});
 for(const offset of [-25,-45,-90,-91]){
  const e={...source,opened:add(today,offset),reqMet:''};
  const window=sandbox.BTFinancialRules.bonusBalancePeriods(e,today)[0];
  assert(window?.start&&window?.end);
  const status=sandbox.BT360.detailPanels(e).match(/class="bt-card-next-action">([^<]+)/)[1];
  if(today<window.start){assert(status.includes('Starts in')&&status.includes(fmt(window.start)));assert(!status.includes(fmt(window.end)));}
  else if(today===window.end)assert(status.includes('Last day')&&status.includes(fmt(window.end)));
  else if(today<window.end){assert(status.includes('until the last day')&&status.includes(fmt(window.end)));assert(!status.includes(fmt(window.start)));}
  else assert(!status.includes('Starts in')&&!status.includes('until the last day'));
 }
 const savedPaid={...source,reqMet:add(today,-10),bonusRecd:add(today,-4)};
 const partial={...source,reqMet:add(today,-10),bonusPayments:[{id:'synthetic-partial',date:add(today,-4),amountCents:10000,final:false}]};
 for(const item of [source,{...source,reqMet:add(today,-10)},partial,savedPaid,{...savedPaid,closed:today}]){
  const original=JSON.stringify(item),html=sandbox.BT360.detailPanels(item);
  if(!item.closed){
   assert.match(html,/Checking monthly fee/);assert.match(html,/Share Savings: \$10/);
   if(item.reqMet)assert.match(html,/Requirements recorded/);
   assert.match(html,/Balance (?:countdown|period)|balance period/i);
   if(item.bonusRecd)assert.match(html,/Confirm with the bank whether the balance condition still applies/);
   if(!item.bonusRecd&&item.reqMet)assert.match(html,/recorded requirements date does not end this balance period/i);
  } else assert.doesNotMatch(html,/bt-balance-countdown|bt3810-fees/);
  assert.equal(JSON.stringify(item),original);
 }
 const oneOff={id:'old-qual',kind:'requirement',text:'Requirement due: qualifying deposits and monthly standing conditions',date:add(today,-1),done:false};
 const fee={id:'fee',kind:'monthly-fee',text:'Monthly fee review',date:add(today,1),done:false};
 const hold={id:'hold',kind:'hold',text:'Keep account open',date:add(today,2),done:false};
 const active={...source,customTimers:[oneOff,fee,hold]};
 const completed={...active,financialRules:{...active.financialRules,requirements:active.financialRules.requirements.filter(r=>r.id!=='balance')},reqMet:add(today,-4),bonusRecd:add(today,-1)};
 const before=JSON.stringify(completed);
 assert.match(sandbox.BT360.timerRows(active),/Requirement due/);
 assert.doesNotMatch(sandbox.BT360.timerRows(completed),/Requirement due/);
 assert.match(sandbox.BT360.timerRows(completed),/Monthly fee review/);assert.match(sandbox.BT360.timerRows(completed),/Keep account open/);
 assert.match(sandbox.BT360.timerRows({...active,reqMet:add(today,-2)}),/Requirement due/,'Genuinely current balance or standing review may remain visible');
 assert.equal(JSON.stringify(completed),before);
 for(const opened of [add(today,-1),sandbox.addM(today,-6),sandbox.addM(today,-7)]){
  for(const buffer of [0,3]){
   const legacy={id:'SYN-HOLD-MATRIX',bank:'Synthetic Calendar Bank',accountType:'personal',opened,bonus:150,closeBufferDays:buffer,minHoldDays:180,checklist:[],closeRuleText:'If the account is closed within six calendar months of account opening, the bonus will be reclaimed.'};
   const info=sandbox.BTFinancialRules.closeHoldInfo(legacy);assert(info);
   const html=sandbox.BT360.closureCosts(legacy),text=html.match(/Keep-open period ends · ([^<]+)<\/b><p>([^<]+)/);
   assert(text);assert.equal(text[1],fmt(info.holdUntil));
   if(buffer)assert(text[2].includes('Tracker review '+fmt(info.reviewOn)+' (includes 3 extra days)'));
   else assert(!text[2].includes('Tracker review'));
   const days=sandbox.dB(today,info.holdUntil);
   if(days>0)assert(text[2].includes(days+' days left'));
   else assert(text[2].includes('Period ended'));
   if(buffer&&info.reviewOn!==info.holdUntil)assert(!text[2].includes('ends '+fmt(info.reviewOn)));
  }
 }
 assert.equal(JSON.stringify([...storage]),stored);
}
{
 const today=sandbox.td(),add=sandbox.addD;
 for(const remaining of [1,0,-1]){
  const e={...fixture(),bank:'Synthetic Fee Boundary',opened:add(today,remaining-90),
   feeScheduleRaw:'Account Closure Fee $30 if closed within 90 days of account opening.',feeScheduleSourceUrl:'https://example-bank.test/fees',termsVerifiedAt:today};
  const fee=sandbox.BTFinancialRules.earlyClosureFeeInfo(e);assert(fee);assert.equal(fee.endsOn,add(today,remaining));
  const html=sandbox.BT360.closureCosts(e);
  assert.match(html,/Early closure fee · \$30/);
  if(remaining>0)assert.match(html,/1 day left/);else assert.match(html,/Period ended/);
  assert.match(html,/Separate fee advisory, not a bonus-retention rule/);
 }
 const legacy={bank:'Synthetic Companion Bank',id:'SYN-COMPANION',accountType:'personal',opened:add(today,-60),bonus:250,monthlyFeeYNText:'Checking: $0 monthly fee; required Share Savings: $5/month',customTimers:[],checklist:[]};
 const old=sandbox.BT360.detailPanels(legacy);
 assert.match(old,/Checking monthly fee<\/span><b>\$0/);assert.match(old,/Share Savings: \$5\/month/);
 const noCompanion=sandbox.BT360.detailPanels({...legacy,monthlyFeeYNText:'$0'});
 assert.match(noCompanion,/<span>Monthly fee<\/span><b>\$0/);
}

// Fee countdowns are date-only, per account, and never infer a waiver.
{
 const {sandbox,storage}=require('./full-app-smoke.test.js');
 const entry=fixture();entry.id='SYN-FEE-CYCLE';entry.opened='2026-01-31';
 const view=(e,t)=>JSON.parse(JSON.stringify(sandbox.BT360.feeCycleRows(e,t)));
 assert.deepEqual(view(entry,'2026-02-22').map(r=>[r.key,r.end,r.days]),[['share','',null]]);
 entry.feeCycleDates={share:'2026-02-28'};const before=JSON.stringify(entry);
 assert.deepEqual(view(entry,'2026-02-22').map(r=>[r.days,r.status]),[[6,'6 days until fee-period end']]);
 assert.equal(view(entry,'2026-03-01')[0].status,'Period ended · confirm next date');
 assert.equal(view(entry,'2026-02-28')[0].status,'Fee-period end today');
 assert.equal(view({...entry,closed:'2026-02-22'},'2026-02-22').length,0);
 assert.equal(view({...entry,bonusRecd:'2026-02-22'},'2026-02-22')[0].days,6,'Fee risk survives payout');
 assert.equal(view({...entry,feeCycleDates:{share:'2026-02-30'}},'2026-02-22')[0].end,'');
 assert.equal(JSON.stringify(entry),before);
 const primary=entry.financialRules.accounts[0];primary.fee={amount:12,currency:'USD',frequency:'monthly',waiver:null,evidence:{source:'fee-schedule',quote:'Checking monthly maintenance fee is $12.'}};entry.feeScheduleRaw+=' '+primary.fee.evidence.quote;
 entry.feeCycleDates.checking='2026-03-03';
 assert.deepEqual(view(entry,'2026-02-22').map(r=>[r.key,r.days]),[['checking',9],['share',6]]);
 const vm=require('node:vm');sandbox.__feeCycleTest=entry;vm.runInContext('entries=[__feeCycleTest];sv(SK,entries)',sandbox);
 assert(sandbox.BT360.saveFeeCycleDate(entry.id,'checking','2027-01-31'));
 const stored=JSON.parse(storage.get('bt_e_v4'))[0];assert.equal(stored.feeCycleDates.checking,'2027-01-31');assert.equal(stored.feeCycleDates.share,'2026-02-28');assert(!stored.monthlyFeeChecked&&!stored.reqMet&&!stored.bonusRecd);
 assert.equal(sandbox.BT360.saveFeeCycleDate(entry.id,'share','2027-02-30'),false);
 assert.equal(JSON.parse(storage.get('bt_e_v4'))[0].feeCycleDates.share,'2026-02-28');
 assert(vm.runInContext('JSON.stringify(buildPortableBackupPayload())',sandbox).includes('2027-01-31'));
 sandbox.__feeCycleExisting=stored;assert.deepEqual(JSON.parse(JSON.stringify(vm.runInContext('normalizeNewCycleData({bank:__feeCycleExisting.bank,opened:"2027-03-01"},__feeCycleExisting).feeCycleDates',sandbox))),{});
 assert.equal(sandbox.BT360.feeCyclePanel(stored),'');assert.equal(sandbox.BT360.feeCycleAlerts([stored]),'');assert.doesNotMatch(sandbox.BT360.monthlyFeeBadge(stored),/fee-period end|Fee-period end|Period ended/);
 console.log('Historical fee dates remain recoverable; manual calendar and alerts retired.');
}
