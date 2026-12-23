'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm');
const {sandbox:s,storage}=require('./full-app-smoke.test.js');
const run=code=>vm.runInContext(code,s);
const source=require('./fixtures/financial-rules.cjs').fixture();
const e={...source,id:'SYN-STAGE-A',bank:'Synthetic Split CU',opened:'2025-08-01',checklist:[{text:'Optional personal task',done:false}],customTimers:[]};
run('entries='+JSON.stringify([e])+';sv(SK,entries);openReqMet(entries[0].id);reqPrompt.date="2025-11-01"');
const before=storage.get('bt_e_v4');
assert.equal(run('reqSubmit()'),false,'No normal advancement without actual confirmation');
assert.equal(storage.get('bt_e_v4'),before);
run('reqPrompt.confirmed=true');
assert.equal(run('reqSubmit()'),true,'Bank confirmation of all applicable source requirements need not check unrelated personal tasks');
assert.equal(run('entries[0].reqMet'),'2025-11-01');
assert.equal(run('entries[0].lifecycleReview.requirements.mode'),'confirmed');
assert.equal(run('entries[0].checklist[0].done'),false);
assert.equal(run('BT360.primaryAction({...entries[0],reqMet:"2099-01-01"}).label'),'Review requirements');
assert.equal(run('lifecyclePaymentIssues(entries[0],"").length'),0,'An unentered date is an ordinary form input, not an exceptional stage fact');
assert.equal(run('entries[0].bonusRecd'),'');
run('cfm=null;openRcv(entries[0].id);rcvPrompt.date="2025-12-22";rcvPrompt.bonus=100;rcvPrompt.paymentMode="partial";rcvPrompt.confirmed=true;rcvPrompt.component="Checking"');
assert.equal(run('rcvSubmit()'),true);
assert.equal(run('entries[0].bonusRecd'),'','A partial payment never implies full payout');
assert.equal(run('entries[0].bonus'),250,'Selected source reward never changes');
assert.equal(run('completedYrTotal(2025)'),100);
assert.equal(run('completedYrTotal(2026)'),0);
assert.equal(run('btEvaluateAccount(entries[0]).close.status'),'not-ready');
assert.match(run('bonusPaymentPanel(entries[0])'),/Actual payments/);
// Attempting a second identical component is blocked with no new write.
run('cfm=null;openRcv(entries[0].id);rcvPrompt.date="2025-12-22";rcvPrompt.bonus=100;rcvPrompt.paymentMode="partial";rcvPrompt.confirmed=true;rcvPrompt.component="Checking"');
let saved=storage.get('bt_e_v4');assert.equal(run('rcvSubmit()'),false);assert.equal(storage.get('bt_e_v4'),saved);
// A sum equal to selected reward is not a final payment without explicit final mode.
run('rcvPrompt.date="2026-01-04";rcvPrompt.bonus=150;rcvPrompt.component="Companion";rcvPrompt.paymentMode="partial"');
assert.equal(run('rcvSubmit()'),true);assert.equal(run('entries[0].bonusRecd'),'');
assert.equal(run('completedYrTotal(2025)'),100);assert.equal(run('completedYrTotal(2026)'),150);
run('cfm=null;openRcv(entries[0].id,null,entries[0].bonusPayments[1].id);rcvPrompt.paymentMode="final";rcvPrompt.confirmed=true');
assert.equal(run('rcvSubmit()'),true);assert.equal(run('entries[0].bonusRecd'),'2026-01-04');
assert.equal(run('entries[0].bonus'),250);assert.equal(run('BTFinancialRules.validate(entries[0]).ok'),true);
assert.equal(run('completedYrTotal(2025)'),100);assert.equal(run('completedYrTotal(2026)'),150);
assert.equal(run('taxEntriesForYear(2026).length'),1);assert.equal(run('taxArchiveReconciliation(taxEntriesForYear(2026)[0]).linked'),true);
assert.match(run('buildTaxCSV(2025)'),/100/);assert.match(run('buildTaxCSV(2026)'),/150/);
assert.equal(run('bonusPaymentLedgerValid(entries[0])'),true);
const exportData=run('buildPortableBackupPayload()');s.__stageBackup=JSON.parse(JSON.stringify(exportData));
assert.equal(run('stagePortableRestore(__stageBackup).entries[0].bonusPayments.length'),2);
const malformed=JSON.parse(JSON.stringify(exportData));malformed.storageSnapshot.bt_e_v4[0].bonusPayments[0].amountCents=-5;s.__stageBad=malformed;
assert.throws(()=>run('stagePortableRestore(__stageBad)'),/invalid|conflict/i);
delete s.__stageBad;
run('cfm=null;startCloseFlow(entries[0].id);closePrompt.closeDate="2026-02-01";closePrompt.monthlyFeeChecked=true;closePrompt.simpleCloseConfirmed=true;saveSimpleClose()');
assert.equal(run('entries[0].closed'),'2026-02-01');assert.equal(run('entries[0].bonusPayments.length'),2);
assert.equal(run('completedYrTotal(2025)'),100);assert.equal(run('completedYrTotal(2026)'),150);
// Replacing a cycle must retain exact previously received dates/amounts and clear the new cycle's receipt ledger.
run('var priorSplit=archivedCycleSnapshot(entries[0]);var nextSplit=normalizeNewCycleData({...entries[0],opened:"2026-09-01",bonus:250},entries[0]);nextSplit.previousCycles=[priorSplit];entries=[nextSplit];sv(SK,entries)');
assert.equal(run('entries[0].bonusPayments'),undefined);
assert.equal(run('completedYrTotal(2025)'),100);assert.equal(run('completedYrTotal(2026)'),150);
assert.equal(run('entries[0].previousCycles[0].bonusPayments.length'),2);
run('entries=[priorSplit];sv(SK,entries);cfm=null;openRcv(entries[0].id,null,entries[0].bonusPayments[0].id);confirmVoidPayment();cfm.action()');
assert.equal(run('entries[0].bonusPayments.length'),2,'Voided receipt remains in original history');
assert.equal(run('entries[0].bonusRecd'),'','Void invalidates final reward confirmation without inventing another date');
assert.equal(run('completedYrTotal(2025)'),0);assert.equal(run('completedYrTotal(2026)'),150);
// Explicit unexpected actual early payout can be recorded, not inferred as qualification.
const early={...e,id:'SYN-STAGE-B',bank:'Synthetic Early CU',opened:'2026-01-01',bonusRecd:'',reqMet:'',bonusPayments:undefined,lifecycleReview:undefined};
run('cfm=null;entries='+JSON.stringify([early])+';sv(SK,entries);openRcv(entries[0].id);rcvPrompt.date="2026-02-01";rcvPrompt.bonus=250;rcvPrompt.paymentMode="final";rcvPrompt.confirmed=true');
saved=storage.get('bt_e_v4');assert.equal(run('rcvSubmit()'),false);assert.equal(storage.get('bt_e_v4'),saved);
run('rcvPrompt.exceptionReason="Bank confirmed unexpected payout; completion date not recorded"');
assert.equal(run('rcvSubmit()'),true);assert.equal(run('entries[0].reqMet'),'');
assert.equal(run('entries[0].bonusRecd'),'2026-02-01');assert.equal(run('entries[0].lifecycleReview.payment.mode'),'exception');
assert.equal(run('btLifecycleStageForEntry(entries[0]).code'),'ACTION_NEEDED');
assert.notEqual(run('btEvaluateAccount(entries[0]).close.status'),'ready');
assert.match(run('BT360.detailPanels(entries[0])'),/Already closed\? Record actual closure/);
// Unexpected actual closure is also allowed as a reasoned exception; no missing payment/date is guessed.
run('cfm=null;startCloseFlow(entries[0].id);closePrompt.closeDate="2026-02-02";closePrompt.simpleCloseConfirmed=true');
saved=storage.get('bt_e_v4');run('saveSimpleClose()');assert.equal(storage.get('bt_e_v4'),saved);
run('closePrompt.exceptionReason="Bank confirmed unexpected closure";saveSimpleClose()');
assert.equal(run('entries[0].closed'),'2026-02-02');assert.equal(run('entries[0].reqMet'),'');
assert.equal(run('entries[0].lifecycleReview.closure.mode'),'exception');
const unpaid={...early,id:'SYN-STAGE-C',bank:'Synthetic Unpaid CU'};
run('cfm=null;entries='+JSON.stringify([unpaid])+';sv(SK,entries);startCloseFlow(entries[0].id);closePrompt.closeDate="2026-02-02";closePrompt.simpleCloseConfirmed=true;closePrompt.exceptionReason="Bank closed before reward";saveSimpleClose()');
assert.equal(run('entries[0].closed'),'2026-02-02');assert.equal(run('entries[0].bonusRecd'),'');assert.equal(run('entries[0].bonus'),250);
// Missing enrollment is not assumed equal to opening.
const enrollment=require('./fixtures/financial-rules.cjs').tierArrivalFixture();delete enrollment.offerEnrollmentDate;delete enrollment.couponEnrollmentDate;
s.__enrollment=enrollment;assert(run('lifecycleOpeningIssues(__enrollment).some(x=>x.includes("enrollment"))'));
// Failed partial receipt write restores exact record and draft.
run('cfm=null;clearLifecycleUndo();entries='+JSON.stringify([early])+';sv(SK,entries);openRcv(entries[0].id);rcvPrompt.date="2026-02-01";rcvPrompt.bonus=100;rcvPrompt.confirmed=true;rcvPrompt.paymentMode="partial";rcvPrompt.exceptionReason="Synthetic actual partial payment"');
const originalCommit=s.BTPersistence.commit;
const paymentBefore=JSON.stringify([...storage]);s.BTPersistence.commit=(store,writes,...args)=>{if(Object.hasOwn(writes,'bt_e_v4'))throw Error('Synthetic storage failure');return originalCommit(store,writes,...args)};
assert.equal(run('rcvSubmit()'),false);s.BTPersistence.commit=originalCommit;
assert.equal(JSON.stringify([...storage]),paymentBefore);assert.equal(run('rcvPrompt.date'),'2026-02-01');
run('rcvPrompt=null;cfm=null;openAdd();modal.bank="Synthetic Opening";modal.opened="2026-01-01"');
const openingBefore=storage.get('bt_e_v4');assert.equal(run('saveEntry()'),false);assert.equal(storage.get('bt_e_v4'),openingBefore);
run('modal._openingExceptionReason="Confirmed actual opening while official terms are being obtained"');assert.equal(run('saveEntry()'),true);
assert.equal(run('entries.find(e=>e.bank==="Synthetic Opening").lifecycleReview.opening.mode'),'exception');
// Early deposit deadline and later mandatory average-balance window: final
// actual qualification must not be marked late by the earlier independent step.
const staggered=require('./fixtures/financial-rules.cjs').fixture();
staggered.opened='2026-01-01';staggered.reqDays=0;
const earlyDD='Receive a qualifying $500 direct deposit within 30 calendar days after account opening.';
const laterBalance='Maintain a $1,000 average daily balance during days 31 through 90 after opening the account.';
staggered.tcSourceRaw+=' '+earlyDD+' '+laterBalance;
staggered.financialRules.requirements=[{id:'early-dd',accountId:'checking',kind:'direct-deposit',amount:500,text:earlyDD,timing:{basis:'opened',value:30,unit:'calendar-days'},evidence:{source:'promotion',quote:earlyDD}},{id:'balance',accountId:'checking',kind:'balance-hold',amount:1000,text:laterBalance,timing:{basis:'opened',value:90,unit:'calendar-days'},evidence:{source:'promotion',quote:laterBalance}}];
s.__staggered=staggered;assert.equal(s.BTFinancialRules.validate(staggered).ok,true);
assert.deepEqual(JSON.parse(JSON.stringify(run('lifecycleRequirementIssues(__staggered,"2026-04-02")'))),[],'Final completion after earlier DD deadline is not proof DD was late');
assert(run('lifecycleRequirementIssues(__staggered,"2026-02-01").some(x=>x.includes("balance period"))'),'Mandatory average balance earliest period still gates normal confirmation');
const alternative=JSON.parse(JSON.stringify(staggered)),alt='Either maintain a $1,000 average daily balance during days 31 through 90 after opening the account OR receive a qualifying direct deposit.';
alternative.tcSourceRaw+=' '+alt;alternative.financialRules.requirements[1].text=alt;alternative.financialRules.requirements[1].evidence.quote=alt;s.__alternative=alternative;assert.equal(s.BTFinancialRules.validate(alternative).ok,true);
assert(!run('lifecycleRequirementIssues(__alternative,"2026-02-01").some(x=>x.includes("balance period"))'),'A clearly unchosen alternative window is not imposed on an attested selected path');
const sourceChoice=JSON.parse(JSON.stringify(staggered)),choice=laterBalance.replace('the account.','the account in either checking or savings.');
sourceChoice.tcSourceRaw+=' '+choice;sourceChoice.financialRules.requirements[1].text=choice;sourceChoice.financialRules.requirements[1].evidence.quote=choice;s.__sourceChoice=sourceChoice;
assert(run('lifecycleRequirementIssues(__sourceChoice,"2026-02-01").some(x=>x.includes("balance period"))'),'A choice of qualifying account does not remove a mandatory hold');

console.log('Lifecycle gates passed: explicit stage attestations, exact dated split receipts/tax, no inferred completion, review exceptions, backup and closure preservation.');

run('clearLifecycleUndo();cfm=null');

// Audit fixes: a legacy final receipt before a verified balance window is
// evidence for review, not proof the bank waived an independent condition.
{
 const source=require('./fixtures/financial-rules.cjs').fixture(),now=s.td(),add=s.addD;
 const quote='For days 31-90 after opening your checking account, keep a combined average daily balance of $10,000.';
 source.tcSourceRaw+=' '+quote;
 source.financialRules.requirements.push({id:'audit-balance',accountId:'checking',kind:'balance-hold',amount:10000,text:quote,evidence:{source:'promotion',quote}});
 const base={...source,id:'SYN-AUDIT-BALANCE',bank:'Synthetic Audit CU',opened:add(now,-45),reqMet:add(now,-5),bonusRecd:add(now,-2),closed:'',monthlyFeeChecked:true};
 const before=JSON.stringify(base);
 s.__audit=base;
 assert.equal(run('BTFinancialRules.validate(__audit).ok'),true);
 assert.equal(run('btEvaluateAccount(__audit).close.status'),'received-not-ready');
 assert.notEqual(run('btLifecycleStageForEntry(__audit).code'),'READY_TO_CLOSE');
 assert.notEqual(run('BT360.dashboardStage(__audit).code'),'READY_TO_CLOSE');
 assert.notEqual(run('btNextActionForEntry(__audit).kind'),'close');
 assert.equal(run('BT360.primaryAction(__audit).label'),'Review balance window');
 assert.match(run('BT360.detailPanels(__audit)'),/Review the saved balance window with your bank/);
 assert.match(run('lifecycleCloseIssues(__audit,td(),true).join(" ")'),/saved balance window/);
 const period=s.BTFinancialRules.paidBalanceReviewPeriods(base,now)[0];
 assert.equal(s.BTFinancialRules.paidBalanceReviewPeriods(base,period.end).length,1);
 assert.equal(s.BTFinancialRules.paidBalanceReviewPeriods(base,add(period.end,1)).length,0);
 const elapsed={...base,opened:add(now,-91),bonusRecd:add(now,-10),reqMet:add(now,-12)};s.__elapsed=elapsed;
 assert.equal(run('btEvaluateAccount(__elapsed).close.status'),'ready');
 assert.equal(run('lifecycleCloseIssues(__elapsed,td(),true).length'),0);
 assert.match(run('lifecycleCloseIssues(__elapsed,addD(td(),-5),true).join(" ")'),/saved balance window/,'Historical actual closure date still controls the review even after the window ends');
 const optional=JSON.parse(JSON.stringify(base)),option='Either maintain a $10,000 average daily balance during days 31 through 90 after opening the account OR receive a qualifying direct deposit.';
 optional.tcSourceRaw+=' '+option;optional.financialRules.requirements.at(-1).text=option;optional.financialRules.requirements.at(-1).evidence.quote=option;
 assert.equal(s.BTFinancialRules.validate(optional).ok,true);
 assert.equal(s.BTFinancialRules.paidBalanceReviewPeriods(optional,now).length,0,'No mandatory balance review from an unchosen alternative');
 assert.equal(JSON.stringify(base),before);
 run('cfm=null;entries=[deepCopy(__audit)];sv(SK,entries);startCloseFlow(entries[0].id);closePrompt.closeDate=td();closePrompt.monthlyFeeChecked=true;closePrompt.simpleCloseConfirmed=true');
 const saved=storage.get('bt_e_v4');run('saveSimpleClose()');assert.equal(storage.get('bt_e_v4'),saved);
 run('closePrompt.exceptionReason="Synthetic bank confirmed actual closure before balance end";saveSimpleClose()');assert.equal(run('entries[0].closed'),now);assert.equal(run('entries[0].lifecycleReview.closure.mode'),'exception');
 assert.equal(run('entries[0].tcSourceRaw'),base.tcSourceRaw);
 run("clearLifecycleUndo();cfm=null");delete s.__audit;delete s.__elapsed;
}
