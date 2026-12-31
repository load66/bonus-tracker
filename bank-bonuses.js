/* Public offer discovery with read-only tracker prioritization. Never changes account records. */
(function(){
  'use strict';
  let feed=null,loading=false,error='',attempted=false,query='',categoryFilter='all',availabilityFilter='all',evidenceFilter='all',feeFilter='all',activityFilter='all',amountFilter='all';
  const evidenceOpen=new Set();
  let filtersExpanded=false,sourceExpanded=false,radarFocus=null,researchExpanded=false,researchSelection=null;
  const PUBLIC_CATALOG_URL='https://load66.github.io/bonus-tracker/data/bank-bonuses.json';
  const RESEARCH_LIMIT=20;
  const sourceNames={doc:'Doctor of Credit',fm:'Frequent Miler',hmb:'Hustler Money Blog'};
  const sourceHosts={'www.doctorofcredit.com':'doc','frequentmiler.com':'fm','www.hustlermoneyblog.com':'hmb'};
  const evidenceLabels={bonus:'Bonus wording',expiration:'Offer expiration',availability:'Availability wording',eligibility:'Eligibility wording',qualifying_activity:'Qualifying activity',payout:'Payout wording',monthly_fee:'Monthly fee wording',fee_waiver:'Fee waiver wording',early_close:'Early-close wording',companion_accounts:'Companion account wording',companion_fees:'Companion account fees',funding_hold:'Funding and balance hold',promo_code:'Enrollment or promo code',close_restrictions:'Keep-open and bonus forfeiture'};
  const officialHosts=new Set(['www.wellsfargo.com','accountoffers.wellsfargo.com','www.usbank.com','www.chase.com','account.chase.com']);
  function officialUrl(value){try{const u=new URL(value);return u.protocol==='https:'&&officialHosts.has(u.hostname)&&!u.username&&!u.password&&!u.port?u.href:'';}catch{return'';}}
  function evidenceFor(offer,catalog){
    if(!catalog||catalog.schemaVersion!==1||catalog.status!=='complete')return null;
    const record=catalog.records&&catalog.records[offer.url];
    if(!record||record.offerTitle!==offer.title||record.offerUrl!==offer.url)return null;
    const fields={};
    if(record.fields&&typeof record.fields==='object')for(const [key,item] of Object.entries(record.fields)){
      if(!Object.prototype.hasOwnProperty.call(evidenceLabels,key)||!item||typeof item.value!=='string'||!item.value.trim()||item.value.length>240||typeof item.quote!=='string'||!item.quote.trim()||item.quote.length>500||!item.quote.includes(item.value)||!officialUrl(item.sourceUrl)||!/^[a-f0-9]{64}$/.test(item.sourceHash||''))continue;
      fields[key]={value:item.value,quote:item.quote,sourceUrl:officialUrl(item.sourceUrl),sourceHash:item.sourceHash};
    }
    const checked=Number.isFinite(Date.parse(record.officialCheckedAt))?record.officialCheckedAt:null;
    const aiChecked=Number.isFinite(Date.parse(record.aiCheckedAt))?record.aiCheckedAt:null;
    const stale=!!checked&&(Date.now()-Date.parse(checked)>24*86400000||Date.parse(checked)>Date.now()+15*60000);
    const sources=Array.isArray(record.sources)?record.sources.filter(x=>x&&['promotion','fees'].includes(x.role)&&officialUrl(x.url)&&/^[a-f0-9]{64}$/.test(x.hash||'')).map(x=>({role:x.role,url:officialUrl(x.url),hash:x.hash})):[];
    const changesAt=Number.isFinite(Date.parse(record.changesAt))?record.changesAt:null;
    const changes=checked&&!stale&&changesAt&&Date.now()-Date.parse(changesAt)>=0&&Date.now()-Date.parse(changesAt)<=7*86400000&&Array.isArray(record.changes)?record.changes.filter(x=>x&&Object.prototype.hasOwnProperty.call(evidenceLabels,x.field)&&typeof x.before==='string'&&x.before.length<=240&&typeof x.after==='string'&&x.after.length<=240&&['added','removed','changed'].includes(x.kind)).slice(0,14):[];
    return {status:record.status==='evidence-found'?'evidence-found':'needs-review',fields:checked&&!stale?fields:{},sources,checkedAt:checked,aiCheckedAt:aiChecked,stale,changed:record.changed===true,changes,changesAt,checkState:['cached','extracted','queued','failed','unsupported'].includes(record.checkState)?record.checkState:'unknown',retryAt:Number.isFinite(Date.parse(record.retryAt))?record.retryAt:null,reason:typeof record.reason==='string'?record.reason.slice(0,500):'Official evidence needs review.'};
  }
  const normalize=s=>String(s||'').toLowerCase().replace(/u\.s\.?/g,'us').replace(/[^a-z0-9]+/g,' ').trim();
  const escape=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function valid(data){
    if(!data||![1,2].includes(data.schemaVersion)||!Number.isFinite(Date.parse(data.checkedAt))||!Array.isArray(data.offers)||data.offers.length>200)throw Error('Invalid feed');
    const now=Date.now(),today=typeof td==='function'?td():new Date(now).toISOString().slice(0,10);
    const offers=[];
    for(const x of data.offers){
      try{
        if(!x||typeof x.title!=='string'||x.title.length>300||!Number.isFinite(Date.parse(x.publishedAt))||Date.parse(x.publishedAt)>now||now-Date.parse(x.publishedAt)>90*86400000)continue;
        const u=new URL(x.url),id=sourceHosts[u.hostname];
        if(u.protocol!=='https:'||!id||u.username||u.password||u.port||u.search||u.hash||u.pathname==='/')continue;
        const expiry=x.title.match(/\bends?\s+(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/i);
        if(expiry){const year=+expiry[3]<100?2000+(+expiry[3]):+expiry[3];const day=new Date(year,+expiry[1]-1,+expiry[2]+1);if(day.getTime()<=now)continue;}
        const details=['bank','product','region','offerKey'].every(k=>typeof x[k]==='string'&&x[k].length<=120)?{bank:x.bank,product:x.product,region:x.region,offerKey:x.offerKey}:{};
        const amount=Number.isSafeInteger(x.amount)&&x.amount>0&&x.amount<100000?x.amount:null;
        const expiresAt=typeof x.expiresAt==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x.expiresAt)?x.expiresAt:null;
        if(expiresAt&&expiresAt<today)continue;
        const links=Array.isArray(x.links)?x.links.slice(0,20).flatMap(link=>{try{const u=new URL(link.url),id=sourceHosts[u.hostname];return id&&u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash&&u.pathname!=='/'&&typeof link.title==='string'&&link.title.length<=300?[{url:u.href,source:sourceNames[id],sourceId:id,title:link.title}]:[]}catch{return[]}}):[];
        if(!links.some(l=>l.url===u.href))links.unshift({url:u.href,source:sourceNames[id],sourceId:id,title:x.title});
        const badges=Array.isArray(x.badges)?x.badges.filter(v=>['New','Increased','Decreased','Updated','Ending soon'].includes(v)).slice(0,4):[];
        const offer={title:x.title,url:u.href,publishedAt:x.publishedAt,source:sourceNames[id],sourceId:id,availability:['nationwide','regional'].includes(x.availability)?x.availability:'unknown',groupKey:details.offerKey||(typeof x.groupKey==='string'&&x.groupKey.length<1000?x.groupKey:normalize(x.title)),...details,amount,rewardIsUpperBound:x.rewardIsUpperBound===true||/\bup to\s*\$/i.test(x.title),expiresAt,badges,links,changeLabel:typeof x.changeLabel==='string'&&/^\$[\d,]+ → \$[\d,]+$/.test(x.changeLabel)?x.changeLabel:''};
        offer.evidence=evidenceFor(offer,data.verification);offers.push(offer);
      }catch{}
    }
    const sources=Array.isArray(data.sources)?data.sources.filter(s=>s&&sourceNames[s.id]).map(s=>({id:s.id,name:sourceNames[s.id],status:s.status==='ok'?'ok':'unavailable',checkedAt:Number.isFinite(Date.parse(s.checkedAt))?s.checkedAt:null})):[];
    const rawUsage=data.verification&&data.verification.usage;
    const usage={};
    if(rawUsage&&typeof rawUsage==='object')for(const key of ['newExtractions','providerRequests','reportedTokens','dailyAccountedTokens','dailyTokenBudget','cycleLimit','retries','throttled','cacheHits','queued','failed','unsupported','documentsChecked','documentFailures'])if(Number.isSafeInteger(rawUsage[key])&&rawUsage[key]>=0&&rawUsage[key]<=10000000)usage[key]=rawUsage[key];
    return {checkedAt:data.checkedAt,offers,sources,usage,verificationStatus:data.verification&&data.verification.status==='complete'?'complete':data.verification&&data.verification.status==='pending'?'pending':'unavailable'};
  }

  // Separate offer audiences from public offer identity; never infer eligibility
  // or apply a consumer cooldown to a business offer (or vice versa).
  function offerAudience(offer){
    const text=normalize([offer?.title,offer?.product].filter(Boolean).join(' '));
    if(/\b(business|biz|commercial|merchant|sole proprietor)\b/.test(text))return 'business';
    if(/\b(checking|savings?|money market|deposit|bank account|certificate of deposit)\b/.test(text))return 'personal';
    return 'unverified';
  }
  function offersForAudience(rows,selected){
    return selected==='all'?rows.slice():rows.filter(offer=>selected==='business'?offerAudience(offer)==='business':offerAudience(offer)!=='business');
  }
  // Audience and product are independent. Unknown product history is never
  // silently assigned to checking or discarded from a possible restriction.
  function productKinds(text){
    const t=normalize(text),k=[];
    if(/\bchecking\b/.test(t))k.push('checking');
    if(/\bsavings?\b/.test(t.replace(/\bmoney market savings?\b/g,'')))k.push('savings');
    if(/\bmoney market\b|\bmma\b/.test(t))k.push('money-market');
    if(/\bcertificate of deposit\b|\bcd\b/.test(t))k.push('certificate');
    if(/\binvest(?:ing|ment|ments)?\b|\bbrokerage\b|\bwealth\b/.test(t))k.push('investment');
    return [...new Set(k)];
  }
  function productType(kinds){return kinds.length>1?'combined':kinds[0]||'unknown'}
  function offerProduct(offer){
    const title=normalize(offer?.title),bank=normalize(offer?.bank);
    const withoutBank=bank&&title.includes(bank)?title.replace(bank,' '):title;
    return productType(productKinds([offer?.product,withoutBank].filter(Boolean).join(' ')));
  }
  function entryProduct(e){
    if(typeof entryProductType==='function')return entryProductType(e);
    return 'unknown';
  }
  function productLabel(type){return ({checking:'Checking',savings:'Savings','money-market':'Money market',certificate:'CD',combined:'Combined products',investment:'Investment',unknown:'Product unverified'})[type]||'Product unverified'}
  function matchesCategory(offer,category){
    if(category==='all'||category==='near')return true;
    if(category==='business')return offerAudience(offer)==='business';
    return offerProduct(offer)===category;
  }
  function checkedAge(value){
    const n=Date.parse(value),age=Date.now()-n;
    if(!Number.isFinite(n)||age<0)return 'check time unavailable';
    const minutes=Math.floor(age/60000);
    if(minutes<1)return 'checked just now';
    if(minutes<60)return 'checked '+minutes+'m ago';
    const hours=Math.floor(minutes/60);
    if(hours<24)return 'checked '+hours+'h ago';
    return 'checked '+Math.floor(hours/24)+'d ago';
  }

  function grouped(rows){
    const groups=new Map();
    for(const row of rows){
      let group=groups.get(row.offerKey||row.groupKey);
      if(!group){group={...row,links:[]};groups.set(row.offerKey||row.groupKey,group);}
      for(const link of row.links?.length?row.links:[{url:row.url,source:row.source,title:row.title}])if(!group.links.some(x=>x.url===link.url))group.links.push(link);
      // Do not borrow one source's evidence for another title/offer identity.
      if(group.availability!==row.availability)group.availability='unknown';
    }
    return [...groups.values()];
  }
  function amountFor(offer){
    const e=offer.evidence;
    if(!e||e.status!=='evidence-found'||e.stale)return null;
    const value=e.fields.bonus&&e.fields.bonus.value;
    return typeof value==='string'&&/^\$\s*(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{2})?$/.test(value.trim())?Number(value.replace(/[$,\s]/g,'')):null;
  }
  // Match terms in any order, including known title/product, explicit source
  // region and current official excerpts. Never search a private bank note.
  function searchMatches(offer,q){
    const terms=normalize(String(q||'').replace(/(\d),(?=\d)/g,'$1')).split(' ').filter(Boolean);
    if(!terms.length)return true;
    const region=String(offer.region||'');
    const stateNames=region.split(',').map(code=>states[code]).filter(Boolean);
    const presentEvidence=Object.keys(evidenceLabels).flatMap(k=>{
      const field=verifiedField(offer,k,'promotion')||verifiedField(offer,k,'fees');
      return field?[field.value,field.quote]:[];
    });
    const hay=normalize([offer.title,offer.bank,offer.product,offer.source,offer.availability,region,...(offer.links||[]).flatMap(l=>[l.title,l.source]),...stateNames,...presentEvidence].filter(Boolean).join(' ').replace(/(\d),(?=\d)/g,'$1')).split(' ');
    return terms.every(t=>hay.some(w=>w.startsWith(t)));
  }
  // Strict explicit no-fee/no-DD evidence only. A missing or conditionally
  // waived charge is never treated as an unconditional zero fee.
  function noMonthlyFee(offer){
    const f=verifiedField(offer,'monthly_fee','fees');
    return !!f&&/^(?:\$\s*0(?:\.00)?|no monthly (?:maintenance|service|account) fee|no monthly fee)\.?$/i.test(f.value.trim())&&!/\b(?:if|when|unless|waiv(?:ed|er)|after|first|for the first|with|except|otherwise)\b/i.test(f.quote);
  }
  function noDirectDeposit(offer){
    const f=verifiedField(offer,'qualifying_activity');
    return !!f&&/\b(?:no (?:qualifying )?direct deposits? (?:is |are )?required|direct deposits? (?:is |are )?not required)\b/i.test(f.quote)&&!/\b(?:if|unless|except|only if|otherwise)\b/i.test(f.quote);
  }
  function filtered(rows,q,availability,options={}){
    return grouped(rows).filter(x=>{
      const e=x.evidence,fields=e&&e.fields||{},has=Object.keys(fields).length>0;
      const state=e&&e.stale?'stale':e&&e.checkState==='queued'?'queued':has?'present':'missing';
      const amount=amountFor(x)??(Number.isSafeInteger(x.amount)?x.amount:null);
      return (availability==='all'||x.availability===availability)&&searchMatches(x,q)&&
        (!options.evidence||options.evidence==='all'||options.evidence===state||options.evidence==='changed'&&e&&e.changes.length>0)&&
        (!options.fees||options.fees==='all'||options.fees==='present'&&!!fields.monthly_fee||options.fees==='missing'&&!fields.monthly_fee||options.fees==='none'&&noMonthlyFee(x))&&
        (!options.activity||options.activity==='all'||options.activity==='present'&&!!fields.qualifying_activity||options.activity==='missing'&&!fields.qualifying_activity||options.activity==='no-dd'&&noDirectDeposit(x))&&
        (!options.amount||options.amount==='all'||options.amount==='unknown'&&amount===null||/^(300|500|1000)$/.test(options.amount)&&amount!==null&&amount>=Number(options.amount));
    });
  }
  const states={AL:'Alabama',AK:'Alaska',AZ:'Arizona',AR:'Arkansas',CA:'California',CO:'Colorado',CT:'Connecticut',DE:'Delaware',DC:'District of Columbia',FL:'Florida',GA:'Georgia',HI:'Hawaii',ID:'Idaho',IL:'Illinois',IN:'Indiana',IA:'Iowa',KS:'Kansas',KY:'Kentucky',LA:'Louisiana',ME:'Maine',MD:'Maryland',MA:'Massachusetts',MI:'Michigan',MN:'Minnesota',MS:'Mississippi',MO:'Missouri',MT:'Montana',NE:'Nebraska',NV:'Nevada',NH:'New Hampshire',NJ:'New Jersey',NM:'New Mexico',NY:'New York',NC:'North Carolina',ND:'North Dakota',OH:'Ohio',OK:'Oklahoma',OR:'Oregon',PA:'Pennsylvania',RI:'Rhode Island',SC:'South Carolina',SD:'South Dakota',TN:'Tennessee',TX:'Texas',UT:'Utah',VT:'Vermont',VA:'Virginia',WA:'Washington',WV:'West Virginia',WI:'Wisconsin',WY:'Wyoming'};
  let area='MO',priorityFilter='area',reviewFilter='all',hideChurnBlockers=true;
  // View settings only; account records and financial rule engines are never changed.
  function listedStates(text){
    text=String(text||'').replace(/\bD\.C\./g,'DC');
    const out=new Set();
    for(const [code,name] of Object.entries(states)){
      if(new RegExp('\\b'+code+'\\b').test(text)||new RegExp('\\b'+name+'\\b','i').test(text))out.add(code);
    }
    return [...out];
  }
  const AVAILABILITY_API='https://api-production-00f74.up.railway.app';
  let officialCatalog=null,officialBusy=false,officialError='',lastPriority='',lastPriorityAt=0;
  const availabilityHosts=new Set(['www.truist.com','www.busey.com','www.upgrade.com','www.westerracu.com','www.wellbyfinancial.com','www.starkcu.org','www.unitusccu.com','join.unitusccu.com','cobaltcu.com','www.cobaltcu.com','www.fhb.com','www.ccuflorida.org','www.safecu.org','www.chase.com','account.chase.com','www.wellsfargo.com','accountoffers.wellsfargo.com','www.usbank.com','www.citi.com','online.citi.com','www.bankcsb.com','bankcsb.com']);
  function availabilityUrl(value){try{const u=new URL(value);return u.protocol==='https:'&&availabilityHosts.has(u.hostname)&&!u.username&&!u.password&&!u.port?u.href:'';}catch{return'';}}
  function availabilityFor(offer,catalog){
    const r=catalog?.schemaVersion===1?catalog.records?.[offer.url]:null;
    if(!r||r.offerTitle!==offer.title||r.offerUrl!==offer.url)return null;
    const base={status:'needs-review',checkState:['queued','unsupported','failed','checked'].includes(r.checkState)?r.checkState:'failed',reason:String(r.reason||'Official evidence needs review.').slice(0,300)};
    const checked=Date.parse(r.checkedAt),expires=Date.parse(r.expiresAt),now=Date.now(),source=availabilityUrl(r.sourceUrl);
    if(!Number.isFinite(checked)||!Number.isFinite(expires)||expires<=checked||expires-checked>24*86400000||checked>now+60000||!source||!/^[a-f0-9]{64}$/.test(r.sourceHash||''))return base;
    if(expires<=now)return{...base,status:'stale',checkedAt:r.checkedAt,sourceUrl:source,reason:'Official evidence has expired. A fresh check is required.'};
    const conditions=Array.isArray(r.conditions)?r.conditions.filter(q=>typeof q==='string'&&q.length>0&&q.length<=500).slice(0,4):[];
    const rules=Array.isArray(r.rules)?r.rules.filter(x=>x&&['include','exclude'].includes(x.mode)&&Array.isArray(x.states)&&x.states.length>0&&x.states.length<=51&&x.states.every(v=>Object.hasOwn(states,v))&&typeof x.quote==='string'&&x.quote.length>0&&x.quote.length<=1200).map(x=>({mode:x.mode,states:[...x.states],quote:x.quote})).slice(0,8):[];
    if(r.status==='verified'&&(!rules.length&&!(r.nationwide===true&&typeof r.nationwideQuote==='string'&&r.nationwideQuote.length>0&&r.nationwideQuote.length<=500)||rules.length!==(r.rules||[]).length))return base;
    if(r.status==='verified'&&r.nationwide===true&&rules.length)return base;
    if(r.status==='expired'&&!(typeof r.expirationQuote==='string'&&r.expirationQuote.length>0&&r.expirationQuote.length<=500))return base;
    return{...base,status:['verified','conditional','expired'].includes(r.status)?r.status:'needs-review',checkedAt:r.checkedAt,expiresAt:r.expiresAt,sourceUrl:source,rules,conditions,nationwide:r.nationwide===true,nationwideQuote:String(r.nationwideQuote||'').slice(0,500)};
  }
  function priorityIdentifiers(rows,context,selected){
    return prioritize(grouped(rows),context.rows,selected,context).filter(x=>['ready','next'].includes(x.match?.kind)&&x.geo.kind!=='outside').slice(0,8).map(x=>x.url);
  }
  async function submitPriorities(){
    if(!feed||!window.BTBonusAuth?.connected?.())return;
    const context=trackerContext(),offers=priorityIdentifiers(feed.offers,context,area),signature=JSON.stringify(offers);
    if(signature===lastPriority&&Date.now()-lastPriorityAt<300000)return;
    lastPriority=signature;lastPriorityAt=Date.now();
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);
    try{
      const send=token=>fetch(AVAILABILITY_API+'/api/bank-bonus-availability/priorities',{method:'POST',credentials:'omit',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({offers}),signal:controller.signal});
      let response=await send(await window.BTBonusAuth.token());if(response.status===401)response=await send(await window.BTBonusAuth.token(true));
      if(!response.ok)lastPriorityAt=Date.now()-240000;
    }catch{lastPriorityAt=Date.now()-240000;}finally{clearTimeout(timeout);}
  }
  async function refreshOfficial(){
    if(window.BTICloudBackup?.isLocalOnly?.())return;
    if(officialBusy)return;
    officialBusy=true;const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);
    try{
      const response=await fetch(AVAILABILITY_API+'/public/bank-bonus-availability',{credentials:'omit',cache:'no-store',signal:controller.signal});
      if(!response.ok)throw Error('Unavailable');const data=await response.json();
      if(data.schemaVersion!==1||!['pending','complete','unavailable'].includes(data.status)||!data.records||typeof data.records!=='object'||Array.isArray(data.records)||Object.keys(data.records).length>200)throw Error('Invalid catalog');
      officialCatalog=['pending','unavailable'].includes(data.status)?{...data,records:{...(officialCatalog?.records||{}),...data.records}}:data;
      // A degraded response may carry no records. Retain only original dated
      // evidence so expired checks cannot silently become current again.
      officialError=data.status==='unavailable'?'Official checks temporarily unavailable. Retrying automatically while the app is open.':'';
      await submitPriorities();
    }catch{officialError='Official checks temporarily unavailable. Retrying automatically while the app is open.';}
    finally{clearTimeout(timeout);officialBusy=false;if(typeof tab!=='undefined'&&(tab==='bonuses'||tab==='archive'||(tab==='tracker'&&!modal&&!expanded&&!showTemplates&&!showAnalyzer&&document.activeElement?.tagName!=='INPUT')||window.BT360?.notificationsOpen))R();}
  }

  function geography(offer,selected){
    const proof=offer.officialAvailability||availabilityFor(offer,officialCatalog);
    if(proof?.status==='expired')return{kind:'expired',label:'Official offer ended',detail:proof.reason,proof};
    if(proof?.status==='verified'&&Object.hasOwn(states,selected)){
      const outside=proof.rules.some(r=>r.mode==='include'&&!r.states.includes(selected)||r.mode==='exclude'&&r.states.includes(selected));
      return{kind:outside?'outside':proof.conditions.length?'conditional':proof.nationwide?'nationwide':'listed',label:outside?'Officially outside your area':proof.conditions.length?'Additional requirements':states[selected]+' · official scope',detail:outside?'The official promotion excludes your selected state.':proof.conditions.length?'State scope matches; membership, county, ZIP or other restrictions still need review.':'Official geographic scope matches your state. Personal and current-offer eligibility still need review.',proof};
    }
    if(proof&&['conditional','stale'].includes(proof.status))return{kind:'unknown',label:proof.status==='stale'?'Official check expired':'Additional requirements',detail:proof.reason,proof};
    const prefix=String(offer.title||'').match(/\[([^\]]+)\]/)?.[1]||'';
    const evidence=offer.evidence&&!offer.evidence.stale?offer.evidence.fields?.availability?.value||'':'';
    const scope=prefix||evidence;
    // A publisher may put the state list at the end of its headline.
    // The collector's region is source-reported metadata, not official proof.
    const region=typeof offer.region==='string'&&/^[A-Z]{2}(?:,[A-Z]{2})*$/.test(offer.region)?offer.region.split(',').filter(code=>Object.hasOwn(states,code)):[];
    const suffixes=[...String(offer.title||'').matchAll(/\(([^)]+)\)/g)].flatMap(m=>{
      const t=m[1];
      return /^(?:[A-Z]{2}|[A-Z][a-z]+)(?:\s*[,;&]|\s+only\b|\s*$)/.test(t)&&! /\b(?:except|excluding|not in|not available)\b/i.test(t)?listedStates(t):[];
    });
    const codes=listedStates(scope);
    const reportedCodes=codes.length?codes:region.length?region:suffixes;
    const exception=(scope+' '+String(offer.title||'')).match(/\b(?:except|excluding|not in|not available (?:in|to))\s+([^.;]+)/i);
    const excluded=exception?listedStates(exception[1]):[];
    // Full names outside brackets count only when an explicit residents/only restriction exists.
    const headline=String(offer.title||'');
    const restricted=headline.match(/\b(?:only (?:in|for)|available (?:in|to residents of))\s+([A-Za-z ,&]+)|\b([A-Za-z ]+) residents only\b/i);
    const included=exception?[]:reportedCodes.length?reportedCodes:restricted?listedStates(restricted[1]||restricted[2]):[];
    const nationwide=/\bnationwide\b|\ball 50 states\b/i.test(scope)||/\(nationwide\)/i.test(headline)||offer.availability==='nationwide';
    const limited=/\b(?:counties|county|branch|targeted|membership|select|invitation)\b/i.test(scope+' '+headline);
    if(!states[selected])return{kind:'unknown',label:'Area not selected',detail:'Select a state to prioritize source-reported availability.'};
    if(excluded.includes(selected))return{kind:'outside',label:'Outside your area',detail:'Source excludes '+states[selected]+'.'};
    if(included.length&&nationwide)return{kind:'unknown',label:'Area needs review',detail:'Source geography is inconsistent; check the offer’s exact location restrictions.'};
    if(included.length)return{kind:included.includes(selected)?'listed':'outside',label:included.includes(selected)?states[selected]+' listed':'Outside your area',detail:'Source lists '+included.join(', ')+(limited?' · branch, membership or local limits may apply.':'.')};
    if(nationwide&&!exception)return{kind:'nationwide',label:'Reported nationwide',detail:limited?'Source reports nationwide availability; additional access restrictions need review.':'Source reports nationwide availability; personal eligibility still needs review.'};
    return{kind:'unknown',label:'Area needs review',detail:'The source does not establish availability in '+states[selected]+'.'};
  }
  function titleMatches(entry,title,context){
    const text=' '+normalize(title)+' ';
    const raw=normalize(entry.bank).replace(/\b(biz|business|personal|consumer|checking|savings|account|accounts)\b/g,' ').replace(/\s+/g,' ').trim();
    if(raw.length>=5&&text.includes(' '+raw+' '))return true;
    try{const a=context.family(entry.bank),b=context.family(title);return !!a&&a===b&&normalize(a).length>=3;}catch{return false;}
  }
  function validDay(d){
    return typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T12:00:00Z'))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d;
  }
  function verifiedField(offer,key,role='promotion'){
    const e=offer?.evidence,field=e?.fields?.[key],checked=Date.parse(e?.checkedAt||'');
    const promo=e?.sources?.find(x=>x?.role===role&&x.hash&&officialUrl(x.url));
    if(!e||e.status!=='evidence-found'||e.stale||e.changed||e.changes?.length||!Number.isFinite(checked)||Date.now()-checked>86400000||checked>Date.now()+60000||!promo||field?.sourceUrl!==promo.url||field.sourceHash&&field.sourceHash!==promo.hash)return null;
    return field;
  }
  // Public, explicitly reviewed exact offer policy. An excerpt, a reported
  // headline, unknown scope, changed hash or stale check cannot shorten a date.
  const policyAudiences=['personal','business'],policyProducts=['checking','savings','money-market','certificate'];
  function validPolicyScope(scope){
    return !!scope&&Array.isArray(scope.audiences)&&scope.audiences.length>0&&scope.audiences.every(v=>policyAudiences.includes(v))&&
      Array.isArray(scope.products)&&scope.products.length>0&&scope.products.every(v=>policyProducts.includes(v));
  }
  const policyBanks={'accountoffers.wellsfargo.com':['wells fargo','wells fargo bank'],'www.wellsfargo.com':['wells fargo','wells fargo bank'],'account.chase.com':['chase','chase bank'],'www.chase.com':['chase','chase bank'],'www.usbank.com':['us bank','usbank']};
  function policyBankSource(record){
    try{return !!officialUrl(record.officialUrl)&&!!policyBanks[new URL(record.officialUrl).hostname]?.includes(normalize(record.bank));}catch{return false;}
  }
  function verifiedCurrentPolicy(offer,record=offer?.currentPolicy,now=Date.now()){
    if(!record||record.mode==='review-only'||record.status!=='verified'||record.scopeReviewed!==true||record.access!=='public'||
      record.offerUrl!==offer.url||record.offerTitle!==offer.title||normalize(record.bank)!==normalize(offer.bank)||
      record.audience!==offerAudience(offer)||record.product!==offerProduct(offer)||!policyProducts.includes(record.product)||
      !Number.isSafeInteger(record.reward)||record.reward<=0||record.reward!==offer.amount||offer.rewardIsUpperBound||
      !validDay(record.expiresAt)||offer.expiresAt&&record.expiresAt!==offer.expiresAt||
      !policyBankSource(record)||!/^[a-f0-9]{64}$/.test(record.reviewedHash||'')||record.observedHash!==record.reviewedHash||
      !validPolicyScope(record.currentCustomerScope)||!record.currentCustomerScope.audiences.includes(record.audience)||!record.currentCustomerScope.products.includes(record.product)||
      typeof record.otherEligibility!=='string'||!record.otherEligibility.trim()||record.otherEligibility.length>1000||
      !Array.isArray(record.rules)||!record.rules.length||record.rules.length>12||isTargetedOffer(offer))return null;
    const checked=Date.parse(record.checkedAt),reviewed=Date.parse(record.reviewedAt);
    if(!Number.isFinite(checked)||!Number.isFinite(reviewed)||reviewed>checked||checked>now+60000||now-checked>86400000||
      record.expiresAt<new Date(now).toISOString().slice(0,10))return null;
    const core=window.BTEligibilityGate;
    for(const rule of record.rules){
      if(!validPolicyScope(rule)||!['bonus-received','offer-enrollment','account-closed','account-ownership-ended','account-opened','bonus-offer-received'].includes(rule.basis)||
        !['days','months','years'].includes(rule.periodUnit)||!Number.isSafeInteger(rule.periodValue)||rule.periodValue<=0||rule.periodValue>3650||
        typeof rule.evidence!=='string'||!rule.evidence.trim()||rule.evidence.length>500||rule.condition||
        !rule.audiences.includes(record.audience)||!rule.products.includes(record.product))return null;
      const parsed=core?.discoverTimedRestrictions?.(rule.evidence)||[];
      if(parsed.length!==1||parsed[0].basis!==rule.basis||parsed[0].period.value!==rule.periodValue||parsed[0].period.unit!==rule.periodUnit||parsed[0].condition)return null;
    }
    return record;
  }
  // A reviewed multi-tier listing can carry an official warning, but cannot
  // be used as a numeric eligibility projection or a verified reward amount.
  function verifiedReviewNotice(offer,record=offer?.currentPolicyNotice,now=Date.now()){
    if(!record||record.mode!=='review-only'||record.status!=='verified'||record.scopeReviewed!==true||record.access!=='public'||
      record.offerUrl!==offer.url||record.offerTitle!==offer.title||normalize(record.bank)!==normalize(offer.bank)||
      record.audience!==offerAudience(offer)||record.product!==offerProduct(offer)||!policyProducts.includes(record.product)||
      !offer.rewardIsUpperBound||!Array.isArray(record.rewardTiers)||record.rewardTiers.length<2||record.rewardTiers.length>10||
      !record.rewardTiers.every(n=>Number.isSafeInteger(n)&&n>0&&n<100000)||!record.rewardTiers.includes(offer.amount)||
      !validDay(record.expiresAt)||offer.expiresAt&&record.expiresAt!==offer.expiresAt||
      !policyBankSource(record)||!/^[a-f0-9]{64}$/.test(record.reviewedHash||'')||record.observedHash!==record.reviewedHash||
      typeof record.notice!=='string'||!record.notice.trim()||record.notice.length>500||
      typeof record.otherEligibility!=='string'||!record.otherEligibility.trim()||record.otherEligibility.length>1000||isTargetedOffer(offer))return null;
    const amounts=[...new Set((offer.title.match(/\$[\d,]+/g)||[]).map(v=>Number(v.slice(1).replace(/,/g,''))))].sort((a,b)=>a-b);
    if(JSON.stringify(amounts)!==JSON.stringify([...new Set(record.rewardTiers)].sort((a,b)=>a-b)))return null;
    const checked=Date.parse(record.checkedAt),reviewed=Date.parse(record.reviewedAt);
    if(!Number.isFinite(checked)||!Number.isFinite(reviewed)||reviewed>checked||checked>now+60000||now-checked>86400000||record.expiresAt<new Date(now).toISOString().slice(0,10))return null;
    return record;
  }
  function currentPolicyNotices(entry,catalog=feed,context=trackerContext()){
    if(!entry?.bank||!validDay(entry.closed)||!Array.isArray(catalog?.offers))return[];
    const family=context.family(entry.bank),audience=context.audience(entry),product=entryProduct(entry);
    const found=catalog.offers.flatMap(offer=>{
      const r=verifiedReviewNotice(offer);
      if(!r||!family||context.family(r.bank)!==family||r.audience!==audience||![r.product,'unknown','combined'].includes(product))return[];
      return [{notice:r.notice,officialUrl:r.officialUrl,deadline:r.expiresAt,ambiguous:product!==r.product}];
    });
    return found.filter((n,i,all)=>all.findIndex(x=>x.officialUrl===n.officialUrl&&x.notice===n.notice)===i);
  }
  function currentPolicyDate(offer,rows,context){
    const p=verifiedCurrentPolicy(offer),core=window.BTEligibilityGate;
    if(!p||!core?.recordedEligibilityDates||!Array.isArray(rows))return null;
    const family=context.family(offer.bank),owners=rows.filter(e=>e?.bank&&context.family(e.bank)===family);
    const cycles=owners.flatMap(e=>typeof context.cycles==='function'?context.cycles(e):[e]);
    const inScope=(e,scope)=>scope.audiences.includes(context.audience(e))&&(scope.products.includes(entryProduct(e))||['unknown','combined'].includes(entryProduct(e)));
    const customerRows=cycles.filter(e=>inScope(e,p.currentCustomerScope));
    if(!customerRows.length||customerRows.some(e=>!p.currentCustomerScope.products.includes(entryProduct(e))||!validDay(e.closed)||e.closed>context.today))return null;
    const checks=[];
    for(const r of p.rules){
      const applicable=cycles.filter(e=>inScope(e,r));
      if(!applicable.length||applicable.some(e=>!r.products.includes(entryProduct(e))||!validDay(e.closed)||e.closed>context.today))return null;
      const dates=applicable.map(e=>{
        // Only actual saved events, no historic anchor override or inferred opening.
        const projection={...e,churnable:true,churnability:'repeatable',eligibilityRules:[{basis:r.basis,periodValue:r.periodValue,periodUnit:r.periodUnit,evidenceText:r.evidence}]};
        const item=core.recordedEligibilityDates(projection,addD,addM)[0];
        if(!validDay(item?.anchorDate)||item.anchorDate>context.today||validDay(e.opened)&&item.anchorDate<e.opened&&r.basis!=='offer-enrollment'&&r.basis!=='bonus-offer-received')return '';
        return item.eligibleDate||'';
      });
      if(dates.some(d=>!validDay(d)))return null;
      checks.push({basis:r.basis,period:r.periodValue+' '+r.periodUnit,date:dates.sort().at(-1),unknown:false,source:'current'});
    }
    const date=addD(checks.map(c=>c.date).sort().at(-1),core.SAFETY_BUFFER_DAYS);
    if(!validDay(date))return null;
    return {date,checks,officialUrl:p.officialUrl,checkedAt:p.checkedAt,otherEligibility:p.otherEligibility,deadline:p.expiresAt};
  }
  function applyCurrentPolicyCatalog(catalog,policyCatalog){
    if(!catalog||!Array.isArray(catalog.offers)||policyCatalog?.schemaVersion!==1||!Array.isArray(policyCatalog.records)||policyCatalog.records.length>100)return catalog;
    return {...catalog,offers:catalog.offers.map(offer=>{
      const candidates=policyCatalog.records.filter(r=>verifiedCurrentPolicy(offer,r));
      const notices=policyCatalog.records.filter(r=>verifiedReviewNotice(offer,r));
      return {...offer,...(candidates.length===1?{currentPolicy:candidates[0]}:{}),...(notices.length===1?{currentPolicyNotice:notices[0]}:{})};
    })};
  }
  function offerDeadline(offer){
    const policy=verifiedCurrentPolicy(offer);if(policy)return{date:policy.expiresAt,source:'official'};
    const official=verifiedField(offer,'expiration');
    // Accept one exact date, not an inferred deadline from other dates in a quote.
    const parse=v=>{
      if(validDay(v))return v;
      if(typeof v!=='string'||!/^\s*(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+\d{1,2},?\s+\d{4}\s*$/i.test(v))return '';
      const m=v.trim().match(/^([A-Za-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})$/);
      if(!m)return '';
      const month=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(m[1].slice(0,3).toLowerCase())+1;
      const d=m[3]+'-'+String(month).padStart(2,'0')+'-'+m[2].padStart(2,'0');return validDay(d)?d:'';
    };
    const verified=parse(official?.value);
    if(verified)return{date:verified,source:'official'};
    return validDay(offer?.expiresAt)?{date:offer.expiresAt,source:'reported'}:{date:'',source:'unknown'};
  }
  function offerWindow(offer,reviewDate,today){
    const expiry=offerDeadline(offer);
    const start=validDay(reviewDate)&&validDay(today)?(reviewDate>today?reviewDate:today):'';
    if(!expiry.date)return{...expiry,kind:'unknown',days:null,message:'Offer deadline not verified.'};
    const prefix=expiry.source==='official'?'Offer ends ':'Reported offer ends ';
    if(!start)return{...expiry,kind:'review',days:null,message:prefix+expiry.date+' · confirm eligibility first.'};
    const days=Math.round((Date.parse(expiry.date+'T12:00:00Z')-Date.parse(start+'T12:00:00Z'))/86400000);
    return{...expiry,kind:days<0?'missed':days<=3?'urgent':'available',days,
      message:prefix+expiry.date+(days<0?' · ends before your review date.':days===0?' · review and deadline are the same day.':' · '+days+' day'+(days===1?'':'s')+' from review to deadline.')};
  }
  // Limit product separation to a fresh, exact product-specific restriction.
  // Broad existing-customer or any-account clauses remain bank/audience-wide.
  function scopedProduct(offer){
    const field=verifiedField(offer,'eligibility'),quote=field?.quote||'';
    const k=productKinds(quote);
    if(!quote||k.length!==1||offerProduct(offer)!==k[0])return'';
    if(/\b(?:any|all|other)\s+(?:(?:consumer|personal|deposit|bank)\s+)*(?:accounts?|customers?)\b|\b(?:new|existing|current)\s+(?:bank\s+)?customers?\b/i.test(quote))return'';
    if(!/\b(?:checking|savings|money market)\s+(?:account|bonus|owners?|customers?)\b/i.test(quote))return'';
    return k[0];
  }
  function freshClocks(offer,rows){
    const field=verifiedField(offer,'eligibility'),core=window.BTEligibilityGate;
    if(!field?.quote||!core?.discoverTimedRestrictions||!core?.recordedEligibilityDates)return{checks:[],reviewDate:'',unknown:false};
    const parsed=core.discoverTimedRestrictions(field.quote);
    if(!parsed.length)return{checks:[],reviewDate:'',unknown:false};
    const checks=[];
    for(const rule of parsed){
      // Use the canonical engine on a temporary overlay, not the saved
      // account's old rules or anchor overrides. Do not invent missing events.
      const projection={basis:rule.basis,periodValue:rule.period.value,periodUnit:rule.period.unit,condition:rule.condition||null,evidenceText:rule.evidenceSentence};
      const applicable=[];
      for(const e of rows){
        const overlay={...e,churnable:true,churnability:'repeatable',eligibilityRules:[projection]};
        const item=core.recordedEligibilityDates(overlay,addD,addM)[0];
        if(item?.conditionState==='inactive')continue;
        applicable.push(item?.eligibleDate||'');
      }
      if(!applicable.length)continue;
      const unknown=applicable.some(x=>!validDay(x));
      const latest=applicable.filter(validDay).sort().at(-1)||'';
      checks.push({basis:rule.basis,period:core.periodLabel(rule.period),date:unknown?'':latest,unknown,source:'current'});
    }
    const unknown=checks.some(c=>c.unknown),latest=checks.map(c=>c.date).filter(validDay).sort().at(-1)||'';
    return{checks,unknown,reviewDate:latest?addD(latest,core.SAFETY_BUFFER_DAYS):''};
  }
  function exactChurnScope(offer,bank,product,relevant,context){
    if(!offer.bank||!bank||!['checking','savings','money-market','certificate'].includes(product)||!relevant.length)return false;
    // A title substring, unknown/combined product, or different audience is
    // insufficient for hiding an offer.
    return context.family(offer.bank)===context.family(bank)&&relevant.every(e=>entryProduct(e)===product);
  }
  function possiblyChangedOffer(offer){
    return /\b(?:targeted|invitation|invite.only|new offer|exclusive offer)\b/i.test(offer.title||'')||offer.badges?.some(b=>['New','Increased','Decreased','Updated'].includes(b))||offer.evidence?.changed||offer.evidence?.changes?.length||offer.evidence?.stale;
  }
  function permanentRestriction(text){
    // An old one-per-member or one-per-offer cap is NOT bank-wide lifetime.
    if(typeof text!=='string'||/\b(?:except|unless|may still|eligible again|this offer|this promotion|per account)\b/i.test(text)||window.BTEligibilityGate?.extractDurations?.(text)?.length)return false;
    const lifetime=/\b(?:once (?:in a |per )?lifetime|lifetime limit)\b/i.test(text);
    const prior=/\b(?:not eligible|ineligible|cannot|may not|not available)\b[^.;]{0,180}\b(?:ever)\b[^.;]{0,100}\b(?:received|earned)\b[^.;]{0,100}\bbonus\b/i.test(text);
    return lifetime||prior;
  }
  function nonRepeatBlock(offer,bank,product,relevant,context){
    if(!exactChurnScope(offer,bank,product,relevant,context))return '';
    const prior=relevant.filter(e=>context.nonrepeat(e)&&validDay(e.bonusRecd));
    if(!prior.length)return '';
    const field=verifiedField(offer,'eligibility'),core=window.BTEligibilityGate;
    // A new or different clause may permit a new offer. Only clear lifetime
    // restrictions support hiding a previously paid matching product.
    if(field)return scopedProduct(offer)===product&&permanentRestriction(field.quote)?'nonrepeatable':'';
    if(possiblyChangedOffer(offer)||offer.evidence?.fields?.eligibility)return '';
    return prior.some(e=>{const checked=core?.validate?.(e);return checked?.ok&&checked.decision==='nonrepeatable'&&permanentRestriction(checked.evidenceSentence);})?'nonrepeatable':'';
  }
  function cooldownBlock(offer,bank,product,relevant,context,date,fresh){
    if(!exactChurnScope(offer,bank,product,relevant,context)||!validDay(context.today)||!validDay(date)||date<=context.today||fresh.unknown)return '';
    // When current eligibility wording exists, the recorded review date alone
    // is insufficient: a new offer may have a shorter lookback.
    if(verifiedField(offer,'eligibility'))return scopedProduct(offer)===product&&validDay(fresh.reviewDate)&&fresh.reviewDate>context.today?'cooldown':'';
    if(possiblyChangedOffer(offer)||offer.evidence?.fields?.eligibility)return '';
    return 'cooldown';
  }
  function trackerMatch(offer,rows,context){
    if(!context||!Array.isArray(rows))return null;
    const classification=offerAudience(offer);
    const product=offerProduct(offer);
    const audience=classification==='business'?'business':'personal';
    const matches=rows.filter(e=>e&&e.bank&&titleMatches(e,offer.title,context)&&context.audience(e)===audience);
    if(!matches.length)return null;
    const families=new Set(matches.map(e=>context.family(e.bank)));
    if(families.size!==1)return{kind:'review',label:'Bank match needs review',detail:'Several tracked institutions match this headline.',date:''};
    const bank=matches[0].bank;
    if(classification==='unverified'||product==='unknown')return{kind:'review',bank,label:'Product type needs review',detail:'Confirm consumer, business, and product scope before comparing bank history.',date:''};
    if(product==='investment')return{kind:'review',bank,label:'Different product may apply',detail:'This investment or wealth offer needs a separate product review.',date:''};
    const current=verifiedCurrentPolicy(offer);
    const exact=current&&current.currentCustomerScope.audiences.length===1&&current.currentCustomerScope.products.length===1&&current.rules.every(r=>r.audiences.length===1&&r.products.length===1)?product:scopedProduct(offer);
    const relevant=exact?matches.filter(e=>[exact,'unknown','combined'].includes(entryProduct(e))):matches;
    if(!relevant.length)return{kind:'review',bank,label:'Separate product history',detail:'Only a different recorded product is present. Confirm the exact offer scope and whether relevant account history is complete.',date:''};
    const uncertain=relevant.some(e=>['unknown','combined'].includes(entryProduct(e)));
    const explicitMismatch=!exact&&product!=='combined'&&relevant.some(e=>!['unknown','combined',product].includes(entryProduct(e)));
    if(explicitMismatch)return{kind:'review',bank,label:'Cross-product history needs review',detail:'Current terms do not establish that a different checking, savings or money-market account can be ignored.',date:''};
    if(relevant.some(e=>!e.closed))return{kind:'review',bank,label:'Account still open',detail:'An open '+audience+' account is in your tracker. Review current-customer restrictions.',date:''};
    if(relevant.some(e=>context.nonrepeat(e)))return{kind:'review',bank,label:'Non-repeatable in tracker',detail:'Your completed offer is non-repeatable under its recorded terms. Do not assume a new headline changes that rule.',date:'',churnBlock:nonRepeatBlock(offer,bank,product,relevant,context)};
    const dates=relevant.map(e=>context.ready(e));
    if(dates.some(d=>!validDay(d)))return{kind:'review',bank,label:'Tracker date needs review',detail:'The tracker does not provide a supported repeat-review date for every matching account.',date:''};
    // Preserve independently recorded constraints; apply each newly observed
    // clock in addition, and use the latest known date without rewriting history.
    const historyDate=dates.sort().at(-1);
    const cycles=relevant.flatMap(e=>typeof context.cycles==='function'?context.cycles(e):[e]);
    const scopedCycles=exact?cycles.filter(e=>[exact,'unknown','combined'].includes(entryProduct(e))):cycles;
    const fresh=freshClocks(offer,scopedCycles);
    const policyDate=!uncertain&&current?currentPolicyDate(offer,rows,context):null;
    const adaptive=policyDate&&policyDate.date!==historyDate?{...policyDate,savedDate:historyDate,earlier:policyDate.date<historyDate}:null;
    // Earlier projections are offer-specific and cannot replace the historical
    // record. Outside the present enrollment window, retain the saved review.
    const withinCurrentOffer=adaptive&&adaptive.date<=adaptive.deadline;
    const date=withinCurrentOffer?adaptive.date:[historyDate,policyDate?.date,fresh.reviewDate].filter(validDay).sort().at(-1);
    const unknown=!!current&&!policyDate||fresh.unknown&&!policyDate;
    const ready=date<=context.today,windowInfo=offerWindow(offer,date,context.today);
    const kind=windowInfo.kind==='missed'||unknown?'review':ready?'ready':'next';
    const label=windowInfo.kind==='missed'?'Offer ends before review':unknown?'Current cooldown needs review':withinCurrentOffer?(adaptive.earlier?'Earlier current-offer review':'Revised current-offer review'):ready?'Tracker date reached':'Next tracker review';
    const detail=(withinCurrentOffer?'Current offer review date '+date+'; saved date '+historyDate+'. ':'Tracker review date '+date+'. ')+(uncertain?'Some saved product identities are unverified. ':'')+(unknown?'At least one current offer clock lacks a recorded event. ':'')+'Confirm the new offer’s terms, account type and eligibility before applying.';
    const savedChecks=typeof context.savedClocks==='function'?relevant.flatMap(e=>context.savedClocks(e)): [];
    const clocks=[...savedChecks,...(policyDate?.checks||fresh.checks)].filter((x,i,all)=>all.findIndex(y=>x.basis===y.basis&&x.period===y.period&&x.date===y.date&&x.unknown===y.unknown&&x.source===y.source)===i);
    return{kind,bank,date,label,detail,window:windowInfo,clocks,product,adaptive:withinCurrentOffer?adaptive:null,churnBlock:adaptive&&withinCurrentOffer?(date>context.today?'cooldown':''):cooldownBlock(offer,bank,product,relevant,context,date,fresh)};
  }
  // Conservative ranking: no source supports claiming PERSONAL bonus eligibility.
  // A confirmed tracker review date only clears one potential lookback blocker.
  // Strong official state coverage + no known blockers leads, then monetary value.
  function rankingAmount(offer){
    const verified=amountFor(offer);
    if(Number.isFinite(verified)&&verified>0)return{value:verified,proven:true,ceiling:!!offer?.rewardIsUpperBound};
    const sourceReported=Number.isSafeInteger(offer?.amount)&&offer.amount>0?offer.amount:null;
    return{value:sourceReported,proven:false,ceiling:!!offer?.rewardIsUpperBound};
  }
  // An official *state* check does not validate the promised reward or the
  // current customer's bonus requirements. Top matches must have current,
  // scoped promotion AND fee sources, with fields attributed to those pages.
  function completeOfferProof(offer,now=Date.now()){
    const e=offer?.evidence;
    if(!e||e.status!=='evidence-found'||e.stale||e.changed||e.changes?.length)return false;
    const checked=Date.parse(e.checkedAt||'');
    if(!Number.isFinite(checked)||checked>now+60000||now-checked>24*3600000)return false;
    if(!Number.isFinite(amountFor(offer))||amountFor(offer)<=0||offer.rewardIsUpperBound===true)return false;
    const sources=Array.isArray(e.sources)?e.sources:[];
    const promo=sources.find(x=>x?.role==='promotion'&&typeof x.url==='string');
    const fees=sources.find(x=>x?.role==='fees'&&typeof x.url==='string');
    if(!promo||!fees||!promo.hash||!fees.hash)return false;
    const fields=e.fields||{};
    for(const key of ['bonus','eligibility','qualifying_activity']){
      if(!fields[key]||fields[key].sourceUrl!==promo.url)return false;
    }
    if(!(fields.monthly_fee?.sourceUrl===fees.url||fields.fee_waiver?.sourceUrl===fees.url))return false;
    return true;
  }
  function unresolvedOfficialSource(offer){
    const sources=offer?.evidence?.sources;
    if(!Array.isArray(sources)||!sources.length)return false;
    const queue=window.BTQuickAddCatalog?.reviewQueue?.();
    if(!queue?.ready)return false;
    // URL-scoped: a historic bank example must not contaminate different
    // promotion versions, other bank products or unrelated accounts.
    return queue.issues?.some(issue=>['changed','stale','unavailable'].includes(issue.kind)
      &&sources.some(src=>src?.role===issue.role&&src?.url===issue.url))||false;
  }
  function offerFit(offer,geo,match){
    const audience=offerAudience(offer);
    const blocked=geo.kind==='outside'||geo.kind==='expired'
      ||match?.kind==='next'||match?.kind==='review';
    const official=geo.proof?.status==='verified'&&geo.proof?.conditions?.length===0
      &&['listed','nationwide'].includes(geo.kind);
    if(blocked)return{level:3,kind:'blocked',reason:'Current eligibility or geographic scope requires attention.'};
    if(audience==='unverified')return{level:2,kind:'review',reason:'Product audience is not confirmed.'};
    if(unresolvedOfficialSource(offer))return{level:2,kind:'review',
      reason:'An official promotion or fee source has an unresolved change or failed check. Reverify before ranking.'};
    const changedOffer=offer.evidence?.changed===true||(offer.evidence?.changes||[]).length>0
      ||(offer.badges||[]).some(b=>['New','Increased','Updated'].includes(b));
    const complete=completeOfferProof(offer);
    if(changedOffer&&!complete)return{level:2,kind:'review',
      reason:'New or changed promotion: verify current official reward, fees and eligibility before top ranking.'};
    if(official&&complete)return{level:0,kind:'review-first',
      reason:'Fresh official reward, qualification and fee evidence plus applicable state scope. Confirm your personal customer eligibility before applying.'};
    if(official)return{level:1,kind:'possible',
      reason:'Official state scope matches, but current reward, fee or eligibility evidence is incomplete. Review before applying.'};
    return{level:1,kind:'possible',
      reason:'Review current promotion, location, customer exclusions and qualifying requirements before applying.'};
  }
  function scopeMatches(x,filter){
    return x.geo.kind!=='expired'&&(filter==='all'||filter==='tracker'&&!!x.match&&x.geo.kind!=='outside'||filter==='area'&&x.geo.kind!=='outside'||filter==='listed'&&['listed','nationwide','conditional'].includes(x.geo.kind));
  }
  // Active bank-family context is a discovery hint, not an eligibility rule.
  // Only an exact same audience and known product is demoted. Other products
  // and separate business offers retain their own ranking and terms.
  function activeBankOverlap(offer,tracker,context){
    const rows=(Array.isArray(context?.activeRows)?context.activeRows:tracker||[]).filter(e=>e?.bank&&validDay(e.opened)&&!e.closed&&(!validDay(context?.today)||e.opened<=context.today));
    if(!rows.length||typeof context?.family!=='function')return null;
    const family=offer.bank?context.family(offer.bank):'';
    const matches=rows.filter(e=>family?context.family(e.bank)===family:titleMatches(e,offer.title,context));
    if(!matches.length||new Set(matches.map(e=>context.family(e.bank))).size!==1)return null;
    const audience=offerAudience(offer),product=offerProduct(offer);
    const same=['personal','business'].includes(audience)&&!['unknown','combined','investment'].includes(product)&&matches.some(e=>context.audience(e)===audience&&entryProduct(e)===product);
    const active=[...new Set(matches.map(e=>(context.audience(e)==='business'?'Business':'Personal')+' '+productLabel(entryProduct(e)).toLowerCase()))];
    const separate=audience!=='unverified'&&matches.every(e=>context.audience(e)!==audience||!['unknown','combined'].includes(entryProduct(e))&&entryProduct(e)!==product);
    return {kind:same?'same-product':'other-or-unknown',label:same?'Same product already in progress':separate?active.join(' / ')+' in progress · separate offer':'Bank-family activity · scope needs review',
      detail:same?'A saved open account matches this audience and product. Verify current customer restrictions.':separate?'Review this separate product or audience independently. The saved account does not establish or rule out eligibility.':'An open account exists in this bank family. Confirm current terms and the scope of any restrictions.'};
  }
  function prioritize(rows,tracker,selected,context,filter='all'){
    return rows.map((offer,index)=>{
      const deadline=offerDeadline(offer);
      const geo=deadline.source==='official'&&validDay(context?.today)&&deadline.date<context.today?{kind:'expired',label:'Official offer ended',detail:'The verified application deadline has passed.'}:geography(offer,selected);
      const match=trackerMatch(offer,tracker,context);
      const fit=offerFit(offer,geo,match),reward=rankingAmount(offer),activeOverlap=activeBankOverlap(offer,tracker,context);
      const group=geo.kind==='outside'?'outside':activeOverlap?.kind==='same-product'?'pursuing':
        match?.kind==='next'?'next':match?.kind==='review'?'review':
        fit.kind==='review-first'?'best':fit.kind==='review'?'review':'explore';
      return{...offer,geo,match,fit,reward,activeOverlap,priorityGroup:group,index};
    }).filter(x=>scopeMatches(x,filter))
      .sort((a,b)=>{
        const groupOrder={best:0,explore:1,next:2,review:3,pursuing:4,outside:5};
        const g=groupOrder[a.priorityGroup]-groupOrder[b.priorityGroup];
        if(g)return g;
        // Within similarly unverified opportunities, show geographic matches
        // ahead of unknown-area headlines, even if the latter advertise more.
        if(a.priorityGroup==='explore'){
          const areaRank=o=>o.geo.kind==='unknown'?2:o.geo.proof?.status==='verified'?0:1;
          const regionOrder=areaRank(a)-areaRank(b);if(regionOrder)return regionOrder;
        }
        if(a.priorityGroup==='next'){
          const dateCompare=(a.match?.date||'9999').localeCompare(b.match?.date||'9999');
          if(dateCompare)return dateCompare;
        }
        // Exact official reward proof outranks an unverified headline; within
        // comparable evidence, higher bonus dollars always come first.
        if(a.reward.proven!==b.reward.proven)return Number(b.reward.proven)-Number(a.reward.proven);
        if(a.reward.ceiling!==b.reward.ceiling)return Number(a.reward.ceiling)-Number(b.reward.ceiling);
        if(a.reward.value===null&&b.reward.value!==null)return 1;
        if(b.reward.value===null&&a.reward.value!==null)return -1;
        if(a.reward.value!==b.reward.value)return (b.reward.value||0)-(a.reward.value||0);
        if(a.priorityGroup==='best'&&a.match?.kind!==b.match?.kind)return a.match?.kind==='ready'?-1:b.match?.kind==='ready'?1:0;
        const recency=(Date.parse(b.publishedAt)||0)-(Date.parse(a.publishedAt)||0);
        return recency||a.index-b.index;
      });
  }
  // Presentation deduplication only: preserve exact publisher identity for
  // verification and never borrow another post's official terms. Collapse
  // apparent aliases only where visible reward, product, audience, geographic
  // scope and access wording agree. Distinct tiers/terms stay independent.
  function displayBankFamily(value){
    const aliases={'hsbc premier':'hsbc','hsbc bank':'hsbc','hsbc':'hsbc','fifth third bank':'fifth third','fifth third':'fifth third','monterra credit union san mateo credit union':'monterra credit union'};
    const bank=normalize(value);return Object.hasOwn(aliases,bank)?aliases[bank]:bank;
  }
  function collapseDisplayOffers(rows){
    const groups=new Map(),result=[];
    for(const row of rows){
      const family=displayBankFamily(row.bank);
      const product=offerProduct(row),audience=offerAudience(row);
      const headline=normalize(row.title),restrictions=[...headline.matchAll(/\b(targeted|invitation|referral|in branch|existing customers|select counties|no direct deposit required|student|high school|college|ages)\b/g)].map(m=>m[0]).sort().join('|');
      const amounts=[...String(row.title||'').matchAll(/\$\s*([\d,]+)/g)].map(m=>Number(m[1].replace(/,/g,''))).sort((a,b)=>a-b).join(',');
      const deadline=offerDeadline(row);
      // Official evidence, even partial, stays attached to its exact headline.
      if(!family||product==='unknown'||audience==='unverified'||!Number.isSafeInteger(row.amount)||(row.geo?.proof?.status&&row.geo.proof.status!=='needs-review')||(row.officialAvailability?.status&&row.officialAvailability.status!=='needs-review')||Object.keys(row.evidence?.fields||{}).length){
        result.push(row);continue;
      }
      const key=JSON.stringify([family,product,audience,row.amount,amounts,restrictions,row.region||'unknown',row.geo?.kind,row.geo?.detail,row.priorityGroup,row.match?.kind||'',row.match?.date||'',row.match?.churnBlock||'',deadline.date||'',row.rewardIsUpperBound===true]);
      const existing=groups.get(key);
      if(!existing){const copy={...row,links:[...(row.links||[])],relatedHeadlines:[row.title]};groups.set(key,copy);result.push(copy);continue;}
      if(!existing.relatedHeadlines.includes(row.title))existing.relatedHeadlines.push(row.title);
      for(const link of row.links||[])if(!existing.links.some(l=>l.url===link.url))existing.links.push(link);
    }
    return result;
  }
  // Local view filters: never turn a review date or listed deadline into approval.
  const reviewChoices=[['all','All results'],['ready','Review now'],['soon','Ends soon'],['cooldown','Cooldown'],['blocked','Blocked'],['unclear','Needs review']];
  function reviewCategory(offer,filter,today){
    if(filter==='all')return true;
    if(filter==='ready')return offer.geo.kind!=='outside'&&offer.activeOverlap?.kind!=='same-product'&&offer.match?.kind==='ready';
    if(filter==='cooldown')return offer.match?.kind==='next';
    if(filter==='blocked')return ['cooldown','nonrepeatable'].includes(offer.match?.churnBlock);
    if(filter==='unclear')return ['review','explore','pursuing'].includes(offer.priorityGroup);
    if(filter==='soon'){
      const expiry=offerDeadline(offer);if(!validDay(today)||!expiry.date||offer.geo.kind==='outside'||offer.activeOverlap?.kind==='same-product')return false;
      const days=Math.round((Date.parse(expiry.date+'T12:00:00Z')-Date.parse(today+'T12:00:00Z'))/86400000);
      return days>=0&&days<=7;
    }
    return false;
  }
  function reviewResults(rows,filter,today){
    const counts=Object.fromEntries(reviewChoices.map(([id])=>[id,rows.filter(o=>reviewCategory(o,id,today)).length]));
    const visible=rows.filter(o=>reviewCategory(o,filter,today));
    if(filter==='soon'){const order={best:0,explore:1,next:2,review:3,pursuing:4,outside:5};visible.sort((a,b)=>order[a.priorityGroup]-order[b.priorityGroup]||offerDeadline(a).date.localeCompare(offerDeadline(b).date)||a.index-b.index);}
    return {counts,visible};
  }
  // Related cards are a second, display-only layer. Do not merge evidence.
  // A bank/product/reward can have multiple offers or contradictory reports;
  // each exact variant retains its own qualification, scope, deadline and link.
  function groupDisplayVariants(rows){
    const result=[],groups=new Map();
    for(const row of rows){
      const family=displayBankFamily(row.bank),product=offerProduct(row),audience=offerAudience(row),reward=row.reward||rankingAmount(row);
      if(!family||product==='unknown'||audience==='unverified'||!Number.isFinite(reward.value)||reward.value<=0){result.push(row);continue;}
      const key=JSON.stringify([family,product,audience,reward.value]);
      const existing=groups.get(key);
      if(existing){existing.variants.push(row);continue;}
      // Shallow wrapper only; all exact variants remain immutable projections.
      const copy={...row,variantKey:key,variants:[row]};groups.set(key,copy);result.push(copy);
    }
    return result;
  }
  function presentationReviewResults(rows,filter,today,hideBlocked=false){
    const eligibleRows=id=>hideBlocked&&!['blocked','cooldown'].includes(id)?rows.filter(o=>!reviewCategory(o,'blocked',today)):rows;
    const project=items=>groupDisplayVariants(collapseDisplayOffers(items));
    const counts=Object.fromEntries(reviewChoices.map(([id])=>[id,project(eligibleRows(id).filter(o=>reviewCategory(o,id,today))).length]));
    const visible=project(reviewResults(eligibleRows(filter),filter,today).visible);
    const blockedCount=rows.filter(o=>reviewCategory(o,'blocked',today)).length;
    return{counts,visible,blockedCount};
  }
  // Exact bank, audience and explicit single product are required for links.
  // A bank-family name alone never identifies a particular saved record.
  function reviewIdentity(offer,context){
    const family=offer?.bank&&context.family(offer.bank),audience=offerAudience(offer),product=offerProduct(offer);
    return family&&['personal','business'].includes(audience)&&['checking','savings','money-market','certificate'].includes(product)?{family,audience,product,key:JSON.stringify([family,audience,product])}:null;
  }
  function sameReviewIdentity(entry,identity,context){
    return !!identity&&!!entry?.bank&&context.family(entry.bank)===identity.family&&context.audience(entry)===identity.audience&&entryProduct(entry)===identity.product;
  }
  function exactArchiveMatches(offer,rows,context=trackerContext()){
    const identity=reviewIdentity(offer,context);
    if(!identity||!Array.isArray(rows))return[];
    const seen=new Set();
    return rows.filter(e=>e?.id&&validDay(e.closed)&&sameReviewIdentity(e,identity,context)&&!seen.has(e.id)&&seen.add(e.id))
      .slice().sort((a,b)=>String(context.ready(b)||'').localeCompare(String(context.ready(a)||''))||String(b.closed).localeCompare(String(a.closed))||String(a.id).localeCompare(String(b.id)));
  }
  function isTargetedOffer(offer){
    const text=[offer.title,...['eligibility','qualifying_activity','promo_code'].map(k=>verifiedField(offer,k)?.quote||'')].join(' ');
    return /\b(?:targeted|invitation(?: only| required)?|invite.only|by invitation|selected customers|must receive (?:an? )?(?:offer|email|invitation)|must be invited)\b/i.test(text);
  }
  function reviewRank(a,b){
    return Number(b.verified)-Number(a.verified)||Number(a.ceiling)-Number(b.ceiling)||(b.reward||0)-(a.reward||0)||
      Number(a.targeted)-Number(b.targeted)||String(a.deadline||'9999').localeCompare(String(b.deadline||'9999'))||String(a.sourceUrl).localeCompare(String(b.sourceUrl));
  }
  function offerReviewCandidates(rows,feedOverride=null,officialOverride=null,contextOverride=null,selected=area){
    const catalog=feedOverride||feed,official=officialOverride||officialCatalog,context={...(contextOverride||trackerContext()),rows};
    if(!Array.isArray(rows)||!catalog||!Array.isArray(catalog.offers)||!validDay(context.today))return[];
    const stamp=Date.parse(catalog.checkedAt),now=Date.now();
    if(!Number.isFinite(stamp)||stamp>now+60000||now-stamp>86400000)return[];
    const result=[],seen=new Set();
    for(const raw of catalog.offers){
      const ident=reviewIdentity(raw,context);
      if(!ident||!raw.url||seen.has(raw.url+'|'+raw.title))continue;
      const links=exactArchiveMatches(raw,rows,context);
      if(!links.length)continue;
      const observed={...raw,officialAvailability:availabilityFor(raw,official)},sourceUnresolved=unresolvedOfficialSource(observed);
      const offer=sourceUnresolved?{...observed,evidence:null}:observed,geo=geography(offer,selected),deadline=offerDeadline(offer);
      if(['outside','expired'].includes(geo.kind)||deadline.date&&deadline.date<context.today)continue;
      // Exact promotion evidence is independent of a headline; stale/changed
      // sources must not provide verified reward or deadline claims.
      const policy=verifiedCurrentPolicy(offer);
      const rewardField=verifiedField(offer,'bonus'),reward=policy?policy.reward:rewardField?amountFor(offer):null;
      const exactDeadline=verifiedField(offer,'expiration');
      const verified=Number.isFinite(reward)&&reward>0&&(!!policy||!!rewardField)&&!unresolvedOfficialSource(offer);
      const officialLink=verified&&officialUrl(policy?.officialUrl||rewardField?.sourceUrl)||'';
      const match=trackerMatch(offer,rows,context);
      const familyRows=rows.filter(e=>e?.bank&&context.family(e.bank)===ident.family&&context.audience(e)===ident.audience);
      const ambiguous=familyRows.some(e=>['unknown','combined'].includes(entryProduct(e)))||!match?.bank||context.family(match.bank)!==ident.family;
      const knownDate=!ambiguous&&validDay(match?.date)?match.date:'';
      const win=offerWindow(offer,knownDate,context.today);
      const publisher=catalog.sources?.find(x=>x.id===raw.sourceId);
      const sourceFresh=!publisher||(publisher.status==='ok'&&Number.isFinite(Date.parse(publisher.checkedAt))&&now-Date.parse(publisher.checkedAt)<=86400000&&Date.parse(publisher.checkedAt)<=now+60000);
      const proofDeadline=deadline.source==='official'&&(!!exactDeadline||!!policy)&&!unresolvedOfficialSource(offer);
      const urgent=!!knownDate&&['ready','next'].includes(match?.kind)&&win.kind==='urgent'&&(sourceFresh||proofDeadline);
      // Never rank a stale source-reported amount as official proof.
      const reported=Number.isSafeInteger(raw.amount)&&raw.amount>0?raw.amount:null;
      const item={...ident,bank:links[0].bank,entryIds:links.map(e=>e.id),sourceUrl:raw.url,title:raw.title,source:raw.source||'Source report',
        checkedAt:catalog.checkedAt,sourceFresh,reward:verified?reward:reported,ceiling:!!raw.rewardIsUpperBound,verified,officialUrl:officialLink,
        deadline:deadline.date,deadlineSource:proofDeadline?'official':deadline.date?'reported':'unknown',reviewDate:knownDate,
        window:win,urgent,adaptive:match?.adaptive||null,ready:knownDate!==''&&knownDate<=context.today,reviewLabel:match?.label||'Current terms need review',
        targeted:isTargetedOffer(offer),geoLabel:geo.label,areaKnown:['listed','nationwide'].includes(geo.kind),ambiguous};
      result.push(item);seen.add(raw.url+'|'+raw.title);
    }
    return result.sort(reviewRank);
  }
  function urgentOfferWindows(rows,feedOverride=null,officialOverride=null,contextOverride=null,selected=area){
    const list=offerReviewCandidates(rows,feedOverride,officialOverride,contextOverride,selected);
    const groups=new Map();
    for(const candidate of list.filter(x=>x.urgent)){
      if(groups.has(candidate.key))continue;
      const same=list.filter(x=>x.key===candidate.key);
      const alternative=candidate.targeted?same.find(x=>!x.targeted&&x.sourceUrl!==candidate.sourceUrl):null;
      groups.set(candidate.key,{...candidate,alternatives:same.length-1,publicAlternative:alternative||null});
    }
    return [...groups.values()].sort((a,b)=>Number(b.ready)-Number(a.ready)||a.reviewDate.localeCompare(b.reviewDate)||reviewRank(a,b));
  }
  function upcomingOfferWindow(entry){
    if(!entry?.id)return null;
    const list=offerReviewCandidates(trackerContext().rows).filter(x=>x.entryIds.includes(entry.id)&&x.deadline);
    const chosen=list.find(x=>x.urgent)||list[0];
    if(!chosen)return null;
    const amountLabel=chosen.reward?((chosen.verified?'':'Reported ')+(chosen.ceiling?'up to ':'')+'$'+chosen.reward.toLocaleString('en-US')+' · '):'';
    return{kind:chosen.window.kind,text:amountLabel+chosen.window.message,...chosen};
  }
  function trackerContext(){
    try{return {rows:typeof entries!=='undefined'?entries:[],family:name=>typeof normalizeBankFamily==='function'?normalizeBankFamily(name):normalize(name),audience:e=>typeof entryBankType==='function'&&entryBankType(e)==='B'?'business':'personal',nonrepeat:e=>typeof isNonRepeatableEntry==='function'&&isNonRepeatableEntry(e),ready:e=>{
      if(entryProduct(e)!=='unknown'&&window.BTEligibilityGate?.recorded?.(e)?.ok){
        return window.BTEligibilityGate.recordedSafeEligibilityDate(e,addD,addM)||'';
      }
      return typeof window.churnReadyDate==='function'?window.churnReadyDate(e):'';
    },cycles:e=>typeof savedAccountCycles==='function'?savedAccountCycles(e):[e],
    savedClocks:e=>{
      const core=window.BTEligibilityGate;if(!core?.recordedEligibilityDates)return[];
      const policy=entryProduct(e)==='unknown'&&typeof window.btEligibilityPolicyEntry==='function'?window.btEligibilityPolicyEntry(e):e;
      return core.recordedEligibilityDates(policy,addD,addM).filter(r=>r.conditionState!=='inactive').map(r=>({basis:r.basis,period:core.periodLabel(r.period),date:r.eligibleDate||'',unknown:!r.eligibleDate,source:'saved'}));
    },today:typeof td==='function'?td():new Date().toISOString().slice(0,10)};}catch{return{rows:[]};}
  }
  window.btRadarNavigationView=function(){
    // Native details toggles are reflected in the DOM before their async
    // toggle handlers run. Snapshot the actual outgoing disclosure state.
    const visibleOpen=new Set(evidenceOpen);
    document.querySelectorAll('details[data-radar-key]').forEach(el=>{const key=el.getAttribute('data-radar-key');if(el.open)visibleOpen.add(key);else visibleOpen.delete(key)});
    return {focus:radarFocus?{...radarFocus}:null,query,categoryFilter,availabilityFilter,evidenceFilter,
      feeFilter,activityFilter,amountFilter,area,priorityFilter,reviewFilter,hideChurnBlockers,
      filtersExpanded:document.querySelector('.bt362-offer-filter-disclosure')?.open??filtersExpanded,
      sourceExpanded:document.querySelector('.bt362-about-sources')?.open??sourceExpanded,
      researchExpanded:document.querySelector('.radar-research-tools')?.open??researchExpanded,
      evidenceOpen:[...visibleOpen].slice(-100)};
  };
  window.btRadarRestoreNavigationView=function(v){
    if(!v)return;
    // Revalidate exact public offer identity against the current catalog.
    const raw=v.focus&&feed?.offers?.find(o=>o.url===v.focus.url&&o.title===v.focus.title);
    const id=raw&&reviewIdentity(raw,trackerContext());
    radarFocus=id?{...id,url:raw.url,title:raw.title}:null;
    ({query,categoryFilter,availabilityFilter,evidenceFilter,feeFilter,activityFilter,amountFilter,
      area,priorityFilter,reviewFilter,hideChurnBlockers,filtersExpanded,sourceExpanded}=v);researchExpanded=!!v.researchExpanded;
    evidenceOpen.clear();if(Array.isArray(v.evidenceOpen))v.evidenceOpen.slice(-100).forEach(key=>{if(typeof key==='string')evidenceOpen.add(key)});
  };
  window.btRadarAudienceChanged=function(next){if(next==='personal'&&categoryFilter==='business')categoryFilter='all';};
  window.btRadarOpenFilters=function(){const d=document.querySelector('.bt362-offer-filter-disclosure');if(!d)return;d.open=true;filtersExpanded=true;d.scrollIntoView?.({block:'nearest'});d.querySelector?.('select')?.focus?.({preventScroll:true});};
  window.btRadarArea=function(value){area=Object.hasOwn(states,value)?value:'';R();};
  window.btRadarResetReview=function(){radarFocus=null;reviewFilter='all';categoryFilter='all';priorityFilter='area';hideChurnBlockers=true;availabilityFilter='all';evidenceFilter='all';feeFilter='all';activityFilter='all';amountFilter='all';};
  window.btRadarToggleChurnBlockers=function(){hideChurnBlockers=!hideChurnBlockers;if(['blocked','cooldown'].includes(reviewFilter))reviewFilter='all';R();};
  window.btRadarReviewFilter=function(value){reviewFilter=reviewChoices.some(([id])=>id===value)?value:'all';R();};
  window.btRadarPriority=function(value){priorityFilter=['all','tracker','area','listed'].includes(value)?value:'area';if(categoryFilter==='near'&&['all','area'].includes(priorityFilter))categoryFilter='all';R();};

  window.btRadarSearch=function(value,cursor){const prior=document.activeElement?.id==='radar-search'?document.activeElement:null;radarFocus=null;query=value;R();if(typeof btRetainSearchFocus==='function')btRetainSearchFocus('radar-search',cursor,prior);else{const el=document.getElementById('radar-search');if(el){el.focus({preventScroll:true});const pos=Number.isInteger(cursor)?Math.min(cursor,el.value.length):el.value.length;el.setSelectionRange(pos,pos);}}};
  window.btRadarOpenExact=function(url,title){
    const raw=feed?.offers?.find(o=>o.url===url&&o.title===title),context=trackerContext();
    const ident=raw&&reviewIdentity(raw,context);
    if(!ident){window.btNotify?.('The exact source listing is no longer available. Check current offers.');return false}
    radarFocus={...ident,url,title};expanded=null;tab='bonuses';_sp=0;
    const scroll=document.querySelector('.scroll');if(scroll)scroll.scrollTop=0;
    R();return true;
  };
  window.btRadarClearExact=function(){radarFocus=null;query='';R();};
  window.btRadarClearExactOnEntry=function(){radarFocus=null;};
  window.btRadarAvailability=function(value){availabilityFilter=['all','nationwide','regional','unknown'].includes(value)?value:'all';R();};
  window.btRadarFilter=function(kind,value){
    if(kind==='evidence')evidenceFilter=['all','present','missing','queued','stale','changed'].includes(value)?value:'all';
    if(kind==='fees')feeFilter=['all','present','missing','none'].includes(value)?value:'all';
    if(kind==='activity')activityFilter=['all','present','missing','no-dd'].includes(value)?value:'all';
    if(kind==='amount')amountFilter=['all','300','500','1000','unknown'].includes(value)?value:'all';
    R();
  };
  window.btRadarEvidenceToggle=function(url,open,element){if(element&&element.isConnected===false)return;if(open)evidenceOpen.add(url);else evidenceOpen.delete(url);};
  window.btCaptureRadarDisclosures=function(){
    if(typeof btNavigationRestoring!=='undefined'&&btNavigationRestoring)return;
    const filters=document.querySelector('.bt362-offer-filter-disclosure'),sources=document.querySelector('.bt362-about-sources');
    if(filters)filtersExpanded=filters.open;
    if(sources)sourceExpanded=sources.open;
    const research=document.querySelector('.radar-research-tools');if(research)researchExpanded=research.open;
    document.querySelectorAll('details[data-radar-key]').forEach(element=>{
      const key=element.getAttribute('data-radar-key');
      if(element.open)evidenceOpen.add(key);else evidenceOpen.delete(key);
    });
  };
  function disclosure(key,label,body){
    return '<details class="mobile-disclosure" data-radar-key="'+escape(key)+'"'+(evidenceOpen.has(key)?' open':'')+' ontoggle="btRadarEvidenceToggle('+escape(JSON.stringify(key))+',this.open,this)"><summary>'+escape(label)+'</summary><div class="mobile-disclosure-body">'+body+'</div></details>';
  }
  function selectFilter(id,label,value,choices,kind){return '<label for="'+id+'">'+label+'</label><select id="'+id+'" onchange="btRadarFilter(\''+kind+'\',this.value)">'+choices.map(([v,l])=>'<option value="'+v+'"'+(v===value?' selected':'')+'>'+l+'</option>').join('')+'</select>';}
  async function refresh(){
    if(loading)return;
    loading=true;attempted=true;error='';refreshOfficial();
    if(typeof R==='function'&&typeof tab!=='undefined'&&tab==='bonuses')R();
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);
    try{
      const response=await fetch('./data/bank-bonuses.json',{cache:'no-store',signal:controller.signal});
      if(!response.ok)throw Error('Feed unavailable');
      const data=await response.json();feed=valid(data);
      // Optional same-origin public catalog; no tracker data leaves the device.
      try{const pr=await fetch('./data/current-churn-policies.json',{cache:'no-store',signal:controller.signal});if(pr.ok)feed=applyCurrentPolicyCatalog(feed,await pr.json());}catch{}
      if(data.availability?.schemaVersion===1&&(!officialCatalog||officialCatalog.status!=='complete'))officialCatalog={...data.availability,...(officialCatalog||{}),records:{...(data.availability.records||{}),...(officialCatalog?.records||{})}};submitPriorities();
    }catch{error='Could not check for updates. '+(feed?'Showing the last loaded feed.':'Reconnect to load the bank bonus feed.');}
    finally{clearTimeout(timeout);loading=false;if(typeof R==='function'&&typeof tab!=='undefined'&&(tab==='bonuses'||tab==='archive'||(tab==='tracker'&&!modal&&!expanded&&!showTemplates&&!showAnalyzer&&document.activeElement?.tagName!=='INPUT')||window.BT360?.notificationsOpen))R();}
  }

  // The public catalog can identify potential reapplication opportunities,
  // never establish personal eligibility or update any saved tracker records.
  // A match requires a current offer, official promotion AND fee evidence,
  // current official location scope, and a date from the canonical eligibility
  // gate for *every* matching closed cycle. Unknown facts silently fail closed.
  function automaticChurnMatches(trackerRows,feedOverride=null,officialOverride=null){
    const catalog=feedOverride||feed,official=officialOverride||officialCatalog;
    if(!catalog||!Array.isArray(trackerRows)||!Array.isArray(catalog.offers))return[];
    const lastChecked=Date.parse(catalog.checkedAt),now=Date.now();
    if(!Number.isFinite(lastChecked)||lastChecked>now+60000||now-lastChecked>24*3600000)return[];
    const core=window.BTEligibilityGate;
    if(!core?.validate||!core?.safeEligibilityDate)return[];
    const base=trackerContext();
    const context={...base,rows:trackerRows,activeRows:trackerRows,
      ready:e=>{
        if(!e?.closed)return'';
        try{
          const validation=core.validate(e);
          if(!validation?.ok||validation.decision!=='repeatable')return'';
          return core.safeEligibilityDate(e,addD,addM)||'';
        }catch{return''}
      }};
    const groundedOffers=grouped(catalog.offers).map(x=>({...x,officialAvailability:availabilityFor(x,official)}));
    const candidates=prioritize(groundedOffers,trackerRows,area,context,'tracker')
      .filter(x=>x.activeOverlap?.kind!=='same-product'&&x.match?.kind==='ready'&&x.fit?.kind==='review-first'
        &&x.geo?.proof?.status==='verified'
        &&x.geo.proof.conditions?.length===0
        &&['listed','nationwide'].includes(x.geo.kind)
        &&completeOfferProof(x,now)
        &&!unresolvedOfficialSource(x));
    const seen=new Set();
    return candidates.filter(x=>{
      const family=context.family(x.match.bank);
      const id=family+'|'+offerAudience(x)+'|'+offerProduct(x);
      if(!family||seen.has(id))return false;
      seen.add(id);return true;
    }).map(x=>({
      bank:x.match.bank,audience:offerAudience(x),
      title:x.title,bonus:amountFor(x),reviewDate:x.match.date,
      checkedAt:x.evidence.checkedAt,
      officialUrl:x.evidence.sources.find(src=>src.role==='promotion')?.url||'',
      sourceUrl:x.url
    })).filter(x=>x.officialUrl);
  }
  let lastAutomaticScanAt=0;
  function ensureAutomaticChurnScan(){
    // Browser-only network check; Node/restore test sandboxes expose no fetch.
    if(typeof fetch!=='function'||typeof AbortController!=='function')return;
    const now=Date.now();
    if(loading||now-lastAutomaticScanAt<15*60000)return;
    lastAutomaticScanAt=now;
    setTimeout(()=>{if(!loading)refresh();},0);
  }
  window.btRefreshBankBonuses=refresh;
  window.btRadarOfferPill=function(value){
    if(!['all','checking','savings','money-market','combined','certificate','business','near'].includes(value))return;
    categoryFilter=value;
    if(value==='business'&&window.BT360?.audience==='personal')window.BT360?.setAudience('all');
    else R();
  };
  function offerTerms(offer){
    const fields={};
    for(const [key,label] of Object.entries(evidenceLabels)){
      const field=verifiedField(offer,key,'promotion')||verifiedField(offer,key,'fees');
      if(field)fields[key]={label,value:field.value,quote:field.quote,sourceUrl:field.sourceUrl,sourceHash:field.sourceHash};
    }
    return fields;
  }
  function publicListing(offer){
    try{
      const u=new URL(offer.url);
      if(u.protocol!=='https:'||!sourceHosts[u.hostname]||u.username||u.password||u.port||u.search||u.hash||u.pathname==='/')return null;
      const verified=verifiedField(offer,'bonus')?amountFor(offer):null;
      const reward=Number.isFinite(verified)?{value:verified,proven:true,ceiling:!!offer.rewardIsUpperBound}:{value:Number.isSafeInteger(offer.amount)&&offer.amount>0?offer.amount:null,proven:false,ceiling:!!offer.rewardIsUpperBound};
      const deadline=offerDeadline(offer);
      const fields=offerTerms(offer);
      const proof=offer.geo?.proof;
      return {title:String(offer.title||'').slice(0,300),bank:String(offer.bank||'').slice(0,120),product:offerProduct(offer),
        audience:offerAudience(offer),publisher:sourceNames[sourceHosts[u.hostname]],sourceUrl:u.href,publishedAt:offer.publishedAt,
        relatedSourceListings:(offer.links||[]).flatMap(l=>{try{const v=new URL(l.url);return v.href!==u.href&&v.protocol==='https:'&&sourceHosts[v.hostname]&&!v.username&&!v.password&&!v.port&&!v.search&&!v.hash&&v.pathname!=='/'?[{sourceUrl:v.href,publisher:sourceNames[sourceHosts[v.hostname]],title:String(l.title||'').slice(0,300)}]:[]}catch{return[]}}).slice(0,20),
        reward:{amount:reward.value,currency:'USD',source:reward.proven?'official-excerpt':reward.value===null?'unknown':'publisher-reported',upperBound:reward.ceiling},
        deadline:{date:deadline.date||null,source:deadline.source},
        geography:{kind:offer.geo?.kind||'unknown',label:offer.geo?.label||'Area needs review',source:proof?.status==='verified'?'official-scope':'publisher-or-unknown',
          ...(proof?.sourceUrl&&availabilityUrl(proof.sourceUrl)?{officialSource:availabilityUrl(proof.sourceUrl),officialStatus:proof.status,checkedAt:proof.checkedAt,quotes:[...(proof.rules||[]).map(r=>r.quote),...(proof.nationwideQuote?[proof.nationwideQuote]:[]),...(proof.conditions||[])]}:{})},
        targeted:isTargetedOffer(offer),termsCheckedAt:Object.keys(fields).length?offer.evidence.checkedAt:null,terms:fields,
        eligibility:'not-confirmed'};
    }catch{return null}
  }
  // A research brief is newly created, on-device and not a backup. Public
  // shortlist contains only validated source data. Private matching history
  // is a distinct allowlisted projection, included only by explicit opt-in.
  function buildResearchBrief(rows,settings={},history=null,context=trackerContext()){
    const raw=(Array.isArray(rows)?rows:[]).flatMap(o=>o.variants?.length?o.variants:[o]);
    const seen=new Set(),listings=[];
    for(const o of raw){
      const p=publicListing(o);
      if(!p||seen.has(p.sourceUrl+'|'+p.title))continue;
      seen.add(p.sourceUrl+'|'+p.title);listings.push(p);
    }
    const shortlist=listings.slice(0,RESEARCH_LIMIT);
    const includeHistory=settings.includeHistory===true;
    const day=v=>validDay(v)?v:null;
    const clocks=arr=>(Array.isArray(arr)?arr:[]).map(r=>({basis:r.basis,periodValue:Number.isFinite(r.periodValue)?r.periodValue:null,
      periodUnit:r.periodUnit,conditional:r.conditional===true,conditionState:r.conditionState,anchorDate:day(r.anchorDate),clearsOn:day(r.clearsOn)}));
    const families=new Set(shortlist.filter(o=>o.bank&&['personal','business'].includes(o.audience)).map(o=>JSON.stringify([context.family(o.bank),o.audience])));
    const privateHistory=includeHistory&&Array.isArray(history?.accounts)?history.accounts.filter(e=>families.has(JSON.stringify([context.family(e.bankFamily||e.bank),e.accountType]))).map(e=>({
      bank:e.bank,bankFamily:e.bankFamily,accountType:e.accountType,accountTypeConfidence:e.accountTypeConfidence,productType:e.productType,cycle:e.cycle,
      opened:day(e.opened),closed:day(e.closed),bonusReceived:day(e.bonusReceived),offerEnrollmentDate:day(e.offerEnrollmentDate),
      couponEnrollmentDate:day(e.couponEnrollmentDate),bonusOfferReceived:day(e.bonusOfferReceived),offerReceivedDate:day(e.offerReceivedDate),
      status:e.status,repeatability:e.repeatability,ruleStatus:e.ruleStatus,officialReviewDate:day(e.officialReviewDate),nextReviewDate:day(e.nextReviewDate),
      currentCustomerExcluded:e.currentCustomerExcluded,mustCloseBeforeReapply:e.mustCloseBeforeReapply,closedWithNegativeBalance:e.closedWithNegativeBalance,
      rules:clocks(e.rules),recordedRules:clocks(e.recordedRules)})):null;
    return {kind:'BonusTrackerResearchBrief',schemaVersion:1,generatedAt:new Date().toISOString(),asOfLocalDate:context.today||null,
      publicCatalog:PUBLIC_CATALOG_URL,catalogCheckedAt:settings.checkedAt||null,
      selectedArea:states[settings.area]||null,areaScope:settings.priority||'all',userSelectedOfferType:settings.product||'all',
      audience:settings.audience||'all',resultCount:listings.length,shortlistLimit:RESEARCH_LIMIT,offers:shortlist,
      note:'Discovery shortlist, not verified personal eligibility. Publisher posts may be outdated, targeted or geographically restricted. Verify official current terms, qualifying counts/amounts, fee schedules and customer exclusions. Scope is U.S. deposit offers; broader sources are separate.',
      ...(includeHistory?{privateEligibility:{scope:'Only saved cycles matching shortlisted bank family and audience. Other audiences are excluded; review any bank-wide or all-account exclusions independently. Unknown product/history must be reviewed; no match in this brief is not proof of new-customer eligibility.',
        matchedCycles:privateHistory?.length||0,accounts:privateHistory||[]}}:{})};
  }
  window.btRadarExportResearch=async function(){
    if(!researchSelection||typeof tab==='undefined'||tab!=='bonuses')return false;
    const includeHistory=document.getElementById('radar-share-history')?.checked===true;
    try{
      const {rows,settings,context}=researchSelection;
      const history=includeHistory?buildEligibilitySummary():null;
      const data=buildResearchBrief(rows,{...settings,includeHistory},history,context);
      if(!data.offers.length)return false;
      const filename='BonusTracker_Research_'+new Date().toISOString().slice(0,10)+'.json';
      const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
      if(typeof File!=='undefined'&&navigator?.share){
        const file=new File([blob],filename,{type:'application/json'});
        if(!navigator.canShare||navigator.canShare({files:[file]})){
          try{await navigator.share({files:[file],title:'Bonus research brief',text:includeHistory?'Includes selected private eligibility history. Share only in a private chat.':'Public offer shortlist. Verify current terms before applying.'});return true}
          catch(err){if(err?.name==='AbortError')return false;}
        }
      }
      downloadBlob(blob,filename);
      window.btNotify?.(includeHistory?'Research brief includes private matching eligibility history. Share only in private chat.':'Research brief downloaded. Share with your assistant for current-term research.',{title:'Research brief ready'});
      return true;
    }catch{window.btNotify?.('Could not create research brief. Your records were not changed.',{title:'Research export failed',tone:'danger'});return false;}
  };
  function researchTools(rows,context,audience){
    researchSelection={rows,context,settings:{checkedAt:feed?.checkedAt,area,priority:priorityFilter,product:categoryFilter,audience}};
    return '<details class="radar-research-tools"'+(researchExpanded?' open':'')+'><summary>Research with your assistant</summary><div class="radar-research-body"><p>Share up to '+RESEARCH_LIMIT+' matching source listings for current-term review. The default shortlist skips the same account product already in progress. This U.S. catalog is not a worldwide or approved-offer list.</p><div class="radar-research-links"><a href="'+PUBLIC_CATALOG_URL+'" target="_blank" rel="noopener noreferrer">Public offer feed ↗</a><a href="https://load66.github.io/bonus-tracker/data/current-churn-policies.json" target="_blank" rel="noopener noreferrer">Current churn rules ↗</a><a href="https://bankrewards.io/banks" target="_blank" rel="noopener noreferrer">BankRewards personal ↗</a><a href="https://bankrewards.io/businessAccounts" target="_blank" rel="noopener noreferrer">BankRewards business ↗</a></div><p>BankBonus.io redirects to BankRewards. These external pages are research sources only; listings can be stale or targeted.</p><label class="radar-share-private"><input type="checkbox" id="radar-share-history"><span>Include matching saved eligibility history <small>Private bank/product dates and recorded restrictions only. No account numbers, notes, deposit amounts or credentials.</small></span></label><button type="button" class="ph-mini ph-save" onclick="btRadarExportResearch()"'+(rows.length?'':' disabled')+'>Share research brief</button><small>Nothing is uploaded automatically. You choose where to share.</small></div></details>';
  }
  function renderOfferCard(x,audience,context,nested=false){
      let h='';
      const link=x.links[0],date=x.match?.date;
      const verifiedAmount=verifiedField(x,'bonus')?amountFor(x):null;
      const terms=offerTerms(x);
      const verifiedRequirement=terms.qualifying_activity?.value||null;
      const monthlyFee=(verifiedField(x,'monthly_fee','fees')||verifiedField(x,'monthly_fee'))?.value||null;
      const promo=verifiedField(x,'bonus')?.sourceUrl||null;
      const bankLabel=(x.bank||'').replace(/\b\w/g,c=>c.toUpperCase()).replace(/^Us Bank$/,'U.S. Bank');
      const label=bankLabel&&x.product&&x.amount!==null?bankLabel+' · '+productLabel(offerProduct(x)):x.title;
      const type=offerAudience(x);
      const typeLabel=audience==='all'?'<span class="bt3628-kind '+(type==='business'?'business':type==='personal'?'personal':'unverified')+'">'+escape(type==='unverified'?'Type unverified':type==='business'?'Business':'Personal')+'</span>':'';
      const badges=x.badges?.length?'<div class="radar-offer-badges">'+x.badges.map(b=>'<span>'+escape(b)+'</span>').join('')+(x.changeLabel?'<span>'+escape(x.changeLabel)+'</span>':'')+'</div>':'';
      h+=(nested?'<section class="radar-source-variant">':'<article role="listitem" class="radar-card radar-card-compact bt362-offer-row radar-priority-'+x.priorityGroup+'">')+'<div class="bt360-offer-title">'+(nested?'':bankLogo(x.bank||x.title,true))+'<div class="bt360-grow">'+(nested?'<h4>'+escape(x.source)+' · '+escape(x.title)+'</h4>':'<h3>'+escape(label)+'</h3>')+typeLabel+badges+'<p>'+escape(verifiedRequirement||'Requirements need review')+'</p></div><div class="radar-reward"><strong>'+(verifiedAmount===null?(x.amount===null?'Needs review':(x.rewardIsUpperBound?'Up to ':'')+'$'+x.amount.toLocaleString('en-US')+'*'):'$'+verifiedAmount.toLocaleString('en-US'))+'</strong><small>'+ (verifiedAmount===null?(x.amount===null?'Amount unverified':'Source reported'):'Official amount')+'</small></div></div><div class="radar-card-meta"><span class="radar-geo radar-geo-'+x.geo.kind+'">'+escape(x.geo.label)+'</span>'+'<span class="radar-confidence radar-confidence-'+(x.activeOverlap?.kind==='same-product'?'review':x.fit?.kind||'possible')+'">'+escape(x.activeOverlap?.kind==='same-product'?'Already pursuing':x.fit?.kind==='review-first'?'Official terms checked':x.fit?.kind==='blocked'?'Restrictions to review':x.fit?.kind==='review'?'Needs review':'Eligibility unconfirmed')+'</span>'+(x.match?'<span class="radar-match-label">Tracker match</span>':'')+(offerAudience(x)==='unverified'?'<span class="radar-match-label">Product type unverified</span>':'')+'</div>';
      if(x.activeOverlap)h+='<div class="radar-active-overlap"><b>'+escape(x.activeOverlap.label)+'</b><small>'+escape(x.activeOverlap.detail)+'</small></div>';
      if(x.match?.churnBlock)h+='<span class="radar-match-label radar-churn-blocked">'+escape(x.match.churnBlock==='cooldown'?'Tracker cooldown blocker':'Recorded lifetime blocker')+'</span>';
      if(x.match)h+='<div class="radar-tracker-context"><b>'+escape(x.match.label)+'</b>'+(date?'<time datetime="'+date+'">'+escape(typeof fD==='function'?fD(date):date)+'</time>':'')+'<p>'+escape(x.match.detail)+'</p>'+(x.match.clocks?.length?'<ul class="radar-clocks">'+x.match.clocks.map(c=>'<li>'+escape((c.source==='current'?'Current offer: ':'Saved rule: ')+(window.BTEligibilityGate?.anchorLabel(c.basis)||c.basis)+' · '+c.period+' · '+(c.unknown?'date needs review':c.date))+'</li>').join('')+'</ul>':'')+'</div>';
      const windowInfo=x.match?.window||offerWindow(x,'',context.today);
      h+='<p class="radar-window radar-window-'+escape(windowInfo.kind)+'">'+escape(windowInfo.message)+'</p>';
      if(isTargetedOffer(x))h+='<p class="radar-invite-note">Invitation or targeted offer required. Confirm your invitation before applying.</p>';
      const archives=exactArchiveMatches(x,context.rows,context);
      if(archives.length){
        const ids=archives.map(e=>e.id),arg=v=>escape(JSON.stringify(v));
        h+='<div class="radar-exact-history"><b>Saved '+escape(productLabel(offerProduct(x)))+' history</b><small>'+escape(archives.length===1?'1 matching closed account':archives.length+' matching closed accounts · review all')+'</small><button type="button" class="ph-mini" onclick="BT360.openOfferArchive('+arg(JSON.stringify(ids))+','+arg(x.url)+','+arg(x.title)+')">View matching Archive</button></div>';
      }else if(x.match?.bank)h+='<p class="radar-area-note">Saved product identity needs review before linking an exact account.</p>';
      h+='<p class="radar-area-note">'+escape(x.geo.detail)+'</p>';
      if(monthlyFee)h+='<p class="radar-fee-line"><b>Monthly fee wording:</b> '+escape(monthlyFee)+'</p>';
      else h+='<p class="radar-fee-line">Monthly fee not verified</p>';
      if(terms.eligibility)h+='<p class="radar-term-line"><b>Customer rules:</b> '+escape(terms.eligibility.value)+'</p>';
      if(terms.fee_waiver)h+='<p class="radar-term-line"><b>Fee waiver:</b> '+escape(terms.fee_waiver.value)+'</p>';
      const termKeys=Object.keys(terms);
      if(termKeys.length){
        const body=termKeys.map(k=>'<div class="radar-term-evidence"><b>'+escape(terms[k].label)+'</b><blockquote>'+escape(terms[k].quote)+'</blockquote><a href="'+escape(terms[k].sourceUrl)+'" target="_blank" rel="noopener noreferrer">Official source ↗</a></div>').join('');
        h+=disclosure('terms:'+x.url,'Official term excerpts · '+termKeys.length,body).replace('class="mobile-disclosure"','class="mobile-disclosure radar-source-terms"');
      }
      const proof=x.geo.proof||availabilityFor(x,officialCatalog);
      if(proof?.sourceUrl){let body='';for(const q of [...(proof.rules||[]).map(r=>r.quote),...(proof.nationwideQuote?[proof.nationwideQuote]:[]),...(proof.conditions||[])])body+='<blockquote>'+escape(q)+'</blockquote>';body+='<a href="'+escape(proof.sourceUrl)+'" target="_blank" rel="noopener noreferrer">Official promotion ↗</a>';h+=disclosure('availability:'+x.url,'Official check · '+new Date(proof.checkedAt).toLocaleString(),body).replace('class="mobile-disclosure"','class="mobile-disclosure radar-official-proof"');}
      if(promo&&officialUrl(promo))h+='<a class="radar-official-link" href="'+escape(officialUrl(promo))+'" target="_blank" rel="noopener noreferrer">Official bonus terms ↗</a>';
      const sourceKey='offer-source:'+x.url;
      h+='<details class="radar-offer-original" data-radar-key="'+escape(sourceKey)+'"'+(evidenceOpen.has(sourceKey)?' open':'')+' ontoggle="btRadarEvidenceToggle('+escape(JSON.stringify(sourceKey))+',this.open,this)"><summary>Original headline &amp; sources</summary><p>'+escape(x.title)+'</p>'+(x.relatedHeadlines?.length>1?'<p>Related source listings (terms may differ):</p><ul>'+x.relatedHeadlines.slice(1).map(t=>'<li>'+escape(t)+'</li>').join('')+'</ul>':'')+(verifiedAmount===null&&x.amount!==null?'<p>* Headline amount is source-reported; verify official terms before applying.</p>':'')+'</details>';
      h+='<p class="bt362-source-line">'+escape(x.source)+' · '+escape(new Date(x.publishedAt).toLocaleDateString('en-US',{month:'short',day:'numeric'}))+'</p>';
      h+=(x.links?.length?x.links:[link]).map(l=>'<a class="radar-offer-link" href="'+escape(l.url)+'" target="_blank" rel="noopener noreferrer">Review offer · '+escape(l.source)+(x.relatedHeadlines?.length>1?' · '+escape(l.title):'')+' ↗</a>').join('')+(nested?'</section>':'</article>');
      return h;
  }
  function renderRelatedOfferCard(group,audience,context){
    const variants=group.variants;
    const bankLabel=(group.bank||'').replace(/\b\w/g,c=>c.toUpperCase()).replace(/^Us Bank$/,'U.S. Bank');
    const label=bankLabel+' · '+productLabel(offerProduct(group)),type=offerAudience(group);
    const typeLabel=audience==='all'?'<span class="bt3628-kind '+(type==='business'?'business':'personal')+'">'+(type==='business'?'Business':'Personal')+'</span>':'';
    const key='related-variants:'+group.variantKey;
    const sameGeo=variants.every(v=>v.geo.kind===variants[0].geo.kind&&v.geo.label===variants[0].geo.label);
    const ceilings=variants.some(v=>(v.reward||rankingAmount(v)).ceiling);
    const allProven=variants.every(v=>(v.reward||rankingAmount(v)).proven);
    const amount=(group.reward||rankingAmount(group)).value;
    let h='<article role="listitem" class="radar-card radar-card-compact bt362-offer-row radar-related-card radar-priority-'+group.priorityGroup+'"><div class="bt360-offer-title">'+bankLogo(group.bank||group.title,true)+'<div class="bt360-grow"><h3>'+escape(label)+'</h3>'+typeLabel+'<p>'+variants.length+' related listings · compare terms</p></div><div class="radar-reward"><strong>'+(ceilings?'Up to ':'')+'$'+amount.toLocaleString('en-US')+(allProven?'':'*')+'</strong><small>See source details</small></div></div>';
    h+='<div class="radar-card-meta"><span class="radar-geo radar-geo-'+(sameGeo?variants[0].geo.kind:'unknown')+'">'+escape(sameGeo?variants[0].geo.label:'Area varies by listing')+'</span></div>';
    h+='<p class="radar-area-note">These listings may describe the same or different promotions. Dates, scope, requirements and fees are not combined.</p>';
    h+='<ul class="radar-variant-summary">'+variants.map(v=>'<li><b>'+escape(v.source)+'</b><span>'+escape((v.match?.window||offerWindow(v,'',context.today)).message)+'</span></li>').join('')+'</ul>';
    h+='<details class="radar-variant-details" data-radar-key="'+escape(key)+'"'+(evidenceOpen.has(key)?' open':'')+' ontoggle="btRadarEvidenceToggle('+escape(JSON.stringify(key))+',this.open,this)"><summary>Compare '+variants.length+' listings and terms</summary>'+variants.map(v=>renderOfferCard(v,audience,context,true)).join('')+'</details></article>';
    return h;
  }
  window.rBankBonuses=function(){
    if(!attempted){attempted=true;setTimeout(refresh,0);}
    const audience=['all','personal','business'].includes(window.BT360?.audience)?window.BT360.audience:'all';
    const scoped=feed?offersForAudience(feed.offers,audience):[];
    const audienceCount=scoped.length;
    let h='<div class="bt362-offer-head"><div class="bt362-offer-headline"><h2>Bank offers</h2><p>'+escape(states[area]||'Location not selected')+(feed?' · '+audienceCount+' source listing'+(audienceCount===1?'':'s')+' · '+checkedAge(feed.checkedAt):' · update pending')+'</p></div><button type="button" class="ph-mini ph-save" onclick="btRefreshBankBonuses()" '+(loading?'disabled':'')+'>'+(loading?'Checking…':'Check updates')+'</button></div>'+(window.BT360?.segments()||'');
    const quickSources=window.BTQuickAddCatalog;
    quickSources?.refreshWatch?.();
    const watchReview=quickSources?.reviewQueue?.()||{ready:false,issues:[]};
    const sourceStale=!!(feed&&(!Number.isFinite(Date.parse(feed.checkedAt))||Date.now()-Date.parse(feed.checkedAt)>86400000));
    const sourceFailed=!!(feed?.sources?.some(s=>s.status!=='ok'));
    if(sourceStale||sourceFailed||error)h+='<div class="bt362-offer-stale" role="status"><span>'+escape(error||(sourceStale?'Source listings are older than one day. The app checks for new posts automatically.':'Some publisher updates are delayed; the app keeps checking automatically.'))+'</span></div>';
    // Keep upstream service problems visible but non-blocking. A manual
    // Refresh button cannot repair the official verifier, and stale receipts
    // must never receive a new verified timestamp.
    const degraded=!!officialError||officialCatalog?.status==='unavailable'||
      (!officialCatalog&&feed?.availability?.status==='unavailable');
    if(feed&&degraded)h+='<p class="bt3688-auto-status" role="status">Official verification delayed · automatic retry. Offers are still listed, but unverified terms cannot establish eligibility.</p>';

    let watchDetails='';
    if(watchReview.issues.length){
      const issueText={changed:'Page changed · recheck terms',unavailable:'Check unavailable',stale:'Check overdue'};
      const signalName={bonus_amount:'Bonus wording',monthly_fees:'Fee wording',direct_deposit:'Deposit wording',deadlines:'Deadlines',eligibility:'Eligibility',closure_rules:'Closing rules',other_terms:'Other terms'};
      watchDetails+='<details class="bt3662-source-queue"><summary>Automated source diagnostics · '+watchReview.issues.length+' unresolved</summary><div class="bt3662-source-items">';
      for(const item of watchReview.issues.slice(0,12)){
        const hints=item.kind==='changed'&&item.signals?.length?' · Possible: '+item.signals.map(k=>signalName[k]).filter(Boolean).join(', '):'';
        watchDetails+='<div class="bt3662-source-item"><div><b>'+escape(item.bank)+'</b><span>'+escape(item.role==='fees'?'Fee disclosures':'Promotion terms')+' · '+escape(issueText[item.kind]||'Review source')+escape(item.overdue?' · Watch overdue':'')+escape(hints)+'</span></div><a href="'+escape(item.url)+'" target="_blank" rel="noopener noreferrer">Official page ↗</a></div>';
      }
      watchDetails+='</div><p>Possible topic labels are automated text-difference clues, not verified changes to amounts, fees, or eligibility. Saved offer terms remain unchanged.</p></details>';
    }
    if(!feed){researchSelection=null;return h+'<p role="status">'+(loading?'Loading offers…':'Offers are unavailable.')+'</p>';}
    if(radarFocus){
      const context=trackerContext(),selected=radarFocus,scope=feed.offers.filter(o=>reviewIdentity(o,context)?.key===selected.key&&(!offerDeadline(o).date||offerDeadline(o).date>=context.today));
      const exact=prioritize(scope,context.rows,area,context,'area').sort((a,b)=>Number(b.url===selected.url&&b.title===selected.title)-Number(a.url===selected.url&&a.title===selected.title));
      h+='<section class="radar-focus-banner" aria-label="Exact offer review"><div><b>'+escape(productLabel(selected.product))+' · '+escape(selected.audience)+'</b><p>Exact source listing and other current matching offers. Eligibility is not guaranteed; known cooldowns remain visible for review.</p></div><button type="button" class="ph-mini" onclick="btRadarClearExact()">All offers</button></section>';
      if(!exact.some(o=>o.url===selected.url&&o.title===selected.title))h+='<p class="radar-area-note">The selected listing is no longer current or is outside your area. Review available alternatives.</p>';
      if(!exact.length){researchSelection=null;return h+'<p>No current matching source listings.</p>'; }
      h+=researchTools(exact,context,'all');
      h+='<div class="bt362-offer-group" role="list">'+exact.map(o=>(o.url===selected.url&&o.title===selected.title?'<div class="radar-exact-selection">Selected offer</div>':'')+renderOfferCard(o,'all',context)).join('')+'</div>';
      return h;
    }
    const proofs=feed.offers.map(o=>availabilityFor(o,officialCatalog));
    const checked=proofs.filter(p=>p&&['verified','conditional','expired'].includes(p.status)).length;
    h+='<details class="bt362-about-sources"'+(sourceExpanded?' open':'')+'><summary>About sources</summary><div class="bt362-about-body"><p>'+checked+' of '+feed.offers.length+' posts have current official scope evidence'+(officialCatalog?.status==='pending'?' · checking…':'')+'. Checks run hourly and evidence expires after 24 hours. Verify your own eligibility before applying.</p><p>Priority checks submit public offer links only, never private tracker records.</p>';
    if(feed.sources.length)h+='<div class="radar-sources">'+feed.sources.map(s=>'<p>'+escape(s.name)+' · '+(s.status==='ok'?'Checked':'Update unavailable')+(s.checkedAt?' '+escape(new Date(s.checkedAt).toLocaleString()):' · no successful check yet')+'</p>').join('')+'</div>';
    if(officialError)h+='<p>'+escape(officialError)+'</p>';
    if(watchDetails)h+=watchDetails;
    if(!watchReview.ready)h+='<p>Official promotion and fee monitoring is awaiting its first completed check.</p>';
    else if(watchReview.complete===false)h+='<p>Source monitoring is incomplete for some reviewed banks. Missing official checks are flagged for review.</p>';
    h+='</div></details>';
    h+='<input id="radar-search" class="sinput bt362-search" aria-label="Search banks and offers" placeholder="Search bank bonuses…" value="'+escape(query)+'" oninput="btRadarSearch(this.value,this.selectionStart)">';
    h+='<div class="bt360-offer-pills" role="group" aria-label="Offer types">'+[['all','All'],['checking','Checking'],['savings','Savings'],['money-market','Money market'],['combined','Combined'],['certificate','CD'],['business','Business'],['near','Near me']].map(([v,label])=>'<button type="button" aria-pressed="'+(categoryFilter===v)+'" class="'+(categoryFilter===v?'active':'')+'" onclick="btRadarOfferPill(\''+v+'\')">'+label+'</button>').join('')+'</div>';
    h+='<details class="bt362-offer-filter-disclosure"'+(filtersExpanded?' open':'')+'><summary>Offer filters</summary><section class="radar-filters radar-personal-filters" aria-label="Offer preferences"><div class="radar-filter-grid"><div><label for="radar-area">Your area</label><select id="radar-area" onchange="btRadarArea(this.value)"><option value=""'+(!area?' selected':'')+'>Choose a state</option>'+Object.entries(states).map(([code,name])=>'<option value="'+code+'"'+(area===code?' selected':'')+'>'+name+'</option>').join('')+'</select></div><div><label for="radar-availability">Availability</label><select id="radar-availability" onchange="btRadarAvailability(this.value)">'+[['all','All bank offers'],['nationwide','Reported nationwide'],['regional','Reported regional'],['unknown','Availability unclear']].map(([v,l])=>'<option value="'+v+'"'+(availabilityFilter===v?' selected':'')+'>'+l+'</option>').join('')+'</select></div></div><div class="radar-priority-tabs" role="group" aria-label="Offer priority">'+[['area','For you'],['listed','Area listed only'],['tracker','Churn matches'],['all','All states']].map(([v,l])=>'<button type="button" aria-pressed="'+(priorityFilter===v)+'" onclick="btRadarPriority(\''+v+'\')">'+l+'</button>').join('')+'</div><div class="radar-filter-grid radar-advanced-grid">'+
      '<div>'+selectFilter('radar-amount','Reward (reported or official)',amountFilter,[['all','Any amount'],['300','$300+'],['500','$500+'],['1000','$1,000+'],['unknown','Amount unconfirmed']],'amount')+'</div>'+
      '<div>'+selectFilter('radar-evidence-filter','Official excerpts',evidenceFilter,[['all','Any status'],['present','Current excerpts'],['missing','Missing excerpts'],['queued','Awaiting check'],['stale','Expired excerpts'],['changed','Recently changed']],'evidence')+'</div>'+
      '<div>'+selectFilter('radar-fee-filter','Monthly fee evidence',feeFilter,[['all','Any status'],['present','Excerpt found'],['missing','Not found'],['none','Official $0 wording']],'fees')+'</div>'+
      '<div>'+selectFilter('radar-activity-filter','Qualifying activity evidence',activityFilter,[['all','Any status'],['present','Excerpt found'],['missing','Not found'],['no-dd','Official no-DD wording']],'activity')+'</div></div><p>For you hides offers reported or verified outside your state. Area listed only also hides offers with unclear state scope. Neither confirms membership, personal eligibility or an open offer. U.S. listings only; all states widens search, not eligibility.</p></section></details>';
    const context=trackerContext();
    context.activeRows=context.rows.slice();
    if(window.BT360)context.rows=context.rows.filter(e=>window.BT360.scope(e));
    const upcoming=context.rows.filter(e=>e.closed&&!context.nonrepeat(e)&&context.ready(e)).sort((a,b)=>context.ready(a).localeCompare(context.ready(b)));
    const names=[...new Set(upcoming.map(e=>e.bank))].slice(0,3);
    if(names.length)h+='<div class="radar-quick radar-churn-shortcuts" aria-label="Your churn list">'+names.map(name=>'<button type="button" class="ph-mini" onclick="btRadarSearch('+escape(JSON.stringify(context.family(name)))+')">'+escape(name)+'</button>').join('')+'<button type="button" class="ph-mini" onclick="btRadarSearch(\'\')">All banks</button></div>';
    else h+='<div class="radar-quick"><button type="button" class="ph-mini" onclick="btRadarSearch(\'\')">All banks</button></div>';
    if(!feed.offers.length){researchSelection=null;return h+'<p>No bank offers available.</p>';}
    let matches=filtered(scoped,query,availabilityFilter,{evidence:evidenceFilter,fees:feeFilter,activity:activityFilter,amount:amountFilter});
    matches=matches.filter(offer=>matchesCategory(offer,categoryFilter));

    const ranked=prioritize(matches,context.rows,area,context,'all');
    const hiddenOutside=ranked.filter(o=>o.geo.kind==='outside').length;
    const hiddenUnknown=ranked.filter(o=>o.geo.kind==='unknown').length;
    const scopedRanked=ranked.filter(o=>scopeMatches(o,priorityFilter)&&(categoryFilter!=='near'||scopeMatches(o,'listed')));
    const result=presentationReviewResults(scopedRanked,reviewFilter,context.today,hideChurnBlockers);
    const visible=result.visible;
    h+=researchTools(reviewFilter==='all'&&priorityFilter==='area'?visible.filter(o=>o.activeOverlap?.kind!=='same-product'):visible,context,audience);
    h+='<section class="radar-churn-filter" aria-label="Personal churn filter"><div><b>Hide known churn blockers</b><p>Only clear matching restrictions. Uncertain or changed offers stay visible.</p></div><button type="button" class="ph-mini" aria-label="Hide known churn blockers" aria-pressed="'+hideChurnBlockers+'" onclick="btRadarToggleChurnBlockers()">'+(hideChurnBlockers?'On':'Off')+'</button></section>';
    if(hideChurnBlockers&&result.blockedCount&&!['blocked','cooldown'].includes(reviewFilter))h+='<p class="radar-scope-info">'+result.blockedCount+' source listing'+(result.blockedCount===1?'':'s')+' hidden by tracker restrictions. <button type="button" class="ph-mini" onclick="btRadarReviewFilter(\'blocked\')">See blocked offers</button></p>';
    h+='<div class="radar-overview" role="group" aria-label="Offer review shortcuts">'+reviewChoices.map(([id,label])=>'<button type="button" aria-label="'+label+'" aria-pressed="'+(reviewFilter===id)+'" onclick="btRadarReviewFilter(\''+id+'\')"><strong>'+result.counts[id]+'</strong><span>'+label+'</span></button>').join('')+'</div><p class="radar-overview-note">Ends soon = reported or official deadline within 7 days. Review now means your tracker date is reached, not bank approval. Cooldown and Blocked always show their matches.</p>';
    if((priorityFilter!=='all'||categoryFilter==='near')&&hiddenOutside)h+='<p class="radar-scope-info">'+hiddenOutside+' out-of-state source listing'+(hiddenOutside===1?'':'s')+' hidden for '+escape(states[area]||'your area')+'. <button type="button" class="ph-mini" onclick="btRadarPriority(\'all\')">Show all states</button></p>';
    if(priorityFilter==='area'&&categoryFilter!=='near'&&hiddenUnknown)h+='<p class="radar-scope-info">'+hiddenUnknown+' listing'+(hiddenUnknown===1?' has':'s have')+' unverified area availability. <button type="button" class="ph-mini" onclick="btRadarPriority(\'listed\')">Hide unclear areas</button></p>';
    if((priorityFilter==='listed'||categoryFilter==='near')&&hiddenUnknown)h+='<p class="radar-scope-info">'+hiddenUnknown+' listing'+(hiddenUnknown===1?'':'s')+' with unclear state scope hidden. <button type="button" class="ph-mini" onclick="btRadarPriority(\'area\')">Show unverified</button></p>';
    h+='<div class="radar-count">'+visible.length+' matching offer groups · '+escape(audience==='all'?'Personal + Business':audience)+' view · '+feed.offers.length+' source posts checked <button type="button" class="bt362-filter-jump" onclick="btRadarOpenFilters()">Filters</button></div>';
    if(!visible.length)h+='<p>No offers match these filters. Adjust your search or filters.</p><button type="button" class="ph-mini" onclick="btRadarResetReview();btRadarSearch(\'\')">Clear offer filters</button>';
    const groupLabels={best:'Top matches · highest bonus first',next:'Tracker cooldown pending',explore:'More bonuses · eligibility unverified',review:'Requirements need review',pursuing:'Already pursuing · same product',outside:'Outside your selected area'};
    let lastGroup='';
    const counts={};visible.forEach(offer=>{counts[offer.priorityGroup]=(counts[offer.priorityGroup]||0)+1});
    visible.forEach(x=>{
      if(x.priorityGroup!==lastGroup){
        if(lastGroup)h+='</div>';
        lastGroup=x.priorityGroup;
        h+='<div class="bt362-group-title"><h2 class="radar-group-heading">'+groupLabels[lastGroup]+'</h2><span>'+counts[lastGroup]+'</span></div>'+(lastGroup==='best'?'<p class="bt362-group-note">Current promotion reward, qualification, fees and state coverage checked. Personal eligibility still needs confirmation.</p>':lastGroup==='next'?'<p class="bt362-group-note">Your tracker review date is still in the future. This is not a new offer approval.</p>':lastGroup==='explore'?'<p class="bt362-group-note">Source-reported amounts and availability are not yet enough to confirm eligibility.</p>':lastGroup==='pursuing'?'<p class="bt362-group-note">An open saved account matches the same audience and product. Check current customer restrictions; separate products and business offers are ranked independently.</p>':'');
        h+='<div class="bt362-offer-group" role="list">';
      }
      h+=x.variants?.length>1?renderRelatedOfferCard(x,audience,context):renderOfferCard(x,audience,context);
    });
    if(lastGroup)h+='</div>';
    return h;
  };
  window.BTBankBonusFeed={activeBankOverlap,searchMatches,noMonthlyFee,noDirectDeposit,buildResearchBrief,offerTerms,publicCatalogUrl:PUBLIC_CATALOG_URL,publicChurnPolicyUrl:'https://load66.github.io/bonus-tracker/data/current-churn-policies.json',verifiedCurrentPolicy,verifiedReviewNotice,currentPolicyNotices,currentPolicyDate,applyCurrentPolicyCatalog,validate:valid,group:grouped,collapseDisplayOffers,groupDisplayVariants,presentationReviewResults,filter:filtered,offerAudience,offerProduct,entryProduct,productLabel,offerDeadline,offerWindow,freshClocks,exactArchiveMatches,offerReviewCandidates,urgentOfferWindows,upcomingOfferWindow,offersForAudience,matchesCategory,checkedAge,evidence:evidenceFor,amount:amountFor,rankingAmount,completeOfferProof,unresolvedOfficialSource,offerFit,geography,match:trackerMatch,prioritize,reviewResults,availability:availabilityFor,priorityIdentifiers,automaticChurnMatches,ensureAutomaticChurnScan};
  setTimeout(ensureAutomaticChurnScan,1300);
  // While the tab stays open, refresh the published snapshot without re-entering anything.
  let reviewDay=typeof td==='function'?td():'';
  function refreshVisibleReviewDay(){
    if(typeof tab==='undefined'||!['tracker','archive','bonuses'].includes(tab)||document.hidden)return;
    const day=typeof td==='function'?td():'';
    if(day!==reviewDay&&!modal&&!expanded&&document.activeElement?.tagName!=='INPUT'){reviewDay=day;R();}
    ensureAutomaticChurnScan();
  }
  document.addEventListener?.('visibilitychange',refreshVisibleReviewDay);
  const dayPoll=setInterval(refreshVisibleReviewDay,60000);dayPoll?.unref?.();
  const officialPoll=setInterval(()=>{if(typeof tab!=='undefined'&&tab==='bonuses')refreshOfficial();},60000);
  if(officialPoll&&typeof officialPoll.unref==='function')officialPoll.unref();
  const poll=setInterval(()=>{if(typeof tab!=='undefined'&&tab==='bonuses')refresh();else if(typeof tab!=='undefined'&&['tracker','archive'].includes(tab))ensureAutomaticChurnScan();},15*60*1000);
  if(poll&&typeof poll.unref==='function')poll.unref();
})();
