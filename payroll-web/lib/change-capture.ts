import {headers} from 'next/headers';
import type {FieldChange} from './activity-types';

// Deep activity log, part 1: every change of a business record, field by field.
// The database object the whole program uses is wrapped (server-store.ts db()): an INSERT / UPDATE / DELETE on one of the tracked tables first reads the rows it will touch,
// runs as usual, and - only when it changed something - writes what changed (before -> after) to activity_changes, with who, from where and which request.
// Nothing here may ever stop or slow the real write: every step is guarded, and a statement that cannot be understood simply runs without a record.

const TRACKED=new Set(['employees','attendance','salary_snapshots','master_records','holidays','hr_records','hr_users','hr_settings','backup_settings']);
const SECRET=/pass|hash|secret|token|^key$|_key$|apikey|salt/i;
const SKIP_COLS=new Set(['revision','updated_at','updatedAt','import_id','at']);   // 'at' = the time a settings record was saved (the log row has the time)
const MAX_FIELDS=400,MAX_TEXT=240,MAX_DIFF=30000,MAX_ROWS=25,MAX_PER_REQUEST=150;

// ---------- SQL reading (pure, tested in scripts/test-activity.cjs) ----------
export const squash=(sql:string)=>sql.replace(/\s+/g,' ').trim();
// split at the commas that are not inside parentheses or quotes
export function splitTop(text:string):string[]{
 const out:string[]=[];let depth=0,quote='',cur='';
 for(let i=0;i<text.length;i++){const c=text[i];
  if(quote){cur+=c;if(c===quote){if(text[i+1]===quote){cur+=text[++i];}else quote='';}continue;}
  if(c==="'"||c==='"'){quote=c;cur+=c;continue;}
  if(c==='(')depth++;else if(c===')')depth--;
  if(c===','&&depth===0){out.push(cur.trim());cur='';continue;}
  cur+=c;}
 if(cur.trim())out.push(cur.trim());return out;
}
export function countMarks(text:string):number{let n=0,quote='';for(const c of text){if(quote){if(c===quote)quote='';continue;}if(c==="'"||c==='"'){quote=c;continue;}if(c==='?')n++;}return n;}
export type WriteSql={op:'INSERT'|'UPDATE'|'DELETE';table:string;set?:string;where?:string;columns?:string[];values?:string[]};
export function parseWrite(sql:string):WriteSql|null{
 const s=squash(sql);let m:RegExpExecArray|null;
 if((m=/^UPDATE\s+(\w+)\s+SET\s+([\s\S]+?)\s+WHERE\s+([\s\S]+)$/i.exec(s)))return {op:'UPDATE',table:m[1].toLowerCase(),set:m[2],where:m[3]};
 if((m=/^DELETE\s+FROM\s+(\w+)\s+WHERE\s+([\s\S]+)$/i.exec(s)))return {op:'DELETE',table:m[1].toLowerCase(),where:m[2]};
 if((m=/^INSERT\s+(?:OR\s+\w+\s+)?INTO\s+(\w+)\s*\(([^)]*)\)\s*VALUES\s*\(/i.exec(s))){
  const start=m[0].length;let depth=1,quote='',end=-1;
  for(let i=start;i<s.length;i++){const c=s[i];if(quote){if(c===quote)quote='';continue;}if(c==="'"||c==='"'){quote=c;continue;}if(c==='(')depth++;else if(c===')'){depth--;if(depth===0){end=i;break;}}}
  if(end<0)return null;
  return {op:'INSERT',table:m[1].toLowerCase(),columns:m[2].split(',').map(x=>x.trim().replace(/["`]/g,'')),values:splitTop(s.slice(start,end))};}
 return null;
}
const unquote=(v:string)=>/^'.*'$/.test(v)?v.slice(1,-1).replace(/''/g,"'"):/^-?\d+(\.\d+)?$/.test(v)?Number(v):/^null$/i.test(v)?null:undefined;
// column -> value for the placeholders and literals of an assignment list / value list (anything else - a function call, a sub-select - is left out)
export function assigned(parts:string[],names:string[]|null,args:unknown[],from=0):{map:Record<string,unknown>;used:number}{
 const map:Record<string,unknown>={};let used=from;
 parts.forEach((part,i)=>{
  let col=names?names[i]:'',expr=part;
  if(!names){const eq=part.indexOf('=');col=part.slice(0,eq).trim().replace(/["`]/g,'');expr=part.slice(eq+1).trim();}
  if(expr==='?'){map[col]=args[used++];}
  else{const n=countMarks(expr);const lit=unquote(expr);if(lit!==undefined)map[col]=lit;used+=n;}
 });
 return {map,used};
}
// the equality conditions "col=?" of a WHERE clause, with their bound values
export function whereValues(where:string,args:unknown[],from:number):Record<string,unknown>{
 const out:Record<string,unknown>={};let used=from;
 for(const part of where.split(/\s+AND\s+/i)){const m=/^\(?\s*(\w+)\s*=\s*(\?|'[^']*'|\d+)\s*\)?$/.exec(part.trim());const n=countMarks(part);
  if(m){if(m[2]==='?')out[m[1]]=args[used];else out[m[1]]=unquote(m[2]);}
  used+=n;}
 return out;
}

// ---------- JSON diff ----------
const short=(v:unknown)=>{if(v===undefined)return undefined;if(v===null)return null;if(typeof v==='string')return v.length>MAX_TEXT?v.slice(0,MAX_TEXT)+'…':v;if(typeof v==='number'||typeof v==='boolean')return v;const t=JSON.stringify(v);return t.length>MAX_TEXT?t.slice(0,MAX_TEXT)+'…':t;};
export function flatten(v:unknown,prefix='',out:Record<string,unknown>={},depth=0):Record<string,unknown>{
 if(v&&typeof v==='object'&&depth<7){
  const entries=Array.isArray(v)?v.map((x,i)=>[`[${i}]`,x] as [string,unknown]):Object.entries(v as Record<string,unknown>).map(([k,x])=>[prefix?'.'+k:k,x] as [string,unknown]);
  if(!entries.length){if(prefix)out[prefix]=Array.isArray(v)?'[]':'{}';return out;}
  for(const [k,x] of entries)flatten(x,prefix+k,out,depth+1);
 }else out[prefix||'(value)']=v;
 return out;
}
export const hide=(path:string,v:unknown)=>SECRET.test(path.split(/[.[]/).filter(Boolean).pop()||'')&&v!==''&&v!=null?'[hidden]':v;
export function diffJson(before:unknown,after:unknown):{fields:FieldChange[];total:number}{
 const a=flatten(before==null?{}:before),b=flatten(after==null?{}:after),fields:FieldChange[]=[];let total=0;
 for(const k of new Set([...Object.keys(a),...Object.keys(b)])){
  if(SKIP_COLS.has(k.split('.').pop()||''))continue;
  const x=a[k],y=b[k];if(JSON.stringify(x)===JSON.stringify(y))continue;
  total++;if(fields.length<MAX_FIELDS)fields.push({p:k,...(x!==undefined?{b:short(hide(k,x))}:{}),...(y!==undefined?{a:short(hide(k,y))}:{})});
 }
 return {fields,total};
}
export function redact(value:unknown,depth=0):unknown{
 if(Array.isArray(value))return depth>3?`[${value.length}]`:value.slice(0,20).map(v=>redact(v,depth+1));
 if(value&&typeof value==='object'){if(depth>3)return '{…}';const o:Record<string,unknown>={};for(const [k,v] of Object.entries(value as Record<string,unknown>).slice(0,60))o[k]=SECRET.test(k)?'[hidden]':redact(v,depth+1);return o;}
 return typeof value==='string'&&value.length>200?value.slice(0,200)+'…':value;
}
// a request body as a short, safe description: the plain values stay, long lists and nested records are counted
export function describeBody(body:unknown):unknown{
 if(!body||typeof body!=='object')return undefined;
 const o:Record<string,unknown>={};
 for(const [k,v] of Object.entries(body as Record<string,unknown>).slice(0,40)){
  if(SECRET.test(k))o[k]='[hidden]';
  else if(Array.isArray(v))o[k]=v.length&&typeof v[0]!=='object'?(v.length>8?`${v.slice(0,8).join(', ')} … (${v.length})`:v.join(', ')):`list of ${v.length}`;
  else if(v&&typeof v==='object')o[k]=`record with ${Object.keys(v).length} fields`;
  else o[k]=typeof v==='string'&&v.length>160?v.slice(0,160)+'…':v;
 }
 return o;
}

// ---------- the tracked statement ----------
type Ctx={w:WriteSql;args:unknown[];before:Record<string,unknown>[];set:Record<string,unknown>;vals:Record<string,unknown>;where:Record<string,unknown>};
const perRequest=new WeakMap<object,number>();
const parseData=(v:unknown)=>{if(typeof v!=='string')return v&&typeof v==='object'?v:undefined;try{return JSON.parse(v);}catch{return undefined;}};
async function allowed():Promise<{h:Awaited<ReturnType<typeof headers>>}|null>{
 try{
  const h=await headers();
  if(h.get('oai-authenticated-user-mode')==='original')return null;
  const path=(h.get('oai-authenticated-user-path')||'').split('?')[0];
  if(/\/api\/(full-import|biometric|machine-punches|machine-commands|raw-punches|source)\b/.test(path))return null;
  const n=(perRequest.get(h)||0)+1;perRequest.set(h,n);if(n>MAX_PER_REQUEST)return null;
  return {h};
 }catch{return null;}   // no request around (a start-up task)
}
export class TrackedStatement{
 constructor(public sql:string,public real:any,public args:unknown[],private raw:any){}
 bind(...a:unknown[]){return new TrackedStatement(this.sql,this.real.bind(...a),a,this.raw);}
 first(...x:unknown[]){return this.run0('first',x);}
 all(...x:unknown[]){return this.run0('all',x);}
 raw_(...x:unknown[]){return this.real.raw(...x);}
 async run(){return this.run0('run',[]);}
 private async run0(how:string,x:unknown[]){
  const ctx=await this.begin();
  const res=await this.real[how](...x);
  if(ctx&&((res?.meta?.changes??1)>0))await this.finish(ctx,res).catch(()=>undefined);
  return res;
 }
 async begin():Promise<Ctx|null>{
  try{
   if(!(await allowed()))return null;
   const w=parseWrite(this.sql);if(!w||!TRACKED.has(w.table))return null;
   const c:Ctx={w,args:this.args,before:[],set:{},vals:{},where:{}};
   if(w.op==='INSERT'){c.vals=assigned(w.values!,w.columns!,this.args).map;}
   else{
    let used=0;
    if(w.op==='UPDATE'){const r=assigned(splitTop(w.set!),null,this.args);c.set=r.map;used=r.used;}
    c.where=whereValues(w.where!,this.args,used);
    const rows=await this.raw.prepare(`SELECT * FROM ${w.table} WHERE ${w.where} LIMIT ${MAX_ROWS}`).bind(...this.args.slice(used)).all();
    c.before=(rows.results||[]) as Record<string,unknown>[];
    if(!c.before.length)return null;
   }
   const ds=String(c.vals.dataset??c.before[0]?.dataset??c.where.dataset??'');
   if(w.table==='master_records'&&ds.startsWith('_'))return null;   // the machines' own records (punches, commands) are not business records
   return c;
  }catch{return null;}
 }
 async finish(c:Ctx,res:any){
  const {recordChanges}=await import('./activity-store');
  const w=c.w,out:{op:'add'|'edit'|'delete'|'restore';row?:Record<string,unknown>;afterData?:unknown;beforeData?:unknown;cols?:Record<string,unknown>}[]=[];
  if(w.op==='INSERT'){const row=c.vals;out.push({op:'add',row,afterData:parseData(row.data),cols:row});}
  else if(w.op==='DELETE'){for(const row of c.before)out.push({op:'delete',row,beforeData:parseData(row.data)});}
  else{for(const row of c.before){
   const soft=c.set.deleted!==undefined?Number(c.set.deleted):undefined,was=Number(row.deleted??0);
   const op=soft===1&&was===0?'delete':soft===0&&was===1?'restore':'edit';
   out.push({op,row,beforeData:parseData(row.data),afterData:'data' in c.set?parseData(c.set.data):parseData(row.data),cols:{...row,...c.set}});}}
  await recordChanges(w.table,out.map(o=>{
   const cols=o.cols||{},row=o.row||{};
   const scalarB:Record<string,unknown>={},scalarA:Record<string,unknown>={};
   if(w.op==='UPDATE')for(const k of Object.keys(c.set)){if(k==='data'||SKIP_COLS.has(k))continue;scalarB[k]=(row as Record<string,unknown>)[k];scalarA[k]=c.set[k];}
   const d=o.op==='add'?diffJson({},{...(o.afterData as object|undefined||{}),...Object.fromEntries(Object.entries(cols).filter(([k])=>k!=='data'&&!SKIP_COLS.has(k)&&!['id','owner'].includes(k)))})
         :o.op==='delete'?diffJson(o.beforeData,{}):o.op==='restore'?diffJson({},o.afterData):diffJson({...(o.beforeData as object||{}),...scalarB},{...(o.afterData as object||{}),...scalarA});
   const emp=String(cols.employee_id??(w.table==='employees'?cols.id:'')??'');
   // a new or deleted record: only the fields that hold something (a month of attendance has hundreds of empty ones)
   if(o.op!=='edit'){d.fields=keepFilled(d.fields,o.op==='delete'?'b':'a');d.total=d.fields.length;}
   return {op:o.op,emp,period:String(cols.month??''),rec_key:String(w.table==='master_records'?`${cols.table_name??''}:${cols.record_key??''}`:w.table==='employees'?cols.paycode??cols.id??'':w.table==='hr_users'?cols.username??'':w.table==='hr_records'?`${cols.module??''}:${cols.id??''}`:cols.id??''),dataset:String(cols.dataset??''),label:labelOf(w.table,cols,o.afterData??o.beforeData),fields:d.fields,total:d.total};
  }));
 }
}
function labelOf(table:string,cols:Record<string,unknown>,data:unknown):string{
 const d=(data&&typeof data==='object'?data:{}) as Record<string,unknown>;
 if(table==='employees')return `${d.paycode??cols.paycode??''} · ${d.name??''}`.trim();
 if(table==='attendance')return `Attendance of ${cols.month??d.month??''}`;
 if(table==='salary_snapshots')return `Salary of ${cols.month??d.month??''}`;
 if(table==='master_records')return `${cols.table_name??''} ${cols.record_key??''}`.trim();
 if(table==='hr_users')return String(cols.username??d.username??'');
 if(table==='hr_records')return `${cols.module??''} ${d.title??d.name??''}`.trim();
 if(table==='holidays')return `${d.name??''} ${d.date??''}`.trim();
 return table;
}
// the fields of a new / deleted record that are not empty (side: which value to look at)
export const keepFilled=(fields:FieldChange[],side:'a'|'b')=>fields.filter(f=>{const v=f[side];return v!==undefined&&v!==null&&v!==''&&v!=='{}'&&v!=='[]';});
export const isTrackedWrite=(sql:string)=>{const w=parseWrite(sql);return !!w&&TRACKED.has(w.table);};

// The database object with the tracking in front of it. Anything that is not a tracked write is handed through untouched.
export function track(real:D1Database):D1Database{
 return new Proxy(real as unknown as object,{get(target,prop){
  const t=target as any;
  if(prop==='prepare')return (sql:string)=>{const s=t.prepare(sql);try{return isTrackedWrite(sql)?new TrackedStatement(sql,s,[],t):s;}catch{return s;}};
  if(prop==='batch')return async (list:any[])=>{
   const items=list.map(s=>s instanceof TrackedStatement?s:null);
   const ctxs=await Promise.all(items.map(s=>s?s.begin():null));
   const res=await t.batch(list.map(s=>s instanceof TrackedStatement?s.real:s));
   for(let i=0;i<items.length;i++){const s=items[i],c=ctxs[i];if(s&&c&&((res[i]?.meta?.changes??1)>0))await s.finish(c,res[i]).catch(()=>undefined);}
   return res;};
  const v=t[prop];return typeof v==='function'?v.bind(t):v;
 }}) as unknown as D1Database;
}
