import {db,RequestError} from './server-store';

// Employee groups of the Monthly Salary Sheets (a name and a list of paycodes), kept per company: master_records, table 'salary_groups', one record per group (key = the name in lower case).
const TABLE='salary_groups',MAX_CODES=3000;
export type SalaryGroup={name:string;paycodes:string[];by:string;at:string};
export async function listSalaryGroups(owner:string,dataset:string,table=TABLE):Promise<SalaryGroup[]>{
 const rows=await db().prepare('SELECT data FROM master_records WHERE owner=? AND dataset=? AND table_name=? AND deleted=0').bind(owner,dataset,table).all<{data:string}>();
 const out:SalaryGroup[]=[];for(const r of rows.results)try{out.push(JSON.parse(r.data) as SalaryGroup);}catch{/* a damaged record is skipped */}
 return out.sort((a,b)=>a.name.localeCompare(b.name));
}
export async function saveSalaryGroup(owner:string,dataset:string,input:Record<string,unknown>,by:string,table=TABLE):Promise<SalaryGroup>{
 const name=typeof input.name==='string'?input.name.trim().replace(/\s+/g,' ').slice(0,60):'';
 if(!name)throw new RequestError('Enter a group name.');
 const list=Array.isArray(input.paycodes)?input.paycodes:[];
 const paycodes=[...new Set(list.filter((c):c is string=>typeof c==='string').map(c=>c.trim()).filter(c=>c&&c.length<=30))].slice(0,MAX_CODES);
 if(!paycodes.length)throw new RequestError('Enter at least one paycode.');
 const group:SalaryGroup={name,paycodes,by,at:new Date().toISOString()},key=name.toLowerCase(),data=JSON.stringify(group);
 // a group that was deleted earlier is brought back by the same row (the record key is unique, also for deleted rows)
 const r=await db().prepare('UPDATE master_records SET data=?,deleted=0,revision=revision+1,updated_at=? WHERE owner=? AND dataset=? AND table_name=? AND record_key=?').bind(data,group.at,owner,dataset,table,key).run();
 if(r.meta.changes!==1)await db().prepare("INSERT INTO master_records(id,owner,dataset,table_name,record_key,data,origin,revision,deleted,updated_at) VALUES(?,?,?,?,?,?,'manual',1,0,?)").bind(crypto.randomUUID(),owner,dataset,table,key,data,group.at).run();
 return group;
}
export async function removeSalaryGroup(owner:string,dataset:string,name:string,table=TABLE){
 const r=await db().prepare('UPDATE master_records SET deleted=1,revision=revision+1,updated_at=? WHERE owner=? AND dataset=? AND table_name=? AND record_key=? AND deleted=0').bind(new Date().toISOString(),owner,dataset,table,name.trim().replace(/\s+/g,' ').toLowerCase()).run();
 if(r.meta.changes!==1)throw new RequestError('This group was not found.',404);
}
