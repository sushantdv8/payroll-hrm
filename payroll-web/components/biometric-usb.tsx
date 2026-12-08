'use client';
import {useState} from 'react';
import {useQueryClient} from '@tanstack/react-query';
import {toast} from 'sonner';
import {requestJson} from '@/lib/client-api';
import {serialOf,usbMachineName} from '@/lib/usb-attlog';

// Utilities > Biometric Machine Setup > Upload from USB drive: a machine that cannot reach the office computer writes its punches to a USB drive (<serial number>_attlog.dat).
// Each file is checked first (nothing is stored: how many punches are new), then uploaded; punches that are already stored are never added twice (app/api/biometric-usb).
type Check={machine:string;serial:string;lines:number;rows:number;added:number;duplicate:number;users:number;from:string;to:string;skipped:{notPunch:number;badDate:number}};
type Item={id:number;name:string;text:string;machine:string;check?:Check;error?:string;done?:number;working?:boolean};
const MAX_FILES=20,MAX_BYTES=2_500_000;
const call=(item:Item,dataset:string,dryRun:boolean)=>requestJson<Check>('/api/biometric-usb',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({dataset,name:item.name,text:item.text,machine:item.machine,dryRun})});
const day=(v:string)=>v.slice(0,10);

export function UsbUpload({dataset}:{dataset:string}){
 const client=useQueryClient();const [items,setItems]=useState<Item[]>([]);const [busy,setBusy]=useState(false);
 const patch=(id:number,p:Partial<Item>)=>setItems(list=>list.map(x=>x.id===id?{...x,...p}:x));
 async function check(item:Item){
  patch(item.id,{working:true,error:undefined,check:undefined});
  try{const c=await call(item,dataset,true);patch(item.id,{check:c,working:false});}
  catch(e){patch(item.id,{error:(e as Error).message,working:false});}
 }
 async function choose(files:FileList|null){
  if(!files||!files.length)return;if(files.length>MAX_FILES){toast.error(`Choose at most ${MAX_FILES} files at a time.`);return;}
  const next:Item[]=[];let id=Date.now();
  for(const f of Array.from(files)){
   if(f.size>MAX_BYTES){next.push({id:id++,name:f.name,text:'',machine:'',error:'This file is too large for one upload (over 2.5 MB). A punch file is much smaller: is it the right file?'});continue;}
   next.push({id:id++,name:f.name,text:await f.text(),machine:usbMachineName('',serialOf(f.name),f.name)});
  }
  setItems(next);
  for(const it of next)if(!it.error)await check(it);
 }
 const ready=items.filter(i=>i.check&&i.done===undefined&&!i.error&&!i.working);
 async function upload(){
  setBusy(true);let added=0,failed=0;
  for(const it of ready){patch(it.id,{working:true});
   try{const r=await call(it,dataset,false);added+=r.added;patch(it.id,{working:false,done:r.added,check:r});}
   catch(e){failed++;patch(it.id,{working:false,error:(e as Error).message});}}
  setBusy(false);await client.invalidateQueries({queryKey:['biometric',dataset]});
  (failed?toast.error:toast.success)(`${added.toLocaleString('en-IN')} new punches stored${failed?`, ${failed} file(s) not uploaded`:''}. They are worked into the attendance automatically within a few minutes.`);
 }
 return <fieldset className="to-fieldset bio-connect"><legend>Upload from USB drive</legend>
  <p className="to-note">For a machine that cannot reach the office computer: on the machine download the attendance data to a USB drive (menu USB / Download / Attendance data; the name depends on the model), then choose the file(s) named <b>&lt;serial number&gt;_attlog.dat</b> here. Several files can be chosen at once. Punches that are already stored are never added twice, so the same file can be uploaded again safely.</p>
  <div className="to-row"><input type="file" multiple accept=".dat,.txt,.csv" disabled={busy} aria-label="Punch files from the USB drive" onChange={e=>{void choose(e.target.files);e.target.value='';}}/>
   <button type="button" className="to-btn is-primary" disabled={busy||!ready.length} onClick={()=>void upload()}>{busy?'Uploading…':`Upload ${ready.length||''} file${ready.length===1?'':'s'}`}</button></div>
  {items.length>0&&<div className="bio-scroll"><table className="bio-table"><thead><tr><th>File</th><th title="The machine name the punches are stored under">Machine name</th><th className="num">Punches</th><th className="num">People</th><th>Dates</th><th className="num">New</th><th className="num">Already stored</th><th>Result</th></tr></thead>
   <tbody>{items.map(i=><tr key={i.id}><td>{i.name}</td>
    <td>{(!i.error||i.check)&&<input className="to-input" value={i.machine} maxLength={60} disabled={busy||i.done!==undefined} aria-label={`Machine name for ${i.name}`} onChange={e=>patch(i.id,{machine:e.target.value,check:undefined,error:undefined})} onBlur={()=>{if(!i.check&&!i.error&&i.text&&i.done===undefined)void check(i);}}/>}</td>
    <td className="num">{i.check?.rows.toLocaleString('en-IN')??''}</td><td className="num">{i.check?.users??''}</td><td>{i.check?`${day(i.check.from)} to ${day(i.check.to)}`:''}</td>
    <td className="num">{i.done!==undefined?i.done.toLocaleString('en-IN'):i.check?.added.toLocaleString('en-IN')??''}</td><td className="num">{i.check?.duplicate.toLocaleString('en-IN')??''}</td>
    <td className={i.error?'bio-bad':i.done!==undefined?'bio-ok':''}>{i.working?'Please wait…':i.error?i.error:i.done!==undefined?'Stored':i.check?(i.check.added?'Ready to upload':'Nothing new'):''}{i.check&&(i.check.skipped.badDate>0||i.check.skipped.notPunch>0)&&<div className="bio-small">{i.check.skipped.badDate>0?`${i.check.skipped.badDate} punches with an impossible date left out. `:''}{i.check.skipped.notPunch>0?`${i.check.skipped.notPunch} lines were not punches.`:''}</div>}</td></tr>)}</tbody></table></div>}
 </fieldset>;
}
