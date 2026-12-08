// Night-duty deduction of a month, for the salary sheets (requirement of the HR team: the deduction is shown in the sheet's Night Hours column, not taken off the P.day hours).
// The day's saved Work hours already have the deduction taken off (time-calc.ts nightDeduct: the day after a night duty, arrival after 10:05 -> at least 1.5 hours), so the sheet adds it back to the hours
// of the P.day and lists the same minutes as Night Hours (deducted at per day rate x hours / 8). Holiday (HD) days are paid in their own column and carry no night deduction.
import {nightDeduct} from './time-calc';
import type {AttendanceDay} from './payroll';
const mins=(s?:string)=>{const m=/^(\d{1,3}):(\d{2})$/.exec(s||'');return m?Number(m[1])*60+Number(m[2]):0;};
export function nightDeductOfMonth(days:AttendanceDay[]):number{
 const byDay=new Map(days.map(d=>[d.day,d]));let total=0;
 for(const d of days){if(!mins(d.workHours)||d.first==='HD'||d.second==='HD')continue;total+=nightDeduct(byDay.get(d.day-1),d);}
 return total;
}
