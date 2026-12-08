'use client';
import './time-office.css';
import './lay-off.css';
import {useEffect,useMemo,useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {toast} from 'sonner';
import {emptyMonth,monthDays,type AttendanceMonth,type Employee} from '@/lib/payroll';
import {exportExcel,requestJson} from '@/lib/client-api';
import {pickMonths,monthLabel,realResignDate} from '@/lib/report-utils';
import {withTotals,type Mark} from '@/lib/time-calc';
import {sortEmployees} from './employee-pick';
import {searcher,employeeFields,type SearchHay,type SearchText} from '@/lib/smart-search';
import {TickChips,addTerms,matchTerms} from './tick-chips';
import type {LayoffRule} from '@/lib/layoff-rules';
import {DateRangePicker} from './date-range-picker';
import {DayRangePicker} from './date-range-picker';

type SaveResult={results:{employeeId:string;revision?:number;error?:string}[]};
const pad=(n:number)=>String(n).padStart(2,'0');
const isLo=(d:{first:string;second:string})=>d.first==='LO'||d.second==='LO';
// a day the employee came to work: he has punches (machine or hand entered) - a lay-off is not put on such a day unless it is asked for
const worked=(d:{manualIn?:string;manualOut?:string;machineIn?:string;machineOut?:string;punches?:unknown[]})=>!!(d.manualIn||d.manualOut||d.machineIn||d.machineOut||(d.punches&&d.punches.length));
// 3, 4, 5, 9 -> "3-5, 9"
function dayRanges(days:number[]){const out:string[]=[];let s=0;for(let i=0;i<days.length;i++){if(i===0||days[i]!==days[i-1]+1)s=days[i];if(i===days.length-1||days[i+1]!==days[i]+1)out.push(s===days[i]?String(s):`${s}-${days[i]}`);}return out.join(', ');}

// Transaction > Lay-Off: pick a department, tick its employees (one by one or all), mark LO for some days of the month. The marks are saved in the attendance (so every attendance sheet and salary sheet shows them);
// the second tab is the record of who is on lay-off in the month.
export function LayOff({dataset,employees,month,setMonth}:{dataset:string;employees:Employee[];month:string;setMonth:(m:string)=>void}){
 const client=useQueryClient();const n=monthDays(month);
 const [tab,setTab]=useState<'mark'|'record'|'rules'>('mark');const [dept,setDept]=useState('');const [ids,setIds]=useState<string[]>([]);const [search,setSearch]=useState('');
 const [from,setFrom]=useState(1);const [to,setTo]=useState(n);const [busy,setBusy]=useState(false);const [status,setStatus]=useState('');const [filter,setFilter]=useState('');const [rm,setRm]=useState<string[]>([]);const [overPunch,setOverPunch]=useState(false);const [how,setHow]=useState<'mark'|'remove'>('mark');
 const recordsKey=['time-office','month',dataset,month];
 const url='/api/records?'+new URLSearchParams({month,dataset});
 const records=useQuery({queryKey:recordsKey,queryFn:({signal})=>requestJson<{attendance:AttendanceMonth[]}>(url,{signal}),refetchOnWindowFocus:false});
 const active=(e:Employee)=>{const dol=realResignDate(e);return !(dol&&dol<month+'-01')&&!(e.doj&&e.doj.slice(0,10)>`${month}-${pad(n)}`);};
 const people=useMemo(()=>employees.filter(active),[employees,month]);// eslint-disable-line react-hooks/exhaustive-deps
 const lay=useMemo(()=>{const m=new Map<string,number[]>();for(const a of records.data?.attendance||[]){const d=a.days.filter(isLo).map(x=>x.day);if(d.length)m.set(a.employeeId,d);}return m;},[records.data]);
 const departments=useMemo(()=>[...new Set(people.map(e=>e.department||'(no department)'))].sort(),[people]);
 const pool=how==='remove'?people.filter(e=>lay.has(e.id)):people;   // removing: only the employees who are on lay-off
 const deptList=[...new Set(pool.map(e=>e.department||'(no department)'))].sort();
 const deptOf=(e:Employee)=>e.department||'(no department)';
 const inDept=sortEmployees(pool.filter(e=>deptOf(e)===dept),'paycode');
 const [terms,setTerms]=useState<string[]>([]);useEffect(()=>setTerms([]),[dept,how]);
 const layHay=(e:Employee):[SearchHay,Record<string,SearchText>|undefined]=>[[e.name,e.paycode,e.cardNo,e.department],employeeFields(e)];
 const shown=(()=>{const test=searcher(search);return inDept.filter(e=>test([e.name,e.paycode,e.cardNo,e.department],employeeFields(e)));})();
 const allShown=shown.length>0&&shown.every(e=>ids.includes(e.id));
 const recordRows=people.filter(e=>lay.has(e.id)&&(!filter||deptOf(e)===filter)).sort((a,b)=>deptOf(a).localeCompare(deptOf(b))||a.paycode.localeCompare(b.paycode,undefined,{numeric:true}));
 const changeMonth=(v:string)=>{if(busy||v===month)return;setMonth(v);setIds([]);const days=monthDays(v);setFrom(1);setTo(days);setStatus('');};
 const post=(rows:AttendanceMonth[])=>requestJson<SaveResult>('/api/time-office',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'attendance-save-many',dataset,rows})});
 async function apply(clear:boolean){
  if(!dept||!ids.length){toast.error('Choose a department and tick its employees.');return;}
  if(!Number.isInteger(from)||!Number.isInteger(to)||from<1||to<from||to>n){toast.error(`Choose days between 1 and ${n}.`);return;}
  await run(inDept.filter(e=>ids.includes(e.id)),clear,from,to,dept,()=>setIds([]));
 }
 // The marking / removing itself, for any list of employees (the department screen and the record tab both use it).
 async function run(chosen:Employee[],clear:boolean,from:number,to:number,where:string,after?:()=>void){
  setBusy(true);
  try{
   const fresh=(await client.fetchQuery({queryKey:recordsKey,queryFn:({signal})=>requestJson<{attendance:AttendanceMonth[]}>(url,{signal}),staleTime:0})).attendance;const byId=new Map(fresh.map(a=>[a.employeeId,a]));
   let skipped=0;const rows=chosen.map(e=>{const base=byId.get(e.id)||emptyMonth(e.id,month);
    const days=base.days.map(d=>{if(d.day<from||d.day>to)return d;
     if(clear)return isLo(d)?{...d,first:(d.first==='LO'?'':d.first) as Mark,second:(d.second==='LO'?'':d.second) as Mark}:d;
     if(d.first==='NJ'||d.first==='LF')return d;
     if(!overPunch&&worked(d)){skipped++;return d;}
     return {...d,first:'LO' as Mark,second:'LO' as Mark,late:'',ot:''};});
    return withTotals({...base,days});});
   let done=0,failed=0;const errors:string[]=[];
   for(let i=0;i<rows.length;i+=40){const r=await post(rows.slice(i,i+40));for(const x of r.results){if(x.error){failed++;if(errors.length<3)errors.push(x.error);}else done++;}setStatus(`${Math.min(i+40,rows.length)} / ${rows.length}`);}
   // Removing a lay-off: the days are worked out again from the punches (hand-entered leave and the other lay-off days stay).
   if(clear&&done){for(let i=0;i<chosen.length;i+=100)await requestJson('/api/hr-payroll',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'process-attendance',dataset,month,employeeIds:chosen.slice(i,i+100).map(e=>e.id)})}).catch(()=>undefined);}
   void client.invalidateQueries({queryKey:['report']});void client.invalidateQueries({queryKey:['attendance',dataset]});await client.invalidateQueries({queryKey:recordsKey});
   const text=`${clear?'Lay-off removed':'Lay-off marked'} for ${done} employee${done===1?'':'s'} of ${where} (days ${from}${to>from?' to '+to:''}, ${monthLabel(month)})${failed?`; ${failed} not saved (${errors.join('; ')})`:''}.`;setStatus(text);(failed?toast.error:toast.success)(text);
   if(!failed){after?.();setRm([]);}
  }catch(error){toast.error((error as Error).message);}finally{setBusy(false);}
 }
 // Rules (automatic lay-off): a department and a period; in it an employee who does not come is marked LO by itself when the attendance is worked out
 const rulesQ=useQuery({queryKey:['layoff-rules',dataset],queryFn:({signal})=>requestJson<{rules:LayoffRule[]}>('/api/layoff-rules?'+new URLSearchParams({dataset}),{signal}),refetchOnWindowFocus:false});
 const [ruleDept,setRuleDept]=useState('');const [ruleFrom,setRuleFrom]=useState(`${month}-01`);const [ruleTo,setRuleTo]=useState(`${month}-${pad(n)}`);const [ruleNote,setRuleNote]=useState('');
 async function ruleCall(body:Record<string,unknown>){setBusy(true);try{await requestJson('/api/layoff-rules',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({dataset,...body})});await client.invalidateQueries({queryKey:['layoff-rules',dataset]});return true;}catch(e){toast.error((e as Error).message);return false;}finally{setBusy(false);}}
 async function addRule(){if(!ruleDept){toast.error('Choose a department.');return;}if(await ruleCall({action:'add',department:ruleDept,from:ruleFrom,to:ruleTo,note:ruleNote})){toast.success('Lay-off rule saved. It marks LO by itself when the attendance is worked out.');setRuleNote('');}}
 async function applyRule(r:LayoffRule){const first=month+'-01',last=`${month}-${pad(n)}`,lo=r.from>first?r.from:first,hi=r.to<last?r.to:last;if(lo>hi){toast.error(`This rule has no day in ${monthLabel(month)}.`);return;}
  await run(people.filter(e=>deptOf(e)===r.department),false,Number(lo.slice(8)),Number(hi.slice(8)),r.department);} async function exportRecord(){await exportExcel(`LayOff_${month}.xlsx`,[{name:'Lay-Off',rows:[['Sno','Paycode','Card No.','Employee Name','Department','Lay-off days','Days (dates)'],...recordRows.map((e,i)=>[i+1,e.paycode,e.cardNo||e.paycode,e.name,deptOf(e),lay.get(e.id)!.length,dayRanges(lay.get(e.id)!)+' '+monthLabel(month)])]}]);}
 return <section className="lo-page">
  <div className="lo-head"><h1>Lay-Off</h1><label className="to-field lo-month">Month Name<select value={month} onChange={e=>changeMonth(e.target.value)} disabled={busy}>{[...new Set([...pickMonths.map(m=>m.value),month])].sort().map(v=><option key={v} value={v}>{monthLabel(v)}</option>)}</select></label>
   <div className="lo-tabs"><button type="button" className={'to-btn'+(tab==='mark'?' is-primary':'')} onClick={()=>setTab('mark')}>Mark Lay-Off</button><button type="button" className={'to-btn'+(tab==='record'?' is-primary':'')} onClick={()=>setTab('record')}>Lay-Off Record ({lay.size})</button><button type="button" className={'to-btn'+(tab==='rules'?' is-primary':'')} onClick={()=>setTab('rules')}>Automatic Rules ({rulesQ.data?.rules.length||0})</button></div></div>
  {records.error&&<p className="to-note" role="alert">{(records.error as Error).message}</p>}
  {tab==='mark'&&<div className="lo-grid">
   <div className="lo-depts"><div className="lo-how"><button type="button" className={'to-btn'+(how==='mark'?' is-primary':'')} onClick={()=>{setHow('mark');setDept('');setIds([]);}}>Mark lay-off</button><button type="button" className={'to-btn'+(how==='remove'?' is-primary':'')} onClick={()=>{setHow('remove');setDept('');setIds([]);}}>Remove lay-off</button></div><b>1. Department{how==='remove'?' (with lay-off)':''}</b><ul>{!deptList.length&&<li className="to-note">{how==='remove'?'Nobody is on lay-off in this month.':'No department.'}</li>}{deptList.map(dep=>{const list=pool.filter(e=>deptOf(e)===dep);const on=list.filter(e=>lay.has(e.id)).length;return <li key={dep}><button type="button" className={dep===dept?'is-on':''} onClick={()=>{setDept(dep);setIds([]);setSearch('');}}><span>{dep}</span><small>{list.length} employees{on?` · ${on} on lay-off`:''}</small></button></li>;})}</ul></div>
   <div className="lo-emps"><b>2. Employees{dept?` of ${dept}`:''}</b>
    {!dept?<p className="to-note">Choose a department on the left.</p>:<>
     <div className="to-row"><input className="to-input" placeholder="Find (101, 102 … then Enter)" title="Enter = add to the list; only the listed employees are ticked" value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&search.trim()){e.preventDefault();const next=addTerms(terms,search);if(next.length!==terms.length){setTerms(next);setIds(matchTerms(next,inDept,layHay).map(x=>x.id));setSearch('');}}}}/>
      <button type="button" className="to-btn" onClick={()=>setIds(allShown?ids.filter(id=>!shown.some(e=>e.id===id)):[...new Set([...ids,...shown.map(e=>e.id)])])}>{allShown?'Unselect all':'Select all'}</button>
      <span className="to-note">{ids.length} of {inDept.length} ticked</span></div>
     <TickChips terms={terms} found={matchTerms(terms,inDept,layHay).length} onRemove={t=>{const next=terms.filter(x=>x!==t);setTerms(next);setIds(matchTerms(next,inDept,layHay).map(x=>x.id));}} onClear={()=>{setTerms([]);setIds([]);}}/>
     <div className="lo-list">{shown.map(e=><label key={e.id}><input type="checkbox" checked={ids.includes(e.id)} onChange={ev=>setIds(ev.target.checked?[...ids,e.id]:ids.filter(x=>x!==e.id))}/> <span>{e.paycode} · {e.name}</span>{lay.has(e.id)&&<em>Lay-off: {dayRanges(lay.get(e.id)!)}</em>}</label>)}{!shown.length&&<p className="to-note">No employee found.</p>}</div>
     <div className="to-row lo-days"><label>3. Days<DayRangePicker month={month} from={from} to={to} onChange={(a,b)=>{setFrom(a);setTo(b);}}/></label>{how==='mark'&&<label title="By default a day on which the employee punched (came to work) is left as it is"><input type="checkbox" checked={overPunch} onChange={e=>setOverPunch(e.target.checked)}/> Also mark days on which the employee punched</label>}</div>
     <div className="to-row">{how==='mark'?<button type="button" className="to-btn is-primary" disabled={busy||!ids.length} onClick={()=>void apply(false)}>Mark Lay-Off</button>:<button type="button" className="to-btn is-primary" disabled={busy||!ids.length} onClick={()=>void apply(true)}>Remove Lay-Off</button>}{status&&<span className="to-note">{status}</span>}</div></>}
   </div></div>}
  {tab==='rules'&&<div className="lo-record">
   <p className="to-note">Declare a lay-off for a department and a period. In that period an employee of the department who does <b>not</b> come (no punch, no time entered, no leave or on-duty mark) is marked <b>LO</b> by itself whenever the attendance is worked out (automatically, or with Machine Download); one who comes to work is not. Weekly offs and holidays stay as they are.</p>
   <div className="to-row"><label>Department<select className="to-input" value={ruleDept} onChange={e=>setRuleDept(e.target.value)}><option value="">Choose department</option>{departments.map(d=><option key={d} value={d}>{d}</option>)}</select></label>
    <label>Period<DateRangePicker from={ruleFrom} to={ruleTo} onChange={(a,b)=>{setRuleFrom(a);setRuleTo(b);}}/></label>
    <label>Note<input className="to-input" value={ruleNote} onChange={e=>setRuleNote(e.target.value)} placeholder="Reason (optional)"/></label>
    <button type="button" className="to-btn is-primary" disabled={busy} onClick={()=>void addRule()}>Add rule</button></div>
   <table className="lo-table"><thead><tr><th>Department</th><th>From</th><th>To</th><th>Note</th><th>Added</th><th/></tr></thead>
    <tbody>{(rulesQ.data?.rules||[]).map(r=><tr key={r.id}><td>{r.department}</td><td>{r.from}</td><td>{r.to}</td><td>{r.note}</td><td>{r.by} · {r.createdAt.slice(0,10)}</td>
     <td><button type="button" className="to-btn" disabled={busy} onClick={()=>void applyRule(r)} title="Mark LO now for the employees of this department who did not come in the days of this rule that fall in the chosen month">Apply to {monthLabel(month)} now</button> <button type="button" className="to-btn" disabled={busy} onClick={()=>void ruleCall({action:'remove',id:r.id})}>Remove rule</button></td></tr>)}
     {!(rulesQ.data?.rules||[]).length&&<tr><td colSpan={6}>No automatic lay-off rule.</td></tr>}</tbody></table>
   <p className="to-note">Removing a rule stops the automatic marking; LO days that are already in the attendance stay until removed in "Remove lay-off" or in the Lay-Off Record.</p></div>}  {tab==='record'&&<div className="lo-record">
   <div className="to-row"><label>Department<select className="to-input" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">All departments</option>{departments.map(d=><option key={d} value={d}>{d}</option>)}</select></label><button type="button" className="to-btn" disabled={!recordRows.length} onClick={()=>void exportRecord()}>Export Excel</button><button type="button" className="to-btn" disabled={busy||!rm.length} onClick={()=>void run(recordRows.filter(e=>rm.includes(e.id)),true,1,n,'the lay-off record')}>Remove selected ({rm.length})</button><span className="to-note">{recordRows.length} employee(s) on lay-off in {monthLabel(month)}. The lay-off shows as LO in the attendance and in the Remarks of the salary sheet.</span>{status&&<span className="to-note">{status}</span>}</div>
   <table className="lo-table"><thead><tr><th><input type="checkbox" aria-label="Select all" checked={recordRows.length>0&&recordRows.every(e=>rm.includes(e.id))} onChange={ev=>setRm(ev.target.checked?recordRows.map(e=>e.id):[])}/></th><th>Sno</th><th>Paycode</th><th>Employee Name</th><th>Department</th><th>Days</th><th>Dates</th></tr></thead><tbody>{recordRows.map((e,i)=><tr key={e.id}><td><input type="checkbox" aria-label={`Select ${e.name}`} checked={rm.includes(e.id)} onChange={ev=>setRm(ev.target.checked?[...rm,e.id]:rm.filter(x=>x!==e.id))}/></td><td>{i+1}</td><td>{e.paycode}</td><td>{e.name}</td><td>{deptOf(e)}</td><td>{lay.get(e.id)!.length}</td><td>{dayRanges(lay.get(e.id)!)}</td></tr>)}{!recordRows.length&&<tr><td colSpan={7}>No lay-off marked in this month.</td></tr>}</tbody></table></div>}
 </section>;
}