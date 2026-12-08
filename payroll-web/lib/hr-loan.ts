import type {HrRecord} from './hrm';
export const loanPrincipal=(r:HrRecord)=>Number(r.data.amount||0)*(1+Number(r.data.interestPct||0)/100);
export function loanOutstanding(r:HrRecord,rows:HrRecord[],excludeMonth?:string){return Math.max(0,loanPrincipal(r)-rows.filter(p=>p.module==='loan-payment'&&p.data.loanId===r.id&&p.status==='approved'&&(!excludeMonth||(p.data.sourceSalary?String(p.data.month)<excludeMonth:String(p.data.month)<=excludeMonth))).reduce((s,p)=>s+Number(p.data.amount||0),0));}

export const loanSkipped=(r:HrRecord,month:string)=>String(r.data.skipMonths||'').split(/[\s,;]+/).includes(month);
// The instalment taken in a month: nothing when that month is skipped (the balance simply stays and is taken in later months).
export const loanInstallment=(r:HrRecord,rows:HrRecord[],month:string)=>loanSkipped(r,month)?0:Math.min(loanOutstanding(r,rows,month),Number(r.data.emi||0));
