// Deep activity log, browser side. Installed once when the program opens (app/payroll-app.tsx):
//  - every call to the program's own API carries the id of this browser tab (X-Tab-Id) and a new id of its own (X-Req-Id), so the server can tie a request, the records it changed and
//    everything one sitting did together;
//  - what is looked at (a record or a report is read), what is searched, which choice is made in a list box and which important button is pressed are reported as activity events.
// Passwords are never read; only the words of search boxes, the label and the text of a chosen option and the label of a button are sent.
import {logEvent} from './activity-client';

const rand=()=>Array.from(crypto.getRandomValues(new Uint8Array(8)),b=>b.toString(16).padStart(2,'0')).join('');
let tab='';
export function tabId(){if(tab)return tab;try{tab=sessionStorage.getItem('payroll-tab')||'';if(!tab){tab=rand();sessionStorage.setItem('payroll-tab',tab);}}catch{tab=tab||rand();}return tab;}

// reads that are "looking at" something: path -> the parameters worth keeping
const VIEWS:Record<string,{label:string;keys:string[]}>={
 '/api/records':{label:'employee attendance',keys:['employeeId','month']},
 '/api/salaries':{label:'salary',keys:['employeeId','month','id']},
 '/api/salary-slips':{label:'pay slip',keys:['employeeId','month']},
 '/api/salary-preview':{label:'salary preview',keys:['month']},
 '/api/salary-sheets':{label:'salary sheet',keys:['month','sheet','id','scope']},
 '/api/salary-check':{label:'salary check',keys:['month','employeeId']},
 '/api/register':{label:'attendance register',keys:['month']},
 '/api/time-office':{label:'time office',keys:['month','employeeId']},
 '/api/backup':{label:'saved data',keys:['view','month','employeeId']},
 '/api/masters':{label:'master table',keys:['table']},
 '/api/hr-reports':{label:'HR report',keys:['report','kind','from','to','month']},
 '/api/hr-documents':{label:'HR documents',keys:['id','employeeId']},
 '/api/rate-history':{label:'rate history',keys:['employeeId']},
};
const seen=new Map<string,number>();
const dedupe=(key:string,ms:number)=>{const now=Date.now(),t=seen.get(key)||0;if(now-t<ms)return true;seen.set(key,now);if(seen.size>400)for(const [k,v] of seen)if(now-v>ms)seen.delete(k);return false;};
const label=(node:unknown):string=>{ const el=node as HTMLElement|null;
 if(!el)return '';
 const direct=(el.getAttribute('aria-label')||el.getAttribute('title')||'').trim();if(direct)return direct.slice(0,60);
 const id=el.getAttribute('id');if(id){const l=document.querySelector(`label[for="${CSS.escape(id)}"]`);if(l?.textContent)return l.textContent.trim().slice(0,60);}
 const wrap=el.closest('label');if(wrap){const t=Array.from(wrap.childNodes).filter(n=>n.nodeType===3).map(n=>n.textContent||'').join(' ').trim();if(t)return t.slice(0,60);const first=(wrap.firstChild?.textContent||'').trim();if(first)return first.slice(0,60);}
 return ((el as HTMLInputElement).placeholder||el.getAttribute('name')||'').slice(0,60);
};

export function installTrail(){
 if(typeof window==='undefined'||(window as unknown as {__trail?:boolean}).__trail)return;
 (window as unknown as {__trail:boolean}).__trail=true;
 const tabHeader=tabId();
 // ---- every call to the own API carries the tab id and a request id
 const original=window.fetch.bind(window);
 window.fetch=(input:RequestInfo|URL,init?:RequestInit)=>{
  try{
   const raw=typeof input==='string'?input:input instanceof URL?input.href:input.url,url=new URL(raw,location.href);
   if(url.origin===location.origin&&url.pathname.startsWith('/api/')){
    const headers=new Headers(init?.headers||(typeof input!=='string'&&!(input instanceof URL)?input.headers:undefined));
    if(!headers.has('x-req-id'))headers.set('x-req-id',rand());headers.set('x-tab-id',tabHeader);
    const method=(init?.method||(typeof input!=='string'&&!(input instanceof URL)?input.method:'GET')||'GET').toUpperCase();
    const result=original(input as RequestInfo,{...init,headers});
    if(method==='GET'){const spec=VIEWS[url.pathname];
     if(spec){const detail:Record<string,string>={};for(const k of spec.keys){const v=url.searchParams.get(k);if(v)detail[k]=v;}
      // looking at something named by at least one parameter (a whole-company load without a record or a month is not "looking at" a record)
      if(Object.keys(detail).length&&!dedupe('view:'+url.pathname+'?'+JSON.stringify(detail),60000)){
       void result.then(r=>{if(r.ok)logEvent('view',`Looked at ${spec.label}${detail.month?' of '+detail.month:''}`,undefined,url.searchParams.get('dataset')||undefined,{...detail,path:url.pathname});}).catch(()=>undefined);}}}
    return result;
   }
  }catch{/* the tracking never stops a call */}
  return original(input as RequestInfo,init);
 };
 // ---- searches: the words typed into a search / find box, after a short pause
 const timers=new WeakMap<HTMLElement,number>();
 const isSearch=(el:HTMLInputElement)=>el.type!=='password'&&(el.type==='search'||/search|find|filter|खोज/i.test(`${el.placeholder} ${el.getAttribute('aria-label')||''} ${el.name} ${el.id}`));
 document.addEventListener('input',e=>{
  const el=e.target;if(!(el instanceof HTMLInputElement)||!isSearch(el))return;
  const old=timers.get(el);if(old)clearTimeout(old);
  timers.set(el,window.setTimeout(()=>{const v=el.value.trim();if(!v||dedupe('search:'+label(el)+v,3000))return;logEvent('search',`Searched "${v.slice(0,80)}"${label(el)?' in "'+label(el)+'"':''}`,undefined,undefined,{text:v.slice(0,200),field:label(el)});},1500));
 },true);
 // ---- choices made in list boxes (month, department, report, filters ...)
 let recent:number[]=[];
 document.addEventListener('change',e=>{
  const el=e.target;if(!(el instanceof HTMLSelectElement))return;
  const now=Date.now();recent=recent.filter(t=>now-t<60000);if(recent.length>40)return;
  const text=(el.selectedOptions[0]?.textContent||el.value||'').trim().slice(0,80),name=label(el);if(!text||dedupe('select:'+name+text,1500))return;
  recent.push(now);logEvent('click',`Chose "${text}"${name?' in "'+name+'"':''}`,undefined,undefined,{field:name,value:text});
 },true);
 // ---- the buttons that do something to the data or produce something
 const IMPORTANT=/\b(save|delete|remove|generate|print|export|excel|upload|download|prepare|process|update|import|apply|add|create|approve|reject|submit|restore|lock|unlock|send|mark|clear|reset|select all|new letter)\b/i;
 document.addEventListener('click',e=>{
  const b=(e.target as Element|null)?.closest?.('button,[role=button]') as HTMLElement|null;if(!b||b.closest('nav.app-sidebar')||b.closest('.rpt-toolbar'))return;
  const text=(b.getAttribute('aria-label')||b.textContent||'').replace(/\s+/g,' ').trim().slice(0,50);
  if(!text||!(IMPORTANT.test(text)||/is-primary|primary/.test(b.className))||dedupe('click:'+text,1200))return;
  logEvent('click',`Pressed "${text}"`,undefined,undefined,{button:text});
 },true);
}
