// Head Count: the department-wise count of people on duty that HR enters by hand every day, compared (after it is submitted) with the actual punch attendance of the shift workers.
// Agra enters Male / Female (total = both); the Ranchi units (PAYROLL_NO_MEMBERSHIP=1) enter Tailor and Non-Tailor, each Male / Female. It changes no attendance or salary number.
export type HeadFormat='agra'|'ranchi';
export type Counts={tm:number;tf:number;nm:number;nf:number};   // tailor male / female, non-tailor male / female (Agra uses only nm / nf)
export const zeroCounts=():Counts=>({tm:0,tf:0,nm:0,nf:0});
export type Category={key:'all'|'tailor'|'nontailor';label:string;m:keyof Counts;f:keyof Counts};
export const categoriesOf=(format:HeadFormat):Category[]=>format==='ranchi'?[{key:'tailor',label:'Tailor',m:'tm',f:'tf'},{key:'nontailor',label:'Non-Tailor',m:'nm',f:'nf'}]:[{key:'all',label:'All',m:'nm',f:'nf'}];
export const formatOf=(noMembership?:string):HeadFormat=>noMembership==='1'?'ranchi':'agra';
export type HeadEntry={date:string;department:string;counts:Counts;status:'draft'|'submitted';by:string;at:string;submittedBy?:string;submittedAt?:string};
// Company settings of the screen: which shifts are the "shift workers" of the comparison (none ticked = everybody), and the words that make a designation / department a tailor's.
// offDepartments / offCells: what is NOT head-counted (decided only here; nothing off = everything counted, as before settings existed). Counts already saved for an off department / cell are kept, just not asked or shown.
export type HeadConfig={shiftCodes:string[];tailorWords:string[];offDepartments:string[];offCells:(keyof Counts)[]};
export const defaultHeadConfig:HeadConfig={shiftCodes:[],tailorWords:['tailor','sewing','stitch'],offDepartments:[],offCells:[]};
export const cellOn=(cfg:HeadConfig,cell:keyof Counts)=>!cfg.offCells.includes(cell);
export const deptOn=(cfg:HeadConfig,department:string)=>!cfg.offDepartments.includes(department);
/** The categories that still have a cell asked (a category with both cells off is gone). */
export const categoriesOn=(format:HeadFormat,cfg:HeadConfig)=>categoriesOf(format).filter(c=>cellOn(cfg,c.m)||cellOn(cfg,c.f));

export const isDay=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const count=(v:unknown)=>{const n=Number(v);if(!Number.isInteger(n)||n<0||n>100000)throw new Error('Head counts must be whole numbers from 0 to 100000.');return n;};
/** Counts from user input; Agra keeps the tailor cells at 0. */
export function cleanCounts(input:unknown,format:HeadFormat):Counts{
 const o=(input&&typeof input==='object'?input:{}) as Record<string,unknown>,c={tm:count(o.tm??0),tf:count(o.tf??0),nm:count(o.nm??0),nf:count(o.nf??0)};
 return format==='agra'?{...c,tm:0,tf:0}:c;
}
export const totalOf=(c:Counts,cat:Category,cfg:HeadConfig=defaultHeadConfig)=>(cellOn(cfg,cat.m)?c[cat.m]:0)+(cellOn(cfg,cat.f)?c[cat.f]:0);
export function cleanConfig(input:unknown):HeadConfig{
 const o=(input&&typeof input==='object'?input:{}) as Record<string,unknown>,list=(v:unknown,n:number)=>Array.isArray(v)?[...new Set(v.map(x=>String(x).trim().slice(0,60)).filter(Boolean))].slice(0,n):[];
 const words=list(o.tailorWords,20).map(w=>w.toLowerCase());
 return {shiftCodes:list(o.shiftCodes,200),tailorWords:words.length?words:defaultHeadConfig.tailorWords,offDepartments:list(o.offDepartments,500).map(d=>d.slice(0,80)),offCells:(['tm','tf','nm','nf'] as const).filter(k=>Array.isArray(o.offCells)&&o.offCells.includes(k))};
}
export const sexOf=(v:string|undefined):'m'|'f'|''=>{const s=(v||'').trim().toLowerCase();return /^(f|female|woman|girl)/.test(s)?'f':/^(m|male|man|boy)/.test(s)?'m':'';};
export const isTailor=(designation:string,department:string,words:string[])=>{const t=`${designation||''} ${department||''}`.toLowerCase();return words.some(w=>w&&t.includes(w));};

export type Person={id:string;department:string;designation:string;sex:string;shiftCode:string};
export type PunchDay={day:number;machineIn?:string;machineOut?:string;manualIn?:string;manualOut?:string;punches?:unknown[]};
// "Came to work": the day carries a punch (machine, hand-entered or multi punch) - the same test Lay-Off uses.
export const cameToWork=(d?:PunchDay)=>!!d&&!!(d.machineIn||d.machineOut||d.manualIn||d.manualOut||(d.punches&&d.punches.length));
export const isShiftWorker=(p:Person,cfg:HeadConfig)=>!cfg.shiftCodes.length||cfg.shiftCodes.includes(p.shiftCode);

/** Punch head count of one day by department: shift workers who have a punch that day. People whose sex is not set are counted in `unknown`. */
export function punchCounts(people:Person[],days:Map<string,PunchDay[]>,date:string,cfg:HeadConfig,format:HeadFormat){
 const out=new Map<string,Counts>(),unknown=new Map<string,number>(),dayNo=Number(date.slice(8,10));
 for(const p of people){
  if(!isShiftWorker(p,cfg))continue;
  if(!cameToWork(days.get(p.id)?.find(d=>d.day===dayNo)))continue;
  const dep=p.department||'(no department)',c=out.get(dep)||zeroCounts(),s=sexOf(p.sex);
  if(!s){unknown.set(dep,(unknown.get(dep)||0)+1);out.set(dep,c);continue;}
  const tailor=format==='ranchi'&&isTailor(p.designation,p.department,cfg.tailorWords);
  c[(tailor?'t':'n')+s as keyof Counts]++;out.set(dep,c);
 }
 return {counts:out,unknown};
}

/** The manual head count of one date. A date saved in the current form is one record (department ''); dates saved when the entry was department-wise are shown as the sum of their departments (nothing is deleted). */
export function dayTotals(entries:HeadEntry[],date:string):{counts:Counts;status:'draft'|'submitted';legacy:boolean;exists:boolean}{
 const mine=entries.filter(e=>e.date===date),one=mine.find(e=>e.department==='');
 const status=mine.some(e=>e.status==='submitted')?'submitted' as const:'draft' as const;
 if(one)return {counts:one.counts,status,legacy:false,exists:true};
 const counts=zeroCounts();for(const e of mine)for(const k of ['tm','tf','nm','nf'] as const)counts[k]+=e.counts[k];
 return {counts,status,legacy:mine.length>0,exists:mine.length>0};
}
// null = that cell is switched off in the settings (blank in the table and the Excel); a total counts only the cells that are on.
export type Trio=[number|null,number|null,number];
export type CompareRow={date:string;category:string;manual:Trio;punch:Trio;diff:Trio;status:'submitted'|'draft'};
/** Manual vs punch, one row per date x category (the manual count has no department). Punch = the shift workers of the departments that are switched on. Only dates that have an entry; a draft date is marked. */
export function compareHeadCount(format:HeadFormat,entries:HeadEntry[],punch:Map<string,{counts:Map<string,Counts>}>,cfg:HeadConfig=defaultHeadConfig):CompareRow[]{
 const cats=categoriesOn(format,cfg),rows:CompareRow[]=[];
 for(const date of [...new Set(entries.map(e=>e.date))].sort()){
  const day=dayTotals(entries,date),p=zeroCounts();
  for(const [dep,c] of punch.get(date)?.counts||new Map<string,Counts>())if(deptOn(cfg,dep))for(const k of ['tm','tf','nm','nf'] as const)p[k]+=c[k];
  for(const cat of cats){
   const mOn=cellOn(cfg,cat.m),fOn=cellOn(cfg,cat.f),trio=(c:Counts):Trio=>[mOn?c[cat.m]:null,fOn?c[cat.f]:null,(mOn?c[cat.m]:0)+(fOn?c[cat.f]:0)];
   const man=trio(day.counts),pun=trio(p),d=(a:number|null,b:number|null)=>a===null||b===null?null:a-b;
   rows.push({date,category:cat.label,manual:man,punch:pun,diff:[d(man[0],pun[0]),d(man[1],pun[1]),man[2]-pun[2]],status:day.status});
  }
 }
 return rows;
}