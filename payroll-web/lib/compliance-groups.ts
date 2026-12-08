import {requestJson} from './client-api';

// Compliance workspace: the employee groups of the monthly salary sheets (kept in the compliance workspace only, never in the employee record of the main workspace).
export type ComplianceGroup={name:string;paycodes:string[]};
export const paycodeKey=(v:unknown)=>String(v??'').trim().toLowerCase().replace(/^0+(?=.)/,'');
export const groupOfPaycode=(groups:ComplianceGroup[],paycode:string)=>groups.find(g=>g.paycodes.some(c=>paycodeKey(c)===paycodeKey(paycode)))?.name||'';
// Saves a group; a group left without paycodes is deleted.
export async function putComplianceGroup(dataset:string,name:string,list:string[]){
 const clean=[...new Set(list.map(c=>c.trim()).filter(Boolean))];
 const r=await requestJson<{groups:ComplianceGroup[]}>('/api/salary-groups',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({dataset,...(clean.length?{action:'save',name,paycodes:clean}:{action:'remove',name})})});
 return r.groups;
}
// Puts a paycode in one group (target '' = in no group); it leaves the group it was in.
export async function moveToComplianceGroup(dataset:string,groups:ComplianceGroup[],paycode:string,target:string){
 const key=paycodeKey(paycode);let latest=groups;
 for(const g of groups)if(g.name!==target&&g.paycodes.some(c=>paycodeKey(c)===key))latest=await putComplianceGroup(dataset,g.name,g.paycodes.filter(c=>paycodeKey(c)!==key));
 if(target){const own=groups.find(g=>g.name===target)?.paycodes||[];if(!own.some(c=>paycodeKey(c)===key))latest=await putComplianceGroup(dataset,target,[...own,paycode.trim()]);}
 return latest;
}
