import {masterDef,trimCell,dateOnly,type MasterField} from './masters';
import {emptyEmployee,type Employee} from './payroll';

// Employee Entry <-> Excel. One workbook holds everything the Employee Entry screen asks: the employee (Employees sheet: the person and the master record behind the screen),
// the salary rates (Salary Rates), the experience, references, family and nominees. Every column header ends in [id] - that id, not the words, tells the upload which field it is.
// The upload compares each cell with what is saved now and writes only what was changed; an employee is found by the Key column (never change it).
export type Row=Record<string,string>;
export type Opt={value:string;label:string};
const o=(...labels:string[]):Opt[]=>labels.map((label,value)=>({value:String(value),label}));
const DAYS=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
// The code lists of the Employee Entry combo boxes (same order as the screen).
export const SELECTS:Record<string,Opt[]>={emp_sex:o('Male','Female'),emp_marital:o('Married','Unmarried','Other'),emp_bg:o('None','A+','A-','B+','B-','AB+','AB-','O+','O-'),emp_relg:o('Hindu','Muslim','Other'),emp_act:o('Active','Left'),
 shift_type:o('Within'),wk_off:o(...DAYS),ext_off:o('None',...DAYS),punch_type:o('General'),stype:o('Permanant'),sal_mode:o('Monthly','Daily','Daily (2)'),pay_mode:o('Bank','Cheque','Cash'),ot_type:o('None')};
// emp column -> list table (and the employee field that keeps the name)
export const LOOKUPS:Record<string,{table:string;app?:keyof Employee}>={sub_code:{table:'tbsubcmp',app:'subCompany'},loc_code:{table:'tblocation',app:'location'},dhead_code:{table:'tbdephead'},dep_code:{table:'tbdep',app:'department'},des_code:{table:'tbdes',app:'designation'},
 cat_code:{table:'tbcat'},sal_code:{table:'tbsalg'},leave_code:{table:'tblvgrade'},shift_code:{table:'tbshift'},bank_code:{table:'tbbank',app:'bankName'}};
export const LIST_TABLES=Object.values(LOOKUPS).map(l=>l.table);
export const TABLES=['tbemp','tbemp_exp','tbemp_ref','tbemp_fam','tbemp_nom'] as const;
export type TableName=typeof TABLES[number];
type AppCol={k:keyof Employee;label:string;date?:boolean};
export const APP_COLS:AppCol[]=[{k:'paycode',label:'Paycode'},{k:'cardNo',label:'Attn.Card No.'},{k:'name',label:'Employee Name'},{k:'fatherName',label:'Father/Hus. Name'},{k:'motherName',label:'Mother Name'},{k:'wifeName',label:'Wife Name'},{k:'dob',label:'Date Of Birth',date:true},
 {k:'phone',label:'Phone No.'},{k:'email',label:'Email'},{k:'pan',label:'Pan No.'},{k:'dlNo',label:'D.L. No.'},{k:'passport',label:'Passport No.'},{k:'aadhaar',label:'Adhar no.'},{k:'disability',label:'Handicaped'},{k:'doj',label:'Date Of Join',date:true},
 {k:'confirmationDate',label:'Confirmation Date',date:true},{k:'employmentType',label:'Employment Type'},{k:'resignDate',label:'Resign Date',date:true},{k:'accountNo',label:'Account No.'},{k:'bankBranch',label:'Bank Branch'},{k:'ifsc',label:'IFSC'},
 {k:'localAddress',label:'Local Address'},{k:'permanentAddress',label:'Permanant Address'},{k:'remarks',label:'Remarks If Any'},{k:'height',label:'Height'},{k:'weight',label:'Weight'},{k:'emergencyName',label:'Emergency contact'},
 {k:'emergencyPhone',label:'Emergency phone'},{k:'emergencyRelation',label:'Emergency relation'},{k:'uan',label:'UAN'},{k:'esicNo',label:'ESIC No.'},{k:'education',label:'Education'},{k:'technicalQualification',label:'Technical Qualification'}];
// the words of the Employee Entry screen for the columns of the master record (the others show their column name)
export const EMP_LABELS:Record<string,string>={emp_spl:'Spl.Value',emp_doc:'Date Of Confirm',rel_any:'Realation If Any',bus_amt:'Bus Fare/Cab',cid_no:'C.I.D.',bonus_per:'Bonus %',pf_no:'PF No. / UAN',old_pfno:'Old PF No.',epf_nomm:'EPF Nominee',epf_nommadd:'Nominee Address',
 pf_bank_no:'PF Bank A/c No.',pfb_ifsc:'PF Bank IFSC',pf_el_lmt:'Employee wage limit',pfper_el:'Employee PF %',pf_er_lmt:'Employer wage limit',pfper_er:'Employer PF %',esi_no:'ESI No.',esi_lmt:'ESI limit',disp_esi:'ESI Dispensary',mob:'Mobile',emp_marks:'Ident. Marks',
 elc_card:'Election Card',ration_card:'Ration Card',npr_no:'NPR No.',kyc_name:'KYC Name',old_empr_no:'Old Employer No.',pad1:'Address 1',pad2:'Address 2',pcity:'City',pdist:'District',pstate:'State',ppin:'PIN',pass_dtf:'Passport valid from',pass_dtt:'Passport valid to',
 dl_exp_dt:'D.L. valid to',osl:'Opening SL',emp_sex:'Sex',emp_marital:'Marital Status',emp_bg:'Blood Group',emp_relg:'Religion',emp_act:'Active',shift_type:'Shift Type',wk_off:'Weekly off day',ext_off:'Extra Off Day',punch_type:'Punch Type',stype:'Employee type',
 ot_type:'Overtime Type',sal_mode:'Salary Mode',pay_mode:'Payment Mode',doj_p:'If PF JOIN is Diff.',emp_vip:'VIP',food_alw:'Food Allow',tea_alw:'Tea Allow',incent_alw:'Inc. Allow',conv_alw:'Conv.Allow',add_s_alw:'Add. Allow',night_alw:'Night Allow',
 sales_alw:'Sales In. Alw.',bus_alw:'Bus Ded App.',ot_alw:'Over time Allow',lwf_app:'LWF Cut',late_app:'Late Ded.',ptax_app:'P.Tax',bonus_alw:'Bonus Allow',ex_gratia:'Bonus Exg.',pf_alw:'PF Applicable',pf1_alw:'PF (2)',pfel_lmt_ignr:'Ignore employee wage limit',
 pfper_elignr:'Own employee PF %',pfer_lmt_ignr:'Ignore employer wage limit',pfper_erignr:'Own employer PF %',esi_alw:'ESI Applicable',esi1_alw:'ESI (2)',esi_ot:'ESI on OT',sub_code:'Sub Comp.Name',loc_code:'Location Name',dhead_code:'Department head',
 dep_code:'Department Name',des_code:'Designation Name',cat_code:'Category Name',sal_code:'Salary Grade',leave_code:'Leave Grade',shift_code:'Shift Name',bank_code:'Bank Name'};

export type Lists=Record<string,{code:string;name:string}[]>;
export type Ctx={dataset:string;employees:Employee[];lists:Lists;heads:{code:string;name:string}[];tables:Record<TableName,Map<string,Record<string,string>>>;rates:Map<string,{rt1:string;rt2:string}>};   // tables: emp_code -> row; rates: 'emp_code|head code'
export const keyOf=(e:Employee)=>String(e.sourceKey||e.id);
const norm=(v:string)=>v.trim().toLowerCase().replace(/\s+/g,' ');
const SENTINEL='2100-01-01';

// ---- one cell: the saved value <-> the words in the sheet ----
const nameOf=(lists:Lists,table:string,code:string)=>lists[table]?.find(x=>x.code===code)?.name||'';
function empText(ctx:Ctx,e:Employee,f:MasterField,value:string){
 if(SELECTS[f.col])return SELECTS[f.col].find(x=>x.value===value)?.label??(value===''?'':`Code ${value}`);
 const look=LOOKUPS[f.col];if(look){if(value==='')return look.app?String(e[look.app]||''):'';return nameOf(ctx.lists,look.table,value)||(look.app?String(e[look.app]||''):'')||value;}
 if(f.type==='flag')return value==='1'?'Yes':'No';
 if(f.type==='date')return dateOnly(value);
 return value;
}
// words -> saved value; null when the words are not in the list
function empValue(ctx:Ctx,f:MasterField,text:string):string|null{
 const t=text.trim();
 if(SELECTS[f.col]){const hit=SELECTS[f.col].find(x=>norm(x.label)===norm(t)||x.value===t);if(hit)return hit.value;const m=/^code (\d+)$/i.exec(t);return m?m[1]:t===''?'':null;}
 const look=LOOKUPS[f.col];if(look){if(t==='')return '';const hit=(ctx.lists[look.table]||[]).find(x=>norm(x.name)===norm(t)||x.code===t);return hit?hit.code:null;}
 if(f.type==='flag')return /^(yes|y|1|true)$/i.test(t)?'1':/^(no|n|0|false|)$/i.test(t)?'0':null;
 if(f.type==='date')return isoDate(t);
 return t;
}
export function isoDate(text:string):string|null{
 const t=text.trim();if(t==='')return '';
 if(/^\d{4}-\d{2}-\d{2}/.test(t))return t.slice(0,10);
 const m=/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2,4})$/.exec(t);if(m){const y=m[3].length===2?'20'+m[3]:m[3];return `${y}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;}
 return null;
}
const plainField=(f:MasterField,value:string)=>f.type==='flag'?(value==='1'?'Yes':'No'):f.type==='date'?dateOnly(value):value;
function plainValue(f:MasterField,text:string):string|null{const t=text.trim();if(f.type==='flag')return /^(yes|y|1|true)$/i.test(t)?'1':/^(no|n|0|false|)$/i.test(t)?'0':null;if(f.type==='date')return isoDate(t);return t;}

export type Column={id:string;label:string;info?:boolean};
export type Sheet={name:string;columns:Column[];rows:Row[]};
const empFields=()=>masterDef('tbemp')!.fields.filter(f=>f.col!=='emp_code');
const tableFields=(t:TableName)=>masterDef(t)!.fields.filter(f=>f.col!=='emp_code'&&f.col!=='cmp_code');
const KEY:Column={id:'key',label:'Key (empty = new employee)'};
const INFO:Column[]=[{id:'paycode',label:'Paycode',info:true},{id:'name',label:'Employee Name',info:true}];
const header=(c:Column)=>`${c.label} [${c.id}]`;
export const headerOf=header;

// The workbook for the given employees.
export function buildSheets(ctx:Ctx):Sheet[]{
 const out:Sheet[]=[];
 const fields=empFields();
 const empCols:Column[]=[KEY,...APP_COLS.map(c=>({id:'a:'+String(c.k),label:c.label})),...fields.map(f=>({id:'e:'+f.col,label:EMP_LABELS[f.col]||f.col}))];
 out.push({name:'Employees',columns:empCols,rows:ctx.employees.map(e=>{const k=keyOf(e),emp=ctx.tables.tbemp.get(k)||{};const r:Row={key:k};
  for(const c of APP_COLS){const v=String(e[c.k]??'');r['a:'+String(c.k)]=c.k==='resignDate'?(v&&v<'2099'?dateOnly(v):''):c.date?dateOnly(v):v;}
  for(const f of fields)r['e:'+f.col]=empText(ctx,e,f,trimCell(emp[f.col]??''));return r;})});
 const rateCols:Column[]=[KEY,...INFO,...ctx.heads.flatMap(h=>[{id:'r1:'+h.code,label:`${h.name} Rate 1`},{id:'r2:'+h.code,label:`${h.name} Rate 2`}])];
 out.push({name:'Salary Rates',columns:rateCols,rows:ctx.employees.map(e=>{const k=keyOf(e);const r:Row={key:k,paycode:e.paycode,name:e.name};for(const h of ctx.heads){const x=ctx.rates.get(k+'|'+h.code);r['r1:'+h.code]=x?.rt1??'';r['r2:'+h.code]=x?.rt2??'';}return r;})});
 for(const [table,name] of [['tbemp_exp','Experience'],['tbemp_ref','References'],['tbemp_fam','Family'],['tbemp_nom','Nominees']] as const){
  const fs=tableFields(table);const cols:Column[]=[KEY,...INFO,...fs.map(f=>({id:'t:'+f.col,label:`${f.label&&f.label!==f.col?f.label+' ':''}${f.col}`}))];
  out.push({name,columns:cols,rows:ctx.employees.map(e=>{const k=keyOf(e),row=ctx.tables[table].get(k)||{};const r:Row={key:k,paycode:e.paycode,name:e.name};for(const f of fs)r['t:'+f.col]=plainField(f,trimCell(row[f.col]??''));return r;})});
 }
 return out;
}
export const toGrid=(s:Sheet):string[][]=>[s.columns.map(header),...s.rows.map(r=>s.columns.map(c=>r[c.id]??''))];

// ---- reading an uploaded sheet back: a grid of cell texts -> rows by column id ----
export function readGrid(grid:string[][]):{ids:string[];rows:Row[]}|null{
 if(!grid.length)return null;const ids=grid[0].map(h=>{const m=/\[([^\]]+)\]\s*$/.exec(String(h));return m?m[1]:'';});if(!ids.includes('key'))return null;
 return {ids,rows:grid.slice(1).filter(r=>r.some(c=>String(c).trim()!=='')).map(r=>Object.fromEntries(ids.map((id,i)=>[id,String(r[i]??'')]).filter(([id])=>id)))};
}

// ---- what the upload would change ----
export type FieldChange={label:string;from:string;to:string};
export type Plan={key:string;employee:Employee;isNew:boolean;fields:(FieldChange&{sheet:string})[];app:Partial<Employee>;tables:Partial<Record<TableName,Record<string,string>>>;rates:Record<string,{rt1:string;rt2:string}>};
export type Outcome={plans:Plan[];errors:string[];unknown:number;created:number};
const SYNC:Record<string,(v:string)=>Partial<Employee>>={
 emp_sex:v=>({sex:SELECTS.emp_sex.find(x=>x.value===v)?.label||''}),emp_marital:v=>({maritalStatus:SELECTS.emp_marital.find(x=>x.value===v)?.label||''}),emp_bg:v=>({bloodGroup:v==='0'?'':SELECTS.emp_bg.find(x=>x.value===v)?.label||''}),
 emp_relg:v=>({religion:SELECTS.emp_relg.find(x=>x.value===v)?.label||''}),emp_act:v=>({active:v!=='1'}),sal_mode:v=>({salaryMode:(v==='0'?'Monthly':v?'Daily':'') as Employee['salaryMode']}),
 pay_mode:v=>({paymentMode:(SELECTS.pay_mode.find(x=>x.value===v)?.label||'') as Employee['paymentMode']})};
// Everything in the sheets can be edited: any cell, any employee. A row of the Employees sheet whose Key is empty or not an employee of this company is a NEW employee (Paycode and Employee Name are needed);
// its rows in the other sheets are tied to it by the Paycode. A department / designation / location / sub company / bank that is not in the list is kept as typed (the list is not changed).
export function planUpload(ctx:Ctx,sheets:Record<string,string[][]>,newId:()=>string=()=>crypto.randomUUID()):Outcome{
 const out:Outcome={plans:[],errors:[],unknown:0,created:0};
 const current=buildSheets(ctx);const byEmp=new Map(ctx.employees.map(e=>[keyOf(e),e]));const plans=new Map<string,Plan>();const newByPaycode=new Map<string,Plan>();
 const planOf=(key:string)=>{let p=plans.get(key);if(!p){p={key,employee:byEmp.get(key)!,isNew:false,fields:[],app:{},tables:{},rates:{}};plans.set(key,p);}return p;};
 const newPlan=(paycode:string)=>{const id=newId();const p:Plan={key:id,employee:{...emptyEmployee(),id,paycode,name:'',dataset:ctx.dataset,active:true} as Employee,isNew:true,fields:[],app:{paycode},tables:{},rates:{}};plans.set(id,p);if(paycode)newByPaycode.set(paycode.toLowerCase(),p);return p;};
 const fields=empFields();
 for(const sheet of current){
  const grid=sheets[sheet.name];if(!grid)continue;const read=readGrid(grid);if(!read){out.errors.push(`${sheet.name}: the first row must be the header of the downloaded file (Key column missing).`);continue;}
  const base=new Map(sheet.rows.map(r=>[r.key,r]));const known=new Set(sheet.columns.map(c=>c.id));
  for(const row of read.rows){
   const key=row.key.trim();let cur=base.get(key);let p:Plan|undefined;let who='';
   if(cur&&byEmp.has(key)){who=cur.paycode??byEmp.get(key)!.paycode;p=undefined;}
   else{
    // a new employee: the Employees sheet makes it, the other sheets find it by Paycode
    const paycode=(sheet.name==='Employees'?row['a:paycode']:row.paycode)?.trim()||'';
    if(sheet.name==='Employees'){if(!paycode||!(row['a:name']||'').trim()){out.errors.push(`Employees: a row without a Key is a new employee and needs Paycode and Employee Name - row skipped${paycode?` (${paycode})`:''}.`);continue;}
     if(ctx.employees.some(e=>e.paycode.toLowerCase()===paycode.toLowerCase())){out.errors.push(`Employees: Paycode ${paycode} already exists - give the row its Key to change that employee. Row skipped.`);continue;}
     p=newPlan(paycode);out.created++;}
    else{p=paycode?newByPaycode.get(paycode.toLowerCase()):undefined;if(!p){out.unknown++;out.errors.push(`${sheet.name}: key "${key}" ${paycode?`/ Paycode ${paycode} are`:'is'} not an employee of this company - row skipped.`);continue;}}
    cur={};who=paycode;
   }
   for(const id of read.ids){
    if(!id||id==='key'||!known.has(id)||sheet.columns.find(c=>c.id===id)?.info)continue;
    const text=(row[id]??'').trim(),was=(cur[id]??'').trim();if(text===was)continue;
    const label=sheet.columns.find(c=>c.id===id)!.label;
    const P=()=>p||planOf(key);
    if(id.startsWith('a:')){
     const col=APP_COLS.find(c=>'a:'+String(c.k)===id)!;let value:string|null=text;
     if(col.date){value=isoDate(text);if(value===null){out.errors.push(`${sheet.name} ${who}: ${label} "${text}" is not a date (use yyyy-mm-dd).`);continue;}if(col.k==='resignDate'&&value==='')value=SENTINEL;}
     if((col.k==='paycode'||col.k==='name')&&value===''){out.errors.push(`${sheet.name} ${who}: ${label} cannot be empty.`);continue;}
     const q=P();q.app={...q.app,[col.k]:value} as Partial<Employee>;q.fields.push({sheet:sheet.name,label,from:was,to:text});
    }else if(id.startsWith('e:')){
     const f=fields.find(x=>'e:'+x.col===id)!;let v=empValue(ctx,f,text);const look=LOOKUPS[f.col];
     if(v===null&&look?.app){const q0=P();q0.tables.tbemp={...(q0.tables.tbemp||{}),[f.col]:''};q0.app={...q0.app,[look.app]:text} as Partial<Employee>;q0.fields.push({sheet:sheet.name,label,from:was,to:text+' (not in the list, kept as typed)'});continue;}
     if(v===null){out.errors.push(`${sheet.name} ${who}: ${label} "${text}" is not one of the choices of the screen.`);continue;}
     const q=P();q.tables.tbemp={...(q.tables.tbemp||{}),[f.col]:v};q.fields.push({sheet:sheet.name,label,from:was,to:text});
     const sync=SYNC[f.col];if(sync)q.app={...q.app,...sync(v)};
     if(look?.app)q.app={...q.app,[look.app]:(ctx.lists[look.table]||[]).find(x=>x.code===v)?.name||text} as Partial<Employee>;
    }else if(id.startsWith('r1:')||id.startsWith('r2:')){
     const code=id.slice(3),field=id.startsWith('r1:')?'rt1':'rt2';if(text!==''&&!/^-?\d+(\.\d+)?$/.test(text)){out.errors.push(`${sheet.name} ${who}: ${label} "${text}" is not a number.`);continue;}
     const q=P();const old=ctx.rates.get(key+'|'+code);const prev=q.rates[code]||{rt1:old?.rt1??'0',rt2:old?.rt2??'0'};q.rates[code]={...prev,[field]:text===''?'0':text};q.fields.push({sheet:sheet.name,label,from:was,to:text});
    }else if(id.startsWith('t:')){
     const table=(({Experience:'tbemp_exp',References:'tbemp_ref',Family:'tbemp_fam',Nominees:'tbemp_nom'}) as Record<string,TableName>)[sheet.name];
     const f=tableFields(table).find(x=>'t:'+x.col===id)!;const v=plainValue(f,text);
     if(v===null){out.errors.push(`${sheet.name} ${who}: ${label} "${text}" is not valid.`);continue;}
     const q=P();q.tables[table]={...(q.tables[table]||{}),[f.col]:v};q.fields.push({sheet:sheet.name,label,from:was,to:text});
    }
   }
  }
 }
 out.plans=[...plans.values()].filter(p=>p.fields.length||p.isNew);
 return out;
}