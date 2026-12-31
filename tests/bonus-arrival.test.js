'use strict';
const assert=require('node:assert/strict');
const rules=require('../financial-rules.js');
const {fixture}=require('./fixtures/financial-rules.cjs');
const {tierArrivalFixture}=require('./fixtures/financial-rules.cjs');
const {legacyPublicOfferFixture}=require('./fixtures/financial-rules.cjs');
const publicOffer=legacyPublicOfferFixture(),publicBefore=JSON.stringify(publicOffer);
assert.deepEqual(rules.estimatedArrival(publicOffer),{start:'2026-07-30',end:'2026-08-29',basis:'opened',anchor:'2026-05-01'});
assert.match(rules.arrivalSource(publicOffer).sourceUrl,/^https:\/\/banking\.citi\.com\//);
for(const reqMet of ['','2026-05-01','2026-06-20'])assert.equal(rules.estimatedArrival({...publicOffer,reqMet}).end,'2026-08-29','Opening-based payment does not depend on a completion checkbox');
for(const changes of [{bank:'Unrelated Bank'},{accountType:'business'},{bonus:300},{reqDays:60},{opened:'2026-04-13'},{opened:'2026-10-27'},{opened:'2026-02-30'},{expirationDateText:''},{promoCodeText:''},{completeBonusText:publicOffer.completeBonusText.replace('2 Enhanced','1 Enhanced')},{completeBonusText:publicOffer.completeBonusText.replace('$3,000','$5,000')},{promoSourceUrl:'https://unrelated.example/promo'},{tcSourceRaw:'Original terms conflict with the recovered offer.'},{financialRules:{version:999}},{schemaVersion:3},{payoutTimingText:'Payment occurs 120 business days from an unsupported event.'}]){
 assert.equal(rules.estimatedArrival({...publicOffer,...changes}),null,'A partial, different, conflicting or unsupported offer never inherits the public rule');
}
assert.equal(rules.estimatedArrival({bank:'Citi',accountType:'personal',bonus:325,opened:'2026-05-01'}),null,'A bank name and amount alone are never a payout rule');
const ownClock={...publicOffer,reqMet:'2026-05-25',payoutTimingText:'Bonus is paid within 15 days after requirements are met.'};
assert.equal(rules.estimatedArrival(ownClock).end,'2026-06-09');assert.equal(rules.arrivalSource(ownClock),null,'Saved exact terms take precedence');
for(const field of ['closed','bonusRecd'])assert.equal(rules.estimatedArrival({...publicOffer,[field]:'2026-07-30'}),null);
assert.equal(JSON.stringify(publicOffer),publicBefore,'Source recovery never upgrades or rewrites legacy records');
const tier=tierArrivalFixture(),tierBefore=JSON.stringify(tier);
assert.equal(rules.validate(tier).ok,true);
assert.deepEqual(rules.estimatedArrival(tier),{start:'2026-04-01',end:'2026-04-16',basis:'qualifying-period-end',anchor:'2026-04-01'});
for(const reqMet of ['','2026-01-10','2026-02-15'])assert.equal(rules.estimatedArrival({...tier,reqMet}).end,'2026-04-16','Early activity never accelerates the source-backed tier determination');
assert.equal(rules.estimatedArrival({...tier,offerEnrollmentDate:'' ,couponEnrollmentDate:''}),null);
assert.equal(rules.estimatedArrival({...tier,couponEnrollmentDate:'2026-01-02'}),null);
const noProof=JSON.parse(JSON.stringify(tier));noProof.financialRules.payout.evidence.quote=noProof.tcSourceRaw=noProof.tcSourceRaw.replace('At day 90, the bonus tier will be determined','The bonus tier will be determined');
noProof.financialRules.requirements[0].evidence.quote=noProof.tcSourceRaw;assert.equal(rules.validate(noProof).ok,true);
assert.equal(rules.estimatedArrival(noProof),null,'A typed period-end trigger without matching source proof stays unresolved');
const multiple=JSON.parse(JSON.stringify(tier));multiple.tcSourceRaw+=' The bonus is paid within 30 days after account opening.';multiple.financialRules.payout.evidence.quote=multiple.tcSourceRaw;
assert.equal(rules.estimatedArrival(multiple),null,'Distinct payout clauses must not be collapsed');
assert.equal(JSON.stringify(tier),tierBefore,'Saved terms and user dates are never rewritten');
const make=(text,window)=>{
 const e=fixture();e.financialRules.version=3;e.tcSourceRaw+=' '+text;e.payoutTimingText=text;
 e.financialRules.payout={text,evidence:{source:'promotion',quote:text},...(window?{window}:{})};return e;
};
const text='Bonus is paid between the 90th and 120th calendar day after account opening, provided the account stays open and in good standing.';
const w={basis:'opened',unit:'calendar-days',min:90,max:120};
const c=make(text,w);c.opened='2026-08-10';
assert.equal(rules.validate(c).ok,true);
assert.deepEqual(rules.estimatedArrival(c),{start:'2026-11-08',end:'2026-12-08',basis:'opened',anchor:'2026-08-10'});
assert.equal(rules.arrivalLabel(rules.estimatedArrival(c)),'Estimated bonus arrival: Nov 8–Dec 8, 2026');
const initial=JSON.stringify(c);
for(const reqMet of ['','2026-09-24','2026-10-26'])assert.equal(rules.estimatedArrival({...c,reqMet}).start,'2026-11-08','Opening-based payout never moves to requirement completion');
assert.equal(JSON.stringify(c),initial,'Calculation never rewrites financial records');
const f=make('Bonus is paid within 60 calendar days after all requirements are met.',{basis:'reqmet',unit:'calendar-days',min:0,max:60});
assert.equal(rules.estimatedArrival(f),null,'Terms do not confirm activity');
f.reqMet='2026-09-24';
assert.equal(rules.estimatedArrival(f).end,'2026-11-23');
assert.equal(rules.estimatedArrival(f).start,'2026-09-24','Within gives the full possible range, never a made-up narrower lower bound');
assert.equal(rules.arrivalLabel(rules.estimatedArrival(f)),
  'Bonus payable by Nov 23, 2026 · earliest payment date not specified',
  'Within-N wording provides an upper deadline, not an opening-day payout prediction');
const bankWithin=make('The bonus will be deposited within 120 days of account opening.',{basis:'opened',unit:'calendar-days',min:0,max:120});
bankWithin.opened='2026-10-29';
assert.equal(rules.arrivalLabel(rules.estimatedArrival(bankWithin)),
  'Bonus payable by Feb 26, 2027 · earliest payment date not specified',
  'A 120-day opening-based payout must not present October 29 as a predicted arrival date');
assert.equal(rules.estimatedArrival({...f,reqMet:'2026-10-26'}).end,'2026-12-25','Changing completion recomputes both bounds');
assert.equal(rules.estimatedArrival({...f,reqMet:''}),null,'Clearing completion clears projection');
for(const e of [{...f,bonusRecd:'2026-10-28'},{...f,closed:'2026-10-28'},{...f,reqMet:'2026-02-30'}])assert.equal(rules.estimatedArrival(e),null);
const changed=JSON.parse(JSON.stringify(c));changed.financialRules.payout.window.min=100;
assert.equal(rules.validate(changed).ok,false,'Unquoted lower bound rejected');
assert.equal(rules.estimatedArrival(changed),null,'Invalid structured rules never fall back to legacy wording');
for(const version of [1,2]){const e=fixture();e.financialRules.version=version;e.reqMet='2026-09-24';assert.equal(rules.estimatedArrival(e).end,'2026-11-23','Existing supported rules remain read-only compatible');}
// Legacy imports retain ordinary human wording, without structured rule metadata.
const legacyCompletion={bank:'Synthetic Legacy CU',opened:'2026-01-01',reqMet:'2026-01-10',analysis:null,payoutTimingText:'Each tracked bonus pays within 60 days after its requirements are met.'};
assert.deepEqual(rules.estimatedArrival(legacyCompletion),{start:'2026-01-10',end:'2026-03-11',basis:'reqmet',anchor:'2026-01-10'},'Possessive completion wording must retain the confirmed completion clock');
for(const determiner of ['its','their','your','all of its','all their']){
 const wording='Each tracked bonus pays within 60 days after '+determiner+' requirements are met.';
 assert.equal(rules.estimatedArrival({...legacyCompletion,payoutTimingText:wording}).end,'2026-03-11');
 const structured=make(wording,{basis:'reqmet',unit:'calendar-days',min:0,max:60});structured.opened='2026-01-01';structured.reqMet='2026-01-10';
 assert.equal(rules.validate(structured).ok,true);assert.equal(rules.estimatedArrival(structured).end,'2026-03-11');
}
assert.equal(rules.estimatedArrival({...legacyCompletion,reqMet:''}),null,'Wording never supplies an actual completion date');
assert.equal(rules.estimatedArrival({...legacyCompletion,payoutTimingText:'Within 60 days'}),null,'A missing trigger stays unresolved');
assert.equal(rules.estimatedArrival({...legacyCompletion,payoutTimingText:'Within 60 days after its requirements are met or after account opening.'}),null,'Conflicting triggers stay unresolved');
assert.equal(rules.estimatedArrival({...legacyCompletion,payoutTimingText:'Within 60 days after its monthly requirements are met.'}),null,'Do not flatten recurring requirement periods');
const legacy={opened:'2026-08-10',payoutTimingText:text};
assert.equal(rules.estimatedArrival(legacy).end,'2026-12-08');
assert.equal(rules.estimatedArrival({opened:'2026-01-01',payoutTimingText:'Payout after bank review.'}),null);
const month=make('Bonus is paid within 1 calendar month after account opening.');month.opened='2026-01-31';
assert.equal(rules.estimatedArrival(month).end,'2026-02-28');month.opened='2028-01-31';assert.equal(rules.estimatedArrival(month).end,'2028-02-29');
for(const unit of ['business days','statement cycles'])assert.equal(rules.estimatedArrival(make('Bonus is paid within 2 '+unit+' after account opening.')),null,'No fixed-day approximations');
assert.equal(rules.estimatedArrival({opened:'2026-01-31',payoutTimingText:'Within 60 days after requirements are met or after account opening.'}),null,'Ambiguous anchors cannot produce a range');
assert.equal(rules.estimatedArrival({opened:'2026-02-30',payoutTimingText:text}),null);
const enrollment=make('Bonus is paid within 30 calendar days after offer enrollment.');enrollment.offerEnrollmentDate='2026-12-15';
assert.equal(rules.estimatedArrival(enrollment).end,'2027-01-14');
assert.equal(rules.arrivalLabel(rules.estimatedArrival(enrollment)),'Bonus payable by Jan 14, 2027 · earliest payment date not specified','Enrollment-based within-N terms must not predict payment on enrollment day');
const period=make('Bonus is paid within 30 calendar days after the qualifying period ends.');
assert.equal(rules.estimatedArrival(period),null,'Qualification-end cannot be assumed to be opening or completion');
period.tcSourceRaw+=' Complete 90 calendar days after account opening.';
period.financialRules.requirements[0].timing={basis:'opened',unit:'calendar-days',value:90};
period.financialRules.requirements[0].evidence.quote+=' Complete 90 calendar days after account opening.';
// Keep the original requirement quotation contiguous for evidence validation.
period.tcSourceRaw=period.tcSourceRaw.replace('months. Bonus','months. Complete 90 calendar days after account opening. Bonus');
assert.equal(rules.estimatedArrival(period)?.end,'2026-05-31');
const conflictingPeriod=JSON.parse(JSON.stringify(period));
conflictingPeriod.financialRules.requirements[0].timing.basis='enrollment';
conflictingPeriod.tcSourceRaw=conflictingPeriod.tcSourceRaw.replaceAll('Complete 90 calendar days after account opening.','Complete 90 calendar days after offer enrollment.');
conflictingPeriod.financialRules.requirements[0].evidence.quote=conflictingPeriod.financialRules.requirements[0].evidence.quote.replace('account opening','offer enrollment');
conflictingPeriod.offerEnrollmentDate='2026-09-01';conflictingPeriod.couponEnrollmentDate='2026-09-02';
assert.equal(rules.estimatedArrival(conflictingPeriod),null,'Conflicting enrollment dates also block a qualification-period clock');
console.log('Bonus arrival: source-backed bounds, exact anchors, recalculation, missing data, calendar boundaries, ambiguous rules and no mutation passed');
const {sandbox,storage}=require('./full-app-smoke.test.js');
assert.match(sandbox.BT360.detailPanels(bankWithin),/Bonus payable by Feb 26, 2027/,'Detail must display due-by date rather than a fictitious opening-day arrival');
assert.doesNotMatch(sandbox.BT360.detailPanels(bankWithin),/Oct 29, 2026–Feb 26, 2027/);

assert.equal(sandbox.BT360.sourceEvidenceStatus(publicOffer).promotion,false,'A matched public reference never masquerades as saved original terms');
assert.match(sandbox.BT360.sourceEvidencePanel(publicOffer),/Read matched offer payout rule/);
assert(sandbox.BTBonusAI.contextFor(publicOffer).some(f=>f.id==='arrivalsource'&&f.text.includes('https://banking.citi.com/')));
const before=JSON.stringify([...storage]);
const envelope={kind:'BonusTrackerEntry',schemaVersion:3,verification:{promoSourceUrl:c.promoSourceUrl,feeScheduleSourceUrl:c.feeScheduleSourceUrl,termsVerifiedAt:c.termsVerifiedAt},entry:c};
sandbox.btStageEntryPayload(envelope);
const projected=sandbox.collectModalEntryData();
assert.equal(JSON.stringify(projected.financialRules),JSON.stringify(c.financialRules));
assert.equal(sandbox.BTFinancialRules.estimatedArrival(projected).end,'2026-12-08');
assert(sandbox.BTBonusAI.contextFor(projected).some(x=>x.id==='arrival'&&/Nov 8–Dec 8/.test(x.text)));
assert.match(sandbox.BT360.detailPanels(projected),/Estimated bonus arrival: Nov 8–Dec 8, 2026/);
assert.equal((sandbox.BT360.detailPanels(projected).match(/Estimated bonus arrival/g)||[]).length,1,'One arrival line per detail');
assert.doesNotMatch(sandbox.BT360.detailPanels(projected),/confidence|bt3684[^>]*badge/i);
assert.equal(JSON.stringify([...storage]),before,'Import review and date display do not write live records');
const vm=require('node:vm');sandbox.__arrivalTest=projected;
const backup=vm.runInContext('JSON.stringify(buildPortableBackupPayload())',sandbox);
assert(backup,'Backup remains available');
// Save and backup only this isolated synthetic harness, never provider data.
vm.runInContext('entries=[{...__arrivalTest,id:"SYN-ARRIVAL"}];sv(SK,entries)',sandbox);
const saved=JSON.parse(storage.get('bt_e_v4'))[0];
assert.equal(JSON.stringify(saved.financialRules.payout.window),JSON.stringify(w));
const portable=vm.runInContext('JSON.stringify(buildPortableBackupPayload())',sandbox);
assert(portable.includes('"min":90')&&portable.includes('"max":120'),'Backup preserves typed bounds');
assert.equal(sandbox.BTFinancialRules.estimatedArrival(saved).end,'2026-12-08');
console.log('Arrival JSON import/review/save/backup, AI context and single-line display passed');


 
// Synthetic average-daily-balance offer; no real account data is committed.
const measurementText='Determining your bonus: 90 days (or the previous business day) after opening your checking account, we calculate the average daily balances for days 31-90. A combined average daily balance of $10,000 or more earns the selected bonus tier.';
const balanceOffer=fixture();
balanceOffer.opened='2026-10-29';
balanceOffer.financialRules.version=4;
balanceOffer.tcSourceRaw+=' '+measurementText;
const balanceCondition={id:'synthetic-average-balance',accountId:'checking',kind:'balance-hold',amount:10000,text:measurementText,evidence:{source:'promotion',quote:measurementText}};
balanceOffer.financialRules.requirements.push(balanceCondition);
assert.equal(rules.validate(balanceOffer).ok,true,'Synthetic tiered offer must validate without inventing other account terms.');
assert.deepEqual(rules.balanceMeasurementWindow(balanceOffer,balanceCondition),{start:'2026-11-29',end:'2027-01-27',firstDay:31,lastDay:90,fundsBefore:'2026-11-29',lastPreWindowDate:'2026-11-28',metric:'average-daily-balance',source:'official-promotion-terms'});
const balanceBefore=JSON.stringify(balanceOffer);
assert.match(sandbox.BT360.detailPanels(balanceOffer),/Nov 29, 2026 – Jan 27, 2027/,'Simple requirement retains BOTH verified balance dates');
assert.doesNotMatch(sandbox.BT360.detailPanels(balanceOffer),/Suggested deposit date|planning buffer/,'Simple tracker omits speculative suggested reminders');
assert.doesNotMatch(sandbox.BT360.detailPanels(balanceOffer),/Mark all requirements completed" aria-checked="false"/,'Individual informational rows must not mark every requirement complete');
assert.equal(JSON.stringify(balanceOffer),balanceBefore,'Read-only dates must not rewrite user data');
const changedOpening=JSON.parse(JSON.stringify(balanceOffer));changedOpening.opened='2026-11-01';
assert.deepEqual([rules.balanceMeasurementWindow(changedOpening,balanceCondition).start,rules.balanceMeasurementWindow(changedOpening,balanceCondition).end],['2026-12-02','2027-01-30'],'Dates must recompute from actual opening, not use hardcoded bank dates');
const noSource=JSON.parse(JSON.stringify(balanceOffer));noSource.tcSourceRaw=noSource.tcSourceRaw.replace(measurementText,'');noSource.financialRules.requirements[1].evidence.quote='An unsupported estimate for days 31-90.';
assert.equal(rules.balanceMeasurementWindow(noSource,noSource.financialRules.requirements[1]),null,'Unverified source must never receive fabricated dates');
const withinOpening=make('Bonus is paid within 120 calendar days after account opening.',{basis:'opened',unit:'calendar-days',min:0,max:120});
withinOpening.opened='2026-10-29';
assert.equal(rules.validate(withinOpening).ok,true);
assert.equal(rules.arrivalLabel(rules.estimatedArrival(withinOpening)),'Bonus payable by Feb 26, 2027 · earliest payment date not specified','Within-120 days must not present opening day as an actual likely payment date');
console.log('Source-backed balance measurement and honest payout upper-bound presentation passed');

const unsupportedMeasurement=JSON.parse(JSON.stringify(balanceOffer));
const unsupportedRule=unsupportedMeasurement.financialRules.requirements[1];
const ordinaryText=unsupportedRule.evidence.quote.replace('average daily balances','minimum daily balances');
unsupportedMeasurement.tcSourceRaw=unsupportedMeasurement.tcSourceRaw.replace(unsupportedRule.evidence.quote,ordinaryText);
unsupportedRule.text=ordinaryText;unsupportedRule.evidence.quote=ordinaryText;
assert.equal(rules.balanceMeasurementWindow(unsupportedMeasurement,unsupportedRule),null,'Minimum daily balance must not be relabeled as average daily balance');
const businessMeasurement=JSON.parse(JSON.stringify(balanceOffer));
const businessRule=businessMeasurement.financialRules.requirements[1];
const businessText=businessRule.evidence.quote.replace('for days 31-90','for business days 31-90');
businessMeasurement.tcSourceRaw=businessMeasurement.tcSourceRaw.replace(businessRule.evidence.quote,businessText);
businessRule.text=businessText;businessRule.evidence.quote=businessText;
assert.equal(rules.balanceMeasurementWindow(businessMeasurement,businessRule),null,'Business-day measurement cannot be approximated by calendar days');

const plainBalance=sandbox.BT360.detailPanels(balanceOffer);
assert.match(plainBalance,/Keep a \$10,000 average balance/);
assert.match(plainBalance,/Days 31–90/,'Simple tracker retains the official measurement window');
assert.match(plainBalance,/Requirements/,'Official balance condition remains an actionable requirement');
assert.doesNotMatch(plainBalance,/Suggested deposit date/,'Removed redundant suggested-date card');
assert.doesNotMatch(plainBalance,/>Measured |Balance measurement|planning buffer|daily-minimum rule|funding posting not independently confirmed/);
assert.equal(JSON.stringify(balanceOffer),balanceBefore,'Plain-language display must preserve original rules and dates');

const otherPeriod=JSON.parse(JSON.stringify(balanceOffer)),otherRule=otherPeriod.financialRules.requirements[1];
const otherQuote=otherRule.evidence.quote.replaceAll('31-90','15-45').replaceAll('$10,000','$5,000');
otherPeriod.tcSourceRaw=otherPeriod.tcSourceRaw.replace(otherRule.evidence.quote,otherQuote);otherRule.text=otherQuote;otherRule.evidence.quote=otherQuote;otherRule.amount=5000;
assert.equal(rules.validate(otherPeriod).ok,true);
const otherPanel=sandbox.BT360.detailPanels(otherPeriod);
assert.match(otherPanel,/Keep a \$5,000 average balance/);
assert.match(otherPanel,/Days 15–45/,'Date instructions must adapt to each saved offer, never hardcode a range');

// A saved milestone must not conceal an active balance requirement.
const earlyBalance={...balanceOffer,opened:sandbox.td(),reqMet:sandbox.td()};
assert.match(sandbox.BT360.detailPanels(earlyBalance),/Balance countdown/);
assert.match(sandbox.BT360.detailPanels(earlyBalance),/Starts in 31 days/);
assert.equal(sandbox.BT360.primaryAction(earlyBalance).label,'View balance countdown');
assert.match(sandbox.BT360.primaryAction(earlyBalance).command,/focusBalanceCountdown/);
const depositOffer=JSON.parse(JSON.stringify(balanceOffer));
const depositRule=depositOffer.financialRules.requirements.at(-1);
const depositQuote='Maintain a $10,000 balance for 60 calendar days after the qualifying deposit.';
depositOffer.tcSourceRaw=depositOffer.tcSourceRaw.replace(measurementText,depositQuote);
depositRule.text=depositRule.evidence.quote=depositQuote;
assert.equal(rules.bonusBalancePeriods(depositOffer,'2026-11-25')[0].end,'');
const fundingRow={purpose:'balance-funding',requirementId:depositRule.id,date:'2026-11-25',cycleOpened:depositOffer.opened,bankConfirmed:true,amountCents:1000000};
depositOffer.depositEvidence=[fundingRow];
assert.equal(rules.bonusBalancePeriods(depositOffer,'2026-11-25')[0].end,'2027-01-24');
assert.equal(sandbox.depositProgress(depositOffer).confirmedCents,0);
fundingRow.voidedAt='2026-11-25';
assert.equal(rules.bonusBalancePeriods(depositOffer,'2026-11-25')[0].end,'');

// Synthetic offer wording with exact payout trigger; no named institution or account data.
for (const quote of ['The reward will be paid within 14 days of meeting the promotion requirements stated above.', 'Your bonus will be paid within 14 days after you meet all bonus requirements.', 'Your reward is paid within 14 days after completing the offer requirements.']) {
  assert.deepEqual(rules.payoutWindowFromText(quote),{basis:'reqmet',unit:'calendar-days',min:0,max:14});
}
assert.equal(rules.payoutWindowFromText('Your bonus will be paid within 14 days after you meet all bonus requirements or after account opening.'),null,'Conflicting anchor must remain unresolved');
assert.equal(rules.payoutWindowFromText('Your bonus will be paid within 14 days after making a deposit.'),null,'Unverified event must remain unresolved');
