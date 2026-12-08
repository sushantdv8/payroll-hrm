'use client';
import './time-office.css';
import './lay-off.css';
import './head-count.css';
import {Fragment,useEffect,useMemo,useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {toast} from 'sonner';
import type {Employee} from '@/lib/payroll';
import {exportExcel,requestJson} from '@/lib/client-api';
import {todayISO} from '@/lib/ranchi-rules';
import {realResignDate} from '@/lib/report-utils';
import {categoriesOn,cellOn,dayTotals,deptOn,defaultHeadConfig,type CompareRow,type Counts,type HeadConfig,type HeadEntry,type HeadFormat} from '@/lib/head-count';

type Data={format:HeadFormat;config:HeadConfig;entries:HeadEntry[];canEdit:boolean;comparison?:CompareRow[];unknownSex?:Record<string,number>};
type Draft=Record<keyof Counts,string>;
const KEYS:(keyof Counts)[]=['tm','tf','nm','nf'];
const blank=()=>({tm:'',tf:'',nm:'',nf:''});
const num=(v:string)=>Math.max(0,Math.floor(Number(v)||0));
const post=(body:unknown)=>requestJson<Record<string,unknown>>('/api/head-count',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
const sign=(n:number)=>n>0?'+'+n:String(n);

// Transaction > Head Count: ONE manual count per date, no departments (Agra: Male / Female, Total by itself; Ranchi: Tailor and Non-Tailor, each Male / Female).
// Settings decide which cells are asked and which departments take part in the punch comparison. Submit locks the date; the Comparison tab sets the submitted count against the punch attendance of the shift workers (nothing here changes attendance or salary).
const CELL_LABEL:Record<HeadFormat,Partial<Record<keyof Counts,string>>>={agra:{nm:'Male',nf:'Female'},ranchi:{tm:'Tailor Male',tf:'Tailor Female',nm:'Non-Tailor Male',nf:'Non-Tailor Female'}};
export function HeadCount({dataset,employees}:{dataset:string;employees:Employee[]}){
 const client=useQueryClient();
 const [tab,setTab]=useState<'entry'|'compare'>('entry');const [date,setDate]=useState(todayISO());const [draft,setDraft]=useState<Draft>(blank());const [busy,setBusy]=useState(false);
 const [from,setFrom]=useState(todayISO().slice(0,8)+'01');const [to,setTo]=useState(todayISO());const [cfgOpen,setCfgOpen]=useState(false);const [shifts,setShifts]=useState('');const [words,setWords]=useState('');
 const [offDeps,setOffDeps]=useState<string[]>([]);const [offCells,setOffCells]=useState<(keyof Counts)[]>([]);
 const day=useQuery({queryKey:['head-count',dataset,date],queryFn:({signal})=>requestJson<Data>('/api/head-count?'+new URLSearchParams({dataset,from:date,to:date}),{signal}),refetchOnWindowFocus:false,enabled:/^\d{4}-\d{2}-\d{2}$/.test(date)});
 const sameMonth=from.slice(0,7)===to.slice(0,7)&&from<=to;
 const cmp=useQuery({queryKey:['head-count-cmp',dataset,from,to],queryFn:({signal})=>requestJson<Data>('/api/head-count?'+new URLSearchParams({dataset,from,to,compare:'1'}),{signal}),refetchOnWindowFocus:false,enabled:tab==='compare'&&sameMonth});
 const format=day.data?.format||cmp.data?.format||'agra',cfg=day.data?.config||defaultHeadConfig,cats=categoriesOn(format,cfg),canEdit=!!day.data?.canEdit;
 const total=useMemo(()=>dayTotals(day.data?.entries||[],date),[day.data,date]);
 const submitted=total.status==='submitted'&&total.exists;
 const allDepartments=useMemo(()=>[...new Set([...employees.filter(e=>e.active!==false&&!(realResignDate(e)&&realResignDate(e)<todayISO())).map(e=>(e.department||'').trim()).filter(Boolean),...cfg.offDepartments])].sort((a,b)=>a.localeCompare(b)),[employees,cfg]);
 useEffect(()=>{setDraft(total.exists?{tm:String(total.counts.tm),tf:String(total.counts.tf),nm:String(total.counts.nm),nf:String(total.counts.nf)}:blank());},[total]);
 useEffect(()=>{if(day.data){setShifts(day.data.config.shiftCodes.join(', '));setWords(day.data.config.tailorWords.join(', '));setOffDeps(day.data.config.offDepartments);setOffCells(day.data.config.offCells);}},[day.data]);
 const counts=()=>Object.fromEntries(KEYS.map(k=>[k,num(draft[k])]));
 async function run(action:'save'|'submit'|'reopen'){
  if(action==='submit'&&!window.confirm(`Submit the head count of ${date}? It is locked after this; only Reopen can change it (the change is logged).`))return;
  setBusy(true);try{await post({dataset,action,date,counts:action==='reopen'?undefined:counts()});toast.success(action==='submit'?'Head count submitted.':action==='reopen'?'Head count reopened.':'Saved as draft.');await client.invalidateQueries({queryKey:['head-count']});await client.invalidateQueries({queryKey:['head-count-cmp']});}
  catch(e){toast.error(e instanceof Error?e.message:'Could not save.');}finally{setBusy(false);}
 }
 async function saveCfg(){setBusy(true);try{await post({dataset,action:'config',config:{shiftCodes:shifts.split(',').map(s=>s.trim()).filter(Boolean),tailorWords:words.split(',').map(s=>s.trim()).filter(Boolean),offDepartments:offDeps,offCells}});toast.success('Settings saved.');await client.invalidateQueries({queryKey:['head-count']});await client.invalidateQueries({queryKey:['head-count-cmp']});}catch(e){toast.error(e instanceof Error?e.message:'Could not save.');}finally{setBusy(false);}}
 const toggle=<T,>(list:T[],v:T,isOff:boolean)=>isOff?list.filter(x=>x!==v):[...list,v];
 const t=(k:keyof Counts)=>cellOn(cfg,k)?num(draft[k]):0;
 const cellsOf=(c:{m:keyof Counts;f:keyof Counts})=>[c.m,c.f].filter(k=>cellOn(cfg,k)) as (keyof Counts)[];
 const label=(k:keyof Counts)=>k==='tm'||k==='nm'?'Male':'Female';
 const allMale=(['tm','nm'] as const).filter(k=>cats.some(c=>c.m===k)),allFemale=(['tf','nf'] as const).filter(k=>cats.some(c=>c.f===k));
 const cmpRows=cmp.data?.comparison||[];
 const parts=([['Male',0],['Female',1],['Total',2]] as [string,0|1|2][]).filter(([,i])=>i===2||cmpRows.some(r=>r.manual[i]!==null));
 const comparisonHead=['Date',...(format==='ranchi'?['Category']:[]),...['Manual','Punch','Diff'].flatMap(g=>parts.map(([n])=>`${g} ${n}`)),'Entry'];
 const comparisonLine=(r:CompareRow)=>[r.date,...(format==='ranchi'?[r.category]:[]),...[r.manual,r.punch,r.diff].flatMap(x=>parts.map(([,i])=>x[i]===null?'':x[i])),r.status==='submitted'?'Submitted':'Draft (not submitted)'] as (string|number)[];
 return <div className="lo-page hc-page">
  <div className="lo-head"><h1>Head Count</h1><div className="lo-tabs"><button type="button" className={'to-btn'+(tab==='entry'?' is-primary':'')} onClick={()=>setTab('entry')}>Daily Entry</button><button type="button" className={'to-btn'+(tab==='compare'?' is-primary':'')} onClick={()=>setTab('compare')}>Comparison with Punch Attendance</button>{canEdit&&<button type="button" className="to-btn" onClick={()=>setCfgOpen(!cfgOpen)}>Settings</button>}</div></div>
  {cfgOpen&&canEdit&&<div className="hc-cfg">
   <fieldset className="hc-set"><legend>What is head-counted</legend>
    <p className="hc-note">Cells asked on the daily entry (tick = asked):</p>
    <div className="hc-checks">{(Object.keys(CELL_LABEL[format]) as (keyof Counts)[]).map(k=><label key={k}><input type="checkbox" checked={!offCells.includes(k)} onChange={()=>setOffCells(toggle(offCells,k,offCells.includes(k)))}/> {CELL_LABEL[format][k]}</label>)}</div>
    <p className="hc-note">Departments that take part in the punch comparison (tick = punches of its employees are counted against the manual count):</p>
    <div className="hc-checks hc-deps">{allDepartments.map(d=><label key={d}><input type="checkbox" checked={!offDeps.includes(d)} onChange={()=>setOffDeps(toggle(offDeps,d,offDeps.includes(d)))}/> {d}</label>)}</div>
    <p className="hc-note">Anything not ticked is left out of the entry, Total, the comparison and the Excel. Counts already saved are kept.</p></fieldset>
   <label>Shift workers (shift codes, comma separated; empty = everybody)<input className="to-input" value={shifts} onChange={e=>setShifts(e.target.value)} placeholder="e.g. 2, 3"/></label>
   {format==='ranchi'&&<label>Tailor words (in designation or department, comma separated)<input className="to-input" value={words} onChange={e=>setWords(e.target.value)}/></label>}
   <button type="button" className="to-btn is-primary" disabled={busy} onClick={()=>void saveCfg()}>Save settings</button>
   <p className="hc-note">The punch comparison counts only employees whose shift code is listed here{shifts.trim()?'':' (nothing listed yet, so every employee is counted)'}. Shift codes are the ones of Employee Entry / Shift Entry.</p></div>}
  {tab==='entry'&&<>
   <div className="to-row"><label className="to-field">Date<input type="date" className="to-input" value={date} max={todayISO()} onChange={e=>setDate(e.target.value)}/></label>
    <span className={'hc-state'+(submitted?' is-locked':'')}>{day.isLoading?'Loading…':submitted?'Submitted – locked':total.exists?'Draft saved':'Not entered'}</span></div>
   {day.error&&<p className="hc-err">{(day.error as Error).message}</p>}
   {total.legacy&&<p className="hc-note">This date was entered department-wise earlier; the figures below are the sum of its departments{submitted?' (read-only, submitted)':' (saving stores them as one count; the department figures are kept)'}.</p>}
   {!cats.length&&!day.isLoading&&<p className="hc-err">Every category is switched off in Settings.</p>}
   <table className="lo-table hc-table"><thead><tr><th rowSpan={2}>Date</th>{cats.map(c=><th key={c.key} colSpan={cellsOf(c).length+1}>{format==='ranchi'?c.label:'Head Count'}</th>)}{format==='ranchi'&&cats.length>1&&<th colSpan={3}>All</th>}</tr>
    <tr>{cats.map(c=><Fragment key={c.key}>{cellsOf(c).map(k=><th key={k}>{label(k)}</th>)}<th>Total</th></Fragment>)}{format==='ranchi'&&cats.length>1&&<><th>Male</th><th>Female</th><th>Total</th></>}</tr></thead>
    <tbody><tr><td>{date}</td>
     {cats.map(c=><Fragment key={c.key}>{cellsOf(c).map(k=><td key={k}><input className="to-input hc-num" inputMode="numeric" disabled={!canEdit||submitted} value={draft[k]} onChange={e=>setDraft({...draft,[k]:e.target.value.replace(/\D/g,'').slice(0,6)})}/></td>)}<td className="hc-total">{t(c.m)+t(c.f)}</td></Fragment>)}
     {format==='ranchi'&&cats.length>1&&<><td className="hc-total">{allMale.reduce((n,k)=>n+t(k),0)}</td><td className="hc-total">{allFemale.reduce((n,k)=>n+t(k),0)}</td><td className="hc-total">{[...allMale,...allFemale].reduce((n,k)=>n+t(k),0)}</td></>}</tr></tbody></table>
   <div className="to-row">{canEdit&&!submitted&&<><button type="button" className="to-btn" disabled={busy||!cats.length} onClick={()=>void run('save')}>Save draft</button><button type="button" className="to-btn is-primary" disabled={busy||!cats.length} onClick={()=>void run('submit')}>Submit</button></>}
    {canEdit&&submitted&&<button type="button" className="to-btn" disabled={busy} onClick={()=>void run('reopen')}>Reopen (logged)</button>}
    {!canEdit&&<span className="hc-note">You can view the head count but not change it.</span>}</div></>}
  {tab==='compare'&&<>
   <div className="to-row"><label className="to-field">From<input type="date" className="to-input" value={from} onChange={e=>setFrom(e.target.value)}/></label><label className="to-field">To<input type="date" className="to-input" value={to} onChange={e=>setTo(e.target.value)}/></label>
    <button type="button" className="to-btn" disabled={!cmpRows.length} onClick={()=>void exportExcel(`HeadCount_Comparison_${from}_${to}.xlsx`,[{name:'Head Count',rows:[comparisonHead,...cmpRows.map(comparisonLine)]}])}>Excel</button></div>
   {!sameMonth&&<p className="hc-err">Choose dates inside one month.</p>}
   <p className="hc-note">Manual = the submitted head count of the date. Punch = shift workers (settings) of the departments that take part, who have a punch that day{format==='ranchi'?'; tailors by designation/department words':''}. Difference = Manual − Punch (+ means more counted by hand than punched). Only what is switched on in Settings is shown.</p>
   {cmp.isLoading&&<p>Loading…</p>}{cmp.error&&<p className="hc-err">{(cmp.error as Error).message}</p>}
   {Object.values(cmp.data?.unknownSex||{}).some(n=>n>0)&&<p className="hc-err">Some punched employees have no sex in Employee Entry, so they are left out of Male / Female: {Object.entries(cmp.data!.unknownSex!).filter(([,n])=>n>0).map(([d,n])=>`${d}: ${n}`).join(', ')}.</p>}
   <table className="lo-table hc-table"><thead><tr>{comparisonHead.map(h=><th key={h}>{h}</th>)}</tr></thead>
    <tbody>{cmpRows.map((r,i)=>{const line=comparisonLine(r),diffFrom=line.length-1-parts.length;return <tr key={i} className={r.diff.some(v=>v!==null&&v!==0)?'hc-off':''}>{line.map((v,j)=><td key={j} className={typeof v==='number'?'hc-num-cell':''}>{typeof v==='number'&&j>=diffFrom&&j<line.length-1?sign(v):v}</td>)}</tr>;})}
     {!cmpRows.length&&!cmp.isLoading&&<tr><td colSpan={comparisonHead.length}>No head count entered in this period.</td></tr>}</tbody></table></>}
 </div>;
}