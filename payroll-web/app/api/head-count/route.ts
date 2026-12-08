import {env} from 'cloudflare:workers';
import {ownerId,checkOrigin,fail,readBounded,RequestError,validDataset,drained} from '@/lib/server-store';
import {datasetKey} from '@/lib/full-import';
import {hrIdentity} from '@/lib/hr-store';
import {needScreen,note} from '@/lib/guard';
import {screenRight} from '@/lib/access';
import {compareHeadCount,deptOn,formatOf,isDay,type Counts,type HeadEntry,type HeadFormat} from '@/lib/head-count';
import {listEntries,loadConfig,punchHeadCount,reopenDay,saveConfig,saveDay} from '@/lib/head-count-store';
export const dynamic='force-dynamic';
const SCREEN='transaction/head-count';
// Which entry layout this installation uses: the Ranchi units run with PAYROLL_NO_MEMBERSHIP=1, Agra does not.
const formatNow=():HeadFormat=>formatOf(env.PAYROLL_NO_MEMBERSHIP);

// GET ?dataset&from&to  -> format, settings, entries, and (compare=1, one month) the manual vs punch comparison of the submitted/entered dates.
export async function GET(request:Request){try{
 const owner=await ownerId(),u=new URL(request.url),dataset=datasetKey.parse(u.searchParams.get('dataset'));await validDataset(owner,dataset);
 const actor=await hrIdentity(owner);await needScreen(owner,actor,SCREEN,'view');
 const from=u.searchParams.get('from')||'',to=u.searchParams.get('to')||from;
 const format=formatNow(),config=await loadConfig(owner,dataset),entries=await listEntries(owner,dataset,from,to);
 const body:Record<string,unknown>={format,config,entries,canEdit:screenRight(actor,SCREEN,'edit')};
 if(u.searchParams.get('compare')==='1'){
  const dates=[...new Set(entries.map(e=>e.date))];
  const punch=await punchHeadCount(owner,dataset,actor,format,dates,config);
  body.comparison=compareHeadCount(format,entries,punch as Map<string,{counts:Map<string,Counts>}>,config);
  body.unknownSex=Object.fromEntries([...punch].map(([d,p])=>[d,[...p.unknown].filter(([dep])=>deptOn(config,dep)).reduce((a,[,n])=>a+n,0)]));
 }
 return Response.json(body,{headers:{'Cache-Control':'no-store'}});
}catch(e){return fail(e);}}
const brief=(rows:HeadEntry[])=>rows.map(r=>({department:r.department,...r.counts,status:r.status}));
async function postHandler(request:Request){try{
 const owner=await ownerId();checkOrigin(request);
 if(!request.headers.get('content-type')?.includes('application/json'))throw new RequestError('Invalid request.');
 const input=JSON.parse(new TextDecoder().decode(await readBounded(request,200000)));const dataset=datasetKey.parse(input.dataset);await validDataset(owner,dataset);
 const actor=await hrIdentity(owner);await needScreen(owner,actor,SCREEN,'edit');
 const format=formatNow();
 if(input.action==='save'||input.action==='submit'){
  const submit=input.action==='submit',r=await saveDay(owner,dataset,format,input.date,input.counts,actor.username,submit,await loadConfig(owner,dataset));
  await note(owner,submit?'edit':'add',`${submit?'Submitted':'Saved'} head count of ${input.date}`,{screen:SCREEN,dataset,detail:{date:input.date,before:brief(r.before),after:brief(r.saved)}});
  return Response.json({entries:r.saved});
 }
 if(input.action==='reopen'){
  if(!isDay(input.date))throw new RequestError('Choose a valid date.');
  const before=await reopenDay(owner,dataset,input.date,actor.username);
  await note(owner,'edit',`Reopened the submitted head count of ${input.date}`,{screen:SCREEN,dataset,detail:{date:input.date,before:brief(before)}});
  return Response.json({entries:await listEntries(owner,dataset,input.date,input.date)});
 }
 if(input.action==='config'){
  const before=await loadConfig(owner,dataset),cfg=await saveConfig(owner,dataset,input.config);
  await note(owner,'edit','Changed the Head Count settings (departments / categories counted, shift workers, tailor words)',{screen:SCREEN,dataset,detail:{before,after:cfg}});
  return Response.json({config:cfg});
 }
 throw new RequestError('Unknown action.');
}catch(e){if(e instanceof SyntaxError)return Response.json({error:'Invalid request.'},{status:400});return fail(e);}}
export const POST=drained(postHandler);
