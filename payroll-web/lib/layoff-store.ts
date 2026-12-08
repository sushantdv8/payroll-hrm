import {db,RequestError} from './server-store';
import type {LayoffRule} from './layoff-rules';

// The lay-off rules of a company (dataset): master_records, table 'layoff_rules', one record per rule.
const TABLE='layoff_rules';
export async function listLayoffRules(owner:string,dataset:string):Promise<LayoffRule[]>{
 const rows=await db().prepare('SELECT data FROM master_records WHERE owner=? AND dataset=? AND table_name=? AND deleted=0').bind(owner,dataset,TABLE).all<{data:string}>();
 return rows.results.map(r=>JSON.parse(r.data) as LayoffRule).sort((a,b)=>b.from.localeCompare(a.from));
}
export async function addLayoffRule(owner:string,dataset:string,input:{department:unknown;from:unknown;to:unknown;note?:unknown},by:string):Promise<LayoffRule>{
 const day=/^\d{4}-\d{2}-\d{2}$/,dep=typeof input.department==='string'?input.department.trim().slice(0,80):'',from=String(input.from||''),to=String(input.to||'');
 if(!dep)throw new RequestError('Choose a department.');if(!day.test(from)||!day.test(to)||to<from)throw new RequestError('Choose the From and To days of the lay-off (To not before From).');
 const rule:LayoffRule={id:crypto.randomUUID().replace(/-/g,'').slice(0,16),department:dep,from,to,note:typeof input.note==='string'?input.note.trim().slice(0,200):'',createdAt:new Date().toISOString(),by};
 await db().prepare("INSERT INTO master_records(id,owner,dataset,table_name,record_key,data,origin,revision,deleted,updated_at) VALUES(?,?,?,?,?,?,'manual',1,0,?)").bind(crypto.randomUUID(),owner,dataset,TABLE,rule.id,JSON.stringify(rule),rule.createdAt).run();
 return rule;
}
export async function removeLayoffRule(owner:string,dataset:string,id:string){
 const r=await db().prepare('UPDATE master_records SET deleted=1,revision=revision+1,updated_at=? WHERE owner=? AND dataset=? AND table_name=? AND record_key=? AND deleted=0').bind(new Date().toISOString(),owner,dataset,TABLE,id).run();
 if(r.meta.changes!==1)throw new RequestError('This rule was not found.',404);
}