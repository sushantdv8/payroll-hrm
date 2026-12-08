import {env} from 'cloudflare:workers';
import {ownerId,checkOrigin,fail,readBounded,RequestError,validDataset,drained} from '@/lib/server-store';
import {datasetKey} from '@/lib/full-import';
import {hrIdentity} from '@/lib/hr-store';
import {needScreen,refuse,note} from '@/lib/guard';
import {unitLimited} from '@/lib/unit-scope';
import {importUsb} from '@/lib/machine-store';
import {parseAttlog,usbMachineName} from '@/lib/usb-attlog';
export const dynamic='force-dynamic';

// Utilities > Biometric Machine Setup > "Upload from USB drive": a machine that cannot reach the office computer writes its punches to a USB drive (<serial>_attlog.dat); the file is
// uploaded here one at a time. dryRun counts what is new without storing anything (the screen shows it before the upload). The punches are stored as if the machine had sent them
// (lib/machine-store.ts importUsb), a punch that is already stored is not added again. Only a hosted server has this store; on the Windows setup the Biometric Attendance app keeps the punches.
const LIMIT=3_000_000;
async function postHandler(request:Request){try{
 const owner=await ownerId();checkOrigin(request);
 if(!request.headers.get('content-type')?.includes('application/json'))throw new RequestError('Invalid request.');
 const input=JSON.parse(new TextDecoder().decode(await readBounded(request,LIMIT)));if(!input||typeof input!=='object'||Array.isArray(input))throw new RequestError('Invalid request.');
 const dataset=datasetKey.parse(input.dataset);await validDataset(owner,dataset);
 const actor=await hrIdentity(owner);await needScreen(owner,actor,'utilities/biometric','edit');
 if(unitLimited(actor))await refuse(owner,actor,'Loading punches from a USB drive covers the machines of the whole company, so it needs a login that has All locations.','utilities/biometric');
 if(env.PAYROLL_HOSTED!=='1')throw new RequestError('Punches from a USB drive are loaded on the server (hosted) installation. On this computer the Biometric Attendance app keeps the punches.',409);
 const fileName=typeof input.name==='string'?input.name.slice(0,200):'';const text=typeof input.text==='string'?input.text:'';
 if(!fileName||!text)throw new RequestError('Choose a punch file.');
 const parsed=parseAttlog(fileName,text);if(parsed.error)throw new RequestError(parsed.error);
 const machine=usbMachineName(input.machine,parsed.serial,fileName),dryRun=input.dryRun!==false;
 const result=await importUsb(owner,machine,parsed.serial,fileName,parsed.rows,dryRun);
 if(!dryRun)await note(owner,'edit',`Loaded ${result.added} punches from a USB file (${machine}, ${result.from.slice(0,10)} to ${result.to.slice(0,10)}, ${result.duplicate} already stored)`,{screen:'utilities/biometric',dataset});
 return Response.json({machine,serial:parsed.serial,lines:parsed.lines,skipped:parsed.skipped,dryRun,...result},{headers:{'Cache-Control':'no-store'}});
}catch(error){if(error instanceof SyntaxError)return Response.json({error:'Invalid request.'},{status:400});return fail(error);}}
export const POST=drained(postHandler);
