'use client';
import './time-office.css';
import './lay-off.css';
import {useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {toast} from 'sonner';
import {requestJson} from '@/lib/client-api';

type MachineResult={machine:string;result:string;name?:string;card?:number;uid?:number;privilege?:number;error?:string};
type Entry={id:string;at:string;punchId:string;paycode:string;name:string;department:string;days:number;status:string;attempts:number;doneAt:string;machines:MachineResult[]};
type Data={config:{enabled:boolean;days:number;maxPerRun:number;lastRun:string;lastBlocked:string;lastQueued:number};log:Entry[];canEdit:boolean;link:{online:boolean;secondsAgo:number|null;agent:string};now:{blocked:string;waiting:number;employees:number;active:number;from:string;to:string}};
const STATUS:Record<string,string>={queued:'Waiting for the office computer',removed:'Removed from the machines','not-found':'Not on any machine','kept-admin':'Kept (machine administrator)',failed:'Failed (3 tries)'};
const RESULT:Record<string,string>={removed:'removed','not-on-machine':'not on this machine','kept-admin':'administrator kept',error:'error'};
const when=(iso:string)=>iso?new Date(iso).toLocaleString('en-IN',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}):'';

// Utilities > Automatic Inactive Users: who was found inactive, which Punch ID was taken off which machine, and when.
export function InactiveUsers(){
 const client=useQueryClient();const [busy,setBusy]=useState(false);const [filter,setFilter]=useState('');
 const q=useQuery({queryKey:['inactive-users'],queryFn:({signal})=>requestJson<Data>('/api/inactive-users',{signal}),refetchInterval:60000,refetchOnWindowFocus:true});
 const d=q.data;
 async function save(patch:Record<string,unknown>){setBusy(true);try{await requestJson('/api/inactive-users',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(patch)});await client.invalidateQueries({queryKey:['inactive-users']});toast.success('Saved');}catch(e){toast.error((e as Error).message);}finally{setBusy(false);}}
 const log=(d?.log||[]).filter(l=>!filter||l.status===filter);
 const count=(s:string)=>(d?.log||[]).filter(l=>l.status===s).length;
 return <section className="lo-page">
  <div className="lo-head"><h1>Automatic Inactive Users</h1></div>
  {q.error&&<p className="to-note" role="alert">{(q.error as Error).message}</p>}
  {d&&<>
   <p className="to-note">Rule: an employee with <b>no attendance for {d.config.days} days</b> (no punch on any machine and no present, leave or lay-off mark) has the Punch ID removed from every biometric machine by the office computer, by itself and without approval.
    Nothing is removed for a company if less than 60% of the employees that had attendance before that time show attendance now, at most {d.config.maxPerRun} Punch IDs are taken at a time and 200 a day, and a machine administrator is never removed.</p>
   <div className="to-row">
    <label><input type="checkbox" disabled={!d.canEdit||busy} checked={d.config.enabled} onChange={e=>void save({enabled:e.target.checked})}/> Automatic removal is on</label>
    <label>Days without attendance <input className="to-input" style={{width:70}} type="number" min={30} max={365} disabled={!d.canEdit||busy} defaultValue={d.config.days} onBlur={e=>{if(Number(e.target.value)!==d.config.days)void save({days:Number(e.target.value)});}}/></label>
    <label>At most at a time <input className="to-input" style={{width:70}} type="number" min={1} max={200} disabled={!d.canEdit||busy} defaultValue={d.config.maxPerRun} onBlur={e=>{if(Number(e.target.value)!==d.config.maxPerRun)void save({maxPerRun:Number(e.target.value)});}}/></label>
    {!d.canEdit&&<span className="to-note">Only an Admin can change the rule.</span>}
   </div>
   <div className="to-row">
    <span className="to-note">Office computer: <b>{d.link.online?'connected':'not connected'}</b>{d.link.secondsAgo!=null?` (last seen ${Math.round(d.link.secondsAgo/60)} minutes ago)`:''}</span>
    <span className="to-note">Checked now ({d.now.from} to {d.now.to}): {d.now.employees} employees with a card, {d.now.active} with attendance, <b>{d.now.waiting}</b> qualify.</span>
    {d.now.blocked&&<span className="to-note" role="status"><b>Blocked:</b> {d.now.blocked}</span>}
    {d.config.lastRun&&<span className="to-note">Last check: {when(d.config.lastRun)}{d.config.lastQueued?`, ${d.config.lastQueued} queued`:''}</span>}
   </div>
   <div className="to-row">
    {(['','queued','removed','not-found','kept-admin','failed'] as const).map(s=><button key={s||'all'} type="button" className={'to-btn'+(filter===s?' is-primary':'')} onClick={()=>setFilter(s)}>{s?STATUS[s]:'All'} ({s?count(s):d.log.length})</button>)}
   </div>
   <table className="lo-table"><thead><tr><th>Date queued</th><th>Paycode</th><th>Employee</th><th>Department</th><th>Punch ID</th><th>Status</th><th>Done at</th><th>Machines</th></tr></thead>
    <tbody>{log.map(l=><tr key={l.id}><td>{when(l.at)}</td><td>{l.paycode}</td><td>{l.name}</td><td>{l.department}</td><td>{l.punchId}</td><td>{STATUS[l.status]||l.status}{l.status==='queued'&&l.attempts?` (try ${l.attempts+1})`:''}</td><td>{when(l.doneAt)}</td>
     <td>{l.machines.map((m,i)=><div key={i}>{m.machine||'machine'}: {RESULT[m.result]||m.result}{m.result==='removed'?` — ${m.name||''} (machine no. ${m.uid||''}, card ${m.card||0})`:''}{m.error?` — ${m.error}`:''}</div>)}</td></tr>)}
     {!log.length&&<tr><td colSpan={8}>Nothing yet. The first check runs when the office computer connects.</td></tr>}</tbody></table>
  </>}
  {!d&&!q.error&&<p className="to-note">Loading…</p>}
 </section>;
}