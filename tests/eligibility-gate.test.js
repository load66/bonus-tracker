'use strict';
const G=require('../eligibility-gate.js');

function assert(ok,msg){if(!ok)throw new Error(msg)}
function parts(date){const m=String(date||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);return m?{y:+m[1],mo:+m[2],d:+m[3]}:null}
function addD(date,days){const p=parts(date);if(!p)return'';const d=new Date(Date.UTC(p.y,p.mo-1,p.d));d.setUTCDate(d.getUTCDate()+Number(days||0));return d.toISOString().slice(0,10)}
function addM(date,months){const p=parts(date);if(!p)return'';const total=p.y*12+(p.mo-1)+Number(months||0),y=Math.floor(total/12),mo=((total%12)+12)%12,last=new Date(Date.UTC(y,mo+1,0)).getUTCDate();return `${y}-${String(mo+1).padStart(2,'0')}-${String(Math.min(p.d,last)).padStart(2,'0')}`}

assert(G.VERSION==='1.4.0','Unexpected eligibility gate version');

const bonusRule={
  churnable:true,churnability:'repeatable',churn:'1',churnPeriodValue:12,churnPeriodUnit:'months',
  sourceEligibilityBasis:'bonus-received',bonusRecd:'2026-09-01',
  eligibilityEvidenceText:'Not eligible if you received a Wells Fargo consumer checking bonus within the past 12 months.',
  eligibilityEvidenceSource:'official-promotion-terms'
};
let v=G.validate(bonusRule);
assert(v.ok&&v.basis==='bonus-received'&&v.period.value===12&&v.period.unit==='months','Bonus-received T&C did not verify');
assert(G.officialEligibilityDate(bonusRule,addD,addM)==='2027-09-01','Official eligibility date is wrong');
assert(G.safeEligibilityDate(bonusRule,addD,addM)==='2027-09-03','2-day safe application date is wrong');

const wrongBasis={...bonusRule,sourceEligibilityBasis:'account-opened',churnBasis:'opened',opened:'2026-08-25'};
assert(!G.validate(wrongBasis).ok,'Mismatched account-opened basis passed bonus-received wording');

const sixMonths={
  churnable:true,churnability:'repeatable',churnPeriodValue:6,churnPeriodUnit:'months',sourceEligibilityBasis:'account-opened',opened:'2026-01-31',
  eligibilityEvidenceText:'You are not eligible if you opened a checking account with us within the past 6 months.',
  eligibilityEvidenceSource:'official-promotion-terms'
};
assert(G.validate(sixMonths).ok,'Exact six-month rule did not verify');
assert(G.safeEligibilityDate(sixMonths,addD,addM)==='2026-08-02','Six calendar months was not preserved as calendar months');

const wrongSix={...sixMonths,churnPeriodValue:180,churnPeriodUnit:'days'};
assert(!G.validate(wrongSix).ok,'180 days incorrectly matched a 6-month T&C restriction');

const closeRule={
  churnable:true,churnability:'repeatable',churnPeriodValue:24,churnPeriodUnit:'months',sourceEligibilityBasis:'account-closed',closed:'2026-04-10',
  eligibilityEvidenceText:'Not available if you closed a checking account with us within the previous 24 months.',
  eligibilityEvidenceSource:'official-promotion-terms'
};
assert(G.validate(closeRule).ok&&G.safeEligibilityDate(closeRule,addD,addM)==='2028-04-12','Closed-date 24-month rule failed');


const multiRule={
  churnable:true,churnability:'repeatable',
  bonusRecd:'2026-06-01',closed:'2027-08-01',
  eligibilityRules:[
    {id:'bonus-24m',basis:'bonus-received',periodValue:24,periodUnit:'months',scope:'consumer-checking',evidenceText:'Not eligible if you received a consumer checking bonus within the past 24 months.',evidenceSource:'official-promotion-terms'},
    {id:'closed-12m',basis:'account-closed',periodValue:12,periodUnit:'months',scope:'consumer-checking',evidenceText:'Not eligible if you closed a consumer checking account within the past 12 months.',evidenceSource:'official-promotion-terms'}
  ]
};
v=G.validate(multiRule);
assert(v.ok&&v.rules.length===2,'Multiple eligibility restrictions did not verify');
assert(G.officialEligibilityDate(multiRule,addD,addM)==='2028-08-01','Latest actual eligibility date was not selected');
assert(G.controllingRule(multiRule,addD,addM)?.id==='closed-12m','Shorter close-based rule should control because it ends later');
assert(G.safeEligibilityDate(multiRule,addD,addM)==='2028-08-03','Multi-rule safe eligibility date is wrong');
const multiStamped=G.stamp(multiRule);
assert(multiStamped.eligibilityRules.length===2&&multiStamped.churnBasis==='multiple','Stamped multi-rule entry did not preserve every restriction');

const missingClose={...multiRule,closed:''};
assert(G.officialEligibilityDate(missingClose,addD,addM)==='','Tracker produced a final eligibility date while one rule anchor was still missing');
assert(G.controllingRule(missingClose,addD,addM)===null,'Partial rules incorrectly produced a controlling-rule verdict');
for(const value of ['12junk','12.5',12.5,Infinity,'9007199254740992']){
  assert(G.periodFromRule({periodValue:value,periodUnit:'months'})===null,'Malformed cooldown was accepted: '+value);
}
for(const date of ['2026-02-30','2026-13-01','2026-9-01','not-a-date']){
  assert(G.officialEligibilityDate({...bonusRule,bonusRecd:date},addD,addM)==='','Invalid calendar anchor produced eligibility: '+date);
  assert(G.applicationReadyDate({...currentCustomerPlaceholder(),closed:date},addD,addM)==='2027-09-03','A current-customer sentence must not turn an invalid close date into the eligibility date');
}
function currentCustomerPlaceholder(){return {...bonusRule,eligibilityEvidenceText:'New checking customers only. '+bonusRule.eligibilityEvidenceText};}
assert(G.officialEligibilityDate(bonusRule,()=>'',()=>{throw new Error('out of range')})==='','Calculator exception escaped eligibility evaluation');
assert(G.officialEligibilityDate(bonusRule,addD,()=> '2027-02-30')==='','Invalid calculator output produced eligibility');
assert(G.ruleConditionState({}, {condition:{type:'unsupported-condition'}})==='unknown','Unsupported condition became active');
const unsupportedCondition={...multiRule,eligibilityRules:multiRule.eligibilityRules.map((r,i)=>i?{...r,condition:{type:'unsupported-condition'}}:r)};
assert(!G.validate(unsupportedCondition).ok,'Unknown condition was discarded during normalization');
assert(G.officialEligibilityDate(unsupportedCondition,addD,addM)==='','Unknown condition allowed a final date');
assert(G.controllingRule(unsupportedCondition,addD,addM)===null,'Unknown condition allowed a controlling rule');


const usBankFinePrint='To be eligible, you or any owner(s) on your new Bank Smartly Checking account cannot have an existing U.S. Bank consumer checking account, had a U.S. Bank consumer checking account in the last 12 months or received other U.S. Bank consumer checking bonus offers within the past 12 months.';
const usBankRules={
  churnable:true,churnability:'repeatable',opened:'2026-05-10',closed:'2026-08-01',tcSourceRaw:usBankFinePrint,
  eligibilityRules:[
    {id:'ownership-12m',basis:'account-ownership-ended',periodValue:12,periodUnit:'months',scope:'us-bank-consumer-checking',evidenceText:usBankFinePrint,evidenceSource:'official-promotion-terms'},
    {id:'offer-12m',basis:'bonus-offer-received',periodValue:12,periodUnit:'months',anchorDate:'2026-05-01',scope:'us-bank-consumer-checking',evidenceText:usBankFinePrint,evidenceSource:'official-promotion-terms'}
  ]
};
v=G.validate(usBankRules);
assert(v.ok&&v.rules.length===2,'U.S. Bank-style ownership/bonus-offer rules did not verify separately');
assert(v.rules.some(r=>r.basis==='account-ownership-ended')&&v.rules.some(r=>r.basis==='bonus-offer-received'),'U.S. Bank semantic anchors were collapsed');
assert(G.officialEligibilityDate(usBankRules,addD,addM)==='2027-08-01','Later account-ownership clearing date did not control equal 12-month rules');
assert(G.safeEligibilityDate(usBankRules,addD,addM)==='2027-08-03','U.S. Bank-style safe date is wrong');

const wrongUsBankBasis={...usBankRules,eligibilityRules:[
  usBankRules.eligibilityRules[0],
  {...usBankRules.eligibilityRules[1],basis:'bonus-received'}
]};
assert(!G.validate(wrongUsBankBasis).ok,'Phrase "received bonus offers" was incorrectly accepted as bonus payout received');

const discoveredUsBank=G.discoverTimedRestrictions(usBankFinePrint);
assert(discoveredUsBank.some(r=>r.basis==='account-ownership-ended')&&discoveredUsBank.some(r=>r.basis==='bonus-offer-received'),'T&C discovery missed U.S. Bank ownership or bonus-offer restriction');
assert(!discoveredUsBank.some(r=>r.basis==='bonus-received'),'T&C discovery mislabeled a bonus offer as a bonus payout');


const chaseFinePrint='Checking offer is not available to existing Chase checking customers. Savings offer is not available to existing Chase savings customers. Both offers are not available to those whose accounts have been closed within 90 days or closed with a negative balance within the last 3 years. You can receive only one new checking and one new savings account opening related bonus every two years from the last coupon enrollment date and only one bonus per account. Coupon is good for one-time use.';
const chaseRules={
  churnable:true,churnability:'repeatable',opened:'2026-05-01',closed:'2026-08-01',closedWithNegativeBalance:false,tcSourceRaw:chaseFinePrint,
  eligibilityRules:[
    {id:'closed-90d',basis:'account-closed',periodValue:90,periodUnit:'days',scope:'chase-checking',evidenceText:chaseFinePrint,evidenceSource:'official-promotion-terms'},
    {id:'negative-close-3y',basis:'account-closed',periodValue:3,periodUnit:'years',scope:'chase-checking',condition:{type:'closed-with-negative-balance',expected:true},evidenceText:chaseFinePrint,evidenceSource:'official-promotion-terms'},
    {id:'coupon-2y',basis:'offer-enrollment',periodValue:2,periodUnit:'years',scope:'chase-checking',anchorFallback:'account-opened',evidenceText:chaseFinePrint,evidenceSource:'official-promotion-terms'}
  ]
};
v=G.validate(chaseRules);
assert(v.ok&&v.rules.length===3,'Chase-style conditional/enrollment rules did not verify');
assert(G.officialEligibilityDate(chaseRules,addD,addM)==='2028-05-01','Coupon enrollment fallback to opening date did not control normal Chase churn');
assert(G.safeEligibilityDate(chaseRules,addD,addM)==='2028-05-03','Chase normal safe churn date is wrong');
assert(G.controllingRule(chaseRules,addD,addM)?.id==='coupon-2y','Coupon enrollment rule should control a normal Chase closure');

const chaseNegative={...chaseRules,closedWithNegativeBalance:true};
assert(G.officialEligibilityDate(chaseNegative,addD,addM)==='2029-08-01','Conditional 3-year negative-balance rule did not activate');
assert(G.safeEligibilityDate(chaseNegative,addD,addM)==='2029-08-03','Negative-balance safe churn date is wrong');
assert(G.controllingRule(chaseNegative,addD,addM)?.id==='negative-close-3y','Negative-balance conditional rule should control when applicable');

const chaseUnknown={...chaseRules};delete chaseUnknown.closedWithNegativeBalance;
assert(G.officialEligibilityDate(chaseUnknown,addD,addM)==='','Tracker guessed a final date before the negative-balance condition was answered');

const chaseDiscovered=G.discoverTimedRestrictions(chaseFinePrint);
assert(chaseDiscovered.some(r=>r.basis==='offer-enrollment'&&r.period.value===2&&r.period.unit==='years'),'Coupon enrollment cooldown was not discovered');
assert(chaseDiscovered.some(r=>r.basis==='account-closed'&&r.period.value===90&&r.period.unit==='days'&&!r.condition),'Normal 90-day close rule was not discovered');
assert(chaseDiscovered.some(r=>r.basis==='account-closed'&&r.period.value===3&&r.period.unit==='years'&&r.condition?.type==='closed-with-negative-balance'),'Conditional 3-year negative-balance rule was not discovered');

const chaseMissingCondition={...chaseRules,eligibilityRules:chaseRules.eligibilityRules.map(r=>r.id==='negative-close-3y'?({...r,condition:null}):r)};
assert(!G.validate(chaseMissingCondition).ok,'Conditional Chase rule passed after its negative-balance condition was removed');

const noEvidence={churnable:true,churnability:'repeatable',churn:'1',sourceEligibilityBasis:'bonus-received'};
assert(!G.validate(noEvidence).ok,'Manual dropdown values passed without T&C evidence');

const lifetime={
  churnable:false,churnability:'not-repeatable',
  eligibilityEvidenceText:'This bonus is available once per lifetime and is not repeatable.',
  eligibilityEvidenceSource:'official-promotion-terms'
};
assert(G.validate(lifetime).ok,'Explicit non-repeatable wording did not verify');

const currentCustomer={
  ...bonusRule,closed:'',
  eligibilityEvidenceText:'New checking customers only. Not eligible if you received a checking bonus within the past 12 months.'
};
v=G.validate(currentCustomer);
assert(v.ok&&v.currentCustomerExcluded&&!v.mustCloseBeforeReapply,'Current-customer wording was treated as a close prerequisite');
const stamped=G.stamp(currentCustomer);
assert(stamped.currentCustomerEvidenceText&&stamped.reapplicationAction==='cooldown-only','Current-customer evidence was not kept separate from closure');
assert(!G.validate(stamped).mustCloseBeforeReapply,'Stamped entry invented a close-before-reapply rule');
assert(G.applicationReadyDate(currentCustomer,addD,addM)==='2027-09-03','Known cooldown was hidden because the offer is for new customers');
const mustClose={...currentCustomer,eligibilityEvidenceText:currentCustomer.eligibilityEvidenceText+' You must close the checking account before reapplying.'};
assert(G.validate(mustClose).mustCloseBeforeReapply,'Explicit close-before-reapply wording was ignored');
assert(G.applicationReadyDate(mustClose,addD,addM)==='','Application-ready date was shown while a required account closure is missing');
assert(G.applicationReadyDate({...mustClose,closed:'2027-08-15'},addD,addM)==='2027-09-03','Early account close incorrectly moved the cooldown date');
assert(G.applicationReadyDate({...mustClose,closed:'2027-09-10'},addD,addM)==='2027-09-10','Later required account close was not respected');

console.log('Eligibility evidence gate passed: single/multi-rule wording, U.S. Bank semantics, Chase conditional/enrollment rules, latest-date control, exact units, and safe dates verified');
assert(!G.discoverTimedRestrictions('Checking offer is not available to existing Chase checking customers or those whose accounts have been closed within 90 days or closed with a negative balance within the last 3 years.').some(r=>r.basis==='account-ownership-ended'),'Have been closed is a closure rule, not an ownership lookback');



// Compound official-style lookback: two distinct clocks in one sentence must not
// be mixed into four invented cooldown rules. All names/events here are synthetic.
const compoundText='Offer not available for customers who have received a new consumer checking account monetary bonus within the last 24 months and have or have had a Synthetic Community Bank checking account within the last 12 months.';
const discoveredCompound=G.discoverTimedRestrictions(compoundText);
assert(discoveredCompound.length===2,'A compound lookback produced spurious cross-product restrictions');
assert(discoveredCompound.some(x=>x.basis==='bonus-received'&&x.period.value===24&&x.period.unit==='months'),'Bonus-received 24-month lookback lost');
assert(discoveredCompound.some(x=>x.basis==='account-ownership-ended'&&x.period.value===12&&x.period.unit==='months'),'Ownership-ended 12-month lookback lost');
const compound={
  churnable:true,churnability:'repeatable',opened:'2026-10-29',tcSourceRaw:compoundText,
  eligibilityEvidenceText:compoundText,eligibilityEvidenceSource:'official-promotion-terms',
  bonusRecd:'',closed:'',
  eligibilityRules:[
    {id:'bonus-24',basis:'bonus-received',periodValue:24,periodUnit:'months',scope:'consumer checking bonus',evidenceText:compoundText,evidenceSource:'official-promotion-terms'},
    {id:'ownership-12',basis:'account-ownership-ended',periodValue:12,periodUnit:'months',scope:'consumer checking ownership',evidenceText:compoundText,evidenceSource:'official-promotion-terms'}
  ]
};
const compoundVerdict=G.validate(compound);
assert(compoundVerdict.ok&&compoundVerdict.rules.length===2,'Valid separate lookbacks did not verify');
assert(compoundVerdict.currentCustomerExcluded===true,'Current-account restriction omitted by compound wording');
assert(compoundVerdict.mustCloseBeforeReapply===true,'Ownership cooldown did not require an account closure');
assert(G.officialEligibilityDate(compound,addD,addM)==='', 'A future churn date was fabricated without payout and closure dates');
const compoundPaidClosed={...compound,bonusRecd:'2027-01-19',closed:'2027-11-04'};
assert(G.officialEligibilityDate(compoundPaidClosed,addD,addM)==='2029-01-19','Bonus 24-month clock should control in this scenario');
assert(G.safeEligibilityDate(compoundPaidClosed,addD,addM)==='2029-01-21','Two-calendar-day eligibility cushion should be separate from bank rule');
const compoundLaterClosed={...compound,bonusRecd:'2027-01-19',closed:'2028-08-04'};
assert(G.officialEligibilityDate(compoundLaterClosed,addD,addM)==='2029-08-04','Ownership-ended 12-month clock should control after later closure');
const wrongCompound={...compound,eligibilityRules:[
  {id:'wrong-12',basis:'bonus-received',periodValue:12,periodUnit:'months',scope:'consumer checking bonus',evidenceText:compoundText,evidenceSource:'official-promotion-terms'},
  compound.eligibilityRules[1]
]};
assert(!G.validate(wrongCompound).ok,'Incorrectly cross-paired bonus cooldown was accepted');

// Exact per-member offer caps cannot be turned into a recurring/lifetime rule.
for(const wording of ['The offer is limited to one $300 Welcome Bonus per member.','The promotion offer is limited to one $200 bonus per customer.']){
 const e={churnable:false,churnability:'not-repeatable',eligibilityEvidenceText:wording,eligibilityEvidenceSource:'official-promotion-terms',tcSourceRaw:wording};
 assert(G.validate(e).ok,'An explicit one-use-per-member offer was rejected');
 assert(G.recorded(e).decision==='nonrepeatable','An offer cap became a repeatable cooldown');
}
for(const wording of ['The offer is limited to one $300 Welcome Bonus per member per calendar year.','The offer is limited to one $300 Welcome Bonus per member every 24 months.','The offer is limited to one checking account per member.']){
 assert(!G.validate({churnable:false,churnability:'not-repeatable',eligibilityEvidenceText:wording,eligibilityEvidenceSource:'official-promotion-terms',tcSourceRaw:wording}).ok,'A recurring or non-bonus cap was treated as one-time');
}

// Synthetic cash-incentive wording: explicitly payment-anchored, not opening-based.
const incentiveQuote='New customers may not be eligible for another cash incentive until 24 months have passed since the most recent payment.';
const incentiveEntry={churnable:true,tcSourceRaw:'Not eligible if you closed a personal checking account within the last 12 months. '+incentiveQuote,closed:'2027-05-01',bonusRecd:'2027-04-12',eligibilityRules:[{id:'close-12',basis:'account-closed',periodValue:12,periodUnit:'months',scope:'personal-checking',evidenceText:'Not eligible if you closed a personal checking account within the last 12 months.',evidenceSource:'official-promotion-terms'},{id:'incentive-24',basis:'bonus-received',periodValue:24,periodUnit:'months',scope:'all deposit relationships; discretionary',evidenceText:incentiveQuote,evidenceSource:'official-promotion-terms'}]};
assert(G.validate(incentiveEntry).ok,'Explicit cash incentive lookback should verify');
assert(G.safeEligibilityDate(incentiveEntry,addD,addM)==='2029-04-14','Most recent payment must control conservative review');
assert(!G.validate({...incentiveEntry,eligibilityRules:[incentiveEntry.eligibilityRules[0]]}).ok,'Missing payment lookback passed');
assert(!G.validate({...incentiveEntry,eligibilityRules:[incentiveEntry.eligibilityRules[0],{...incentiveEntry.eligibilityRules[1],basis:'account-opened'}]}).ok,'Payment lookback accepted wrong anchor');
assert(!G.validate({...incentiveEntry,eligibilityRules:[incentiveEntry.eligibilityRules[0],{...incentiveEntry.eligibilityRules[1],periodValue:12}]}).ok,'Payment lookback accepted wrong duration');
assert(G.safeEligibilityDate({...incentiveEntry,bonusRecd:''},addD,addM)==='','Unreceived payment must not manufacture review date');
