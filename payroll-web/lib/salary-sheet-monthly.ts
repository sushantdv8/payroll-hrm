import {activeRules} from './rules';
import membershipConfig from './salary-sheet-membership.json';
import {normalSheetTemplates,rachiSalarySheetTemplates,computeSheet,defaultSheetRules,footerFields,previousMonth,type SheetDocument,type SheetTemplate,type InputRow,type SheetCell} from './salary-sheets';
import type {Employee,AttendanceMonth} from './payroll';
import {monthDays} from './payroll';
import type {SalarySnapshot} from './backup';
import type {Calculated} from './salary-calc-core';
import {realResignDate,employeeSex,type Extra} from './report-utils';
import {holidayPay,monthFigures,workingDays,onDutyDays,missPunchDays} from './time-calc';
import {nightDeductOfMonth} from './night-hours';
import {fixed25Days} from './ot-rules';

type Membership={members:{dataset:string;key:string;sourceRow?:number;rate?:number}[];sampleCount:number};
const membership=membershipConfig as Record<string,Membership>;
export type MonthlyBasis={advance?:number;employee:Employee;attendance?:AttendanceMonth;salary?:SalarySnapshot;calculated:Calculated;rate:number;masterRate?:number;complianceMaster?:{group?:string;basic:number|null;hra:number|null;conv:number|null;rateTotal:number|null;sunday:number|null};fixed25?:boolean;fixedDays?:number;salaryMode?:string;roomRent?:number;incentive?:number;extra?:Extra;divisor:number;rateEdited?:boolean;holidays?:number;lunchHours?:number;callingHours?:number;b4Hours?:number;absentDays?:number};
export type MonthlyStats={employees:number;saved:number;calculated:number;missing:number;unmatchedSample:number;excluded:{card:string;name:string;reason:string}[]};
const num=(v:number|null|undefined)=>v??0;
const complianceTemplateOfGroup:Record<string,string>={'ADMIN':'rachi-admin-october','TAILORS':'rachi-tailors-october','UNIT 1':'rachi-unit1-october','UNIT 2':'rachi-unit2-october'};
const isOt=(s:string)=>/\bOT\b|O\.T\.|OVERTIME/i.test(s);
const normalize=(s:string)=>s.trim().toLowerCase().replace(/\.0$/,'').replace(/\s+/g,' ');
const calendarSundayCount=(month:string)=>{const [year,monthNo]=month.split('-').map(Number);let count=0;for(let day=1;day<=monthDays(month);day++)if(new Date(Date.UTC(year,monthNo-1,day)).getUTCDay()===0)count++;return count;};
export function monthEligible(e:Employee,month:string,hasRecord=false){
 const end=month+'-'+monthDays(month),start=month+'-01',left=realResignDate(e);
 return hasRecord||(!e.doj||e.doj<=end)&&(!left||left>=start)&&e.active!==false;
}
// useMembership=false: an installation of another company (PAYROLL_NO_MEMBERSHIP=1, e.g. Rachi) must not take the employee lists of the sample workbooks of the first company, whose dataset keys it shares.
function members(t:SheetTemplate,dataset:string,reference?:SheetDocument,useMembership=true){
 const original=useMembership?(membership[t.id]?.members||[]).filter(m=>m.dataset===dataset):[];
 const byKey=new Map(original.map(m=>[m.key,m.sourceRow]));
 const byIdentity=new Map((reference?.rows||[]).map(r=>[normalize(r.card)+'|'+normalize(String(r.values[t.group==='comparison'?'D':'C']||'')),r.sourceRow]));
 return {byKey,byIdentity,original};
}
export function generateMonthlySheets(dataset:string,month:string,current:MonthlyBasis[],previous:MonthlyBasis[],scope='format',references:Record<string,SheetDocument>={},compareMonth=previousMonth(month),useMembership=true,templates:SheetTemplate[]=normalSheetTemplates){
 const documents:Record<string,SheetDocument>={},stats:Record<string,MonthlyStats>={};
 const previousById=new Map(previous.map(b=>[b.employee.id,b]));
 for(const t of templates){
  const reference=references[t.id],group=members(t,dataset,reference,useMembership);
  const referenceIdentities=new Map((reference?.rows||[]).map(r=>[normalize(r.card)+'|'+normalize(String(r.values[t.group==='comparison'?'D':'C']||'')),r]));
  const referenceSourceRows=new Map((reference?.rows||[]).filter(r=>r.sourceRow!==undefined).map(r=>[r.sourceRow,r]));
  const selected=current.filter(b=>{
   const e=b.employee;if(!monthEligible(e,month,!!b.attendance||!!b.salary))return false;
   if(scope==='all'||t.group==='comparison'&&scope==='format')return true;
   if(scope.startsWith('department:'))return e.department===scope.slice(11);
   if(scope.startsWith('subCompany:'))return e.subCompany===scope.slice(11);
   return group.byKey.has(String(e.sourceKey||e.id))||group.byIdentity.has(normalize(e.cardNo||e.paycode)+'|'+normalize(e.name));
  });
  const s:MonthlyStats={employees:0,saved:0,calculated:0,missing:0,unmatchedSample:scope==='format'&&t.group!=='comparison'?Math.max(0,(reference?.rows.length??(useMembership?membership[t.id]?.sampleCount:0)??0)-selected.length):0,excluded:[]};
  const rules={...defaultSheetRules(t,month),...reference?.rules,comparisonMonth:compareMonth};
  const rows:InputRow[]=[];selected.forEach((b,index)=>{
   const e=b.employee,key=String(e.sourceKey||e.id),identity=normalize(e.cardNo||e.paycode)+'|'+normalize(e.name);
   const referenceRow=referenceIdentities.get(identity)??(group.byKey.has(key)?referenceSourceRows.get(group.byKey.get(key)):undefined);
   const knownRate=typeof referenceRow?.values.D==='number'?referenceRow.values.D:group.original.find(m=>m.key===key)?.rate;
   const refRate=b.rateEdited||b.salary?.sourceDataset==='manual'?knownRate!==undefined?b.rate:undefined:knownRate;
   const available=t.group==='rachi'?true:t.group==='unit'?!!(b.attendance||b.salary)&&((refRate??b.rate)>0||b.salary?.gross===0):actual(b).ready&&actual(b).paid!=null;
   if(!available){s.missing++;s.excluded.push({card:e.cardNo||e.paycode,name:e.name,reason:!b.attendance&&!b.salary?'No attendance or salary for '+month:'Salary rate / payable days missing for '+month});return;}
   const row=monthlyRow(t,month,b,previousById.get(e.id),rules.divisor,refRate,referenceRow,index+1);
   row.sourceRow=group.byKey.get(key)??group.byIdentity.get(identity);
   if(b.salary)s.saved++;else if(b.attendance)s.calculated++;else s.missing++;
   rows.push(row);
  });
  s.employees=rows.length;
  documents[t.id]={templateId:t.id,month,revision:0,rows,rules,formulaEdits:reference?.formulaEdits,sourceFile:'Application monthly records',generation:{scope},footerValues:Object.fromEntries((footerFields[t.id]||[]).map(f=>[f.address,f.identifier?null:0]))};stats[t.id]=s;
 }
 return {documents,stats};
}

function actual(b:MonthlyBasis){
 const salary=b.salary,calc=b.calculated;
 const ready=!!salary||!!b.attendance&&calc.hasRates;
 const gross=ready?salary?salary.gross:calc.result.gross:null;
 const paid=salary?salary.payableDays:b.attendance?calc.payableDays:null;
 const deductions=salary?.deductions??calc.result.deductions;
 const deduction=(label:string)=>deductions.filter(d=>d.label.trim().toUpperCase()===label).reduce((s,d)=>s+num(d.amount),0);
 const incentive=(salary?.earnings??calc.result.earnings).filter(h=>h.label.trim().toUpperCase()==='INCENTIVE').reduce((s,h)=>s+num(h.amount),0);   // the month's incentive (HR > Incentive) for Inc. By A.D Sir
 const ot=ready?salary?num(salary.otAmount)||salary.earnings.filter(h=>isOt(h.label)).reduce((s,h)=>s+num(h.amount),0):calc.result.ot.amount:null;
 // PF / ESI exactly as the saved salary record of THIS month has them (matched by the employee, i.e. the paycode); without a saved record there is no figure (null), never a recalculation.
 const savedPf=salary?deduction('PF'):null,savedEsi=salary?deduction('ESI'):null;
 return {ready,savedPf,savedEsi,gross,paid,roomRent:ready?deduction('ROOM RENT'):null,pf:ready?deduction('PF'):null,esi:ready?deduction('ESI'):null,advance:ready?deduction('ADVANCE'):null,incentive:ready?incentive:null,other:ready?deductions.filter(d=>!['PF','ESI','ADVANCE'].includes(d.label.trim().toUpperCase())).reduce((s,d)=>s+num(d.amount),0):null,ot,otHours:ready?salary?num(salary.otHours):calc.otHours:null};
}
// The PF / ESI columns of the regular Unit 3 sheets that take the month's saved PF / ESI (the compliance variants keep their own rules).
export const pfEsiOverrideKeys=(templateId:string):[string,string]|undefined=>['unit3-actual-sheet','unit3-5-days-sheet','unit3-nats-actual-salary'].includes(templateId)?['AH','AJ']:undefined;
// A previously saved sheet row: its PF / ESI override keys follow the freshly generated row (copied when present; removed when absent unless dropStale is false, which keeps a hand-typed override); every other override stays.
export function refreshPfEsiOverrides(saved:InputRow,fresh:InputRow|undefined,keys:string[],dropStale=true){
 if(!fresh)return;
 const next={...saved.overrides};
 for(const k of keys){const v=fresh.overrides?.[k];if(v!==undefined)next[k]=v;else if(dropStale)delete next[k];}
 if(Object.keys(next).length)saved.overrides=next;else delete saved.overrides;
}
function rachiMonthlyRow(t:SheetTemplate,month:string,b:MonthlyBasis,serial:number):InputRow{
 const e=b.employee,a=actual(b),lines=b.salary?.earnings??b.calculated.result.earnings,deductions=b.salary?.deductions??b.calculated.result.deductions;
 const line=(items:typeof lines,pattern:RegExp)=>items.find(x=>pattern.test(String(x.label||'')));
 const earning=(pattern:RegExp)=>line(lines,pattern)?.amount??null,rate=(pattern:RegExp)=>line(lines,pattern)?.rate??null;
 const deduction=(pattern:RegExp)=>deductions.filter(x=>pattern.test(String(x.label||''))).reduce((sum,x)=>sum+num(x.amount),0);
 const days=b.attendance?.days||[],marked=(day:{first:string;second:string},codes:string[])=>codes.includes(day.first)||codes.includes(day.second);
 const count=(codes:string[])=>days.filter(d=>marked(d,codes)).length;
 const basicRate=b.complianceMaster?b.complianceMaster.basic:rate(/\bbasic\b/i)??b.masterRate??b.rate,hraRate=b.complianceMaster?b.complianceMaster.hra:rate(/\bHRA\b|HOUSE\s*RENT/i),convRate=b.complianceMaster?b.complianceMaster.conv:rate(/CONV/i);
 const convEarn=earning(/CONV/i),incentive=b.incentive||earning(/INCENT/i),tds=deduction(/TDS|INCOME\s*TAX/i);
 const paid=a.paid??b.calculated.payableDays, present=count(['P']), el=count(['EL']), cl=count(['CL']), hd=count(['HD','HD*']), sunday=month==='2026-10'&&b.complianceMaster?.sunday!=null?b.complianceMaster.sunday:calendarSundayCount(month);
 const code=e.paycode,values:Record<string,SheetCell>={};
 if(t.id==='rachi-admin-october'){
  Object.assign(values,{B:code,C:e.uan,D:e.esicNo,E:e.name,F:basicRate,G:hraRate,H:convRate,I:b.rate,J:el,K:cl,L:hd,M:sunday,N:paid,O:monthDays(month),P:paid,R:hraRate,V:incentive,Z:tds});
 }else if(t.id==='rachi-tailors-october'){
  Object.assign(values,{C:serial,D:code,E:e.uan,F:e.esicNo,G:e.name,H:e.fatherName,I:b.masterRate??b.rate,J:el,K:cl,L:sunday,M:b.holidays??0,N:present,P:paid,R:incentive});
 }else if(t.id==='rachi-unit1-october'){
  Object.assign(values,{B:code,C:e.uan,D:e.esicNo,E:e.name,F:e.fatherName,G:basicRate,H:el,I:cl,J:hd,K:sunday,L:present,M:hraRate,O:paid,Q:convEarn,R:incentive});
 }else{
  Object.assign(values,{B:code,C:e.uan,D:e.esicNo,E:e.name,F:e.fatherName,G:sunday,H:hd,I:el,J:cl,K:present,M:basicRate,N:hraRate,O:paid,Q:earning(/\bHRA\b|HOUSE\s*RENT/i),R:incentive});
 }
 // PF / ESI of the compliance sheets are the sheet's own formulas (X / Y of Admin, T / U of the others) on the compliance master's basic and the pay days; the regular sheets take exactly these figures (compliancePfEsi).
 return {card:code||e.cardNo||e.id,values,note:'Generated from the shared employee and monthly payroll records.'};
}
// The compliance sheet an employee belongs to, from the company's saved compliance groups (salary_groups_rachi; the group is named like its sheet; one group per paycode). Without any saved group the October master's group is the default; a paycode in no saved group, or in a group that is not one of the four sheets, is on no sheet.
const groupPaycode=(v:unknown)=>String(v??'').trim().toLowerCase().replace(/^0+(?=.)/,'');
export function complianceSheetGroup(paycode:string,saved:{name:string;paycodes:string[]}[],fallback?:string):string|undefined{
 if(!saved.length)return fallback&&complianceTemplateOfGroup[fallback]?fallback:undefined;
 const key=groupPaycode(paycode),group=saved.find(g=>g.paycodes.some(c=>groupPaycode(c)===key));
 const name=group?group.name.trim().replace(/\s+/g,' ').toUpperCase():'';
 return complianceTemplateOfGroup[name]?name:undefined;
}
// The PF / ESI the compliance Monthly Salary Sheet shows for this employee and month (its own formula result), or undefined when the employee is not on a compliance sheet.
export function compliancePfEsi(month:string,b:MonthlyBasis):{pf:number|null;esi:number|null}|undefined{
 const cm=b.complianceMaster,id=cm?complianceTemplateOfGroup[cm.group||'']:undefined,t=id?rachiSalarySheetTemplates.find(x=>x.id===id):undefined;
 if(!cm||!t)return undefined;
 const basis:MonthlyBasis={...b,rate:cm.rateTotal??b.rate,masterRate:cm.rateTotal??b.masterRate},row=rachiMonthlyRow(t,month,basis,1),doc:SheetDocument={templateId:t.id,month,revision:0,rows:[row],rules:defaultSheetRules(t,month)};
 const v=computeSheet(t,doc)[0].values,keys=t.id==='rachi-admin-october'?['X','Y']:['T','U'],pf=v[keys[0]],esi=v[keys[1]];
 return {pf:typeof pf==='number'?pf:null,esi:typeof esi==='number'?esi:null};
}
function monthlyRow(t:SheetTemplate,month:string,b:MonthlyBasis,old:MonthlyBasis|undefined,divisor:string,referenceRate?:number,referenceRow?:InputRow,serial=1):InputRow{
 const e=b.employee,x=b.extra,a=actual(b),values:Record<string,SheetCell>={},formulas:Record<string,string>={},overrides:Record<string,number>={};
 const card=e.cardNo||e.paycode||e.id;
 if(t.group==='rachi')return rachiMonthlyRow(t,month,b,serial);
 // Monthly extras are absent until entered in this month's sheet; never copy old attendance or adjustments.
 for(const c of t.columns)if(c.numeric&&!c.formula&&!t.links[c.key])values[c.key]=0;
 const days=divisor==='calendar'?monthDays(month):Number(divisor),daily=b.calculated.salMode==='1'||b.calculated.salMode==='2',dailyRate=daily?b.rate:b.rate/b.divisor;
 const label=b.salary?'Saved salary for '+month:b.attendance&&b.calculated.hasRates?'Calculated from '+month+' attendance and salary rates':'Missing '+(!b.attendance?'attendance':'salary rate')+' for '+month;
 if(t.group==='comparison'){
  Object.assign(values,{B:e.paycode,C:card,D:e.name,E:e.department,F:e.designation});
  const originalPast=old?actual(old):undefined,past=originalPast?.ready?originalPast:undefined;
  for(const [basis,data,cols] of [[old,past,['G','H','I','J','K','L']],[b,a,['M','N','O','P','Q','R']]] as const){
   // Rate column: the monthly salary / 25 (a daily-rate employee shows the daily rate itself); the earnings below keep the salary engine's own divisor.
   const master=basis?basis.masterRate??basis.rate:0;   // the employee master's rate, not a saved month's
   const shown=basis?(basis.calculated.salMode==='1'||basis.calculated.salMode==='2'?master:Math.round(master/activeRules().staffDayDivisor*100)/100):0;
   // Day (P.day) = the days the employee was present only (no weekly off, holiday or leave); without attendance records the saved paid days.
   // A "25 Fix" department (OT Rules): hours / 8 to the half day, at most 25 (the same days the salary calculation pays).
   const fig=Array.isArray(basis?.attendance?.days)?monthFigures(basis!.attendance!.days):undefined;
   const days=data?.ready?(fig?basis?.fixed25&&fig.work>0?fixed25Days(fig.work,fig.leave,basis?.fixedDays||undefined):fig.present:data.paid):null;
   if(cols[0]==='M'){values.AC=basis?.fixed25?(basis.fixedDays||25):0;values.AF=basis?.salaryMode||'';values.AJ=basis?.lunchHours||0;values.AK=basis?.calculated.pf?1:0;values.AL=basis?.calculated.esi?1:0;values.AT=basis?actual(basis).savedPf:null;values.AU=basis?actual(basis).savedEsi:null;}   // AT / AU: the PF / ESI of this month's saved salary record (null without one) for the Salary Sheet (one month)   // AK / AL: the employee's PF / ESI flags (used when the PF & ESI rule is set to follow the flags)   // AC: 1 = a "25 Fix" department (no OT, 25 days) for the Salary Sheet (one month)
   // Y (outside the printed columns): the month's total working hours, for the Salary Sheet (one month): P.day = hours / 8, hours above 200 go to (OT) P.
   if(cols[0]==='M')values.Z=basis?Math.round((basis.calculated.salMode==='1'||basis.calculated.salMode==='2'?master*activeRules().staffDayDivisor:master)*100)/100:null;   // Z: the master's monthly salary (a day-rate employee: rate x 25)
   // AA: the month's overtime hours as the attendance records them (whatever the employee's overtime type), for (OT) P of the Salary Sheet (one month).
   // (an employee without overtime rights has no OT hours of his own: his hours beyond the required day are then the overtime)
   if(cols[0]==='M'){const days=basis?.attendance?.days;if(Array.isArray(days)){const mins=(s?:string)=>{const m=/^(\d{1,3}):(\d{2})$/.exec(s||'');return m?Number(m[1])*60+Number(m[2]):0;},ot=days.reduce((s,d)=>s+mins(d.ot),0),extra=days.reduce((s,d)=>s+mins(d.extraHours),0);values.AA=Math.round((ot>0?ot:extra)/60*100)/100;}else values.AA=null;
    values.AB=basis?basis.roomRent||(a?.ready?a.roomRent:0):null;values.AH=basis?basis.advance||(a?.ready?a.advance:0):null;values.AI=basis?basis.incentive||(a?.ready?a.incentive:0):null;}   // AB: the month's room rent (the HR > Room Rent entries of the month, shown whether or not the salary is worked out) for the Salary Sheet (one month)
   // Y: the working hours of the month WITHOUT the hours worked on marked holidays (HD); AE: those holiday hours, for Holiday P / Amt of the Salary Sheet (one month), so they are paid once.
   if(cols[0]==='M'){const list=basis?.attendance?.days;if(Array.isArray(list)){const mins=(s?:string)=>{const m=/^(\d{1,3}):(\d{2})$/.exec(s||'');return m?Number(m[1])*60+Number(m[2]):0;};
    const holiday=list.reduce((s,d)=>s+(d.first==='HD'||d.second==='HD'?mins(d.workHours):0),0);
    const night=nightDeductOfMonth(list);values.Y=Math.round(Math.max(0,monthFigures(list).work-holiday+night)/60*100)/100;values.AM=Math.round(night/60*100)/100;values.AE=Math.round(holiday/60*100)/100;values.AG=holidayPay(list).paid;const od=onDutyDays(list);values.AN=od.total;values.AP=od.onDuty;values.AQ=missPunchDays(list);}else{values.Y=null;values.AE=null;values.AG=null;values.AM=null;values.AN=null;values.AP=null;values.AQ=null;}   // AQ: the Miss Punch days (MS marks, no hours counted), paid in the Miss Punch column
    values.AO=basis?basis.callingHours||0:null;values.AR=basis?basis.b4Hours||0:null;values.AS=basis?basis.absentDays||0:null;}   // AS: the days of the month's Absent (Manual Deduction) entries of HR, deducted in the ABS column   // AR: the month's B4 Attendance entries of HR (hours worked at the B4 location)   // AN: the Other Destination days (on duty + the part above one day) for Delhi& Ranchi P; AP: the part of them that is inside the paid days when no hours are recorded; AO: the month's Calling Hrs entries of HR (hours)
   values[cols[0]]=shown;values[cols[1]]=days??(cols[0]==='G'?0:null);
   values[cols[2]]=data?.ready?data.otHours:cols[0]==='G'?0:null;
   // Tot.Earn. = this rate x the days (Day); a day-rate employee already works out that way, a monthly one is taken at rate / 25 x days (not the engine's own divisor).
   const earn=days!=null&&basis?Math.round(shown*days):null;
   values[cols[3]]=earn??(data?.gross!=null?data.gross-num(data.ot):cols[0]==='G'?0:null);
   values[cols[4]]=data?.ready?data.ot:cols[0]==='G'?0:null;values[cols[5]]=earn!=null?earn+num(data?.ot):data?.gross??(cols[0]==='G'?0:null);
  }
 }else if(t.group==='unit'){
  // These samples explicitly use a daily rate. Their maintained rates are reference inputs, not imported monthly earnings.
  const rate=referenceRate??(b.rate>0?dailyRate:b.salary?.gross===0?0:null),paid=b.attendance?b.calculated.payableDays:a.paid;
  Object.assign(values,{B:t.id==='unit-ware-house'?e.paycode:card,C:e.name,D:rate,E:paid});
  if(t.id==='unit-unit-2'){Object.assign(values,{R:a.advance??0,X:a.pf??(b.calculated.pf?null:0),Y:a.esi??(b.calculated.esi?null:0)});if(a.other)formulas.Z='ROUND(W-X-Y,0)-'+a.other;}
  else if(t.id==='unit-kishor-salary-sheet'){values.T=a.advance;formulas.AA='ROUND(S-T-V-X-Z,0)-'+(num(a.pf)+num(a.esi)+num(a.other));}
  else if(t.id==='unit-ware-house')formulas.R='ROUND(O-Q,0)-'+(num(a.pf)+num(a.esi)+num(a.advance)+num(a.other));
  else{if(a.esi!=null)overrides.L=a.esi;formulas.M='ROUND(K-L,0)-'+(num(a.pf)+num(a.advance)+num(a.other));}
  // Holiday Presant: each holiday of the month is 1 day (8 hours), paid only to an employee who WORKED at least 18 days (the company's minimum): full days, half days (A-P / P-A) and miss-punch days count; weekly offs, holidays, leave, lay-off and absent days do not.
  const holidayColumn={'unit-unit-2':'I','unit-ware-house':'I','unit-traning':'G','unit-kishor-salary-sheet':'G'}[t.id];
  if(holidayColumn&&b.holidays){const working=b.attendance?workingDays(b.attendance.days):(a.paid??0);values[holidayColumn]=working>=activeRules().holidayMinPresent?b.holidays:0;}
  // Lay-off days of the month (marked in Transaction > Lay-Off) are stated in the Remarks column; nothing else is written there.
  const layDays=(b.attendance?.days||[]).filter(d=>d.first==='LO'||d.second==='LO').map(d=>d.day),remarkKey=t.columns.filter(c=>/Remarks/.test(c.label)).at(-1)?.key;
  if(remarkKey&&layDays.length){const total=monthFigures(b.attendance!.days).layoff,ranges:string[]=[];let s=0;layDays.forEach((d,i)=>{if(i===0||d!==layDays[i-1]+1)s=d;if(i===layDays.length-1||layDays[i+1]!==d+1)ranges.push(s===d?String(s):s+'-'+d);});values[remarkKey]='Lay-Off '+total+(total===1?' day':' days')+' ('+ranges.join(', ')+')';}
 }else{
  const monthlyRate=daily?b.rate*days:b.rate,sex=employeeSex(e,x),from=month+'-01',to=month+'-'+monthDays(month);
  if(t.group==='unit3'){
   Object.assign(values,{B:card,C:e.name,D:e.department,E:e.designation,F:e.fatherName,G:sex,H:x?.cat||'',I:e.aadhaar,J:e.doj,K:e.active===false?'N':'Y',L:from,M:to,N:1,O:b.calculated.pf?'Y':'N',P:'',Q:x?.pfNo||'',R:b.calculated.esi?'Y':'N',S:x?.esiNo||'',T:referenceRow?.values.T??null,U:monthlyRate||null,V:a.ready?a.paid:null});
   const long=t.id==='unit3-complaince-sheet';values[long?'AR':'AL']=a.advance;
   if(!b.calculated.pf)for(const k of long?['AK','AL']:['AH','AI'])overrides[k]=0;
   if(!b.calculated.esi)for(const k of long?['AM','AN']:['AJ','AK'])overrides[k]=0;
   if(t.id.startsWith('unit3-nats')&&a.pf!=null)values.AH=a.pf;
   // The regular (actual) sheets: PF / ESI exactly as the compliance sheet shows them for the same employee and month (an employee not on a compliance sheet keeps the sheet formulas).
   const savedKeys=pfEsiOverrideKeys(t.id),comp=savedKeys?compliancePfEsi(month,b):undefined;if(savedKeys&&comp){if(comp.pf!=null)overrides[savedKeys[0]]=comp.pf;if(comp.esi!=null)overrides[savedKeys[1]]=comp.esi;}
   const gross=long?'AJ':'AG',net=long?'AT':'AN';
   if(a.ready&&a.gross!=null&&a.paid!=null){const base=Math.round(monthlyRate/days*a.paid),adjust=a.gross-base;if(adjust)formulas[gross]=(long?'ROUND(AI/DAYS*AG,0)':'ROUND(AF/DAYS*AD,0)')+(adjust<0?'':'+')+adjust;}
   if(a.other)formulas[net]=(long?'AJ-AS':'AG-AM')+'-'+a.other;
   // Category-specific compliance rates cannot be inferred from actual salary: only a matching reference supplies them.
  }else{
   Object.assign(values,{B:card,C:e.name,D:e.designation,E:sex,F:x?.cat||'',G:e.aadhaar,H:e.doj,I:e.active===false?'N':'Y',J:from,K:to,L:1,M:b.calculated.pf?'YES':'NO',N:'',O:x?.pfNo||'',P:a.pf,T:b.calculated.esi?'YES':'NO',U:x?.esiNo||'',X:e.pan,Y:a.ready?a.paid:null,Z:monthlyRate||null,AD:a.advance,AF:a.ready?num(b.salary?.net??b.calculated.result.net):null,AG:null,AI:e.paymentMode||'',AJ:'',AK:Number(month.slice(0,4)),AL:new Date(month+'-01T00:00:00Z').toLocaleString('en-US',{month:'long',timeZone:'UTC'})});
   if(!b.calculated.esi){overrides.V=0;overrides.W=0;}
  }
 }
 return {card,values,formulas,overrides,note:label};
}
