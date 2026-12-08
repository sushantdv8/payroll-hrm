import {db,RequestError} from './server-store';
import {defaultOtRule,type OtRule} from './ot-rules';

// The department OT rules of a company (dataset): master_records, table 'ot_rules', one record per department (key = department).
const TABLE='ot_rules';
export async function listOtRules(owner:string,dataset:string):Promise<OtRule[]>{
 const rows=await db().prepare('SELECT data FROM master_records WHERE owner=? AND dataset=? AND table_name=? AND deleted=0').bind(owner,dataset,TABLE).all<{data:string}>();
 return rows.results.map(r=>({...defaultOtRule(''),...JSON.parse(r.data)} as OtRule)).sort((a,b)=>a.department.localeCompare(b.department));
}
const num=(v:unknown,min:number,max:number,d:number)=>{const n=Number(v);return Number.isFinite(n)&&n>=min&&n<=max?n:d;};
export async function saveOtRule(owner:string,dataset:string,input:Record<string,unknown>,by:string):Promise<OtRule>{
 // an employee override (input.employee = the paycode): only the salary mode of that one employee; its record key is 'emp:<paycode>'
 const emp=typeof input.employee==='string'?input.employee.trim().slice(0,40):'';
 const dep=emp?'':typeof input.department==='string'?input.department.trim().slice(0,80):'';
 if(!emp&&!dep)throw new RequestError('Choose a department.');
 const key=emp?'emp:'+emp:dep;
 const rule:OtRule={department:dep,enabled:input.enabled!==false,minimum:num(input.minimum,0,600,30),step:num(input.step,0,240,30),multiplier:[1,1.5,2].includes(Number(input.multiplier))?Number(input.multiplier):1,lunch:num(input.lunch,0,240,60),lunchExtra:input.lunchExtra===true,lunchStep:num(input.lunchStep,0,120,30),fixed25:input.fixed25===true,fixedDays:input.fixed25===true?Math.round(num(input.fixedDays,1,31,25)):undefined,halfOt:input.fixed25!==true&&input.halfOt===true,halfOtDays:input.fixed25!==true&&input.halfOt===true?Math.round(num(input.halfOtDays,1,31,25)):undefined,...(emp?{employee:emp}:{}),note:typeof input.note==='string'?input.note.trim().slice(0,200):'',by,at:new Date().toISOString()};
 const data=JSON.stringify(rule);
 // a rule that was removed earlier is brought back by the same row (the record key is unique, also for deleted rows)
 const r=await db().prepare('UPDATE master_records SET data=?,deleted=0,revision=revision+1,updated_at=? WHERE owner=? AND dataset=? AND table_name=? AND record_key=?').bind(data,rule.at,owner,dataset,TABLE,key).run();
 if(r.meta.changes!==1)await db().prepare("INSERT INTO master_records(id,owner,dataset,table_name,record_key,data,origin,revision,deleted,updated_at) VALUES(?,?,?,?,?,?,'manual',1,0,?)").bind(crypto.randomUUID(),owner,dataset,TABLE,key,data,rule.at).run();
 return rule;
}
export async function removeOtRule(owner:string,dataset:string,department:string,employee=''){
 const r=await db().prepare('UPDATE master_records SET deleted=1,revision=revision+1,updated_at=? WHERE owner=? AND dataset=? AND table_name=? AND record_key=? AND deleted=0').bind(new Date().toISOString(),owner,dataset,TABLE,employee?'emp:'+employee:department).run();
 if(r.meta.changes!==1)throw new RequestError('This rule was not found.',404);
}
