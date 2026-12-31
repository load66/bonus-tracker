'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm');
const {sandbox:s,storage}=require('./full-app-smoke.test.js');
const run=code=>vm.runInContext(code,s);
const fixture=[{bank:'Synthetic Bank',accountType:'personal',opened:'2025-04-04',closed:'2025-12-25',bonus:450,bonusRecd:'2025-08-01',churn:'1',churnable:true,notes:'SECRET_NOTE',accountNumber:'9876543210',balance:999999,accessToken:'SECRET_TOKEN',
 previousCycles:[{opened:'2024-01-01',closed:'2024-12-01',bonus:300,bonusRecd:'2024-03-01',notes:'PRIVATE_HISTORY'}]},
 {bank:'Synthetic Bank',accountType:'business',opened:'2026-04-05',bonus:400,notes:'PRIVATE_BUSINESS'},
 {bank:'Test Bank 12345678',accountType:'personal',opened:'2026-02-30',bonus:0,closed:'bad',eligibilityRules:[{id:'secret-id',evidenceText:'SECRET_EVIDENCE'}]}];
run('entries='+JSON.stringify(fixture)+';invalidateEligibilityPolicyCache();');
const before=JSON.stringify([...storage]),entryBefore=run('JSON.stringify(entries)');
const summary=s.buildEligibilitySummary(),serialized=JSON.stringify(summary);
assert.equal(summary.kind,'BonusTrackerEligibilitySummary');
assert.equal(summary.accounts.length,4);
const [personal,prior,business,unknown]=summary.accounts;
assert.equal(personal.accountType,'personal');
assert.equal(personal.nextReviewDate,s.churnReadyDate(run('entries[0]')));
assert.equal(personal.closed,'2025-12-25');
assert.equal(personal.safetyBufferDays,2);
assert.equal(prior.cycle,'previous');assert.equal(prior.bonusReceived,'2024-03-01');
assert.equal(business.accountType,'business');assert.equal(business.status,'open');assert.equal(business.nextReviewDate,null);
assert.equal(unknown.opened,null);assert.equal(unknown.closed,null);assert.equal(unknown.status,'opening-not-recorded');
assert.doesNotMatch(serialized,/SECRET_|PRIVATE_|9876543210|999999|12345678|secret-id|accountNumber|accessToken|notes|storageSnapshot/);
assert.equal(JSON.stringify([...storage]),before);
assert.equal(run('JSON.stringify(entries)'),entryBefore);
assert.match(s.BT360.settings(),/Export eligibility summary/);
assert.doesNotMatch(serialized,/full-fidelity-portable/);
console.log('Private summary: current and prior cycles, canonical review, redacted labels, excluded secrets, no mutations.');

// Synthetic structured records include the planning facts but exclude raw quotations and references.
(async()=>{
 const {fixture:structuredFixture}=require('./fixtures/financial-rules.cjs');
 const e=structuredFixture();e.depositEvidence=[{id:'PRIVATE_DEPOSIT',cycleOpened:e.opened,date:e.opened,amountCents:50000,bankConfirmed:true,method:'PRIVATE_METHOD',note:'PRIVATE_NOTE'},{id:'PRIVATE_FUND',cycleOpened:e.opened,date:e.opened,amountCents:100000,bankConfirmed:true,purpose:'balance-funding'}];
 e.checklist=[{structuredRequirementId:e.financialRules.requirements[0].id,structuredRequirementSource:JSON.stringify(e.financialRules.requirements[0]),done:true,text:'PRIVATE_CHECKLIST'}];
 e.offerEnrollmentDate=e.opened;
 run('entries='+JSON.stringify([e])+';invalidateEligibilityPolicyCache();');
 const snapshot=s.buildEligibilitySummary();const a=snapshot.accounts[0],f=a.financial;
 assert.equal(snapshot.schemaVersion,2);assert.equal(snapshot.coverage.current,1);assert.equal(a.productType,'checking');
 assert.equal(a.offerEnrollmentDate,e.opened);assert.equal(f.status,'validated');assert.equal(f.requirements[0].requiredAmount,500);assert.equal(f.requirements[0].passiveHold,false);assert.equal(f.holdCountdown.state,'pending');assert.equal(f.checkProgress.total,1);assert(Array.isArray(f.feePeriods));assert.equal(f.requirements[0].userChecked,true);
 assert.equal(f.fees[1].feeAmount,10);assert.equal(f.fees[1].waiver.conditions[0].amount,50);assert.equal(f.depositEvidenceSummary.bankConfirmedAmount,500);assert.equal(f.depositEvidenceSummary.bankConfirmedFundingAmount,1000);
 assert.doesNotMatch(JSON.stringify(snapshot),/PRIVATE_|tcSourceRaw|feeScheduleRaw|evidenceText|sourceUrl|promoCode|structuredRequirementSource/);
 s.TextEncoder=TextEncoder;const key='bt_eligibility_export_receipt_v2';
 assert.equal((await s.eligibilityExportFreshness(snapshot)).state,'none');
 await s.rememberEligibilityExport(snapshot);assert.equal((await s.eligibilityExportFreshness()).state,'current');
 const receipt=JSON.parse(storage.get(key));assert.deepEqual(Object.keys(receipt).sort(),['digest','generatedAt','schemaVersion']);
 run('entries[0].notes="private note only";invalidateEligibilityPolicyCache();');assert.equal((await s.eligibilityExportFreshness()).state,'current','Omitted notes do not affect summary freshness');
 run('entries[0].reqMet="2026-12-01";invalidateEligibilityPolicyCache();');assert.equal((await s.eligibilityExportFreshness()).state,'changed');
 await s.rememberEligibilityExport(s.buildEligibilitySummary());assert.equal((await s.eligibilityExportFreshness()).state,'current');
 const old=JSON.parse(storage.get(key));old.generatedAt=new Date(Date.now()-2*86400000).toISOString();storage.set(key,JSON.stringify(old));assert.equal((await s.eligibilityExportFreshness()).state,'old');
 console.log('Export schema 2, aggregate evidence, freshness receipt, and changed/old detection passed');
})().catch(e=>{console.error(e);process.exitCode=1});
