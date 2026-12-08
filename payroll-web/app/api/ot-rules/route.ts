import {ownerId,checkOrigin,fail,readBounded,RequestError,validDataset,drained} from '@/lib/server-store';
import {datasetKey} from '@/lib/full-import';
import {hrIdentity} from '@/lib/hr-store';
import {needScreen,note} from '@/lib/guard';
import {listOtRules,saveOtRule,removeOtRule} from '@/lib/ot-store';
import {salaryModeLabel} from '@/lib/ot-rules';
export const dynamic='force-dynamic';

// The department OT rules of a company (Transaction > OT Rules). Reading is open to everyone who works with attendance (Time Updation reads them to work the OT out).
export async function GET(request:Request){try{
 const owner=await ownerId(),u=new URL(request.url),dataset=datasetKey.parse(u.searchParams.get('dataset'));await validDataset(owner,dataset);
 const actor=await hrIdentity(owner);await needScreen(owner,actor,['transaction/time','transaction/time-ot','transaction/salary'],'view');
 return Response.json({rules:await listOtRules(owner,dataset)},{headers:{'Cache-Control':'no-store'}});
}catch(e){return fail(e);}}
async function postHandler(request:Request){try{
 const owner=await ownerId();checkOrigin(request);
 if(!request.headers.get('content-type')?.includes('application/json'))throw new RequestError('Invalid request.');
 const input=JSON.parse(new TextDecoder().decode(await readBounded(request,5000)));const dataset=datasetKey.parse(input.dataset);await validDataset(owner,dataset);
 const actor=await hrIdentity(owner);await needScreen(owner,actor,'transaction/time-ot','edit');
 if(input.action==='save'){const rule=await saveOtRule(owner,dataset,input,actor.username);await note(owner,'edit',rule.employee?`OT rule of employee ${rule.employee}: ${salaryModeLabel(rule)}`:`OT rule of ${rule.department}: ${rule.enabled?'OT on':'no OT'}`,{screen:'transaction/time-ot',dataset,detail:rule});return Response.json({rule});}
 if(input.action==='remove'&&typeof input.employee==='string'&&input.employee){await removeOtRule(owner,dataset,'',input.employee);await note(owner,'delete',`Removed the OT rule of employee ${input.employee}`,{screen:'transaction/time-ot',dataset});return Response.json({ok:true});}
 if(input.action==='remove'&&typeof input.department==='string'){await removeOtRule(owner,dataset,input.department);await note(owner,'delete',`Removed the OT rule of ${input.department}`,{screen:'transaction/time-ot',dataset});return Response.json({ok:true});}
 throw new RequestError('Unknown action.');
}catch(e){if(e instanceof SyntaxError)return Response.json({error:'Invalid request.'},{status:400});return fail(e);}}
export const POST=drained(postHandler);
