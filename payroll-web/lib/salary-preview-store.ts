import {hrRows,hrSettings} from './hr-store';
import {db,decoded,visibleImport} from './server-store';
import {loadMasterRows} from './master-store';
import {masterDefs} from './masters';
import {loadEmployeeExtras} from './employee-extras-store';
import {buildRules,makeCalculator} from './salary-calc-core';
import type {Employee,AttendanceMonth} from './payroll';
import type {SalarySnapshot} from './backup';
import {listOtRules} from './ot-store';

// The salary of a month that nobody has processed yet, worked out from the month's attendance and the salary rates exactly as Salary Preparation would (nothing is saved).
// Used by the pay slips, so a slip of the running month is filled too. Only employees with attendance, salary rates and no saved salary for the month.
export async function previewSalaries(owner:string,dataset:string,month:string,visible:Set<string>):Promise<SalarySnapshot[]>{
 const names=['tbsal','tbearn','tbded','tbempsal','tbshiftset','tbpfesi','tbsalrule'];
 const [loaded,extras,employees,attendance,salaries,records,settings]=await Promise.all([
  Promise.all(names.map(table=>loadMasterRows(owner,dataset,masterDefs[table]))),loadEmployeeExtras(owner,dataset),
  db().prepare(`SELECT data,revision,dataset FROM employees WHERE owner=? AND dataset=? AND deleted=0 AND ${visibleImport}`).bind(owner,dataset).all<{data:string;revision:number;dataset:string}>(),
  db().prepare(`SELECT data,revision FROM attendance WHERE owner=? AND month=? AND ${visibleImport}`).bind(owner,month).all<{data:string;revision:number}>(),
  db().prepare(`SELECT employee_id FROM salary_snapshots WHERE owner=? AND month=? AND ${visibleImport}`).bind(owner,month).all<{employee_id:string}>(),
  hrRows(owner,dataset),hrSettings(owner,dataset)]);
 const masters=Object.fromEntries(names.map((n,i)=>[n,loaded[i].rows]));
 const emps=(employees.results.map(decoded) as Employee[]).filter(e=>visible.has(e.id)),have=new Set(salaries.results.map(r=>r.employee_id));
 const att=(attendance.results.map(decoded) as AttendanceMonth[]).filter(a=>emps.some(e=>e.id===a.employeeId));
 const calc=makeCalculator({rates:masters.tbsal,earn:masters.tbearn,ded:masters.tbded,overrides:masters.tbempsal,otSlabs:masters.tbshiftset,extras,attendance:att,hr:{settings:settings.settings,records},otRules:await listOtRules(owner,dataset)},buildRules(dataset,masters.tbpfesi[0]?.values,masters.tbsalrule[0]?.values),month);
 const out:SalarySnapshot[]=[];
 for(const e of emps){const a=att.find(x=>x.employeeId===e.id);if(!a||have.has(e.id))continue;
  const c=calc(e);if(!c.hasRates||c.hr.pendingApproval)continue;const {pendingApproval,...hr}=c.hr;void pendingApproval;
  out.push({employeeId:e.id,month,sourceDataset:'manual',payableDays:c.payableDays,gross:c.result.gross,totalDeductions:c.result.totalDeductions,net:c.result.net,earnings:c.result.earnings,deductions:c.result.deductions,otHours:c.otHours,otAmount:c.result.ot.amount,pfWages:c.result.pf.wages,esiWages:c.result.esi.wages,...hr} as SalarySnapshot);}
 return out;
}
