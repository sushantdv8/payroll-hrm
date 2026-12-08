import {useQueries,useQuery} from '@tanstack/react-query';
import type {Employee} from '@/lib/payroll';
import {trimCell} from '@/lib/masters';
import {dMonY} from '@/lib/report-utils';
import type {ReportContext,ReportPage} from './report-form';
import {masterQuery,salaryQuery,dMonYSlash} from './salary-reports';

// Reports > Muster Roll > Form 14 - Leave with Wages Register (original format): one landscape page per employee for the calendar year (January - December of the chosen month's year),
// 23 columns like the original's Crystal printout. Per month: wages earned (the saved gross), days worked (the saved paid days), the normal rate of wages per day
// (monthly rate / 30; a daily-rate employee's own rate). Leave earned = total days worked / 20 (the Factories Act: one day for every twenty days worked), to the half day.
const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
// Column widths of the original's page (points of its drawing), used as proportions.
const COLS=[29,100,67,36,35,36,46,44,51,81,38,72,43,42,52,44,57,80,60,40,37,35,69];
const TOTAL=COLS.reduce((a,b)=>a+b,0);
const half=(v:number)=>Math.floor(v*2+1e-9)/2;
const f1=(v:number)=>v.toFixed(1);

function Sheet({ctx,e,year}:{ctx:ReportContext;e:Employee;year:string}){
 const last=Number(ctx.month.slice(0,4))===Number(year)?Number(ctx.month.slice(5,7)):12;
 const months=Array.from({length:last},(_,i)=>`${year}-${String(i+1).padStart(2,'0')}`);
 const sal=useQueries({queries:months.map(m=>salaryQuery(ctx.dataset,m))});const rates=useQuery(masterQuery(ctx.dataset,'tbsal'));
 if(sal.some(q=>q.isPending)||rates.isPending)return <p className="rpt-loading">Loading the salaries of {e.name}…</p>;
 const failed=sal.find(q=>q.error)?.error||rates.error;if(failed)return <p>The salaries could not be loaded: {(failed as Error).message}</p>;
 const key=String(e.sourceKey||e.id);
 const tbsal=(rates.data?.rows||[]).filter(r=>trimCell(r.values.emp_code)===key).reduce((s,r)=>s+(Number(trimCell(r.values.rt1))||0),0);
 const daily=e.salaryMode==='Daily';
 const perDay=(own:number)=>{const total=own>0?own:tbsal;return total>0?Math.round(daily?total:total/30):0;};
 const lines=months.map((m,i)=>{const s=sal[i].data?.salaries.find(v=>v.employeeId===e.id);
  if(!s)return {name:MONTHS[i],has:false,wages:0,days:0,rate:0};
  return {name:MONTHS[i],has:true,wages:s.gross??0,days:s.payableDays??0,rate:perDay(s.earnings.filter(l=>l.label!=='O.T. Amount').reduce((a,l)=>a+(l.rate||0),0))};});
 const worked=lines.reduce((a,l)=>a+l.days,0);const earned=half(worked/20);
 const open=ctx.rows.find(r=>trimCell(r.values.yr)===year&&trimCell(r.values.emp_code)===key)?.values;const due=Number(trimCell(open?.EL))||0;
 const availed=0;const balance=due+earned-availed;
 const gone=(e.resignDate||'').slice(0,10);const discharge=/^\d{4}-\d{2}-\d{2}$/.test(gone)&&gone<'2099'?dMonY(gone):'';
 const rot=(t:string)=><div className="f14-rot">{t}</div>;
 return <div className="f14">
  <div className="f14-top">
   <div className="f14-l"><div><span>S.No.</span><i>{e.paycode}</i></div><div><span>Department</span><i>{e.department}</i></div><div><span>Serial No. in Register Adult/Child Worker</span><i/></div><div><span>Date of Entry into Service</span><i>{e.doj?dMonY(e.doj):''}</i></div></div>
   <div className="f14-c"><div className="f14-form">Form No. 14</div><div className="f14-rule">(Rule No. 102)</div><div className="f14-title">LEAVE WITH WAGES REGISTERS</div><div className="f14-fac"><span>NAME OF FACTORY</span><i>{ctx.company.name}</i></div></div>
   <div className="f14-r"><div><span>No.</span><i>{e.paycode}</i></div><div><span>Name</span><i>{e.name}</i></div><div><span>Father&apos;s Name</span><i>{e.fatherName}</i></div><div><span>Date of Discharge .</span><i>{discharge}</i></div><div className="f14-lieu">Date and Amount of Payment made in<br/>Lieu of leave due</div></div>
  </div>
  <table className="f14-t"><colgroup>{COLS.map((w,i)=><col key={i} style={{width:`${(w/TOTAL*100).toFixed(3)}%`}}/>)}</colgroup>
   <thead>
    <tr><th rowSpan={2}>{rot('Calender year of service')}</th><th rowSpan={2} className="f14-wp"><div>Wages period</div><div className="f14-from"><b>From</b><span>Jan. {year}</span></div><div className="f14-from"><b>To</b></div><div className="f14-from"><b>Dec.</b><span>{year}</span></div></th><th rowSpan={2}>{rot('Wages earned during the Wages Period')}</th>
     <th colSpan={4}>No. of days worked<br/>during the calender year</th><th rowSpan={2}>{rot('Total of columns 4 to 7')}</th><th colSpan={2}>Leave of Credit</th><th rowSpan={2}>{rot('Total of columns 9 to 10')}</th><th rowSpan={2}>{rot('Whether leave in accordance with scheme under sec. 79(8) was refused')}</th><th colSpan={3}>Leave Enjoyed</th>
     <th rowSpan={2}>{rot('Balance of leave to credit')}</th><th rowSpan={2}>{rot('Normal rate of wages per month/P.W.D.')}</th><th rowSpan={2}>{rot('Cash equivalent of advantage accounting through concessional rate of food against & other articles')}</th><th rowSpan={2}>{rot('Rate of wages for the leave period (Total of other articles)')}</th><th rowSpan={2} className="f14-b">CL</th><th rowSpan={2} className="f14-b">SL</th><th rowSpan={2}/><th rowSpan={2} className="f14-rem">Remarks</th></tr>
    <tr><th>{rot('No. of days work per')}</th><th>{rot('No. of days lays of')}</th><th>{rot('No. of days maternity leave')}</th><th>{rot('No. of days of leave enjoyed E/L')}</th><th className="f14-s">Balance of leave from proceeding year</th><th className="f14-s">Leave earned during the year mentioned in column</th><th>From</th><th>To</th><th>No. of Days</th></tr>
    <tr className="f14-n">{Array.from({length:23},(_,i)=><th key={i}>{i+1}</th>)}</tr>
   </thead>
   <tbody>
    <tr className="f14-r0"><td/><td/><td/><td/><td/><td/><td/><td/><td className="c">{due?f1(due):''}</td>{Array.from({length:14},(_,i)=><td key={i}/>)}</tr>
    {lines.map(l=><tr key={l.name}><td/><td className="l">{l.name}</td><td className="c">{l.has&&l.wages?String(Math.round(l.wages)):''}</td><td className="c">{l.has&&l.days?f1(l.days):''}</td><td/><td/><td/><td className="c">{l.has&&l.days?f1(l.days):''}</td><td/><td/><td/><td/><td/><td/><td/><td/><td className="c">{l.has&&l.rate?String(l.rate):''}</td>{Array.from({length:6},(_,k)=><td key={k}/>)}</tr>)}
    {Array.from({length:12-lines.length},(_,i)=><tr key={'x'+i}><td/><td className="l">{MONTHS[lines.length+i]}</td>{Array.from({length:21},(_,k)=><td key={k}/>)}</tr>)}
    <tr className="f14-last">{Array.from({length:23},(_,i)=><td key={i}/>)}</tr>
   </tbody></table>
  <div className="f14-foot">
   <div className="f14-sum"><div><span>Total Days Worked</span><b>{worked?f1(worked):''}</b></div><div><span>Leave Due (Prv.Yr)</span><b>{due?f1(due):''}</b></div><div><span>Leave Earned</span><b>{earned?f1(earned):''}</b></div><div><span>Leave Availed</span><b>{availed?f1(availed):''}</b></div><div><span>Balance Leave</span><b>{balance?f1(balance):''}</b></div></div>
   <div className="f14-note">Note :- Seperate Page will be alloted to each work</div>
   <div className="f14-pd">Print date<span>{ctx.printDate?dMonYSlash(ctx.printDate):''}</span></div>
   <div className="f14-sig">Signature of Employee Receive Leave Book</div>
  </div>
 </div>;}

export function form14WagesPages(ctx:ReportContext):ReportPage[]{
 const year=ctx.month.slice(0,4);
 return ctx.employees.map(e=>({key:'f14w'+e.id,orientation:'landscape' as const,tree:`${e.paycode} · ${e.name}`,node:<Sheet ctx={ctx} e={e} year={year}/>}));
}
