import {ownerId,checkOrigin,fail,readBounded,RequestError,validDataset,drained} from '@/lib/server-store';
import {datasetKey} from '@/lib/full-import';
import {hrIdentity} from '@/lib/hr-store';
import {needScreen,note} from '@/lib/guard';
import {listLayoffRules,addLayoffRule,removeLayoffRule} from '@/lib/layoff-store';
export const dynamic='force-dynamic';

// The lay-off rules of a company (Transaction > Lay-Off > Rules). Reading is open to everyone who works with attendance (Time Updation reads them to mark LO by itself).
export async function GET(request:Request){try{
 const owner=await ownerId(),u=new URL(request.url),dataset=datasetKey.parse(u.searchParams.get('dataset'));await validDataset(owner,dataset);
 const actor=await hrIdentity(owner);await needScreen(owner,actor,['transaction/time','transaction/time-layoff','transaction/salary'],'view');
 return Response.json({rules:await listLayoffRules(owner,dataset)},{headers:{'Cache-Control':'no-store'}});
}catch(e){return fail(e);}}
async function postHandler(request:Request){try{
 const owner=await ownerId();checkOrigin(request);
 if(!request.headers.get('content-type')?.includes('application/json'))throw new RequestError('Invalid request.');
 const input=JSON.parse(new TextDecoder().decode(await readBounded(request,5000)));const dataset=datasetKey.parse(input.dataset);await validDataset(owner,dataset);
 const actor=await hrIdentity(owner);await needScreen(owner,actor,'transaction/time-layoff','edit');
 if(input.action==='add'){const rule=await addLayoffRule(owner,dataset,input,actor.username);await note(owner,'add',`Lay-off rule for ${rule.department} from ${rule.from} to ${rule.to}`,{screen:'transaction/time-layoff',dataset});return Response.json({rule});}
 if(input.action==='remove'&&typeof input.id==='string'){await removeLayoffRule(owner,dataset,input.id);await note(owner,'delete','Removed a lay-off rule',{screen:'transaction/time-layoff',dataset,detail:{id:input.id}});return Response.json({ok:true});}
 throw new RequestError('Unknown action.');
}catch(e){if(e instanceof SyntaxError)return Response.json({error:'Invalid request.'},{status:400});return fail(e);}}
export const POST=drained(postHandler);