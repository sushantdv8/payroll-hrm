import {env} from 'cloudflare:workers';
import {ownerId,checkOrigin,fail,readBounded,RequestError,drained} from '@/lib/server-store';
import {savePush,type Push} from '@/lib/machine-store';
export const dynamic='force-dynamic';

// The punch intake: POST by the sign-in layer only (secret key PAYROLL_INTERNAL_KEY) with what the Punch Sync of the office computer pushed (already checked by
// deploy/signin-layer/link.mjs cleanPush): {agent, version, devices, autoMinutes, from, to, logs: [[user, 'YYYY-MM-DD HH:MM:SS', machine, name]]}.
// The punches are kept by month (lib/machine-store.ts); the machine screens and Time Updation read them from there.
const same=(a:string,b:string)=>{if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;};
const TS=/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
async function postHandler(request:Request){try{
 const owner=await ownerId();checkOrigin(request);
 const key=env.PAYROLL_INTERNAL_KEY||'';if(!key||!same(String(request.headers.get('x-payroll-internal')||''),key))throw new RequestError('This request is not allowed.',403);
 if(!request.headers.get('content-type')?.includes('application/json'))throw new RequestError('Invalid request.');
 const input=JSON.parse(new TextDecoder().decode(await readBounded(request,40_000_000)));
 if(!input||typeof input!=='object'||Array.isArray(input)||!Array.isArray(input.logs)||!Array.isArray(input.devices))throw new RequestError('Invalid request.');
 const logs=(input.logs as unknown[]).filter((l):l is [string,string,string,string?]=>Array.isArray(l)&&typeof l[0]==='string'&&typeof l[1]==='string'&&TS.test(l[1])&&typeof l[2]==='string'&&!!l[0]&&!!l[2]);
 const text=(v:unknown,n:number)=>typeof v==='string'?v.slice(0,n):'';
 const push:Push={agent:text(input.agent,60),version:text(input.version,20),devices:input.devices.slice(0,100),autoMinutes:Number(input.autoMinutes)||0,from:text(input.from,10),to:text(input.to,10),logs};
 return Response.json(await savePush(owner,push),{headers:{'Cache-Control':'no-store'}});
}catch(error){if(error instanceof SyntaxError)return Response.json({error:'Invalid request.'},{status:400});return fail(error);}}
export const POST=drained(postHandler);
