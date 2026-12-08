import {headers} from 'next/headers';
import {db} from './server-store';
import {roleOf} from './access';
import type {HrIdentity,Role} from './hrm';
import {activityKinds,type ActivityInput,type ActivityKind,type ActivityRow,type ChangeRow,type FieldChange} from './activity-types';
export {activityKinds,type ActivityInput,type ActivityKind,type ActivityRow,type ChangeRow};

// The activity log: one row for every sign-in, screen opened, record changed, print / export and refused attempt of every login - and, for the deep log, what was searched and looked at,
// every change request with its answer, and every changed record field by field (activity_changes). Rows are only ever added (nobody can edit or delete the log).
// The original workspace is read-only and is not written to.

let ready:Promise<unknown>|undefined;
export async function initActivity(){if(!ready)ready=db().exec(`CREATE TABLE IF NOT EXISTS activity_log(id TEXT PRIMARY KEY,owner TEXT NOT NULL,ts TEXT NOT NULL,actor TEXT NOT NULL,role TEXT NOT NULL DEFAULT '',dataset TEXT NOT NULL DEFAULT '',kind TEXT NOT NULL,screen TEXT NOT NULL DEFAULT '',summary TEXT NOT NULL,detail TEXT NOT NULL DEFAULT '',ok INTEGER NOT NULL DEFAULT 1);
CREATE INDEX IF NOT EXISTS activity_log_actor ON activity_log(owner,actor,ts);
CREATE INDEX IF NOT EXISTS activity_log_ts ON activity_log(owner,ts);
CREATE TABLE IF NOT EXISTS activity_changes(id TEXT PRIMARY KEY,owner TEXT NOT NULL,ts TEXT NOT NULL,actor TEXT NOT NULL,role TEXT NOT NULL DEFAULT '',dataset TEXT NOT NULL DEFAULT '',req TEXT NOT NULL DEFAULT '',sid TEXT NOT NULL DEFAULT '',tbl TEXT NOT NULL,op TEXT NOT NULL,emp TEXT NOT NULL DEFAULT '',period TEXT NOT NULL DEFAULT '',rec_key TEXT NOT NULL DEFAULT '',label TEXT NOT NULL DEFAULT '',diff TEXT NOT NULL DEFAULT '',ip TEXT NOT NULL DEFAULT '');
CREATE INDEX IF NOT EXISTS activity_changes_ts ON activity_changes(owner,ts);
CREATE INDEX IF NOT EXISTS activity_changes_req ON activity_changes(owner,req);
CREATE INDEX IF NOT EXISTS activity_changes_emp ON activity_changes(owner,emp,ts);`).then(addColumns).catch(e=>{ready=undefined;throw e;});await ready;}
// The address, the browser location and the request details came later: older logs get the columns once. The column is looked for first and added when it is missing; the answer of an ALTER
// that finds it there (another request was faster) is not trusted by its words but by looking again.
const EXTRA_COLUMNS=['ip','geo','req','sid','ua','method','path','status','ms'];
async function addColumns(){
 for(const col of EXTRA_COLUMNS){
  const has=()=>db().prepare(`SELECT ${col} FROM activity_log WHERE owner=? LIMIT 0`).bind('').all();
  try{await has();}catch{try{await db().exec(`ALTER TABLE activity_log ADD COLUMN ${col} TEXT NOT NULL DEFAULT ''`);}catch{/* checked below */}await has();}
 }
}

// Control characters (a NUL typed into an employee name, say) cannot go into a PostgreSQL text column and would lose the row.
const plain=(s:string)=>s.replace(/[\u0000-\u001F\u007F]/g,' ');
// Writes one row; a problem with the log never stops the work itself.
// ip: the visitor's address as the sign-in program saw it (identity header; the sign-in events carry it in their own body). geo: "lat,lon,accuracy m" the browser reported with the request (only when the login allowed it).
// req / sid / ua come from the request's headers (the browser puts a request id and a tab id on every call, see lib/activity-trail.ts); method / path / status / ms are given by the request trail.
const validIp=(s:string)=>/^[0-9a-fA-F:.]{0,45}$/.test(s)?s:'';
const token=(s:string|null|undefined,n=40)=>(s||'').replace(/[^A-Za-z0-9_.-]/g,'').slice(0,n);
export type Extra={role?:string;ip?:string;geo?:string;req?:string;sid?:string;ua?:string;method?:string;path?:string;status?:number;ms?:number};
export async function logActivity(owner:string,actor:{username:string;role?:Role;admin?:boolean},e:ActivityInput,extra?:Extra){
 try{
  const h=await headers();
  if(h.get('oai-authenticated-user-mode')==='original')return;
  await initActivity();
  const role=extra?.role??roleOf({role:actor.role,admin:!!actor.admin});
  const ip=validIp(extra?.ip??h.get('oai-authenticated-user-ip')??''),geo=(extra?.geo||'').slice(0,60);
  const req=token(extra?.req??h.get('x-req-id')),sid=token(extra?.sid??h.get('x-tab-id')),ua=plain(extra?.ua??h.get('user-agent')??'').slice(0,200);
  const detail=e.detail===undefined?'':JSON.stringify(e.detail);
  await db().prepare('INSERT INTO activity_log(id,owner,ts,actor,role,dataset,kind,screen,summary,detail,ok,ip,geo,req,sid,ua,method,path,status,ms) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(),owner,new Date().toISOString(),plain(actor.username).slice(0,60),role,plain(e.dataset||'').slice(0,64),e.kind,plain(e.screen||'').slice(0,80),plain(e.summary).slice(0,300),detail.length>8000?JSON.stringify({truncated:true,text:detail.slice(0,7800)}):detail,e.ok===false?0:1,ip,geo,req,sid,ua,plain(extra?.method||'').slice(0,8),plain(extra?.path||'').slice(0,200),String(extra?.status??''),String(extra?.ms??'')).run();
 }catch(error){console.error('The activity log could not be written',error);}
}
export const asIdentity=(a:HrIdentity)=>({username:a.username,role:a.role,admin:a.admin});
// Logs for the signed-in login without the caller having its identity at hand.
export async function logAs(owner:string,e:ActivityInput,actor:HrIdentity){await logActivity(owner,asIdentity(actor),e);}

export type ChangeInput={op:'add'|'edit'|'delete'|'restore';emp:string;period:string;rec_key:string;dataset:string;label:string;fields:FieldChange[];total:number};
// The field-by-field record of the records one statement changed (written by lib/change-capture.ts for the signed-in login; never throws).
export async function recordChanges(table:string,items:ChangeInput[]){
 try{
  if(!items.length)return;
  const {getChatGPTUser}=await import('@/app/chatgpt-auth'),{hrIdentity}=await import('./hr-store');
  const user=await getChatGPTUser();if(!user)return;
  const actor=await hrIdentity(user.userId),h=await headers();
  if(h.get('oai-authenticated-user-mode')==='original')return;
  await initActivity();
  const role=roleOf({role:actor.role,admin:!!actor.admin}),ip=validIp(h.get('oai-authenticated-user-ip')??''),req=token(h.get('x-req-id')),sid=token(h.get('x-tab-id')),ts=new Date().toISOString();
  for(const it of items){
   let diff=JSON.stringify({f:it.fields,n:it.total});if(diff.length>30000)diff=JSON.stringify({f:it.fields.slice(0,Math.max(10,Math.floor(it.fields.length/3))),n:it.total,cut:true});
   await db().prepare('INSERT INTO activity_changes(id,owner,ts,actor,role,dataset,req,sid,tbl,op,emp,period,rec_key,label,diff,ip) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(),user.userId,ts,plain(actor.username).slice(0,60),role,plain(it.dataset).slice(0,64),req,sid,table,it.op,plain(it.emp).slice(0,80),plain(it.period).slice(0,20),plain(it.rec_key).slice(0,200),plain(it.label).slice(0,200),diff,ip).run();
  }
 }catch(error){console.error('The change record could not be written',error);}
}

// Which rows a login may read: the Super Admin all of them, an Admin the Users' rows and the own, a User the own.
export function visibleRoles(viewer:HrIdentity):string[]{
 const role=roleOf(viewer);
 return role==='superadmin'?['superadmin','admin','user','']:role==='admin'?['user']:[];
}
export type ActivityQuery={user?:string;from?:string;to?:string;kind?:string;q?:string;limit?:number;sid?:string;req?:string;tech?:boolean};
type Raw={id:string;ts:string;actor:string;role:string;dataset:string;kind:ActivityKind;screen:string;summary:string;detail:string;ok:number;ip:string;geo:string;req:string;sid:string;ua:string;method:string;path:string;status:string;ms:string};
export async function listActivity(owner:string,viewer:HrIdentity,query:ActivityQuery):Promise<{rows:ActivityRow[];truncated:boolean}>{
 await initActivity();
 const roles=visibleRoles(viewer);const where=['owner=?'],args:(string|number)[]=[owner];
 where.push(`(actor=?${roles.length?` OR role IN (${roles.map(()=>'?').join(',')})`:''})`);args.push(viewer.username,...roles);
 if(query.user){where.push('actor=?');args.push(query.user);}
 if(query.from){where.push('ts>=?');args.push(query.from);}
 if(query.to){where.push('ts<=?');args.push(query.to);}
 if(query.kind){where.push('kind=?');args.push(query.kind);}else if(!query.tech&&!query.sid&&!query.req)where.push("kind<>'request'");
 if(query.sid){where.push('sid=?');args.push(query.sid);}
 if(query.req){where.push('req=?');args.push(query.req);}
 if(query.q){where.push('(lower(summary) LIKE ? OR lower(screen) LIKE ? OR lower(actor) LIKE ? OR lower(detail) LIKE ? OR lower(path) LIKE ? OR ip LIKE ?)');const like='%'+query.q.toLowerCase().replace(/[%_]/g,'')+'%';args.push(like,like,like,like,like,like);}
 const limit=Math.min(Math.max(1,query.limit||500),5000);
 const r=await db().prepare(`SELECT id,ts,actor,role,dataset,kind,screen,summary,detail,ok,ip,geo,req,sid,ua,method,path,status,ms FROM activity_log WHERE ${where.join(' AND ')} ORDER BY ts DESC,id DESC LIMIT ?`).bind(...args,limit+1).all<Raw>();
 const page=r.results.slice(0,limit);
 // how many records each request changed (the "changes" badge of a row)
 const counts=new Map<string,number>();const reqs=[...new Set(page.map(x=>x.req).filter(Boolean))];
 for(let i=0;i<reqs.length;i+=150){const part=reqs.slice(i,i+150);
  const c=await db().prepare(`SELECT req,COUNT(*) n FROM activity_changes WHERE owner=? AND req IN (${part.map(()=>'?').join(',')}) GROUP BY req`).bind(owner,...part).all<{req:string;n:number}>().catch(()=>({results:[] as {req:string;n:number}[]}));
  for(const x of c.results)counts.set(x.req,Number(x.n));}
 const rows=page.map(x=>({...x,ok:!!x.ok,status:x.status?Number(x.status):undefined,ms:x.ms?Number(x.ms):undefined,changes:x.req?counts.get(x.req)||0:0}));
 return {rows,truncated:r.results.length>limit};
}
export type ChangeQuery={req?:string;emp?:string;sid?:string;from?:string;to?:string;limit?:number};
export async function listChanges(owner:string,viewer:HrIdentity,query:ChangeQuery):Promise<ChangeRow[]>{
 await initActivity();
 const roles=visibleRoles(viewer);const where=['owner=?'],args:(string|number)[]=[owner];
 where.push(`(actor=?${roles.length?` OR role IN (${roles.map(()=>'?').join(',')})`:''})`);args.push(viewer.username,...roles);
 if(query.req){where.push('req=?');args.push(query.req);}
 if(query.emp){where.push('emp=?');args.push(query.emp);}
 if(query.sid){where.push('sid=?');args.push(query.sid);}
 if(query.from){where.push('ts>=?');args.push(query.from);}
 if(query.to){where.push('ts<=?');args.push(query.to);}
 const limit=Math.min(Math.max(1,query.limit||200),1000);
 const r=await db().prepare(`SELECT id,ts,actor,role,dataset,req,sid,tbl,op,emp,period,rec_key,label,diff,ip FROM activity_changes WHERE ${where.join(' AND ')} ORDER BY ts DESC,id DESC LIMIT ?`).bind(...args,limit).all<Omit<ChangeRow,'fields'|'total'>&{diff:string}>();
 return r.results.map(x=>{let d:{f?:FieldChange[];n?:number}={};try{d=JSON.parse(x.diff);}catch{/* unreadable: no fields */}const {diff:_d,...rest}=x;return {...rest,fields:d.f||[],total:d.n??(d.f?.length||0)} as ChangeRow;});
}
