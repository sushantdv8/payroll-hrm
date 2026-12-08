import {db} from './server-store';

// The flagged sub-menus ("favourites") of one login: they sit in the horizontal menu bar at the top, on every computer the login is used from.
// Kept in master_records (dataset '_menu', table 'favorites'), one record per login name.
const DATASET='_menu',TABLE='favorites',MAX=20;
export const cleanFavorites=(value:unknown):string[]=>[...new Set((Array.isArray(value)?value:[]).filter((x):x is string=>typeof x==='string'&&/^[a-zA-Z0-9_./-]{1,80}$/.test(x)))].slice(0,MAX);

export async function getFavorites(owner:string,username:string):Promise<string[]>{
 const row=await db().prepare('SELECT data FROM master_records WHERE owner=? AND dataset=? AND table_name=? AND record_key=? AND deleted=0').bind(owner,DATASET,TABLE,username).first<{data:string}>();
 try{return row?cleanFavorites(JSON.parse(row.data)):[];}catch{return [];}
}
export async function saveFavorites(owner:string,username:string,ids:string[]){
 const data=JSON.stringify(cleanFavorites(ids)),now=new Date().toISOString();
 const done=await db().prepare('UPDATE master_records SET data=?,revision=revision+1,updated_at=? WHERE owner=? AND dataset=? AND table_name=? AND record_key=?').bind(data,now,owner,DATASET,TABLE,username).run();
 if(done.meta.changes!==1)await db().prepare("INSERT INTO master_records(id,owner,dataset,table_name,record_key,data,origin,revision,deleted,updated_at) VALUES(?,?,?,?,?,?,'manual',1,0,?) ON CONFLICT(owner,dataset,table_name,record_key) DO UPDATE SET data=excluded.data,revision=master_records.revision+1,updated_at=excluded.updated_at,deleted=0").bind(crypto.randomUUID(),owner,DATASET,TABLE,username,data,now).run();
 return cleanFavorites(JSON.parse(data));
}
