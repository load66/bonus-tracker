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
