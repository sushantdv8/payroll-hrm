import {headers} from 'next/headers';
import {ownerId,checkOrigin,fail,readBounded,RequestError,validDataset,drained} from '@/lib/server-store';
import {datasetKey} from '@/lib/full-import';
import {hrIdentity} from '@/lib/hr-store';
import {needScreen,refuse,note} from '@/lib/guard';
import {unitLimited} from '@/lib/unit-scope';
import {listSalaryGroups,saveSalaryGroup,removeSalaryGroup} from '@/lib/salary-groups-store';
import {rachiStorageDataset} from '@/lib/rachi-storage';
export const dynamic='force-dynamic';

// The employee groups of the Monthly Salary Sheets of a company: whoever may open the sheets sees them, whoever may change the sheets saves / deletes them.
const SCREEN='reports/monthly-sheets';
async function rachiMode(){return (await headers()).get('x-payroll-variant')==='rachi';}
async function canEdit(rachi:boolean){const h=await headers();return h.get('oai-authenticated-user-mode')==='editable'||rachi&&h.get('oai-authenticated-user-username')==='admin01';}
async function access(owner:string,right:'view'|'edit',rachi=false){const identity=await hrIdentity(owner),actor=rachi?{...identity,readonly:false}:identity;await needScreen(owner,actor,SCREEN,right);if(unitLimited(actor))await refuse(owner,actor,'The monthly salary sheets cover the whole company, so they need a login that has All locations.',SCREEN);return actor;}
export async function GET(request:Request){try{
 const owner=await ownerId(),u=new URL(request.url),dataset=datasetKey.parse(u.searchParams.get('dataset')),rachi=await rachiMode();await validDataset(owner,dataset);await access(owner,'view',rachi);
 const storageDataset=rachi?rachiStorageDataset(dataset):dataset,table=rachi?'salary_groups_rachi':'salary_groups';
 return Response.json({groups:await listSalaryGroups(owner,storageDataset,table)},{headers:{'Cache-Control':'no-store'}});
}catch(e){return fail(e);}}
async function postHandler(request:Request){try{
 const owner=await ownerId(),rachi=await rachiMode();checkOrigin(request);if(!await canEdit(rachi))throw new RequestError('Sign in to the editable workspace to change these groups.',403);
 if(!request.headers.get('content-type')?.includes('application/json'))throw new RequestError('Invalid request.');
 const input=JSON.parse(new TextDecoder().decode(await readBounded(request,120000)));const dataset=datasetKey.parse(input.dataset);await validDataset(owner,dataset);
 const actor=await access(owner,'edit',rachi),storageDataset=rachi?rachiStorageDataset(dataset):dataset,table=rachi?'salary_groups_rachi':'salary_groups';
 if(input.action==='save'){const group=await saveSalaryGroup(owner,storageDataset,input,actor.username,table);if(!rachi)await note(owner,'edit',`Salary sheet group ${group.name}: ${group.paycodes.length} paycodes`,{screen:SCREEN,dataset});return Response.json({group,groups:await listSalaryGroups(owner,storageDataset,table)});}
 if(input.action==='remove'&&typeof input.name==='string'){await removeSalaryGroup(owner,storageDataset,input.name,table);if(!rachi)await note(owner,'delete',`Removed the salary sheet group ${input.name}`,{screen:SCREEN,dataset});return Response.json({groups:await listSalaryGroups(owner,storageDataset,table)});}
 throw new RequestError('Unknown action.');
}catch(e){if(e instanceof SyntaxError)return Response.json({error:'Invalid request.'},{status:400});return fail(e);}}
export const POST=drained(postHandler);
