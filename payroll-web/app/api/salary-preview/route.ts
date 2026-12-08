import {ownerId,fail,RequestError,validDataset} from '@/lib/server-store';
import {datasetKey} from '@/lib/full-import';
import {hrIdentity,hrEmployees,assertHr} from '@/lib/hr-store';
import {previewSalaries} from '@/lib/salary-preview-store';
export const dynamic='force-dynamic';

// GET: the salaries of a month that is not processed yet, calculated from its attendance (not saved) - for the pay slips of the running month.
export async function GET(request:Request){try{
 const owner=await ownerId();const url=new URL(request.url);const dataset=datasetKey.parse(url.searchParams.get('dataset'));await validDataset(owner,dataset);const actor=await hrIdentity(owner);assertHr(actor,dataset,'payroll');
 const month=url.searchParams.get('month')||'';if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw new RequestError('Choose a valid month.');
 const visible=new Set((await hrEmployees(owner,dataset,actor)).map(e=>e.id));
 return Response.json({salaries:await previewSalaries(owner,dataset,month,visible)},{headers:{'Cache-Control':'no-store'}});
}catch(error){return fail(error);}}
