'use client';
import {searcher,employeeFields,SEARCH_HINT,type SearchHay,type SearchText} from '@/lib/smart-search';
import {TickChips,FoundActions,addTerms,matchTerms} from '../tick-chips';
import {layoffDays,type LayoffRule} from '@/lib/layoff-rules';
import {requestPunchRefresh} from '@/lib/punch-refresh';
import {sheetTemplates,computeSheet,type SheetDocument,type SheetCell} from '@/lib/salary-sheets';
import {SHEET_SLIP,bareCard} from '@/lib/sheet-slip';
import {blankMonth} from '@/lib/blank-month';
import {useMemo,useState,type ReactNode} from 'react';
import {useQueries,useQuery,useQueryClient} from '@tanstack/react-query';
import {ChevronLeft,ChevronRight} from 'lucide-react';
import {toast} from 'sonner';
import type {AttendanceMonth,Employee} from '@/lib/payroll';
import type {SalarySnapshot} from '@/lib/backup';
import {masterDef,trimCell,type MasterRow} from '@/lib/masters';
import {exportExcel,requestJson,type XlCell} from '@/lib/client-api';
import {rawPunchDays,type BioPunches,type BioSettings} from '@/lib/biometric';
import {employeePayMode,employeeSex,fyMonths,pickMonths,isLeft,type Extra} from '@/lib/report-utils';
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle} from '@/components/ui/dialog';
import {Button} from '@/components/ui/button';
import {ErrorMessage} from '../payroll-controls';
import {RangePresets,SmartDate,SmartMonth} from '../smart-date';
import {addMonths,defaultDate,defaultMonth,defaultRange,todayISO} from '@/lib/smart-dates';
import {Viewer,orderByOwner} from './report-viewer';
import type {SmartTable} from './smart-table';
import './reports.css';
import {DateRangePicker,DayRangePicker,MonthRangePicker} from '../date-range-picker';

export type FilterKey='company'|'subCompany'|'location'|'dhead'|'department'|'designation'|'category'|'salaryGrade'|'leaveGrade'|'shift';
export type Lists=Record<string,{code:string;name:string;values:MasterRow['values']}[]>;
// rawPunches (option need 'rawpunches'): the machines' own punches per employee and calendar day - the original software's machine table (up to rawPunchLast, the last day it has a punch of) together with the Biometric Attendance app; rawPunchNote says why there are none.
export type ReportContext={dataset:string;company:{name:string;address:string;values:MasterRow['values']};month:string;dayFrom:number;dayTo:number;from:string;to:string;date:string;printDate:string;employees:Employee[];extras:Record<string,Extra>;attendance:Map<string,AttendanceMonth>;salaries:Map<string,SalarySnapshot>;previous?:{month:string;attendance:Map<string,AttendanceMonth>;salaries:Map<string,SalarySnapshot>};sheets?:Map<string,{templateId:string;values:Record<string,SheetCell>}>;period:AttendanceMonth[];rows:MasterRow[];lists:Lists;rawPunches?:Map<string,Map<string,string[]>>;rawPunchLast?:string;rawPunchNote?:string;options:{groupByDept:boolean;otExtraSpace:boolean;salaryWithOt:boolean;advValue:string;addressPrint:string;choice:string;fields:Record<string,string>}};
// Extra controls of a report screen (Bank Name, Cheque No., Weekly / Fortnighty …); their values reach the report as ctx.options.fields[key].
// place: 'left' under the month / filters, 'middle' beside the Reports Selection. options may be built from the master lists.
export type ReportField={key:string;label:string;kind:'text'|'number'|'date'|'select'|'check'|'radio';place?:'left'|'middle';default?:string;options?:{value:string;label:string}[]|((lists:Lists)=>{value:string;label:string}[])};
// trees: one group-tree node per employee on the page (like the original viewer); tree: a single node for the page.
// find: extra text the Find box searches that is not shown in the tree (e.g. every name printed on a page).
// owners: the employees the page is printed for ("code · name"). A screen that prints several documents for each employee (Personal File forms) gives its pages owners and a file (the document's name):
// the viewer then lists each employee in the group tree with the documents under it, and the pages are ordered employee by employee.
export type ReportOwner={id:string;label:string};
// table: the page's table as data (tablePages sets it): the viewer's smart view shows it as a table that can be searched, sorted, filtered, grouped and exported.
export type ReportPage={key:string;tree?:string;trees?:string[];find?:string;file?:string;owners?:ReportOwner[];orientation:'portrait'|'landscape';node:ReactNode;table?:SmartTable;web?:ReactNode};
export type ReportOption={value:string;label:string;calcSalaries?:boolean;needs?:('attendance'|'salaries'|'period'|'rawpunches'|'previous'|'sheets')[];table?:string;build:(ctx:ReportContext)=>ReportPage[];excel?:(ctx:ReportContext)=>XlCell[][];action?:(ctx:ReportContext)=>Promise<void>;note?:string;withEmployees?:boolean;hidden?:boolean;sheetName?:string};
// attendanceSource: the report can use the original's separate muster register (default) or the daily attendance.
// confirm: a Yes / No question asked before Generate (the original's "Please Check Proper Address"); No stops.
// periodLabels: captions of the From / To boxes of a 'range' screen (the original's "Date Select" / "To Date").
// quick: (a 'date' screen) the Report tab gets a bar with the previous / next day, the date and the reports of the screen, so the day or the report can be changed without going back to the selection.
export type ReportConfig={quick?:boolean;attendanceSource?:boolean;period:'month'|'month-days'|'date'|'range'|'none';filters:FilterKey[];paymentMode?:boolean;resignMode?:boolean;sex?:boolean;withLeft?:boolean;otExtraSpace?:boolean;advSheet?:boolean;options:ReportOption[];columns?:number;defaultPaymentMode?:string;extraButtons?:{label:string;option:string}[];choices?:{label:string;values:{value:string;label:string}[]};note?:string;fields?:ReportField[];confirm?:string;periodLabels?:{from:string;to:string};noAddress?:boolean;noSort?:boolean;noPrintDate?:boolean;multi?:boolean};

const filterDefs:Record<FilterKey,{label:string;table:string;by:'name'|'code';get:(e:Employee,x?:Extra)=>string}>={
 company:{label:'Company Name',table:'tbcmp',by:'code',get:()=>''},subCompany:{label:'Sub Company Name',table:'tbsubcmp',by:'name',get:e=>e.subCompany},location:{label:'Location Name',table:'tblocation',by:'name',get:e=>e.location},
 dhead:{label:'Department Head Name',table:'tbdephead',by:'code',get:(e,x)=>x?.dhead||''},department:{label:'Department Name',table:'tbdep',by:'name',get:e=>e.department},designation:{label:'Designation Name',table:'tbdes',by:'name',get:e=>e.designation},
 category:{label:'Category Name',table:'tbcat',by:'code',get:(e,x)=>x?.cat||''},salaryGrade:{label:'Salary Grade Name',table:'tbsalg',by:'code',get:(e,x)=>x?.salg||''},leaveGrade:{label:'Leave Grade',table:'tblvgrade',by:'code',get:(e,x)=>x?.lvg||''},shift:{label:'Shift Name',table:'tbshift',by:'code',get:(e,x)=>x?.sft||''},
};
const listTables=['tbcmp','tbsubcmp','tblocation','tbdephead','tbdep','tbdes','tbcat','tbsalg','tblvgrade','tbshift','tbbank','tbpfmast','tbesimast','tbempsal'];
const numeric=(a:string,b:string)=>a.localeCompare(b,undefined,{numeric:true});
const shiftDay=(date:string,by:number)=>{const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+by);return d.toISOString().slice(0,10);};

function combineLists(results:{data?:{rows:MasterRow[]}}[]):Lists{const out:Lists={};listTables.forEach((table,k)=>{const def=masterDef(table)!;out[table]=(results[k]?.data?.rows||[]).map(r=>({code:trimCell(r.values[def.key[0]]),name:def.nameCol?trimCell(r.values[def.nameCol]):'',values:r.values})).sort((a,b)=>numeric(a.code,b.code));});return out;}
// pending: Generate and the extra buttons wait for the lists, since reports read them (e.g. Employee salary settings) when built.
const combineAll=(results:{data?:{rows:MasterRow[]};isPending:boolean}[])=>({lists:combineLists(results),pending:results.some(q=>q.isPending)});
function useLists(dataset:string){
 return useQueries({queries:listTables.map(table=>({queryKey:['masters',dataset,table],queryFn:({signal}:{signal:AbortSignal})=>requestJson<{rows:MasterRow[]}>('/api/masters?'+new URLSearchParams({dataset,table}),{signal}),refetchOnWindowFocus:false})),combine:combineAll});
}

function FilterPicker({label,options,selected,onChange}:{label:string;options:{code:string;name:string}[];selected:string[];onChange:(v:string[])=>void}){
 const [open,setOpen]=useState(false);const [draft,setDraft]=useState<string[]>([]);
 const names=options.filter(o=>selected.includes(o.code)).map(o=>o.name||o.code);
 return <div className="rpt-filter"><div className="rpt-filter-box" title={names.join(', ')}><b>{label}</b>{names.length>0&&<span>{names.join(', ')}</span>}</div><button type="button" className="rpt-dots" aria-label={'Choose '+label} onClick={()=>{setDraft(selected);setOpen(true);}}>....</button>
  <Dialog open={open} onOpenChange={setOpen}><DialogContent className="rpt-dialog"><DialogHeader><DialogTitle>{label}</DialogTitle><DialogDescription>Tick the entries to include. Leave all unticked for every entry.</DialogDescription></DialogHeader>
   <div className="rpt-dialog-actions"><Button variant="outline" size="sm" onClick={()=>setDraft(options.map(o=>o.code))}>Select all</Button><Button variant="outline" size="sm" onClick={()=>setDraft([])}>Clear</Button></div>
   <div className="rpt-check-list">{options.map(o=><label key={o.code}><input type="checkbox" checked={draft.includes(o.code)} onChange={e=>setDraft(d=>e.target.checked?[...d,o.code]:d.filter(x=>x!==o.code))}/>{o.code} · {o.name||'—'}</label>)}{!options.length&&<p className="subtle">No entries.</p>}</div>
   <div className="rpt-dialog-actions"><Button onClick={()=>{onChange(draft);setOpen(false);}}>OK</Button><Button variant="outline" onClick={()=>setOpen(false)}>Cancel</Button></div></DialogContent></Dialog></div>;
}

export function ReportForm({dataset,employees,title,config,companyName,onClose}:{dataset:string;employees:Employee[];title:string;config:ReportConfig;companyName:string;onClose:()=>void}){
 const client=useQueryClient();const {lists,pending:listsPending}=useLists(dataset);
 const extrasQuery=useQuery({queryKey:['employee-extras',dataset],queryFn:({signal})=>requestJson<{extras:Record<string,Extra>}>('/api/employee-extras?'+new URLSearchParams({dataset}),{signal}),refetchOnWindowFocus:false,staleTime:600000});
 const extras=useMemo(()=>extrasQuery.data?.extras||{},[extrasQuery.data]);
 const [tab,setTab]=useState<'sel'|'rep'>('sel');const [gen,setGen]=useState(0);const [month,setMonth]=useState(()=>defaultMonth(dataset));const [dayFrom,setDayFrom]=useState(1);const [dayTo,setDayTo]=useState(31);
 const [from,setFrom]=useState(()=>defaultRange(dataset).from);const [to,setTo]=useState(()=>defaultRange(dataset).to);const [date,setDate]=useState(()=>defaultDate(dataset));
 const [filters,setFilters]=useState<Partial<Record<FilterKey,string[]>>>({});const [sex,setSex]=useState('all');const [sortOn,setSortOn]=useState('paycode');const [withLeft,setWithLeft]=useState(true);const [groupByDept,setGroupByDept]=useState(false);const [otExtra,setOtExtra]=useState(false);
 const [addressPrint,setAddressPrint]=useState('main');const [printDate,setPrintDate]=useState(()=>todayISO());const [printDateShow,setPrintDateShow]=useState(true);
 const [payMode,setPayMode]=useState(config.defaultPaymentMode||'all');const [resignMode,setResignMode]=useState('all');const [option,setOption]=useState(config.options[0].value);const [picked,setPicked]=useState<string[]>([config.options[0].value]);const [salaryWithOt,setSalaryWithOt]=useState(false);const [adv,setAdv]=useState('50');const [choice,setChoice]=useState(config.choices?.values[0]?.value||'');
 const [fieldValues,setFieldValues]=useState<Record<string,string>>(()=>Object.fromEntries((config.fields||[]).map(f=>[f.key,f.default??''])));const [asking,setAsking]=useState<string|null>(null);
 // The original's muster register exists only for the months it processed; a month without one (a running month) is reported from the Time Updation attendance by itself, unless the register is chosen by hand.
 const [attPick,setAttPick]=useState<'auto'|'register'|'daily'>('auto');const registerWanted=!!config.attendanceSource&&attPick!=='daily';
 const register=useQuery({queryKey:['register',dataset,month],queryFn:({signal})=>requestJson<{attendance:AttendanceMonth[];available:boolean}>('/api/register?'+new URLSearchParams({dataset,month}),{signal}),enabled:registerWanted,refetchOnWindowFocus:false,staleTime:60000});const useRegister=registerWanted&&(attPick==='register'||!!register.data?.attendance.length);const attSource=useRegister?'register':'daily';
 const registerIds=useMemo(()=>useRegister?new Set((register.data?.attendance||[]).map(a=>a.employeeId)):null,[useRegister,register.data]);
 const [allChecked,setAllChecked]=useState(true);const [exceptions,setExceptions]=useState<Set<string>>(new Set());const [search,setSearch]=useState('');
 const [pages,setPages]=useState<ReportPage[]>([]);const [ctx,setCtx]=useState<ReportContext|null>(null);const [busy,setBusy]=useState(false);const [wait,setWait]=useState('');const [error,setError]=useState('');const [limit,setLimit]=useState(200);
 const selectedOption=config.options.find(o=>o.value===option)||config.options[0];
 const base=useMemo(()=>{
  let list=employees.filter(e=>{if(registerIds&&!registerIds.has(e.id))return false;const x=extras[String(e.sourceKey||e.id)];
   for(const [key,values] of Object.entries(filters) as [FilterKey,string[]][]){if(!values?.length||key==='company')continue;const f=filterDefs[key];const v=trimCell(f.get(e,x));
    if(f.by==='code'?!values.includes(v):!values.some(code=>(lists[f.table]||[]).find(o=>o.code===code)?.name.toLowerCase()===v.toLowerCase()))return false;}
   if(config.sex&&sex!=='all'&&employeeSex(e,x)!==sex)return false;
   const left=isLeft(e,x);if(config.withLeft&&!withLeft&&left)return false;if(config.resignMode&&(resignMode==='without'&&left||resignMode==='only'&&!left))return false;
   if(config.paymentMode&&payMode!=='all'&&employeePayMode(e,x)!==payMode)return false;return true;});
  const key=(e:Employee)=>sortOn==='card'?e.cardNo||e.paycode:sortOn==='name'?e.name:e.paycode;
  list=[...list].sort((a,b)=>(groupByDept?a.department.localeCompare(b.department):0)||(sortOn==='name'?key(a).localeCompare(key(b)):key(a)<key(b)?-1:key(a)>key(b)?1:0));return list;
 },[employees,extras,filters,lists,sex,withLeft,resignMode,payMode,sortOn,groupByDept,config,registerIds]);
 const isChecked=(id:string)=>allChecked?!exceptions.has(id):exceptions.has(id);
 const shown=useMemo(()=>{if(!search.trim())return base;const test=searcher(search);return base.filter(e=>test([e.name,e.paycode,e.cardNo,e.department,e.location],employeeFields(e)));},[base,search]);
 // Enter in the find box: exactly the listed employees are ticked, every other one is un-ticked (not "all").
 const [terms,setTerms]=useState<string[]>([]);
 const empHay=(e:Employee):[SearchHay,Record<string,SearchText>|undefined]=>[[e.name,e.paycode,e.cardNo,e.department,e.location],employeeFields(e)];
 function tickTerms(next:string[]){setTerms(next);const hit=matchTerms(next,base,empHay);setAllChecked(false);setExceptions(new Set(hit.map(e=>e.id)));}
 const searcherFinds=(q:string,list:Employee[])=>{const test=searcher(q);return list.some(e=>test([e.name,e.paycode,e.cardNo,e.department,e.location],employeeFields(e)));};
 function enterList(){const next=addTerms(terms,search);if(next.length===terms.length)return;tickTerms(next);setSearch('');}
 function toggle(id:string){setExceptions(prev=>{const next=new Set(prev);if(next.has(id))next.delete(id);else next.add(id);return next;});}
 async function generate(optionValue=option,dateOverride?:string){
  const day=dateOverride??date;
  // A multi screen (Personal File forms) prints every ticked report one after the other.
  const multiRun=!!config.multi&&optionValue===option;
  const opts=multiRun?config.options.filter(o=>picked.includes(o.value)):[config.options.find(o=>o.value===optionValue)||selectedOption];
  const opt=opts[0];setBusy(true);setError('');
  try{
   if(!opt)throw new Error('Tick at least one report in Reports Selection.');
   const chosen=base.filter(e=>isChecked(e.id));if(opts.some(o=>o.withEmployees!==false)&&!chosen.length&&!opts.some(o=>o.table))throw new Error('Tick at least one employee.');
   if(config.period==='range'&&from>to)throw new Error('From date must be on or before To date.');
   // the newest machine punches are worked into the attendance before any attendance / punch report is built (no manual fetch needed)
   if(opts.some(o=>o.needs?.some(x=>x==='attendance'||x==='rawpunches'||x==='period'))){setWait('Taking the newest machine punches …');await requestPunchRefresh(dataset);client.invalidateQueries({queryKey:['report','attendance']});}
   // A Month + Day From / To screen reports that day range of the month (its day-wise options read ctx.period / ctx.from / ctx.to).
   const pad2=(n:number)=>String(n).padStart(2,'0');const lastDay=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),0)).getUTCDate();
   const rangeFrom=config.period==='month-days'?`${month}-${pad2(Math.max(1,dayFrom))}`:from,rangeTo=config.period==='month-days'?`${month}-${pad2(Math.min(dayTo,lastDay))}`:to;
   const run=async(opt:ReportOption)=>{const needs=new Set(opt.needs||[]);const fetch=<T,>(key:unknown[],url:string)=>client.fetchQuery({queryKey:key,queryFn:({signal})=>requestJson<T>(url,{signal}),staleTime:30000});
   const monthOf=config.period==='date'?day.slice(0,7):month;
   let [att,sal,rows]=await Promise.all([
    needs.has('attendance')?(useRegister?fetch<{attendance:AttendanceMonth[]}>(['register',dataset,monthOf],'/api/register?'+new URLSearchParams({month:monthOf,dataset})):fetch<{attendance:AttendanceMonth[]}>(['report','attendance',dataset,monthOf],'/api/records?'+new URLSearchParams({month:monthOf,dataset,punches:'1'}))):null,
    needs.has('salaries')?fetch<{salaries:SalarySnapshot[]}>(['backup','salaries',dataset,monthOf],'/api/backup?'+new URLSearchParams({view:'salaries',dataset,month:monthOf})):null,
    opt.table?fetch<{rows:MasterRow[]}>(['masters',dataset,opt.table],'/api/masters?'+new URLSearchParams({dataset,table:opt.table})):null]);
   // Pay slips of a month whose salary is not processed yet: the salary is calculated from the attendance (not saved), saved salaries win.
   if(opt.calcSalaries&&sal&&dataset!=='manual'){const calculated=await fetch<{salaries:SalarySnapshot[]}>(['salary-preview',dataset,monthOf],'/api/salary-preview?'+new URLSearchParams({dataset,month:monthOf}));const have=new Set(sal.salaries.map(s=>s.employeeId));sal={salaries:[...sal.salaries,...calculated.salaries.filter(s=>!have.has(s.employeeId))]};}
   // Last month's attendance and salaries (the Ranchi 5-day settlement): the saved salaries, and for employees without one the salary calculated from the attendance.
   let previous:ReportContext['previous'];
   if(needs.has('previous')){const pm=(()=>{const [y,m]=monthOf.split('-').map(Number);return new Date(Date.UTC(y,m-2,1)).toISOString().slice(0,7);})();
    const [pa,ps]=await Promise.all([fetch<{attendance:AttendanceMonth[]}>(['report','attendance',dataset,pm],'/api/records?'+new URLSearchParams({month:pm,dataset,punches:'1'})),fetch<{salaries:SalarySnapshot[]}>(['backup','salaries',dataset,pm],'/api/backup?'+new URLSearchParams({view:'salaries',dataset,month:pm}))]);
    let psal=ps.salaries;if(opt.calcSalaries&&dataset!=='manual'){const c=await fetch<{salaries:SalarySnapshot[]}>(['salary-preview',dataset,pm],'/api/salary-preview?'+new URLSearchParams({dataset,month:pm}));const have=new Set(psal.map(s=>s.employeeId));psal=[...psal,...c.salaries.filter(s=>!have.has(s.employeeId))];}
    previous={month:pm,attendance:new Map(pa.attendance.map(a=>[a.employeeId,a])),salaries:new Map(psal.map(s=>[s.employeeId,s]))};}
   // The Monthly Salary Sheets of the month, worked out (the pay slip of the sheet takes its figures from them).
   let sheets:ReportContext['sheets'];
   if(needs.has('sheets')){const r=await fetch<{documents:Record<string,SheetDocument>}>(['salary-sheets-slip',dataset,monthOf],'/api/salary-sheets?'+new URLSearchParams({dataset,month:monthOf,source:'application',scope:'format'}));
    const map=new Map<string,{templateId:string;values:Record<string,SheetCell>}>();
    for(const t of sheetTemplates){if(!SHEET_SLIP[t.id])continue;const doc=r.documents[t.id];if(!doc?.rows.length)continue;for(const row of computeSheet(t,doc,r.documents)){const key=bareCard(row.input.card);if(!map.has(key))map.set(key,{templateId:t.id,values:row.values});}}
    sheets=map;}
   let period:AttendanceMonth[]=[];
   if(needs.has('period')){const months:string[]=[];for(let d=new Date(rangeFrom.slice(0,7)+'-01T00:00:00Z');d.toISOString().slice(0,7)<=rangeTo.slice(0,7)&&months.length<15;d.setUTCMonth(d.getUTCMonth()+1))months.push(d.toISOString().slice(0,7));
    const all=await Promise.all(months.map(m=>fetch<{attendance:AttendanceMonth[]}>(['report','attendance',dataset,m],'/api/records?'+new URLSearchParams({month:m,dataset,punches:'1'}))));period=all.flatMap(a=>a.attendance);}
   // Multi Punch Report: the punches as the machines recorded them (the days Punch From / Punch To ask for, else the whole month).
   let rawPunches:ReportContext['rawPunches'],rawPunchLast:string|undefined,rawPunchNote='';
   if(needs.has('rawpunches')){const inMonth=(v:string|undefined)=>v&&v.slice(0,7)===monthOf?v:'';const monthLast=new Date(Date.UTC(Number(monthOf.slice(0,4)),Number(monthOf.slice(5,7)),0)).getUTCDate();
    const rf=inMonth(fieldValues.mpFrom)||`${monthOf}-01`,rt=inMonth(fieldValues.mpTo)||`${monthOf}-${pad2(monthLast)}`;
    // Every punch of a day from the original software's own machine table (the imported database, up to the last day it holds) and from the Biometric Attendance app (what is newer), each minute once.
    const merged:NonNullable<ReportContext['rawPunches']>=new Map();
    const add=(id:string,date:string,times:string[])=>{let days=merged.get(id);if(!days)merged.set(id,days=new Map());days.set(date,[...new Set([...(days.get(date)||[]),...times])].sort());};
    // A server reads the original's machine table once, which takes about a minute: it answers `pending` meanwhile and the screen asks again.
    const archive=(async()=>{for(let i=0;i<150;i++){const r=await requestJson<{available:boolean;pending?:boolean;last:string;punches:Record<string,Record<string,string[]>>}>('/api/raw-punches?'+new URLSearchParams({dataset,month:monthOf}));if(!r.pending)return r;setWait('Reading the original software\'s machine punches for the first time – this takes about a minute …');await new Promise(done=>setTimeout(done,4000));}throw new Error('the original software\'s machine punches are still being prepared');})();
    const live=rf<=rt?Promise.all([requestJson<BioSettings>('/api/biometric?'+new URLSearchParams({dataset,view:'settings'})),requestJson<BioPunches>('/api/biometric?'+new URLSearchParams({dataset,view:'punches',from:rf,to:rt}))]):Promise.resolve(null);
    const [fromOriginal,fromApp]=await Promise.allSettled([archive,live]);
    if(fromOriginal.status==='fulfilled'&&fromOriginal.value.available){rawPunchLast=fromOriginal.value.last;for(const [id,days] of Object.entries(fromOriginal.value.punches))for(const [date,times] of Object.entries(days))add(id,date,times);}
    if(fromApp.status==='fulfilled'&&fromApp.value)for(const [id,days] of rawPunchDays(employees,fromApp.value[0].map,fromApp.value[1],rf,rt))for(const [date,times] of days)add(id,date,times);
    if(merged.size)rawPunches=merged;
    // Nothing from either: say why (the first reading of the original's machine table takes about a minute and may run into the server's time limit - the next try is quick).
    else rawPunchNote=fromApp.status==='rejected'?(fromApp.reason as Error).message:fromOriginal.status==='rejected'?'the original software\'s machine punches are being prepared for the first time, try again in a minute':'there is no punch of these days yet – download the machines in Biometric Machine Setup';}
   // employees without any record of the month are printed absent / weekly off like the original (not for the original's separate muster register)
   const layoffRules=att&&!useRegister?await fetch<{rules:LayoffRule[]}>(['layoff-rules',dataset],'/api/layoff-rules?'+new URLSearchParams({dataset})).then(r=>r.rules).catch(()=>[] as LayoffRule[]):[] as LayoffRule[];
   const attendanceWithBlanks=new Map((att?.attendance||[]).map(a=>[a.employeeId,a]));
   if(att&&!useRegister)for(const e of chosen)if(!attendanceWithBlanks.has(e.id))attendanceWithBlanks.set(e.id,blankMonth(e,monthOf,Number(extras[String(e.sourceKey||e.id)]?.wkOff||0),layoffDays(layoffRules,e.department||'',monthOf)));
   const cmp=lists.tbcmp?.[0];const loc=(filters.location||[]).length===1?lists.tblocation?.find(l=>l.code===filters.location![0]):undefined;
   const address=addressPrint==='none'?'':addressPrint==='location'&&loc?trimCell(loc.values.loc_add1):[trimCell(cmp?.values.cmp_add1),trimCell(cmp?.values.cmp_add2)].filter(Boolean).join(', ');
   const context:ReportContext={dataset,company:{name:trimCell(cmp?.values.cmp_name)||companyName,address,values:cmp?.values||{}},month:monthOf,dayFrom,dayTo,from:rangeFrom,to:rangeTo,date:day,printDate:printDateShow&&!config.noPrintDate?printDate:'',employees:chosen,extras,
    attendance:attendanceWithBlanks,salaries:new Map((sal?.salaries||[]).map(s=>[s.employeeId,s])),previous,sheets,period,rows:rows?.rows||[],lists,rawPunches,rawPunchLast,rawPunchNote,options:{groupByDept,otExtraSpace:otExtra,salaryWithOt,advValue:adv,addressPrint,choice,fields:fieldValues}};return context;};
   const built:{o:ReportOption;context:ReportContext}[]=[];for(const o of opts)built.push({o,context:await run(o)});
   if(opt.action){await opt.action(built[0].context);return;}
   for(const {o,context} of built)if(o.needs?.includes('rawpunches')&&context.rawPunchNote)toast.warning(`The machine punches could not be read (${context.rawPunchNote}) – the punches saved in Time Updation are printed instead.`);
   // Personal File forms: every page knows its document (file) and its employee; the pages go employee by employee, each employee's documents together.
   const made=built.flatMap(({o,context})=>o.build(context).map(p=>{const q=built.length>1?{...p,key:o.value+':'+p.key}:p;return config.multi?{...q,file:o.label}:q;}));
   setCtx(built[0].context);setPages(config.multi?orderByOwner(made):made);setOption(opt.value);if(dateOverride)setDate(dateOverride);if(tab==='sel')setGen(g=>g+1);setTab('rep');
  }catch(e){setError((e as Error).message);}finally{setBusy(false);setWait('');}
 }
 async function excel(){if(!ctx||!selectedOption.excel)return;await exportExcel(`${title.replace(/[^A-Za-z0-9]+/g,'_')}_${ctx.month}.xlsx`,[{name:(selectedOption.sheetName||selectedOption.label).slice(0,31),rows:selectedOption.excel(ctx)}]);toast.success('Excel file created');}
 const pickMonth=(value:string)=>{setMonth(value);setDayTo(new Date(Date.UTC(Number(value.slice(0,4)),Number(value.slice(5,7)),0)).getUTCDate());};
 const monthDaysCount=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),0)).getUTCDate();
 // Generate (and the extra buttons) ask the screen's question first when it has one.
 const start=(optionValue=option)=>{if(config.confirm)setAsking(optionValue);else void generate(optionValue);};
 const fieldControl=(f:ReportField)=>{const v=fieldValues[f.key]??'';const set=(x:string)=>setFieldValues(p=>({...p,[f.key]:x}));const opts=typeof f.options==='function'?f.options(lists):f.options||[];
  if(f.kind==='check')return <label key={f.key} className="rpt-inline-field"><input type="checkbox" checked={v==='1'} onChange={e=>set(e.target.checked?'1':'0')}/>{f.label}</label>;
  if(f.kind==='radio')return <fieldset key={f.key} className="rpt-field-radios"><legend>{f.label}</legend>{opts.map(o=><label key={o.value}><input type="radio" name={'fld'+title+f.key} checked={v===o.value} onChange={()=>set(o.value)}/>{o.label}</label>)}</fieldset>;
  return <label key={f.key} className="rpt-row"><b>{f.label}</b>{f.kind==='select'?<select value={v} onChange={e=>set(e.target.value)}>{opts.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>:f.kind==='date'?<SmartDate value={v} onChange={set}/>:<input type={f.kind==='number'?'number':'text'} value={v} onChange={e=>set(e.target.value)}/>}</label>;};
 // Two date fields that are a from / to pair (Punch From + Punch To, From + To) are one calendar.
 const rangeLabel=(from:string)=>from.replace(/\s*from$/i,'').replace(/^date select$/i,'Period').trim()||'Period';
 const pairedFields=(fields:ReportField[])=>{const out:{field:ReportField;pair?:[ReportField,ReportField]}[]=[];
  for(let i=0;i<fields.length;i++){const a=fields[i],b=fields[i+1];const dates=a.kind==='date'&&b?.kind==='date'&&/from$/i.test(a.key)&&a.key.slice(0,-4).toLowerCase()===b.key.slice(0,-2).toLowerCase()&&/to$/i.test(b.key);
   const months=a.kind==='select'&&b?.kind==='select'&&/^from/i.test(a.key)&&/^to/i.test(b.key)&&a.key.slice(4).toLowerCase()===b.key.slice(2).toLowerCase()&&/month$/i.test(a.key);
   if(dates||months){out.push({field:a,pair:[a,b]});i++;}else out.push({field:a});}
  return out;};
 const pairControl=(a:ReportField,b:ReportField)=>{const set=(k:string,v:string)=>setFieldValues(p=>({...p,[k]:v}));
  // Punch From / To are days of the month of the report date (empty = the whole month)
  const bound=config.period==='date'&&/^mp/i.test(a.key)?date.slice(0,7):undefined;
  if(a.kind==='select'){const opts=(typeof a.options==='function'?a.options(lists):a.options||[]).map(o=>o.value).filter(Boolean).sort();
   return <div key={a.key} className="rpt-row"><b>Months</b><MonthRangePicker min={opts[0]} max={opts[opts.length-1]} from={fieldValues[a.key]??''} to={fieldValues[b.key]??''} onChange={(x,y)=>{set(a.key,x);set(b.key,y);}}/></div>;}
  return <div key={a.key} className="rpt-row"><b>{rangeLabel(a.label)} Range</b><DateRangePicker month={bound} allowEmpty={a.default===''} emptyText={bound?'Whole month':'Any date'} from={fieldValues[a.key]??''} to={fieldValues[b.key]??''} onChange={(x,y)=>{set(a.key,x);set(b.key,y);}}/></div>;};
 const leftFields=(config.fields||[]).filter(f=>(f.place||'left')==='left'),middleFields=(config.fields||[]).filter(f=>f.place==='middle');
 return <div className="rpt-window">
  <div className="rpt-tabs no-print"><button type="button" className={tab==='sel'?'is-active':''} onClick={()=>setTab('sel')}>Selecion</button><button type="button" className={tab==='rep'?'is-active':''} disabled={!ctx} onClick={()=>setTab('rep')}>Report</button><span className="rpt-title">{title}</span></div>
  {tab==='sel'&&<div className="rpt-selection">
   <div className="rpt-left">
    {(config.period==='month'||config.period==='month-days')&&<div className="rpt-row"><b>Month Name</b><span className="sd"><button type="button" className="sd-b" title="Previous month" aria-label="Previous month" onClick={()=>pickMonth(addMonths(month,-1))}><ChevronLeft size={13}/></button><select aria-label="Month Name" value={month} onChange={e=>pickMonth(e.target.value)}>{pickMonths.map(m=><option key={m.value} value={m.value}>{m.label}</option>)}</select><button type="button" className="sd-b" title="Next month" aria-label="Next month" onClick={()=>pickMonth(addMonths(month,1))}><ChevronRight size={13}/></button><button type="button" className="sd-t" disabled={month===defaultMonth(dataset)} onClick={()=>pickMonth(defaultMonth(dataset))}>This month</button></span></div>}
    {config.period==='month-days'&&<div className="rpt-row"><b>Days</b><DayRangePicker month={month} from={dayFrom} to={Math.min(dayTo,monthDaysCount)} onChange={(a,b)=>{setDayFrom(a);setDayTo(b);}}/></div>}
    {config.period==='date'&&<div className="rpt-row"><b>Date</b><SmartDate aria-label="Date" value={date} onChange={setDate}/></div>}
    {config.period==='range'&&<div className="rpt-row"><b>{rangeLabel(config.periodLabels?.from||'From')}</b><DateRangePicker from={from} to={to} onChange={(a,b)=>{setFrom(a);setTo(b);}}/></div>}
    {pairedFields(leftFields).map(x=>x.pair?pairControl(x.pair[0],x.pair[1]):fieldControl(x.field))}
    {config.filters.map(key=>{const f=filterDefs[key];return key==='company'?<div key={key} className="rpt-filter"><div className="rpt-filter-box"><b>{f.label}</b><span>{companyName}</span></div><span className="rpt-dots is-static">....</span></div>:<FilterPicker key={key} label={f.label} options={lists[f.table]||[]} selected={filters[key]||[]} onChange={v=>setFilters(p=>({...p,[key]:v}))}/>;})}
    {config.attendanceSource&&<label className="rpt-row"><b>Attendance</b><select value={attSource} onChange={e=>setAttPick(e.target.value as 'register'|'daily')}><option value="register">Muster register (original)</option><option value="daily">Time Updation attendance</option></select></label>}
    {attPick==='register'&&register.data&&!register.data.attendance.length&&<p className="rpt-note">The original software has no muster register for {fyMonths.find(m=>m.value===month)?.label||month}. Choose “Time Updation attendance” to print this month from the daily attendance.</p>}
    {config.sex&&<label className="rpt-row"><b>Sex Selection</b><select value={sex} onChange={e=>setSex(e.target.value)}><option value="all">All</option><option value="Male">Male</option><option value="Female">Female</option></select></label>}
    <div className="rpt-sort">{!config.noSort&&<fieldset><legend>Sort On</legend>{[['paycode','Paycode'],['card','Card No.'],['name','Employee Name']].map(([v,l])=><label key={v}><input type="radio" name={'sort'+title} checked={sortOn===v} onChange={()=>setSortOn(v)}/>{l}</label>)}</fieldset>}
     <div>{config.withLeft&&<label><input type="checkbox" checked={withLeft} onChange={e=>setWithLeft(e.target.checked)}/>With Left Employee</label>}<label><input type="checkbox" checked={groupByDept} onChange={e=>setGroupByDept(e.target.checked)}/>Group By Department</label>{config.otExtraSpace&&<label><input type="checkbox" checked={otExtra} onChange={e=>setOtExtra(e.target.checked)}/>Ot Extra Space</label>}</div></div>
    {!config.noAddress&&<label className="rpt-row"><b>Address Print</b><select value={addressPrint} onChange={e=>setAddressPrint(e.target.value)}><option value="main">Main Company Address</option><option value="location">Location Address</option><option value="none">No Address</option></select></label>}
    {!config.noPrintDate&&<div className="rpt-row"><b>Print Date</b><SmartDate aria-label="Print Date" value={printDate} onChange={setPrintDate}/><label><input type="checkbox" checked={printDateShow} onChange={e=>setPrintDateShow(e.target.checked)}/>Print Date Show</label></div>}
    {(config.paymentMode||config.resignMode)&&<div className="rpt-modes">{config.paymentMode&&<fieldset><legend>Payment Mode</legend>{[['all','All'],['Bank','Bank'],['Cheque','Cheque'],['Cash','Cash']].map(([v,l])=><label key={v}><input type="radio" name={'pm'+title} checked={payMode===v} onChange={()=>setPayMode(v)}/>{l}</label>)}</fieldset>}
     {config.resignMode&&<fieldset><legend>Resign Mode</legend>{[['all','All'],['without','Without Resign'],['only','Only Resign']].map(([v,l])=><label key={v}><input type="radio" name={'rm'+title} checked={resignMode===v} onChange={()=>setResignMode(v)}/>{l}</label>)}</fieldset>}</div>}
   </div>
   <div className="rpt-middle">
    <div className="rpt-top">
     <fieldset className="rpt-options" style={{columnCount:config.columns||1}}><legend>Reports Selection</legend>{config.multi&&<div style={{columnSpan:'all',display:'flex',alignItems:'center',gap:8,marginBottom:8}}><button type="button" style={{width:'auto',padding:'3px 10px',border:'1px solid #9aa9b8',borderRadius:4,background:'#f4f7fa',fontSize:13}} onClick={()=>{const all=config.options.filter(o=>!o.hidden).map(o=>o.value);setPicked(all);setOption(all[0]);}}>Select all</button><button type="button" style={{width:'auto',padding:'3px 10px',border:'1px solid #9aa9b8',borderRadius:4,background:'#f4f7fa',fontSize:13}} onClick={()=>setPicked([])}>Clear</button><span className="subtle">{picked.length} selected</span></div>}{config.options.filter(o=>!o.hidden).map(o=><label key={o.value}>{config.multi?<input type="checkbox" checked={picked.includes(o.value)} onChange={e=>{const next=e.target.checked?config.options.map(x=>x.value).filter(v=>v===o.value||picked.includes(v)):picked.filter(v=>v!==o.value);setPicked(next);if(next[0])setOption(next[0]);}}/>:<input type="radio" name={'opt'+title} checked={option===o.value} onChange={()=>setOption(o.value)}/>}{o.label}{o.value==='ot'&&<span className="rpt-inline"><input type="checkbox" checked={salaryWithOt} onChange={e=>setSalaryWithOt(e.target.checked)}/>Salary</span>}{o.value==='advance'&&config.advSheet&&<input className="rpt-small" aria-label="Advance sheet value" value={adv} onChange={e=>setAdv(e.target.value)}/>}</label>)}</fieldset>
     {config.choices&&<label className="rpt-row"><b>{config.choices.label}</b><select value={choice} onChange={e=>setChoice(e.target.value)}>{config.choices.values.map(v=><option key={v.value} value={v.value}>{v.label}</option>)}</select></label>}
     {middleFields.length>0&&<div className="rpt-middle-fields">{pairedFields(middleFields).map(x=>x.pair?pairControl(x.pair[0],x.pair[1]):fieldControl(x.field))}</div>}
     {busy&&wait&&<p className="rpt-note">{wait}</p>}
     <div className="rpt-buttons"><button type="button" className="rpt-generate" disabled={busy||extrasQuery.isPending||listsPending} onClick={()=>start()}>{busy?'Please Wait…':'Generate'}</button><button type="button" className="rpt-close" onClick={onClose}>Close</button>
      {config.extraButtons?.map(b=><button key={b.option} type="button" className="rpt-big" disabled={busy||extrasQuery.isPending||listsPending} onClick={()=>start(b.option)}>{b.label}</button>)}</div>
    </div>
    {selectedOption.note&&<p className="rpt-note">{selectedOption.note}</p>}{config.note&&<p className="rpt-note">{config.note}</p>}
    {error&&<ErrorMessage message={error}/>}
    {selectedOption.withEmployees!==false&&<div className="rpt-grid-area"><div className="rpt-grid-head"><input aria-label="Find employee in list" className="rpt-find" value={search} onChange={e=>{const v=e.target.value;setSearch(v);setLimit(200);if(v.trim()&&allChecked&&exceptions.size===0&&terms.length===0&&searcherFinds(v,base)){setAllChecked(false);setExceptions(new Set());}}} onKeyDown={e=>{if(e.key==='Enter'&&search.trim()){e.preventDefault();enterList();}}} title={SEARCH_HINT+' · Enter = add to the list; only the listed employees are ticked'} placeholder="Find (101, 102 … then Enter)"/><label><input type="checkbox" checked={allChecked&&exceptions.size===0} onChange={e=>{setAllChecked(e.target.checked);setExceptions(new Set());setTerms([]);}}/>Checked For All Employee</label><span className="subtle">{base.filter(e=>isChecked(e.id)).length} of {base.length} ticked</span>{search.trim()&&<FoundActions found={shown.length} onOnly={()=>{setTerms([]);setAllChecked(false);setExceptions(new Set(shown.map(e=>e.id)));}} onAdd={()=>{setAllChecked(false);setExceptions(new Set([...base.filter(e=>isChecked(e.id)).map(e=>e.id),...shown.map(e=>e.id)]));}}/>}</div>
     <TickChips terms={terms} found={matchTerms(terms,base,empHay).length} onRemove={t=>{const next=terms.filter(x=>x!==t);if(next.length)tickTerms(next);else{setTerms([]);setAllChecked(true);setExceptions(new Set());}}} onClear={()=>{setTerms([]);setAllChecked(true);setExceptions(new Set());}}/>
     <div className="rpt-grid"><table><thead><tr><th/><th>Employee Name</th><th>Paycode</th><th>Card No</th></tr></thead><tbody>{shown.slice(0,limit).map(e=><tr key={e.id}><td><input type="checkbox" aria-label={'Include '+e.name} checked={isChecked(e.id)} onChange={()=>toggle(e.id)}/></td><td>{e.name}</td><td>{e.paycode}</td><td>{e.cardNo}</td></tr>)}</tbody></table>
      {shown.length>limit&&<button type="button" className="rpt-more" onClick={()=>setLimit(l=>l+300)}>Show more ({shown.length-limit} more)</button>}</div></div>}
   </div>
  </div>}
  {/* The viewer stays mounted behind the Selecion tab, so going back to the Report finds the same page; a new Generate starts it afresh. */}
  {ctx&&<div hidden={tab!=='rep'}>
   {config.quick&&config.period==='date'&&<div className="rpt-quick no-print" role="group" aria-label="Day and report">
    <button type="button" title="Previous day" aria-label="Previous day" disabled={busy} onClick={()=>void generate(option,shiftDay(ctx.date,-1))}><ChevronLeft size={16}/></button>
    <input type="date" aria-label="Report date" value={ctx.date} disabled={busy} onChange={e=>{if(e.target.value)void generate(option,e.target.value);}}/>
    <span className="rpt-quick-day">{new Date(ctx.date+'T12:00:00').toLocaleDateString('en-IN',{weekday:'long'})}</span>
    <button type="button" title="Next day" aria-label="Next day" disabled={busy} onClick={()=>void generate(option,shiftDay(ctx.date,1))}><ChevronRight size={16}/></button>
    <button type="button" className="rpt-quick-today" disabled={busy} onClick={()=>void generate(option,todayISO())}>Today</button>
    <span className="rpt-sep"/>
    <div className="rpt-quick-reports" role="tablist" aria-label="Report">{config.options.filter(o=>!o.hidden).map(o=><button key={o.value} type="button" role="tab" aria-selected={option===o.value} className={option===o.value?'is-on':''} disabled={busy} onClick={()=>void generate(o.value)}>{o.label}</button>)}</div>
    {busy&&<span className="rpt-quick-busy">Loading …</span>}
    {error&&<span className="rpt-quick-err">{error}</span>}</div>}
   <Viewer key={gen} active={tab==='rep'} title={title} pages={pages} onRefresh={()=>generate(option)} onExcel={selectedOption.excel&&!(config.multi&&picked.length>1)?excel:undefined}/></div>}
  <Dialog open={asking!==null} onOpenChange={v=>{if(!v)setAsking(null);}}><DialogContent className="rpt-dialog"><DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{config.confirm}</DialogDescription></DialogHeader>
   <div className="rpt-dialog-actions"><Button onClick={()=>{const v=asking!;setAsking(null);void generate(v);}}>Yes</Button><Button variant="outline" onClick={()=>setAsking(null)}>No</Button></div></DialogContent></Dialog>
 </div>;
}
