'use client';
import './time-office.css';
import './lay-off.css';
import {Fragment,useEffect,useMemo,useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {toast} from 'sonner';
import {monthDays,type AttendanceMonth,type Employee} from '@/lib/payroll';
import {exportExcel,requestJson} from '@/lib/client-api';
import {pickMonths,monthLabel,realResignDate} from '@/lib/report-utils';
import {hhmm,toMin} from '@/lib/time-calc';
import {defaultOtRule,employeeRuleOf,otRuleFor,salaryModeLabel,type OtRule} from '@/lib/ot-rules';
import {sortEmployees} from './employee-pick';

// The salary mode: OT, or "Fix days" with the number of days typed in (any number 1-31): only that many days are paid, never more. value = 'ot' | 'dept' | the days ('25', '26' ...)
function ModeInput({value,onCommit,disabled,deptLabel,bold}:{value:string;onCommit:(v:string)=>void;disabled?:boolean;deptLabel?:string;bold?:boolean}){
 const fix=value!=='ot'&&value!=='dept';const [n,setN]=useState(fix?value:'25');
 useEffect(()=>{if(fix)setN(value);},[value,fix]);
 const send=()=>{const d=Math.round(Number(n));if(!Number.isFinite(d)||d<1||d>31){toast.error('Days: a number from 1 to 31.');setN(fix?value:'25');return;}if(String(d)!==value)onCommit(String(d));};
 return <span style={{display:'inline-flex',gap:4,alignItems:'center'}}>
  <select className="to-input" disabled={disabled} style={bold?{fontWeight:700}:undefined} title="OT: the OT is worked out. Fix days: type the days; only that many days are paid, never more, and the per day rate is the monthly salary / those days" value={fix?'fix':value} onChange={e=>{const v=e.target.value;onCommit(v==='fix'?(String(Math.round(Number(n))||25)):v);}}>
   {deptLabel!==undefined&&<option value="dept">Same as department ({deptLabel})</option>}<option value="ot">OT</option><option value="fix">Fix days</option></select>
  {fix&&<><input className="to-input" style={{width:56}} type="number" min={1} max={31} step={1} inputMode="numeric" disabled={disabled} value={n} onChange={e=>setN(e.target.value)} onBlur={send} onKeyDown={e=>{if(e.key==='Enter')(e.target as HTMLInputElement).blur();}}/><small>days</small></>}</span>;
}
const pad=(n:number)=>String(n).padStart(2,'0');
const deptOf=(e:Employee)=>e.department||'';
const num=(v:string,d:number)=>{const n=Number(v);return Number.isFinite(n)&&n>=0?n:d;};

// Transaction > OT Rules & Report. Rules: every department has its own OT rule (OT on / no OT, the shortest stay that counts, the step it is rounded down to, the rate, the lunch rule).
// A department without a rule keeps the old way (the OT flag of the employee and the shift's OT slabs). Report: the OT of the month per employee (after-shift and lunch-saved hours) with the OT days to pay.
export function OtSetup({dataset,employees,month,setMonth}:{dataset:string;employees:Employee[];month:string;setMonth:(m:string)=>void}){
 const client=useQueryClient();const n=monthDays(month);
 const [tab,setTab]=useState<'rules'|'report'>('rules');const [busy,setBusy]=useState(false);const [dept,setDept]=useState('');const [draft,setDraft]=useState<Record<string,OtRule>>({});
 const rulesQ=useQuery({queryKey:['ot-rules',dataset],queryFn:({signal})=>requestJson<{rules:OtRule[]}>('/api/ot-rules?'+new URLSearchParams({dataset}),{signal}),refetchOnWindowFocus:false});const rules=rulesQ.data?.rules||[];
 const recordsQ=useQuery({queryKey:['time-office','month',dataset,month],queryFn:({signal})=>requestJson<{attendance:AttendanceMonth[]}>('/api/records?'+new URLSearchParams({month,dataset}),{signal}),refetchOnWindowFocus:false,enabled:tab==='report'});
 const active=(e:Employee)=>{const dol=realResignDate(e);return !(dol&&dol<month+'-01')&&!(e.doj&&e.doj.slice(0,10)>`${month}-${pad(n)}`);};
 const people=useMemo(()=>employees.filter(active),[employees,month]);// eslint-disable-line react-hooks/exhaustive-deps
 const departments=useMemo(()=>[...new Set(people.map(deptOf))].sort(),[people]);
 const countOf=(d:string)=>people.filter(e=>deptOf(e)===d).length;
 const ruleOf=(d:string):OtRule|undefined=>draft[d]||otRuleFor(rules,d);
 // employee overrides: the salary mode of ONE employee (the rest of the rule stays the department's)
 const empRules=rules.filter(r=>r.employee);
 // a department opens to its employees (click its name): tick some of them and give them a salary mode of their own, or set one employee directly
 const [open,setOpen]=useState<string[]>([]);const [sel,setSel]=useState<string[]>([]);const [bulk,setBulk]=useState('25');   // bulk / mode: 'dept' (same as the department), 'ot' or the fixed days ('25', '27', '28')
 const toggleOpen=(d:string)=>setOpen(o=>o.includes(d)?o.filter(x=>x!==d):[...o,d]);
 // the four salary modes: OT, 25 fix, 27 fix, 28 fix (a rule saved with another N keeps showing it)
 const modeValue=(r?:OtRule)=>r?.fixed25?String(r.fixedDays??25):'ot';
 const ownMode=(e:Employee)=>{const r=employeeRuleOf(rules,e.paycode);return r?modeValue(r):'dept';};
 // one employee's own salary mode ('dept' takes the employee's own rule away: the department's mode applies again)
 async function setEmpMode(e:Employee,mode:string):Promise<boolean>{
  if(mode==='dept')return employeeRuleOf(rules,e.paycode)?call({action:'remove',employee:e.paycode}):true;
  const fix=mode!=='ot';return call({action:'save',employee:e.paycode,enabled:true,fixed25:fix,fixedDays:fix?Number(mode):undefined,halfOt:false});}
 async function applySelected(list:Employee[]){const todo=list.filter(e=>sel.includes(e.paycode));if(!todo.length){toast.error('Tick the employees first.');return;}
  let done=0;for(const e of todo){if(!await setEmpMode(e,bulk))break;done++;}
  if(done){setSel(s=>s.filter(p=>!todo.slice(0,done).some(e=>e.paycode===p)));toast.success(`${done} employee(s): ${bulk==='dept'?'same as the department':bulk==='ot'?'OT':bulk+' fix'}. It is used the next time the attendance and the salary sheet are worked out.`);}}
 const edit=(d:string,patch:Partial<OtRule>)=>setDraft(x=>({...x,[d]:{...(x[d]||otRuleFor(rules,d)||defaultOtRule(d)),...patch}}));
 async function call(body:Record<string,unknown>){setBusy(true);try{await requestJson('/api/ot-rules',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({dataset,...body})});await client.invalidateQueries({queryKey:['ot-rules',dataset]});return true;}catch(e){toast.error((e as Error).message);return false;}finally{setBusy(false);}}
 async function saveRule(d:string,rule=ruleOf(d)||defaultOtRule(d)){if(await call({action:'save',...rule,department:d})){setDraft(x=>{const y={...x};delete y[d];return y;});toast.success(`OT rule of ${d||'(no department)'} saved. It is used the next time the attendance is worked out (automatic, within a few minutes of someone being signed in, or Machine Download).`);}}
 async function copyToAll(d:string){const r=ruleOf(d)||defaultOtRule(d);for(const x of departments.filter(Boolean)){const own=ruleOf(x);if(!await call({action:'save',...r,fixed25:!!own?.fixed25,fixedDays:own?.fixedDays,halfOt:!!own?.halfOt,halfOtDays:own?.halfOtDays,department:x}))return;}setDraft({});toast.success('The rule is saved for every department.');}

 const rows=useMemo(()=>{
  const out:{e:Employee;days:number;after:number;lunch:number;total:number;mult:number}[]=[];
  const by=new Map((recordsQ.data?.attendance||[]).map(a=>[a.employeeId,a]));
  for(const e of sortEmployees(people.filter(e=>!dept||deptOf(e)===dept),'paycode')){const a=by.get(e.id);if(!a)continue;let days=0,total=0,lunch=0;for(const d of a.days){const t=toMin(d.ot)||0;if(t>0){days++;total+=t;lunch+=Math.min(t,toMin(d.otLunch)||0);}}
   if(total>0)out.push({e,days,after:total-lunch,lunch,total,mult:otRuleFor(rules,deptOf(e),e.paycode)?.multiplier||1});}
  return out;
 },[recordsQ.data,people,dept,rules]);
 const payDays=(r:{total:number;mult:number})=>Math.round(r.total/60/8*r.mult*100)/100;
 async function exportReport(){await exportExcel(`OT_Report_${month}.xlsx`,[{name:'OT',rows:[['Sno','Paycode','Card No.','Employee Name','Department','OT Days','After-shift Hrs','Lunch saved Hrs','Total OT Hrs','Rate (x)','OT Presant (Hrs ÷ 8 × rate)'],...rows.map((r,i)=>[i+1,r.e.paycode,r.e.cardNo||r.e.paycode,r.e.name,deptOf(r.e),r.days,hhmm(r.after),hhmm(r.lunch),hhmm(r.total),r.mult,payDays(r)])]}]);}
 const tot=rows.reduce((s,r)=>({after:s.after+r.after,lunch:s.lunch+r.lunch,total:s.total+r.total,pay:s.pay+payDays(r)}),{after:0,lunch:0,total:0,pay:0});
 return <section className="lo-page">
  <div className="lo-head"><h1>OT Rules &amp; Report</h1><label className="to-field lo-month">Month Name<select value={month} onChange={e=>{if(!busy)setMonth(e.target.value);}} disabled={busy}>{[...new Set([...pickMonths.map(m=>m.value),month])].sort().map(v=><option key={v} value={v}>{monthLabel(v)}</option>)}</select></label>
   <div className="lo-tabs"><button type="button" className={'to-btn'+(tab==='rules'?' is-primary':'')} onClick={()=>setTab('rules')}>Department Rules ({rules.length-empRules.length}) · Employees ({empRules.length})</button><button type="button" className={'to-btn'+(tab==='report'?' is-primary':'')} onClick={()=>setTab('report')}>OT Report</button></div></div>
  {tab==='rules'&&<div className="lo-record">
   <p className="to-note">One rule for each department. <b>OT = stay after the shift end</b> (counted only when it is at least <i>Minimum</i> minutes, rounded down to the <i>Step</i>) <b>+ lunch saved</b>: the lunch is <i>Lunch</i> minutes; when a person punches out and in for a shorter lunch, the saved time (rounded down to the lunch step) is paid as extra. A department with no rule keeps the old way (OT flag of the employee). Working on a weekly off / holiday counts as OT for the whole day. Saved rules are used when the attendance is worked out again (Update from machines / Machine Download).</p>
   <table className="lo-table"><thead><tr><th>Department</th><th>OT</th><th>Minimum (min)</th><th>Step (min)</th><th>Rate</th><th>Lunch (min)</th><th>Lunch extra</th><th>Lunch step (min)</th><th>Salary mode (Slry Mode)</th><th/></tr></thead>
    <tbody>{departments.filter(Boolean).map(d=>{const r=ruleOf(d),saved=!!otRuleFor(rules,d),dirty=!!draft[d];const list=open.includes(d)?sortEmployees(people.filter(e=>deptOf(e)===d),'paycode'):[],ownCount=people.filter(e=>deptOf(e)===d&&employeeRuleOf(rules,e.paycode)).length;return <Fragment key={d||'none'}><tr>
     <td><button type="button" className="to-btn" title="Show the employees of this department" onClick={()=>toggleOpen(d)}>{open.includes(d)?'▾':'▸'} {d||'(no department)'}</button> <small>({countOf(d)})</small>{!saved&&!dirty&&<small> · no rule</small>}{ownCount>0&&<small> · {ownCount} own</small>}</td>
     <td><select className="to-input" value={r?(r.enabled?'on':'off'):'none'} onChange={e=>e.target.value!=='none'&&edit(d,{enabled:e.target.value==='on'})}>{!r&&<option value="none">No rule</option>}<option value="on">OT on</option><option value="off">No OT</option></select></td>
     <td><input className="to-input" style={{width:70}} inputMode="numeric" disabled={!r} value={r?.minimum??''} onChange={e=>edit(d,{minimum:num(e.target.value,30)})}/></td>
     <td><input className="to-input" style={{width:70}} inputMode="numeric" disabled={!r} value={r?.step??''} onChange={e=>edit(d,{step:num(e.target.value,30)})}/></td>
     <td><select className="to-input" disabled={!r} value={r?.multiplier??1} onChange={e=>edit(d,{multiplier:Number(e.target.value)})}><option value={1}>Single (x1)</option><option value={1.5}>x1.5</option><option value={2}>Double (x2)</option></select></td>
     <td><input className="to-input" style={{width:70}} inputMode="numeric" disabled={!r} value={r?.lunch??''} onChange={e=>edit(d,{lunch:num(e.target.value,60)})}/></td>
     <td><input type="checkbox" disabled={!r} checked={!!r?.lunchExtra} onChange={e=>edit(d,{lunchExtra:e.target.checked})}/></td>
     <td><input className="to-input" style={{width:70}} inputMode="numeric" disabled={!r||!r.lunchExtra} value={r?.lunchStep??''} onChange={e=>edit(d,{lunchStep:num(e.target.value,30)})}/></td>
     <td><ModeInput disabled={busy} value={modeValue(r)} onCommit={v=>void saveRule(d,{...(ruleOf(d)||defaultOtRule(d)),fixed25:v!=="ot",fixedDays:v!=="ot"?Number(v):undefined,halfOt:false,halfOtDays:undefined})}/></td>
     <td>{!r?<button type="button" className="to-btn" disabled={busy} onClick={()=>edit(d,{})}>Add rule</button>:<><button type="button" className="to-btn is-primary" disabled={busy||(!dirty&&saved)} onClick={()=>void saveRule(d)}>Save</button> <button type="button" className="to-btn" disabled={busy} title="Save this rule for every department" onClick={()=>void copyToAll(d)}>Copy to all</button>{saved&&<> <button type="button" className="to-btn" disabled={busy} title="The department goes back to the employee OT flag" onClick={()=>void call({action:'remove',department:d})}>Remove rule</button></>}</>}</td></tr>
     {open.includes(d)&&<tr><td colSpan={10} style={{background:'#f6f8fb'}}>
      <div className="to-row" style={{marginBottom:6}}><b>{d} · {list.length} employee(s)</b>
       <button type="button" className="to-btn" onClick={()=>setSel(s=>list.every(e=>s.includes(e.paycode))?s.filter(p=>!list.some(e=>e.paycode===p)):[...new Set([...s,...list.map(e=>e.paycode)])])}>{list.every(e=>sel.includes(e.paycode))?'Untick all':'Tick all'}</button>
       <ModeInput value={bulk} onCommit={setBulk} deptLabel="remove own mode"/>
       <button type="button" className="to-btn is-primary" disabled={busy||!list.some(e=>sel.includes(e.paycode))} onClick={()=>void applySelected(list)}>Apply to ticked ({list.filter(e=>sel.includes(e.paycode)).length})</button></div>
      <table className="lo-table"><thead><tr><th/><th>Paycode</th><th>Employee</th><th>Salary mode</th></tr></thead>
       <tbody>{list.map(e=>{const own=employeeRuleOf(rules,e.paycode);return <tr key={e.id}><td><input type="checkbox" checked={sel.includes(e.paycode)} onChange={x=>setSel(s=>x.target.checked?[...s,e.paycode]:s.filter(p=>p!==e.paycode))}/></td><td>{e.paycode}</td><td>{e.name}</td>
        <td><ModeInput disabled={busy} bold={!!own} value={ownMode(e)} deptLabel={salaryModeLabel(otRuleFor(rules,d))||'no rule'} onCommit={v=>void setEmpMode(e,v)}/></td></tr>;})}</tbody></table>
     </td></tr>}</Fragment>;})}
     {!departments.length&&<tr><td colSpan={10}>No department.</td></tr>}</tbody></table>
   <p className="to-note">Click a department name to open its employees. The <b>Salary mode</b> of a department is saved the moment you pick it (it applies to every employee of the department who has no mode of his own). Inside an open department tick some employees and use <b>Apply to ticked</b>, or pick a mode on one employee: that employee then has his own mode (shown in bold); <i>Same as department</i> takes it away again. Only the salary mode of the employee changes; minimum, step, rate and lunch stay the department's.</p>
   <p className="to-note"><b>Salary mode</b> is what the <i>Slry Mode</i> column of the Salary Sheet (one month) shows for the department's employees: <b>OT</b>, <b>25 fix</b>, <b>27 fix</b> or <b>28 fix</b>. <b>OT</b>: the OT is worked out in the sheet (per day rate = monthly salary / 25). <b>N fix</b> (25, 27, 28): no OT; only N days are paid (8 hours x N make the full month, fewer hours mean fewer present days: working hours / 8, rounded to the half day, never more than N) and the per day rate is the monthly salary divided by that same N, so N full days pay exactly the monthly salary. A department with no rule shows nothing there. Works in the salary and the salary sheets; "Copy to all" leaves each department's own salary mode and N as it is.</p>
   <p className="to-note">The salary follows the rule: every employee of a department with "OT on" is paid its OT hours (hourly wage = day wage ÷ 8 × the Rate); "No OT" pays none. An employee with a fixed OT rate in the salary settings keeps that rate. Departments with no rule keep the employee's own OT flag. The OT report shows OT Presant = hours ÷ 8 × rate.</p></div>}
  {tab==='report'&&<div className="lo-record">
   <div className="to-row"><label>Department<select className="to-input" value={dept} onChange={e=>setDept(e.target.value)}><option value="">All departments</option>{departments.map(d=><option key={d} value={d}>{d||'(no department)'}</option>)}</select></label><button type="button" className="to-btn" disabled={!rows.length} onClick={()=>void exportReport()}>Export Excel</button><span className="to-note">{recordsQ.isPending?'Loading...':`${rows.length} employee(s) with OT in ${monthLabel(month)}`}</span></div>
   <table className="lo-table"><thead><tr><th>Sno</th><th>Paycode</th><th>Employee Name</th><th>Department</th><th>OT days</th><th>After-shift Hrs</th><th>Lunch saved Hrs</th><th>Total OT Hrs</th><th>Rate</th><th>OT Presant</th></tr></thead>
    <tbody>{rows.map((r,i)=><tr key={r.e.id}><td>{i+1}</td><td>{r.e.paycode}</td><td>{r.e.name}</td><td>{deptOf(r.e)}</td><td>{r.days}</td><td>{hhmm(r.after)}</td><td>{hhmm(r.lunch)}</td><td>{hhmm(r.total)}</td><td>x{r.mult}</td><td>{payDays(r)}</td></tr>)}
     {rows.length>0&&<tr><td colSpan={5}><b>Total</b></td><td><b>{hhmm(tot.after)}</b></td><td><b>{hhmm(tot.lunch)}</b></td><td><b>{hhmm(tot.total)}</b></td><td/><td><b>{Math.round(tot.pay*100)/100}</b></td></tr>}
     {!rows.length&&!recordsQ.isPending&&<tr><td colSpan={10}>No OT in this month. After saving a rule the attendance is worked out again automatically within a few minutes.</td></tr>}</tbody></table></div>}
 </section>;
}
