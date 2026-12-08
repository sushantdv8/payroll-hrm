import {db,RequestError} from './server-store';
import type {BioState,BioLinkState} from './biometric';
import {freshPunches} from './usb-attlog';

// The punches that the office computer pushes to a hosted server (Punch Sync -> deploy/signin-layer/link.mjs -> /api/machine-punches).
// Kept in master_records (dataset '_machines', table 'machine_punches'), one record per month, so a month is one small read:
//   record_key 'YYYY-MM'  data {n: {machine user ID: name}, m: {machine name: {machine user ID: ['YYYY-MM-DD HH:MM:SS', ...]}}}
//   record_key 'state'    data {devices, autoMinutes, agent, version, at (ISO time of the last push), from, to}
// A push may repeat punches that are already here: a punch is one (user, machine, time), added once.
const DATASET='_machines',TABLE='machine_punches';
export type PushLog=[string,string,string,string?];   // user ID, 'YYYY-MM-DD HH:MM:SS', machine, name
export type Push={agent:string;version:string;devices:Partial<BioState['devices'][number]>[];autoMinutes:number;from:string;to:string;logs:PushLog[]};
type Month={n:Record<string,string>;m:Record<string,Record<string,string[]>>};
// usb: machines whose punches came from a USB drive file (lib/usb-attlog.ts), by machine name - they appear in the machine list although no Punch Sync is behind them
export type UsbMachine={serial:string;at:string;file:string;logs:number;users:number;last:string};
type StateRecord={devices:Partial<BioState['devices'][number]>[];autoMinutes:number;agent:string;version:string;at:string;from:string;to:string;usb?:Record<string,UsbMachine>;seenOther?:{agent:string;at:string}};

async function readRecord<T>(owner:string,key:string):Promise<{value:T|null;revision:number}>{
 const row=await db().prepare('SELECT data,revision FROM master_records WHERE owner=? AND dataset=? AND table_name=? AND record_key=? AND deleted=0').bind(owner,DATASET,TABLE,key).first<{data:string;revision:number}>();
 return row?{value:JSON.parse(row.data) as T,revision:row.revision}:{value:null,revision:0};
}
async function writeRecord(owner:string,key:string,value:unknown,revision:number){
 const now=new Date().toISOString(),data=JSON.stringify(value);
 const result=revision?await db().prepare('UPDATE master_records SET data=?,revision=revision+1,updated_at=? WHERE owner=? AND dataset=? AND table_name=? AND record_key=? AND revision=?').bind(data,now,owner,DATASET,TABLE,key,revision).run()
  :await db().prepare("INSERT INTO master_records(id,owner,dataset,table_name,record_key,data,origin,revision,deleted,updated_at) VALUES(?,?,?,?,?,?,'manual',1,0,?) ON CONFLICT(owner,dataset,table_name,record_key) DO NOTHING").bind(crypto.randomUUID(),owner,DATASET,TABLE,key,data,now).run();
 return result.meta.changes===1;
}
// read, change, write - again when somebody else wrote in between
async function change<T>(owner:string,key:string,fallback:T,apply:(value:T)=>boolean){
 for(let attempt=0;attempt<4;attempt++){
  const {value,revision}=await readRecord<T>(owner,key);const next=value??structuredClone(fallback);
  if(!apply(next))return false;
  if(await writeRecord(owner,key,next,revision))return true;
 }
 throw new RequestError('The punches could not be saved. Try again.',409);
}

// Adds the pushed punches (and the machine list) and answers how many punches were new.
export async function savePush(owner:string,push:Push):Promise<{added:number}>{
 const byMonth=new Map<string,PushLog[]>();
 for(const l of push.logs){const month=l[1].slice(0,7);const list=byMonth.get(month);if(list)list.push(l);else byMonth.set(month,[l]);}
 let added=0;
 for(const [month,logs] of byMonth){
  let count=0;
  await change<Month>(owner,month,{n:{},m:{}},m=>{
   count=0;
   const sets=new Map<string,Set<string>>();
   for(const [user,ts,machine,name] of logs){
    const k=machine+'\u0000'+user;let set=sets.get(k);
    if(!set){set=new Set(Object.hasOwn(m.m,machine)&&Object.hasOwn(m.m[machine],user)?m.m[machine][user]:[]);sets.set(k,set);}
    if(!set.has(ts)){set.add(ts);count++;}
    if(name&&!m.n[user])m.n[user]=name;
   }
   if(!count)return false;
   for(const [k,set] of sets){const [machine,user]=k.split('\u0000');(m.m[machine]??=Object.create(null) as Record<string,string[]>)[user]=[...set].sort();}
   return true;
  });
  added+=count;
 }
 const at=new Date().toISOString();
 await change<StateRecord>(owner,'state',{devices:[],autoMinutes:0,agent:'',version:'',at:'',from:'',to:''},s=>{
  // Two office PCs may run Punch Sync. One that cannot reach any machine (every machine in error) must not replace the machine list of another PC that reads them well:
  // that PC's list is kept for a day, and the other PC's call is only noted (seenOther). The "link" time therefore stays the time of the PC that really reads the machines.
  const reached=(ds:Partial<BioState['devices'][number]>[])=>ds.some(d=>d.status!=='error');
  const keep=s.agent&&push.agent&&s.agent!==push.agent&&reached(s.devices)&&!reached(push.devices)&&at.localeCompare(s.at||'')>0&&Date.parse(at)-Date.parse(s.at||'1970-01-01')<86400000;
  if(keep){s.seenOther={agent:push.agent,at};return true;}
  s.devices=push.devices;s.autoMinutes=push.autoMinutes;s.agent=push.agent;s.version=push.version;s.at=at;delete s.seenOther;if(push.from)s.from=push.from;if(push.to)s.to=push.to;return true;});
 return {added};
}

// Punches read from a USB drive file (lib/usb-attlog.ts), stored as if a machine of that name had sent them. A punch that is already stored under ANY machine (the same user, the same second)
// is not added again, so the same punches arriving by USB and by Punch Sync are counted once. dryRun only counts. Returns what a person is shown before and after the upload.
export type UsbResult={rows:number;added:number;duplicate:number;users:number;from:string;to:string};
export async function importUsb(owner:string,machine:string,serial:string,fileName:string,rows:[string,string][],dryRun:boolean):Promise<UsbResult>{
 if(!machine||machine==='__proto__')throw new RequestError('Give the machine a name.');
 const byMonth=new Map<string,[string,string][]>();
 for(const r of rows){const k=r[1].slice(0,7);const list=byMonth.get(k);if(list)list.push(r);else byMonth.set(k,[r]);}
 const storedOf=(m:Month|null)=>{const keys:string[]=[];if(m)for(const users of Object.values(m.m))for(const [u,list] of Object.entries(users))for(const t of list)keys.push(u+'\u0000'+t);return keys;};
 let added=0;
 for(const [month,list] of byMonth){
  if(dryRun){const {value}=await readRecord<Month>(owner,month);added+=freshPunches(storedOf(value),list).length;continue;}
  let count=0;
  await change<Month>(owner,month,{n:{},m:{}},m=>{
   count=0;const add=freshPunches(storedOf(m),list);if(!add.length)return false;count=add.length;
   const mine=Object.hasOwn(m.m,machine)?m.m[machine]:(m.m[machine]=Object.create(null) as Record<string,string[]>);
   const byUser=new Map<string,string[]>();for(const [u,t] of add){const g=byUser.get(u);if(g)g.push(t);else byUser.set(u,[t]);}
   for(const [u,times] of byUser)mine[u]=[...(Object.hasOwn(mine,u)?mine[u]:[]),...times].sort();
   return true;
  });
  added+=count;
 }
 const users=new Set(rows.map(r=>r[0])).size,from=rows.reduce((a,r)=>!a||r[1]<a?r[1]:a,''),to=rows.reduce((a,r)=>r[1]>a?r[1]:a,'');
 if(!dryRun)await change<StateRecord>(owner,'state',{devices:[],autoMinutes:0,agent:'',version:'',at:'',from:'',to:''},s=>{
  const before=s.usb&&Object.hasOwn(s.usb,machine)?s.usb[machine]:undefined;
  s.usb={...(s.usb||{}),[machine]:{serial,at:new Date().toISOString(),file:fileName.slice(0,80),logs:(before?.logs||0)+added,users,last:before&&before.last>to?before.last:to}};
  const f=from.slice(0,10),t=to.slice(0,10);if(!s.from||f<s.from)s.from=f;if(!s.to||t>s.to)s.to=t;return true;});
 return {rows:rows.length,added,duplicate:rows.length-added,users,from,to};
}
// The machine names that came from USB files: the machine ticks of a company (Biometric Machine Setup) only know the machines of Punch Sync, these are always used.
export async function usbMachineNames(owner:string):Promise<Set<string>>{
 const {value}=await readRecord<StateRecord>(owner,'state');return new Set(value&&value.usb?Object.keys(value.usb):[]);
}

const ONLINE_MS=45*60*1000;   // Punch Sync pushes every 10 minutes: a push within 45 minutes means the office computer is on
export async function linkState(owner:string):Promise<BioLinkState>{
 const {value}=await readRecord<StateRecord>(owner,'state');
 if(!value||!value.at)return {enabled:true,online:false,lastSeen:null,secondsAgo:null,agent:'',turnedAway:null};
 const seen=Date.parse(value.at);
 return {enabled:true,online:Date.now()-seen<=ONLINE_MS,lastSeen:seen,secondsAgo:Math.max(0,Math.round((Date.now()-seen)/1000)),agent:value.agent,turnedAway:null};
}
// The machine list and totals in the shape the Biometric Attendance app itself answers (Machine Setup shows it).
export async function machineState(owner:string):Promise<BioState>{
 const {value}=await readRecord<StateRecord>(owner,'state');
 if(!value)throw new RequestError('No punches have arrived from the office computer yet. Install Punch Sync there (it starts by itself), then check again in a few minutes.',503);
 const n=(v:unknown)=>Number.isFinite(Number(v))?Number(v):0,s=(v:unknown)=>typeof v==='string'?v:'',o=(v:unknown)=>typeof v==='string'?v:null;
 const devices=value.devices.map(d=>({id:n(d.id),name:s(d.name),ip:s(d.ip),port:n(d.port),status:s(d.status),message:o(d.message),syncedAt:o(d.syncedAt),checkedAt:o(value.at),storedLogs:n(d.storedLogs),lastPunch:o(d.lastPunch),storedUsers:n(d.storedUsers),busy:null,sameNetwork:true}));
 // machines loaded from USB files: listed with a negative id (they cannot be ticked or downloaded), status 'usb'
 Object.entries(value.usb||{}).forEach(([name,u],i)=>devices.push({id:-(i+1),name,ip:'',port:0,status:'usb',message:`Loaded from a USB file${u.serial?' (serial '+u.serial+')':''}`,syncedAt:o(u.at),checkedAt:o(u.at),storedLogs:n(u.logs),lastPunch:o(u.last),storedUsers:n(u.users),busy:null,sameNetwork:true}));
 return {devices,autoMinutes:value.autoMinutes,totals:{logs:devices.reduce((a,d)=>a+d.storedLogs,0),people:devices.reduce((a,d)=>Math.max(a,d.storedUsers),0),first:value.from||null,last:devices.map(d=>d.lastPunch||'').sort().pop()||null}};
}
export type StoredRow={userId:string;name:string;ts:string;machine:string};
// Every stored punch from `from` to `to` (YYYY-MM-DD, both included).
export async function storedPunches(owner:string,from:string,to:string):Promise<StoredRow[]>{
 const months:string[]=[];for(let t=Date.parse(from.slice(0,7)+'-01T00:00:00Z'),end=Date.parse(to.slice(0,7)+'-01T00:00:00Z');t<=end;){const d=new Date(t);months.push(d.toISOString().slice(0,7));t=Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1);}
 const out:StoredRow[]=[];
 for(const month of months){
  const {value}=await readRecord<Month>(owner,month);if(!value)continue;
  for(const [machine,users] of Object.entries(value.m))for(const [userId,list] of Object.entries(users))for(const ts of list){const day=ts.slice(0,10);if(day>=from&&day<=to)out.push({userId,name:value.n[userId]||'',ts,machine});}
 }
 return out;
}
