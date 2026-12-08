import {headers} from 'next/headers';
import {ownerId,fail,validDataset,RequestError,db,visibleImport} from '@/lib/server-store';
import {datasetKey} from '@/lib/full-import';
import {hrIdentity,assertHr} from '@/lib/hr-store';
import {env} from 'cloudflare:workers';
import {complianceEmployees} from '@/lib/rachi-private-data';

export const dynamic='force-dynamic';

export async function GET(request:Request){try{
 const h=await headers();if(h.get('x-payroll-variant')!=='rachi')throw new RequestError('This employee master is available in the compliance workspace only.',403);
 const owner=await ownerId(),dataset=datasetKey.parse(new URL(request.url).searchParams.get('dataset'));await validDataset(owner,dataset);
 const actor=await hrIdentity(owner);assertHr(actor,dataset,'employees');
 const source=await db().prepare(`SELECT data FROM employees WHERE owner=? AND dataset=? AND deleted=0 AND ${visibleImport}`).bind(owner,dataset).all<{data:string}>();
 const codes=new Set(source.results.map(r=>String((JSON.parse(r.data) as {paycode?:string}).paycode||'').trim().replace(/^0+(?=.)/,'').toLowerCase()).filter(Boolean));
 const employees=(await complianceEmployees(env)).filter(r=>codes.has(String(r.paycode).replace(/^0+(?=.)/,'').toLowerCase()));
 return Response.json({employees},{headers:{'Cache-Control':'no-store'}});
}catch(error){return fail(error);}}
