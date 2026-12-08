'use client';
import './time-office.css';
import './biometric.css';
import './miss-punch.css';
import {useMemo,useState} from 'react';
import {useQueries} from '@tanstack/react-query';
import {toast} from 'sonner';
import type {AttendanceMonth,Employee} from '@/lib/payroll';
import type {HrRecord} from '@/lib/hrm';
import {requestJson} from '@/lib/client-api';
import {todayISO} from '@/lib/ranchi-rules';
import {SmartDate} from './smart-date';
import type {HrToolProps} from './hr-workspace';

// HR > Miss Punch: the employees whose day has an ODD number of punches (a punch is missing). Somebody looks at the camera, finds the real time and enters that punch here;
// it is saved as an HR record (module 'miss-punch'), worked into the attendance with the machine punches (Time Updation merges it, the punch is marked manual) and shown underlined.
type Shown={time:string;manual:boolean;offset:number};
type Row={key:string;e:Employee;date:string;punches:Shown[]};
const pad=(n:number)=>String(n).padStart(2,'0');
const months=(from:string,to:string)=>{const out:string[]=[];for(let y=+from.slice(0,4),m=+from.slice(5,7);`${y}-${pad(m)}`<=to.slice(0,7);){out.push(`${y}-${pad(m)}`);m++;if(m>12){m=1;y++;}if(out.length>24)break;}return out;};
const post=(body:object)=>requestJson<Record<string,unknown>>('/api/hr',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
const REASONS=['Camera checked','Other'];

export function MissPunch({dataset,data,onRefresh}:HrToolProps){
 const [from,setFrom]=useState(()=>todayISO().slice(0,8)+'01'),[to,setTo]=useState(()=>todayISO());
 const [forms,setForms]=useState<Record<string,{time:string;reason:string;note:string}>>({}),[busy,setBusy]=useState('');
 const valid=/^\d{4}-\d{2}-\d{2}$/.test(from)&&/^\d{4}-\d{2}-\d{2}$/.test(to)&&from<=to;const span=valid?months(from,to):[];
 const queries=useQueries({queries:span.map(month=>({queryKey:['miss-punch-attendance',dataset,month],queryFn:({signal}:{signal:AbortSignal})=>requestJson<{attendance:AttendanceMonth[]}>('/api/records?'+new URLSearchParams({month,dataset}),{signal}),staleTime:60000,refetchOnWindowFocus:false}))});
 const loading=queries.some(q=>q.isPending),failed=queries.find(q=>q.error)?.error as Error|undefined;
 const empMap=useMemo(()=>new Map(data.employees.map(e=>[e.id,e])),[data.employees]);
 const records=useMemo(()=>data.rows.filter(r=>r.module==='miss-punch').sort((a,b)=>String(a.data.date).localeCompare(String(b.data.date))),[data.rows]);
 const manualBy=useMemo(()=>{const m=new Map<string,string[]>();for(const r of records){const k=r.employeeId+'|'+String(r.data.date);m.set(k,[...(m.get(k)||[]),String(r.data.time)]);}return m;},[records]);
 // the saved attendance holds the punches of each duty day; the punches entered here count at once (the attendance takes them in at its next calculation)
 const rows=useMemo(()=>{
  const out:Row[]=[];
  for(const q of queries)for(const a of q.data?.attendance||[]){
   const e=empMap.get(a.employeeId);if(!e)continue;
   for(const d of a.days){
    const date=a.month+'-'+pad(d.day);if(date<from||date>to)continue;
    const list:Shown[]=(d.punches||[]).map(p=>({time:p.time,manual:!!p.manual,offset:p.dayOffset||0}));
    for(const t of manualBy.get(a.employeeId+'|'+date)||[]){const hit=list.find(p=>p.time===t);if(hit)hit.manual=true;else list.push({time:t,manual:true,offset:0});}
    list.sort((x,y)=>x.offset-y.offset||x.time.localeCompare(y.time));
    if(list.length%2===1)out.push({key:a.employeeId+'|'+date,e,date,punches:list});
   }
  }
  return out.sort((x,y)=>String(x.e.paycode).localeCompare(String(y.e.paycode),undefined,{numeric:true})||x.date.localeCompare(y.date));
 },[queries.map(q=>q.dataUpdatedAt).join(','),empMap,manualBy,from,to]);   // eslint-disable-line react-hooks/exhaustive-deps
 const entered=records.filter(r=>String(r.data.date)>=from&&String(r.data.date)<=to);
 const form=(k:string)=>forms[k]||{time:'',reason:REASONS[0],note:''};
 const set=(k:string,p:Partial<{time:string;reason:string;note:string}>)=>setForms(f=>({...f,[k]:{...form(k),...p}}));
 async function save(row:Row){
  const f=form(row.key);if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(f.time)){toast.error('Enter the missing punch time (HH:MM).');return;}
  setBusy(row.key);
  try{await post({action:'save',dataset,module:'miss-punch',employeeId:row.e.id,revision:0,data:{date:row.date,time:f.time,reason:f.reason,note:f.note}});setForms(x=>{const n={...x};delete n[row.key];return n;});await onRefresh();toast.success(`Punch ${f.time} saved for ${row.e.name} (${row.date}). It is worked into the attendance with the next calculation.`);}
  catch(e){toast.error((e as Error).message);}finally{setBusy('');}
 }
 async function remove(r:HrRecord){
  setBusy(r.id);
  try{await post({action:'delete',dataset,module:'miss-punch',id:r.id,revision:r.revision});await onRefresh();toast.success('The entered punch was removed.');}
  catch(e){toast.error((e as Error).message);}finally{setBusy('');}
 }
 const shown=(p:Shown,i:number)=><span key={i} className="mpn-punch">{i?', ':''}{p.manual?<u title="Entered by hand (Miss Punch)">{p.time}</u>:p.time}</span>;
 return <div className="to-window mpn-window"><div className="to-titlebar"><strong>Miss Punch</strong>{busy&&<span className="to-status" role="status">Please wait…</span>}</div>
  <div className="to-body"><div className="mpn-main">
   <div className="to-row"><label>From <SmartDate value={from} onChange={setFrom}/></label><label>To <SmartDate value={to} onChange={setTo}/></label>
    <span className="to-note">{loading?'Reading the attendance…':valid?`${rows.length} day${rows.length===1?'':'s'} with an odd number of punches`:'Choose a valid From and To date.'}</span></div>
   <p className="to-note">A day with an odd number of punches has one punch missing. Look at the camera, enter the real time of the missing punch and Save: the punch is added to the machine punches of that day and shown <u>underlined</u>. The row goes away once the punches are even.</p>
   {failed&&<p className="hr-error" role="alert">{failed.message}</p>}
   <div className="bio-scroll"><table className="bio-table"><thead><tr><th>Paycode</th><th>Employee</th><th>Department</th><th>Date</th><th>Punches</th><th className="num">Count</th><th>Missing punch time</th><th>How found</th><th>Note</th><th/></tr></thead>
    <tbody>{rows.map(r=>{const f=form(r.key);return <tr key={r.key}><td>{r.e.paycode}</td><td>{r.e.name}</td><td>{r.e.department}</td><td>{r.date}</td><td>{r.punches.map(shown)}</td><td className="num">{r.punches.length}</td>
     <td><input type="time" className="to-input" aria-label={`Missing punch time of ${r.e.name} on ${r.date}`} value={f.time} onChange={e=>set(r.key,{time:e.target.value})}/></td>
     <td><select className="to-input" aria-label="How the punch was found" value={f.reason} onChange={e=>set(r.key,{reason:e.target.value})}>{REASONS.map(x=><option key={x}>{x}</option>)}</select></td>
     <td><input className="to-input" aria-label="Note" maxLength={200} value={f.note} onChange={e=>set(r.key,{note:e.target.value})} placeholder="Camera / note"/></td>
     <td><button type="button" className="to-btn is-primary" disabled={!!busy||!f.time} onClick={()=>void save(r)}>Save</button></td></tr>;})}
     {!rows.length&&<tr><td colSpan={10} className="to-empty">{loading?'Reading…':'No day with an odd number of punches in these dates.'}</td></tr>}</tbody></table></div>
   <h2 className="mpn-h">Punches entered by hand</h2>
   <div className="bio-scroll"><table className="bio-table"><thead><tr><th>Paycode</th><th>Employee</th><th>Date</th><th>Punch</th><th>How found</th><th>Note</th><th>Entered by</th><th/></tr></thead>
    <tbody>{entered.map(r=>{const e=empMap.get(r.employeeId);return <tr key={r.id}><td>{e?.paycode}</td><td>{e?.name}</td><td>{String(r.data.date)}</td><td><u>{String(r.data.time)}</u></td><td>{String(r.data.reason||'')}</td><td>{String(r.data.note||'')}</td><td>{r.createdBy}</td><td><button type="button" className="to-btn" disabled={!!busy} onClick={()=>void remove(r)}>Remove</button></td></tr>;})}
     {!entered.length&&<tr><td colSpan={8} className="to-empty">Nothing entered in these dates.</td></tr>}</tbody></table></div>
  </div></div></div>;
}
