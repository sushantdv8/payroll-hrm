import {form14WagesPages} from './form14-wages';
import {activeRules} from '@/lib/rules';
import {handOrMachine,markShown} from '@/lib/multi-punch';
import {toast} from 'sonner';
import type {AttendanceMonth,Employee} from '@/lib/payroll';
import {exportExcel,requestJson} from '@/lib/client-api';
import {dMonY,dmy,monthLabel} from '@/lib/report-utils';
import {trimCell,type MasterRow} from '@/lib/masters';
import {classifyDay,worstTone,type DayKind,type Tone} from '@/lib/smart-report';
import {afterShiftMinutes,calcPunchDay,defaultShift,lateOf as lateMinutes,marksNeedWork,monthFigures,nightDeduct,shiftRulesFrom} from '@/lib/time-calc';
import {dutyDays} from '@/lib/biometric';
import type {ReportConfig,ReportContext,ReportOption,ReportPage} from './report-form';
import type {SmartSpec} from './smart-table';
import {ranchiOptions} from './ranchi-reports';
import {DailyDetail} from './daily-detail';
import {EmployeeCell,Header,LEAVE,chunk,dayMark,extraOf,halves,hhmm,listName,markCounts,minutes,monthDaysOf,n2,nz,tablePages} from './report-parts';
import type {ReactNode} from 'react';

const ALL_FILTERS=['company','subCompany','location','dhead','department','designation','category','salaryGrade','leaveGrade','shift'] as const;
const range=(ctx:ReportContext)=>{const n=monthDaysOf(ctx.month);const from=Math.max(1,ctx.dayFrom),to=Math.min(n,ctx.dayTo);return Array.from({length:Math.max(0,to-from+1)},(_,k)=>from+k);};
const fullMonth=(ctx:ReportContext)=>ctx.dayFrom<=1&&ctx.dayTo>=monthDaysOf(ctx.month);
function totalsFor(ctx:ReportContext,e:Employee){const a=ctx.attendance.get(e.id);const c=markCounts(a,ctx.dayFrom,ctx.dayTo);const t=a?.totals;const stored=fullMonth(ctx)&&t;
 // Printed like the original register: one decimal, blank for zero.
 const f1=(v:number|string)=>v===''||!Number(v)?'':Number(v).toFixed(1);
 const pick=(k:keyof NonNullable<typeof t>,fallback:number)=>f1(stored&&t![k]!==''?t![k]:fallback);
 return {WD:pick('worked',(c.P||0)+(c.OD||0)),AB:pick('absent',c.A||0),WO:pick('weeklyOff',c.WO||0),HD:pick('holiday',c.HD||0),EL:f1(c.EL||0),CL:f1(c.CL||0),SL:f1(c.SL||0),LO:f1(c.LO||0),PD:stored&&t!.payable!==''?f1(t!.payable):''};}
function workingHours(ctx:ReportContext){const codes=ctx.employees.map(e=>extraOf(ctx,e)?.sft).filter(Boolean) as string[];const top=codes.sort((a,b)=>codes.filter(v=>v===b).length-codes.filter(v=>v===a).length)[0];const s=ctx.lists.tbshift?.find(x=>x.code===top)||ctx.lists.tbshift?.[0];
 return s?{start:trimCell(s.values.sft_bg),end:trimCell(s.values.sft_en),lunch:trimCell(s.values.sft_lunch)}:null;}

// Form No. 12 (Muster Roll) printed like the original's (Crystal Reports) register: A4 landscape, six employees to a page, every line and text placed to the point (reports.css, .mr).
// The 31 day columns (the last one, after day 30, is narrow) and the eight totals are the original's column edges; a row is 73.5 pt high with a dotted line under the first half.
const MR_X=[18.4,34.0,117.2,137.2,156.4,173.2,190.8,209.2,226.8,244.4,262.8,281.2,298.0,317.2,334.8,353.2,371.6,389.2,406.8,425.2,443.6,461.2,478.8,497.2,514.8,532.4,550.8,569.2,586.0,605.2,624.4,642.0,659.6,675.8,697.2,716.4,735.6,754.8,771.6,787.6,802.0,823.1];
const MR_ROW0=117.5,MR_PITCH=73.5,MR_PER_PAGE=6,MR_TOTALS=['WD','AB','WO','HD','EL','CL','SL','P.Day'] as const;
const hmText=(m:number)=>`${Math.floor(m/60)}:${String(m%60).padStart(2,'0')}`;
function musterHours(ctx:ReportContext){const codes=ctx.employees.map(e=>extraOf(ctx,e)?.sft).filter(Boolean) as string[];const top=codes.sort((a,b)=>codes.filter(v=>v===b).length-codes.filter(v=>v===a).length)[0];
 const s=ctx.lists.tbshift?.find(x=>x.code===top)||ctx.lists.tbshift?.[0];if(!s)return null;
 const m=(v:string|null|undefined)=>{const r=/^(\d{1,2}):(\d{2})/.exec(trimCell(v||''));return r?Number(r[1])*60+Number(r[2]):null;};
 const start=m(s.values.sft_bg),end=m(s.values.sft_en),lunch=Number(trimCell(s.values.sft_lunch))||0,grace=Number(trimCell(s.values.sft_lateg))||0;if(start==null||end==null)return null;
 const ls=start+Math.max(0,Math.floor((end-start-lunch)/2));const ampm=(v:number)=>v>=720?'P.M.':'A.M.';
 const off=Number(extraOf(ctx,ctx.employees[0])?.wkOff||0),week=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
 return {commence:`${hmText(start)}${grace?'-'+hmText(start+grace):''} ${ampm(start)}`,lunch:lunch?`Lunch ${hmText(ls)} -${hmText(ls+lunch)}`:'',complete:`${hmText(end)} ${ampm(end)}`,days:off===0?'Mon-Saturday':`${week[(off+1)%7].slice(0,3)}-${week[(off+6)%7]}`};}
function musterPages(ctx:ReportContext):ReportPage[]{
 const days=range(ctx);const wh=musterHours(ctx);const groups=chunk(ctx.employees,MR_PER_PAGE);const shown=new Set(days);
 const t=(cls:string,left:number,top:number,text:ReactNode,size:number,extra?:Record<string,string|number>)=><span className={'mr-t '+cls} style={{left:left+'pt',top:top+'pt',fontSize:size+'pt',...extra}}>{text}</span>;
 const centre=(cls:string,x0:number,x1:number,top:number,text:ReactNode,size:number)=>t('mr-c '+cls,x0,top,text,size,{width:(x1-x0)+'pt'});
 const right=(x1:number,top:number,text:ReactNode,size:number)=>t('mr-r',x1-60,top,text,size,{width:'60pt'});
 const V=(x:number,top:number,h:number,key:string)=><i key={key} className="mr-v" style={{left:(x-.5)+'pt',top:top+'pt',height:h+'pt'}}/>;
 const H=(x0:number,x1:number,y:number,w:number,key:string,cls='')=><i key={key} className={'mr-h '+cls} style={{left:x0+'pt',width:(x1-x0)+'pt',top:(y-w/2)+'pt',height:w+'pt'}}/>;
 const dayCol=(d:number)=>[MR_X[1+d],MR_X[2+d]] as const;   // day 1 .. 31
 return groups.map((group,p)=>({key:'m'+p,orientation:'landscape' as const,trees:group.map(e=>e.paycode),node:<div className="mr">
  {t('mr-b',561.8,18.3,'WORKING HOURS',8)}
  {centre('mr-b',300,477,19.6,'FORM No. 12',13.5)}{centre('',300,477,36.4,'( RULE No. 78)',9)}{centre('mr-b',300,477,49,'Register of Adult worker prescribed',9.8)}{centre('mr-b',300,477,62,'under section 62 of the Act',9.8)}
  {t('',18.4,42,'Name of the Factory',9)}{t('mr-b',117.2,41.4,ctx.company.name,8.8)}{t('',18.4,55.6,'Place Where situated',9)}{t('mr-w',117.2,56.4,ctx.company.address,9,{width:'150pt',lineHeight:'11.8pt'})}
  {t('',18.4,86.9,`Attendance Detail for the month of ${monthLabel(ctx.month)}${fullMonth(ctx)?'':` (days ${days[0]}–${days.at(-1)})`}`,8.9)}
  <div className="mr-box" style={{left:'492.15pt',top:'31.3pt',width:'230.5pt',height:'58pt'}}/>{H(493.3,723.3,52.9,1,'wh')}{V(565.2,31.3,56.8,'wv1')}{V(659.6,32.1,56.8,'wv2')}
  {centre('',493,565,35.4,<>Time of Commenc<br/>ement of work</>,7,)}{centre('',565,659,34.6,'Rest period',7)}{centre('',660,723,35.4,<>Time of Comple<br/>tion of work</>,7)}
  {wh&&<>{t('',wh.commence.length>14?496:500.5,60.3,wh.commence,8)}{t('',568.4,56.2,wh.lunch,7)}{t('',666,59.5,wh.complete,8)}{t('',496.7,77.2,wh.days,8.9)}</>}
  {t('',735.6,84.2,`Page No.`,7.1)}{right(823.1,85.1,p+1,8)}
  {H(18.4,823.1,101,1.5,'t1')}{H(18.4,823.1,116.8,1.5,'t2')}{H(18.4,823.1,117.5,1,'t3')}
  {MR_X.map((x,i)=>V(x,101.7,15.1,'hv'+i))}
  {t('',20.4,104.2,'Sno.',7.1)}{t('',36.7,104.2,'Employee Details',7.1)}
  {days.map(d=>{const [a,b]=dayCol(d);return <span key={'hd'+d}>{centre('mr-b',a,b,104.3,d,7.1)}</span>;})}
  {MR_TOTALS.map((h,i)=><span key={h}>{centre('',MR_X[33+i],MR_X[34+i],104.2,h,7.1)}</span>)}
  {group.map((e,k)=>{const top=MR_ROW0+k*MR_PITCH,a=ctx.attendance.get(e.id);const byDay=new Map((a?.days||[]).map(d=>[d.day,d]));const tot=totalsFor(ctx,e);const x=extraOf(ctx,e);const row=(dy:number)=>top+dy;
   const lo=a?markCounts(a,ctx.dayFrom,ctx.dayTo).LO||0:0;
   return <span key={e.id}>
    {MR_X.map((cx,i)=>V(cx,top+.8,72,'v'+i))}{H(18.4,823.1,top+MR_PITCH,1,'b')}{H(117.3,823.1,top+21.8,1,'d','mr-dot')}
    {centre('',MR_X[0],MR_X[1],row(3.4),p*MR_PER_PAGE+k+1,7.1)}{centre('',MR_X[0],MR_X[1],row(23.7),listName(ctx,'tbshift',x?.sft),7.1)}
    {t('',35.6,row(4.4),e.paycode,8)}{t('',74,row(5.9),e.cardNo,7.1)}
    {t('mr-clip',35.6,row(15.6),e.name,7.1,{width:'81pt'})}{t('mr-clip',35.6,row(27.1),e.fatherName,7.1,{width:'81pt'})}
    {t('mr-mono mr-clip',35.6,row(41.7),e.designation,7.5,{width:'81pt'})}
    {t('',35.6,row(52.7),'PF No.',7.1)}{t('',65.2,row(52.7),x?.pfNo||'',7.1)}{t('',35.6,row(65),'ESI No.',7.1)}{t('',66.7,row(63.2),x?.esiNo||'',7.1)}
    {e.doj&&t('mr-rot',24.5,row(72.3),dMonY(e.doj),7.1)}
    {days.map(d=>{const [ca,cb]=dayCol(d),day=byDay.get(d);return <span key={'c'+d}>{centre('',ca,cb,row(2.4),day?halves(day)[0]:'',7.1)}{centre('',ca,cb,row(23.7),day?halves(day)[1]:'',7.1)}</span>;})}
    {[tot.WD,tot.AB,tot.WO,tot.HD,tot.EL,tot.CL,tot.SL,tot.PD].map((v,i)=><span key={'t'+i}>{v&&right(MR_X[34+i],row(2.4),v,7.1)}</span>)}
    {centre('',MR_X[33],MR_X[34],row(59.9),'OL',7.1)}{lo>0&&centre('',MR_X[35],MR_X[36],row(59.9),'LO '+lo.toFixed(1),7.1)}
   </span>;})}
  {centre('',540,590,575.7,p+1,8)}
 </div>}));
}function musterExcel(ctx:ReportContext){const days=range(ctx);return [['Sno','Paycode','Card No.','Employee Name','Father/Husband','Designation',...days.map(String),'WD','AB','WO','HD','EL','CL','SL','LO','P.Day'],...ctx.employees.map((e,i)=>{const a=ctx.attendance.get(e.id);const m=new Map((a?.days||[]).map(d=>[d.day,d]));const t=totalsFor(ctx,e);return [i+1,e.paycode,e.cardNo,e.name,e.fatherName,e.designation,...days.map(d=>dayMark(m.get(d))),t.WD,t.AB,t.WO,t.HD,t.EL,t.CL,t.SL,t.LO,t.PD];})];}

function form14Pages(ctx:ReportContext):ReportPage[]{
 const year=ctx.month.slice(0,4);const openings=new Map(ctx.rows.filter(r=>trimCell(r.values.yr)===year).map(r=>[trimCell(r.values.emp_code),r.values]));
 return chunk(ctx.employees,3).map((group,p)=>({key:'f'+p,orientation:'portrait',tree:group[0]?.paycode,node:<><Header ctx={ctx} title="FORM No. 14" subtitle={`Register of Leave with Wages · ${monthLabel(ctx.month)}`} page={p+1}/>
  {group.map(e=>{const a=ctx.attendance.get(e.id);const c=markCounts(a);const open=openings.get(String(e.sourceKey||e.id));const dates=(code:string)=>(a?.days||[]).filter(d=>halves(d).includes(code)).map(d=>d.day+(halves(d).filter(h=>h===code).length===1?'½':'')).join(', ');
   return <div key={e.id} style={{marginBottom:'8mm'}}><div className="rpt-kv"><b>Name</b><span>{e.name} ({e.paycode})</span><b>Father / Husband</b><span>{e.fatherName||'—'}</span><b>Designation</b><span>{e.designation||'—'}</span><b>Date of Joining</b><span>{dmy(e.doj)||'—'}</span></div>
    <table><thead><tr><th>Leave</th><th className="num">Opening ({year})</th><th className="num">Taken in {monthLabel(ctx.month)}</th><th>Dates</th></tr></thead><tbody>{LEAVE.map(code=><tr key={code}><td>{code}</td><td className="num">{open?trimCell(open[code]):''}</td><td className="num">{nz(c[code]||0)}</td><td>{dates(code)}</td></tr>)}</tbody></table></div>;})}
  <p className="subtle">Opening values are the saved Leave Opening entries. Balances are not calculated.</p></>}));
}
function leaveDetailRows(ctx:ReportContext){const rows:{e:Employee;day:number;half:string;code:string}[]=[];for(const e of ctx.employees){const a=ctx.attendance.get(e.id);for(const d of a?.days||[]){if(d.day<ctx.dayFrom||d.day>ctx.dayTo)continue;const [f,s]=halves(d);if(f&&f===s&&LEAVE.includes(f))rows.push({e,day:d.day,half:'Full day',code:f});else{if(LEAVE.includes(f))rows.push({e,day:d.day,half:'1st half',code:f});if(LEAVE.includes(s))rows.push({e,day:d.day,half:'2nd half',code:s});}}}return rows;}
const dateOf=(ctx:ReportContext,day:number)=>`${String(day).padStart(2,'0')}/${ctx.month.slice(5,7)}/${ctx.month.slice(0,4)}`;

export const musterConfig:ReportConfig={attendanceSource:true,period:'month-days',filters:[...ALL_FILTERS],sex:true,withLeft:true,options:[
 {value:'muster',label:'Muster Roll',needs:['attendance'],build:musterPages,excel:musterExcel},
 {value:'form14',label:'Form14(Leave Register)',needs:['attendance'],table:'tblvopen1',build:form14Pages},
 {value:'form14w',label:'Form 14 - Leave with Wages Register (original format)',table:'tblvopen1',note:'One landscape page per employee for the calendar year of the chosen month (January to that month): wages earned, days worked, normal rate per day, leave earned (days worked / 20), leave due and balance. Leave availed is not filled in.',build:form14WagesPages},
 {value:'leave',label:'Leave Detail',needs:['attendance'],build:ctx=>{const rows=leaveDetailRows(ctx);return tablePages(ctx,{key:'ld',title:'Leave Detail',subtitle:`For the month of ${monthLabel(ctx.month)}`,perPage:32,columns:[{h:'Sno',cls:'c'},{h:'Paycode'},{h:'Employee Name'},{h:'Department'},{h:'Date',cls:'c'},{h:'Day'},{h:'Leave',cls:'c'}],rows:rows.map((r,i)=>[i+1,r.e.paycode,r.e.name,r.e.department,dateOf(ctx,r.day),r.half,r.code])});},
  excel:ctx=>[['Sno','Paycode','Employee Name','Department','Date','Day','Leave'],...leaveDetailRows(ctx).map((r,i)=>[i+1,r.e.paycode,r.e.name,r.e.department,dateOf(ctx,r.day),r.half,r.code])]},
]};

// Attendence Register in the printed layout of the original software (Crystal Reports): 31 day columns with the weekday under the number, an employee line (PayCode,
// Cardno, Name, Shift, Desig, Paid / Work Days) and six rows per day (1 In Time, 2 Out Time, 3 Total working hours, 4 Late Hours, 5 O.T. hours, 6 Attendance status),
// on the right the month's counts (WO HD EL CL SL OL, blank when there are none) and the hour totals; five employees per landscape page.
// Widths (pt) of the 31 day columns of the original's page.
const CR_DAY_PT=[23.75,23.75,25.65,23.75,22.3,23.3,25.65,23.75,23.75,23.75,22.8,22.8,22.8,24.7,22.8,22.8,22.8,23.75,21.85,24.7,25.65,25.65,24.7,26.6,21.85,23.75,22.8,21.85,25.65,24.7,23.75];
// withDed: a seventh row "Deducted hours" under each employee (the hours taken off that day: break deduction + night duty), and its total on the right
const monthlyRegisterDed=(ctx:ReportContext)=>monthlyRegister(ctx,true);
function monthlyRegister(ctx:ReportContext,withDed=false):ReportPage[]{
 const days=range(ctx);const full=fullMonth(ctx);const [yy,mm]=ctx.month.split('-').map(Number);const monthLen=monthDaysOf(ctx.month);
 const slots=full?Array.from({length:31},(_,k)=>k+1):days;   // the original always prints 31 day columns
 const wd=(d:number)=>d>monthLen?'':new Date(Date.UTC(yy,mm-1,d)).toLocaleDateString('en-US',{weekday:'short',timeZone:'UTC'});
 const mon=monthLabel(ctx.month);const printed=dMonY(ctx.printDate).replace(/-/g,'/');
 const one=(v:number)=>v?v.toFixed(1):'',hm=(v:number)=>hhmm(v)||'0:00';
 const counters=['WO','HD','EL','CL','SL','OL'];const hourLabels=['T.hrs','Ot.hrs','Lt.hrs'];
 // The original's day columns are not all the same width (its page is cut on a coarse grid): a full month takes those widths, a part of the month shares the room evenly.
 const dayWidth=(d:number)=>`${(full?CR_DAY_PT[d-1]*25.4/72:260.4/Math.max(1,slots.length)).toFixed(3)}mm`;
 const parts=chunk(ctx.employees,5);if(!parts.length)parts.push([]);
 const block=(e:Employee)=>{
  const a=ctx.attendance.get(e.id);const m=new Map((a?.days||[]).map(d=>[d.day,d]));const t=totalsFor(ctx,e);const c=markCounts(a,ctx.dayFrom,ctx.dayTo);
  const shift=a?.days.find(d=>d.shift)?.shift||listName(ctx,'tbshift',extraOf(ctx,e)?.sft);
  const sum=(key:'workHours'|'late'|'ot')=>days.reduce((s,d)=>{const x=m.get(d);return s+minutes(key==='late'?(x?.late||x?.sourceLateHours):x?.[key]);},0);
  const work=sum('workHours');const hours=[hm(work),hm(sum('ot')),hm(sum('late'))];
  // Paid days as the original prints them: with recorded working hours they come from the hours (lib/time-calc.ts monthFigures, "paid days"), else from the paid marks.
  // The saved P.Day of a full month is kept when it is the original's own (it is not the paid marks, which an earlier calculation of this app saved).
  const marksPaid=['P','OD','WO','HD',...LEAVE].reduce((s,k)=>s+(c[k]||0),0);
  const fig=monthFigures((a?.days||[]).filter(d=>d.day>=ctx.dayFrom&&d.day<=ctx.dayTo));
  const byHours=fig.work>0?fig.payable:null;const stored=full&&typeof a?.totals.payable==='number'?a.totals.payable:null;
  const paid=stored!==null&&(byHours===null||stored!==marksPaid)?stored:byHours??marksPaid;
  const count=(code:string)=>code==='OL'?['PL','CO','MT','SP'].reduce((s,k)=>s+(c[k]||0),0):c[code]||0;   // OL: the other leaves
  const dedOf=(d:number)=>{const x=m.get(d);return x?(x.deduct||0)+nightDeduct(m.get(d-1),x):0;};
  const dedTotal=withDed?days.reduce((s,d)=>s+dedOf(d),0):0;
  const cell=(r:number,d:number)=>{const x=m.get(d);if(!x||d>monthLen)return '';
   if(r===6)return dedOf(d)?hhmm(dedOf(d)):'';
   if(r===0)return handOrMachine(x.manualIn,x.machineIn,x.punches);if(r===1)return handOrMachine(x.manualOut,x.machineOut,x.punches);if(r===2)return x.workHours||'';
   if(r===3)return x.late||x.sourceLateHours||'';if(r===4)return x.ot||'';return x.first||x.second?`${markShown(x.first||'-')}-${markShown(x.second||'-')}`:'';};
  return <tbody key={e.id}>
   <tr className="cr-info"><td colSpan={slots.length+1}><div className="cr-f">
    <span className="cr-l" style={{left:0}}>PayCode:</span><span className="cr-v" style={{left:'22.1mm'}}>{e.paycode}</span>
    <span className="cr-l" style={{left:'39.5mm'}}>Cardno:</span><span className="cr-v" style={{left:'55.6mm'}}>{e.cardNo}</span>
    <span className="cr-l" style={{left:'73.7mm'}}>Name:</span><span className="cr-n" style={{left:'89.8mm'}}>{e.name}</span>
    <span className="cr-l" style={{left:'155.5mm'}}>Shift:</span><span className="cr-v" style={{left:'171.6mm'}}>{shift}</span>
    <span className="cr-l" style={{left:'181.6mm'}}>Desig:</span><span className="cr-v" style={{left:'198.5mm'}}>{e.designation}</span>
    <b className="cr-pw" style={{left:'239.7mm'}}>Paid/Work Days</b></div></td>
    <td className="cr-pn">{paid.toFixed(1)}</td><td className="cr-pn">{t.WD||'0.0'}</td></tr>
   {(withDed?[0,1,2,3,4,5,6]:[0,1,2,3,4,5]).map(r=><tr key={r} className={r===(withDed?6:5)?'cr-last':''}><td className="cr-lab">{r+1}</td>{slots.map(d=><td key={d}>{r===5?<span className="cr-st">{cell(r,d)}</span>:cell(r,d)}</td>)}
    <td className="cr-cnt"><b>{counters[r]}</b><span>{r===6?'':one(count(counters[r]))}</span></td>
    <td className="cr-hrs">{r===6?<span title="Total deducted hours"><b>Ded</b> {hm(dedTotal)}</span>:r%2===0?<b>{hourLabels[r/2]}</b>:hours[(r-1)/2]}</td></tr>)}
  </tbody>;};
 return parts.map((part,p)=>({key:`mr-${p}`,orientation:'landscape' as const,tree:part[0]?.paycode||`Page ${p+1}`,trees:part.map(e=>e.paycode),node:<div className="rpt-cr">
  <div className="cr-head"><div className="cr-co">{ctx.company.name}</div><div className="cr-ad">{ctx.company.address}</div><div className="cr-tt">Attendance Register for the month of {mon}</div>
   {printed&&<div className="cr-pd"><span>Print date</span><span>{printed}</span></div>}</div>
  <div className="cr-lg">1.In Time 2.Out Time 3.Total working hours 4.Late Hours 5.O.T.hours 6.Attendance status{withDed?' 7.Deducted hours':''}</div>
  <table className="cr-t"><colgroup><col style={{width:'5.4mm'}}/>{slots.map(d=><col key={d} style={{width:dayWidth(d)}}/>)}<col style={{width:'8.7mm'}}/><col style={{width:'9.4mm'}}/></colgroup>
   <thead><tr><th/>{slots.map(d=><th key={d}><b>{d}</b><span>{wd(d)}</span></th>)}<th><b>Atd<br/>Tot</b></th><th><b>Hrs.<br/>Tot.</b></th></tr></thead>
   {part.map(block)}</table>
  <div className="cr-foot">{p+1}</div></div>}));}
// (Monthly/Periodically is built below, after the day-wise helpers it shares with Periodically Reports.)

// Time Attendence > Daily Reports
type DailyRow={e:Employee;shift:string;in:string;out:string;first:string;second:string;work:string;late:string;ot:string};
// Revised requirements: the time worked after the shift end (6:00 PM) is shown as OT and left out of the regular Work Hrs (a weekly off / holiday day keeps its hours).
const hhmmText=(m:number)=>`${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`;
const dayRow=(ctx:ReportContext,e:Employee,day:number):DailyRow=>{const d=ctx.attendance.get(e.id)?.days.find(x=>x.day===day);
 const w=toMinutes(d?.workHours||'')||0,after=d&&w&&!/^(WO|HD)/.test(d.first||'')?Math.min(afterShiftMinutes(d)??0,w):0;
 return {e,shift:d?.shift||'',in:handOrMachine(d?.manualIn,d?.machineIn,d?.punches),out:handOrMachine(d?.manualOut,d?.machineOut,d?.punches),first:d?.first||'',second:d?.second||'',work:after?hhmmText(w-after):d?.workHours||'',late:d?.late||d?.sourceLateHours||'',ot:after?hhmmText(after):d?.ot||''};};
function dailyRows(ctx:ReportContext,kind:string):DailyRow[]{const day=Number(ctx.date.slice(8,10));return ctx.employees.map(e=>dayRow(ctx,e,day))
 .filter(r=>kind==='all'||(kind==='present'?['P','OD'].includes(r.first)||['P','OD'].includes(r.second):kind==='absent'?r.first==='A'||r.second==='A':kind==='late'?minutes(r.late)>0:true));}
const DAILY_COLUMNS=[{h:'Sno',cls:'c'},{h:'Paycode'},{h:'Card No.'},{h:'Employee Name'},{h:'Department'},{h:'Shift',cls:'c'},{h:'In',cls:'c'},{h:'Out',cls:'c'},{h:'1st',cls:'c'},{h:'2nd',cls:'c'},{h:'Work Hrs',cls:'c'},{h:'Late Hrs',cls:'c'},{h:'OT Hrs',cls:'c'}];
const DAILY_HEAD=['Sno','Paycode','Card No.','Employee Name','Department','Shift','In','Out','1st','2nd','Work Hrs','Late Hrs','OT Hrs'];
const dailyCells=(r:DailyRow,i:number)=>[i+1,r.e.paycode,r.e.cardNo,r.e.name,r.e.department,r.shift,r.in,r.out,r.first,r.second,r.work,r.late,r.ot];
// The smart view of the daily reports lists every employee of the day with a status, a colour and quick filters (Present / Absent / Late / Mispunch …),
// each with the same count of the day before; a click on a row opens that employee's day and month.
type DayFlags={kind:DayKind;label:string;tone:Tone|'';present:boolean;absent:boolean;late:boolean;mis:boolean;leave:boolean;off:boolean;ot:boolean};
function dayFlags(r:DailyRow):DayFlags{const c=classifyDay(r.first,r.second,!!(r.in||r.out));const has=(codes:string[])=>codes.includes(r.first)||codes.includes(r.second);
 return {kind:c.kind,label:c.label,tone:c.tone,present:has(['P','OD']),absent:has(['A','LWP']),late:minutes(r.late)>0,mis:!!r.in!==!!r.out||has(['MS']),leave:has(LEAVE),off:r.first==='WO'||r.first==='HD'||r.second==='WO'||r.second==='HD',ot:minutes(r.ot)>0};}
const DAILY_CHIPS:{id:string;label:string;tone:Tone;pred:(f:DayFlags)=>boolean}[]=[
 {id:'present',label:'Present',tone:'ok',pred:f=>f.present},{id:'absent',label:'Absent',tone:'bad',pred:f=>f.absent},{id:'late',label:'Late',tone:'warn',pred:f=>f.late},{id:'mispunch',label:'Mispunch',tone:'warn',pred:f=>f.mis},
 {id:'leave',label:'On leave',tone:'info',pred:f=>f.leave},{id:'off',label:'Off day',tone:'mute',pred:f=>f.off},{id:'ot',label:'Overtime',tone:'info',pred:f=>f.ot},{id:'none',label:'No entry',tone:'mute',pred:f=>f.kind==='none'}];
function dailySmart(ctx:ReportContext,kind:string,all:DailyRow[],day:number):SmartSpec{
 const flags=all.map(dayFlags);const before=day>1?ctx.employees.map(e=>dayFlags(dayRow(ctx,e,day-1))):null;
 return {pref:'daily',defaultView:true,groupBy:4,sums:[10,11,12],initialChip:['present','absent','late'].includes(kind)?kind:'all',chipLabel:'yesterday',
  chips:DAILY_CHIPS.map(c=>({id:c.id,label:c.label,tone:c.tone,test:i=>c.pred(flags[i]),before:before?before.filter(c.pred).length:undefined})),
  status:flags.map(f=>[f.label,f.late?'Late':'',f.mis&&f.kind!=='mispunch'?'Mispunch':''].filter(Boolean).join(' · ')),
  tone:flags.map(f=>worstTone(f.tone,f.late?'warn':'',f.mis?'warn':'')),
  detail:i=><DailyDetail ctx={ctx} e={all[i].e} day={day}/>,detailTitle:i=>all[i].e.name};}
const dailyOption=(value:string,label:string):ReportOption=>({value,label,needs:['attendance'],build:ctx=>{const day=Number(ctx.date.slice(8,10));const printed=dailyRows(ctx,value);const all=value==='all'?printed:ctx.employees.map(e=>dayRow(ctx,e,day));
  return tablePages(ctx,{key:'d'+value,title:label,subtitle:`Date : ${dmy(ctx.date)}`,perPage:30,columns:DAILY_COLUMNS,rows:printed.map(dailyCells),smart:dailySmart(ctx,value,all,day),smartRows:value==='all'?undefined:all.map(dailyCells)});},
 excel:ctx=>[DAILY_HEAD,...dailyRows(ctx,value).map(dailyCells)]});
// Daily Reports > Present / Late / Absent Report, laid out like the original's (Crystal Reports) printouts: A4 portrait, the company, address and "<Kind> Report for the day of 16/Oct/2026 Friday"
// on every page, a boxed table of 64 (Present) / 44 (Late) / 41 (Absent) rows per page, everything placed to the point (reports.css, .dl).
// Present: employees with an in time that day (or a P / OD mark), by pay code, with their marks (MS-MS ...). Late: employees who came after the shift start, by pay code, Shift T. and Late hours.
// Absent: employees absent both halves with no punch, by name, with the day of the month the absence began ("Absent From").
type DlKind='present'|'late'|'absent';
const DL_GEOM={
 present:{rows:64,pitch:11,gap:0,edges:[15.1,42,87.3,130.5,263.6,366.1,468.3,505.8,540.3,574.1],hTop:95.9,hBottom:118.7,hText:102,rowText:0.8,x:[47.4,92.5,141.4,269.6,370.1,478,514,544.6],hx:[20.3,47.5,91.9,139.3,270.2,382.8,473.6,510.8,547.3],hs:[8.8,8.8,8.8,8.8,8.8,8.8,8,8,8],head:['S.No.','Pay code','Card No.','Emp.Name','Father Name','Designation','In Time','Out Ti.','Status']},
 late:{rows:44,pitch:16,gap:2.2,edges:[18.9,42.3,87.3,130.5,263.6,366.1,468.3,505.8,538.8,574.1],hTop:99.4,hBottom:115.7,hText:101.5,rowText:2.9,x:[57.3,92.5,137.7,269.6,370.1,470.6,514.3,548.5],hx:[21.2,47.5,91.9,144.3,269.4,382.8,468.3,508.1,543.3],hs:[8,8.8,8.8,8.8,8.8,8.8,8.8,8,8],head:['S.No.','Pay code','Card No.','Emp.Name','Father Name','Designation','In Time','Shift T.','Late']},
 absent:{rows:41,pitch:17.4,gap:2.1,edges:[18.3,42.3,87.3,130.5,263.6,366.1,468.3,505.8,574.1],hTop:99.4,hBottom:116.7,hText:101.5,rowText:2.85,x:[47.4,92.5,137.2,269.6,370.1,479.9,545.9],hx:[21.2,47.5,91.9,148.6,269.4,382.8,473.6,508.1],hs:[8,8.8,8.8,8.8,8.8,8.8,8.8,8.8],head:['S.No.','Pay code','Card No.','Emp.Name','Father Name','Designation','Status','Absent From']}} as const;const hm=(m:number)=>`${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`;
const dayLong=(date:string)=>{const [y,m,d]=date.split('-').map(Number);return `${String(d).padStart(2,'0')}/${MONTHS[m-1]}/${y}`;};
function dailyListRows(ctx:ReportContext,kind:DlKind){
 const day=Number(ctx.date.slice(8,10));const shifts=shiftRulesFrom((ctx.lists.tbshift||[]).map(r=>({values:r.values})),[]);
 const shiftOf=(e:Employee,name:string)=>shifts.find(x=>name&&(x.name===name||x.code===name))||shifts.find(x=>x.code===String(extraOf(ctx,e)?.sft||''))||shifts[0];
 const byCode=(a:{e:Employee},b:{e:Employee})=>a.e.paycode.localeCompare(b.e.paycode,undefined,{numeric:true});
 // The day of every employee: what Time Updation saved for it, and the machine punches of that date (the original's machine table and the Biometric Attendance app / Punch Sync of the office), so a day that is not copied into
 // Time Updation yet is reported from the punches themselves. A day nobody has entered and nobody punched is absent (the original starts every day as A-A), except an employee's weekly off.
 const all=ctx.employees.map(e=>{const r=dayRow(ctx,e,day);
  // the punches of the DUTY day, as Time Updation and the monthly reports place them: a punch long before the shift start (GN: before 07:00) is the end of the day before's night duty, and an early punch of the next morning belongs to this day
  const dutyOf=(()=>{const raw=ctx.rawPunches?.get(e.id);if(!raw)return null;const dayOff=(n:number)=>{const t=new Date(ctx.date+'T12:00:00Z');t.setUTCDate(t.getUTCDate()+n);return t.toISOString().slice(0,10);};
   const times:string[]=[];for(const n of [-1,0,1]){const d=dayOff(n);for(const t of raw.get(d)||[])times.push(d+' '+t);}
   const sh=shiftOf(e,r.shift)||defaultShift;const duty=dutyDays(times,()=>({start:sh.start,end:sh.end,lunch:sh.lunch,halfPresent:sh.halfPresent})).get(ctx.date);return duty?{times:duty.punches.map(p=>p.time),in:duty.in,out:duty.out}:null;})();
   const punches=dutyOf?dutyOf.times:[] as string[];   // In / Out are placed as Time Updation places them (dutyDays): a lone punch from the lunch time on is the Out time, as in the original
  const rec=ctx.attendance.get(e.id)?.days.find(z=>z.day===day);const typed=!!(rec?.manualIn||rec?.manualOut);   // times typed by hand stay; otherwise the machine punches of the day (newer than the saved record) are the truth
  const inT=typed?(r.in||dutyOf?.in||''):(dutyOf?dutyOf.in:r.in||''),outT=typed?(r.out||dutyOf?.out||''):(dutyOf?dutyOf.out:r.out||'');const marked=['P','OD'].includes(r.first)||['P','OD'].includes(r.second);
  const blank=!r.first&&!r.second;const wk=Number(extraOf(ctx,e)?.wkOff||0);const weeklyOff=new Date(ctx.date+'T12:00:00Z').getUTCDay()===wk;
  // one punch only (the same time as In and Out) is a missing punch, not a day from that time to itself
  return {e,r,inT,outT:outT===inT?'':outT,punches,present:!!(inT||outT||marked),blank,weeklyOff};});
 const father=(e:Employee)=>e.fatherName||'';
 // marks as printed: the saved marks, else what the punches say (an in time without an out time is a mispunch, MS-MS, as the original shows an open day)
 const status=(x:typeof all[number])=>{const m=`${x.r.first||'-'}-${x.r.second||'-'}`;
  // a day whose marks are not worked out yet (blank / A / MS only) gets the marks the punches give; a day Time Updation has worked out (any P mark: P-P, P-A, A-P) shows exactly those saved marks, so this list and Daily Attendance never differ gets the marks the shift rule of Time Updation gives from today's punches (a half day when he came late), so this list and the monthly reports agree; leave, on-duty and lay-off marks entered by hand stay
  if(x.present&&marksNeedWork(x.r.first||'',x.r.second||'')){const c=calcPunchDay({in:x.inT,out:x.outT,shift:shiftOf(x.e,x.r.shift)||defaultShift,off:false,holiday:false,otAllowed:false,deduct:0});return `${c.first}-${c.second}`;}
  return m;};
 if(kind==='present')return all.filter(x=>x.present).sort(byCode).map(x=>[x.e.paycode,x.e.cardNo||x.e.paycode,x.e.name,father(x.e),x.e.designation||'',x.inT,x.outT,status(x)].map(String));
 if(kind==='late'){
  const lateOf=(x:typeof all[number])=>{const saved=minutes(x.r.late);if(saved>0)return saved;const s=shiftOf(x.e,x.r.shift);const i=toMinutes(x.inT);return s&&i!=null?lateMinutes(i,s):0;};
  return all.filter(x=>x.inT&&lateOf(x)>0).sort(byCode).map(x=>[x.e.paycode,x.e.cardNo||x.e.paycode,x.e.name,father(x.e),x.e.designation||'',x.inT,(()=>{const s=shiftOf(x.e,x.r.shift);return s?hm(s.start):'';})(),hm(lateOf(x))]);}
 const absentFrom=(e:Employee)=>{const days=ctx.attendance.get(e.id)?.days||[];const punched=(n:number)=>!!ctx.rawPunches?.get(e.id)?.get(`${ctx.date.slice(0,8)}${String(n).padStart(2,'0')}`)?.length;let from=day;for(let d=day-1;d>=1;d--){const x=days.find(z=>z.day===d);const open=!!x&&x.first==='A'&&x.second==='A';if(open&&!(x&&(x.manualIn||x.machineIn||x.manualOut||x.machineOut))&&!punched(d))from=d;else break;}return String(from).padStart(2,'0');};
 return all.filter(x=>!x.present&&((x.r.first==='A'&&x.r.second==='A')||(x.blank&&!x.weeklyOff&&(!x.e.doj||x.e.doj.slice(0,10)<=ctx.date)))).sort((a,b)=>a.e.name.localeCompare(b.e.name,undefined,{sensitivity:'base'})||byCode(a,b)).map(x=>[x.e.paycode,x.e.cardNo||x.e.paycode,x.e.name,father(x.e),x.e.designation||'','A-A',absentFrom(x.e)]);
}
const toMinutes=(v:string)=>{const m=/^(\d{1,2}):(\d{2})/.exec(v||'');return m?Number(m[1])*60+Number(m[2]):null;};function dailyListPages(ctx:ReportContext,kind:DlKind):ReportPage[]{
 const g=DL_GEOM[kind];const rows=dailyListRows(ctx,kind);const [y,m,d]=ctx.date.split('-').map(Number);
 const title=`${kind[0].toUpperCase()+kind.slice(1)} Report for the day of ${dayLong(ctx.date)} ${WEEKDAYS[new Date(Date.UTC(y,m-1,d)).getUTCDay()]}`;
 const printed=dayLong(ctx.date);const parts:string[][][]=[];for(let i=0;i<rows.length||!parts.length;i+=g.rows)parts.push(rows.slice(i,i+g.rows));
 const e0=g.edges[0]-.5,en=g.edges[g.edges.length-1]+.5,last=g.edges.length-1,W=(en-e0)+'pt';
 const at=(x:number)=>x-e0;   // a page x (pt) -> inside a box that starts at the table's left edge
 const hl=kind==='present'?1.5:1;
 const t=(cls:string,left:number,top:number,text:ReactNode,size:number,extra?:Record<string,string|number>)=><span className={'dl-t '+cls} style={{left:left+'pt',top:top+'pt',fontSize:size+'pt',...extra}}>{text}</span>;
 return parts.map((part,p)=>{
  const line=(k:number)=>g.hBottom+k*g.pitch;           // the y (pt) of the rule under row k-1 / above row k
  const bottom=line(part.length);
  return {key:`dl-${kind}-${p}`,orientation:'portrait' as const,tree:`Page ${p+1}`,find:part.map(r=>r.slice(0,3).join(' ')).join(' | '),node:<div className="dl">
   {t('dl-b dl-c',0,13,ctx.company.name,12.4,{width:'595.28pt'})}
   {ctx.company.address&&t('dl-b dl-c',0,36.6,ctx.company.address,8.8,{width:'595.28pt'})}
   {t('dl-b dl-c',0,54.6,title,10.6,{width:'595.28pt'})}
   {kind==='present'&&<>{t('',19.1,83.4,'Present Employee Nos.',9)}{t('dl-ar',154.9,82.3,rows.length,8.9)}</>}
   {kind==='late'&&<>{t('dl-ar',397.8,84.4,'Print Date',8.9)}{t('dl-ar',480.4,82.3,printed,8.9)}</>}
   {kind==='absent'&&<>{t('dl-ar',500.5,67.4,`Page ${p+1} of ${parts.length}`,8.9)}{t('dl-cal',18.4,84.3,'No Of Employee Absent',8.2)}{t('dl-cal',157.2,84.3,rows.length,8.2)}{t('dl-ar',411.4,84.4,'Print Date',8.9)}{t('dl-ar',494.2,82.3,printed,8.9)}</>}
   <div className="dl-frame" style={{left:e0+'pt',width:W,top:(g.hTop-hl/2)+'pt',height:(bottom-g.hTop+hl/2+.5)+'pt'}}><i className="dl-v" style={{left:0}}/><i className="dl-v" style={{right:0,left:'auto'}}/></div>
   <i className="dl-h" style={{left:e0+'pt',width:W,top:(g.hTop-hl/2)+'pt',height:(hl*1.0)+'pt'}}/>
   <div className="dl-row" style={{left:e0+'pt',width:W,top:g.hTop+'pt',height:(g.hBottom-g.hTop)+'pt'}}>
    {g.edges.slice(1,last).map(x=><i key={x} className="dl-v" style={{left:(at(x)-.5)+'pt'}}/>)}
    {g.head.map((h,i)=><span key={h} className="dl-t dl-b" style={{left:at(g.hx[i])+'pt',top:(g.hText-g.hTop-0.5)+'pt',fontSize:g.hs[i]+'pt'}}>{h}</span>)}</div>
   {Array.from({length:part.length+1},(_,k)=><i key={'h'+k} className="dl-h" style={{left:e0+'pt',width:W,top:(line(k)-.5)+'pt'}}/>)}
   {part.map((r,i)=><div key={i} className="dl-row" style={{left:e0+'pt',width:W,top:(line(i)+g.gap/2)+'pt',height:(g.pitch-g.gap)+'pt'}}>
    {g.edges.slice(1,last).map(x=><i key={x} className="dl-v" style={{left:(at(x)-.5)+'pt'}}/>)}
    <span className="dl-t dl-n" style={{left:(at(30.3)-10)+'pt',top:g.rowText+'pt'}}>{p*g.rows+i+1}</span>
    {r.map((v,k)=>k>=g.x.length?null:<span key={k} className="dl-t" style={{left:at(g.x[k])+'pt',top:g.rowText+'pt',maxWidth:(g.edges[k+2]-g.x[k]-1)+'pt'}}>{v}</span>)}</div>)}
  </div>};});
}// Daily Reports > Multi Punch Report: every punch of each employee and day (Card No. / Name / Date / Description), grouped by department.
// One line per employee and calendar day that has punches, all the punches of the day as "HH:MM,HH:MM," – the machines' own
// punches: the original software's own machine table (the imported database; up to the last day it holds) together with the Biometric Attendance app, else the punches saved in Time Updation. Departments in
// A–Z order, inside a department by Card No.; days without a punch have no line.
function multiPunchRows(ctx:ReportContext){
 const lastDay=monthDaysOf(ctx.month);const pad=(n:number)=>String(n).padStart(2,'0');const f=ctx.options.fields;
 const inMonth=(v:string|undefined)=>v&&v.slice(0,7)===ctx.month?Number(v.slice(8,10)):0;
 const from=inMonth(f.mpFrom)||1,to=Math.min(lastDay,inMonth(f.mpTo)||lastDay);
 if(from>to)throw new Error('Punch From must be on or before Punch To.');
 const dep=(e:Employee)=>(e.department||'').trim();
 const sorted=[...ctx.employees].sort((a,b)=>{const x=dep(a).toLowerCase(),y=dep(b).toLowerCase();return x<y?-1:x>y?1:(a.cardNo||a.paycode).localeCompare(b.cardNo||b.paycode,undefined,{numeric:true})||a.name.localeCompare(b.name);});
 const rows:{e:Employee;date:string;text:string}[]=[];
 for(const e of sorted){
  const days=new Map<number,string[]>();
  for(const [date,times] of ctx.rawPunches?.get(e.id)||[]){const d=Number(date.slice(8,10));if(date.slice(0,7)===ctx.month&&d>=from&&d<=to&&times.length)days.set(d,times);}
  // What Time Updation saved is printed for the days no machine punch is known for - except the days the original's own machine table covers (up to ctx.rawPunchLast): its report prints only what it recorded.
  for(const d of ctx.attendance.get(e.id)?.days||[]){if(d.day<from||d.day>to||days.has(d.day)||(ctx.rawPunchLast&&`${ctx.month}-${pad(d.day)}`<=ctx.rawPunchLast))continue;
   const times=d.punches?.length?d.punches.map(p=>p.time):[d.manualIn||d.machineIn,d.manualOut||d.machineOut].filter(Boolean) as string[];if(times.length)days.set(d.day,times);}
  for(const [d,times] of [...days].sort((a,b)=>a[0]-b[0]))rows.push({e,date:`${pad(d)}-${ctx.month.slice(5,7)}-${ctx.month.slice(0,4)}`,text:times.map(x=>x+',').join('')});}
 return {rows,from,to};
}
// The printed Punch Report, laid out like the original's (Crystal Reports): an A4 landscape page with the company, address and "Punch Report for the day of … to …" on the first page only,
// then on every page a boxed Card No. / Name / Date / Description bar carrying "Page n of m", a bold department line before its employees and one ruled line per employee day.
// 37 rows on the first page and 40 on every other (a department line counts as a row and may end a page, as in the original's printout); the page is placed to the point (reports.css).
const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'],WEEKDAYS=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const MP_FIRST=37,MP_NEXT=40;
// The rows of the original's page are 13.9 pt apart (a department line 12.0, the first row of a page a little less); a table keeps whole pixels, so each row gets the pixel height that puts its rule where the original has it.
function rowHeights(count:number,isDep:(i:number)=>boolean,first:boolean){let sum=0,done=0;return Array.from({length:count},(_,i)=>{sum+=i===0?(first?(isDep(0)?11.3:13.2):13.2):isDep(i)?12:13.9;const to=Math.round(sum*4/3),h=to-done;done=to;return h;});}
function multiPunchPages(ctx:ReportContext):ReportPage[]{
 const {rows,from,to}=multiPunchRows(ctx);const [y,m]=ctx.month.split('-').map(Number);
 const long=(d:number)=>`${String(d).padStart(2,'0')}/${MONTHS[m-1]}/${y} ${WEEKDAYS[new Date(Date.UTC(y,m-1,d)).getUTCDay()]}`;
 type Line={dep:string}|{card:string;name:string;date:string;text:string};const lines:Line[]=[];let last:string|null=null;
 for(const r of rows){const dep=r.e.department||'(no department)';if(dep!==last){last=dep;lines.push({dep});}lines.push({card:r.e.cardNo||r.e.paycode,name:r.e.name,date:r.date,text:r.text});}
 const parts:Line[][]=[];let at=0;
 do{const size=parts.length?MP_NEXT:MP_FIRST;parts.push(lines.slice(at,at+size));at+=size;}while(at<lines.length);
 // Group tree: the departments that start on the page; Find also looks through the card numbers and names printed on it.
 return parts.map((part,p)=>{const deps=part.flatMap(l=>'dep' in l?[l.dep]:[]);const heights=rowHeights(part.length,i=>'dep' in part[i],p===0);return {key:'mp-'+p,orientation:'landscape' as const,trees:deps,find:part.flatMap(l=>'dep' in l?[]:[`${l.card} ${l.name}`]).join(' | '),node:<div className="mp">
  {p===0&&<><b className="mp-co">{ctx.company.name}</b>{ctx.company.address&&<b className="mp-adr">{ctx.company.address}</b>}<b className="mp-for">Punch Report for the day of {long(from)} to {long(to)}</b></>}
  <div className={'mp-box'+(p===0?' first':'')}>
   <div className="mp-head"><span style={{left:'2pt'}}>Card No.</span><span style={{left:'52.2pt'}}>Name</span><span style={{left:'193.9pt'}}>Date</span><span style={{left:'263.8pt'}}>Description</span><span className="mp-page" style={{left:'430.1pt'}}>Page {p+1} of {parts.length}</span></div>
   <table className="mp-table"><colgroup><col style={{width:'43.8pt'}}/><col style={{width:'137.3pt'}}/><col style={{width:'63.1pt'}}/><col/></colgroup>
    <tbody>{part.map((l,i)=>'dep' in l?<tr key={i} className="mp-deprow" style={{height:heights[i]+'px'}}><td/><td className="mp-dep">{l.dep}</td><td/><td/></tr>:<tr key={i} style={{height:heights[i]+'px'}}><td>{l.card}</td><td>{l.name}</td><td>{l.date}</td><td className="mp-text">{l.text}</td></tr>)}</tbody></table></div></div>};});
}const DL_COLUMNS:Record<DlKind,string[]>={present:['Pay code','Card No.','Emp.Name','Father Name','Designation','In Time','Out Ti.','Status'],late:['Pay code','Card No.','Emp.Name','Father Name','Designation','In Time','Shift T.','Late'],absent:['Pay code','Card No.','Emp.Name','Father Name','Designation','Status','Absent From']};
const dailyListOption=(kind:DlKind,label:string):ReportOption=>({value:kind,label,needs:['attendance','rawpunches'],build:ctx=>dailyListPages(ctx,kind),excel:ctx=>[['S.No.',...DL_COLUMNS[kind]],...dailyListRows(ctx,kind).map((r,i)=>[i+1,...r])]});
export const dailyConfig:ReportConfig={quick:true,period:'date',filters:[...ALL_FILTERS],sex:true,withLeft:true,fields:[{key:'mpFrom',label:'Punch From',kind:'date',place:'left',default:''},{key:'mpTo',label:'Punch To',kind:'date',place:'left',default:''}],options:[dailyOption('all','Daily Attendance'),dailyListOption('present','Present Report'),dailyListOption('absent','Absent Report'),dailyListOption('late','Late Arrival Report'),{value:'multipunch',label:'Multi Punch Report',needs:['attendance','rawpunches'],note:'Prints every punch of each day exactly as the machines recorded it, for the month of the selected Date (from the original software\'s machine data up to 24 Sep 2026 and from the Biometric Attendance app after that; if that app is not running, the punches saved in Time Updation are printed for the later days). Leave Punch From / Punch To blank for the whole month, or set them to print only those days.',build:multiPunchPages,excel:ctx=>[['Card No.','Name','Date','Description'],...multiPunchRows(ctx).rows.map(r=>[r.e.cardNo||r.e.paycode,r.e.name,r.date,r.text])]}]};

// Time Attendence > Periodically Reports
type PeriodRow={e:Employee;c:Record<string,number>;late:number;ot:number;work:number};
function periodRows(ctx:ReportContext):PeriodRow[]{const byEmp=new Map<string,PeriodRow>(ctx.employees.map(e=>[e.id,{e,c:{},late:0,ot:0,work:0}]));
 for(const a of ctx.period){const row=byEmp.get(a.employeeId);if(!row)continue;for(const d of a.days){const date=`${a.month}-${String(d.day).padStart(2,'0')}`;if(date<ctx.from||date>ctx.to)continue;for(const h of halves(d))if(h)row.c[h]=(row.c[h]||0)+0.5;row.late+=minutes(d.late||d.sourceLateHours);row.ot+=minutes(d.ot);row.work+=minutes(d.workHours);}}
 return [...byEmp.values()];}
const periodTitle=(ctx:ReportContext)=>`From ${dmy(ctx.from)} To ${dmy(ctx.to)}`;
// One row per employee-day inside the From–To range, with the in / out times (manual entry before machine punch).
type PeriodDay={e:Employee;date:string;shift:string;in:string;out:string;first:string;second:string;work:number;late:number;ot:number;dedBreak:number;dedNight:number};
function periodDays(ctx:ReportContext):PeriodDay[]{const order=new Map(ctx.employees.map((e,i)=>[e.id,i]));const out:PeriodDay[]=[];
 for(const a of ctx.period){const i=order.get(a.employeeId);if(i===undefined)continue;const e=ctx.employees[i];const byDay=new Map(a.days.map(x=>[x.day,x]));for(const d of a.days){const date=`${a.month}-${String(d.day).padStart(2,'0')}`;if(date<ctx.from||date>ctx.to)continue;
  out.push({e,date,shift:d.shift,in:handOrMachine(d.manualIn,d.machineIn,d.punches),out:handOrMachine(d.manualOut,d.machineOut,d.punches),first:d.first,second:d.second,work:minutes(d.workHours),late:minutes(d.late||d.sourceLateHours),ot:minutes(d.ot),dedBreak:d.deduct||0,dedNight:nightDeduct(byDay.get(d.day-1),d)});}}
 return out.sort((x,y)=>order.get(x.e.id)!-order.get(y.e.id)!||x.date.localeCompare(y.date));}
const weekday=(date:string)=>new Date(date+'T12:00:00').toLocaleDateString('en-IN',{weekday:'short'});
const dayList=(value:string,label:string,keep:(r:PeriodDay)=>boolean,head:string[],cells:(r:PeriodDay)=>(string|number)[]):ReportOption=>({value,label,needs:['period'],
 build:ctx=>tablePages(ctx,{key:'p'+value,title:label,subtitle:periodTitle(ctx),perPage:32,columns:[{h:'Sno',cls:'c'},{h:'Paycode'},{h:'Employee Name'},{h:'Department'},...head.map(h=>({h,cls:'c'}))],rows:periodDays(ctx).filter(keep).map((r,i)=>[i+1,r.e.paycode,r.e.name,r.e.department,...cells(r)])}),
 excel:ctx=>[['Sno','Paycode','Employee Name','Department',...head],...periodDays(ctx).filter(keep).map((r,i)=>[i+1,r.e.paycode,r.e.name,r.e.department,...cells(r)])]});
const absentMark=(m:string)=>m==='A'||m==='MS'||m==='LWP';
function performanceRows(ctx:ReportContext){const rows=periodRows(ctx);const lateDays=new Map<string,number>();for(const d of periodDays(ctx))if(d.late)lateDays.set(d.e.id,(lateDays.get(d.e.id)||0)+1);
 return rows.map(r=>{const present=(r.c.P||0)+(r.c.OD||0);return {...r,present,lateDays:lateDays.get(r.e.id)||0,average:present?Math.round(r.work/present):0};});}
async function otExport(ctx:ReportContext){const days=periodDays(ctx).filter(r=>r.ot>0);if(!days.length)throw new Error('No overtime for the ticked employees in this period.');
 const totals=new Map<string,{e:Employee;ot:number;days:number}>();for(const d of days){const t=totals.get(d.e.id)||{e:d.e,ot:0,days:0};t.ot+=d.ot;t.days++;totals.set(d.e.id,t);}
 await exportExcel(`OT_Export_${ctx.from}_${ctx.to}.xlsx`,[{name:'OT Summary',rows:[['Sno','Paycode','Card No.','Employee Name','Department','OT Days','OT Hrs','OT Minutes'],...[...totals.values()].map((t,i)=>[i+1,t.e.paycode,t.e.cardNo,t.e.name,t.e.department,t.days,hhmm(t.ot),t.ot])]},
  {name:'OT Detail',rows:[['Sno','Paycode','Employee Name','Date','In','Out','OT Hrs'],...days.map((d,i)=>[i+1,d.e.paycode,d.e.name,dmy(d.date),d.in,d.out,hhmm(d.ot)])]}]);toast.success('Export Successfully');}
const presentOf=(rows:PeriodDay[])=>rows.reduce((s,r)=>s+(['P','OD'].includes(r.first)?.5:0)+(['P','OD'].includes(r.second)?.5:0),0);
const perEmployee=(ctx:ReportContext)=>{const by=new Map<string,PeriodDay[]>();for(const d of periodDays(ctx))by.set(d.e.id,[...(by.get(d.e.id)||[]),d]);return ctx.employees.map(e=>({e,days:by.get(e.id)||[]}));};
const num=(v:string|undefined)=>{const n=Number(v);return Number.isFinite(n)?n:0;};
// Fooding / Night / Tea allowance days: days present (P / OD halves 0.5) of employees whose allowance is on in the employee master.
function allowanceRows(ctx:ReportContext,kinds:{label:string;on:keyof NonNullable<ReturnType<typeof extraOf>>;rate:keyof NonNullable<ReturnType<typeof extraOf>>}[]){
 return perEmployee(ctx).map(({e,days})=>{const x=extraOf(ctx,e);const present=presentOf(days);return {e,present,items:kinds.map(k=>{const on=x?.[k.on]==='1';const rate=num(x?.[k.rate] as string|undefined);return {on,rate,amount:on?Math.round(rate*present*100)/100:0};})};}).filter(r=>r.items.some(i=>i.on));}
const opt=(value:string,label:string,needs:ReportOption['needs'],columns:{h:string;cls?:string}[],rows:(ctx:ReportContext)=>(string|number)[][],perPage=30):ReportOption=>({value,label,needs,
 build:ctx=>{const list=rows(ctx);return tablePages(ctx,{key:'mp'+value,title:label,subtitle:periodTitle(ctx),perPage,columns:[{h:'Sno',cls:'c'},...columns],rows:list.map((r,i)=>[i+1,...r]),footer:!list.length?<p>No records for the ticked employees in this period.</p>:undefined});},
 excel:ctx=>[['Sno',...columns.map(c=>c.h)],...rows(ctx).map((r,i)=>[i+1,...r])]});
const performanceCols=[{h:'Paycode'},{h:'Employee Name'},{h:'Department'},{h:'Present',cls:'num'},{h:'Absent',cls:'num'},{h:'WO',cls:'num'},{h:'Leave',cls:'num'},{h:'Late Days',cls:'num'},{h:'Late Hrs',cls:'num'},{h:'Work Hrs',cls:'num'},{h:'Avg/Day',cls:'num'},{h:'OT Hrs',cls:'num'}];
// Attendence Special: the punches of every day side by side (in over out), one row per employee.
function specialPages(ctx:ReportContext){const dates:string[]=[];for(let d=new Date(ctx.from+'T00:00:00Z');d.toISOString().slice(0,10)<=ctx.to&&dates.length<31;d.setUTCDate(d.getUTCDate()+1))dates.push(d.toISOString().slice(0,10));
 const rows=perEmployee(ctx).map(({e,days})=>{const by=new Map(days.map(d=>[d.date,d]));return [e.paycode,e.name,...dates.map(dt=>{const d=by.get(dt);return d?(d.in||d.out?<span key={dt}>{d.in||'--'}<br/>{d.out||'--'}</span>:dayMark({day:0,first:d.first,second:d.second,shift:'',manualIn:'',manualOut:'',ot:'',late:''} as Parameters<typeof dayMark>[0])):'';})];});
 return tablePages(ctx,{key:'sp',title:'Attendence Special',subtitle:periodTitle(ctx),perPage:14,columns:[{h:'Paycode'},{h:'Employee Name'},...dates.map(d=>({h:d.slice(8,10),cls:'c'}))],rows});}
// Costing: man-days and the month's saved gross salary, department by department. The gross is the whole month's, so
// Cost / Man-day is only worked out when the whole month is chosen.
function costingRows(ctx:ReportContext){const by=new Map<string,{n:number;days:number;ot:number;gross:number}>();for(const {e,days} of perEmployee(ctx)){const k=e.department||'(no department)';const r=by.get(k)||{n:0,days:0,ot:0,gross:0};r.n++;r.days+=presentOf(days);r.ot+=days.reduce((s,d)=>s+d.ot,0);r.gross+=ctx.salaries.get(e.id)?.gross||0;by.set(k,r);}
 return [...by.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([dep,r])=>[dep,r.n,nz(r.days),hhmm(r.ot),n2(r.gross),fullMonth(ctx)&&r.days?n2(r.gross/r.days):'']);}

// Continuous absence alert (HR requirement): an employee who has not come to work for the set number of days (default 10) in a row. Weekly offs and holidays inside the stretch do not break it (and count in its length);
// a leave mark, a present day or a date before joining / after leaving does. Blank days with no entry count as absent (the original starts every day as A-A).
// The number of days is a company setting (Company HR & Payroll Rules > Alerts, lib/rules.ts).
const absentAlertDays=()=>activeRules().absentAlertDays;
const TODAY=new Date(Date.now()-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,10);   // days that have not come yet are not absences
const NEUTRAL=new Set(['WO','WO*','HD','HD*']),OUTSIDE=new Set(['NJ','LF']);
const daySpan=(a:string,b:string)=>Math.round((Date.parse(b)-Date.parse(a))/864e5)+1;
function absenceRuns(days:PeriodDay[],minDays:number){
 const runs:{from:string;to:string;span:number;absent:number;open:boolean}[]=[];let cur:{from:string;to:string;absent:number}|null=null,after=0;
 const close=(open:boolean)=>{if(cur&&daySpan(cur.from,cur.to)>=minDays)runs.push({...cur,span:daySpan(cur.from,cur.to),open});cur=null;after=0;};
 for(const d of days){const a=d.first,b=d.second;if(d.date>TODAY)break;
  if(OUTSIDE.has(a)||OUTSIDE.has(b)){close(false);continue;}
  if(NEUTRAL.has(a)&&NEUTRAL.has(b)){if(cur)after++;continue;}
  const absent=(a===''||absentMark(a))&&(b===''||absentMark(b))&&!(d.in||d.out);
  if(absent){if(!cur)cur={from:d.date,to:d.date,absent:0};cur.to=d.date;cur.absent+=1;after=0;}else close(false);}
 close(true);return runs;}
const absenceRows=(ctx:ReportContext)=>perEmployee(ctx).flatMap(({e,days})=>absenceRuns(days,absentAlertDays()).map(r=>[e.paycode,e.cardNo||e.paycode,e.name,e.department,dmy(r.from),dmy(r.to),r.span,r.absent,r.open?'Still absent':'Came back']));

// HR MIS: attendance summary by department / unit and the month-to-month trend (Excel and print / PDF from the report screen).
const tally=(rows:PeriodDay[])=>{let present=0,absent=0,wo=0,hd=0,leave=0,lay=0;for(const r of rows)for(const m of [r.first,r.second]){if(m==='P'||m==='OD')present+=.5;else if(m==='A'||m==='MS'||m==='LWP')absent+=.5;else if(m==='WO'||m==='WO*')wo+=.5;else if(m==='HD'||m==='HD*')hd+=.5;else if(m==='LO')lay+=.5;else if(LEAVE.includes(m))leave+=.5;}
 return {present,absent,wo,hd,leave,lay,work:rows.reduce((s,r)=>s+r.work,0),ot:rows.reduce((s,r)=>s+r.ot,0)};};
const misGroupRows=(ctx:ReportContext,by:(e:Employee)=>string)=>{const groups=new Map<string,{emps:Employee[];rows:PeriodDay[]}>();
 for(const {e,days} of perEmployee(ctx)){const k=by(e)||'(none)';const g=groups.get(k)||{emps:[],rows:[]};g.emps.push(e);g.rows.push(...days);groups.set(k,g);}
 const out=[...groups.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([k,g])=>{const t=tally(g.rows);return [k,g.emps.length,nz(t.present),nz(t.absent),nz(t.wo),nz(t.hd),nz(t.leave),nz(t.lay),hhmm(t.work),hhmm(t.ot)];});
 const all=tally(perEmployee(ctx).flatMap(x=>x.days));return [...out,['Total',ctx.employees.length,nz(all.present),nz(all.absent),nz(all.wo),nz(all.hd),nz(all.leave),nz(all.lay),hhmm(all.work),hhmm(all.ot)]];};
const MIS_COLS=(first:string)=>[{h:first},{h:'Employees',cls:'num'},{h:'Present',cls:'num'},{h:'Absent',cls:'num'},{h:'Weekly Off',cls:'num'},{h:'Holiday',cls:'num'},{h:'Leave',cls:'num'},{h:'Lay-Off',cls:'num'},{h:'Work Hrs',cls:'num'},{h:'OT Hrs',cls:'num'}];
const realLeft=(e:Employee)=>{const r=(e.resignDate||'').slice(0,10);return r&&r<'2099'?r:'';};
function trendRows(ctx:ReportContext){const by=new Map<string,PeriodDay[]>();for(const d of periodDays(ctx)){const k=d.date.slice(0,7);by.set(k,[...(by.get(k)||[]),d]);}
 let prev=0;return [...by.keys()].sort().map(m=>{const rows=by.get(m)!;const start=m+'-01',end=m+'-31';const t=tally(rows);
  const active=ctx.employees.filter(e=>(!e.doj||e.doj.slice(0,10)<=end)&&(!realLeft(e)||realLeft(e)>=start)).length;
  const joined=ctx.employees.filter(e=>e.doj&&e.doj.slice(0,7)===m).length,left=ctx.employees.filter(e=>realLeft(e).slice(0,7)===m).length;
  const dayCount=new Set(rows.map(r=>r.date)).size||1;const avg=t.present/dayCount;
  const row=[monthLabel(m),active,joined,left,nz(t.present),nz(t.absent),nz(t.leave),nz(t.lay),hhmm(t.work),hhmm(t.ot),Math.round(avg*10)/10,active?Math.round(avg/active*1000)/10+' %':'',prev?(active-prev>0?'+':'')+(active-prev):''];prev=active;return row;});}
const TREND_COLS=[{h:'Month'},{h:'Employees',cls:'num'},{h:'Joined',cls:'num'},{h:'Left',cls:'num'},{h:'Present Days',cls:'num'},{h:'Absent Days',cls:'num'},{h:'Leave Days',cls:'num'},{h:'Lay-Off Days',cls:'num'},{h:'Work Hrs',cls:'num'},{h:'OT Hrs',cls:'num'},{h:'Avg Present / Day',cls:'num'},{h:'Availability',cls:'num'},{h:'Change vs Last Month',cls:'num'}];
// Time Attendence > Monthly/Periodically — the original's "Attendence Report Periodic" (Month Name, Day From / To).
// Ranchi rules (HR team): overtime hours are paid as days = OT hours / 8; one Earned Leave is credited to a worker of Unit 3 whose net payable is from Rs 1,000 to Rs 5,500.
// The net payable range of the EL Credit report is a company setting (Company HR & Payroll Rules > Unit 3: EL credit, lib/rules.ts).
const elRange=()=>activeRules().el;
const isUnit3=(e:Employee)=>/(^|[^0-9a-z])(3|iii)([^0-9a-z]|$)/i.test(e.location||'');
const otDayRows=(ctx:ReportContext)=>periodRows(ctx).filter(r=>r.ot>0).map(r=>[r.e.paycode,r.e.cardNo||r.e.paycode,r.e.name,r.e.department,hhmm(r.ot),Math.round(r.ot/60/8*100)/100]);
const elRows=(ctx:ReportContext)=>ctx.employees.flatMap(e=>{const net=ctx.salaries.get(e.id)?.net;return isUnit3(e)&&typeof net==='number'&&net>=elRange().from&&net<=elRange().to?[[e.paycode,e.cardNo||e.paycode,e.name,e.department,e.location,n2(net),1]]:[];});
// Unauthorized absence (HR requirement, staff): an absence without leave that touches the start or the end of the period (a weekly off or holiday in between does not break it). The notice is a printed letter
// per employee and the alert is the list for the HR department; sending by Email / SMS needs a mail or SMS service that is not connected.
function boundaryAbsences(ctx:ReportContext){
 return perEmployee(ctx).flatMap(({e,days})=>{const real=days.filter(d=>d.date<=TODAY&&!(NEUTRAL.has(d.first)&&NEUTRAL.has(d.second))&&!OUTSIDE.has(d.first)&&!OUTSIDE.has(d.second));
  if(!real.length)return [];const first=real[0].date,last=real[real.length-1].date;
  return absenceRuns(days,1).filter(r=>r.from<=first||r.to>=last).map(r=>({e,...r,where:[r.from<=first?'Start of period':'',r.to>=last?'End of period':''].filter(Boolean).join(' and ')}));});}
const boundaryRows=(ctx:ReportContext)=>boundaryAbsences(ctx).map(r=>[r.e.paycode,r.e.cardNo||r.e.paycode,r.e.name,r.e.designation,r.e.department,dmy(r.from),dmy(r.to),r.span,r.where]);
function noticePages(ctx:ReportContext):ReportPage[]{const list=boundaryAbsences(ctx);if(!list.length)throw new Error('No unauthorized absence at the start or end of this period for the ticked employees.');
 return list.map((r,i)=>({key:'an'+i,orientation:'portrait' as const,tree:r.e.name,node:<div style={{padding:'18mm 20mm',fontSize:'12pt',lineHeight:1.7}}>
  <div style={{textAlign:'center',borderBottom:'2px solid #000',paddingBottom:6,marginBottom:14}}><b style={{fontSize:'16pt'}}>{ctx.company.name}</b>{ctx.company.address&&<div>{ctx.company.address}</div>}</div>
  <p style={{textAlign:'right'}}>Date: {dmy(TODAY)}</p>
  <h3 style={{textAlign:'center',textDecoration:'underline'}}>NOTICE FOR EXPLANATION - UNAUTHORIZED ABSENCE</h3>
  <p>To,<br/><b>{r.e.name}</b> (Pay code {r.e.paycode}, Card No. {r.e.cardNo||r.e.paycode})<br/>{r.e.designation}{r.e.department?`, ${r.e.department}`:''}</p>
  <p>It is noticed from the attendance record that you were absent from duty from <b>{dmy(r.from)}</b> to <b>{dmy(r.to)}</b> ({r.span} days{r.absent!==r.span?`, of which ${r.absent} working days`:''}), at the {r.where.toLowerCase()}, without prior leave approval or intimation to the company.</p>
  <p>You are required to explain in writing, within three days of receiving this notice, the reason for your absence. If no explanation is received, the company will treat the absence as unauthorized and will take action as per the company rules.</p>
  <p style={{marginTop:50}}>For {ctx.company.name}<br/>HR Department</p>
  <p style={{marginTop:30}}>Received by: ____________________ &nbsp; Date: ____________</p></div>}));}
// Inactive Punch ID review (HR requirement): employees with no attendance at all in a range of at least 60 days. Taking a Punch ID off the machines is done only after HR approval and a backup; this report is the list to approve.
const daysBetween=(a:string,b:string)=>Math.round((Date.parse(b)-Date.parse(a))/864e5)+1;
function inactiveRows(ctx:ReportContext){if(daysBetween(ctx.from,ctx.to)<60)throw new Error('Choose a range of at least 60 days (2 months) with the From - To calendar.');
 return perEmployee(ctx).filter(({e,days})=>days.length&&e.active!==false&&!realLeft(e)&&(!e.doj||e.doj.slice(0,10)<=ctx.from)&&!days.some(d=>['P','OD'].includes(d.first)||['P','OD'].includes(d.second)||d.in||d.out))
  .map(({e,days})=>[e.paycode,e.cardNo||e.paycode,e.name,e.designation,e.department,days.length,'Review; remove from the machines only after HR approval and a backup']);}
// Month-to-month attendance of each employee (HR requirement 3): one row per employee and month of the chosen range - present, absent, weekly off, holiday, leave, lay-off, late, OT, work hours and paid days.
function empMonthRows(ctx:ReportContext){
 const byEmp=new Map<string,Map<string,AttendanceMonth>>();for(const a of ctx.period){if(!byEmp.has(a.employeeId))byEmp.set(a.employeeId,new Map());byEmp.get(a.employeeId)!.set(a.month,a);}
 const out:(string|number)[][]=[];
 for(const e of ctx.employees){const months=byEmp.get(e.id);if(!months)continue;
  for(const [month,a] of [...months.entries()].sort((x,y)=>x[0].localeCompare(y[0]))){
   const days=a.days.filter(d=>{const date=`${month}-${String(d.day).padStart(2,'0')}`;return date>=ctx.from&&date<=ctx.to;});if(!days.length)continue;
   const f=monthFigures(days);
   out.push([e.paycode,e.cardNo||e.paycode,e.name,e.department,monthLabel(month),nz(f.present),nz(f.absent),nz(f.weeklyOff),nz(f.holiday),nz(f.leave),nz(f.layoff),hhmm(f.late),hhmm(f.ot),hhmm(f.work),nz(f.payable)]);}}
 return out;}
const EMP_MONTH_COLS=[{h:'Paycode'},{h:'Card No.'},{h:'Employee Name'},{h:'Department'},{h:'Month'},{h:'Present',cls:'num'},{h:'Absent',cls:'num'},{h:'Weekly Off',cls:'num'},{h:'Holiday',cls:'num'},{h:'Leave',cls:'num'},{h:'Lay-Off',cls:'num'},{h:'Late Hrs',cls:'num'},{h:'OT Hrs',cls:'num'},{h:'Work Hrs',cls:'num'},{h:'Paid Days',cls:'num'}];
// Holiday benefit: the holidays of a month are paid only to an employee present at least `holidayMinPresent` days (Rules Manager, Holiday benefit). One row per employee and month that has holidays.
function holidayRuleRows(ctx:ReportContext){
 const need=activeRules().holidayMinPresent;const out:(string|number)[][]=[];
 const byEmp=new Map<string,Map<string,AttendanceMonth>>();for(const a of ctx.period){if(!byEmp.has(a.employeeId))byEmp.set(a.employeeId,new Map());byEmp.get(a.employeeId)!.set(a.month,a);}
 for(const e of ctx.employees){const months=byEmp.get(e.id);if(!months)continue;
  for(const [month,a] of [...months.entries()].sort((x,y)=>x[0].localeCompare(y[0]))){
   const f=monthFigures(a.days);if(!f.holiday)continue;
   out.push([e.paycode,e.name,e.department,monthLabel(month),nz(f.holiday),nz(f.present),need,f.holidayEligible?'':nz(need-f.present),f.holidayEligible?'Yes - holidays paid':'No - holidays not paid']);}}
 return out;}
const HOLIDAY_RULE_COLS=[{h:'Paycode'},{h:'Employee Name'},{h:'Department'},{h:'Month'},{h:'Holidays',cls:'num'},{h:'Present Days',cls:'num'},{h:'Minimum Needed',cls:'num'},{h:'Short By',cls:'num'},{h:'Holiday Benefit'}];
export const monthlyAttendanceConfig:ReportConfig={period:'month-days',filters:[...ALL_FILTERS],sex:true,withLeft:true,columns:3,note:'Counts are added up from the saved day marks (each half day = 0.5). In / Out are the manual times, or the machine punches.',extraButtons:[{label:'OT Exports',option:'otexport'}],options:[
 {value:'register',label:'Attendence Register',needs:['attendance'],build:ctx=>monthlyRegister(ctx),excel:musterExcel},
 {value:'registerDed',label:'Attendence Register (with Deducted Hours)',needs:['attendance'],build:monthlyRegisterDed,excel:musterExcel},
 dayList('deducted','Deducted Hours (date-wise)',r=>r.dedBreak+r.dedNight>0,['Date','Day','Shift','In','Out','Work Hrs (after)','Break / Other','Night Duty','Total Deducted'],r=>[dmy(r.date),weekday(r.date),r.shift,r.in,r.out,hhmm(r.work),r.dedBreak?hhmm(r.dedBreak):'',r.dedNight?hhmm(r.dedNight):'',hhmm(r.dedBreak+r.dedNight)]),
 opt('performance','Performance',['period'],performanceCols,ctx=>performanceRows(ctx).map(r=>[r.e.paycode,r.e.name,r.e.department,nz(r.present),nz(r.c.A||0),nz(r.c.WO||0),nz(LEAVE.reduce((s,k)=>s+(r.c[k]||0),0)),nz(r.lateDays),hhmm(r.late),hhmm(r.work),hhmm(r.average),hhmm(r.ot)])),
 dayList('late','Late Coming',r=>r.late>0,['Date','Day','Shift','In','Late Hrs'],r=>[dmy(r.date),weekday(r.date),r.shift,r.in,hhmm(r.late)]),
 opt('late1','Late Coming 1',['period'],[{h:'Paycode'},{h:'Employee Name'},{h:'Department'},{h:'Late Days',cls:'num'},{h:'Late Hrs',cls:'num'}],ctx=>performanceRows(ctx).filter(r=>r.lateDays).map(r=>[r.e.paycode,r.e.name,r.e.department,r.lateDays,hhmm(r.late)])),
 dayList('absent','Absent',r=>absentMark(r.first)||absentMark(r.second),['Date','Day','1st','2nd'],r=>[dmy(r.date),weekday(r.date),r.first,r.second]),
 dayList('overtime','Overtime Register',r=>r.ot>0,['Date','Day','In','Out','Work Hrs','OT Hrs'],r=>[dmy(r.date),weekday(r.date),r.in,r.out,hhmm(r.work),hhmm(r.ot)]),
 opt('night','Only Night/Fooding',['period'],[{h:'Paycode'},{h:'Employee Name'},{h:'Department'},{h:'Present',cls:'num'},{h:'Fooding Rate',cls:'num'},{h:'Fooding Amt',cls:'num'},{h:'Night Rate',cls:'num'},{h:'Night Amt',cls:'num'}],
  ctx=>allowanceRows(ctx,[{label:'Fooding',on:'foodAlw',rate:'food1'},{label:'Night',on:'nightAlw',rate:'night1'}]).map(r=>[r.e.paycode,r.e.name,r.e.department,nz(r.present),...r.items.flatMap(i=>i.on?[n2(i.rate),n2(i.amount)]:['',''])])),
 {value:'special',label:'Attendence Special',needs:['period'],build:specialPages},
 opt('costing','Costing',['period','salaries'],[{h:'Department'},{h:'Employees',cls:'num'},{h:'Man-days',cls:'num'},{h:'OT Hrs',cls:'num'},{h:'Gross Salary',cls:'num'},{h:'Cost / Man-day',cls:'num'}],costingRows),
 dayList('mispunch','Mispunch',r=>(!!r.in!==!!r.out)||r.first==='MS'||r.second==='MS',['Date','Day','Shift','In','Out','1st','2nd'],r=>[dmy(r.date),weekday(r.date),r.shift,r.in,r.out,r.first,r.second]),
 opt('tea','Tea Monthly',['period'],[{h:'Paycode'},{h:'Employee Name'},{h:'Department'},{h:'Present',cls:'num'},{h:'Tea Rate',cls:'num'},{h:'Tea Amount',cls:'num'}],
  ctx=>allowanceRows(ctx,[{label:'Tea',on:'teaAlw',rate:'tea1'}]).map(r=>[r.e.paycode,r.e.name,r.e.department,nz(r.present),n2(r.items[0].rate),n2(r.items[0].amount)])),
 opt('summary','Attendance Summary',['period'],[{h:'Paycode'},{h:'Employee Name'},{h:'Department'},{h:'Present',cls:'num'},{h:'OD',cls:'num'},{h:'Absent',cls:'num'},{h:'WO',cls:'num'},{h:'HD',cls:'num'},{h:'Leave',cls:'num'},{h:'LWP',cls:'num'}],
  ctx=>periodRows(ctx).map(r=>[r.e.paycode,r.e.name,r.e.department,nz(r.c.P||0),nz(r.c.OD||0),nz(r.c.A||0),nz(r.c.WO||0),nz(r.c.HD||0),nz(LEAVE.reduce((s,k)=>s+(r.c[k]||0),0)),nz(r.c.LWP||0)])),
 opt('otdays','OT Days (OT hours / 8)',['period'],[{h:'Paycode'},{h:'Card No.'},{h:'Employee Name'},{h:'Department'},{h:'OT Hrs',cls:'num'},{h:'OT Days',cls:'num'}],otDayRows),
 opt('elcredit','EL Credit (Unit 3)',['period','salaries'],[{h:'Paycode'},{h:'Card No.'},{h:'Employee Name'},{h:'Department'},{h:'Unit'},{h:'Net Payable',cls:'num'},{h:'EL Credit',cls:'num'}],elRows),
 opt('absalert','Unauthorized Absence Alert (start / end of period)',['period'],[{h:'Paycode'},{h:'Card No.'},{h:'Employee Name'},{h:'Designation'},{h:'Department'},{h:'Absent From'},{h:'Last Absent Day'},{h:'Days',cls:'num'},{h:'Where'}],boundaryRows),
 {value:'absletter',label:'Unauthorized Absence Notice (letters)',note:'One notice letter per employee who was absent without leave at the start or the end of the period. Print it or save it as PDF.',needs:['period'],build:noticePages},
 opt('absent10','Continuous Absence Alert',['period'],[{h:'Paycode'},{h:'Card No.'},{h:'Employee Name'},{h:'Department'},{h:'Absent From'},{h:'Last Absent Day'},{h:'Days',cls:'num'},{h:'Absent Days',cls:'num'},{h:'Status'}],absenceRows),
 {value:'otexport',label:'OT Exports',needs:['period'],hidden:true,build:()=>[],action:otExport},
]};

// Time Attendence > Periodically Reports — the original's "Periodcaly Detail" (Date Select / To Date, Weekly / Fortnighty).
const blockOf=(ctx:ReportContext,date:string)=>{const len=ctx.options.fields.span==='fortnightly'?14:7;const n=Math.floor((Date.parse(date)-Date.parse(ctx.from))/864e5/len);const s=new Date(Date.parse(ctx.from)+n*len*864e5).toISOString().slice(0,10);const e=new Date(Math.min(Date.parse(s)+(len-1)*864e5,Date.parse(ctx.to))).toISOString().slice(0,10);return {n,label:`${len===7?'Week':'Fortnight'} ${n+1} (${dmy(s)} – ${dmy(e)})`};};
function detailPages(ctx:ReportContext){
 // "Attendance" ticked: only the day marks, one line per employee; otherwise every day with its times, block by block.
 if(ctx.options.fields.attendance==='1')return specialMarks(ctx);
 const rows:(string|number|ReactNode)[][]=[];
 for(const {e,days} of perEmployee(ctx)){if(!days.length)continue;let current=-1;let block:PeriodDay[]=[];const flush=()=>{if(!block.length)return;const b=blockOf(ctx,block[0].date);rows.push(['','',<b key={'t'+e.id+b.n}>{b.label}</b>,'','','','',`Present ${nz(presentOf(block))}`,hhmm(block.reduce((s,d)=>s+d.work,0)),hhmm(block.reduce((s,d)=>s+d.ot,0))]);block=[];};
  for(const d of days){const b=blockOf(ctx,d.date).n;if(b!==current){flush();current=b;}block.push(d);rows.push([e.paycode,e.name,dmy(d.date),weekday(d.date),d.in,d.out,d.first,d.second,hhmm(d.work),hhmm(d.ot)]);}flush();}
 return tablePages(ctx,{key:'pd',title:'Attendance Detail',subtitle:`${periodTitle(ctx)} · ${ctx.options.fields.span==='fortnightly'?'Fortnighty':'Weekly'}`,perPage:34,columns:[{h:'Paycode'},{h:'Employee Name'},{h:'Date',cls:'c'},{h:'Day'},{h:'In',cls:'c'},{h:'Out',cls:'c'},{h:'1st',cls:'c'},{h:'2nd',cls:'c'},{h:'Work Hrs',cls:'c'},{h:'OT Hrs',cls:'c'}],rows});}
// A range longer than 31 days is printed in blocks of 31 dates, each with Present counted over its own dates.
function specialMarks(ctx:ReportContext){const all:string[]=[];for(let d=new Date(ctx.from+'T00:00:00Z');d.toISOString().slice(0,10)<=ctx.to;d.setUTCDate(d.getUTCDate()+1))all.push(d.toISOString().slice(0,10));const emps=perEmployee(ctx);
 return chunk(all,31).flatMap((dates,b)=>{const first=dates[0],last=dates.at(-1)!;
  const rows=emps.map(({e,days})=>{const inBlock=days.filter(d=>d.date>=first&&d.date<=last);const by=new Map(inBlock.map(d=>[d.date,d]));return [e.paycode,e.name,...dates.map(dt=>{const d=by.get(dt);return d?(d.first===d.second?d.first:`${d.first||'-'}/${d.second||'-'}`):'';}),nz(presentOf(inBlock))];});
  return tablePages(ctx,{key:'pa'+b,title:'Attendance',subtitle:`From ${dmy(first)} To ${dmy(last)}`,perPage:24,columns:[{h:'Paycode'},{h:'Employee Name'},...dates.map(d=>({h:all.length>31?<>{d.slice(8,10)}<br/>{d.slice(5,7)}</>:d.slice(8,10),cls:'c'})),{h:'Present',cls:'num'}],rows});});}
// Salary Generate and Exports: wages for each week / fortnight of the period = paid days × daily rate (+ OT for OT-allowed
// employees at twice the hourly rate, 8 hours a day). Daily rate = total salary rate for daily-rated staff, rate ÷ 30 for monthly.
async function periodSalaryExport(ctx:ReportContext){
 const [rates,empsal]=await Promise.all(['tbsal','tbempsal'].map(table=>requestJson<{rows:MasterRow[]}>('/api/masters?'+new URLSearchParams({dataset:ctx.dataset,table}))));const heads=new Map<string,number>();for(const r of rates.rows)heads.set(trimCell(r.values.emp_code)+'|'+trimCell(r.values.e_code),num(trimCell(r.values.rt1)));
 const total=new Map<string,number>();for(const [k,v] of heads){const emp=k.slice(0,k.lastIndexOf('|'));total.set(emp,(total.get(emp)||0)+v);}
 // Employee salary settings replace the employee master's salary mode and OT tick, as in the salary calculation.
 const over=new Map(empsal.rows.map(r=>[trimCell(r.values.emp_code),r.values]));
 const out:(string|number)[][]=[];const paid=(d:PeriodDay)=>[d.first,d.second].reduce((s,m)=>s+(['P','OD','WO','HD','EL','PL','CL','SL','CO','MT','SP'].includes(m)?.5:0),0);
 for(const {e,days} of perEmployee(ctx)){if(!days.length)continue;const x=extraOf(ctx,e);const key=String(e.sourceKey||e.id);const o=over.get(key);const val=(col:string,fb?:string)=>o&&trimCell(o[col])!==''?trimCell(o[col]):(fb||'');
  const salMode=val('sal_mode',x?.salMode),otAlw=val('ot_alw',x?.otAlw);const rate=total.get(key)||0;const daily=salMode==='1'||salMode==='2'?rate:rate/30;const blocks=new Map<number,{label:string;days:number;ot:number}>();
  for(const d of days){const b=blockOf(ctx,d.date);const r=blocks.get(b.n)||{label:b.label,days:0,ot:0};r.days+=paid(d);r.ot+=d.ot;blocks.set(b.n,r);}
  for(const b of blocks.values()){const wages=Math.round(daily*b.days);const otAmt=otAlw==='1'?Math.round(daily/8*2*b.ot/60):0;out.push([b.label,e.paycode,e.name,e.department,nz(b.days),n2(daily),wages,hhmm(b.ot),otAmt,wages+otAmt]);}}
 if(!out.length)throw new Error('No attendance for the ticked employees in this period.');
 await exportExcel(`Period_Salary_${ctx.from}_${ctx.to}.xlsx`,[{name:'Salary',rows:[['Period','Paycode','Employee Name','Department','Paid Days','Daily Rate','Wages','OT Hrs','OT Amount','Total'],...out]}]);toast.success('Export Successfully');}
export const periodicConfig:ReportConfig={period:'range',periodLabels:{from:'Date Select',to:'To Date'},filters:ALL_FILTERS.filter(f=>f!=='company'),sex:true,withLeft:true,
 fields:[{key:'attendance',label:'Attendance',kind:'check',place:'middle',default:'0'},{key:'span',label:'Period',kind:'radio',place:'middle',default:'weekly',options:[{value:'weekly',label:'Weekly'},{value:'fortnightly',label:'Fortnighty'}]}],
 extraButtons:[{label:'Salary Generate and Exports',option:'salaryexport'}],options:[
 {value:'detail',label:'Attendance Detail',needs:['period'],build:detailPages,excel:ctx=>[['Paycode','Employee Name','Date','Day','In','Out','1st','2nd','Work Hrs','OT Hrs'],...periodDays(ctx).map(d=>[d.e.paycode,d.e.name,dmy(d.date),weekday(d.date),d.in,d.out,d.first,d.second,hhmm(d.work),hhmm(d.ot)])]},
 opt('inactive','Inactive Punch ID Review (60+ days, no attendance)',['period'],[{h:'Paycode'},{h:'Card No. / Punch ID'},{h:'Employee Name'},{h:'Designation'},{h:'Department'},{h:'Days in range',cls:'num'},{h:'Action'}],inactiveRows),
 opt('empmonths','Employee-wise Month-to-Month Attendance',['period'],EMP_MONTH_COLS,empMonthRows,34),
 opt('holidayrule','Holiday Benefit (minimum present days rule)',['period'],HOLIDAY_RULE_COLS,holidayRuleRows,34),
 opt('misdept','MIS: Department-wise Attendance',['period'],MIS_COLS('Department'),ctx=>misGroupRows(ctx,e=>e.department)),
 opt('misunit','MIS: Unit-wise Attendance',['period'],MIS_COLS('Unit'),ctx=>misGroupRows(ctx,e=>e.location)),
 opt('mistrend','MIS: Month-to-Month Trend',['period'],TREND_COLS,trendRows),
 {value:'salaryexport',label:'Salary Generate and Exports',needs:['period'],hidden:true,build:()=>[],action:periodSalaryExport},
]};

// Time Attendence > Combined Reports — the month's attendance totals and saved salary side by side.
const combinedRows=(ctx:ReportContext)=>ctx.employees.map(e=>{const a=ctx.attendance.get(e.id);const c=markCounts(a,1,31);const s=ctx.salaries.get(e.id);const lv=LEAVE.reduce((x,k)=>x+(c[k]||0),0);
 const ot=(a?.days||[]).reduce((x,d)=>x+minutes(d.ot),0);return [e.paycode,e.name,e.department,nz((c.P||0)+(c.OD||0)),nz(c.WO||0),nz(c.HD||0),nz(lv),nz(c.A||0),nz(typeof a?.totals.payable==='number'?a.totals.payable:0),hhmm(ot),n2(s?.gross),n2(s?.totalDeductions),n2(s?.net)];});
export const combinedConfig:ReportConfig={period:'month',filters:[...ALL_FILTERS],sex:true,withLeft:true,options:[
 ...ranchiOptions,
 {value:'combined',label:'Attendance and Salary',needs:['attendance','salaries'],build:ctx=>tablePages(ctx,{key:'cb',title:'Combined Report',subtitle:`For the month of ${monthLabel(ctx.month)}`,perPage:30,
  columns:[{h:'Paycode'},{h:'Employee Name'},{h:'Department'},{h:'W.Day',cls:'num'},{h:'WO',cls:'num'},{h:'HD',cls:'num'},{h:'LV',cls:'num'},{h:'AB',cls:'num'},{h:'P.Day',cls:'num'},{h:'OT Hrs',cls:'num'},{h:'Gross',cls:'num'},{h:'Deduction',cls:'num'},{h:'Net',cls:'num'}],rows:combinedRows(ctx)}),
  excel:ctx=>[['Paycode','Employee Name','Department','W.Day','WO','HD','LV','AB','P.Day','OT Hrs','Gross','Deduction','Net'],...combinedRows(ctx).map(r=>r.map(v=>v??''))]},
 {value:'department',label:'Department Summary',needs:['attendance','salaries'],build:ctx=>{const by=new Map<string,{n:number;days:number;net:number}>();for(const e of ctx.employees){const k=e.department||'(no department)';const r=by.get(k)||{n:0,days:0,net:0};const a=ctx.attendance.get(e.id);r.n++;r.days+=typeof a?.totals.payable==='number'?a.totals.payable:0;r.net+=ctx.salaries.get(e.id)?.net||0;by.set(k,r);}
  return tablePages(ctx,{key:'cd',title:'Department Summary',subtitle:`For the month of ${monthLabel(ctx.month)}`,perPage:34,columns:[{h:'Department'},{h:'Employees',cls:'num'},{h:'P.Days',cls:'num'},{h:'Net Salary',cls:'num'}],rows:[...by.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([d,r])=>[d,r.n,nz(r.days),n2(r.net)])});}},
]};
