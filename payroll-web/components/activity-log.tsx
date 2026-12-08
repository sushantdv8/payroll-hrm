'use client';
import './hr-workspace.css';
import './users-admin.css';
import './activity-log.css';
import {useMemo,useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {toast} from 'sonner';
import {requestJson,exportExcel} from '@/lib/client-api';
import {activityKinds,kindLabel,tableLabel,type ActivityRow,type ChangeRow} from '@/lib/activity-types';
import {roleLabel,type Role} from '@/lib/access';
import {findItem,groupOf} from '@/lib/menu';
import type {Employee} from '@/lib/payroll';
import {useIdentity} from './access-context';
import {DateRangePicker} from './date-range-picker';

// Utilities › Activity Log. Every login has one; the Super Admin reads everybody's, an Admin the Users' and its own, a User its own.
// Click a row for the whole story of that action: who, when, from where (IP, place, browser), what was typed / searched / pressed, the request that went to the server
// and - for every record it changed - each field with what it was before and after. "All of this session" shows everything one browser tab did, in order.
type Response={rows:ActivityRow[];truncated:boolean;users:{username:string;name:string;role:Role}[];me:{username:string;role:Role;roleLabel:string}};
type Filters={user:string;from:string;to:string;kind:string;q:string;limit:string;tech:boolean;sid:string};
const none:Filters={user:'',from:'',to:'',kind:'',q:'',limit:'500',tech:false,sid:''};
const localDay=(d:Date)=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const when=(iso:string)=>new Date(iso).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'medium'});
// geo = "lat,lon,accuracy" as the browser reported it; the map link opens OpenStreetMap only when somebody clicks it.
const mapUrl=(geo:string)=>{const [lat,lon]=(geo||'').split(',');return lat&&lon?`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=18/${lat}/${lon}`:'';};
const place=(geo:string)=>{const [lat,lon,acc]=(geo||'').split(',');return lat&&lon?`${lat}, ${lon}${acc?' (±'+acc+' m)':''}`:'';};
const screenName=(screen:string)=>{if(!screen)return '';const item=findItem(screen),group=groupOf(screen);return item?`${group?.label?group.label+' › ':''}${item.label}`:screen;};
const query=(f:Filters)=>{const p=new URLSearchParams();if(f.user)p.set('user',f.user);if(f.kind)p.set('kind',f.kind);if(f.q.trim())p.set('q',f.q.trim());p.set('limit',f.limit);if(f.tech)p.set('tech','1');if(f.sid)p.set('sid',f.sid);
 if(f.from)p.set('from',new Date(f.from+'T00:00:00').toISOString());if(f.to)p.set('to',new Date(f.to+'T23:59:59.999').toISOString());return p.toString();};
// the browser and the system, as far as the identification text tells
export function device(ua:string){
 if(!ua)return '';
 const b=/Edg\//.test(ua)?'Edge':/OPR\/|Opera/.test(ua)?'Opera':/Chrome\//.test(ua)?'Chrome':/Firefox\//.test(ua)?'Firefox':/Safari\//.test(ua)?'Safari':'Browser';
 const v=(/(?:Edg|OPR|Chrome|Firefox|Version)\/(\d+)/.exec(ua)||[])[1]||'';
 const os=/Windows NT 10/.test(ua)?'Windows 10/11':/Windows/.test(ua)?'Windows':/Android/.test(ua)?'Android':/iPhone|iPad/.test(ua)?'iOS':/Mac OS X/.test(ua)?'macOS':/Linux/.test(ua)?'Linux':'';
 return `${b}${v?' '+v:''}${os?' on '+os:''}${/Mobile/.test(ua)?' (phone)':''}`;
}
const FIELD:Record<string,string>={first:'1st half',second:'2nd half',manualIn:'manual in',manualOut:'manual out',machineIn:'machine in',machineOut:'machine out',ot:'OT',late:'late',shift:'shift',workHours:'work hours',earlyHours:'early hours',shortHours:'short hours',extraHours:'extra hours',outsideHours:'outside hours',deduct:'break deduction',approvedOt:'OT approved',otLunch:'lunch extra'};
// "days[4].first" -> "Day 5 · 1st half"
export function friendly(path:string){
 const m=/^days\[(\d+)\]\.?(.*)$/.exec(path);if(m){const rest=m[2];const p=/^punches\[(\d+)\]\.?(.*)$/.exec(rest);return `Day ${Number(m[1])+1} · ${p?`punch ${Number(p[1])+1} ${p[2]||''}`.trim():FIELD[rest]||rest||'(whole day)'}`;}
 return path;
}
const show=(v:unknown)=>v===undefined||v===null||v===''?'—':typeof v==='object'?JSON.stringify(v):String(v);
const parse=(s:string):Record<string,unknown>|null=>{if(!s)return null;try{const v=JSON.parse(s);return v&&typeof v==='object'?v as Record<string,unknown>:null;}catch{return null;}};

function Kv({data}:{data:Record<string,unknown>}){
 const rows=Object.entries(data).filter(([,v])=>v!==undefined&&v!==''&&v!==null);
 if(!rows.length)return <p className="al-none">Nothing more was recorded.</p>;
 return <table className="al-kv"><tbody>{rows.map(([k,v])=><tr key={k}><th>{k}</th><td>{typeof v==='object'?<Kv data={v as Record<string,unknown>}/>:String(v)}</td></tr>)}</tbody></table>;
}

function Detail({row,names,onSession,onClose,mine}:{row:ActivityRow;names:Map<string,string>;onSession:(sid:string)=>void;onClose:()=>void;mine?:string}){
 const detail=useMemo(()=>parse(row.detail),[row.detail]);
 const changes=useQuery({queryKey:['activity-changes',row.req],queryFn:()=>requestJson<{changes:ChangeRow[]}>('/api/activity?changes=1&req='+encodeURIComponent(row.req||'')),enabled:!!row.req,refetchOnWindowFocus:false});
 const related=useQuery({queryKey:['activity-related',row.req],queryFn:()=>requestJson<Response>('/api/activity?tech=1&limit=200&req='+encodeURIComponent(row.req||'')),enabled:!!row.req,refetchOnWindowFocus:false});
 const emp=(id:string)=>names.get(id)||'';
 const list=changes.data?.changes||[];
 return <aside className="al-detail" aria-label="Details of the activity">
  <div className="al-dhead"><h2>{kindLabel[row.kind]||row.kind}</h2><button type="button" onClick={onClose} aria-label="Close the details">Close</button></div>
  <p className="al-sum">{row.summary}</p>
  <h3>Who, when, where</h3>
  <table className="al-kv"><tbody>
   <tr><th>Time</th><td>{when(row.ts)} <small>({row.ts})</small></td></tr>
   <tr><th>User</th><td>{row.actor}{row.name&&row.name!==row.actor?' · '+row.name:''}{row.actor===mine?' (you)':''} <small>{roleLabel[row.role as Role]||row.role}</small></td></tr>
   <tr><th>Company</th><td>{row.dataset||'—'}</td></tr>
   <tr><th>Screen</th><td>{screenName(row.screen)||'—'}</td></tr>
   <tr><th>Result</th><td>{row.ok?'Done':'Refused / failed'}{row.status?` (status ${row.status})`:''}</td></tr>
   <tr><th>IP address</th><td>{row.ip||'—'}</td></tr>
   <tr><th>Place</th><td>{row.geo?<a href={mapUrl(row.geo)} target="_blank" rel="noreferrer">{place(row.geo)}</a>:'not shared'}</td></tr>
   <tr><th>Browser</th><td>{device(row.ua||'')||'—'}{row.ua&&<small className="al-ua">{row.ua}</small>}</td></tr>
   <tr><th>Session</th><td>{row.sid?<>{row.sid} <button type="button" className="al-link" onClick={()=>onSession(row.sid!)}>All of this session</button></>:'—'}</td></tr>
   <tr><th>Request</th><td>{row.req||'—'}{row.method&&<small>{row.method} {row.path}{row.ms!==undefined?` · ${row.ms} ms`:''}</small>}</td></tr>
  </tbody></table>
  {detail&&<><h3>What was sent / done</h3><Kv data={detail}/></>}
  {row.req&&<><h3>Records changed by this action</h3>
   {changes.isPending&&<p className="al-none">Loading…</p>}
   {!changes.isPending&&!list.length&&<p className="al-none">No record was changed by this request.</p>}
   {list.map(c=><div key={c.id} className="al-change">
    <div className="al-chead"><span className={'al-op '+c.op}>{{add:'Added',edit:'Changed',delete:'Deleted',restore:'Restored'}[c.op]}</span> <b>{emp(c.emp)||c.label||tableLabel[c.tbl]||c.tbl}</b> <small>{tableLabel[c.tbl]||c.tbl}{c.period?` · ${c.period}`:''}{c.dataset?` · ${c.dataset}`:''}{emp(c.emp)&&c.label?` · ${c.label}`:''}</small></div>
    <table className="al-diff"><thead><tr><th>Field</th><th>Before</th><th>After</th></tr></thead>
     <tbody>{c.fields.map((f,i)=><tr key={i}><td>{friendly(f.p)}</td><td className="b">{show(f.b)}</td><td className="a">{show(f.a)}</td></tr>)}
      {!c.fields.length&&<tr><td colSpan={3}>No field value differs (the record was saved again as it was).</td></tr>}</tbody></table>
    {c.total>c.fields.length&&<p className="al-none">{c.total-c.fields.length} more field(s) changed; only the first {c.fields.length} are kept.</p>}
   </div>)}</>}
  {(related.data?.rows.length||0)>1&&<><h3>Everything that belongs to this action</h3><ul className="al-rel">{related.data!.rows.filter(r=>r.id!==row.id).map(r=><li key={r.id}><span className="ua-badge">{kindLabel[r.kind]||r.kind}</span> {r.summary} <small>{when(r.ts)}</small></li>)}</ul></>}
 </aside>;
}

export function ActivityLog({employees=[]}:{employees?:Employee[]}){
 const me=useIdentity();
 const [draft,setDraft]=useState<Filters>(none),[applied,setApplied]=useState<Filters>(none),[open,setOpen]=useState<ActivityRow|null>(null);
 // The old rows (and the User box) stay on screen while a new choice loads.
 const q=useQuery({queryKey:['activity',applied],queryFn:()=>requestJson<Response>('/api/activity?'+query(applied)),refetchOnWindowFocus:false,placeholderData:prev=>prev});
 const rows=q.data?.rows||[],role=q.data?.me.role,mine=q.data?.me.username;
 const names=useMemo(()=>new Map(employees.map(e=>[e.id,`${e.paycode} · ${e.name}`])),[employees]);
 const range=(days:number|null)=>{const to=new Date(),from=new Date();from.setDate(from.getDate()-(days||0));const f=days===null?{...draft,from:'',to:''}:{...draft,from:localDay(from),to:localDay(to)};setDraft(f);setApplied(f);};
 const title=role==='superadmin'?'Everybody’s activity':role==='admin'?'Activity of the Users and yours':'Your activity';
 const session=(sid:string)=>{const f={...none,sid,tech:true,limit:'1000'};setDraft(f);setApplied(f);};
 async function download(){
  if(!rows.length)return;
  let changes:ChangeRow[]=[];
  try{if(applied.from||applied.to)changes=(await requestJson<{changes:ChangeRow[]}>('/api/activity?changes=1&limit=1000&'+query({...applied,q:'',kind:''}).split('&').filter(x=>/^(from|to)=/.test(x)).join('&'))).changes;}catch{/* the list alone is exported */}
  await exportExcel('Activity_log.xlsx',[{name:'Activity',rows:[['Date and time','Login ID','Name','Role','Company','Type','Screen','Details','Result','IP address','Location (lat, lon, accuracy m)','Map','Browser','Session','Request','Method','Path','Status','Ms','Records changed','Extra detail'],...rows.map(r=>[when(r.ts),r.actor,r.name||'',roleLabel[r.role as Role]||r.role,r.dataset,kindLabel[r.kind]||r.kind,screenName(r.screen),r.summary,r.ok?'OK':'Refused',r.ip||'',r.geo||'',mapUrl(r.geo),device(r.ua||''),r.sid||'',r.req||'',r.method||'',r.path||'',r.status??'',r.ms??'',r.changes||'',r.detail||''])]},
   ...(changes.length?[{name:'Field changes',rows:[['Date and time','Login ID','Company','Table','Record','Employee','Month','What','Field','Before','After','Request','IP address'],...changes.flatMap(c=>c.fields.map(f=>[when(c.ts),c.actor,c.dataset,tableLabel[c.tbl]||c.tbl,c.label,names.get(c.emp)||'',c.period,{add:'Added',edit:'Changed',delete:'Deleted',restore:'Restored'}[c.op],friendly(f.p),show(f.b),show(f.a),c.req,c.ip]))]}]:[])]);
  toast.success('Excel file created');
 }
 return <section className={'hr-page al-page'+(open?' has-detail':'')}><h1>Activity Log</h1>
  <p className="ua-note">{title}. Every sign-in, screen opened, search, record looked at, button pressed, record added, changed or deleted (with its old and new values, field by field), report generated, print, export and refused attempt is written here, with the IP address and browser; nobody can change or delete the log. Click a row for the whole story.</p>
  <form className="ua-filters" onSubmit={e=>{e.preventDefault();setApplied(draft);}}>
   {(q.data?.users.length||0)>1&&<label>User<select value={draft.user} onChange={e=>{const f={...draft,user:e.target.value};setDraft(f);setApplied(f);}}><option value="">{role==='user'?'Me':'All users'}</option>{q.data!.users.map(u=><option key={u.username} value={u.username}>{u.username}{u.name&&u.name!==u.username?' · '+u.name:''} ({roleLabel[u.role]})</option>)}</select></label>}
   <label>Period<DateRangePicker allowEmpty emptyText="All dates" from={draft.from} to={draft.to} onChange={(a,b)=>setDraft({...draft,from:a,to:b})}/></label>
   <label>Type<select value={draft.kind} onChange={e=>{const f={...draft,kind:e.target.value};setDraft(f);setApplied(f);}}><option value="">All</option>{activityKinds.map(k=><option key={k} value={k}>{kindLabel[k]}</option>)}</select></label>
   <label>Find<input placeholder="screen, record, login, IP, words" value={draft.q} onChange={e=>setDraft({...draft,q:e.target.value})}/></label>
   <label>Show<select value={draft.limit} onChange={e=>setDraft({...draft,limit:e.target.value})}>{['200','500','1000','5000'].map(n=><option key={n} value={n}>last {n}</option>)}</select></label>
   <label className="al-check"><input type="checkbox" checked={draft.tech} onChange={e=>{const f={...draft,tech:e.target.checked};setDraft(f);setApplied(f);}}/> Technical requests too</label>
   <div className="ua-quick"><button>Show</button><button type="button" onClick={()=>range(0)}>Today</button><button type="button" onClick={()=>range(6)}>7 days</button><button type="button" onClick={()=>range(29)}>30 days</button><button type="button" onClick={()=>range(null)}>All</button></div>
  </form>
  {applied.sid&&<p className="al-session">Showing everything of one browser session ({applied.sid}), in the order it happened. <button type="button" className="al-link" onClick={()=>{setDraft(none);setApplied(none);}}>Back to the whole log</button></p>}
  <div className="hr-actions"><button type="button" onClick={()=>void q.refetch()} disabled={q.isFetching}>{q.isFetching?'Loading…':'Refresh'}</button><button type="button" disabled={!rows.length} onClick={()=>void download()}>Excel</button><span>{rows.length} row{rows.length===1?'':'s'}</span></div>
  {me?.readonly&&<p className="hr-note">This is the original workspace (read only); nothing is written to its activity log. Sign in to the editable workspace to see the activity.</p>}
  {q.error&&<p className="hr-error" role="alert">{q.error.message}</p>}
  {q.data?.truncated&&<p className="ua-trunc">Only the latest {applied.limit} rows are shown. Narrow the dates or the user, or show more.</p>}
  <div className="al-wrap">
   <div className="hr-scroll"><table className="ua-log"><thead><tr><th>Date and time</th><th>User</th><th>Type</th><th>Screen</th><th>What happened</th><th>Changes</th><th>IP address</th><th>Browser</th></tr></thead>
    <tbody>{rows.map(r=><tr key={r.id} className={(r.ok?'':'bad ')+(open?.id===r.id?'is-open':'')} onClick={()=>setOpen(r)} tabIndex={0} onKeyDown={e=>{if(e.key==='Enter')setOpen(r);}}><td className="when">{when(r.ts)}</td><td><b>{r.actor}</b>{r.name&&r.name!==r.actor&&<small>{r.name}</small>}{r.actor===mine&&<small>you</small>}{r.role&&<span className={'ua-badge '+r.role}>{roleLabel[r.role as Role]||r.role}</span>}</td>
     <td><span className={'ua-badge'+(r.ok?'':' denied')}>{kindLabel[r.kind]||r.kind}</span></td><td>{screenName(r.screen)||'—'}{r.dataset&&<small>{r.dataset}</small>}</td><td className="what">{r.summary}</td><td>{r.changes?<span className="al-n">{r.changes} record{r.changes===1?'':'s'}</span>:'—'}</td><td>{r.ip||'—'}{r.geo&&<small><a href={mapUrl(r.geo)} target="_blank" rel="noreferrer" onClick={e=>e.stopPropagation()}>{place(r.geo)}</a></small>}</td><td>{device(r.ua||'')||'—'}</td></tr>)}
     {!rows.length&&!q.isPending&&<tr><td colSpan={8}>Nothing was recorded for this choice.</td></tr>}</tbody></table></div>
   {open&&<Detail row={open} names={names} mine={mine} onSession={session} onClose={()=>setOpen(null)}/>}
  </div>
 </section>;
}
