import {z} from 'zod';
import {ownerId,db,bucket,fail,checkOrigin,readBounded,RequestError,validDataset,evidenceKeyOk,drained} from '@/lib/server-store';
import {hrIdentity,assertHr,hrEmployee,initHr} from '@/lib/hr-store';
import {note} from '@/lib/guard';
export const dynamic='force-dynamic';

// Evidence files of the HR entries that ask for one (Calling Hrs: one file, Other Destination: several, ?i= is the number of the file): a screenshot or call log, JPG / PNG / WebP / PDF up to 5 MB, kept in the file store as owner/hr-evidence/<uuid>.
// The upload returns the descriptor the entry saves in its file field; the file is read back through the entry (?id=), with the right to view that module and the employee's unit.
const MODULES=['calling-hours','other-destination'],MAX=5000000;
const kind=(b:Uint8Array)=>String.fromCharCode(...b.slice(0,5))==='%PDF-'?'application/pdf':b[0]===137&&b[1]===80&&b[2]===78&&b[3]===71?'image/png':b[0]===255&&b[1]===216&&b[2]===255?'image/jpeg':String.fromCharCode(...b.slice(0,4))==='RIFF'&&String.fromCharCode(...b.slice(8,12))==='WEBP'?'image/webp':'';
export async function GET(request:Request){try{
 const owner=await ownerId(),actor=await hrIdentity(owner),u=new URL(request.url),id=z.string().uuid().parse(u.searchParams.get('id'));await initHr();
 const raw=await db().prepare("SELECT dataset,module,employee_id,unit,data FROM hr_records WHERE owner=? AND id=? AND deleted=0").bind(owner,id).first<{dataset:string;module:string;employee_id:string;unit:string;data:string}>();
 if(!raw||!MODULES.includes(raw.module))throw new RequestError('File not found.',404);
 const e=raw.employee_id?await hrEmployee(owner,raw.employee_id,actor):undefined;assertHr(actor,raw.dataset,raw.module,'view',e?.location||raw.unit);
 let file:{key:string;name:string;type:string};try{const d=JSON.parse(raw.data);file=d.evidenceFiles?JSON.parse(d.evidenceFiles)[Math.max(0,Math.floor(Number(u.searchParams.get('i')||0)))]:JSON.parse(d.evidenceFile);if(!file||typeof file.key!=='string')throw 0;}catch{throw new RequestError('This entry has no file.',404);}
 if(!evidenceKeyOk(owner,file.key))throw new RequestError('File not found.',404);
 const object=await bucket().get(file.key);if(!object)throw new RequestError('The file is no longer available.',404);
 return new Response(object.body,{headers:{'Content-Type':file.type,'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(file.name),'X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store','Content-Security-Policy':"default-src 'none'; sandbox"}});
}catch(e){return fail(e);}}
async function postHandler(request:Request){try{
 const owner=await ownerId();checkOrigin(request);const actor=await hrIdentity(owner);await initHr();
 const type=request.headers.get('content-type')||'';if(!type.startsWith('multipart/form-data;'))throw new RequestError('Choose a file to upload.');
 if(Number(request.headers.get('content-length')||0)>MAX+200000)throw new RequestError('Choose a file up to 5 MB.');
 const bytes=await readBounded(request,MAX+200000);let form:FormData;try{form=await new Request(request.url,{method:'POST',headers:{'content-type':type},body:bytes.buffer as ArrayBuffer}).formData();}catch{throw new RequestError('Invalid file upload.');}
 const dataset=String(form.get('dataset')||'');await validDataset(owner,dataset);const module=String(form.get('module')||'');if(!MODULES.includes(module))throw new RequestError('Unknown HR module.');
 const employeeId=String(form.get('employeeId')||'');if(!employeeId)throw new RequestError('Enter the employee’s paycode first, then upload the file.');
 const e=await hrEmployee(owner,employeeId,actor);if(e.dataset!==dataset)throw new RequestError('Employee belongs to another company.');
 // a new entry needs the Add right, a change to an existing entry the Edit right (the same as saving it)
 assertHr(actor,dataset,module,form.get('record')?'edit':'add',e.location);
 const file=form.get('file');if(!(file instanceof File)||file.size===0||file.size>MAX)throw new RequestError('Choose a file up to 5 MB.');
 const content=new Uint8Array(await file.arrayBuffer()),mime=kind(content);if(!mime)throw new RequestError('Supported files: JPG, PNG, WebP and PDF.');
 const key=encodeURIComponent(owner)+'/hr-evidence/'+crypto.randomUUID(),name=file.name.replace(/[\\/\x00-\x1f]/g,'_').slice(0,150)||'evidence';
 await bucket().put(key,content,{httpMetadata:{contentType:mime}});
 await note(owner,'add',`Uploaded an evidence file (${name}) for ${module}${e?` of ${e.paycode} ${e.name}`:''}`,{screen:'hr/'+module,dataset});
 return Response.json({evidence:JSON.stringify({key,name,type:mime,size:content.length})});
}catch(e){return fail(e);}}
export const POST=drained(postHandler);
