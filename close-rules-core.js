/* Bonus Tracker Close Rules Core v3.4.13 — single source of truth for T&C close timing. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.BTCloseRules=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const VERSION='3.8.31';
  const FIXED_TYPES=new Set(['explicit-clawback','minimum-open','manual-fixed']);
  const AUTO_CLOSE_TIMER_RE=/(?:close check after payout|close hold|early-close safety|safe to close)/i;
  const clean=v=>String(v??'').replace(/\s+/g,' ').trim();
  const sentences=v=>String(v||'').replace(/\r/g,'\n').split(/(?<=[.!?])\s+|\n+|;/).map(clean).filter(Boolean);
  const validDate=iso=>typeof iso==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(iso)&&!Number.isNaN(new Date(iso+'T00:00:00Z').getTime())&&new Date(iso+'T00:00:00Z').toISOString().slice(0,10)===iso;
  const isoAddDays=(iso,n)=>{if(!validDate(iso))return'';const d=new Date(iso+'T00:00:00Z');if(Number.isNaN(d.getTime()))return'';d.setUTCDate(d.getUTCDate()+Number(n||0));return d.toISOString().slice(0,10)};
  const isoDiff=(a,b)=>{if(!validDate(a)||!validDate(b))return null;const x=new Date(a+'T00:00:00Z'),y=new Date(b+'T00:00:00Z');if(Number.isNaN(x.getTime())||Number.isNaN(y.getTime()))return null;return Math.floor((y-x)/86400000)};

  function normalizeType(v){
    const s=String(v||'').toLowerCase().replace(/[^a-z-]/g,'').trim();
    if(['explicit-clawback','clawback'].includes(s))return'explicit-clawback';
    if(['minimum-open','minimumopen','fixed-hold','fixedhold'].includes(s))return'minimum-open';
    if(['manual-fixed','manualfixed'].includes(s))return'manual-fixed';
    if(['payout-only','payoutonly','until-payout','untilpayout'].includes(s))return'payout-only';
    if(['review','manual-review','manualreview'].includes(s))return'review';
    return'none';
  }
  function sourceIsManual(e){
    const fs=e?.fieldSources||{};
    return /manual/i.test(String(e?.closeRuleSource||''))||[fs.closeFeeCountdownDays,fs.minHoldDays,fs.closeRuleText].some(x=>/manual/i.test(String(x?.kind||x?.sourceKind||'')));
  }
  function isLookback(v){
    const s=String(v||'');
    return /(?:not eligible|ineligible|offer (?:is )?not available|eligibility|previously|prior|past|existing)[^.]{0,150}(?:closed?|closing)|(?:closed?|closing)[^.]{0,100}(?:within the (?:past|previous)|during the (?:past|previous)|last \d|previous \d)/i.test(s)
      && !/(?:deduct|reverse|reclaim|clawback|forfeit|early termination fee|early close fee|must remain open|keep[^.]{0,45}open|maintain[^.]{0,45}open)/i.test(s);
  }
  const numberWords={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,eighteen:18,twenty:20,'twenty-four':24,thirty:30,sixty:60,ninety:90,thirtieth:30,sixtieth:60,ninetieth:90,'one hundred eighty':180};
  const duration=String.raw`(?:\d{1,3}|one hundred eighty|twenty-four|thirtieth|sixtieth|ninetieth|`+Object.keys(numberWords).join('|')+String.raw`)\s*(?:\(\s*\d{1,3}\s*\))?\s*(?:calendar\s*)?(?:days?|months?)\b`;
  const closePatterns=[
    new RegExp(String.raw`(?:closed?|closing|close|terminate|terminated|termination)[^.]{0,150}?(?:within|before|less\s+than|during\s+the\s+first)\s*(?:the\s+)?(${duration})`,'i'),
    new RegExp(String.raw`(?:remain|stay|keep|maintain)[^.]{0,80}?open[^.]{0,120}?(?:for|through|until)\s*(?:at least\s+|a minimum of\s+)?(${duration})`,'i'),
    new RegExp(String.raw`(${duration})[^.]{0,120}?(?:from|after)\s+(?:account\s+opening|opened\s+date|opening\s+date)[^.]{0,120}?(?:close|closed|fee|penalty|forfeit)`,'i')
  ];
  function parseDuration(text){
    const m=clean(text).toLowerCase().match(/^(\d+|[a-z]+(?:[ -][a-z]+)*?)\s*(?:\(\s*(\d+)\s*\))?\s*(?:calendar\s*)?(days?|months?)$/);
    if(!m)return null;
    const value=Number(m[1])||numberWords[m[1]], unit=m[3].startsWith('month')?'calendar-months':'calendar-days';
    if((m[2]&&Number(m[2])!==value)||!Number.isInteger(value)||value<1||value>(unit==='calendar-months'?24:730))return null;
    return {value,unit};
  }
  function closeDuration(text){
    for(const pattern of closePatterns){const m=String(text||'').match(pattern);if(m)return parseDuration(m[1]);}
    return null;
  }
  function durationDays(v){
    const d=parseDuration(clean(v).match(new RegExp(duration,'i'))?.[0]);
    return d?.unit==='calendar-days'?d.value:0;
  }
  function addCalendarMonths(iso,months){
    if(!validDate(iso))return '';
    const d=new Date(iso+'T00:00:00Z'),day=d.getUTCDate();
    d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+months);
    const last=new Date(d);last.setUTCMonth(last.getUTCMonth()+1,0);
    d.setUTCDate(Math.min(day,last.getUTCDate()));
    return d.toISOString().slice(0,10);
  }
  function hasMonthlyFeeWording(v){
    return /(?:monthly|per month|each month)[^.]{0,70}(?:fee|charge)|(?:monthly service fee|monthly maintenance fee|monthly account fee)/i.test(String(v||''));
  }
  function explicitRuleText(eOrText){
    const text=typeof eOrText==='string'?eOrText:String([eOrText?.closeRuleText,eOrText?.closeRuleSourceSentence].filter(Boolean).join(' '));
    return sentences(text).find(s=>!isLookback(s)&&closePatterns.some(re=>re.test(s))&&!( /\b(?:fee|penalty|charge)\b/i.test(s)&&!/(?:bonus|reward|clawback|forfeit|repay|remain open|keep[^.]{0,50}open|maintain[^.]{0,50}open)/i.test(s))&&!(/\b(?:avoid|waive|waived)\b.{0,85}\b(?:fee|charge)\b/i.test(s)&&!/\b(?:bonus|reward|clawback|forfeit|repay)\b/i.test(s)))||'';
  }
  function payoutText(v){
    return sentences(v).find(s=>/(?:remain[^.]{0,35}open|stay[^.]{0,35}open|keep[^.]{0,45}open|good standing|unrestricted)[^.]{0,140}(?:until|through)[^.]{0,100}(?:bonus|reward|payout|payment|credit|deposit)|(?:account[^.]{0,40})?must[^.]{0,50}(?:remain|stay|keep)[^.]{0,35}open[^.]{0,120}(?:bonus|deposit|payout)|(?:bonus|reward|payout|payment|credit)[^.]{0,90}(?:post|posts|posted|paid|credited|received)/i.test(s))||'';
  }
  function basisForText(text){
    if(/(?:from|after|of|following)\s+(?:the\s+date\s+of\s+)?(?:account\s+opening|opening\s+(?:the|your)\s+account|opening\s+date)\b/i.test(text))return'opened';
    if(/after[^.]{0,80}(?:bonus|reward|payout|payment)|(?:bonus|reward|payout|payment)[^.]{0,100}(?:posted|received|paid|deposit)|(?:deposit|credit)[^.]{0,40}(?:the\s+)?bonus/i.test(text))return'bonus';
    if(/after[^.]{0,80}(?:requirement|qualification)|(?:requirement|qualification)[^.]{0,80}(?:met|completed|satisfied)/i.test(text))return'reqmet';
    return'opened';
  }
  function isChaseBiz(e){
    const bank=clean(e?.bank).toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
    const identity=clean([bank,e?.accountType,e?.acct,e?.accountName,e?.productName,e?.analysis?.acct].filter(Boolean).join(' ')).toLowerCase();
    const detail=clean([e?.analyzedTC,e?.completeBonusText,e?.eligibilityText,e?.notes,e?.raw,e?.normalizedRaw].filter(Boolean).join(' ')).toLowerCase();
    if(!/\b(?:jpmorgan\s+)?chase\b/.test(identity+' '+detail))return false;
    if(/\b(?:total checking|secure banking|first checking|private client checking|platinum business|performance business)\b/.test(identity))return false;
    return /\b(?:chase biz|chase business|business complete|business checking)\b/.test(identity+' '+detail);
  }
  function typeForEntry(e){
    if(!e)return'none';
    const saved=normalizeType(e.closeRestrictionType||e.analysis?.closeRestrictionType);
    if(saved==='payout-only')return saved;
    if(saved==='review'){
      const wording=String([e.closeRuleText,e.closeRuleSourceSentence].filter(Boolean).join(' '));
      // Old fee-only manual reviews are retired. An independent unresolved
      // retention/bonus restriction must still block automatic close advice.
      if(!/\b(?:fee|charge|penalty)\b/i.test(wording)
        ||/\b(?:bonus|reward|clawback|forfeit|repay|hold|retention|remain open|keep[^.]{0,35}open)\b/i.test(wording))
        return saved;
    }
    const n=parseInt(e.minHoldDays||e.closeFeeCountdownDays||0,10)||0;
    const proof=explicitRuleText(e);
    const oldFeeTimer=/Early Closure Fee timer/i.test(String(e.fieldSources?.closeRuleText?.source||e.fieldSources?.closeFeeCountdownDays?.source||''));
    // Manual retention rules remain; the former fee-only timer does not.
    if(n>0&&sourceIsManual(e)&&!oldFeeTimer)return'manual-fixed';
    if(oldFeeTimer)return payoutText([e.closeRuleText,e.analyzedTC,e.completeBonusText].filter(Boolean).join(' '))?'payout-only':'none';
    if(proof&&!e.financialRules&&closePatterns.some(re=>/months?$/i.test(proof.match(re)?.[1]||''))&&!closeDuration(proof))return'review';
    if(proof&&(n>0||(!e.financialRules&&closeDuration(proof)?.unit==='calendar-months')))return /deduct|reverse|reclaim|clawback|forfeit/i.test(proof)?'explicit-clawback':'minimum-open';
    const p=payoutText([e.closeRuleText,e.earlyTerminationFeeText,e.analyzedTC,e.completeBonusText].filter(Boolean).join(' '));
    return p?'payout-only':'none';
  }
  function isFixed(e){return FIXED_TYPES.has(typeForEntry(e))}
  function calendarMonths(e){
    if(!e||e.financialRules||sourceIsManual(e)||!isFixed(e))return 0;
    const d=closeDuration(explicitRuleText(e));
    return d?.unit==='calendar-months'?d.value:0;
  }
  function ruleDays(e){
    if(calendarMonths(e)){const h=calendarHoldInfo(e);return h?(isoDiff(baseDate(e),h.holdUntil)||0):0;}
    const n=parseInt(e?.minHoldDays||e?.closeFeeCountdownDays||0,10)||0;
    return isFixed(e)&&n>0&&n<=730?n:0;
  }
  function basisFor(e){
    const proof=explicitRuleText(e);
    if(calendarMonths(e)){
      const anchor=proof.match(/\bmonths?\s+(?:after|from|of|following)\s+([^,.]+?)(?:[,.]|$)/i)?.[1];
      if(anchor&&!/\b(?:open(?:ed|ing)?|bonus|payout|payment|reward|requirements?)\b/i.test(anchor))return 'review';
      return basisForText(proof);
    }
    return String(e?.closeRuleBasis||basisForText(e?.closeRuleText||'')||'opened');
  }
  function baseDate(e){const b=basisFor(e),value=b==='bonus'?e?.bonusRecd:b==='reqmet'?e?.reqMet:b==='opened'?e?.opened:'';return validDate(value)?value:''}
  function bufferDays(e){return Math.max(0,parseInt(e?.closeBufferDays,10)||0)}
  function calendarHoldInfo(e){
    const months=calendarMonths(e);
    if(!months)return null;
    const holdUntil=addCalendarMonths(baseDate(e),months),buffer=bufferDays(e);
    if(!holdUntil)return null;
    return {holdUntil,reviewOn:isoAddDays(holdUntil,buffer),basis:basisFor(e),months,bufferDays:buffer,bonusReceived:!!e.bonusRecd};
  }
  function rawSafeDate(e){
    if(typeForEntry(e)==='review')return null;
    if(calendarMonths(e))return calendarHoldInfo(e)?.holdUntil||null;
    const d=ruleDays(e);
    return d?(baseDate(e)?isoAddDays(baseDate(e),d):null):(validDate(e?.bonusRecd)?e.bonusRecd:null);
  }
  function safeCloseDate(e){
    if(calendarMonths(e))return calendarHoldInfo(e)?.reviewOn||null;
    const raw=rawSafeDate(e);
    return raw&&ruleDays(e)>0?isoAddDays(raw,bufferDays(e)):raw;
  }
  function daysUntilSafe(e,today){const s=safeCloseDate(e),t=today||new Date().toISOString().slice(0,10);if(!s)return null;const d=isoDiff(t,s);return d===null?null:Math.max(0,d)}
  function isInBuffer(e,today){if(!e?.opened||ruleDays(e)<=0||e.closed)return false;const raw=rawSafeDate(e),safe=safeCloseDate(e),t=today||new Date().toISOString().slice(0,10);if(!raw||!safe)return false;return isoDiff(t,raw)<=0&&isoDiff(t,safe)>0}
  function sourceSentence(e){return clean(e?.closeRuleSourceSentence||explicitRuleText(e)||payoutText([e?.closeRuleText,e?.analyzedTC,e?.completeBonusText].filter(Boolean).join(' '))||e?.closeRuleText||'')}

  function sanitizeEntry(e){
    if(!e||typeof e!=='object')return e;
    const x=e;
    // Structured closure rules are validated separately; legacy text repair must not rewrite their basis or type.
    if(x.financialRules)return x;
    let type=typeForEntry(x);
    const proof=explicitRuleText(x);
    let n=parseInt(x.minHoldDays||x.closeFeeCountdownDays||0,10)||0;
    const stale=/day 91|do not close within 90 days|safer future chase business offer eligibility|90 days from (?:requirement|bonus)/i.test(String(x.closeRuleText||''))||x.profileRuleOverride==='chase-business-day91'||x.closeRuleSource==='verified-bank-rule';
    if(isChaseBiz(x)){x.fundedDays=parseInt(x.fundedDays,10)||30;x.holdDays=parseInt(x.holdDays,10)||60;if(stale&&!proof)type=payoutText([x.closeRuleText,x.analyzedTC,x.completeBonusText].filter(Boolean).join(' '))?'payout-only':'none'}
    const months=calendarMonths(x);
    // Keep previously saved values intact; the displayed date uses the preserved source wording.
    if(months)return x;
    const fixed=FIXED_TYPES.has(type)&&n>0&&n<=730&&(sourceIsManual(x)||!!proof);
    if(type==='review'&&proof&&closePatterns.some(re=>/months?$/i.test(proof.match(re)?.[1]||'')))return x;
    if(!fixed){
      n=0;x.minHoldDays=0;x.closeFeeCountdownDays='';x.closeRuleBasis='bonus';x.closeBufferDays=0;
      if(type!=='payout-only'&&type!=='review')type=payoutText([x.closeRuleText,x.analyzedTC,x.completeBonusText].filter(Boolean).join(' '))?'payout-only':'none';
      if(stale)x.closeRuleText=type==='payout-only'?'Keep the account open and unrestricted until the bonus posts.':'';
      x.closeRuleSource=x.closeRuleSource==='verified-bank-rule'?'current-tc-only':(x.closeRuleSource||'current-tc-only');
      x.profileRuleOverride='';
      x.customTimers=(Array.isArray(x.customTimers)?x.customTimers:[]).filter(t=>!AUTO_CLOSE_TIMER_RE.test(String(t?.text||'')));
    }else{
      x.minHoldDays=n;x.closeFeeCountdownDays=String(n);x.closeRuleText=proof||x.closeRuleText||'';x.closeRuleBasis=x.closeRuleBasis||basisForText(x.closeRuleText);x.closeBufferDays=Number.isFinite(parseInt(x.closeBufferDays,10))&&parseInt(x.closeBufferDays,10)>=0?parseInt(x.closeBufferDays,10):5;
    }
    x.closeRestrictionType=type;
    x.closeRuleSourceSentence=proof||payoutText([x.closeRuleText,x.analyzedTC,x.completeBonusText].filter(Boolean).join(' '))||x.closeRuleSourceSentence||'';
    if(x.analysis&&typeof x.analysis==='object'){
      x.analysis.closeRestrictionType=type;x.analysis.closeRuleDays=fixed?n:0;x.analysis.minHoldDays=fixed?n:0;x.analysis.closeRuleBasis=x.closeRuleBasis;x.analysis.closeBufferDays=x.closeBufferDays;x.analysis.closeRuleText=x.closeRuleText||'';x.analysis.closeRuleSourceSentence=x.closeRuleSourceSentence||'';
    }
    return x;
  }

  function analyzeText(raw){
    const proof=explicitRuleText(raw),payout=payoutText(raw);
    if(proof){
      const period=closeDuration(proof);
      const days=period?.unit==='calendar-days'?period.value:0;
      return{basis:basisForText(proof),days,months:period?.unit==='calendar-months'?period.value:0,text:proof,sourceSentence:proof,confidence:'high',type:/deduct|reverse|reclaim|clawback|forfeit/i.test(proof)?'explicit-clawback':'minimum-open'};
    }
    return{basis:'bonus',days:0,text:payout||'',sourceSentence:payout||'',confidence:payout?'high':'low',type:payout?'payout-only':'none'};
  }
  function sanitizeAnalysis(r,raw){
    if(!r)return r;
    const cr=analyzeText(raw||r.raw||r.normalizedRaw||'');
    r.closeRuleDays=cr.days;r.minHoldDays=cr.days;r.closeRuleBasis=cr.basis;r.closeRuleMonths=cr.months||0;r.closeBufferDays=(cr.days||cr.months)?(Number.isFinite(parseInt(r.closeBufferDays,10))?parseInt(r.closeBufferDays,10):5):0;
    r.closeRuleText=cr.text;r.closeRuleSourceSentence=cr.sourceSentence;r.closeRuleConfidence=cr.confidence;r.closeRestrictionType=cr.type;
    r.suggestedTimers=(Array.isArray(r.suggestedTimers)?r.suggestedTimers:[]).filter(t=>!AUTO_CLOSE_TIMER_RE.test(String(t?.text||'')));
    r.actionPlan=String(r.actionPlan||'').split('\n').filter(line=>!/close safety|close check after payout/i.test(line)).join('\n');
    r.reviewFlags=(Array.isArray(r.reviewFlags)?r.reviewFlags:[]).filter(x=>!(cr.type==='payout-only'&&/close rule wording needs manual review/i.test(String(x))));
    if(cr.sourceSentence){
      r.fieldSources=r.fieldSources||{};
      r.fieldSources['Early close / payout risk']={field:'Early close / payout risk',value:cr.text,source:cr.sourceSentence,confidence:cr.confidence,kind:'extracted'};
      r.sourceSnippets=Array.isArray(r.sourceSnippets)?r.sourceSnippets:[];
      const i=r.sourceSnippets.findIndex(x=>x?.field==='Early close / payout risk');
      const row=r.fieldSources['Early close / payout risk'];if(i>=0)r.sourceSnippets[i]=row;else r.sourceSnippets.push(row);
    }
    r.closeRuleGuardVersion=VERSION;
    return r;
  }

  function runSelfTests(){
    const results=[];const test=(name,fn)=>{try{const ok=!!fn();results.push({name,ok,detail:ok?'pass':'failed'})}catch(err){results.push({name,ok:false,detail:err?.message||String(err)})}};
    const chase={bank:'Chase Biz',accountType:'business',opened:'2026-05-07',bonusRecd:'2026-07-14',reqMet:'2026-05-29',minHoldDays:90,closeFeeCountdownDays:'90',closeRuleBasis:'bonus',closeBufferDays:5,closeRuleText:'Keep the account open until the bonus posts.',closeRestrictionType:'payout-only',monthlyFeeYNText:'$15 monthly fee'};
    test('Chase stale countdown clears',()=>{const x=sanitizeEntry({...chase});return x.minHoldDays===0&&ruleDays(x)===0&&safeCloseDate(x)==='2026-07-14'});
    test('Eligibility lookback ignored',()=>{const x=sanitizeEntry({bank:'Example',opened:'2026-01-01',bonusRecd:'2026-02-01',minHoldDays:90,closeRuleText:'Not eligible if an account was closed within the previous 90 days.'});return ruleDays(x)===0&&safeCloseDate(x)==='2026-02-01'});
    test('Fee-only closing window no longer creates a hold',()=>{const x=sanitizeEntry({bank:'Example',opened:'2026-01-01',bonusRecd:'2026-02-01',minHoldDays:90,closeRuleText:'A $25 fee applies if the account is closed within 90 days of opening.'});return ruleDays(x)===0&&safeCloseDate(x)==='2026-02-01'});
    test('Requirement window is not close hold',()=>{const r=analyzeText('Complete 5 qualifying transactions within 90 days. Bonus paid within 15 days after requirements are met. Keep the account open until the bonus posts.');return r.days===0&&r.type==='payout-only'});
    test('Termination service fee does not masquerade as bonus clawback',()=>{const r=analyzeText('If you terminate the account before the ninetieth calendar day following account opening, a $25 charge will be deducted.');return r.days===0&&r.type==='none'&&r.earlyCloseFee===undefined});
    test('Documented bonus-forfeiture hold remains enforceable',()=>{const r=analyzeText('If the account is closed within 90 days of opening, the bonus will be reclaimed.');return r.days===90&&r.type==='explicit-clawback'});
    test('Manual close timer remains authoritative',()=>{const x=sanitizeEntry({bank:'Example',opened:'2026-01-01',bonusRecd:'2026-02-01',minHoldDays:180,closeFeeCountdownDays:'180',closeRestrictionType:'manual-fixed',closeRuleSource:'manual',closeRuleBasis:'opened',closeBufferDays:5,closeRuleText:'Manual early-close hold: keep the account open for 6 months.'});return ruleDays(x)===180&&safeCloseDate(x)==='2026-07-05'});
    test('Payout-only source sentence retained',()=>{const x=sanitizeEntry({bank:'Example',bonusRecd:'2026-02-01',closeRuleText:'Keep the account open until the bonus posts.'});return x.closeRuleSourceSentence==='Keep the account open until the bonus posts.'});
    test('Payout attempt wording recognized',()=>{const r=analyzeText('Your new account must stay open through the time we attempt to deposit the bonus.');return r.type==='payout-only'&&r.basis==='bonus'&&r.days===0});
    const passed=results.filter(x=>x.ok).length;return{version:VERSION,passed,total:results.length,ok:passed===results.length,results};
  }

  return{VERSION,validDate,FIXED_TYPES,AUTO_CLOSE_TIMER_RE,clean,sentences,normalizeType,isLookback,durationDays,calendarMonths,calendarHoldInfo,hasMonthlyFeeWording,explicitRuleText,payoutText,basisForText,isChaseBiz,typeForEntry,isFixed,ruleDays,basisFor,baseDate,rawSafeDate,safeCloseDate,daysUntilSafe,isInBuffer,sourceSentence,sanitizeEntry,analyzeText,sanitizeAnalysis,runSelfTests};
});
