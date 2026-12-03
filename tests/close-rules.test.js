'use strict';
const core=require('../close-rules-core.js');
const report=core.runSelfTests();
for(const row of report.results)console.log(`${row.ok?'PASS':'FAIL'} ${row.name}${row.ok?'':': '+row.detail}`);
if(!report.ok){console.error(`Close-rule tests failed: ${report.passed}/${report.total}`);process.exit(1)}
console.log(`Close-rule tests passed: ${report.passed}/${report.total} · v${report.version}`);

const assert=require('node:assert/strict');
const hold={bank:'Synthetic Date Anchor',opened:'2026-01-01',bonusRecd:'2026-05-01',minHoldDays:30,closeRuleSource:'manual',closeRestrictionType:'manual-fixed',closeRuleBasis:'reqmet',closeBufferDays:0};
for(const reqMet of ['', 'unknown', '2026-02-30', '2026-2-01']){
  assert(!core.safeCloseDate({...hold,reqMet}), 'Unknown or invalid requirements anchor must remain unresolved: '+reqMet);
  assert.equal(core.daysUntilSafe({...hold,reqMet},'2026-10-18'),null);
}
assert.equal(core.safeCloseDate({...hold,reqMet:'2026-02-28'}),'2026-03-30');
assert.equal(core.safeCloseDate({...hold,closeRuleBasis:'unsupported',reqMet:'2026-02-28'}),null);

const sixMonths={bank:'Synthetic Legacy Calendar',opened:'2026-08-31',bonusRecd:'2026-12-01',
  minHoldDays:180,closeFeeCountdownDays:'180',closeBufferDays:3,closeRuleBasis:'opened',
  closeRuleText:'If the account is closed within six (6) calendar months of account opening, the bonus will be reclaimed.'};
const legacySnapshot=JSON.stringify(sixMonths);
assert.equal(core.rawSafeDate(sixMonths),'2027-02-28','Retention must clamp to the final day of February');
assert.equal(core.safeCloseDate(sixMonths),'2027-03-03','Apply the planning buffer after the anniversary');
assert.equal(core.daysUntilSafe(sixMonths,'2027-02-28'),3);
assert.equal(core.isInBuffer(sixMonths,'2027-02-28'),true);
assert.equal(core.typeForEntry(sixMonths),'explicit-clawback');
assert.equal(JSON.stringify(core.sanitizeEntry(sixMonths)),legacySnapshot,'Never rewrite the legacy record');
const written=core.analyzeText(sixMonths.closeRuleText);
assert.equal(written.days,0);
assert.equal(written.months,6);
assert.equal(written.basis,'opened');
assert.equal(core.durationDays('6 calendar months'),0);
assert.equal(core.rawSafeDate({...sixMonths,opened:'2026-05-01',minHoldDays:0,closeFeeCountdownDays:''}),'2026-11-01','An exact month deadline is not a 30-day estimate');
assert.equal(core.rawSafeDate({...sixMonths,opened:'',closeRuleBasis:'bonus'}),null,'A payout cannot stand in for an opening date');
assert.equal(core.safeCloseDate({...sixMonths,closeRuleText:'Keep the account open for two months after your bonus posts.',bonusRecd:'2026-12-31'}),'2027-03-03');
assert.equal(core.rawSafeDate({...sixMonths,closeRuleText:'Keep the account open for six months after enrollment.'}),null,'Do not substitute opening for an unsupported anchor');
assert.equal(core.rawSafeDate({...sixMonths,closeRuleText:'Keep the account open for six (5) months.'}),null,'Conflicting units must not fall back to 180 days');
assert.equal(core.rawSafeDate({...sixMonths,closeRuleText:'Closing fee: $25 if the account is closed within 6 months of opening.'}),'2026-12-01','Service fees do not define bonus retention');
assert.equal(core.rawSafeDate({...sixMonths,opened:'2024-02-29',closeRuleText:'The account must stay open for twelve calendar months from account opening.'}),'2025-02-28');
