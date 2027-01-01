'use strict';
const assert=require('assert');
const {sandbox,app,storage}=require('./full-app-smoke.test.js');
const before=JSON.stringify([...storage]);

// Feed validation has rolling age/freshness windows as well as offer expiry.
// This suite uses historical fixtures. Keep all generated timestamps consistent
// with its synthetic clock, regardless of the host's calendar.
const HostDate=global.Date,fixtureNow=HostDate.parse('2026-10-11T17:00:00Z');
const Date=class extends HostDate{
 constructor(...args){super(...(args.length?args:[fixtureNow]))}
 static now(){return fixtureNow}
};
const originalSandboxDate=sandbox.Date;
sandbox.Date=Date;
try{

// Offer discovery uses the selected Personal/Business audience, not the
// account's unrelated category pill or an old bank-cooldown decision.
const offersAPI=sandbox.BTBankBonusFeed;
// Browser regression uses this stable search control while focus and saved filters persist.
assert(require('node:fs').readFileSync('bank-bonuses.js','utf8').includes('placeholder="Search bank bonuses…"'),'Retain the tested offer-search control text');
const sampleOffers=[
 {title:'Synthetic Consumer Checking $300',product:'checking',bank:'Synthetic Consumer'},
 {title:'Synthetic Biz Savings $400',product:'savings',bank:'Synthetic Biz'},
 {title:'Synthetic Business account offer',product:'checking',bank:'Synthetic Business'},
 {title:'Synthetic No-Type $200',product:'',bank:'Synthetic'},
 {title:'Synthetic Structured Savings Reward',product:'savings',bank:'Structured'}
];
assert.equal(offersAPI.offerAudience(sampleOffers[0]),'personal');
assert.deepEqual(Array.from(offersAPI.offersForAudience(sampleOffers,'all'),x=>x.title),sampleOffers.map(x=>x.title),'All audience includes both products plus identity-unknown offers without classification changes');
assert.equal(offersAPI.offerAudience(sampleOffers[1]),'business','Business wording overrides generic Savings product metadata');
assert.equal(offersAPI.offerAudience(sampleOffers[2]),'business','Business wording overrides Checking metadata');
assert.equal(offersAPI.offerAudience(sampleOffers[3]),'unverified','Unknown product cannot be labeled personal with confidence');
assert.deepEqual(Array.from(offersAPI.offersForAudience(sampleOffers,'business'),x=>x.title),[sampleOffers[1].title,sampleOffers[2].title]);
assert.deepEqual(Array.from(offersAPI.offersForAudience(sampleOffers,'personal'),x=>x.title),[sampleOffers[0].title,sampleOffers[3].title,sampleOffers[4].title]);
assert.equal(offersAPI.matchesCategory(sampleOffers[4],'savings'),true,'Structured product metadata filters savings even if title omits Savings keyword');
assert.equal(offersAPI.matchesCategory(sampleOffers[1],'checking'),false,'A business savings post must not appear in Checking');
assert.equal(offersAPI.matchesCategory(sampleOffers[1],'business'),true,'Business includes savings, not just Checking');
assert.equal(offersAPI.matchesCategory(sampleOffers[2],'checking'),true,'Business Checking appears in business account Checking filter');
assert.equal(offersAPI.checkedAge('not a date'),'check time unavailable');
const savedAudience=sandbox.BT360.audience;
assert.match(sandbox.BT360.segments(),/All accounts/,'Combined scope remains discoverable on every screen');
const originalAudienceSetting=storage.get('bt3628_audience_session');
try{
 sandbox.BT360.setAudience('personal');
 sandbox.btRadarOfferPill('business');
 assert.equal(sandbox.BT360.audience,'all','The Business offer pill must keep the unified view, not switch the entire app to Business');
 assert.equal(typeof sandbox.rBankBonuses,'function','Offer renderer must remain installed');
 sandbox.BT360.setAudience('personal');
 assert.equal(sandbox.BT360.audience,'personal');
 // Category resets on returning to Personal rather than hiding all consumer posts.
 assert.equal(offersAPI.offersForAudience(sampleOffers,'personal').some(x=>x.bank==='Synthetic Consumer'),true);
}finally{sandbox.BT360.setAudience(savedAudience);if(originalAudienceSetting===undefined)storage.delete('bt3628_audience_session');else storage.set('bt3628_audience_session',originalAudienceSetting);}

const safe={schemaVersion:1,checkedAt:'2026-10-11T12:00:00Z',offers:[{title:'Bank <img onerror=alert(1)> $500 Bonus',url:'https://www.doctorofcredit.com/bank-bonus/',publishedAt:'2026-10-10T12:00:00Z'}]};
assert.equal(sandbox.BTBankBonusFeed.validate(safe).offers.length,1);
assert.equal(sandbox.BTBankBonusFeed.validate({...safe,offers:[{...safe.offers[0],url:'javascript:alert(1)'}]}).offers.length,0);
assert.equal(sandbox.BTBankBonusFeed.validate({...safe,offers:[{...safe.offers[0],publishedAt:'2099-01-01'}]}).offers.length,0);
assert.throws(()=>sandbox.BTBankBonusFeed.validate({...safe,checkedAt:'bad'}));
assert.throws(()=>sandbox.BTBankBonusFeed.validate({...safe,schemaVersion:3}));
const additional={...safe,schemaVersion:2,offers:[{...safe.offers[0],title:'U.S. Bank $450 Checking Bonus',url:'https://frequentmiler.com/us-bank-bonus/',groupKey:'bank us 450 checking',availability:'nationwide'},{...safe.offers[0],title:'US Bank $450 Checking Bonus',url:'https://www.hustlermoneyblog.com/us-bank-bonus/',groupKey:'bank us 450 checking',availability:'nationwide'},{...safe.offers[0],title:'US Bank $500 Checking Bonus',groupKey:'bank us 500 checking',availability:'unknown'}]};
const multi=sandbox.BTBankBonusFeed.validate(additional);
assert.equal(multi.offers.length,3);
assert.equal(sandbox.BTBankBonusFeed.group(multi.offers).length,2);
assert.equal(sandbox.BTBankBonusFeed.group(multi.offers)[0].links.length,2);
assert.equal(sandbox.BTBankBonusFeed.filter(multi.offers,'U.S. Bank','nationwide').length,1);
assert.equal(sandbox.BTBankBonusFeed.filter(multi.offers,'Wells Fargo','all').length,0);
assert.equal(sandbox.BTBankBonusFeed.group([multi.offers[0],{...multi.offers[1],availability:'regional'}])[0].availability,'unknown');
assert.equal(sandbox.BTBankBonusFeed.validate({...safe,offers:[{...safe.offers[0],url:'https://frequentmiler.com.evil.test/bank/'}]}).offers.length,0);
assert.equal(JSON.stringify([...storage]),before,'Feed validator changed account storage');
assert.ok(app.innerHTML.includes('Bank Bonuses'),'New tab not rendered');
assert.ok(!require('fs').readFileSync('style.css','utf8').includes('.tabs .tb:nth-child(5)'),'Obsolete fifth-tab hide rule remains');
const offer={title:'Wells Fargo $325 Checking Bonus',url:'https://www.hustlermoneyblog.com/wells-fargo-checking-bonus/'};
const evidence={schemaVersion:1,status:'complete',records:{[offer.url]:{offerTitle:offer.title,offerUrl:offer.url,status:'evidence-found',officialCheckedAt:new Date().toISOString(),aiCheckedAt:new Date().toISOString(),reason:'Extracted quotations need review.',fields:{bonus:{value:'$325',quote:'Receive a $325 bonus.',sourceUrl:'https://accountoffers.wellsfargo.com/checkingoffer/',sourceHash:'a'.repeat(64)}}}}};
assert.equal(sandbox.BTBankBonusFeed.evidence(offer,evidence).fields.bonus.value,'$325');
assert.equal(sandbox.BTBankBonusFeed.evidence({...offer,title:'Wells Fargo $500 Bonus'},evidence),null);
assert.equal(sandbox.BTBankBonusFeed.evidence(offer,{...evidence,status:'unavailable'}),null);
const stale=JSON.parse(JSON.stringify(evidence));stale.records[offer.url].officialCheckedAt='2020-01-01';
assert.equal(Object.keys(sandbox.BTBankBonusFeed.evidence(offer,stale).fields).length,0);
const unsafe=JSON.parse(JSON.stringify(evidence));unsafe.records[offer.url].fields.bonus.sourceUrl='https://www.wellsfargo.com.evil.test/';
assert.equal(Object.keys(sandbox.BTBankBonusFeed.evidence(offer,unsafe).fields).length,0);
assert.equal(JSON.stringify([...storage]),before,'Evidence projection changed saved account storage');
console.log('Bank feed validation passed: schema, safe links, future dates, tab and account isolation');
const fresh=sandbox.BTBankBonusFeed.evidence(offer,evidence);
const candidate={...offer,publishedAt:new Date().toISOString(),groupKey:'wells',availability:'nationwide',evidence:fresh};
assert.equal(sandbox.BTBankBonusFeed.amount(candidate),325);
assert.equal(sandbox.BTBankBonusFeed.filter([candidate],'','all',{amount:'300'}).length,1);
assert.equal(sandbox.BTBankBonusFeed.filter([candidate],'','all',{amount:'500'}).length,0);
assert.equal(sandbox.BTBankBonusFeed.filter([candidate],'','all',{fees:'missing'}).length,1);
assert.equal(sandbox.BTBankBonusFeed.filter([candidate],'','all',{fees:'present'}).length,0);
assert.equal(sandbox.BTBankBonusFeed.filter([candidate],'','all',{activity:'missing'}).length,1);
assert.equal(sandbox.BTBankBonusFeed.filter([{...candidate,evidence:{...fresh,status:'needs-review'}}],'','all',{amount:'unknown'}).length,1,'Mismatched amount must remain unknown');
assert.equal(sandbox.BTBankBonusFeed.filter([{...candidate,evidence:{...fresh,fields:{bonus:{value:'$325 or $500'}}}}],'','all',{amount:'unknown'}).length,1,'Tiered amounts must remain unknown');
const changedEvidence=JSON.parse(JSON.stringify(evidence));
changedEvidence.records[offer.url].changesAt=new Date().toISOString();
changedEvidence.records[offer.url].changes=[{field:'monthly_fee',before:'$10',after:'$15',kind:'changed'},{field:'evil',before:'unsafe',after:'unsafe',kind:'changed'}];
const changedProjection=sandbox.BTBankBonusFeed.evidence(offer,changedEvidence);
assert.equal(changedProjection.changes.length,1);
assert.equal(sandbox.BTBankBonusFeed.filter([{...candidate,evidence:changedProjection}],'','all',{evidence:'changed'}).length,1);
changedEvidence.records[offer.url].officialCheckedAt='2020-01-01';
assert.equal(sandbox.BTBankBonusFeed.evidence(offer,changedEvidence).changes.length,0,'Stale changes must not appear current');
assert.equal(JSON.stringify([...storage]),before,'Review and filters changed saved account storage');
console.log('Evidence review passed: amount uncertainty, fee/activity filters, change validation and private-data isolation');

const malformed=JSON.parse(JSON.stringify(evidence));
malformed.records[offer.url].fields.bonus.value='';
malformed.records[offer.url].fields.toString={value:'$325',quote:'$325',sourceUrl:'https://accountoffers.wellsfargo.com/checkingoffer/',sourceHash:'a'.repeat(64)};
assert.equal(Object.keys(sandbox.BTBankBonusFeed.evidence(offer,malformed).fields).length,0,'Empty values and inherited field names must be rejected');
assert.equal(sandbox.BTBankBonusFeed.amount({...candidate,evidence:{...fresh,fields:{bonus:{value:'$3,25'}}}}),null,'Malformed currency must stay unknown');

// Geography never guesses availability from a bank name or a missing restriction.
const priority=sandbox.BTBankBonusFeed;
const geo=(title,area='MO',availability='unknown')=>priority.geography({title,availability},area);
assert.equal(geo('[CA, UT In Branch] Columbia Bank $250 Checking Bonus').kind,'outside');
assert.equal(geo('(Update) [MO, KS] Regional Bank $300 Checking Bonus').kind,'listed');
assert.equal(geo('[MO, Select Counties only] Regional Bank $300').kind,'listed');
assert.match(geo('[MO, Select Counties only] Regional Bank $300').detail,/local limits/);
assert.equal(geo('Wells Fargo $325 Checking Bonus').kind,'unknown');
assert.equal(geo('Any Bank (Nationwide)').kind,'nationwide');
assert.equal(geo('[CA only] Any Bank (Nationwide)').kind,'unknown','Contradictory geography must not become exclusion');
assert.equal(geo('[Nationwide except MO] Any Bank').kind,'outside');
assert.equal(geo('[CA only] Any Bank','CA').kind,'listed');
assert.equal(geo('[CA only] Any Bank','').kind,'unknown');
const context={today:'2026-10-14',family:n=>String(n).toLowerCase().replace(/\b(?:bank|biz|business|personal)\b/g,'').replace(/\s+/g,' ').trim(),audience:e=>e.accountType||'personal',nonrepeat:e=>e.churnable===false,ready:e=>e.reviewDate||''};
const rows=[{bank:'Soon Bank',closed:'2026-01-01',reviewDate:'2026-11-01'}, {bank:'Ready Bank',closed:'2026-01-01',reviewDate:'2026-10-13'}, {bank:'Later Bank',closed:'2026-01-01',reviewDate:'2026-12-01'}, {bank:'Open Bank',closed:'',reviewDate:'2026-01-01'}, {bank:'Once Bank',closed:'2026-01-01',churnable:false}, {bank:'Unknown Bank',closed:'2026-01-01'}, {bank:'Chase Biz',accountType:'business',closed:'2026-01-01',reviewDate:'2026-10-01'}];
const discovery=['[CA only] Ready Bank $300 Checking Bonus','Later Bank $400 Checking Bonus','New Bank $300 Checking Bonus','Soon Bank $300 Checking Bonus','Ready Bank $500 Checking Bonus','Open Bank $250 Checking Bonus','Once Bank $300 Checking Bonus','Unknown Bank $100 Checking Bonus','Chase Bank $500 Business Checking Bonus'].map((title,i)=>({title,publishedAt:'2026-10-13T12:00:00Z',url:'https://example.test/'+i}));
const snapshot=JSON.stringify(rows);
const ordered=priority.prioritize(discovery,rows,'MO',context);
assert.equal(ordered[0].priorityGroup,'explore','Tracker review readiness alone is not proof of personal eligibility');
assert.equal(ordered.at(-1).geo.kind,'outside','Regional mismatch overrides tracker readiness');
assert.equal(ordered.find(x=>x.title.startsWith('Open')).match.kind,'review');
assert.equal(ordered.find(x=>x.title.startsWith('Once')).match.kind,'review');
assert.equal(ordered.find(x=>x.title.startsWith('Unknown')).match.date,'');
assert.equal(ordered.filter(x=>x.priorityGroup==='next').map(x=>x.match.date).join(','),'2026-11-01,2026-12-01');
assert.equal(priority.match({title:'Chase $500 Checking Bonus'},rows,context),null,'Business cooldown must not be applied to a consumer offer');
assert.equal(priority.match({title:'Ready Bank $2,500 Investing Bonus'},rows,context).kind,'review');
assert.equal(priority.match({title:'Ready Bank synthetic unspecified reward'},rows,context).kind,'review','Unclassified product cannot get tracker ready grouping');
assert.equal(priority.match({title:'Soon Bank $300 Checking Bonus'},[...rows,{bank:'Soon Bank',closed:'2026-01-01',reviewDate:'2027-01-01'}],context).date,'2027-01-01');
assert.equal(priority.prioritize(discovery,rows,'MO',context,'area').some(x=>x.geo.kind==='outside'),false);
assert.equal(priority.prioritize(discovery,rows,'MO',context,'tracker').every(x=>!!x.match),true);
assert.equal(JSON.stringify(rows),snapshot,'Ranking must not mutate account records');
assert.equal(JSON.stringify([...storage]),before,'Personal discovery must not change persisted financial data');

// Eligibility-first smart sorter: bonus amount cannot override blockers.
const dollar=String.fromCharCode(36);
const smartProof={status:'verified',rules:[],conditions:[],nationwide:true};
const pURL='https://www.chase.com/synthetic-promotion',fURL='https://www.chase.com/synthetic-fees';
const smartBonus=n=>({status:'evidence-found',stale:false,changed:false,checkedAt:new Date().toISOString(),
 sources:[{role:'promotion',url:pURL,hash:'a'.repeat(64)},{role:'fees',url:fURL,hash:'b'.repeat(64)}],
 fields:{
  bonus:{value:dollar+n,sourceUrl:pURL},eligibility:{value:'New customer only',sourceUrl:pURL},
  qualifying_activity:{value:'Qualifying activity required',sourceUrl:pURL},
  monthly_fee:{value:dollar+'10 monthly',sourceUrl:fURL}
 }});

const smartOffer=(bank,amount,scope=true,opts={})=>({title:bank+' '+dollar+amount+' Checking Bonus',bank,product:'checking',amount,groupKey:'sort-'+bank,
  publishedAt:'2026-10-13T12:00:00Z',url:'https://example.test/smart-'+bank,availability:'unknown',
  evidence:smartBonus(amount),...(scope?{officialAvailability:smartProof}:{}),...opts});
const smartRows=[{bank:'Closed Bank',accountType:'personal',closed:'',reviewDate:'2026-01-01'},
 {bank:'Future Bank',accountType:'personal',closed:'2026-01-01',reviewDate:'2026-11-01'}];
const smartBefore=JSON.stringify(smartRows);
const smartSorted=priority.prioritize([
 smartOffer('SafeA',600),smartOffer('SafeB',900),smartOffer('SafeC',950,true,{rewardIsUpperBound:true}),
 smartOffer('NoScope',1200,false),smartOffer('Closed Bank',5000),smartOffer('Future Bank',4000)
],smartRows,'MO',context);
assert.deepEqual(smartSorted.slice(0,2).map(x=>x.bank),['SafeB','SafeA'],
 'Only proven fixed bonuses with complete current sources qualify for Top matches');
assert.equal(smartSorted.find(x=>x.bank==='SafeC').priorityGroup,'explore',
 'Upper-bound tier cannot become a top recommendation without exact fixed value');
assert.equal(smartSorted.find(x=>x.bank==='NoScope').priorityGroup,'explore');
assert.equal(smartSorted.find(x=>x.bank==='Closed Bank').priorityGroup,'review');
assert.equal(smartSorted.find(x=>x.bank==='Future Bank').priorityGroup,'next');
assert.equal(smartSorted[0].priorityGroup,'best');
assert.match(smartSorted[0].fit.reason,/personal customer eligibility/);
assert.equal(priority.offerFit(smartOffer('Test',1500),{kind:'outside'},null).kind,'blocked');
const newer=smartOffer('Newer',2500,true,{badges:['New'],evidence:{...smartBonus(2500),sources:[]}});
const newResult=priority.prioritize([smartOffer('Stable',400),newer],[],'MO',context);
assert.equal(newResult[0].bank,'Stable','A new high-dollar headline must not outrank an unchanged applicable offer without full source review');
assert.equal(newResult.find(x=>x.bank==='Newer').priorityGroup,'review','New offer requires source verification before top ranking');
const revised=smartOffer('Revised',1500,true,{badges:['Increased'],evidence:{...smartBonus(1500),fields:{bonus:{value:dollar+1500,sourceUrl:pURL}}}});
assert.equal(priority.prioritize([revised],[],'MO',context)[0].priorityGroup,'review','Increased headline requires current terms review');
const changed=smartOffer('Changed',1600,true,{evidence:{...smartBonus(1600),changed:true}});
assert.equal(priority.prioritize([changed],[],'MO',context)[0].priorityGroup,'review','Changed official evidence must be reviewed');
assert.equal(priority.completeOfferProof(smartOffer('Fully',1200)),true,'All exact scoped official terms permit evidence-ready rank');
const noEligibility=smartOffer('Incomplete',3200,true,{evidence:{...smartBonus(3200),fields:{bonus:{value:dollar+3200,sourceUrl:pURL}}}});
assert.equal(priority.completeOfferProof(noEligibility),false,'Headline/bonus quote alone does not prove eligibility');
assert.equal(priority.prioritize([noEligibility],[],'MO',context)[0].priorityGroup,'explore',
 'State coverage without official fee/customer/activity evidence is not a top match');
const staleEvidence=smartOffer('Stale',2100,true,{evidence:{...smartBonus(2100),checkedAt:'2020-01-01T00:00:00Z'}});
assert.equal(priority.completeOfferProof(staleEvidence),false,'An old promotion review cannot establish current top rank');
const weakFee=smartOffer('FeeMissing',2100,true,{evidence:{...smartBonus(2100),sources:[{role:'promotion',url:pURL,hash:'a'.repeat(64)}]}});
assert.equal(priority.completeOfferProof(weakFee),false,'The applicable fee schedule source must exist');
assert.equal(JSON.stringify(smartRows),smartBefore,'Ranking must not mutate account history');
assert.equal(JSON.stringify([...storage]),before,'Sorting must not write financial records');
console.log('Smart sorter PASS: highest proven bonus first, blocked high offers demoted, no writes');
console.log('Personal discovery passed: state evidence, unknown availability, audience/product separation, latest restriction, stable ordering and read-only records');

assert.equal(priority.match({title:'Soon Bank $300 Checking Bonus'},[{bank:'Soon Bank',closed:'2026-01-01',reviewDate:'2026-02-30'}],context).kind,'review','Invalid dates must not produce readiness');

const scopeOffer={title:'Truist $500 Checking Bonus',url:'https://www.doctorofcredit.com/truist-bonus/'};
const checkedAt=new Date(Date.now()-60000).toISOString(),expiresAt=new Date(Date.now()+3600000).toISOString();
const scopeRecord={...scopeOffer,offerTitle:scopeOffer.title,offerUrl:scopeOffer.url,status:'verified',checkState:'checked',checkedAt,expiresAt,sourceUrl:'https://www.truist.com/checking/lp/promos/checking-promo4',sourceHash:'a'.repeat(64),rules:[{mode:'include',states:['AL','AR'],quote:'The client must have a physical address in AL or AR.'}],conditions:[]};
const catalog={schemaVersion:1,records:{[scopeOffer.url]:scopeRecord}};
const official=priority.availability(scopeOffer,catalog);
assert.equal(official.status,'verified');
assert.equal(priority.geography({...scopeOffer,officialAvailability:official},'MO').kind,'outside');
assert.equal(priority.availability({...scopeOffer,title:'Truist $300 Checking Bonus'},catalog),null,'Changed offer identity cannot borrow evidence');
assert.equal(priority.availability(scopeOffer,{...catalog,records:{[scopeOffer.url]:{...scopeRecord,expiresAt:new Date(Date.now()-1000).toISOString()}}}).status,'stale');
assert.equal(priority.availability(scopeOffer,{...catalog,records:{[scopeOffer.url]:{...scopeRecord,rules:[{mode:'include',states:['BAD'],quote:'Invalid'}]}}}).status,'needs-review');
assert.equal(priority.availability(scopeOffer,{...catalog,records:{[scopeOffer.url]:{...scopeRecord,sourceUrl:'https://www.truist.com.evil.test/'}}}).status,'needs-review');
assert.equal(priority.availability(scopeOffer,{...catalog,records:{[scopeOffer.url]:{...scopeRecord,checkedAt:new Date(Date.now()+600000).toISOString()}}}).status,'needs-review');
const ids=priority.priorityIdentifiers(discovery, {...context,rows},'MO');
assert.ok(ids.length<=8&&ids.every(id=>typeof id==='string'),'Priority envelope contains only public URLs');
assert.ok(!JSON.stringify(ids).includes('reviewDate'));
assert.equal(JSON.stringify([...storage]),before,'Availability verification cannot rewrite saved terms');
console.log('Official scope projection passed: exact offer identity, source trust, expiry, state constraints and public-only priority identifiers');

const canonicalNow=new Date(Date.now()-120000).toISOString();
const canonical={schemaVersion:2,checkedAt:canonicalNow,offers:[{
  title:'Chase $400 Checking Bonus',url:'https://www.doctorofcredit.com/chase-synthetic/',
  publishedAt:canonicalNow,bank:'chase',product:'checking',amount:400,region:'unknown',
  offerKey:'chase|checking|400|unknown',groupKey:'chase|checking|400|unknown',
  firstSeen:canonicalNow,badges:['New','Increased'],changeLabel:'$300 → $400',
  links:[
    {url:'https://www.doctorofcredit.com/chase-synthetic/',sourceId:'doc',title:'Chase $400 Checking Bonus'},
    {url:'https://www.hustlermoneyblog.com/chase-synthetic/',sourceId:'hmb',title:'JPMorgan Chase $400 Checking Bonus'}
  ]
}]};
const canonicalProjection=priority.validate(canonical);
assert.equal(canonicalProjection.offers.length,1);
assert.equal(canonicalProjection.offers[0].links.length,2);
assert.equal(canonicalProjection.offers[0].bank,'chase');
assert.equal(canonicalProjection.offers[0].amount,400);
assert.equal(priority.group(canonicalProjection.offers).length,1);
assert.equal(priority.filter(canonicalProjection.offers,'chase','all',{amount:'300'}).length,1);
assert.equal(priority.filter(canonicalProjection.offers,'chase','all',{amount:'500'}).length,0);
const withAlien={...canonicalProjection.offers[0],links:[
 {url:'https://www.doctorofcredit.com/chase-synthetic/',sourceId:'doc',title:'Chase $400 Checking Bonus'},
 {url:'javascript:alert(1)',sourceId:'hmb',title:'Bad link'}]};
assert.equal(priority.validate({...canonical,offers:[{...canonical.offers[0],links:withAlien.links}]}).offers[0].links.length,1,'Unsafe links must not render');
assert.equal(priority.evidence({...canonical.offers[0],title:'Chase $500 Checking Bonus'},evidence),null,'Different reward may not borrow the same source evidence');
assert.equal(JSON.stringify([...storage]),before,'Canonical multi-source offers mutated tracker data');
console.log('Canonical offer UI passed: compact identity, two safe sources, extracted amount filters and data isolation');


// v3.6.83: automatic candidates require BOTH a verified saved churn date
// and current attributable official promotion, fee and geographic evidence.
{
 const now=new Date().toISOString(),expires=new Date(Date.now()+12*3600000).toISOString();
 const promo='https://accountoffers.wellsfargo.com/checkingoffer/';
 const fees='https://www.wellsfargo.com/help/checking-fees/';
 const link='https://www.hustlermoneyblog.com/wells-fargo-auto-offer/';
 const headline='Wells Fargo $325 Checking Bonus';
 const record={
  offerTitle:headline,offerUrl:link,status:'evidence-found',
  officialCheckedAt:now,aiCheckedAt:now,changed:false,
  sources:[{role:'promotion',url:promo,hash:'a'.repeat(64)},{role:'fees',url:fees,hash:'b'.repeat(64)}],
  fields:{
   bonus:{value:'$325',quote:'Receive a $325 bonus.',sourceUrl:promo,sourceHash:'a'.repeat(64)},
   eligibility:{value:'New checking customers',quote:'New checking customers may qualify.',sourceUrl:promo,sourceHash:'a'.repeat(64)},
   qualifying_activity:{value:'$1,000 qualifying deposits',quote:'Complete $1,000 qualifying deposits.',sourceUrl:promo,sourceHash:'a'.repeat(64)},
   monthly_fee:{value:'$10 monthly fee',quote:'A $10 monthly fee may apply.',sourceUrl:fees,sourceHash:'b'.repeat(64)}
  }
 };
 const raw={schemaVersion:2,checkedAt:now,
  offers:[{title:headline,url:link,publishedAt:now,product:'checking',bank:'Wells Fargo',amount:325,region:'nationwide',offerKey:'wells-auto-325'}],
  verification:{schemaVersion:1,status:'complete',records:{[link]:record}}};
 const processed=priority.validate(raw);
 const geo={schemaVersion:1,status:'complete',records:{[link]:{
  offerTitle:headline,offerUrl:link,status:'verified',checkedAt:now,expiresAt:expires,
  sourceUrl:promo,sourceHash:'a'.repeat(64),nationwide:true,
  nationwideQuote:'This offer is available nationwide.',rules:[],conditions:[]
 }}};
 const closed={id:'synthetic-auto-cycle',bank:'Wells Fargo',accountType:'personal',
  opened:'2025-01-02',closed:'2025-09-02',bonusRecd:'2025-02-01',
  churnable:true,churnability:'repeatable',churnPeriodValue:12,churnPeriodUnit:'months',
  sourceEligibilityBasis:'bonus-received',
  eligibilityEvidenceText:'Not eligible if you received a Wells Fargo consumer checking bonus within the past 12 months.',
  eligibilityEvidenceSource:'official-promotion-terms'};
 const match=(row=closed,source=processed,catalog=geo)=>Array.from(priority.automaticChurnMatches([row],source,catalog));
 const found=match();
 assert.equal(found.length,1,'Fully grounded date+official offer was not surfaced');
 assert.equal(found[0].bonus,325);
 assert.equal(found[0].officialUrl,promo,'Only a trusted official promotion link may be displayed');
 assert.equal(found[0].bank,'Wells Fargo');
 assert.equal(match({...closed,closed:''}).length,0,'Open account was shown as churnable');
 assert.equal(match({...closed,eligibilityEvidenceText:''}).length,0,'Unknown eligibility rule produced automated match');
 assert.equal(match({...closed,bonusRecd:new Date().toISOString().slice(0,10)}).length,0,'Future cooldown generated a match');
 assert.equal(match(closed,processed,{...geo,records:{[link]:{...geo.records[link],conditions:['County membership required']}}}).length,0,'Conditional location was approved');
 assert.equal(match(closed,processed,{...geo,records:{[link]:{...geo.records[link],expiresAt:new Date(Date.now()-1000).toISOString()}}}).length,0,'Expired official location check accepted');
 const unproven={...processed,offers:processed.offers.map(x=>({...x,evidence:{...x.evidence,sources:x.evidence.sources.filter(s=>s.role!=='fees')}}))};
 assert.equal(match(closed,unproven).length,0,'Missing fee evidence was treated as validated');
 assert.equal(priority.automaticChurnMatches([closed,closed],processed,geo).length,1,'Cycle duplicates generated repeated offers');
 assert.equal(JSON.stringify([...storage]),before,'Automated discovery changed stored bank data');
 console.log('Automated churn matches passed: verified rules, official offer/fee/geography, conservative suppression and no writes');
}

// Product-scoped review and exact application window. No data is written or
// reclassified when either the current quote or recorded product is missing.
{
 const api=sandbox.BTBankBonusFeed;
 const fresh=()=>new Date().toISOString();
 const source='https://www.usbank.com/synthetic-offer';
 function withQuote(title,quote,expiry='2026-12-30',stamp=fresh()){
  return {title,expiresAt:expiry,evidence:{status:'evidence-found',checkedAt:stamp,sources:[{role:'promotion',url:source,hash:'a'.repeat(64)}],fields:{
   eligibility:{quote,value:quote,sourceUrl:source},expiration:{quote:'Apply by December 30, 2026.',value:'December 30, 2026',sourceUrl:source}
  }}};
 }
 const ctx={...context,today:'2026-12-22'};
 const checking={bank:'Window Bank',accountType:'personal',accountName:'Consumer Checking',closed:'2025-12-25',bonusRecd:'2025-12-25',reviewDate:'2026-12-27'};
 const savings={bank:'Window Bank',accountType:'personal',accountName:'Consumer Savings',opened:'2026-03-01',closed:'',reviewDate:''};
 const quote='You are not eligible if you had a consumer checking account within the past 12 months and received a consumer checking bonus within the past 12 months.';
 const offer=withQuote('Window Bank $600 Checking Bonus',quote);
 assert.equal(api.offerProduct(offer),'checking');
 assert.equal(api.offerProduct({title:'Window Bank Checking + Savings $1,000 bonus'}),'combined');
 assert.equal(api.offerProduct({title:'Window Bank Money Market Savings Bonus'}),'money-market');
 assert.equal(api.entryProduct(checking),'checking');assert.equal(api.entryProduct(savings),'savings');
 assert.equal(api.entryProduct({bank:'Window Bank',eligibilityRules:[{scope:'consumer-checking'}]}),'unknown','A restriction scope is not account identity');
 const candidate=api.match(offer,[checking,savings],ctx);
 assert.equal(candidate.date,'2026-12-27');
 assert.equal(candidate.window.kind,'urgent');assert.equal(candidate.window.days,3);
 assert.equal(candidate.window.source,'official');
 assert.equal(candidate.clocks.filter(x=>x.source==='current').length,2,'Independent ownership and payout clocks');
 const later=api.match(offer,[{...checking,bonusRecd:'2026-01-05'},savings],ctx);
 assert.equal(later.kind,'review');assert.equal(later.label,'Offer ends before review');assert.equal(later.date,'2027-01-07');
 const missing=api.match(offer,[{...checking,bonusRecd:''}],ctx);
 assert.equal(missing.kind,'review');assert.equal(missing.clocks.some(x=>x.unknown),true);
 assert.equal(api.match({...offer,evidence:null},[checking,savings],ctx).kind,'review','Unverified source cannot discard a different product');
 assert.equal(api.match(withQuote('Window Bank Checking $600','New customers only.'),[checking,savings],ctx).kind,'review','Broad restriction cannot discard a different product');
 assert.equal(api.match(withQuote('Window Bank Checking + Savings Bonus',quote),[checking,savings],ctx).kind,'review','Combined offer cannot ignore open savings');
 assert.equal(api.offerWindow({expiresAt:'2026-12-27'},'2026-12-27',ctx.today).days,0);
 assert.equal(api.offerWindow({expiresAt:'2026-12-26'},'2026-12-27',ctx.today).kind,'missed');
 assert.equal(api.offerWindow({expiresAt:'2026-02-30'},'2026-12-27',ctx.today).kind,'unknown');
 const bad={...offer,evidence:{...offer.evidence,fields:{...offer.evidence.fields,expiration:{value:'February 30, 2026',quote:'February 30, 2026',sourceUrl:source}}},expiresAt:null};
 assert.equal(api.offerDeadline(bad).date,'');
 const snapshot=JSON.stringify([checking,savings]);api.match(offer,[checking,savings],ctx);assert.equal(JSON.stringify([checking,savings]),snapshot);
 assert.equal(JSON.stringify([...storage]),before,'Product/window review cannot change persisted records');
 console.log('Offer window and product-specific eligibility passed: dates, distinct clocks, mixed scope, conservative unknowns and no writes.');
}
{
 const vm=require('node:vm'),run=code=>vm.runInContext(code,sandbox);
 const old=run('entries');
 try{
  const checking={id:'SYN-C',bank:'Synthetic Product Bank',accountType:'personal',productType:'checking',closed:'2025-01-01',churnable:true};
  const savings={id:'SYN-S',bank:'Synthetic Product Bank',accountType:'personal',productType:'savings',closed:'2026-01-01',churnable:true};
  run('entries='+JSON.stringify([checking,savings])+';invalidateEligibilityPolicyCache();');
  assert.equal(sandbox.getBankMatches(checking).length,1);
  assert.equal(sandbox.getBankMatches(savings)[0].id,'SYN-S');
  assert.equal(sandbox.replacementIdentityCompatible(checking,savings),false);
  assert.notEqual(sandbox.eligibilityPolicyIdentity(checking),sandbox.eligibilityPolicyIdentity(savings));
  const original=JSON.stringify([...storage]);
  run('modal={...entries[0],_edit:true};');
  assert.match(sandbox.rModal(),/Deposit product/);
  assert.match(sandbox.rModal(),/value="checking" selected/);
  assert.equal(sandbox.normalizeNewCycleData({bank:checking.bank,accountType:'personal',productType:'savings'},checking).productType,'savings');
  assert.equal(sandbox.archivedCycleSnapshot(checking).productType,'checking');
  assert.equal(sandbox.buildEligibilitySummary().accounts.find(e=>e.productType==='savings').bank,checking.bank);
  assert.equal(JSON.stringify([...storage]),original,'Product projection and editor rendering never write records');
 }finally{sandbox.__originalEntries=old;run('entries=__originalEntries;modal=null;invalidateEligibilityPolicyCache()');delete sandbox.__originalEntries;}
 console.log('Product editor and replacement identity passed: explicit types, archived history, distinct policy groups and private export.');
}

{
 const rows=[{priorityGroup:'best',geo:{kind:'nationwide'},match:{kind:'ready'},expiresAt:'2027-01-07',index:0},{priorityGroup:'next',geo:{kind:'unknown'},match:{kind:'next'},expiresAt:'2027-01-10',index:1},{priorityGroup:'review',geo:{kind:'unknown'},match:{kind:'review'},expiresAt:'2027-01-03',index:2},{priorityGroup:'outside',geo:{kind:'outside'},expiresAt:'2027-01-02',index:3}];
 const r=offersAPI.reviewResults(rows,'soon','2027-01-01');assert.equal(r.counts.all,4);assert.equal(r.counts.ready,1);assert.equal(r.counts.cooldown,1);assert.equal(r.counts.unclear,1);assert.equal(r.counts.soon,2);assert.deepEqual(Array.from(r.visible,x=>x.index),[0,2]);
 assert.deepEqual(Array.from(offersAPI.reviewResults(rows,'cooldown','2027-01-01').visible,x=>x.index),[1]);
 assert.deepEqual(Array.from(offersAPI.reviewResults(rows,'ready','2027-01-01').visible,x=>x.index),[0]);
}


// Regression: the live feed had two HSBC names for the same unverified $3K
// checking headline. Collapse the display only, preserving both original terms.
const reportTime=new Date().toISOString();
const makeReport=(title,bank,region='unknown',opts={})=>({title,bank,product:'checking',region,amount:3000,availability:'unknown',offerKey:bank+'|checking|3000|'+region,
  url:'https://www.hustlermoneyblog.com/'+bank.replaceAll(' ','-')+'/',publishedAt:reportTime,...opts});
const hsbcRows=[
 makeReport('HSBC Premier Checking Bonus: Up to $3,000 Offer (Don’t Delay – Offer Ends Soon)','hsbc premier'),
 makeReport('HSBC Bank Promotions: Up to $3000 Checking Bonus – December 2026','hsbc bank')
];
const reportFeed=priority.validate({schemaVersion:2,checkedAt:reportTime,offers:hsbcRows});
const rankedReports=priority.prioritize(reportFeed.offers,[],'MO',context);
const collapsed=priority.collapseDisplayOffers(rankedReports);
assert.equal(collapsed.length,1,'HSBC alias duplicate must display as one card');
assert.equal(collapsed[0].links.length,2,'Both original source URLs remain available');
assert.equal(collapsed[0].relatedHeadlines.length,2);
assert.equal(collapsed[0].rewardIsUpperBound,true,'Up to wording remains a ceiling');
assert.equal(collapsed[0].geo.kind,'unknown','Alias grouping cannot invent geographic eligibility');
assert.equal(reportFeed.offers.length,2,'Original source identity remains intact');
const variant=(row,extra)=>({...row,...extra});
for(const extra of [
 {title:'[Targeted] HSBC Bank Promotions: Up to $3000 Checking Bonus'},
 {title:'HSBC Bank Promotions: Up to $3000 Business Checking Bonus',product:'business'},
 {title:'HSBC Bank Promotions: Up to $3000 Savings Bonus',product:'savings'},
 {title:'HSBC Bank Promotions: Up to $3000 Checking Bonus',expiresAt:'2027-01-01'},
 {title:'[CA] HSBC Bank Promotions: Up to $3000 Checking Bonus',region:'CA'},
 {title:'HSBC Bank Promotions: Up to $3500 Checking Bonus',amount:3500},
 {evidence:smartBonus(3000)}
]){
 const candidates=[reportFeed.offers[0],variant(reportFeed.offers[1],extra)];
 assert.equal(priority.collapseDisplayOffers(priority.prioritize(candidates,[],'MO',context)).length,2,'Distinct or documented offer must remain separate');
}
assert.equal(priority.geography({title:'Regional Bank Promotions: $400 Checking Bonus (CA, NV)',region:'CA,NV'},'MO').kind,'outside','Suffix state lists must exclude Missouri');
assert.equal(priority.geography({title:'Regional Bank Promotions: $400 Checking Bonus (MO, KS)',region:'KS,MO'},'MO').kind,'listed');
assert.equal(priority.geography({title:'Regional Bank $400 Checking Bonus (Nationwide except MO)',region:'MO'},'MO').kind,'outside','Exclusion cannot become inclusion');
assert.equal(priority.geography({title:'Regional Bank $400 Checking Bonus (Nationwide except CA)',region:'CA'},'MO').kind,'unknown','Exception cannot imply nationwide eligibility');
const scopedExamples=[{title:'Regional Bank $400 Checking Bonus (CA, NV)',region:'CA,NV'}, {title:'Unknown Bank $400 Checking Bonus'}, {title:'Regional Bank $300 Checking Bonus (MO, KS)',region:'KS,MO'}].map((o,i)=>({...o,url:'https://example.test/scope'+i,publishedAt:reportTime}));
assert.equal(priority.prioritize(scopedExamples,[],'MO',context,'area').length,2);
assert.equal(priority.prioritize(scopedExamples,[],'MO',context,'listed').length,1);
assert.equal(priority.prioritize(scopedExamples,[],'MO',context,'all').length,3);
assert.equal(JSON.stringify([...storage]),before,'Dedup and scope filters never persist bank account data');
console.log('Regional and duplicate offer presentation regression checks passed');

// v3.8.36: Commerce has two geographically compatible $1,000 reports,
// different state lists and expiry wording. Render one outer card, but keep
// separate source variants, including each deadline and proof.
const commerce=[
 {title:'Commerce Bank Promotions: $1000 Checking, Referral Bonuses (CO, IL, KS, MN, MO, MS, NE, OK, TX)',bank:'commerce bank',product:'checking',amount:1000,region:'CO,IL,KS,MN,MO,MS,NE,OK,TX',offerKey:'commerce-1',expiresAt:'2027-01-05',publishedAt:reportTime,url:'https://www.hustlermoneyblog.com/commerce-bank-promotions/'},
 {title:'[MO, KS, IL OK, CO] Commerce Bank $1,000 Checking Bonus',bank:'commerce bank',product:'checking',amount:1000,region:'CO,IL,KS,MO,OK',offerKey:'commerce-2',publishedAt:reportTime,url:'https://www.doctorofcredit.com/mo-ks-il-ok-co-commerce-bank-1000-checking-bonus/'}
];
const commerceFeed=priority.validate({schemaVersion:2,checkedAt:reportTime,offers:commerce});
const commerceRanked=priority.prioritize(commerceFeed.offers,[],'MO',{...context,today:'2027-01-01'},'area');
const commerceBefore=JSON.stringify(commerceRanked);
const exactReports=priority.collapseDisplayOffers(commerceRanked);
assert.equal(exactReports.length,2,'Different source terms cannot be merged as one exact offer');
const related=priority.presentationReviewResults(exactReports,'all','2027-01-01');
assert.equal(related.visible.length,1,'One Commerce bank/product/reward display card');
assert.equal(related.counts.all,1);
assert.equal(related.visible[0].variants.length,2);
assert.deepEqual(Array.from(related.visible[0].variants,o=>priority.offerDeadline(o).date).sort(),['','2027-01-05'],'Unknown date must not inherit reported date');
assert.equal(priority.presentationReviewResults(exactReports,'soon','2027-01-01').visible[0].variants.length,1,'Ends soon filters exact sources before grouping');
assert.equal(JSON.stringify(commerceRanked),commerceBefore,'Display grouping cannot mutate exact source context');
const different=[
 ...commerceRanked,
 {...commerceRanked[0],bank:'unrelated bank'},
 {...commerceRanked[0],title:'Commerce Bank $1000 Business Checking',product:'business'},
 {...commerceRanked[0],title:'Commerce Bank $1000 Savings',product:'savings'},
 {...commerceRanked[0],amount:1500,reward:{...commerceRanked[0].reward,value:1500}}
];
assert.equal(priority.groupDisplayVariants(different).length,5,'Distinct banks, audiences, products and rewards remain separate');
const proofVariant={...commerceRanked[0],evidence:smartBonus(1000),officialAvailability:smartProof};
const withProof=priority.groupDisplayVariants([proofVariant,commerceRanked[1]]);
assert.equal(withProof.length,1);
assert.equal(withProof[0].variants[0].evidence,proofVariant.evidence,'Official evidence stays on exact variant');
assert.equal(withProof[0].variants[1].evidence,commerceRanked[1].evidence,'No official proof spills onto another report');
assert.equal(JSON.stringify([...storage]),before,'Grouped cards cannot write financial storage');
console.log('Commerce regression passed: grouped rewards, exact variants, accurate filters and no evidence borrowing');


// Hide only known matching churn blockers; unknown, mixed product, open,
// changed, targeted and potentially different promotions must remain visible.
const blockContext={...context,today:'2026-10-14'};
const blockRow={bank:'Clear Block Bank',accountType:'personal',productType:'checking',closed:'2026-01-01',bonusRecd:'2026-01-01',reviewDate:'2027-01-03',churnable:true};
const blockOffer={title:'Clear Block Bank $400 Checking Bonus',bank:'clear block bank',product:'checking',amount:400,region:'unknown',publishedAt:reportTime,url:'https://www.doctorofcredit.com/clear-block-bank/'};
const getBlock=(offer,rows)=>priority.match(offer,rows,blockContext)?.churnBlock||'';
assert.equal(getBlock(blockOffer,[blockRow]),'cooldown');
assert.equal(getBlock({...blockOffer,bank:''},[blockRow]),'','Unconfirmed bank identity cannot hide offers');
assert.equal(getBlock(blockOffer,[{...blockRow,productType:'unknown'}]),'','Legacy unnamed product cannot hide');
assert.equal(getBlock(blockOffer,[{...blockRow,productType:'savings'}]),'','Savings record does not hide checking');
assert.equal(getBlock({...blockOffer,title:'Clear Block Bank $400 Business Checking Bonus',product:'business'},[blockRow]),'');
assert.equal(getBlock({...blockOffer,title:'Clear Block Bank $400 Checking + Savings Bonus'},[blockRow]),'');
assert.equal(getBlock(blockOffer,[{...blockRow,closed:''}]),'','Open account status alone is not a definite promotion prohibition');
assert.equal(getBlock(blockOffer,[{...blockRow,reviewDate:''}]),'');
assert.equal(getBlock(blockOffer,[{...blockRow,reviewDate:'2026-10-14'}]),'','Automatically visible on review date');
for(const badge of ['New','Increased','Decreased','Updated'])assert.equal(getBlock({...blockOffer,badges:[badge]},[blockRow]),'');
assert.equal(getBlock({...blockOffer,title:'[Targeted] Clear Block Bank $400 Checking Bonus'},[blockRow]),'');
assert.equal(getBlock({...blockOffer,evidence:{changed:true,fields:{}}},[blockRow]),'');
assert.equal(getBlock({...blockOffer,evidence:{stale:true,fields:{}}},[blockRow]),'');
const lifetimeRow={...blockRow,churnable:false,churnability:'not-repeatable',eligibilityEvidenceText:'A checking bonus is allowed only once per lifetime.',eligibilityEvidenceSource:'official-promotion-terms'};
assert.equal(getBlock(blockOffer,[lifetimeRow]),'nonrepeatable');
assert.equal(getBlock(blockOffer,[{...lifetimeRow,bonusRecd:''}]),'','Lifetime cap cannot hide without receipt');
assert.equal(getBlock(blockOffer,[{...lifetimeRow,eligibilityEvidenceText:'Offer limited to one bonus per member.'}]),'','Previous offer-specific cap does not hide new promotions');
assert.equal(getBlock({...blockOffer,badges:['New']},[lifetimeRow]),'');
const verifiedEligibilityQuote=quote=>({...blockOffer,evidence:{...smartBonus(400),fields:{...smartBonus(400).fields,eligibility:{value:quote,quote,sourceUrl:pURL}}}});
assert.equal(getBlock(verifiedEligibilityQuote('Not eligible if you received a checking bonus within the past 3 months.'),[blockRow]),'','Shorter current lookback must not be hidden under old date');
assert.equal(getBlock(verifiedEligibilityQuote('Not eligible if you received a checking bonus within the past 12 months.'),[blockRow]),'cooldown');
assert.equal(getBlock(verifiedEligibilityQuote('Not eligible if you received a savings bonus within the past 12 months.'),[blockRow]),'','Unrelated product language never hides a checking opportunity');
assert.equal(getBlock(verifiedEligibilityQuote('Customers who have ever received a checking bonus may still be eligible.'),[lifetimeRow]),'');
const newVariant={...blockOffer,title:'[Targeted] Clear Block Bank $400 Checking Bonus',url:'https://www.hustlermoneyblog.com/targeted-clear-block/'};
const blockRanked=priority.prioritize([blockOffer,newVariant], [blockRow],'MO',blockContext,'area');
const hidden=priority.presentationReviewResults(blockRanked,'all',blockContext.today,true);
assert.equal(hidden.blockedCount,1);
assert.equal(hidden.visible.length,1,'Targeted alternative remains visible even when same amount regular offer is hidden');
assert.equal(hidden.visible[0].url,newVariant.url);
assert.equal(hidden.counts.blocked,1);
assert.equal(priority.presentationReviewResults(blockRanked,'blocked',blockContext.today,true).visible[0].url,blockOffer.url);
assert.equal(priority.presentationReviewResults(blockRanked,'cooldown',blockContext.today,true).visible.length,1,'Cooldown shortcut remains discoverable');
const shown=priority.presentationReviewResults(blockRanked,'all',blockContext.today,false).visible;
assert.equal(shown[0].variants.length,2,'Reveal retains both original variants');
assert.equal(JSON.stringify([...storage]),before,'Churn filters cannot alter any saved record');
console.log('Conservative churn blocker regression passed: exact product, receipt, changing terms, shorter lookback, cooldown, and distinct offer variants');

// Exact archive/offer links and short review windows. Sources are synthetic;
// no matching by bank-only title, no cross-product writes or assumed approval.
{
 const api=priority,stamp=new Date().toISOString(),ctx={...context,today:'2026-10-11'};
 const personal={id:'urgent-checking',bank:'Synthetic Window Bank',accountType:'personal',productType:'checking',closed:'2025-10-15',bonusRecd:'2025-10-12',reviewDate:'2026-10-14'};
 const second={...personal,id:'urgent-old',closed:'2025-07-01',bonusRecd:'2025-06-01',reviewDate:'2026-06-03'};
 const business={...personal,id:'urgent-biz',accountType:'business'};
 const savings={...personal,id:'urgent-savings',productType:'savings',closed:'',reviewDate:''};
 const promo='https://www.usbank.com/synthetic-window/';
 const rule='Not eligible if you received a checking bonus within the past 12 months.';
 const make=(title,amount,expiresAt,suffix,extra={})=>({title,bank:'Synthetic Window Bank',product:'checking',amount,expiresAt,url:'https://www.doctorofcredit.com/'+suffix+'/',sourceId:'doc',source:'Doctor of Credit',publishedAt:stamp,availability:'nationwide',...extra});
 const official=make('[Targeted] Synthetic Window Bank $600 Checking Bonus',600,'2026-10-17','window-official',{evidence:{status:'evidence-found',checkedAt:stamp,sources:[{role:'promotion',url:promo,hash:'a'.repeat(64)}],fields:{bonus:{value:'$600',quote:'Earn $600.',sourceUrl:promo,sourceHash:'a'.repeat(64)},expiration:{value:'2026-10-17',quote:'Apply by 2026-10-17.',sourceUrl:promo,sourceHash:'a'.repeat(64)},eligibility:{value:rule,quote:rule,sourceUrl:promo,sourceHash:'a'.repeat(64)}}}});
 const higher=make('Synthetic Window Bank $900 Checking Bonus',900,'2026-10-17','window-reported');
 const alternative=make('Synthetic Window Bank $450 Checking Bonus',450,'2027-01-01','window-public');
 const feed={checkedAt:stamp,sources:[{id:'doc',status:'ok',checkedAt:stamp}],offers:[higher,alternative,official]};
 const rows=[personal,second,business,savings];
 const rawBefore=JSON.stringify(rows),storedBefore=JSON.stringify([...storage]);
 assert.deepEqual(Array.from(api.exactArchiveMatches(official,rows,ctx),x=>x.id),['urgent-checking','urgent-old']);
 assert.equal(api.exactArchiveMatches({...official,bank:''},rows,ctx).length,0);
 assert.equal(api.exactArchiveMatches({...official,product:'combined',title:'Synthetic Window Bank Checking + Savings Bonus'},rows,ctx).length,0);
 const urgent=api.urgentOfferWindows(rows,feed,null,ctx,'MO');
 assert.equal(urgent.length,1);assert.equal(urgent[0].reward,600);assert.equal(urgent[0].window.days,3);
 assert.equal(urgent[0].reviewDate,'2026-10-14');assert.equal(urgent[0].deadline,'2026-10-17');
 assert.equal(urgent[0].verified,true);assert.equal(urgent[0].targeted,true);assert.equal(urgent[0].officialUrl,promo);
 assert.equal(urgent[0].publicAlternative.sourceUrl,higher.url,'Public option stays distinct, never borrows official proof');
 assert.equal(urgent[0].publicAlternative.verified,false);
 assert.equal(api.urgentOfferWindows(rows,{...feed,checkedAt:'2020-01-01'},null,ctx,'MO').length,0);
 assert.equal(api.urgentOfferWindows(rows,{...feed,offers:[{...official,region:'CA',availability:'regional',title:'[CA only] Synthetic Window Bank $600 Checking Bonus'}]},null,ctx,'MO').length,0);
 assert.equal(api.urgentOfferWindows(rows,{...feed,offers:[{...official,evidence:null,expiresAt:null}]},null,ctx,'MO').length,0);
 assert.equal(api.urgentOfferWindows(rows,{...feed,offers:[{...official,evidence:null,expiresAt:'2026-10-10'}]},null,ctx,'MO').length,0);
 assert.equal(api.urgentOfferWindows([...rows,{...personal,id:'unknown-history',productType:'unknown'}],feed,null,ctx,'MO').length,0);
 assert.equal(api.urgentOfferWindows([personal],{...feed,offers:[higher],sources:[{id:'doc',status:'unavailable',checkedAt:stamp}]},null,ctx,'MO').length,0);
 assert.equal(api.urgentOfferWindows([personal],{...feed,offers:[{...higher,expiresAt:'2026-10-14'}]},null,ctx,'MO')[0].window.days,0);
 assert.equal(api.urgentOfferWindows([personal],{...feed,offers:[{...higher,expiresAt:'2026-10-13'}]},null,ctx,'MO').length,0);
 assert.equal(JSON.stringify(rows),rawBefore);assert.equal(JSON.stringify([...storage]),storedBefore);
 console.log('Exact review windows passed: best verified offer, alternatives, zero-day, expiry, stale sources, scoped history and no writes');
}

// Research handoff and exact source discoverability: synthetic, read-only.
{
 const api=sandbox.BTBankBonusFeed,now=new Date().toISOString(),promo='https://www.usbank.com/checking/',fees='https://www.usbank.com/fees/',hash='a'.repeat(64);
 const field=(value,quote,url)=>({value,quote,sourceUrl:url,sourceHash:hash});
 const evidence={status:'evidence-found',checkedAt:now,stale:false,changed:false,changes:[],sources:[{role:'promotion',url:promo,hash},{role:'fees',url:fees,hash}],
  fields:{bonus:field('$600','Earn $600.',promo),qualifying_activity:field('Two qualifying direct deposits totaling $8,000','Receive two qualifying direct deposits totaling $8,000 within 90 days.',promo),monthly_fee:field('No monthly maintenance fee','No monthly maintenance fee.',fees)}};
 const offer={bank:'Synthetic Bank',product:'checking',title:'Synthetic Bank $600 Checking Bonus',url:'https://www.doctorofcredit.com/synthetic-bank/',source:'Doctor of Credit',publishedAt:now,availability:'regional',region:'MO',amount:600,offerKey:'synthetic',links:[],evidence};
 assert.equal(api.searchMatches(offer,'missouri checking synthetic'),true,'Tokens match region, bank and product in any order');
 assert.equal(api.searchMatches(offer,'8000 qualifying deposits two'),true,'Fresh exact official qualifying wording is searchable');
 assert.equal(api.searchMatches({...offer,evidence:{...evidence,stale:true}},'qualifying deposits two'),false,'Stale evidence never supports a match');
 assert.equal(api.searchMatches(offer,'synthetic unrelated'),false,'All search tokens must match');
 assert.equal(api.noMonthlyFee(offer),true);
 const conditional={...offer,evidence:{...evidence,fields:{...evidence.fields,monthly_fee:field('$0','$0 if qualifying balance is maintained.',fees)}}};
 assert.equal(api.noMonthlyFee(conditional),false,'A conditional waiver is not an unconditional zero fee');
 assert.equal(api.noMonthlyFee({...offer,evidence:{...evidence,stale:true}}),false);
 assert.equal(api.noDirectDeposit(offer),false,'Deposit required is not no-DD');
 const noDD={...offer,evidence:{...evidence,fields:{...evidence.fields,qualifying_activity:field('No direct deposit required','No direct deposit required.',promo)}}};
 assert.equal(api.noDirectDeposit(noDD),true);
 assert.equal(api.noDirectDeposit({...noDD,evidence:{...noDD.evidence,fields:{...noDD.evidence.fields,qualifying_activity:field('No direct deposit required','No direct deposit required if you keep a qualifying balance.',promo)}}}),false);
 const context={today:'2026-10-11',family:n=>String(n||'').toLowerCase(),audience:e=>e.accountType||'personal',ready:()=>'',nonrepeat:()=>false};
 const active={bank:'Synthetic Bank',accountType:'personal',productType:'checking',opened:'2026-09-01',closed:''};
 const business={...offer,title:'Synthetic Bank $600 Business Checking Bonus',product:'business checking',url:'https://www.doctorofcredit.com/synthetic-biz/'};
 const ranked=api.prioritize([offer,business],[], 'MO',{...context,activeRows:[active]});
 const personal=ranked.find(x=>x.url===offer.url),biz=ranked.find(x=>x.url===business.url);
 assert.equal(personal.priorityGroup,'pursuing','Same exact open audience/product is demoted');
 assert.notEqual(biz.priorityGroup,'pursuing','A separate business offer remains independently ranked');
 assert.match(biz.activeOverlap.label,/personal checking in progress.*separate offer/i);
 const history={accounts:[{bank:'Synthetic Bank',bankFamily:'synthetic bank',accountType:'personal',productType:'checking',cycle:'current',opened:'2026-09-01',closed:null,ruleStatus:'recorded',rules:[],recordedRules:[],notes:'PRIVATE-SENTINEL',depositEvidenceSummary:{bankConfirmedAmount:12345},accountNumber:'SECRET-ACCOUNT'},
  {bank:'Unrelated Bank',bankFamily:'unrelated bank',accountType:'personal',productType:'checking',notes:'PRIVATE-SENTINEL'}]};
 const storageBefore=JSON.stringify([...storage]);
 const pub=api.buildResearchBrief(ranked,{area:'MO',checkedAt:now},history,context);
 assert.equal(pub.kind,'BonusTrackerResearchBrief');assert.equal(pub.publicCatalog,'https://load66.github.io/bonus-tracker/data/bank-bonuses.json');
 assert.equal(pub.offers.length,2);assert.ok(!('privateEligibility' in pub));assert.ok(pub.offers.every(x=>x.eligibility==='not-confirmed'));
 assert.equal(pub.offers.find(x=>x.sourceUrl===offer.url).terms.qualifying_activity.quote,evidence.fields.qualifying_activity.quote);
 const priv=api.buildResearchBrief(ranked,{area:'MO',checkedAt:now,includeHistory:true},history,context);
 assert.equal(priv.privateEligibility.accounts.length,1);assert.equal(priv.privateEligibility.accounts[0].opened,'2026-09-01');
 assert.doesNotMatch(JSON.stringify(priv),/PRIVATE-SENTINEL|SECRET-ACCOUNT|Unrelated Bank|12345|depositEvidenceSummary|accountNumber|notes/,'Only minimum matching eligibility fields leave the device');
 assert.equal(api.buildResearchBrief(Array.from({length:25},(_,i)=>({...offer,url:'https://www.doctorofcredit.com/synthetic-'+i+'/'})),{},null,context).offers.length,20);
 assert.equal(api.buildResearchBrief([{...offer,url:'https://www.doctorofcredit.com.evil.test/synthetic/'}],{},null,context).offers.length,0);
 assert.equal(JSON.stringify([...storage]),storageBefore,'Research projection changed storage');
 console.log('Research brief passed: tokenized source search, conservative explicit no-fee/no-DD, independent business ranking, bounded public projection and opt-in minimal history without writes.');
}

// A full reviewed policy can change the *current offer* countdown, not the
// stored rule; stale, changed, targeted, incomplete or ambiguous sources cannot.
{
 const api=priority,stamp=new Date().toISOString(),today='2026-10-11';
 const ctx={...context,today,cycles:e=>[e,...(e.previousCycles||[])]};
 const offer={bank:'U.S. Bank',title:'U.S. Bank $300 Checking Bonus',product:'checking',amount:300,expiresAt:'2026-12-31',url:'https://www.doctorofcredit.com/synthetic-adaptive/',source:'Doctor of Credit',sourceId:'doc',publishedAt:stamp,availability:'nationwide'};
 const scope={audiences:['personal'],products:['checking']};
 const policy={bank:offer.bank,offerTitle:offer.title,offerUrl:offer.url,audience:'personal',product:'checking',reward:300,expiresAt:offer.expiresAt,
  officialUrl:'https://www.usbank.com/synthetic-current-policy/',reviewedAt:stamp,checkedAt:stamp,observedHash:'a'.repeat(64),reviewedHash:'a'.repeat(64),status:'verified',scopeReviewed:true,access:'public',currentCustomerScope:scope,otherEligibility:'Subject to approval; verify eligibility.',rules:[{...scope,basis:'bonus-received',periodValue:3,periodUnit:'months',evidence:'Not eligible if you received a checking bonus within the past 3 months.'}]};
 const row={id:'synthetic-adaptive',bank:offer.bank,accountType:'personal',productType:'checking',opened:'2026-05-01',closed:'2026-07-20',bonusRecd:'2026-07-10',reviewDate:'2027-07-12',churnable:true};
 const rows=[row],beforeRows=JSON.stringify(rows),beforeStorage=JSON.stringify([...storage]);
 const valid={...offer,currentPolicy:policy};
 assert.ok(api.verifiedCurrentPolicy(valid),'exact full source proof is accepted');
 // Check an exact expiry (with matching listing and fresh receipt), not just
 // a mismatched expiry string. Preserve the real freshness and future guards.
 const expires=Date.parse(policy.expiresAt+'T23:59:59Z'),freshAtExpiry=new Date(expires).toISOString();
 const expiryProof={...policy,checkedAt:freshAtExpiry,reviewedAt:freshAtExpiry};
 assert.ok(api.verifiedCurrentPolicy(valid,expiryProof,expires),'Exact last UTC second remains eligible for review');
 assert.equal(api.verifiedCurrentPolicy(valid,expiryProof,expires+1000),null,'Exact expiry withdraws proof at the UTC date rollover');
 assert.equal(api.verifiedCurrentPolicy(valid,policy,Date.parse(stamp)+86400001),null,'Matching receipt still expires after 24 hours');
 assert.equal(api.verifiedCurrentPolicy(valid,policy,Date.parse(stamp)-60001),null,'Future receipt remains unverified');
 assert.equal(api.currentPolicyDate(valid,rows,ctx).date,'2026-10-12');
 const match=api.match(valid,rows,ctx);
 assert.equal(match.date,'2026-10-12');assert.equal(match.adaptive.savedDate,'2027-07-12');assert.equal(match.adaptive.earlier,true);
 const catalog={checkedAt:stamp,offers:[offer]};
 const expanded=api.applyCurrentPolicyCatalog(catalog,{schemaVersion:1,records:[policy]});
 assert.equal(expanded.offers[0].currentPolicy.reward,300);
 const candidates=api.offerReviewCandidates(rows,expanded,null,ctx,'MO');
 assert.equal(candidates[0].reviewDate,'2026-10-12');assert.equal(candidates[0].adaptive.earlier,true);
 assert.equal(candidates[0].verified,true);assert.equal(candidates[0].officialUrl,policy.officialUrl);
 assert.match(sandbox.BT360.adaptiveReviewMarkup(rows,candidates),/Current offer updates/);
 assert.match(sandbox.BT360.adaptiveReviewMarkup(rows,candidates),/days earlier/);
 for(const broken of [{...policy,status:'changed'},{...policy,observedHash:'b'.repeat(64)},{...policy,checkedAt:'2020-01-01'},{...policy,scopeReviewed:false},{...policy,reward:900},{...policy,expiresAt:'2026-11-30'},{...policy,access:'targeted'},{...policy,officialUrl:'https://www.chase.com/synthetic-policy/'},{...policy,rules:[{...policy.rules[0],periodValue:1}]}]){
  assert.equal(api.verifiedCurrentPolicy({...offer,currentPolicy:broken}),null);
  assert.equal(api.match({...offer,currentPolicy:broken},rows,ctx).adaptive,null);
 }
 assert.equal(api.currentPolicyDate(valid,[{...row,bonusRecd:''}],ctx),null);
 assert.equal(api.currentPolicyDate(valid,[row,{...row,id:'other',closed:'',productType:'checking'}],ctx),null);
 assert.equal(api.currentPolicyDate(valid,[row,{...row,id:'unknown',productType:'unknown'}],ctx),null);
 assert.equal(api.currentPolicyDate(valid,[row,{...row,accountType:'business',closed:''}],ctx).date,'2026-10-12','separate business does not block explicit personal-only rules');
 const broad={...policy,rules:[{...policy.rules[0],audiences:['personal','business']}]};
 assert.equal(api.currentPolicyDate({...offer,currentPolicy:broad},[row,{...row,accountType:'business',closed:''}],ctx),null,'cross-audience restriction cannot ignore open or unknown history');
 const laterRow={...row,bonusRecd:'2026-09-01',closed:'2026-09-05',reviewDate:'2026-10-15'};
 const later=api.match(valid,[laterRow],ctx);
 assert.equal(later.date,'2026-12-03');assert.equal(later.adaptive.earlier,false);
 const missed={...valid,expiresAt:'2026-10-11',currentPolicy:{...policy,expiresAt:'2026-10-11'}};
 assert.equal(api.match(missed,rows,ctx).adaptive,null,'expired before projected date retains saved history');
 assert.equal(JSON.stringify(rows),beforeRows);assert.equal(JSON.stringify([...storage]),beforeStorage);
 console.log('Adaptive current offer review passed: earlier/later projections, exact identity and hash, historical isolation and fail-closed dates');
}

// Multi-tier official notices do not change the eligibility date or amount.
{
 const api=priority,stamp=new Date().toISOString(),ctx={...context,today:'2026-10-11'};
 const offer={bank:'wells fargo',title:'Wells Fargo $400 / $550 / $825 Business Checking Bonus',product:'business',amount:550,rewardIsUpperBound:true,expiresAt:'2027-01-13',url:'https://www.doctorofcredit.com/synthetic-tier/'};
 const proof={mode:'review-only',bank:offer.bank,audience:'business',product:'checking',rewardTiers:[400,550,825],expiresAt:offer.expiresAt,offerTitle:offer.title,offerUrl:offer.url,officialUrl:'https://accountoffers.wellsfargo.com/synthetic-tier/',reviewedHash:'a'.repeat(64),observedHash:'a'.repeat(64),reviewedAt:stamp,checkedAt:stamp,status:'verified',scopeReviewed:true,access:'public',notice:'One bonus per owner per 24 months.',otherEligibility:'Subject to approval.'};
 const row={bank:'Wells Fargo Biz',accountType:'business',productType:'unknown',closed:'2026-06-01'},before=JSON.stringify(row),stored=JSON.stringify([...storage]);
 const catalog=api.applyCurrentPolicyCatalog({offers:[offer]},{schemaVersion:1,records:[proof]});
 assert.ok(api.verifiedReviewNotice(catalog.offers[0]));
 const expires=Date.parse(proof.expiresAt+'T23:59:59Z'),freshAtExpiry=new Date(expires).toISOString();
 const expiryProof={...proof,checkedAt:freshAtExpiry,reviewedAt:freshAtExpiry};
 assert.ok(api.verifiedReviewNotice(offer,expiryProof,expires),'Exact last UTC second retains the review-only warning');
 assert.equal(api.verifiedReviewNotice(offer,expiryProof,expires+1000),null,'Expired notice is withdrawn at UTC rollover');
 assert.equal(api.verifiedReviewNotice(offer,proof,Date.parse(stamp)+86400001),null,'Stale review-only receipt remains unverified');
 assert.equal(api.verifiedReviewNotice(offer,proof,Date.parse(stamp)-60001),null,'Future review-only receipt remains unverified');
 assert.equal(api.verifiedCurrentPolicy(catalog.offers[0]),null);
 assert.equal(api.currentPolicyDate(catalog.offers[0],[row],ctx),null);
 assert.equal(api.currentPolicyNotices(row,catalog,ctx).length,1);
 assert.equal(api.currentPolicyNotices({...row,accountType:'personal'},catalog,ctx).length,0);
 assert.equal(api.currentPolicyNotices({...row,productType:'savings'},catalog,ctx).length,0);
 for(const invalid of [{...proof,observedHash:'b'.repeat(64)},{...proof,checkedAt:'2020-01-01'},{...proof,expiresAt:'2025-01-01'},{...proof,rewardTiers:[400,550]},{...proof,officialUrl:'https://www.chase.com/synthetic/'},{...proof,audience:'personal'},{...proof,offerTitle:'Other offer'},{...proof,notice:''}])assert.equal(api.verifiedReviewNotice(offer,invalid),null);
 assert.equal(JSON.stringify(row),before);assert.equal(JSON.stringify([...storage]),stored);
 console.log('Multi-tier restriction notices passed: exact tiers, bank/audience identity, no automatic dates, no private writes.');
}

}finally{sandbox.Date=originalSandboxDate}
