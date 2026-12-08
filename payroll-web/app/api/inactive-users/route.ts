import {ownerId,fail,checkOrigin,readBounded,RequestError,drained} from '@/lib/server-store';
import {requireConfirm} from '@/lib/confirm';
import {hrIdentity} from '@/lib/hr-store';
import {getConfig,getLog,saveConfig,evaluate} from '@/lib/inactive-store';
import {linkState} from '@/lib/machine-store';
export const dynamic='force-dynamic';

// The page "Automatic Inactive Users": the rule, the log of every Punch ID that was queued / removed from the machines, and (for an Admin) the switch.
export async function GET(){try{
 const owner=await ownerId(),actor=await hrIdentity(owner);
 const [config,log,link]=await Promise.all([getConfig(owner),getLog(owner),linkState(owner)]);
 const ev=await evaluate(owner,config.days).catch(()=>null);
 return Response.json({config,log:log.slice(0,500),link,canEdit:actor.admin,now:{blocked:ev?.blocked||'',waiting:ev?.candidates.length||0,employees:ev?.employees||0,active:ev?.active||0,from:ev?.from||'',to:ev?.to||''}},{headers:{'Cache-Control':'no-store'}});
}catch(error){return fail(error);}}
async function putHandler(request:Request){try{
 const owner=await ownerId();checkOrigin(request);const actor=await hrIdentity(owner);if(!actor.admin)throw new RequestError('Only an Admin can change this rule.',403);await requireConfirm('change the inactive-user rule');
 const input=JSON.parse(new TextDecoder().decode(await readBounded(request,5000)));
 return Response.json({config:await saveConfig(owner,input||{})});
}catch(error){if(error instanceof SyntaxError)return Response.json({error:'Invalid request.'},{status:400});return fail(error);}}
export const PUT=drained(putHandler);