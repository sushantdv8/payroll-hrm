import type {ReactNode} from 'react';
import type {Employee,AttendanceMonth} from '@/lib/payroll';
import type {SalarySnapshot} from '@/lib/backup';
import {ranchiRules,isUnit3,fiveDay,dayRate,advanceOf} from '@/lib/ranchi-rules';
import {MIN_WAGE_CLASSES,MIN_WAGE_SOURCE,wageClassOf} from '@/lib/min-wage';
import {monthLabel} from '@/lib/report-utils';
import type {ReportContext,ReportOption} from './report-form';
import {n2,nz,tablePages} from './report-parts';

// Ranchi salary rules (HR team, 13 Oct 2026), as reports on the month's attendance and salary:
//  * 5-Day Work Scheme (Unit 3 only): a worker whose net payable is above Rs 7,000 and who was present on at least 40% of the days of the month up to today has 5 of his days paid on a separate 5-day sheet
//    instead of the salary sheet (20 days in all: 15 on the salary sheet, 5 on the 5-day sheet). The 5 days are paid at the worker's own day rate (gross / paid days).
//  * 5-Day Settlement: the 5 days of last month are settled in this month. A worker whose net payable is from Rs 0 to Rs 5,300 gets the 5 days added to his total days, and the payout is booked as an Advance Recovery
//    equal to the advance recorded in last month's salary.
//  * Minimum Wage Check: the monthly wage against the lowest figure of the class of the worker's designation (lib/min-wage.ts).
const table=(value:string,label:string,needs:ReportOption['needs'],columns:{h:string;cls?:string}[],rows:(ctx:ReportContext)=>(string|number)[][],note:ReactNode):ReportOption=>({value,label,needs,calcSalaries:true,
 build:ctx=>{const list=rows(ctx);return tablePages(ctx,{key:'rn'+value,title:label,subtitle:`For the month of ${monthLabel(ctx.month)}`,perPage:30,columns:[{h:'Sno',cls:'c'},...columns],rows:list.map((r,i)=>[i+1,...r]),footer:<>{!list.length&&<p>No employee for this report.</p>}<p className="subtle">{note}</p></>});},
 excel:ctx=>[['Sno',...columns.map(c=>c.h)],...rows(ctx).map((r,i)=>[i+1,...r])]});

const fiveRows=(ctx:ReportContext)=>ctx.employees.filter(isUnit3).map(e=>{const f=fiveDay(e,ctx.month,ctx.attendance.get(e.id),ctx.salaries.get(e.id));
 return [e.paycode,e.name,e.designation,nz(f.paid),n2(f.net),`${nz(f.present)} / ${f.elapsed}`,f.eligible?'Yes':'No: '+f.why,f.eligible?nz(f.paid-ranchiRules().FIVE_DAYS):nz(f.paid),f.eligible?ranchiRules().FIVE_DAYS:0,f.eligible?n2(Math.round(f.rate*ranchiRules().FIVE_DAYS)):''] as (string|number)[];});
const settleRows=(ctx:ReportContext)=>{const prev=ctx.previous;if(!prev)return [];
 return ctx.employees.filter(isUnit3).flatMap(e=>{const f=fiveDay(e,prev.month,prev.attendance.get(e.id),prev.salaries.get(e.id));if(!f.eligible)return [];
  const cur=ctx.salaries.get(e.id),net=cur?.net??0,ok=!!cur&&net>=ranchiRules().SETTLE_NET_FROM&&net<=ranchiRules().SETTLE_NET_TO,rate=dayRate(cur)||f.rate,adv=advanceOf(prev.salaries.get(e.id));
  return [[e.paycode,e.name,e.designation,ranchiRules().FIVE_DAYS,n2(adv),cur?n2(net):'no salary',ok?'Yes':'No',ok?nz((cur?.payableDays??0)+ranchiRules().SETTLE_DAYS):nz(cur?.payableDays??0),ok?n2(Math.round(rate*ranchiRules().SETTLE_DAYS)):'',ok?n2(adv):''] as (string|number)[]];});};
const wageRows=(ctx:ReportContext)=>ctx.employees.map(e=>{const cls=wageClassOf(e.designation||''),s=ctx.salaries.get(e.id);
 const rate=s?s.earnings.reduce((n,h)=>n+(h.rate||0),0):0,monthly=s?(rate>=5000?rate:rate>0?rate*26:(s.payableDays?Math.round((s.gross||0)/s.payableDays*26):0)):0;
 const min=cls?.min??null;const status=!cls?'No class for this designation':min==null?'No range in the notification':!monthly?'No wage for the month':monthly<min?'BELOW MINIMUM':'OK';
 return [e.paycode,e.name,e.designation,cls?.name||'',min??'',monthly?n2(monthly):'',min!=null&&monthly&&monthly<min?n2(min-monthly):'',status] as (string|number)[];});

export const ranchiOptions:ReportOption[]=[
 table('fiveday','5-Day Work Sheet (Unit 3)',['attendance','salaries'],[{h:'Paycode'},{h:'Employee Name'},{h:'Designation'},{h:'Paid Days',cls:'num'},{h:'Net Payable',cls:'num'},{h:'Present / Days so far',cls:'c'},{h:'5-Day Scheme'},{h:'Days on Salary Sheet',cls:'num'},{h:'5-Day Days',cls:'num'},{h:'5-Day Amount',cls:'num'}],fiveRows,
  `Unit 3 only. Eligible: net payable above Rs ${ranchiRules().FIVE_DAY_NET_ABOVE} and present on at least ${ranchiRules().FIVE_DAY_ATTENDANCE*100}% of the days up to today. 5 days are taken off the salary sheet and paid here at the worker's day rate (gross / paid days).`),
 table('fivesettle','5-Day Settlement (last month)',['attendance','salaries','previous'],[{h:'Paycode'},{h:'Employee Name'},{h:'Designation'},{h:'Last Month 5-Day Days',cls:'num'},{h:'Last Month Advance',cls:'num'},{h:'Net Payable This Month',cls:'num'},{h:'Add 5 Days'},{h:'Total Days Now',cls:'num'},{h:'5-Day Payout',cls:'num'},{h:'Advance Recovery',cls:'num'}],settleRows,
  `Workers of Unit 3 who had the 5-day scheme last month. Net payable from Rs ${ranchiRules().SETTLE_NET_FROM} to Rs ${ranchiRules().SETTLE_NET_TO}: the ${ranchiRules().SETTLE_DAYS} days are added to the total days and the payout is booked as an advance recovery equal to last month's advance.`),
 table('minwage','Minimum Wage Check',['salaries'],[{h:'Paycode'},{h:'Employee Name'},{h:'Designation'},{h:'Class'},{h:'Minimum (Month)',cls:'num'},{h:'Monthly Wage',cls:'num'},{h:'Shortfall',cls:'num'},{h:'Status'}],wageRows,
  `Source: ${MIN_WAGE_SOURCE}. Minimums: ${MIN_WAGE_CLASSES.filter(c=>c.min!=null).map(c=>`${c.name} ${c.min}`).join(', ')}. The monthly wage is the sum of the salary rates of the month; a total below 5,000 is a day rate and is multiplied by 26, and without rates it is gross / paid days x 26.`),
];