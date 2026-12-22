/* Federal and Missouri ordinary-income estimates. Federal tax years 2025–2027; MO 2025–2026.
 * Sources: IRS Rev. Proc. 2025-32 (2026), 2026-35 (2027); Missouri MO-1040 2025/2026 instructions.
 * This is not a Form 1040 liability engine. Never infer personal tax facts.
 */
(function(root){
 'use strict';
 const RATES=[0.10,0.12,0.22,0.24,0.32,0.35,0.37];
 const YEARS=Object.freeze({
  2025:{standard:{single:15750,mfj:31500,mfs:15750,hoh:23625},
    limits:{single:[11925,48475,103350,197300,250525,626350],mfj:[23850,96950,206700,394600,501050,751600],mfs:[11925,48475,103350,197300,250525,375800],hoh:[17000,64850,103350,197300,250500,626350]}},
  2026:{standard:{single:16100,mfj:32200,mfs:16100,hoh:24150},
    limits:{single:[12400,50400,105700,201775,256225,640600],mfj:[24800,100800,211400,403550,512450,768700],mfs:[12400,50400,105700,201775,256225,384350],hoh:[17700,67450,105700,201750,256200,640600]}},
  2027:{standard:{single:16600,mfj:33200,mfs:16600,hoh:24925},
    limits:{single:[12800,52025,109125,208325,264550,661375],mfj:[25600,104050,218250,416650,529100,793650],mfs:[12800,52025,109125,208325,264550,396825],hoh:[18250,69650,109100,208300,264550,661350]}}
 });
 const STATUS=Object.freeze({single:'Single',mfj:'Married filing jointly',mfs:'Married filing separately',hoh:'Head of household'});
 function money(v){
  if(typeof v==='number')return Number.isFinite(v)&&v>=0&&v<=1000000000?v:null;
  if(typeof v!=='string'||!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(v.trim()))return null;
  const n=Number(v.trim());return Number.isFinite(n)&&n>=0&&n<=1000000000?n:null;
 }
 function taxOnOrdinary(taxableIncome,limits){
  const taxable=Math.max(0,Number(taxableIncome)||0);
  let last=0,tax=0;
  for(let i=0;i<RATES.length;i++){
   const upper=limits[i]===undefined?Infinity:limits[i];
   const span=Math.max(0,Math.min(taxable,upper)-last);
   tax+=span*RATES[i];
   if(taxable<=upper)break;
   last=upper;
  }
  return Math.round((tax+Number.EPSILON)*100)/100;
 }
 function estimate(input){
  const year=Number(input?.year),filingStatus=String(input?.filingStatus||'');
  const schedule=YEARS[year];
  if(!schedule)return{ok:false,reason:'unsupported-year'};
  if(!Object.hasOwn(STATUS,filingStatus))return{ok:false,reason:'filing-status'};
  const otherIncome=money(input?.otherIncome);
  if(otherIncome===null)return{ok:false,reason:'other-income'};
  const grossBonus=money(input?.bonusAmount);
  if(grossBonus===null)return{ok:false,reason:'bonus-amount'};
  const excluded=input?.excludedBonus===''||input?.excludedBonus==null?0:money(input.excludedBonus);
  if(excluded===null||excluded>grossBonus)return{ok:false,reason:'excluded-bonus'};
  const deduction=input?.deduction===''||input?.deduction==null?schedule.standard[filingStatus]:money(input.deduction);
  if(deduction===null)return{ok:false,reason:'deduction'};
  const withholding=input?.withholding===''||input?.withholding==null?null:money(input.withholding);
  const payments=input?.payments===''||input?.payments==null?0:money(input.payments);
  if((input?.withholding!==''&&input?.withholding!=null&&withholding===null)||payments===null)return{ok:false,reason:'prepayments'};
  const overtime=input?.qualifiedOvertime===''||input?.qualifiedOvertime==null?0:money(input.qualifiedOvertime);
  if(overtime===null)return{ok:false,reason:'qualified-overtime'};
  // IRS Schedule 1-A: married individuals must file jointly; qualified
  // overtime is the FLSA premium, not the full overtime compensation.
  if(overtime>0&&filingStatus==='mfs')return{ok:false,reason:'overtime-filing-status'};
  const ordinaryBonus=Math.round((grossBonus-excluded)*100)/100;
  const otCap=filingStatus==='mfj'?25000:12500;
  const phaseoutThreshold=filingStatus==='mfj'?300000:150000;
  const overtimeFor=grossIncome=>{
   const capped=Math.min(overtime,otCap);
   // Schedule 1-A Part III uses *completed* $1,000 increments.
   // Ordinary gross-income is used as the MAGI proxy in this planning tool.
   const reduction=Math.floor(Math.max(0,grossIncome-phaseoutThreshold)/1000)*100;
   return Math.max(0,Math.round((capped-reduction)*100)/100);
  };
  const overtimeDeductionBefore=overtimeFor(otherIncome);
  const overtimeDeduction=overtimeFor(otherIncome+ordinaryBonus);
  const baselineTaxable=Math.max(0,otherIncome-deduction-overtimeDeductionBefore);
  const taxable=Math.max(0,otherIncome+ordinaryBonus-deduction-overtimeDeduction);
  const before=taxOnOrdinary(baselineTaxable,schedule.limits[filingStatus]);
  const total=taxOnOrdinary(taxable,schedule.limits[filingStatus]);
  const added=Math.round((total-before)*100)/100;
  const marginalRate=RATES[schedule.limits[filingStatus].filter(v=>taxable>v).length];
  const delta=withholding===null?null:Math.round((total-withholding-payments)*100)/100;
  return{ok:true,year,filingStatus,otherIncome,grossBonus,excludedBonus:excluded,taxableBonus:ordinaryBonus,
    deduction,qualifiedOvertime:overtime,overtimeDeduction,overtimeDeductionBefore,overtimeLimit:otCap,overtimePhaseoutEstimated:otherIncome+ordinaryBonus>phaseoutThreshold,usedStandard:input?.deduction===''||input?.deduction==null,baselineTaxable,taxable,
    baselineTax:before,federalTax:total,bonusTax:added,marginalRate,withholding,payments,
    balance:delta,standardDeduction:schedule.standard[filingStatus]};
 }
 // MO-1040 Section A/B published rate charts. The chart uses whole-dollar
 // bases, not an invented flat marginal rate; round final tax to dollars.
 const MO_YEARS=Object.freeze({
  2025:{limits:[1313,2626,3939,5252,6565,7878,9191],bases:[0,26,59,98,144,197,256]},
  2026:{limits:[1348,2696,4044,5392,6740,8088,9436],bases:[0,27,61,101,148,202,263]}
 });
 const MO_RATES=[.02,.025,.03,.035,.04,.045,.047];
 function missouriTax(taxableIncome,year){
  const schedule=MO_YEARS[year],n=money(taxableIncome);
  if(!schedule||n===null)return null;
  const taxable=Math.round(n);
  if(taxable<=schedule.limits[0])return 0;
  const i=schedule.limits.filter(limit=>taxable>limit).length-1;
  return Math.round(schedule.bases[i]+(taxable-schedule.limits[i])*MO_RATES[i]+Number.EPSILON);
 }
 function moFederalDeduction(agi,federalTax){
  // MO-1040 lines 11–13: percentage of federal tax LIABILITY, not withholding.
  const a=Math.round(agi);
  const rate=a<=25000?.35:a<=50000?.25:a<=100000?.15:a<=125000?.05:0;
  return {rate,amount:Math.round(Math.min(5000,Math.max(0,federalTax)*rate))};
 }
 function estimateMissouri(input){
  const year=Number(input?.year);
  if(!MO_YEARS[year])return{ok:false,reason:'unsupported-state-year'};
  if(input?.stateResidence!=='MO-full-year')return{ok:false,reason:'state-residency'};
  const f=estimate(input);
  if(!f.ok)return{ok:false,reason:f.reason};
  // Combined MO returns compute each spouse's income separately. Do not use
  // the single-return tax chart on an aggregate joint federal income.
  if(f.filingStatus==='mfj')return{ok:false,reason:'joint-allocation'};
  const supplied=input?.stateDeduction;
  if(!f.usedStandard&&(supplied===''||supplied==null))return{ok:false,reason:'state-deduction-needed'};
  const deduction=supplied===''||supplied==null?f.standardDeduction:money(supplied);
  if(deduction===null)return{ok:false,reason:'state-deduction'};
  const withhold=input?.stateWithholding===''||input?.stateWithholding==null?null:money(input.stateWithholding);
  const payments=input?.statePayments===''||input?.statePayments==null?0:money(input.statePayments);
  if((input?.stateWithholding!==''&&input?.stateWithholding!=null&&withhold===null)||payments===null)return{ok:false,reason:'state-prepayments'};
  const additional=f.filingStatus==='hoh'?1400:0;
  // Ordinary nonbonus income is an AGI proxy only. Schedule 1-A overtime
  // deduction is below AGI federally; don't subtract it from Missouri AGI.
  const baselineAgi=Math.round(f.otherIncome),agi=Math.round(f.otherIncome+f.taxableBonus);
  const before=moFederalDeduction(baselineAgi,f.baselineTax),after=moFederalDeduction(agi,f.federalTax);
  const baselineTaxable=Math.max(0,baselineAgi-Math.round(deduction)-additional-before.amount);
  const taxable=Math.max(0,agi-Math.round(deduction)-additional-after.amount);
  const baselineTax=missouriTax(baselineTaxable,year),stateTax=missouriTax(taxable,year);
  if(baselineTax===null||stateTax===null)return{ok:false,reason:'state-income'};
  return{ok:true,year,agi,baselineAgi,deduction,additional,baselineTaxable,taxable,baselineTax,stateTax,bonusTax:stateTax-baselineTax,
    federalDeductionBefore:before.amount,federalDeduction:after.amount,federalDeductionRate:after.rate,withholding:withhold,payments,
    balance:withhold===null?null:Math.round((stateTax-withhold-payments)*100)/100};
 }
 // A flat-rate reserve scenario, not a personal tax calculation. Explicit
 // assumptions are percentages; a missing/invalid rate never implies zero.
 // Return-based bracket lookup. A prior filed return supplies a marginal
 // planning rate, not this year's actual income, liability or effective tax.
 const RETURN_2024_LIMITS=Object.freeze({single:[11600,47150,100525,191950,243725,609350],mfj:[23200,94300,201050,383900,487450,731200],mfs:[11600,47150,100525,191950,243725,365600],hoh:[16550,63100,100500,191950,243700,609350]});
 const RETURN_MO_2024=[1273,2546,3819,5092,6365,7638,8911];
 function lastReturnRates(input){
  const year=Number(input?.year),status=String(input?.filingStatus||''),f=money(input?.federalTaxable);
  const limits=(year===2024?RETURN_2024_LIMITS:YEARS[year]?.limits)?.[status];
  if(!limits||!Object.hasOwn(STATUS,status)||f===null)return{ok:false,reason:'federal-return'};
  const federalRate=String(Math.round(RATES[limits.filter(x=>f>=x).length]*100));
  let stateRate;
  if(input?.state==='MO'){
   const n=money(input?.stateTaxable),mo=year===2024?RETURN_MO_2024:MO_YEARS[year]?.limits;
   if(!mo||n===null)return{ok:false,reason:'state-return'};
   const i=mo.filter(x=>n>=x).length-1;
   stateRate=String(i<0?0:i===6&&year===2024?4.8:Math.round(MO_RATES[i]*1000)/10);
  }else if(input?.state==='other'){
   const n=money(input?.stateRate);if(n===null||n>100)return{ok:false,reason:'state-return'};stateRate=String(n);
  }else return{ok:false,reason:'state-return'};
  if(Number(federalRate)+Number(stateRate)>100)return{ok:false,reason:'state-return'};
  return{ok:true,year,federalRate,stateRate,state:input.state};
 }
 function bonusReserve(input){
  const gross=money(input?.bonusAmount),f=money(input?.federalRate),s=money(input?.stateRate);
  if(gross===null)return{ok:false,reason:'bonus-amount'};
  const cents=Math.round(gross*100),validRate=x=>x!==null&&x<=100;
  // Integer cents and basis points avoid fractional-cent floating rounding.
  const component=x=>validRate(x)?Math.round(cents*Math.round(x*100)/10000):null;
  const federal=component(f);let state=component(s);
  const validCombination=federal!==null&&state!==null&&Math.round(f*100)+Math.round(s*100)<=10000;
  if(validCombination)state=Math.min(state,cents-federal); // reconcile rounding at 100%
  const combined=validCombination?federal+state:null;
  return{ok:true,gross:cents/100,federal:federal===null?null:federal/100,state:state===null?null:state/100,
    combined:combined===null?null:combined/100,net:combined===null?null:(cents-combined)/100};
 }
 root.BTFederalTax=Object.freeze({estimate,taxOnOrdinary,estimateMissouri,missouriTax,bonusReserve,lastReturnRates,returnYears:[2024,2025,2026,2027],years:[2025,2026,2027],missouriYears:[2025,2026],status:STATUS});
})(typeof window!=='undefined'?window:globalThis);
