'use client';
import './time-office.css';
import './lay-off.css';
import {useMemo,useRef,useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {toast} from 'sonner';
import {emptyMonth,monthDays,type AttendanceMonth,type Employee} from '@/lib/payroll';
import {exportExcel,requestJson} from '@/lib/client-api';
import {pickMonths,monthLabel,realResignDate} from '@/lib/report-utils';
import {withTotals} from '@/lib/time-calc';
import {sortEmployees} from './employee-pick';
import {searcher,employeeFields,type SearchHay,type SearchText} from '@/lib/smart-search';
import {TickChips,addTerms,matchTerms} from './tick-chips';
import {HOW_TO,dayName,dmy,parseClock,readSheet,templateRows,type SheetRow} from '@/lib/manual-sheet';

type SaveResult={results:{employeeId:string;revision?:number;error?:string}[]};
const pad=(n:number)=>String(n).padStart(2,'0');
const hasPunch=(d:{machineIn?:string;machineOut?:string;punches?:unknown[]})=>!!(d.machineIn||d.machineOut||(d.punches&&d.punches.length));
const keyOf=(e:Employee)=>String(e.cardNo||e.paycode).trim();
const storeKey=(dataset:string)=>'newcomers-'+dataset;
const load=(dataset:string):string[]=>{try{const v=JSON.parse(localStorage.getItem(storeKey(dataset))||'[]');return Array.isArray(v)?v.filter(x=>typeof x==='string'):[];}catch{return [];}};
const save=(dataset:string,ids:string[])=>{try{localStorage.setItem(storeKey(dataset),JSON.stringify(ids));}catch{/* private window */}};
type Status='ok'|'blank'|'unknown'|'date'|'month'|'time'|'joining'|'punch';
const STATUS_TEXT:Record<Status,string>={ok:'Will be saved',blank:'Empty (skipped)',unknown:'Card No. not found',date:'Date not understood',month:'Date is not in the chosen month',time:'Time not understood (use 09:05)',joining:'Before the joining date',punch:'Has a machine punch (kept)'};

// Transaction > New Comers Attendance: 1) tick the new comers, 2) download the Excel sheet (card no., name, every date of the month), 3) the guard's in/out times of the days without punches are typed in and the sheet is uploaded.
// The times are saved as the hand-entered times of the days (they win over punches) and the attendance of those employees is worked out again.
export function NewComers({dataset,employees,month,setMonth}:{dataset:string;employees:Employee[];month:string;setMonth:(m:string)=>void}){
 const client=useQueryClient();const n=monthDays(month);const fileRef=useRef<HTMLInputElement>(null);
 const [ids,setIds]=useState<string[]>(()=>load(dataset));const [search,setSearch]=useState('');const [busy,setBusy]=useState(false);const [status,setStatus]=useState('');
 const [sheet,setSheet]=useState<{file:string;rows:SheetRow[]}|null>(null);const [punched,setPunched]=useState<Set<string>>(new Set());const [replace,setReplace]=useState(false);
 const active=(e:Employee)=>{const dol=realResignDate(e);return !(dol&&dol<month+'-01')&&!(e.doj&&e.doj.slice(0,10)>`${month}-${pad(n)}`);};
 const people=useMemo(()=>sortEmployees(employees.filter(active),'paycode'),[employees,month]);// eslint-disable-line react-hooks/exhaustive-deps
 const shown=(()=>{const test=searcher(search);return people.filter(e=>test([e.name,e.paycode,e.cardNo,e.department,e.location],employeeFields(e)));})();
 const [terms,setTerms]=useState<string[]>([]);
 const ncHay=(e:typeof people[number]):[SearchHay,Record<string,SearchText>|undefined]=>[[e.name,e.paycode,e.cardNo,e.department,e.location],employeeFields(e)];
 const tickTerms=(next:string[])=>{setTerms(next);setPick(matchTerms(next,people,ncHay).map(e=>e.id));};
 const chosen=people.filter(e=>ids.includes(e.id));
 const setPick=(next:string[])=>{setIds(next);save(dataset,next);};
 const recent=(days:number)=>{const from=new Date(Date.now()-days*864e5).toISOString().slice(0,10);return people.filter(e=>(e.doj||'').slice(0,10)>=from).map(e=>e.id);};
 const byCard=useMemo(()=>new Map(employees.map(e=>[keyOf(e).toLowerCase(),e])),[employees]);
 const changeMonth=(v:string)=>{if(busy||v===month)return;setMonth(v);setSheet(null);setTyped({});setStatus('');};

 async function download(){
  if(!chosen.length){toast.error('Tick the new comers first.');return;}
  await exportExcel(`NewComers_Attendance_${month}.xlsx`,[{name:'Attendance',rows:templateRows(month,chosen.map(e=>({key:keyOf(e),name:e.name,doj:(e.doj||'').slice(0,10)})),n)},{name:'How to fill',rows:HOW_TO}]);
 }
 const statusOf=(r:SheetRow):{s:Status;e?:Employee}=>{
  if(r.inn===undefined&&r.out===undefined)return {s:'blank'};
  const e=byCard.get(r.card.toLowerCase());if(!e)return {s:'unknown'};
  if(!r.date)return {s:'date',e};if(!r.date.startsWith(month))return {s:'month',e};
  if(r.inn===null||r.out===null)return {s:'time',e};
  if(e.doj&&r.date<e.doj.slice(0,10))return {s:'joining',e};
  if(!replace&&punched.has(e.id+'|'+Number(r.date.slice(8))))return {s:'punch',e};
  return {s:'ok',e};
 };
 async function upload(file:File){
  setBusy(true);setStatus('');
  try{
   const XLSX=await import('xlsx');const book=XLSX.read(await file.arrayBuffer(),{type:'array'});const ws=book.Sheets[book.SheetNames[0]];
   const {rows,error}=readSheet(XLSX.utils.sheet_to_json<unknown[]>(ws,{header:1,raw:true,defval:null}));
   if(error){toast.error(error);setSheet(null);return;}
   // which days of the month already have a machine punch (so they are not overwritten by mistake)
   const withPunches=(await requestJson<{attendance:AttendanceMonth[]}>('/api/records?'+new URLSearchParams({month,dataset,punches:'1'}))).attendance;
   const set=new Set<string>();for(const a of withPunches)for(const d of a.days)if(hasPunch(d))set.add(a.employeeId+'|'+d.day);
   setPunched(set);setSheet({file:file.name,rows});
  }catch(e){toast.error((e as Error).message||'The file could not be read.');setSheet(null);}finally{setBusy(false);if(fileRef.current)fileRef.current.value='';}
 }
 const checked=useMemo(()=>(sheet?.rows||[]).map(r=>({r,...statusOf(r)})),[sheet,replace,punched,byCard,month]);// eslint-disable-line react-hooks/exhaustive-deps
 const count=(s:Status)=>checked.filter(x=>x.s===s).length;
 const apply=()=>commit(checked.filter(x=>x.s==='ok'&&x.e).map(x=>({e:x.e!,day:Number(x.r.date!.slice(8)),i:x.r.inn||'',o:x.r.out||''})),()=>setSheet(null));
 // Saves hand-entered in/out times (from the uploaded sheet or the manual entry tab) and works those employees' attendance out again.
 async function commit(good:{e:Employee;day:number;i:string;o:string}[],after:()=>void){
  if(!good.length){toast.error('Nothing to save.');return;}
  setBusy(true);
  try{
   const fresh=(await requestJson<{attendance:AttendanceMonth[]}>('/api/records?'+new URLSearchParams({month,dataset}))).attendance;const byId=new Map(fresh.map(a=>[a.employeeId,a]));
   const per=new Map<string,{e:Employee;days:Map<number,{i:string;o:string}>}>();
   for(const x of good){const p=per.get(x.e.id)||{e:x.e,days:new Map()};p.days.set(x.day,{i:x.i,o:x.o});per.set(x.e.id,p);}
   const rows=[...per.values()].map(p=>{const base=byId.get(p.e.id)||emptyMonth(p.e.id,month);return withTotals({...base,days:base.days.map(d=>{const t=p.days.get(d.day);return t?{...d,manualIn:t.i,manualOut:t.o}:d;})});});
   let done=0,failed=0;const errors:string[]=[];
   for(let i=0;i<rows.length;i+=40){const r=await requestJson<SaveResult>('/api/time-office',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'attendance-save-many',dataset,rows:rows.slice(i,i+40)})});for(const x of r.results){if(x.error){failed++;if(errors.length<3)errors.push(x.error);}else done++;}setStatus(`${Math.min(i+40,rows.length)} / ${rows.length}`);}
   // the marks, late and OT of those days are worked out from the hand-entered times
   const all=[...per.keys()];for(let i=0;i<all.length;i+=100)await requestJson('/api/hr-payroll',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'process-attendance',dataset,month,employeeIds:all.slice(i,i+100)})}).catch(()=>undefined);
   void client.invalidateQueries({queryKey:['report']});void client.invalidateQueries({queryKey:['attendance',dataset]});void client.invalidateQueries({queryKey:['time-office','month',dataset,month]});
   const text=`${good.length} day${good.length===1?'':'s'} of ${done} new comer${done===1?'':'s'} saved and worked out (${monthLabel(month)})${failed?`; ${failed} employee(s) not saved (${errors.join('; ')})`:''}.`;setStatus(text);(failed?toast.error:toast.success)(text);
   if(!failed)after();
  }catch(e){toast.error((e as Error).message);}finally{setBusy(false);}
 }

 // Manual entry: one employee, the days of the month as rows, In / Out typed in the software (no Excel).
 const [tab,setTab]=useState<'sheet'|'manual'>('sheet');const [mid,setMid]=useState('');const [typed,setTyped]=useState<Record<number,{i:string;o:string}>>({});const [mReplace,setMReplace]=useState(false);
 const mEmp=people.find(e=>e.id===mid);
 const monthQ=useQuery({queryKey:['newcomers-month',dataset,month],queryFn:({signal})=>requestJson<{attendance:AttendanceMonth[]}>('/api/records?'+new URLSearchParams({month,dataset,punches:'1'}),{signal}),enabled:tab==='manual',staleTime:0,refetchOnWindowFocus:false});
 const mRec=monthQ.data?.attendance.find(a=>a.employeeId===mid);
 const mDays=mEmp?Array.from({length:n},(_,k)=>k+1).filter(d=>!mEmp.doj||`${month}-${pad(d)}`>=mEmp.doj.slice(0,10)):[];
 const mHas=(d:number)=>{const x=mRec?.days.find(y=>y.day===d);return !!x&&hasPunch(x);};
 const mText=(d:number)=>{const x=mRec?.days.find(y=>y.day===d);if(!x)return '';const p=x.punches&&x.punches.length?x.punches.map(q=>q.time).join(' '):[x.machineIn,x.machineOut].filter(Boolean).join(' - ');return p;};
 const mVal=(d:number,k:'i'|'o')=>typed[d]?.[k]??(k==='i'?mRec?.days.find(y=>y.day===d)?.manualIn:mRec?.days.find(y=>y.day===d)?.manualOut)??'';
 const mType=(d:number,k:'i'|'o',v:string)=>setTyped(t=>({...t,[d]:{...(t[d]||{i:mVal(d,'i'),o:mVal(d,'o')}),[k]:v}}));
 async function saveManual(){
  if(!mEmp)return;const rows:{e:Employee;day:number;i:string;o:string}[]=[];const bad:string[]=[];
  for(const [ds,t] of Object.entries(typed)){const d=Number(ds),i=parseClock(t.i),o=parseClock(t.o);if(i===null||o===null){bad.push(String(d));continue;}if(mHas(d)&&!mReplace)continue;rows.push({e:mEmp,day:d,i:i||'',o:o||''});}
  if(bad.length){toast.error(`Day ${bad.join(', ')}: time not understood (use 09:05).`);return;}
  await commit(rows,()=>{setTyped({});void monthQ.refetch();});
 }
 const problems=checked.filter(x=>!['ok','blank','punch'].includes(x.s));
 async function blankFormat(){await exportExcel('NewComers_Attendance_Format.xlsx',[{name:'Attendance',rows:templateRows(month,[{key:'1234',name:'EXAMPLE NAME'}],Math.min(n,3))},{name:'How to fill',rows:HOW_TO}]);}
 return <section className="lo-page">
  <div className="lo-head"><h1>New Comers Attendance</h1><label className="to-field lo-month">Month Name<select value={month} onChange={e=>changeMonth(e.target.value)} disabled={busy}>{[...new Set([...pickMonths.map(m=>m.value),month])].sort().map(v=><option key={v} value={v}>{monthLabel(v)}</option>)}</select></label>
   <div className="lo-tabs"><button type="button" className={'to-btn'+(tab==='sheet'?' is-primary':'')} onClick={()=>setTab('sheet')}>Excel Sheet (download / upload)</button><button type="button" className={'to-btn'+(tab==='manual'?' is-primary':'')} onClick={()=>setTab('manual')}>Manual Entry</button></div></div>
  <p className="to-note">For employees who are not on the machines yet: the guard keeps their in / out times on paper. Either fill them in an Excel sheet (download the format here, type the times, upload it) or type them in the software (Manual Entry tab). The times become the attendance of those days (days that already have a machine punch are kept as they are).</p>
  {tab==='manual'&&<div className="lo-grid">
   <div className="lo-emps"><b>1. Choose the employee</b>
    <div className="to-row"><input className="to-input" placeholder="Find name / card / department" value={search} onChange={e=>setSearch(e.target.value)}/><span className="to-note">{people.length} employees</span></div>
    <div className="lo-list">{shown.slice(0,300).map(e=><label key={e.id}><input type="radio" name="nc-emp" checked={mid===e.id} onChange={()=>{if(!busy){setMid(e.id);setTyped({});}}}/> <span>{keyOf(e)} · {e.name}</span><em>{e.department||''}{e.doj?` · joined ${dmy(e.doj.slice(0,10))}`:''}</em></label>)}{!shown.length&&<p className="to-note">No employee found.</p>}</div></div>
   <div className="lo-depts"><b>2. Type In / Out of the days without a punch</b>
    {!mEmp?<p className="to-note">Choose an employee on the left.</p>:<>
     <div className="to-row"><b>{keyOf(mEmp)} · {mEmp.name}</b><label title="Normally a day that has a machine punch keeps it"><input type="checkbox" checked={mReplace} onChange={e=>setMReplace(e.target.checked)}/> Also change days that have a machine punch</label></div>
     <div className="lo-list" style={{maxHeight:420,overflow:'auto'}}><table className="lo-table"><thead><tr><th>Date</th><th>Day</th><th>Machine</th><th>In</th><th>Out</th></tr></thead><tbody>{mDays.map(d=>{const iso=`${month}-${pad(d)}`,locked=mHas(d)&&!mReplace;return <tr key={d}><td>{dmy(iso)}</td><td>{dayName(iso)}</td><td>{mText(d)}</td>
      <td><input className="to-input" style={{width:80}} placeholder="09:00" disabled={locked||busy} value={mVal(d,'i')} onChange={e=>mType(d,'i',e.target.value)}/></td><td><input className="to-input" style={{width:80}} placeholder="18:00" disabled={locked||busy} value={mVal(d,'o')} onChange={e=>mType(d,'o',e.target.value)}/></td></tr>;})}</tbody></table></div>
     <div className="to-row"><button type="button" className="to-btn is-primary" disabled={busy||!Object.keys(typed).length} onClick={()=>void saveManual()}>Save entered times</button>{status&&<span className="to-note">{status}</span>}</div></>}
   </div></div>}
  {tab==='sheet'&&<div className="lo-grid">
   <div className="lo-emps"><b>1. Tick the new comers</b>
    <div className="to-row"><input className="to-input" placeholder="Find (101, 102 … then Enter)" title="Enter = add to the list; only the listed employees are ticked" value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&search.trim()){e.preventDefault();const next=addTerms(terms,search);if(next.length!==terms.length){tickTerms(next);setSearch('');}}}}/>
     <button type="button" className="to-btn" onClick={()=>setPick([...new Set([...ids,...recent(60)])])} title="Tick everybody who joined in the last 60 days">Joined in last 60 days</button>
     <button type="button" className="to-btn" onClick={()=>{setPick([]);setTerms([]);}}>Clear</button><span className="to-note">{chosen.length} ticked</span></div>
    <TickChips terms={terms} found={matchTerms(terms,people,ncHay).length} onRemove={t=>tickTerms(terms.filter(x=>x!==t))} onClear={()=>{setTerms([]);setPick([]);}}/>
    <div className="lo-list">{shown.map(e=><label key={e.id}><input type="checkbox" checked={ids.includes(e.id)} onChange={ev=>setPick(ev.target.checked?[...ids,e.id]:ids.filter(x=>x!==e.id))}/> <span>{keyOf(e)} · {e.name}</span><em>{e.department||''}{e.doj?` · joined ${dmy(e.doj.slice(0,10))}`:''}</em></label>)}{!shown.length&&<p className="to-note">No employee found.</p>}</div>
   </div>
   <div className="lo-depts">
    <b>2. Download the sheet</b><p className="to-note">Card No., name and every date of {monthLabel(month)} (from the joining day) for the ticked employees. In Time / Out Time are empty.</p>
    <div className="to-row"><button type="button" className="to-btn is-primary" disabled={busy||!chosen.length} onClick={()=>void download()}>Download Excel ({chosen.length})</button><button type="button" className="to-btn" disabled={busy} onClick={()=>void blankFormat()} title="Only the format with an example row">Download blank format</button></div>
    <b>3. Upload the filled sheet</b>
    <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" disabled={busy} onChange={e=>{const f=e.target.files?.[0];if(f)void upload(f);}}/>
   </div></div>}
  {tab==='sheet'&&sheet&&<div className="lo-record">
   <div className="to-row"><b>{sheet.file}</b><span className="to-note">{count('ok')} day(s) will be saved · {count('punch')} kept (machine punch) · {problems.length} with a problem · {count('blank')} empty</span>
    <label title="Normally a day that has a machine punch keeps it"><input type="checkbox" checked={replace} onChange={e=>setReplace(e.target.checked)}/> Also replace days that have a machine punch</label>
    <button type="button" className="to-btn is-primary" disabled={busy||!count('ok')} onClick={()=>void apply()}>Save {count('ok')} day(s)</button>{status&&<span className="to-note">{status}</span>}</div>
   <table className="lo-table"><thead><tr><th>Line</th><th>Card No.</th><th>Name</th><th>Date</th><th>In</th><th>Out</th><th>Result</th></tr></thead>
    <tbody>{checked.filter(x=>x.s!=='blank').slice(0,500).map(x=><tr key={x.r.line}><td>{x.r.line}</td><td>{x.r.card}</td><td>{x.e?.name||x.r.name}</td><td>{x.r.date?dmy(x.r.date):x.r.rawDate}</td><td>{x.r.inn||''}</td><td>{x.r.out||''}</td><td style={x.s==='ok'?undefined:{color:x.s==='punch'?'inherit':'#b42318'}}>{STATUS_TEXT[x.s]}</td></tr>)}
     {!checked.some(x=>x.s!=='blank')&&<tr><td colSpan={7}>No In / Out time found in the sheet.</td></tr>}</tbody></table>
  </div>}
 </section>;
}
