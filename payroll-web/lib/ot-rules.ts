// Department-wise overtime rules (HR requirement, Oct 2026): every department can have its own rule - whether OT is given at all, the smallest stay after the shift that counts, the step it is rounded down to,
// the rate (x1 / x1.5 / x2, used by the OT report) and the lunch rule: the lunch is one hour; a person who takes a shorter lunch (punches out and in again for it) is paid the saved time as extra.
// fixed25 ("N fix"): company rule for some departments - no OT, a fixed number of days (fixedDays, 25 when it is not set; 25, 27, 28 ...): 8 hours x N a month; fewer hours mean fewer paid days (rounded to the half day), never more than N.
// halfOt ("Np - 1/2 OT"): a department whose salary mode the company calls "N present days, half OT" (halfOtDays = N). It is kept and shown in the Slry Mode column of the salary sheet; its salary is worked out like an OT department until the company defines what the half means.
export type OtRule={department:string;enabled:boolean;minimum:number;step:number;multiplier:number;lunch:number;lunchExtra:boolean;lunchStep:number;fixed25?:boolean;fixedDays?:number;halfOt?:boolean;halfOtDays?:number;employee?:string;note:string;by:string;at:string};
// employee: the paycode of ONE employee. Such a rule (an employee override) only changes the salary mode of that employee (OT on / no OT / N fix / Np - 1/2 OT, its N); the minimum, step,
// rate and lunch rule still come from the employee's department rule (otRuleFor merges them).
export const defaultOtRule=(department:string):OtRule=>({department,enabled:true,minimum:30,step:30,multiplier:1,lunch:60,lunchExtra:true,lunchStep:30,fixed25:false,note:'',by:'',at:''});
export const FIXED_DAYS=25;
export const isFixed25=(rules:OtRule[]|undefined,department:string|undefined,employee?:string)=>!!otRuleFor(rules||[],department,employee)?.fixed25;
// The fixed days of a department (25, 27, 28 ...), 0 when it is not a fixed department.
export const fixedDaysOf=(rules:OtRule[]|undefined,department:string|undefined,employee?:string)=>{const r=otRuleFor(rules||[],department,employee);return r?.fixed25?(r.fixedDays&&r.fixedDays>0?r.fixedDays:FIXED_DAYS):0;};
// What the Slry Mode column of the salary sheet shows for a department's rule: "OT", "25 fix", "27 fix", "25p- 1/2 ot"; empty when the department has no rule (the employee's own OT flag then decides).
export const salaryModeLabel=(rule:OtRule|undefined):string=>!rule?'':rule.fixed25?`${rule.fixedDays&&rule.fixedDays>0?rule.fixedDays:FIXED_DAYS} fix`:rule.halfOt?`${rule.halfOtDays&&rule.halfOtDays>0?rule.halfOtDays:FIXED_DAYS}p- 1/2 ot`:rule.enabled?'OT':'No OT';
// The paid days of a fixed-25 employee: the month's working hours / 8 rounded to the nearest half day (at most 25), plus the paid leave days (at most 25 in all).
export const fixed25Days=(workMinutes:number,leave=0,days=FIXED_DAYS)=>Math.min(days,Math.round(workMinutes/60/8*2)/2+leave);
const floorStep=(m:number,step:number)=>step>0?Math.floor(m/step)*step:Math.floor(m);
// The rule of an employee: the department's rule, with the salary mode of the employee's own override (when it has one). A department rule never matches an employee override.
export const employeeRuleOf=(rules:OtRule[],employee:string|undefined)=>employee?rules.find(r=>r.employee===employee):undefined;
// "Np - 1/2 OT": the OT of such an employee is paid at HALF the rate (x0.5); the N days are the present days paid before the OT starts (salary-worker-sheet.ts).
const halfRate=(r:OtRule|undefined):OtRule|undefined=>r&&r.halfOt&&!r.fixed25?{...r,multiplier:0.5}:r;
export const otRuleFor=(rules:OtRule[],department:string|undefined,employee?:string):OtRule|undefined=>{
 const dep=rules.find(r=>!r.employee&&r.department===(department||'')),own=employeeRuleOf(rules,employee);
 if(!own)return halfRate(dep);
 return halfRate({...(dep||defaultOtRule(department||'')),enabled:own.enabled,fixed25:own.fixed25,fixedDays:own.fixedDays,halfOt:own.halfOt,halfOtDays:own.halfOtDays,employee:own.employee,note:own.note,by:own.by,at:own.at});
};
export type OtParts={after:number;lunch:number;total:number};
// Minutes of OT of one day by a rule. last = last punch (minutes, may pass 1440), end = shift end (same scale), work = work minutes of the day, rest = weekly off / holiday (the whole day is OT),
// pairs = the in/out stretches of the day when it has more than one (the gap between two of them near the lunch time is the lunch actually taken).
export function otByRule(rule:OtRule,x:{last:number|null;end:number;work:number;rest:boolean;pairs?:{start:number;end:number}[];lunchStart:number;lunchEnd:number}):OtParts{
 if(!rule.enabled||rule.fixed25)return {after:0,lunch:0,total:0};
 const stay=x.rest?x.work:x.last==null?0:Math.max(0,x.last-x.end);
 const after=stay>=Math.max(1,rule.minimum)?floorStep(stay,rule.step):0;
 let lunch=0;
 if(rule.lunchExtra&&!x.rest&&x.pairs&&x.pairs.length>1){
  // the lunch is the longest gap that lies around the shift's lunch time
  let gap=0;for(let i=0;i+1<x.pairs.length;i++){const s=x.pairs[i].end,e=x.pairs[i+1].start;if(s>=x.lunchStart-120&&e<=x.lunchEnd+120)gap=Math.max(gap,e-s);}
  if(gap>0&&gap<rule.lunch)lunch=floorStep(rule.lunch-gap,rule.lunchStep);
 }
 return {after,lunch,total:after+lunch};
}
