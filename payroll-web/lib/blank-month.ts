import {monthDays,type AttendanceMonth,type Employee} from './payroll';
import {realResignDate} from './report-utils';
import {withTotals,type Mark} from './time-calc';

// An employee with no attendance record for the month (nobody punched, nothing was processed) is printed like the original does: absent on every day that has come, the weekly off marked WO*,
// before joining NJ and after leaving LF. Days that have not come yet stay empty. Used by the reports only; nothing is saved.
export function blankMonth(e:Employee,month:string,weeklyOff:number,layoff:Set<number>=new Set(),today=new Date(Date.now()-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,10)):AttendanceMonth{
 const doj=(e.doj||'').slice(0,10),dol=realResignDate(e).slice(0,10);
 const days=Array.from({length:monthDays(month)},(_,k)=>{
  const d=k+1,date=`${month}-${String(d).padStart(2,'0')}`;
  const m:Mark=doj&&date<doj?'NJ':dol&&date>dol?'LF':date>today?'':new Date(date+'T12:00:00Z').getUTCDay()===weeklyOff?'WO*':layoff.has(d)?'LO':'A';
  return {day:d,manualIn:'',manualOut:'',shift:'',first:m,second:m,ot:'',late:''};});
 return withTotals({employeeId:e.id,month,revision:0,days,totals:{worked:'',weeklyOff:'',holiday:'',leave:'',payable:'',absent:''},leaveLedger:[]} as unknown as AttendanceMonth);
}