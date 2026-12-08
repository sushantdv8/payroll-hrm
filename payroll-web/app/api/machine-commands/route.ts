import {env} from 'cloudflare:workers';
import {ownerId,checkOrigin,fail,readBounded,RequestError,drained} from '@/lib/server-store';
import {jobsFor,saveResults,type MachineResult} from '@/lib/inactive-store';
export const dynamic='force-dynamic';

// The inactive-user cleanup of the machines, for the sign-in layer only (secret key PAYROLL_INTERNAL_KEY): the office computer (Punch Sync) asks which Punch IDs to remove (GET) and reports what it did (POST).
// deploy/signin-layer/link.mjs checks the shapes first; this checks them again.
const same=(a:string,b:string)=>{if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;};
const guard=(request:Request)=>{const key=env.PAYROLL_INTERNAL_KEY||'';if(!key||!same(String(request.headers.get('x-payroll-internal')||''),key))throw new RequestError('This request is not allowed.',403);};
export async function GET(request:Request){try{
 const owner=await ownerId();guard(request);
 return Response.json({remove:await jobsFor(owner)},{headers:{'Cache-Control':'no-store'}});
}catch(error){return fail(error);}}
const RESULTS=new Set(['removed','not-on-machine','kept-admin','error']);
async function postHandler(request:Request){try{
 const owner=await ownerId();checkOrigin(request);guard(request);
 if(!request.headers.get('content-type')?.includes('application/json'))throw new RequestError('Invalid request.');
 const input=JSON.parse(new TextDecoder().decode(await readBounded(request,2_000_000)));
 if(!input||!Array.isArray(input.results))throw new RequestError('Invalid request.');
 const text=(v:unknown,n:number)=>typeof v==='string'?v.slice(0,n):'';
 const results=(input.results as unknown[]).slice(0,200).flatMap(r=>{const o=r as {job?:unknown;machines?:unknown};if(!o||typeof o.job!=='string'||!Array.isArray(o.machines))return [];
  const machines:MachineResult[]=(o.machines as unknown[]).slice(0,30).flatMap(m=>{const x=m as Record<string,unknown>;return x&&typeof x.result==='string'&&RESULTS.has(x.result)?[{machine:text(x.machine,60),result:x.result as MachineResult['result'],name:text(x.name,80),card:Number(x.card)||0,uid:Number(x.uid)||0,privilege:Number(x.privilege)||0,error:text(x.error,200)}]:[];});
  return [{job:o.job.slice(0,60),machines}];});
 await saveResults(owner,results);return Response.json({ok:true});
}catch(error){if(error instanceof SyntaxError)return Response.json({error:'Invalid request.'},{status:400});return fail(error);}}
export const POST=drained(postHandler);