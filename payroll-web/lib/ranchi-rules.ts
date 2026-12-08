import type {Employee,AttendanceMonth} from './payroll';
import type {SalarySnapshot} from './backup';
import {monthFigures} from './time-calc';
import {activeRules} from './rules';

// Ranchi salary rules (HR team, 13 Oct 2026) - see components/reports/ranchi-reports.tsx for how they are reported.
// The numbers are company settings (Company HR & Payroll Rules > Ranchi Unit 3: 5-day scheme, lib/rules.ts); their defaults are the HR team's figures.
export const ranchiRules=()=>{const r=activeRules();return {FIVE_DAY_NET_ABOVE:r.fiveDay.netAbove,FIVE_DAY_ATTENDANCE:r.fiveDay.attendance,FIVE_DAYS:r.fiveDay.days,SETTLE_NET_FROM:r.settle.netFrom,SETTLE_NET_TO:r.settle.netTo,SETTLE_DAYS:r.settle.days};};
export const isUnit3=(e:Employee)=>/(^|[^0-9a-z])(3|iii)([^0-9a-z]|$)/i.test(e.location||'');
export const todayISO=()=>new Date(Date.now()-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,10);
// days of the month up to today (the whole month for a past month)
export function elapsed(month:string,now:string=todayISO()){const [y,m]=month.split('-').map(Number),last=new Date(Date.UTC(y,m,0)).getUTCDate(),t=now;return t.slice(0,7)<month?0:t.slice(0,7)===month?Math.min(last,Number(t.slice(8,10))):last;}
export const dayRate=(s?:SalarySnapshot)=>s&&s.payableDays&&s.gross!=null?s.gross/s.payableDays:0;
export const advanceOf=(s?:SalarySnapshot)=>(s?.deductions||[]).filter(d=>d.label.trim().toUpperCase()==='ADVANCE').reduce((n,d)=>n+(d.amount||0),0);
export type Five={eligible:boolean;why:string;present:number;elapsed:number;net:number;paid:number;rate:number};
export function fiveDay(e:Employee,month:string,a:AttendanceMonth|undefined,s:SalarySnapshot|undefined,now?:string):Five{
 const {FIVE_DAY_NET_ABOVE,FIVE_DAY_ATTENDANCE,FIVE_DAYS}=ranchiRules(),el=elapsed(month,now),present=a?monthFigures(a.days).present:0,net=s?.net??0,paid=s?.payableDays??0,rate=dayRate(s);
 const base={present,elapsed:el,net,paid,rate};
 if(!isUnit3(e))return {...base,eligible:false,why:'Not Unit 3'};
 if(!s)return {...base,eligible:false,why:'No salary for the month'};
 if(!(net>FIVE_DAY_NET_ABOVE))return {...base,eligible:false,why:`Net payable not above ${FIVE_DAY_NET_ABOVE}`};
 if(!el||present<FIVE_DAY_ATTENDANCE*el)return {...base,eligible:false,why:`Present ${present} of ${el} days, less than ${FIVE_DAY_ATTENDANCE*100}%`};
 if(paid<=FIVE_DAYS)return {...base,eligible:false,why:`Paid days not more than ${FIVE_DAYS}`};
 return {...base,eligible:true,why:''};
}
