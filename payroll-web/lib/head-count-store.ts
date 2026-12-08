import {db,RequestError,visibleImport} from './server-store';
import {hrEmployees} from './hr-store';
import {loadEmployeeExtras} from './employee-extras-store';
import {cellOn,cleanConfig,cleanCounts,dayTotals,defaultHeadConfig,isDay,punchCounts,type Counts,type HeadConfig,type HeadEntry,type HeadFormat,type Person,type PunchDay} from './head-count';
import type {AttendanceMonth} from './payroll';
import type {HrIdentity} from './hrm';

// Head Count lives in master_records (no table of its own): table 'head_count' = one record per date + department, table 'head_count_cfg' = the company's settings (record_key 'config').
const TABLE='head_count',CFG='head_count_cfg';
type Row={record_key:string;data:string};
export async function loadConfig(owner:string,dataset:string):Promise<HeadConfig>{
 const r=await db().prepare('SELECT data FROM master_records WHERE owner=? AND dataset=? AND table_name=? AND record_key=? AND deleted=0').bind(owner,dataset,CFG,'config').first<{data:string}>();
 return r?cleanConfig(JSON.parse(r.data)):defaultHeadConfig;
}
export async function saveConfig(owner:string,dataset:string,input:unknown):Promise<HeadConfig>{
 const cfg=cleanConfig(input),now=new Date().toISOString(),data=JSON.stringify(cfg);
 const r=await db().prepare('UPDATE master_records SET data=?,revision=revision+1,updated_at=? WHERE owner=? AND dataset=? AND table_name=? AND record_key=? AND deleted=0').bind(data,now,owner,dataset,CFG,'config').run();
 if(r.meta.changes!==1)await db().prepare("INSERT INTO master_records(id,owner,dataset,table_name,record_key,data,origin,revision,deleted,updated_at) VALUES(?,?,?,?,?,?,'manual',1,0,?)").bind(crypto.randomUUID(),owner,dataset,CFG,'config',data,now).run();
 return cfg;
}
export async function listEntries(owner:string,dataset:string,from:string,to:string):Promise<HeadEntry[]>{
 if(!isDay(from)||!isDay(to)||to<from)throw new RequestError('Choose a valid From and To date.');
 const rows=await db().prepare('SELECT record_key,data FROM master_records WHERE owner=? AND dataset=? AND table_name=? AND deleted=0 AND record_key>=? AND record_key<=?').bind(owner,dataset,TABLE,from+'|',to+'|ï¿¿').all<Row>();
 return rows.results.map(r=>JSON.parse(r.data) as HeadEntry).sort((a,b)=>a.date.localeCompare(b.date)||a.department.localeCompare(b.department));
}
const keyOf=(date:string,department:string)=>`${date}|${department}`;
/** Saves the head count of one date as ONE record (department ''); submit=true also locks the date. A submitted date is refused (reopen it first). Records saved department-wise earlier are never touched. */
export async function saveDay(owner:string,dataset:string,format:HeadFormat,date:unknown,input:unknown,by:string,submit:boolean,cfg:HeadConfig=defaultHeadConfig){
 if(!isDay(date))throw new RequestError('Choose a valid date.');
 const existing=await listEntries(owner,dataset,date,date);
 if(existing.some(e=>e.status==='submitted'))throw new RequestError(`The head count of ${date} is already submitted and locked. Reopen it to change it.`,409);
 let counts:Counts;try{counts=cleanCounts(input,format);}catch(e){throw new RequestError(e instanceof Error?e.message:'Invalid count.');}
 const old=dayTotals(existing,date).counts;for(const k of ['tm','tf','nm','nf'] as const)if(!cellOn(cfg,k))counts[k]=old[k];   // a switched-off cell keeps its old count
 const now=new Date().toISOString(),entry:HeadEntry={date,department:'',counts,status:submit?'submitted':'draft',by,at:now,...(submit?{submittedBy:by,submittedAt:now}:{})};
 const data=JSON.stringify(entry),k=keyOf(date,'');
 const r=await db().prepare('UPDATE master_records SET data=?,revision=revision+1,updated_at=? WHERE owner=? AND dataset=? AND table_name=? AND record_key=? AND deleted=0').bind(data,now,owner,dataset,TABLE,k).run();
 if(r.meta.changes!==1)await db().prepare("INSERT INTO master_records(id,owner,dataset,table_name,record_key,data,origin,revision,deleted,updated_at) VALUES(?,?,?,?,?,?,'manual',1,0,?)").bind(crypto.randomUUID(),owner,dataset,TABLE,k,data,now).run();
 return {before:existing,saved:[entry]};
}/** Unlocks a submitted date (back to draft). The caller writes the before/after to the activity log. */
export async function reopenDay(owner:string,dataset:string,date:unknown,by:string){
 if(!isDay(date))throw new RequestError('Choose a valid date.');
 const existing=await listEntries(owner,dataset,date,date);
 if(!existing.some(e=>e.status==='submitted'))throw new RequestError('This date is not submitted.',409);
 const now=new Date().toISOString();
 for(const e of existing)await db().prepare('UPDATE master_records SET data=?,revision=revision+1,updated_at=? WHERE owner=? AND dataset=? AND table_name=? AND record_key=? AND deleted=0').bind(JSON.stringify({...e,status:'draft',by,at:now,submittedBy:undefined,submittedAt:undefined}),now,owner,dataset,TABLE,keyOf(date,e.department)).run();
 return existing;
}

/** The punch head count of each date of one month for the dates asked (one DB read of the month's attendance). */
export async function punchHeadCount(owner:string,dataset:string,actor:HrIdentity,format:HeadFormat,dates:string[],cfg:HeadConfig){
 const out=new Map<string,{counts:Map<string,Counts>;unknown:Map<string,number>}>();
 if(!dates.length)return out;
 const month=dates[0].slice(0,7);if(dates.some(d=>d.slice(0,7)!==month))throw new RequestError('Compare one month at a time.');
 const [emps,extras,rows]=await Promise.all([hrEmployees(owner,dataset,actor),loadEmployeeExtras(owner,dataset),
  db().prepare(`SELECT a.data FROM attendance a JOIN employees e ON e.id=a.employee_id AND e.owner=a.owner WHERE a.owner=? AND a.month=? AND e.dataset=? AND e.deleted=0 AND ${visibleImport.replace(/\b(import_id)\b/g,'a.$1')}`).bind(owner,month,dataset).all<{data:string}>()]);
 const people:Person[]=emps.map(e=>({id:e.id,department:e.department||'',designation:e.designation||'',sex:e.sex||extras[String(e.sourceKey||e.id)]?.sex||'',shiftCode:extras[String(e.sourceKey||e.id)]?.sft||''}));
 const days=new Map<string,PunchDay[]>();for(const r of rows.results){const a=JSON.parse(r.data) as AttendanceMonth;days.set(a.employeeId,a.days as PunchDay[]);}
 for(const date of dates){const p=punchCounts(people,days,date,cfg,format);out.set(date,{counts:p.counts,unknown:p.unknown});}
 return out;
}

