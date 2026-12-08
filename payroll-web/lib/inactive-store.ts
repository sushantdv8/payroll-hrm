import {db,decoded,visibleImport,RequestError} from './server-store';
import {storedPunches} from './machine-store';
import {leaveMarks} from './time-calc';
import type {AttendanceMonth,Employee} from './payroll';

// Automatic inactive-user cleanup (HR requirement): an employee with no attendance at all for `days` days (default 60) has his Punch ID taken off the biometric machines by the office computer
// (Punch Sync), by itself and without anybody's approval - every step is written to the log below, with a copy of what the machine held (name, card, privilege).
// Safety rules that always apply, because a removed user has to be enrolled again (the fingerprints go with him):
//  * "no attendance" = no punch on any machine AND no present / on-duty / mispunch / leave / lay-off mark in the days (so a person on approved leave or lay-off is never removed);
//  * somebody who joined inside the window is never removed; a Punch ID that another working employee also uses is never removed;
//  * if a company shows less than 60% of the employees that had attendance in the same length of time before the window (the attendance of those months was not processed, or the machines did not report), NOTHING is removed for it - it is shown as "blocked";
//  * at most `maxPerRun` Punch IDs are queued at a time and at most 200 a day; an administrator user of a machine is never removed (checked again by the office computer).
// Kept in master_records (dataset '_machines', table 'inactive_users'): record 'config' and record 'log'.
const DATASET='_machines',TABLE='inactive_users';
export type Config={enabled:boolean;days:number;maxPerRun:number;lastRun:string;lastBlocked:string;lastQueued:number};
export type MachineResult={machine:string;result:'removed'|'not-on-machine'|'kept-admin'|'error';name?:string;card?:number;uid?:number;privilege?:number;error?:string};
export type Entry={id:string;at:string;punchId:string;employeeId:string;paycode:string;name:string;department:string;dataset:string;days:number;status:'queued'|'removed'|'not-found'|'kept-admin'|'failed';attempts:number;doneAt:string;machines:MachineResult[]};
const DEFAULT:Config={enabled:true,days:60,maxPerRun:50,lastRun:'',lastBlocked:'',lastQueued:0};
const EVERY_MS=6*3600*1000,PER_DAY=200,KEEP=2000,MIN_COVERAGE=0.6;

async function read<T>(owner:string,key:string):Promise<{value:T|null;revision:number}>{
 const row=await db().prepare('SELECT data,revision FROM master_records WHERE owner=? AND dataset=? AND table_name=? AND record_key=? AND deleted=0').bind(owner,DATASET,TABLE,key).first<{data:string;revision:number}>();
 return row?{value:JSON.parse(row.data) as T,revision:row.revision}:{value:null,revision:0};
}
async function write(owner:string,key:string,value:unknown,revision:number){
 const now=new Date().toISOString(),data=JSON.stringify(value);
 const r=revision?await db().prepare('UPDATE master_records SET data=?,revision=revision+1,updated_at=? WHERE owner=? AND dataset=? AND table_name=? AND record_key=? AND revision=?').bind(data,now,owner,DATASET,TABLE,key,revision).run()
  :await db().prepare("INSERT INTO master_records(id,owner,dataset,table_name,record_key,data,origin,revision,deleted,updated_at) VALUES(?,?,?,?,?,?,'manual',1,0,?) ON CONFLICT(owner,dataset,table_name,record_key) DO NOTHING").bind(crypto.randomUUID(),owner,DATASET,TABLE,key,data,now).run();
 return r.meta.changes===1;
}
async function change<T>(owner:string,key:string,fallback:T,apply:(value:T)=>boolean){
 for(let attempt=0;attempt<4;attempt++){const {value,revision}=await read<T>(owner,key);const next=value??structuredClone(fallback);if(!apply(next))return next;if(await write(owner,key,next,revision))return next;}
 throw new RequestError('The inactive-user log could not be saved. Try again.',409);
}
export async function getConfig(owner:string):Promise<Config>{return {...DEFAULT,...((await read<Partial<Config>>(owner,'config')).value||{})};}
export async function saveConfig(owner:string,input:{enabled?:unknown;days?:unknown;maxPerRun?:unknown}){
 const days=Number(input.days),max=Number(input.maxPerRun);
 return change<Config>(owner,'config',DEFAULT,c=>{if(typeof input.enabled==='boolean')c.enabled=input.enabled;if(Number.isInteger(days)&&days>=30&&days<=365)c.days=days;if(Number.isInteger(max)&&max>=1&&max<=PER_DAY)c.maxPerRun=max;c.lastRun='';return true;});   // a changed rule is checked at the next call of the office computer
}
export async function getLog(owner:string):Promise<Entry[]>{return (await read<Entry[]>(owner,'log')).value||[];}

const bare=(v:string)=>String(v).trim().toLowerCase().replace(/^0+(?=.)/,'');
const ymd=(t:number)=>new Date(t).toISOString().slice(0,10);
const WORK=new Set(['P','OD','MS','LO',...leaveMarks]);

// The latest year of every company (om_01_26, om_02_26 ...): the employees that are working now.
async function currentDatasets(owner:string){
 const rows=await db().prepare('SELECT DISTINCT dataset FROM employees WHERE owner=? AND deleted=0').bind(owner).all<{dataset:string}>();
 const latest=new Map<string,string>();
 for(const {dataset} of rows.results){const m=/^om_(\d{2})_(\d{2})$/.exec(dataset);if(!m)continue;const cur=latest.get(m[1]);if(!cur||dataset.slice(-2)>cur.slice(-2))latest.set(m[1],dataset);}
 return [...latest.values()];
}
export type Evaluation={from:string;to:string;blocked:string;employees:number;active:number;candidates:{employee:Employee;punchId:string}[]};
export async function evaluate(owner:string,days:number):Promise<Evaluation>{
 const to=ymd(Date.now()),from=ymd(Date.now()-days*864e5);
 const out:Evaluation={from,to,blocked:'',employees:0,active:0,candidates:[]};
 const datasets=await currentDatasets(owner);if(!datasets.length){out.blocked='There is no company with employees.';return out;}
 const emps:Employee[]=[];
 for(const ds of datasets){const rows=await db().prepare(`SELECT data,revision,dataset FROM employees WHERE owner=? AND dataset=? AND deleted=0 AND ${visibleImport}`).bind(owner,ds).all<{data:string;revision:number;dataset:string}>();emps.push(...(rows.results.map(decoded) as Employee[]));}
 const from0=ymd(Date.parse(from)-days*864e5);const ids=new Set(emps.map(e=>e.id));const months:string[]=[];for(let t=Date.parse(from0.slice(0,7)+'-01T00:00:00Z');t<=Date.parse(to);){const d=new Date(t);months.push(d.toISOString().slice(0,7));t=Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1);}
 const working=new Set<string>(),before=new Set<string>();   // activity in the window / in the same length of time before it (to see that the attendance of the window is really there)
 for(const month of months){
  const rows=await db().prepare(`SELECT data,revision FROM attendance WHERE owner=? AND month=? AND ${visibleImport}`).bind(owner,month).all<{data:string;revision:number}>();
  for(const a of rows.results.map(decoded) as AttendanceMonth[]){if(!ids.has(a.employeeId))continue;
   for(const d of a.days){const date=`${month}-${String(d.day).padStart(2,'0')}`;if(date<from0||date>to)continue;const set=date<from?before:working;if(set.has(a.employeeId))continue;if(WORK.has(d.first)||WORK.has(d.second)||d.manualIn||d.manualOut||d.machineIn||d.machineOut||(d.punches&&d.punches.length)){set.add(a.employeeId);}}}
 }
 const punched=new Set((await storedPunches(owner,from,to)).map(r=>bare(r.userId)));
 const ofCard=(e:Employee)=>bare(e.cardNo||'');
 const isActive=(e:Employee)=>working.has(e.id)||(!!ofCard(e)&&punched.has(ofCard(e)))||punched.has(bare(e.paycode));
 const named=emps.filter(e=>ofCard(e));out.employees=named.length;out.active=named.filter(isActive).length;
 const stillUsed=new Set(named.filter(isActive).map(ofCard));
 const left=(e:Employee)=>{const r=(e.resignDate||'').slice(0,10);return /^\d{4}-\d{2}-\d{2}$/.test(r)&&r<'2099'||e.active===false;};
 const seen=new Set<string>(),skipped:string[]=[];
 // each company is judged on its own: the attendance of ITS working employees must show up in the window, else nothing of it is removed
 for(const ds of datasets){
  const list=named.filter(e=>e.dataset===ds),current=list.filter(e=>!left(e)),live=current.filter(isActive).length;
  const base=current.filter(e=>before.has(e.id)).length;   // working before the window: the attendance of the window must not have collapsed against it
  if(base<20){skipped.push(`${ds}: only ${base} employees with attendance before ${from}, not enough to compare with`);continue;}
  if(live<base*MIN_COVERAGE){skipped.push(`${ds}: only ${live} employees show attendance or a punch from ${from} to ${to} against ${base} before (the attendance of those months is probably not processed)`);continue;}
  for(const e of list){
   const card=ofCard(e);if(isActive(e)||stillUsed.has(card)||seen.has(card))continue;
   const doj=(e.doj||'').slice(0,10);if(doj&&doj>=from)continue;   // joined inside the window
   seen.add(card);out.candidates.push({employee:e,punchId:String(e.cardNo).trim()});}
 }
 if(skipped.length)out.blocked=skipped.join('; ')+'. Nothing is removed for '+(skipped.length>1?'these companies':'this company')+'.';
 return out;
}

// Queues the Punch IDs that qualify now (at most every 6 hours) and answers the jobs the office computer has to do.
export async function jobsFor(owner:string):Promise<{job:string;punchId:string}[]>{
 const config=await getConfig(owner);
 if(config.enabled&&Date.now()-(Date.parse(config.lastRun)||0)>EVERY_MS){
  const ev=await evaluate(owner,config.days);
  await change<Config>(owner,'config',DEFAULT,c=>{c.lastRun=new Date().toISOString();c.lastBlocked=ev.blocked;c.lastQueued=0;return true;});
  if(ev.candidates.length){
   let queued=0;
   await change<Entry[]>(owner,'log',[],log=>{
    const now=Date.now(),recent=log.filter(l=>now-Date.parse(l.at)<864e5).length;let room=Math.min(config.maxPerRun,Math.max(0,PER_DAY-recent));
    for(const c of ev.candidates){if(room<=0)break;const key=bare(c.punchId);
     if(log.some(l=>bare(l.punchId)===key&&(l.status==='queued'||(['removed','not-found','kept-admin'].includes(l.status)&&now-Date.parse(l.at)<config.days*864e5)||(l.status==='failed'&&now-Date.parse(l.at)<7*864e5))))continue;
     log.unshift({id:crypto.randomUUID().replace(/-/g,'').slice(0,20),at:new Date().toISOString(),punchId:c.punchId,employeeId:c.employee.id,paycode:c.employee.paycode,name:c.employee.name,department:c.employee.department||'',dataset:c.employee.dataset,days:config.days,status:'queued',attempts:0,doneAt:'',machines:[]});room--;queued++;}
    if(log.length>KEEP)log.length=KEEP;return queued>0;});
   await change<Config>(owner,'config',DEFAULT,c=>{c.lastQueued=queued;return true;});
  }
 }
 return (await getLog(owner)).filter(l=>l.status==='queued').slice(0,100).map(l=>({job:l.id,punchId:l.punchId}));
}

// What the office computer did for the jobs.
export async function saveResults(owner:string,results:{job:string;machines:MachineResult[]}[]){
 const byJob=new Map(results.map(r=>[r.job,r.machines]));
 await change<Entry[]>(owner,'log',[],log=>{let changed=false;
  for(const l of log){const m=byJob.get(l.id);if(!m||l.status!=='queued')continue;changed=true;l.machines=m;l.attempts++;l.doneAt=new Date().toISOString();
   if(m.some(x=>x.result==='removed'))l.status='removed';
   else if(m.some(x=>x.result==='error'))l.status=l.attempts>=3?'failed':'queued';
   else if(m.some(x=>x.result==='kept-admin'))l.status='kept-admin';
   else l.status='not-found';}
  return changed;});
}
