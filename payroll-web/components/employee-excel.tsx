'use client';
import {useRef,useState} from 'react';
import {useQueryClient} from '@tanstack/react-query';
import {Download,Upload} from 'lucide-react';
import {toast} from 'sonner';
import {masterDef,trimCell,type MasterRow} from '@/lib/masters';
import type {Employee} from '@/lib/payroll';
import {exportExcel,requestJson,saveRecord} from '@/lib/client-api';
import {Button} from '@/components/ui/button';
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle} from '@/components/ui/dialog';
import {buildSheets,toGrid,planUpload,LIST_TABLES,TABLES,type Ctx,type Lists,type Outcome,type TableName} from '@/lib/employee-excel';

type Loaded={ctx:Ctx;rows:Record<TableName,Map<string,MasterRow>>;rateRows:Map<string,MasterRow>};
const fetchRows=(dataset:string,table:string)=>requestJson<{rows:MasterRow[]}>('/api/masters?'+new URLSearchParams({dataset,table})).then(r=>r.rows);
const clean=(v:Record<string,string|null>)=>Object.fromEntries(Object.entries(v).map(([k,x])=>[k,trimCell(x??'')]));
async function load(dataset:string,employees:Employee[]):Promise<Loaded>{
 const [tables,lists,earn,sal]=await Promise.all([
  Promise.all(TABLES.map(t=>fetchRows(dataset,t))),Promise.all(LIST_TABLES.map(t=>fetchRows(dataset,t))),fetchRows(dataset,'tbearn'),fetchRows(dataset,'tbsal')]);
 const rows=Object.fromEntries(TABLES.map((t,i)=>[t,new Map(tables[i].map(r=>[trimCell(r.values.emp_code),r]))])) as Record<TableName,Map<string,MasterRow>>;
 const listMap:Lists=Object.fromEntries(LIST_TABLES.map((t,i)=>{const def=masterDef(t)!;return [t,lists[i].map(r=>({code:trimCell(r.values[def.key[def.key.length-1]]),name:def.nameCol?trimCell(r.values[def.nameCol]):''}))];}));
 const heads=earn.map(r=>({code:trimCell(r.values.ern_code),name:trimCell(r.values.ern_name)||trimCell(r.values.ern_code)})).sort((a,b)=>Number(a.code)-Number(b.code));
 const rateRows=new Map<string,MasterRow>();for(const r of sal){const k=trimCell(r.values.emp_code)+'|'+trimCell(r.values.e_code);if(!rateRows.has(k))rateRows.set(k,r);}
 const ctx:Ctx={dataset,employees,lists:listMap,heads,tables:Object.fromEntries(TABLES.map(t=>[t,new Map([...rows[t]].map(([k,r])=>[k,clean(r.values)]))])) as Ctx['tables'],rates:new Map([...rateRows].map(([k,r])=>[k,{rt1:trimCell(r.values.rt1),rt2:trimCell(r.values.rt2)}]))};
 return {ctx,rows,rateRows};
}
const cellText=(v:unknown,date:boolean)=>{if(v==null)return '';if(v instanceof Date){const t=new Date(v.getTime()+12*3600*1000);return t.toISOString().slice(0,10);}if(typeof v==='number')return date?'':String(v);return String(v);};

// Employee Entry: all the data of the employees in one Excel file, and the edited file back (only the cells that were changed are written).
export function EmployeeExcel({dataset,list,all,onChange,canEdit}:{dataset:string;list:Employee[];all:Employee[];onChange:()=>Promise<unknown>;canEdit:boolean}){
 const client=useQueryClient();const file=useRef<HTMLInputElement>(null);
 const [busy,setBusy]=useState('');const [plan,setPlan]=useState<{loaded:Loaded;outcome:Outcome}|null>(null);const [result,setResult]=useState('');
 async function download(){setBusy('Preparing the Excel file…');
  try{const {ctx}=await load(dataset,list);const sheets=buildSheets(ctx);await exportExcel('Employee_All_Data.xlsx',sheets.map(s=>({name:s.name,rows:toGrid(s)})));toast.success(`Excel file created: ${list.length} employees, ${sheets.length} sheets. Edit it and upload it back.`);}
  catch(e){toast.error((e as Error).message);}finally{setBusy('');}}
 async function pick(f:File|undefined){if(!f)return;setBusy('Reading the Excel file…');setResult('');
  try{
   const XLSX=await import('xlsx');const wb=XLSX.read(await f.arrayBuffer(),{type:'array',cellDates:true});const grids:Record<string,string[][]>={};
   for(const name of ['Employees','Salary Rates','Experience','References','Family','Nominees']){const ws=wb.Sheets[name];if(!ws)continue;
    const rows=XLSX.utils.sheet_to_json<unknown[]>(ws,{header:1,raw:true,defval:''});
    // a date column is told by the header text; a typed date arrives as a date cell, a number in a date column is an Excel serial day
    const head=(rows[0]||[]).map(String);
    grids[name]=rows.map((r,ri)=>head.map((h,ci)=>{const v=(r as unknown[])[ci];if(ri===0)return String(v??'');
     if(typeof v==='number'&&/(date|dob|valid|expir|dof|dot|\bdt\b|_dt|doj|doc)/i.test(h)&&v>20000&&v<80000){const d=new Date(Date.UTC(1899,11,30)+v*864e5);return d.toISOString().slice(0,10);}
     return cellText(v,false);}));}
   if(!Object.keys(grids).length)throw new Error('No sheet of the downloaded file was found (Employees, Salary Rates, Experience, References, Family, Nominees). Upload the file you downloaded here.');
   setBusy('Comparing with the saved data…');const loaded=await load(dataset,all);const outcome=planUpload(loaded.ctx,grids);setPlan({loaded,outcome});
  }catch(e){toast.error((e as Error).message);}finally{setBusy('');if(file.current)file.current.value='';}}
 async function apply(){if(!plan)return;const {loaded,outcome}=plan;let done=0,failed=0;const errors:string[]=[];setBusy('Saving…');
  for(const [i,p] of outcome.plans.entries()){
   setBusy(`Saving ${i+1} / ${outcome.plans.length}`);
   try{
    // a new employee is made first (its id is the key of its rows in the other tables); the others keep their saved record and change only what was edited
    if(p.isNew||Object.keys(p.app).length)await saveRecord<Employee>('employee-save',{...p.employee,...p.app} as Employee);
    for(const t of TABLES){const patch=p.tables[t];if(!patch)continue;const def=masterDef(t)!;const existing=loaded.rows[t].get(p.key);
     const base={...(def.defaults||{}),...(existing?clean(existing.values):{}),...patch};
     const values=Object.fromEntries(def.fields.map(f=>[f.col,f.col==='emp_code'?p.key:base[f.col]??'']));
     await requestJson('/api/masters',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'master-save',table:t,dataset,key:existing?existing.key:null,revision:existing?existing.revision:0,values})});}
    for(const [code,r] of Object.entries(p.rates)){const old=loaded.rateRows.get(p.key+'|'+code);
     await requestJson('/api/masters',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'master-save',table:'tbsal',dataset,key:old?old.key:null,revision:old?old.revision:0,values:{emp_code:p.key,e_code:code,rt1:r.rt1||'0',rt2:r.rt2||'0'}})});}
    done++;
   }catch(e){failed++;if(errors.length<5)errors.push(`${p.employee.paycode}: ${(e as Error).message}`);}
  }
  await Promise.all([client.invalidateQueries({queryKey:['masters',dataset]}),client.invalidateQueries({queryKey:['employee-extras',dataset]}),client.invalidateQueries({queryKey:['rate-history',dataset]}),onChange()]);
  const text=`${done} employee${done===1?'':'s'} updated${failed?`, ${failed} not saved (${errors.join('; ')})`:''}.`;setResult(text);(failed?toast.error:toast.success)(text);setPlan(null);setBusy('');}
 const o=plan?.outcome;const shown=(o?.plans||[]).flatMap(p=>p.fields.map(f=>({p,f}))).slice(0,300);
 return <>
  <Button variant="outline" disabled={!!busy} onClick={()=>void download()} title="All the data of Employee Entry (personal, official, PF/ESI, salary rates, experience, references, family, nominees) in one Excel file"><Download size={16}/>Excel – all data</Button>
  <Button variant="outline" disabled={!!busy||!canEdit} onClick={()=>file.current?.click()} title={canEdit?'Upload the edited Excel file: only the changed cells are saved':'You do not have Edit permission here.'}><Upload size={16}/>Upload Excel</Button>
  <input ref={file} type="file" accept=".xlsx,.xls" hidden onChange={e=>void pick(e.target.files?.[0])}/>
  {busy&&<span className="subtle" role="status">{busy}</span>}{result&&!busy&&<span className="subtle" role="status">{result}</span>}
  <Dialog open={!!plan} onOpenChange={v=>{if(!v&&!busy)setPlan(null);}}><DialogContent className="sm:max-w-3xl"><DialogHeader><DialogTitle>Upload Excel · check before saving</DialogTitle>
   <DialogDescription>{o?.plans.length?`${o.created?o.created+' NEW employee(s) and '+(o.plans.length-o.created)+' existing employee(s) with changes. ':o.plans.length+' employee(s) with changes. '}${o.plans.reduce((n,p)=>n+p.fields.length,0)} value(s) in all. Only these are saved; everything else stays as it is.`:'Nothing was changed in this file.'}</DialogDescription></DialogHeader>
   {!!o?.errors.length&&<div style={{maxHeight:110,overflow:'auto',border:'1px solid #c33',padding:6,fontSize:'.8rem'}} role="alert"><b>{o.errors.length} problem(s) – these cells are not saved:</b>{o.errors.slice(0,40).map((m,i)=><div key={i}>{m}</div>)}</div>}
   {!!shown.length&&<div style={{maxHeight:300,overflow:'auto'}}><table className="ee-grid"><thead><tr><th>Paycode</th><th>Employee</th><th>Sheet</th><th>Field</th><th>Was</th><th>Now</th></tr></thead><tbody>{shown.map(({p,f},i)=><tr key={i}><td>{p.employee.paycode}</td><td>{p.employee.name}</td><td>{f.sheet}</td><td>{f.label}</td><td>{f.from}</td><td>{f.to}</td></tr>)}</tbody></table></div>}
   {(o?.plans.reduce((n,p)=>n+p.fields.length,0)||0)>shown.length&&<p className="subtle">Showing the first {shown.length} changes.</p>}
   <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}><Button variant="outline" disabled={!!busy} onClick={()=>setPlan(null)}>Cancel</Button><Button disabled={!!busy||!o?.plans.length} onClick={()=>void apply()}>{busy||`Save ${o?.plans.length||0} employee(s)`}</Button></div>
  </DialogContent></Dialog>
 </>;
}
