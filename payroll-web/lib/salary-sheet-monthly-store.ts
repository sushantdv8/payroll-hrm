import {env} from 'cloudflare:workers';
import {monthNo} from './dataset-year';
import {hrRows,hrSettings} from './hr-store';
import {db,decoded,visibleImport} from './server-store';
import {loadMasterRows} from './master-store';
import {masterDefs} from './masters';
import {loadEmployeeExtras} from './employee-extras-store';
import {readSourceTable} from './source-archive';
import {buildRules,makeCalculator} from './salary-calc-core';
import {activeRules} from './rules';
import {lunchWorkOfMonth} from './lunch-work';
import {monthDays,type Employee,type AttendanceMonth} from './payroll';
import type {SalarySnapshot} from './backup';
import {listOtRules} from './ot-store';
import {loanInstallment} from './hr-loan';
import {fixedDaysOf,otRuleFor,salaryModeLabel} from './ot-rules';
import {generateMonthlySheets,complianceSheetGroup,type MonthlyBasis} from './salary-sheet-monthly';
import {listSalaryGroups} from './salary-groups-store';
import {rachiStorageDataset} from './rachi-storage';
import {normalSheetTemplates,type SheetDocument,type SheetTemplate} from './salary-sheets';
import {complianceEmployees} from './rachi-private-data';

export async function loadMonthlySheets(owner:string,dataset:string,month:string,comparisonMonth:string,scope:string,references:Record<string,SheetDocument>,templates:SheetTemplate[]=normalSheetTemplates){
 const names=['tbsal','tbearn','tbded','tbempsal','tbshiftset','tbpfesi','tbsalrule','tbholi','tbhol_loc'];
 const [loaded,extras,history,employees,attendance,salaries,months,holidayTable]=await Promise.all([
  Promise.all(names.map(table=>loadMasterRows(owner,dataset,masterDefs[table]))),loadEmployeeExtras(owner,dataset),readSourceTable(owner,dataset,'tbmonth_hist',200000),
  db().prepare(`SELECT data,revision,dataset FROM employees WHERE owner=? AND dataset=? AND deleted=0 AND ${visibleImport} ORDER BY paycode COLLATE NOCASE`).bind(owner,dataset).all<{data:string;revision:number;dataset:string}>(),
  db().prepare(`SELECT data,revision FROM attendance WHERE owner=? AND month IN (?,?) AND ${visibleImport}`).bind(owner,month,comparisonMonth).all<{data:string;revision:number}>(),
  db().prepare(`SELECT data FROM salary_snapshots WHERE owner=? AND month IN (?,?) AND ${visibleImport}`).bind(owner,month,comparisonMonth).all<{data:string}>(),
  db().prepare(`SELECT a.month FROM attendance a JOIN employees e ON e.id=a.employee_id AND e.owner=a.owner WHERE a.owner=? AND e.dataset=? AND e.deleted=0 UNION SELECT s.month FROM salary_snapshots s JOIN employees e ON e.id=s.employee_id AND e.owner=s.owner WHERE s.owner=? AND e.dataset=? AND e.deleted=0 ORDER BY month`).bind(owner,dataset,owner,dataset).all<{month:string}>(),
  db().prepare('SELECT data FROM holidays WHERE owner=? AND dataset=? AND deleted=0').bind(owner,dataset).all<{data:string}>()
 ]);
 const otRules=await listOtRules(owner,dataset);
 const masters=Object.fromEntries(names.map((n,i)=>[n,loaded[i].rows]));const rules=buildRules(dataset,masters.tbpfesi[0]?.values,masters.tbsalrule[0]?.values);
 const complianceMode=templates.some(t=>t.group==='rachi');
 // The compliance groups currently saved for this company (read only): they decide which compliance sheet's PF / ESI the regular sheets take.
 const savedComplianceGroups=complianceMode?[]:await listSalaryGroups(owner,rachiStorageDataset(dataset),'salary_groups_rachi');
 const complianceEmployeeRows=await complianceEmployees(env);   // private server-side file, not part of the build
 const complianceAllByCode=new Map(complianceEmployeeRows.map(r=>[String(r.paycode).trim().replace(/^0+(?=.)/,'').toLowerCase(),r]));
 const complianceByCode=new Map(complianceMode?complianceEmployeeRows.map(r=>[String(r.paycode).trim().replace(/^0+(?=.)/,'').toLowerCase(),r]):[]);
 const emps=(employees.results.map(decoded) as Employee[]).map(e=>{
  if(!complianceMode)return e;
  const imported=complianceByCode.get(String(e.paycode).trim().replace(/^0+(?=.)/,'').toLowerCase());
  return imported?{...e,uan:imported.uan||e.uan,esicNo:imported.esiNo||e.esicNo}:e;
 }),ids=new Set(emps.map(e=>e.id));
 const att=(attendance.results.map(decoded) as AttendanceMonth[]).filter(a=>ids.has(a.employeeId));
 const saved=salaries.results.map(r=>JSON.parse(r.data) as SalarySnapshot).filter(s=>ids.has(s.employeeId));
 // Salary history carries each historical month's effective rates. Today's master rates are used for new months.
 const historic=new Map<string,Map<string,{month:number;rates:Record<string,number>}>>();
 if(history){const cols=new Map(history.columns.map((c,i)=>[c.name,i]));const read=(r:(string|null)[],col:string)=>r[cols.get(col)??-1]?.trim()||'';
  for(const row of history.rows){const key=read(row,'emp_code'),no=Number(read(row,'month_no'));if(!key||!Number.isInteger(no)||no<1)continue;const rates:Record<string,number>={};for(let n=1;n<=15;n++){const label=read(row,'earnn'+n);if(label)rates[label]=Number(read(row,'earnr'+n))||0;}if(!historic.has(key))historic.set(key,new Map());historic.get(key)!.set(String(no),{month:no,rates});}
 }
 // The holidays of the month for one employee (Holiday Master, HR holidays and the legacy holiday tables, as Time Updation reads them).
 const holidayDates=(e:Employee,target:string)=>{
  const x=extras[String(e.sourceKey||e.id)],days=new Set<number>();
  for(const r of hr.records.filter(r=>r.module==='holidays'&&(!r.unit||r.unit===e.location)))if(String(r.data.date).startsWith(target))days.add(Number(String(r.data.date).slice(8,10)));
  for(const row of holidayTable.results){const h=JSON.parse(row.data) as {date:string;locations?:string[]};if(String(h.date).startsWith(target)&&(!h.locations?.length||h.locations.includes(e.location)))days.add(Number(h.date.slice(8,10)));}
  for(const r of masters.tbholi){const date=String(r.values.h_date||'').slice(0,10),locs=masters.tbhol_loc.filter(l=>l.values.h_code===r.values.h_code);if(date.startsWith(target)&&(!locs.length||locs.some(l=>l.values.loc_code===x?.loc)))days.add(Number(date.slice(8,10)));}
  return days.size;
 };
 function basis(target:string){
  const byAtt=new Map(att.filter(a=>a.month===target).map(a=>[a.employeeId,a])),bySalary=new Map(saved.filter(s=>s.month===target).map(s=>[s.employeeId,s]));
  const targetNo=monthNo(dataset,target);
  const calc=makeCalculator({rates:masters.tbsal,earn:masters.tbearn,ded:masters.tbded,overrides:masters.tbempsal,otSlabs:masters.tbshiftset,extras,attendance:[...byAtt.values()],hr,otRules},rules,target);
  return emps.map(e=>{
   const s=bySalary.get(e.id),h=historic.get(String(e.sourceKey||e.id));const entries=[...(h?.values()||[])].sort((a,b)=>b.month-a.month),historical=entries.find(h=>h.month<=targetNo);
   const entered=s?.earnings.some(h=>h.rate!=null)?Object.fromEntries(s.earnings.filter(h=>h.rate!=null).map(h=>[h.label,h.rate!])):targetNo<=Math.max(0,...entries.map(h=>h.month))?historical?.rates:undefined;
   const calculated=calc(e,entered?{rates:entered}:{});
   const rate=entered?Object.values(entered).reduce((s,n)=>s+n,0):calculated.result.earnings.reduce((s,h)=>s+(h.rate||0),0);
   // The employee master's own rates (Salary tab / salary profile), whatever a saved month or the salary history says: the Rate of the Salary Sheet.
   const masterRate=entered?calc(e,{}).result.earnings.reduce((s,h)=>s+(h.rate||0),0):rate;
   const imported=complianceMode?complianceByCode.get(String(e.paycode).trim().replace(/^0+(?=.)/,'').toLowerCase()):undefined;
   // The regular sheets show the compliance sheet's PF / ESI for an employee on a compliance sheet: only the compliance master (read-only, nothing stored) is looked up for that, never its rate.
   const master=imported??complianceAllByCode.get(String(e.paycode).trim().replace(/^0+(?=.)/,'').toLowerCase()),sheetGroup=imported?imported.group:master?complianceSheetGroup(e.paycode,savedComplianceGroups,master.group):undefined;
   const complianceRef=master&&sheetGroup?{...master,group:sheetGroup}:undefined;
   const rateEdited=masters.tbsal.some(r=>r.origin!=='original'&&String(r.values.emp_code||'').trim()===String(e.sourceKey||e.id));
   // The month's advance (ADV column): the instalment of every approved Advance loan + the HR > Advance (Manual) entries of the month, whether or not the salary is worked out or was saved before the advance existed.
   const advance=hr.records.filter(r=>r.employeeId===e.id&&r.status==='approved').reduce((s,r)=>{
    if(r.module==='advance-manual'&&String(r.data.month||'')===target)return s+(Number(r.data.amount)||0);
    if(r.module==='loan'&&r.data.kind==='Advance'&&String(r.data.startMonth)<=target)return s+loanInstallment(r,hr.records,target);
    return s;},0);
   return {employee:e,advance,lunchHours:lunchWorkOfMonth(byAtt.get(e.id)?.days||[],target,activeRules().lunchWork).hours,attendance:byAtt.get(e.id),salary:s,calculated,rate:imported?.rateTotal??rate,masterRate:imported?.rateTotal??masterRate,complianceMaster:complianceRef, fixed25:fixedDaysOf(otRules,e.department,e.paycode)>0,fixedDays:fixedDaysOf(otRules,e.department,e.paycode),salaryMode:salaryModeLabel(otRuleFor(otRules,e.department,e.paycode)),roomRent:hr.records.filter(r=>r.module==='room-rent'&&r.employeeId===e.id&&r.status==='approved'&&String(r.data.month||'')===target).reduce((s,r)=>s+(Number(r.data.amount)||0),0),incentive:hr.records.filter(r=>r.module==='incentive'&&r.employeeId===e.id&&r.status==='approved'&&String(r.data.month||'')===target).reduce((s,r)=>s+(Number(r.data.amount)||0),0),rateEdited,callingHours:Math.round(hr.records.filter(r=>r.module==='calling-hours'&&r.employeeId===e.id&&r.status==='approved'&&String(r.data.date||'').startsWith(target)).reduce((s,r)=>s+(Number(r.data.hours)||0),0)*100)/100,b4Hours:Math.round(hr.records.filter(r=>r.module==='b4-attendance'&&r.employeeId===e.id&&r.status==='approved'&&String(r.data.date||'').startsWith(target)).reduce((s,r)=>s+(Number(r.data.hours)||0),0)*100)/100,absentDays:Math.round(hr.records.filter(r=>r.module==='absent-deduction'&&r.employeeId===e.id&&r.status==='approved'&&String(r.data.date||'').startsWith(target)).reduce((s,r)=>s+(Number(r.data.days)||0),0)*100)/100,holidays:holidayDates(e,target),extra:extras[String(e.sourceKey||e.id)],divisor:rules.monthlyDivisor==='monthDays'?monthDays(target):Number(rules.monthlyDivisor)} as MonthlyBasis;
  });
 }
 const hr={settings:(await hrSettings(owner,dataset)).settings,records:await hrRows(owner,dataset)};
 const current=basis(month),prior=basis(comparisonMonth).filter(b=>b.attendance||b.salary);
 const result=generateMonthlySheets(dataset,month,current,prior,scope,references,comparisonMonth,env.PAYROLL_NO_MEMBERSHIP!=='1',templates);
 const scopes=[{value:'format',label:'Employees assigned to this sample format'},{value:'all',label:'All employees in selected company'},...[...new Set(emps.map(e=>e.department).filter(Boolean))].sort().map(s=>({value:'department:'+s,label:'Department — '+s})),...[...new Set(emps.map(e=>e.subCompany).filter(Boolean))].sort().map(s=>({value:'subCompany:'+s,label:'Sub-company — '+s}))];
 // Room Rent entries of HR by month (all employees): shown on the screen so a missing room rent can be traced (wrong month, employee not on the sheet).
 const roomRent:Record<string,{count:number;total:number}>={};
 for(const r of hr.records)if(r.module==='room-rent'&&r.status==='approved'){const m=String(r.data.month||'?'),x=roomRent[m]||(roomRent[m]={count:0,total:0});x.count++;x.total+=Number(r.data.amount)||0;}
 return {...result,roomRent,availableMonths:months.results.map(m=>m.month),scopes,currentRecords:current.filter(b=>b.salary||b.attendance).length,previousRecords:prior.length};
}
