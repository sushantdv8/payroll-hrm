// The compliance employee master (group, UAN, ESI number, rates per paycode) is personal data. It is NOT part of the source or of the build:
// it is one JSON file kept on the server, outside the application folder, next to the database.
//   path = RACHI_PRIVATE_FILE, else <PAYROLL_DATA_DIR>/private/rachi-employee-master-data.json
// Without the file the compliance workspace simply has no master rows (nothing is invented). Server-side only: never import this from a component.
export type ComplianceEmployee={group:string;paycode:string;uan:string;esiNo:string;basic:number;hra:number;conv:number;rateTotal:number;sunday:number};
export const privateFileName='rachi-employee-master-data.json';
export function privateFilePath(source:object):string|undefined{
 const s=source as Record<string,unknown>,own=String(s.RACHI_PRIVATE_FILE||'').trim();if(own)return own;
 const dir=String(s.PAYROLL_DATA_DIR||'').trim();return dir?dir.replace(/[\\/]+$/,'')+'/private/'+privateFileName:undefined;
}
const row=(r:unknown):ComplianceEmployee|undefined=>{
 if(!r||typeof r!=='object')return undefined;const o=r as Record<string,unknown>,n=(k:string)=>Number.isFinite(Number(o[k]))?Number(o[k]):0;
 const paycode=String(o.paycode??'').trim();if(!paycode)return undefined;
 return {group:String(o.group??''),paycode,uan:String(o.uan??''),esiNo:String(o.esiNo??''),basic:n('basic'),hra:n('hra'),conv:n('conv'),rateTotal:n('rateTotal'),sunday:n('sunday')};
};
export function parseComplianceEmployees(text:string):ComplianceEmployee[]{
 try{const data=JSON.parse(text);return Array.isArray(data)?data.map(row).filter((r):r is ComplianceEmployee=>!!r):[];}catch{return [];}
}
let cache:{file:string;rows:ComplianceEmployee[]}|undefined;
// Read once per process (the file only changes when someone replaces it and restarts the site). A missing or unreadable file gives no rows.
export async function complianceEmployees(source:object):Promise<ComplianceEmployee[]>{
 const file=privateFilePath(source);if(!file)return [];if(cache?.file===file)return cache.rows;
 try{const name='node:fs/promises',fs=await import(/* @vite-ignore */ name) as {readFile:(f:string,e:string)=>Promise<string>};const rows=parseComplianceEmployees(await fs.readFile(file,'utf8'));cache={file,rows};return rows;}catch{return [];}
}
