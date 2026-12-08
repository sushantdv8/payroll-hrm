const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),ts=require('typescript');
require.extensions['.ts']=(mod,file)=>mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,file);
const lib=path.join(__dirname,'../lib'),{analysePunches,parsePunchText}=require(lib+'/multi-punch.ts'),{calcPunchDay,defaultShift,withTotals}=require(lib+'/time-calc.ts'),{emptyEmployee,emptyMonth,monthSchema}=require(lib+'/payroll.ts'),{defaultHrSettings,annualTax}=require(lib+'/hrm.ts'),{makeCalculator}=require(lib+'/salary-calc-core.ts'),{defaultRules}=require(lib+'/salary-engine.ts'),{loanOutstanding,loanInstallment}=require(lib+'/hr-loan.ts'),{calculateSettlement,servicePeriod}=require(lib+'/hr-settlement.ts'),{buildHrReport}=require(lib+'/hr-reports.ts'),{canHr}=require(lib+'/hr-access.ts');
// The tests below are fitted on the ORIGINAL software's data, so they run with its marks rule (time inside the shift window). The company's own rule (work hours, 3+ h half / 6+ h full) is tested in scripts/test-rules.cjs.
const {setActiveRules,rulesFrom}=require(lib+'/rules.ts');setActiveRules(rulesFrom({marksBasis:'shift-window',halfDayMinutes:0,fullDayMinutes:0,postLunchRuleOn:false,preLunchRuleOn:false,lateMode:'original',oddPunchMode:'original',postLunchFirstHalf:true}));
let count=0;const test=(name,fn)=>{fn();count++;console.log('PASS '+name);};
const employee={...emptyEmployee(),paycode:'TEST01',name:'Test Employee',doj:'2020-01-01',location:'QA',department:'Tests'},month='2026-10';
const record=(module,data,extra={})=>({id:crypto.randomUUID(),dataset:'manual',module,employeeId:employee.id,unit:'QA',status:'approved',revision:1,data,createdBy:'tester',updatedAt:'2026-10-01T00:00:00Z',...extra});
const punches=parsePunchText('IN 09:00, OUT 11:00, IN 13:00, OUT 18:00');
test('Actual multi-punch work, outside time and shortage',()=>{const p=analysePunches(punches);assert.equal(p.inside,420);assert.equal(p.outside,120);assert.equal(p.pairs.length,2);const d=calcPunchDay({in:'',out:'',punches,shift:defaultShift,off:false,holiday:false,otAllowed:true,deduct:0});assert.equal(d.workHours,'07:00');assert.equal(d.outsideHours,'02:00');assert.equal(d.shortHours,'01:00');});
test('Night punches across midnight',()=>{const p=parsePunchText('IN 22:00, OUT 02:00 +1, IN 03:00 +1, OUT 06:00 +1'),d=calcPunchDay({in:'',out:'',punches:p,shift:{...defaultShift,start:1320,end:360,lunch:0,requiredMinutes:480},off:false,holiday:false,otAllowed:true,deduct:0});assert.equal(d.workHours,'07:00');assert.equal(d.outsideHours,'01:00');assert.equal(d.shortHours,'01:00');assert.equal(d.earlyHours,'');});
test('Incomplete punch is flagged for correction',()=>{assert.ok(analysePunches(parsePunchText('IN 09:00, OUT 11:00, IN 13:00')).issues.length);const d=calcPunchDay({in:'',out:'',punches:parsePunchText('IN 09:00'),shift:defaultShift,off:false,holiday:false,otAllowed:true,deduct:0});assert.equal(d.first,'MS');assert.equal(d.workHours,'');});
const master=(code,label,pf=false)=>({key:code,revision:0,origin:'new',values:{ern_code:code,ern_name:label,pf_alw:pf?'1':'0',esi_alw:'1'}});
const salaryData=(attendance,records,settings)=>({rates:[],earn:[master('1','Basic',true),master('2','HRA'),master('3','Conveyance'),master('4','Other allowance')],ded:[],overrides:[],otSlabs:[],extras:{},attendance:[attendance],hr:{records,settings}});
const profile=record('salary-profile',{salaryMode:'Monthly',rates:'Basic | 20000',pf:true,esi:false,ot:false});
test('A profile named after a renamed head is not added as a second head',()=>{const a=withTotals({...emptyMonth(employee.id,month),days:Array.from({length:31},(_,k)=>({day:k+1,manualIn:'',manualOut:'',shift:'GN',first:'P',second:'P',ot:'',late:'',workHours:'08:00'}))});const run=(label,rates)=>{const data={...salaryData(a,[record('salary-profile',{salaryMode:'Monthly',rates,pf:false,esi:false,ot:false})],defaultHrSettings),earn:[master('1',label)]};return makeCalculator(data,defaultRules('manual'),month)(employee).result.earnings.reduce((s,h)=>s+(h.rate||0),0);};assert.equal(run('SAMPLING MASTER','SAMPLING MASTER | 30275'),30275);assert.equal(run('BASIC','SAMPLING MASTER | 30275'),30275);});
test('200-hour salary follows actual hours, PF and EMI',()=>{const a=withTotals({...emptyMonth(employee.id,month),days:Array.from({length:31},(_,k)=>({day:k+1,manualIn:'',manualOut:'',shift:'GN',first:k<25?'P':'A',second:k<25?'P':'A',ot:'',late:'',workHours:k<24?'08:00':k===24?'06:00':''}))});const loan=record('loan',{amount:1200,emi:500,startMonth:month,kind:'Loan'}),c=makeCalculator(salaryData(a,[profile,loan],{...defaultHrSettings,salaryBasis:'hours'}),defaultRules('manual'),month)(employee);assert.equal(c.hr.workingHours,198);assert.equal(c.result.gross,19800);assert.equal(c.result.deductions.find(d=>d.label==='PF').amount,1800);assert.equal(c.result.deductions.find(d=>d.label==='LOAN').amount,500);assert.equal(c.hr.employerPF,1800);assert.equal(c.result.net,17500);});
test('Short-hour deduction does not duplicate absent-day deduction',()=>{const a=withTotals(emptyMonth(employee.id,month));a.days[0]={...a.days[0],first:'P',second:'P',workHours:'07:00',shortHours:'01:00'};a.days[1]={...a.days[1],first:'A',second:'A',shortHours:'08:00'};const calc=makeCalculator(salaryData(withTotals(a),[{...profile,data:{...profile.data,pf:false}}],{...defaultHrSettings,shortDeduction:'hourly'}),defaultRules('manual'),month)(employee);assert.equal(calc.result.deductions.find(d=>d.label==='SHORT HOURS').amount,100);});
test('Paid/unpaid leave follows configured leave type',()=>{let a=emptyMonth(employee.id,month);a.days[0]={...a.days[0],first:'CL',second:'CL'};a=withTotals(a);const c=makeCalculator(salaryData(a,[profile,record('leave-types',{code:'CL',paid:false},{employeeId:''})],defaultHrSettings),defaultRules('manual'),month)(employee);assert.equal(c.payableDays,0);assert.equal(c.result.gross,0);});
test('Effective revision is prorated within month',()=>{let a=emptyMonth(employee.id,'2026-09');a.days=a.days.map(d=>({...d,first:'P',second:'P',workHours:'08:00'}));a=withTotals(a);const revision=record('revision',{effectiveDate:'2026-09-16',previousSalary:20000,revisedSalary:24000,basic:24000,hra:0,conveyance:0,other:0});const c=makeCalculator(salaryData(a,[{...profile,data:{...profile.data,pf:false}},revision],defaultHrSettings),defaultRules('manual'),'2026-09')(employee);assert.equal(c.result.gross,22000);});
test('Approval becomes stale when attendance changes',()=>{const a=emptyMonth(employee.id,month);a.revision=3;const approval=record('attendance-approval',{month,attendanceRevision:2});const c=makeCalculator(salaryData(a,[profile,approval],{...defaultHrSettings,requireAttendanceApproval:true}),defaultRules('manual'),month)(employee);assert.equal(c.hr.pendingApproval,true);approval.data.attendanceRevision=3;assert.equal(makeCalculator(salaryData(a,[profile,approval],{...defaultHrSettings,requireAttendanceApproval:true}),defaultRules('manual'),month)(employee).hr.pendingApproval,false);});
test('Loan scheduling excludes current saved payroll recovery',()=>{const loan=record('loan',{amount:1000,emi:400,kind:'Loan'});const payment=record('loan-payment',{loanId:loan.id,month,amount:400,sourceSalary:employee.id+':'+month});assert.equal(loanOutstanding(loan,[loan,payment],month),1000);assert.equal(loanOutstanding(loan,[loan,payment],'2026-11'),600);assert.equal(loanOutstanding(loan,[loan,payment]),600);});
test('A skipped month takes no instalment and the balance carries forward',()=>{const loan=record('loan',{amount:1000,emi:400,kind:'Advance',startMonth:'2026-10',skipMonths:'2026-11, 2027-01'});assert.equal(loanInstallment(loan,[loan],'2026-10'),400);assert.equal(loanInstallment(loan,[loan],'2026-11'),0);const p1=record('loan-payment',{loanId:loan.id,month:'2026-10',amount:400,sourceSalary:employee.id+':2026-10'});assert.equal(loanInstallment(loan,[loan,p1],'2026-12'),400);const p2=record('loan-payment',{loanId:loan.id,month:'2026-12',amount:400,sourceSalary:employee.id+':2026-12'});assert.equal(loanInstallment(loan,[loan,p1,p2],'2027-01'),0);assert.equal(loanInstallment(loan,[loan,p1,p2],'2027-02'),200);});
test('Private compliance master: path from env, tolerant parsing, no file means no rows',()=>{const {privateFilePath,parseComplianceEmployees}=require(lib+'/rachi-private-data.ts');assert.equal(privateFilePath({}),undefined);assert.equal(privateFilePath({PAYROLL_DATA_DIR:'/d/'}),'/d/private/rachi-employee-master-data.json');assert.equal(privateFilePath({RACHI_PRIVATE_FILE:'/x/y.json',PAYROLL_DATA_DIR:'/d'}),'/x/y.json');assert.deepEqual(parseComplianceEmployees('not json'),[]);assert.deepEqual(parseComplianceEmployees('{}'),[]);const r=parseComplianceEmployees(JSON.stringify([{paycode:' 7 ',group:'ADMIN',basic:'100',rateTotal:100},{group:'x'},null]));assert.equal(r.length,1);assert.equal(r[0].paycode,'7');assert.equal(r[0].basic,100);assert.equal(r[0].uan,'');});
test('Tax bands calculate marginal tax from company rules',()=>{const rules={...defaultHrSettings,tdsMode:'slabs',taxSlabs:[{upTo:250000,rate:0},{upTo:500000,rate:5},{upTo:1e12,rate:20}],taxCessPct:4};assert.equal(annualTax(450000,rules),10400);assert.equal(annualTax(0,rules),0);});
test('Calendar service and full settlement include unpaid expenses and remaining loans',()=>{assert.deepEqual(servicePeriod('2020-02-29','2025-02-28'),{years:5,months:0});const loan=record('loan',{amount:1000,emi:400,kind:'Loan'}),expense=record('expenses',{date:'2026-10-01',amount:500,method:'Direct'}),exit=record('exit',{requestDate:'2026-10-01',lastWorkingDate:'2026-10-31',noticeDays:30,leaveDays:2,adjustment:100});const salary={employeeId:employee.id,month,sourceDataset:'manual',payableDays:30,gross:20000,totalDeductions:1000,net:19000,earnings:[{label:'Basic',rate:20000,amount:20000}],deductions:[]};const s=calculateSettlement(employee,exit,salary,undefined,[loan,expense],{...defaultHrSettings,gratuityDays:0});assert.equal(s.loanRecovery,1000);assert.equal(s.expenseReimbursement,500);assert.equal(s.leaveEncashment,1333.33);assert.equal(s.finalPayable,19933.33);assert.equal(s.pending.length,0);assert.ok(calculateSettlement(employee,exit,undefined,undefined,[],defaultHrSettings).pending.length);});
test('Reports use selected month and saved payroll',()=>{const salary={employeeId:employee.id,month:'2027-02',sourceDataset:'manual',payableDays:20,gross:10000,totalDeductions:500,net:9500,earnings:[{label:'Basic',amount:10000}],deductions:[{label:'PF',amount:500}],workingHours:160};const r=buildHrReport('salary-slip',[employee],[],[salary],[],defaultHrSettings,{from:'2027-02-01',to:'2027-02-28',group:'employee'});assert.ok(r.slips[0].title.includes('2027-02'));assert.equal(r.slips[0].net,9500);assert.equal(r.slips[0].details.find(x=>x[0]==='Working hours')[1],160);});
test('Leave ledger accepts special and unpaid leave',()=>{assert.equal(monthSchema.parse(emptyMonth(employee.id,month)).leaveLedger.length,8);});
test('Read-only original and granular module permissions',()=>{assert.equal(canHr({admin:true,readonly:true,username:'admin01',permissions:{datasets:['*'],units:['*'],modules:{}}},'payroll','edit'),false);assert.equal(canHr({admin:false,username:'hr',permissions:{datasets:['manual'],units:['QA'],modules:{leave:['view','approve']}}},'payroll'),false);});

test('Hours salary pays configured leave but separates OT from base',()=>{let a=emptyMonth(employee.id,month);a.days[0]={...a.days[0],first:'P',second:'P',workHours:'10:00',ot:'02:00'};a.days[1]={...a.days[1],first:'CL',second:'CL'};a=withTotals(a);const r={...profile,data:{...profile.data,pf:false,ot:true,otRate:100}};const c=makeCalculator(salaryData(a,[r],{...defaultHrSettings,salaryBasis:'hours'}),defaultRules('manual'),month)(employee);assert.equal(c.hr.workingHours,10);assert.equal(c.hr.basePayHours,16);assert.equal(c.hr.paidLeaveHours,8);assert.equal(c.result.gross,1800);});
test('Unit-specific shift overrides shared shift and validates OT ranges',()=>{const {unitShifts,parseOtBands}=require(lib+'/hr-shifts.ts');const data={code:'Q',name:'QA Shift',start:'09:00',end:'18:00',lunch:60,tea:0,grace:10,earlyGrace:5,requiredHours:8,halfHours:4,fullHours:8,otBands:'',offBands:''};const shared=record('shifts',data,{employeeId:'',unit:''}),local=record('shifts',{...data,start:'10:00'},{employeeId:'',unit:'QA'});assert.equal(unitShifts([], [shared,local],'QA')[0].start,600);assert.equal(unitShifts([], [shared,local],'OTHER')[0].start,540);assert.throws(()=>parseOtBands('0 | 60 | 60\n30 | 90 | 90'),/overlap/);});
test('Finance includes direct expenses without doubling payroll reimbursements',()=>{const salary={employeeId:employee.id,month,sourceDataset:'manual',payableDays:20,gross:10500,totalDeductions:0,net:10500,earnings:[{label:'Basic',amount:10000},{label:'REIMBURSEMENT',amount:500}],deductions:[],employerPF:1200,employerESI:300};const direct=record('expenses',{date:'2026-10-02',month,amount:100,method:'Direct'},{status:'paid'}),payroll=record('expenses',{date:'2026-10-02',month,amount:500,method:'Payroll'},{status:'paid'}),budget=record('budgets',{year:2026,amount:20000},{employeeId:''});const report=buildHrReport('finance',[employee],[],[salary],[direct,payroll,budget],defaultHrSettings,{from:'2026-10-01',to:'2026-10-31',group:'employee'});assert.equal(report.summary['Total employee cost'],12100);assert.equal(report.summary['Annual budget'],20000);assert.equal(report.summary['Budget less actual'],7900);});
test('A full 24-hour explicit punch span is retained without truncation',()=>{const d=calcPunchDay({in:'',out:'',punches:parsePunchText('IN 00:00, OUT 00:00 +1'),shift:defaultShift,off:false,holiday:false,otAllowed:true,deduct:0});assert.equal(d.workHours,'24:00');});
// ---- Time Updation against the original software (KISHOR EXPORT): the machines' raw punches of 2026-09-23 (the one day of them in its archive) and the
// original's own processed day for the same punches, plus the Attendance Register it printed for one employee (Oct-2026, days 1-15).
const {processMonth,monthFigures,shiftRulesFrom,marksOf,paidDaysFromHours,toMin}=require(lib+'/time-calc.ts'),{alternatingPunches,lenientPunches}=require(lib+'/multi-punch.ts'),{dutyDays}=require(lib+'/biometric.ts');
const GN={...defaultShift,breakPolicy:'fixed'};
const GN2={...shiftRulesFrom([{values:{sft_code:'2',sft_name:'GN2',sft_bg:'07:30',sft_en:'17:30',sft_lunch:'30',sft_tea:'15',sft_lateg:'15',sf_befp:'60',hf_day:'180',fl_day:'360'}}],[])[0],breakPolicy:'fixed'};
const rawDay=(shift,times)=>calcPunchDay({in:'',out:'',punches:alternatingPunches(times.split(' ')),shift,off:false,holiday:false,otAllowed:false,deduct:0});
test("Machine punches come out as the original's processed day: pairs, odd counts, half days, tea breaks",()=>{
 // [shift, punches, work hours, late, marks] exactly as the original's tables gave them for the same punches
 for(const [shift,punches,hours,late,marks] of [
  [GN,'09:56 20:27','09:31','00:56','P-P'],[GN,'10:48 23:50','12:02','01:48','P-P'],[GN,'09:06 21:50','11:44','','P-P'],[GN,'09:01 18:32','08:31','','P-P'],
  [GN,'14:01 18:23','04:22','','A-P'],[GN,'09:02 14:11','04:09','','P-A'],[GN,'12:15 21:46','08:31','','A-P'],[GN,'10:03 12:49','02:46','01:03','A-A'],[GN,'16:50 19:34','02:44','','A-A'],[GN,'09:00 11:18','02:18','','A-A'],
  [GN,'11:25 17:46 18:09 21:43','08:55','02:25','P-P'],[GN,'09:56 16:15 16:33 19:01','07:47','00:56','P-P'],[GN,'10:19 14:08 14:26 19:15','07:38','01:19','P-P'],[GN,'09:40 13:24 13:48 19:10','08:30','00:40','P-P'],
  [GN,'09:26 17:45 18:18 19:14','08:15','00:26','P-P'],[GN,'10:35 15:44 15:46 19:13','07:36','01:35','P-P'],[GN,'09:11 09:45 09:47 19:44','09:31','','P-P'],
  [GN,'11:17 13:23 14:26 16:59 17:24 19:25','06:17','02:17','P-P'],[GN,'08:24 12:20 12:30 15:32 15:40 20:14','10:32','','P-P'],[GN,'11:36 13:18 13:53 17:55 18:14 21:32','08:37','02:36','P-P'],[GN,'10:06 13:21 14:15 16:57 17:20 19:17','07:33','01:06','P-P'],
  [GN,'11:05 13:33 14:14 17:49 18:18 20:07 20:13 21:32','08:38','02:05','P-P'],[GN,'09:44 10:32 10:50 16:11 16:20 18:44 18:52 21:55','10:36','00:44','P-P'],
  // an odd number of punches: one stretch from the first to the last, the lunch taken off, the punches between ignored
  [GN,'11:16 13:37 18:32 19:18 20:52','08:36','02:16','P-P'],[GN,'09:33 13:21 18:52 19:13 20:14','09:41','00:33','P-P'],[GN,'10:29 13:36 14:14 21:53 21:54','10:25','01:29','P-P'],[GN,'10:18 21:49 22:26','11:08','01:18','P-P'],
  // shift GN2: lunch 30 and a tea break of 15 on each side of it
  [GN2,'07:44 17:35','08:51','','P-P'],[GN2,'08:00 17:10','08:10','00:30','P-P']]){
  const d=rawDay(shift,punches);assert.equal(d.workHours,hours,punches+' hours');assert.equal(d.late,late,punches+' late');assert.equal(d.first+'-'+d.second,marks,punches+' marks');}
});
test('A day with a missing punch is worked out but stays reported as incomplete',()=>{
 const odd=rawDay(GN,'11:16 13:37 18:32 19:18 20:52');assert.ok(odd.punchIssues.length);assert.equal(odd.workHours,'08:36');
 assert.equal(lenientPunches(alternatingPunches(['09:00']),analysePunches(alternatingPunches(['09:00']))),null);
 const one=rawDay(GN,'10:06');assert.equal(one.first,'MS');assert.equal(one.second,'MS');assert.equal(one.workHours,'');assert.equal(one.late,'01:06');
});
test('Punches a minute or two apart all count (the original keeps them)',()=>{
 const days=dutyDays(['2026-10-01 09:00','2026-10-01 09:01','2026-10-01 18:00','2026-10-02 08:55','2026-10-02 08:56'],()=>({start:540,end:1080}));
 const a=days.get('2026-10-01'),b=days.get('2026-10-02');assert.equal(a.in,'09:00');assert.equal(a.out,'18:00');assert.equal(a.punches.length,3);
 assert.equal(b.in,'08:55');assert.equal(b.out,'08:56');assert.equal(b.punches.length,2);
});
test("Duty days follow the original: the Before Punch limit between two days, a lone punch is the in time before lunch and the out time after it",()=>{
 const gn=()=>defaultShift;   // 09:00-18:00, lunch 60 (13:00), Before Punch 120
 let days=dutyDays(['2026-10-05 06:45','2026-10-05 23:40','2026-10-06 07:40','2026-10-06 17:35'],gn);
 assert.equal(days.get('2026-10-04').out,'06:45');assert.equal(days.get('2026-10-04').in,'');   // before 07:00: the previous day's
 assert.equal(days.get('2026-10-05').out,'23:40');assert.equal(days.get('2026-10-05').in,'');
 assert.equal(days.get('2026-10-06').in,'07:40');assert.equal(days.get('2026-10-06').out,'17:35');
 days=dutyDays(['2026-10-05 10:06','2026-10-06 12:55','2026-10-07 13:30'],gn);
 assert.equal(days.get('2026-10-05').in,'10:06');assert.equal(days.get('2026-10-05').out,'');assert.equal(days.get('2026-10-06').in,'12:55');assert.equal(days.get('2026-10-07').in,'');assert.equal(days.get('2026-10-07').out,'13:30');
 // a shift with no Before Punch setting keeps 4 hours
 days=dutyDays(['2026-10-05 06:00','2026-10-05 18:00'],()=>({start:540,end:1080}));assert.equal(days.get('2026-10-05').in,'06:00');
});
test("Marks by the time inside the shift window and paid days from the hours, as the original does",()=>{
 setActiveRules(rulesFrom({marksBasis:'shift-window',halfDayMinutes:0,fullDayMinutes:0,postLunchRuleOn:false,preLunchRuleOn:false,lateMode:'original',oddPunchMode:'original',postLunchFirstHalf:true}));   // the original's own rule (the company's 5:30 full day and the arrival-after-lunch rule are switched off here)
 assert.deepEqual(marksOf(637,878,GN),['P','A']);assert.deepEqual(marksOf(841,1103,GN),['A','P']);assert.deepEqual(marksOf(603,769,GN),['A','A']);assert.deepEqual(marksOf(540,1080,GN),['P','P']);
 setActiveRules(rulesFrom({marksBasis:'shift-window',halfDayMinutes:0,fullDayMinutes:0,postLunchRuleOn:false,preLunchRuleOn:false,lateMode:'original',oddPunchMode:'original',postLunchFirstHalf:true}));
 // the original's own months: a whole day per 8 hours, then from 166 minutes left over half a day and from 339 a whole one (2427 months with hours, 4 differ)
 assert.equal(paidDaysFromHours(0),0);assert.equal(paidDaysFromHours(165),0);assert.equal(paidDaysFromHours(166),0.5);assert.equal(paidDaysFromHours(338),0.5);assert.equal(paidDaysFromHours(339),1);
 assert.equal(paidDaysFromHours(5492),11.5);assert.equal(paidDaysFromHours(4800+165),10);assert.equal(paidDaysFromHours(4800+166),10.5);assert.equal(paidDaysFromHours(4800+339),11);
 // paid leave of the month is paid on top of the days the hours make; weekly offs and holidays are not added when there are hours
 const leaveMonth=Array.from({length:3},(_,k)=>({day:k+1,manualIn:'',manualOut:'',shift:'GN',first:k<2?'P':'CL',second:k<2?'P':'CL',workHours:k<2?'08:00':'',ot:'',late:''}));
 assert.equal(monthFigures(leaveMonth).payable,3);assert.equal(monthFigures([...leaveMonth,{day:4,manualIn:'',manualOut:'',shift:'GN',first:'WO',second:'WO',ot:'',late:''}]).payable,3);
 assert.equal(monthFigures([{day:1,manualIn:'',manualOut:'',shift:'GN',first:'P',second:'P',ot:'',late:''},{day:2,manualIn:'',manualOut:'',shift:'GN',first:'WO',second:'WO',ot:'',late:''}]).payable,2);
 // on-duty days without hours of their own are paid on top, those with hours are in the hours already
 const od=(hours)=>[{day:1,manualIn:'',manualOut:'',shift:'GN',first:'P',second:'P',workHours:'08:00',ot:'',late:''},{day:2,manualIn:'',manualOut:'',shift:'GN',first:'OD',second:'OD',workHours:hours,ot:'',late:''}];
 assert.equal(monthFigures(od('')).payable,2);assert.equal(monthFigures(od('08:00')).payable,2);
});
test("Oct-2026 of one employee comes out as the original's Attendance Register printed it",()=>{
 const printed=[[1,'11:27','19:43','06:23','02:27','P-P'],[2,'','','','','A-A'],[3,'10:37','14:38','03:01','01:37','P-A'],[4,'','','','','WO-WO'],[5,'10:20','18:57','07:37','01:20','P-P'],[6,'10:30','19:27','07:57','01:30','P-P'],
  [7,'10:38','19:28','07:50','01:38','P-P'],[8,'10:24','19:57','07:38','01:24','P-P'],[9,'10:00','20:12','08:03','01:00','P-P'],[10,'10:11','19:56','08:05','01:11','P-P'],[11,'10:20','18:06','06:46','','WO-WO'],
  [12,'10:42','21:07','09:21','01:42','P-P'],[13,'09:57','21:10','10:13','00:57','P-P'],[14,'10:08','19:48','08:38','01:08','P-P'],[15,'10:06','','','01:06','MS-MS']];
 // the breaks that explain the printed hours are entered as the day's deduction (the lunch is taken off by the shift)
 const days=Array.from({length:31},(_,k)=>{const d=k+1,p=printed.find(x=>x[0]===d),a=toMin(p?.[1]),b=toMin(p?.[2]);let deduct=0;
  if(a!=null&&b!=null){const inside=b-a-Math.max(0,Math.min(b,840)-Math.max(a,780));deduct=Math.max(0,inside-toMin(p[3]));}
  return {day:d,manualIn:'',manualOut:'',machineIn:p?.[1]||'',machineOut:p?.[2]||'',shift:'GN',first:'',second:'',ot:'',late:'',deduct};});
 const out=processMonth('2026-10',days,{doj:'2024-06-22',dol:'',daily:false,otAllowed:false,shiftName:'GN',offDays:new Set([4,11,18,25]),holidays:new Set(),weeklyOffMinimum:3},()=>GN);
 for(const p of printed){const d=out[p[0]-1];assert.equal(d.workHours||'',p[3],'day '+p[0]+' hours');assert.equal(d.late||'',p[4],'day '+p[0]+' late');assert.equal(d.first+'-'+d.second,p[5],'day '+p[0]+' status');}
 assert.equal(out[24].first+'-'+out[24].second,'WO*-WO*');assert.equal(out[17].first,'WO');assert.equal(out[15].first+'-'+out[15].second,'A-A');
 const f=monthFigures(out);assert.equal(f.worked,10.5);assert.equal(f.weeklyOff,3);assert.equal(f.payable,11.5);assert.equal(f.work,91*60+32);assert.equal(f.late,17*60);
});
// ---- The original's machine table (tbmachine of its shared database "osps") regrouped by month for the Multi Punch Report (lib/raw-punch-rows.ts).
const {collectRows,finishMonth}=require(lib+'/raw-punch-rows.ts');
test('Machine rows are grouped by month, card and day: every punch of the day, sorted, each minute once',()=>{
 const at={card:0,date:1,time:2};const acc=new Map();
 const row=(card,date,time)=>[card,date,time];
 // rows of two parts, out of date order, a minute recorded twice, a one-digit hour, a time only in the date column, rows that cannot be used
 collectRows(acc,[row('20014','2026-08-03T13:44:00.0000000','13:44'),row('20014','2026-08-03T10:45:00.0000000','10:45'),row('20014','2026-08-03T14:01:00.0000000','14:01'),row('20014','2026-08-04T09:05:00.0000000','9:05'),row(' 20014 ','2026-08-03T10:45:00.0000000','10:45')],at);
 collectRows(acc,[row('20014','2026-08-03T21:15:00.0000000','21:15'),row('20014','2026-08-03T21:14:00.0000000','21:14'),row('21438','2026-09-01T19:51:00.0000000',''),row('','2026-08-03T10:00:00.0000000','10:00'),row('20014','not a date','10:00'),row('20014','2026-08-05T00:00:00.0000000','xx')],at);
 assert.deepEqual([...acc.keys()].sort(),['2026-08','2026-09']);
 assert.deepEqual(finishMonth(acc.get('2026-08')),{'20014':{'03':'10:45,13:44,14:01,21:14,21:15','04':'09:05'}});
 assert.deepEqual(finishMonth(acc.get('2026-09')),{'21438':{'01':'19:51'}});
});
test('Night duty: next-day arrival after 10:05 deducts 1.5 h, from 12:00 the whole night duty',()=>{
 const {nightDeduct}=require(lib+'/time-calc.ts');
 const day=(n,i,o)=>({day:n,manualIn:'',manualOut:'',machineIn:i,machineOut:o,shift:'',first:'',second:'',ot:'',late:''});
 const night=day(1,'23:30','03:00');
 assert.equal(nightDeduct(night,day(2,'09:30','18:00')),0);
 assert.equal(nightDeduct(night,day(2,'10:05','18:00')),0);
 assert.equal(nightDeduct(night,day(2,'10:30','18:00')),90);
 assert.equal(nightDeduct(night,day(2,'13:00','18:00')),210);          // 23:30 -> 03:00 = 3.5 h
 assert.equal(nightDeduct(day(1,'09:00','18:00'),day(2,'13:00','18:00')),0);   // no night duty before
 assert.equal(nightDeduct(undefined,day(2,'13:00','18:00')),0);
});test('Minimum wage classes follow the Jharkhand notification of April 2026',()=>{
 const {wageClassOf,MIN_WAGE_CLASSES}=require(lib+'/min-wage.ts');
 const c=v=>wageClassOf(v)?.name||null;
 assert.equal(c('TAILOR'),'Skilled');assert.equal(c('Sewing Operator'),'Skilled');assert.equal(c('HELPER'),'Semi Skilled');assert.equal(c('Assistant Tailor'),'Semi Skilled');
 assert.equal(c('SWEEPER'),'Unskilled');assert.equal(c('thread cutter'),'Unskilled');assert.equal(c('PACKER'),'Clerical');assert.equal(c('Mechanic'),'Highly Skilled');
 assert.equal(c('H.R. EXECUTIVE'),null);assert.equal(c(''),null);
 assert.deepEqual(MIN_WAGE_CLASSES.map(x=>x.min),[12155,12756,16817,null,19391]);
});test('Ranchi 5-day scheme: Unit 3, net above 7000, present on 40% of the days so far',()=>{
 const {fiveDay,elapsed}=require(lib+'/ranchi-rules.ts');
 const e=(loc)=>({id:'e',location:loc});
 const att=(n)=>({days:Array.from({length:30},(_,i)=>({day:i+1,manualIn:'',manualOut:'',shift:'',first:i<n?'P':'A',second:i<n?'P':'A',ot:'',late:''}))});
 const sal=(net,paid=20)=>({net,payableDays:paid,gross:paid*500,deductions:[]});
 assert.equal(elapsed('2026-09','2026-09-10'),10);assert.equal(elapsed('2026-09','2026-10-20'),30);assert.equal(elapsed('2026-11','2026-10-20'),0);
 assert.equal(fiveDay(e('UNIT 3'),'2026-09',att(20),sal(8000),'2026-09-30').eligible,true);
 assert.equal(fiveDay(e('Unit-3'),'2026-09',att(20),sal(8000),'2026-09-30').eligible,true);
 assert.equal(fiveDay(e('UNIT 2'),'2026-09',att(20),sal(8000),'2026-09-30').eligible,false);
 assert.equal(fiveDay(e('UNIT 3'),'2026-09',att(20),sal(7000),'2026-09-30').eligible,false);      // not ABOVE 7000
 assert.equal(fiveDay(e('UNIT 3'),'2026-09',att(11),sal(8000),'2026-09-30').eligible,false);      // 11 of 30 days is under 40%
 assert.equal(fiveDay(e('UNIT 3'),'2026-09',att(12),sal(8000),'2026-09-30').eligible,true);       // 12 of 30 = 40%
 assert.equal(fiveDay(e('UNIT 3'),'2026-09',att(4),sal(8000),'2026-09-10').eligible,true);        // 4 of the 10 days so far
 assert.equal(fiveDay(e('UNIT 3'),'2026-09',att(20),sal(8000,5),'2026-09-30').eligible,false);    // not more than 5 paid days
 assert.equal(fiveDay(e('UNIT 3'),'2026-09',att(20),undefined,'2026-09-30').eligible,false);
});test('Half-day marks of the Present Report screenshots (shift GN 09:00-18:00, lunch 60, full day 6 h inside the shift, half day 3 h)',()=>{
 const {calcPunchDay,defaultShift}=require(lib+'/time-calc.ts');
 const m=(i,o)=>{const r=calcPunchDay({in:i,out:o,shift:defaultShift,off:false,holiday:false,otAllowed:false,deduct:0});return r.first+'-'+r.second;};
 assert.equal(m('09:09','13:27'),'P-A');   // BAHADUR KHAN: came at 9, left at 1:27
 assert.equal(m('14:41','20:14'),'A-P');   // SUNNY KUMAR: came at 2:41
 assert.equal(m('12:00','21:34'),'P-P');   // 6 hours inside the shift window: a full day
 assert.equal(m('12:01','21:34'),'A-P');   // 1 minute later: 5 h 59 min inside, so the second half only
 assert.equal(m('12:21','00:44'),'A-P');
 assert.equal(m('17:16',''),'MS-MS');      // one punch
 assert.equal(m('09:46','19:02'),'P-P');
});test('Automatic lay-off: a department rule marks LO only on days the employee did not come',()=>{
 const {processMonth,defaultShift}=require(lib+'/time-calc.ts'),{layoffDays}=require(lib+'/layoff-rules.ts');
 const rules=[{id:'r',department:'CUTTING',from:'2026-10-05',to:'2026-10-09',note:'',createdAt:'',by:''},{id:'s',department:'PACKING',from:'2026-10-05',to:'2026-10-09',note:'',createdAt:'',by:''}];
 assert.deepEqual([...layoffDays(rules,'CUTTING','2026-10')],[5,6,7,8,9]);assert.deepEqual([...layoffDays(rules,'STITCHING','2026-10')],[]);assert.deepEqual([...layoffDays(rules,'CUTTING','2026-11')],[]);
 const day=(n,i='',o='')=>({day:n,manualIn:'',manualOut:'',machineIn:i,machineOut:o,shift:'GN',first:'',second:'',ot:'',late:''});
 const days=Array.from({length:31},(_,k)=>k+1===6?day(6,'09:00','18:00'):day(k+1));
 const job=(lay)=>({doj:'2020-01-01',dol:'',daily:false,otAllowed:false,shiftName:'GN',offDays:new Set([4,11,18,25]),holidays:new Set(),weeklyOffMinimum:3,layoffDays:lay});
 const out=processMonth('2026-10',days,job(layoffDays(rules,'CUTTING','2026-10')),()=>defaultShift);
 const m=(d)=>out[d-1].first+'-'+out[d-1].second;
 assert.equal(m(5),'LO-LO');assert.equal(m(6),'P-P');assert.equal(m(7),'LO-LO');assert.equal(m(9),'LO-LO');assert.equal(m(10),'A-A');   // 6 Oct: he came to work
 const none=processMonth('2026-10',days,job(undefined),()=>defaultShift);assert.equal(none[4].first,'A');       // without a rule nothing changes
 // a Sunday inside the period stays a weekly off
 const sun=processMonth('2026-10',days,job(new Set([4,5])),()=>defaultShift);assert.ok(sun[3].first.startsWith('WO'));assert.equal(sun[4].first,'LO');
});test('The HR Dashboard is the home page of a login that may open it',()=>{
 const {firstScreen,HOME_SCREEN,SUPER_ADMIN}=require(lib+'/access.ts');
 const perms=(modules)=>({datasets:['*'],units:['*'],modules});
 assert.equal(HOME_SCREEN,'hr/dashboard');
 assert.equal(firstScreen({username:SUPER_ADMIN,role:'superadmin',admin:true,permissions:perms({})}),'hr/dashboard');
 // a User without the dashboard right lands on the first screen it has (Employee Entry here), never on the dashboard
 const u=firstScreen({username:'u1',role:'user',admin:false,permissions:perms({'master/employee':['view']})});
 assert.notEqual(u,'hr/dashboard');
});test('Employee Entry Excel: the downloaded workbook uploads as no change; an edited cell changes only that field',()=>{
 const x=require(lib+'/employee-excel.ts');const {emptyEmployee}=require(lib+'/payroll.ts');
 const mk=(i,name)=>({...emptyEmployee(),id:'00000000-0000-4000-8000-00000000000'+i,paycode:'P'+i,name,dataset:'om_01_26',sourceKey:String(100+i),department:'CUTTING',location:'UNIT 3',doj:'2025-04-01',resignDate:'2100-01-01'});
 const emps=[mk(1,'ANITA'),mk(2,'BABLI')];
 const lists={tbdep:[{code:'1',name:'CUTTING'},{code:'2',name:'STITCHING'}],tblocation:[{code:'1',name:'UNIT 3'}],tbsubcmp:[],tbdephead:[],tbdes:[{code:'5',name:'HELPER'}],tbcat:[],tbsalg:[],tblvgrade:[],tbshift:[],tbbank:[]};
 const empRow=(code)=>({emp_code:code,emp_sex:'1',emp_marital:'0',emp_bg:'0',emp_relg:'0',emp_act:'0',sal_mode:'0',pay_mode:'2',dep_code:'1',loc_code:'1',des_code:'',pf_alw:'1',esi_alw:'0',pf_no:'PF-1',emp_doc:'2025-05-01'});
 const ctx={dataset:'om_01_26',employees:emps,lists,heads:[{code:'1',name:'BASIC'},{code:'2',name:'HRA'}],tables:{tbemp:new Map([['101',empRow('101')],['102',empRow('102')]]),tbemp_exp:new Map(),tbemp_ref:new Map(),tbemp_fam:new Map(),tbemp_nom:new Map()},rates:new Map([['101|1',{rt1:'12000',rt2:'0'}]])};
 const sheets=x.buildSheets(ctx);assert.deepEqual(sheets.map(s=>s.name),['Employees','Salary Rates','Experience','References','Family','Nominees']);
 const grids=Object.fromEntries(sheets.map(s=>[s.name,x.toGrid(s)]));
 // 1. nothing edited: nothing to do
 let r=x.planUpload(ctx,grids);assert.equal(r.plans.length,0);assert.deepEqual(r.errors,[]);
 const col=(sheet,id)=>grids[sheet][0].findIndex(h=>h.endsWith('['+id+']'));
 const edit=JSON.parse(JSON.stringify(grids));
 // 2. new phone, department by name, sex by word, a flag by Yes, a salary rate, a family name
 edit.Employees[1][col('Employees','a:phone')]='9999900000';edit.Employees[1][col('Employees','e:dep_code')]='Stitching';edit.Employees[1][col('Employees','e:emp_sex')]='Male';edit.Employees[1][col('Employees','e:esi_alw')]='Yes';
 edit['Salary Rates'][2][col('Salary Rates','r1:1')]='13500';edit['Salary Rates'][2][col('Salary Rates','r2:2')]='500';edit.Family[1][col('Family','t:f1_name')]='RAM';
 r=x.planUpload(ctx,edit);assert.deepEqual(r.errors,[]);assert.equal(r.plans.length,2);
 const a=r.plans.find(p=>p.key==='101'),b=r.plans.find(p=>p.key==='102');
 assert.equal(a.app.phone,'9999900000');assert.equal(a.app.department,'STITCHING');assert.equal(a.tables.tbemp.dep_code,'2');assert.equal(a.app.sex,'Male');assert.equal(a.tables.tbemp.emp_sex,'0');assert.equal(a.tables.tbemp.esi_alw,'1');
 assert.deepEqual(a.tables.tbemp_fam,{f1_name:'RAM'});assert.equal(a.fields.length,5+0);   // phone, department, sex, ESI, family name
 assert.deepEqual(b.rates,{'1':{rt1:'13500',rt2:'0'},'2':{rt1:'0',rt2:'500'}});
 // 3. wrong words are reported, not guessed; an unknown key is skipped; an empty name is refused
 const bad=JSON.parse(JSON.stringify(grids));bad.Employees[1][col('Employees','e:dep_code')]='NO SUCH DEPT';bad.Employees[1][col('Employees','a:name')]='';bad.Employees[2][col('Employees','key')]='999';bad.Employees[1][col('Employees','a:dob')]='not a date';
 r=x.planUpload(ctx,bad);
 // a department that is not in the list is kept as typed (no restriction); the empty name, the bad date and the existing paycode of a row without its key are reported
 assert.equal(r.errors.length,3);assert.equal(r.created,0);
 const kept=r.plans.find(p=>p.key==='101');assert.equal(kept.app.department,'NO SUCH DEPT');assert.equal(kept.tables.tbemp.dep_code,'');
 // 3b. a row with no Key in the Employees sheet is a NEW employee; its other-sheet rows are tied to it by Paycode
 const fresh=JSON.parse(JSON.stringify(grids));
 const nr=fresh.Employees[1].map(()=> '');nr[col('Employees','a:paycode')]='P9';nr[col('Employees','a:name')]='NEW PERSON';nr[col('Employees','a:phone')]='111';nr[col('Employees','e:dep_code')]='Cutting';fresh.Employees.push(nr);
 const rr=fresh['Salary Rates'][1].map(()=> '');rr[col('Salary Rates','paycode')]='P9';rr[col('Salary Rates','r1:1')]='9000';fresh['Salary Rates'].push(rr);
 r=x.planUpload(ctx,fresh,()=>'00000000-0000-4000-8000-0000000000aa');assert.deepEqual(r.errors,[]);assert.equal(r.created,1);assert.equal(r.plans.length,1);
 const np=r.plans[0];assert.equal(np.isNew,true);assert.equal(np.key,'00000000-0000-4000-8000-0000000000aa');assert.equal(np.app.name,'NEW PERSON');assert.equal(np.app.department,'CUTTING');assert.equal(np.tables.tbemp.dep_code,'1');assert.deepEqual(np.rates,{'1':{rt1:'9000',rt2:'0'}});
 // a row without a name is refused; a new row with an existing paycode is refused
 const noName=JSON.parse(JSON.stringify(grids));const z=noName.Employees[1].map(()=> '');z[col('Employees','a:paycode')]='P8';noName.Employees.push(z);
 r=x.planUpload(ctx,noName);assert.equal(r.created,0);assert.equal(r.errors.length,1);
 // 4. a date typed as dd-mm-yyyy
 assert.equal(x.isoDate('05-10-2026'),'2026-10-05');assert.equal(x.isoDate('2026-10-05'),'2026-10-05');assert.equal(x.isoDate('x'),null);
});test('Holiday marks, holiday eligibility (18 days present) and lay-off',()=>{
 const {applyHolidayMarks,monthFigures,HOLIDAY_MIN_PRESENT}=require(lib+'/time-calc.ts');
 assert.equal(HOLIDAY_MIN_PRESENT,18);
 const day=(n,first,second,extra={})=>({day:n,manualIn:'',manualOut:'',shift:'',first,second,ot:'',late:'',...extra});
 // 1. a holiday of the Holiday Master shows as HD by itself on a day nobody worked or entered; worked / entered days are left alone
 const days=[day(1,'A','A'),day(2,'',''),day(3,'P','P',{machineIn:'09:00',machineOut:'18:00'}),day(4,'EL','EL'),day(5,'A','A',{manualIn:'09:00'}),day(6,'WO','WO')];
 const m=applyHolidayMarks(days,new Set([1,2,3,4,5,6]));
 assert.deepEqual(m.map(d=>d.first),['HD','HD','P','EL','A','WO']);assert.deepEqual(m.map(d=>d.second),['HD','HD','P','EL','A','WO']);
 assert.equal(applyHolidayMarks(days,new Set()),days);
 // 2. holiday benefit only with at least 18 days present (marks path)
 const month=(present,holidays)=>Array.from({length:31},(_,k)=>k<present?day(k+1,'P','P'):k<present+holidays?day(k+1,'HD','HD'):day(k+1,'A','A'));
 const a=monthFigures(month(18,2)),b=monthFigures(month(17,2));
 assert.equal(a.holidayEligible,true);assert.equal(a.payable,20);assert.equal(b.holidayEligible,false);assert.equal(b.payable,17);assert.equal(b.holiday,2);
 assert.equal(monthFigures(month(17,2),17).payable,19,'the minimum is a parameter');
 // hours path: present days come from the hours rule
 const hours=Array.from({length:31},(_,k)=>k<20?day(k+1,'P','P',{workHours:'08:00'}):day(k+1,'A','A'));
 const h=monthFigures(hours);assert.equal(h.present,20);assert.equal(h.holidayEligible,true);assert.equal(h.payable,20);
 // 3. lay-off: LO is its own count, not absent, not present, not paid
 const lo=[...month(10,0).slice(0,10),...Array.from({length:21},(_,k)=>day(11+k,'LO','LO'))];
 const l=monthFigures(lo);assert.equal(l.layoff,21);assert.equal(l.absent,0);assert.equal(l.payable,10);assert.equal(l.present,10);
});test('Smart search: many searches in one box (comma, new line, tab, Excel paste)',()=>{
 const {searcher,splitSearches,searchMatch}=require(lib+'/smart-search.ts');
 assert.deepEqual(splitSearches('101, 102;103\n104\t"a,b" 1,500'),['101',' 102','103','104','"a,b" 1,500']);
 const rows=['101 Ram Kumar Stitching','102 Sita Devi Packing','103 Mohan Lal Cutting','1,500 bonus'];
 const f=q=>rows.filter(searcher(q));
 assert.deepEqual(f('101, 103'),[rows[0],rows[2]]);
 assert.deepEqual(f('101\n102\n999'),[rows[0],rows[1]]);
 assert.deepEqual(f('ram kumar, sita devi'),[rows[0],rows[1]]);   // each part is still an all-words search
 assert.deepEqual(f('"ram kumar", -ram'),[rows[0],rows[1],rows[2],rows[3]].filter((r,i)=>i===0||!/ram/i.test(r)));
 assert.deepEqual(f('1,500'),[rows[3]]);                          // a comma inside a number is not a separator
 assert.equal(rows.filter(searcher(' , ;')).length,4);            // only separators = no filter
 assert.equal(searchMatch('name:ram, dept:packing',['x'],{name:'Mohan',dept:'Packing'}),true);
 assert.equal(searchMatch('ram dept:packing',['ram'],{dept:'Cutting'}),false);   // no comma: unchanged all-must-match
});test('Smart date defaults: local day, month steps, financial year, the company year',()=>{
 const s=require(lib+'/smart-dates.ts');
 assert.equal(s.localISO(new Date(2026,9,18,0,30)),'2026-10-18');   // the local day, not the UTC day
 assert.equal(s.addDays('2026-10-31',1),'2026-11-01');assert.equal(s.addDays('2026-03-01',-1),'2026-02-28');
 assert.equal(s.addMonths('2026-12',1),'2027-01');assert.equal(s.addMonths('2026-01',-1),'2025-12');
 assert.equal(s.monthEnd('2026-02'),'2026-02-28');assert.equal(s.monthEnd('2024-02'),'2024-02-29');
 assert.equal(s.fyStart('2026-10-18'),'2026-04-01');assert.equal(s.fyStart('2026-03-31'),'2025-04-01');assert.equal(s.fyEnd('2026-10-18'),'2027-03-31');
 // a company dataset covers its year plus the next January - March: om_01_26 = 2026-01 .. 2027-03
 assert.equal(s.defaultMonth('om_01_26','2026-10'),'2026-10');assert.equal(s.defaultMonth('om_01_25','2026-10'),'2026-03');assert.equal(s.defaultMonth('om_01_27','2026-10'),'2027-01');assert.equal(s.defaultMonth('manual','2026-10'),'2026-10');assert.equal(s.defaultMonth(undefined,'2026-10'),'2026-10');
 assert.equal(s.defaultDate('om_01_26','2026-10-18'),'2026-10-18');assert.equal(s.defaultDate('om_01_25','2026-10-18'),'2026-03-31');assert.equal(s.defaultDate('om_01_27','2026-10-18'),'2027-01-01');
 assert.deepEqual(s.defaultRange('om_01_26','2026-10-18'),{from:'2026-10-01',to:'2026-10-18'});assert.deepEqual(s.defaultRange('om_01_24','2026-10-18'),{from:'2025-03-01',to:'2025-03-31'});
 const p=Object.fromEntries(s.RANGE_PRESETS.map(x=>[x.id,x.pick('2026-10-18')]));
 assert.deepEqual(p.today,{from:'2026-10-18',to:'2026-10-18'});assert.deepEqual(p.yesterday,{from:'2026-10-17',to:'2026-10-17'});assert.deepEqual(p.month,{from:'2026-10-01',to:'2026-10-18'});assert.deepEqual(p.last,{from:'2026-09-01',to:'2026-09-30'});assert.deepEqual(p.fy,{from:'2026-04-01',to:'2027-03-31'});
});test('Department OT rule: stay after the shift + lunch saved, rounded; disabled rule gives none',()=>{
 const rule={department:'D',enabled:true,minimum:30,step:30,multiplier:1,lunch:60,lunchExtra:true,lunchStep:30,note:'',by:'',at:''};
 const run=(text,r,extra={})=>calcPunchDay({in:'',out:'',punches:parsePunchText(text),shift:defaultShift,off:false,holiday:false,otAllowed:false,deduct:0,otRule:r,...extra});
 const a=run('IN 09:00, OUT 13:00, IN 13:30, OUT 19:35',rule);                       // 95 min after the shift -> 90, lunch 30 min instead of 60 -> 30 extra
 assert.equal(a.ot,'02:00');assert.equal(a.otLunch,'00:30');
 assert.equal(run('IN 09:00, OUT 13:00, IN 13:45, OUT 18:00',rule).ot,'');            // 15 min saved is below the 30 min lunch step
 assert.equal(run('IN 09:00, OUT 19:00',rule).ot,'01:00');                            // in/out only: the lunch is taken as one hour, no lunch extra
 assert.equal(run('IN 09:00, OUT 18:20',rule).ot,'');                                 // 20 min is below the minimum
 assert.equal(run('IN 09:00, OUT 13:00, IN 13:30, OUT 19:35',{...rule,lunchExtra:false}).ot,'01:30');
 assert.equal(run('IN 09:00, OUT 13:00, IN 13:30, OUT 19:35',{...rule,enabled:false}).ot,'');
 assert.equal(run('IN 09:00, OUT 13:00, IN 13:30, OUT 19:35',undefined).ot,'');        // no rule and no OT flag: nothing (old way)
 assert.ok(run('IN 09:00, OUT 17:00',rule,{off:true}).ot!=='');                       // a weekly off worked is OT
 const manual=calcPunchDay({in:'09:00',out:'19:35',shift:defaultShift,off:false,holiday:false,otAllowed:false,deduct:0,otRule:rule});assert.equal(manual.ot,'01:30');
});test('Salary follows the department OT rule: on / no OT / rate; own flag when no rule',()=>{
 const a=withTotals({...emptyMonth(employee.id,month),days:Array.from({length:31},(_,k)=>({day:k+1,manualIn:'',manualOut:'',shift:'GN',first:k<25?'P':'A',second:k<25?'P':'A',ot:k<2?'02:00':'',late:''}))});
 const rule=(o)=>({department:'Tests',enabled:true,minimum:30,step:30,multiplier:1,lunch:60,lunchExtra:true,lunchStep:30,note:'',by:'',at:'',...o});
 const base=(rules)=>{const data={...salaryData(a,[{...profile,data:{...profile.data,pf:false}}],defaultHrSettings),otRules:rules};return makeCalculator(data,defaultRules('manual'),month)(employee);};
 const none=base(undefined);assert.equal(none.otOn,false);assert.equal(none.result.ot.amount,0);      // profile OT flag is off, no rule: no OT
 const one=base([rule({})]);assert.equal(one.otOn,true);assert.equal(one.otHours,4);const hourly=one.result.ot.hourlyRate;assert.ok(hourly>0);
 const onefive=base([rule({multiplier:1.5})]);assert.ok(Math.abs(onefive.result.ot.hourlyRate-hourly*1.5)<0.02);
 assert.equal(base([rule({enabled:false})]).otOn,false);
 assert.equal(base([rule({department:'Other'})]).otOn,false);                                            // another department's rule does not apply
});test('Duty day of the reports: the early punch after a night duty is not the next day\'s first punch; night-duty deduction by the HR rule',()=>{
 const {dutyDays}=require(lib+'/biometric.ts'),{nightDeduct}=require(lib+'/time-calc.ts');
 // VISHAL KASHYAP, 21-22 Oct 2026: out 04:58 on the 22nd is the end of the 21st's duty; he came at 09:56 on the 22nd
 const shift=()=>({start:540,end:1080,lunch:60,halfPresent:120});
 const d=dutyDays(['2026-10-21 09:35','2026-10-21 20:00','2026-10-22 04:58','2026-10-22 09:56'],shift);
 assert.deepEqual(d.get('2026-10-22').punches.map(p=>p.time),['09:56']);assert.equal(d.get('2026-10-21').out,'04:58');
 // HR rule: next-day arrival after 10:05 -> 1.5 h off that day; 09:56 -> nothing; from 12:00 the whole night duty from 23:30
 const day=(n,i,o)=>({day:n,manualIn:'',manualOut:'',machineIn:i,machineOut:o,shift:'GN',first:'',second:'',ot:'',late:''});
 const night=day(7,'09:48','02:14');
 assert.equal(nightDeduct(night,day(8,'10:58','20:48')),90);assert.equal(nightDeduct(night,day(8,'09:56','')),0);
 assert.equal(nightDeduct(night,day(8,'12:30','20:00')),Math.max(90,(2*60+14+1440)-(23*60+30)));
});test('Letters: every line is typed text (override, remove, add lines), amounts in words',()=>{
 const L=require(lib+'/letters.ts');const w=L.LETTERS.warning,o=L.LETTERS.offer;
 assert.equal(L.wordsOf(22000),'Twenty Two Thousand');assert.equal(L.wordsOf(1234567),'Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven');assert.equal(L.inr(1250000),'12,50,000');assert.equal(L.dmy('2026-10-22','.'),'22.10.2026');
 const t=(d,v,x={})=>({...Object.fromEntries(d.parts(v).map(p=>[p.id,p.text])),...x});
 const wv={...w.initial(),name:'अमित कुमार',father:'रमेश कुमार',address:'आगरा\nउत्तर प्रदेश',mobile:'98XXXXXX01',date:'2026-10-22'};
 const wb=L.applyEdits(w.blocks(wv,t(w,wv,{last:'**टाइप की हुई पंक्ति**'})),['p4'],[{id:'x1',after:'p3',text:'नई पंक्ति'},{id:'x2',after:'x1',text:'दूसरी'}]);
 const txt=L.letterText(wb);assert.ok(txt.includes('टाइप की हुई पंक्ति')&&!txt.includes('यदि आप निर्धारित')&&txt.indexOf('नई पंक्ति')>txt.indexOf('अतः इस पत्र')&&txt.indexOf('दूसरी')>txt.indexOf('नई पंक्ति'));
 const ov={...o.initial(),name:'Rohit Kumar',designation:'Center Manager',unit:'Ranchi',ctc:'40000',basic:'26000',hra:'10400',conv:'3600',reportDate:'2026-10-28'};
 const ob=L.applyEdits(o.blocks(ov,t(o,ov)),['c6'],[{id:'x3',after:'c4',text:'A new numbered clause.'}]);
 assert.equal(ob.filter(b=>b.type==='p'&&b.list).length,14);assert.ok(L.letterText(ob).includes('Forty Thousand Rupees only')&&L.letterText(ob).includes('on or before 28.10.2026'));
 assert.equal(L.rich('a **b** c')[1].b,true);
});test('New comers sheet: times, dates, template and upload reading',()=>{
 const {parseClock,parseDate,templateRows,readSheet}=require(lib+'/manual-sheet.ts');
 assert.equal(parseClock(0.378472),'09:05');assert.equal(parseClock('9.05'),'09:05');assert.equal(parseClock(905),'09:05');assert.equal(parseClock('09:05'),'09:05');assert.equal(parseClock('6:30 pm'),'18:30');assert.equal(parseClock(''),undefined);assert.equal(parseClock(null),undefined);assert.equal(parseClock('abc'),null);assert.equal(parseClock('25:00'),null);
 const serial=(Date.UTC(2026,9,5)-Date.UTC(1899,11,30))/864e5;
 assert.equal(parseDate('05-10-2026'),'2026-10-05');assert.equal(parseDate('5/10/2026'),'2026-10-05');assert.equal(parseDate('2026-10-05'),'2026-10-05');assert.equal(parseDate(serial),'2026-10-05');assert.equal(parseDate('31-02-2026'),null);assert.equal(parseDate('x'),null);
 const t=templateRows('2026-10',[{key:'C1',name:'A',doj:'2026-10-20'},{key:'C2',name:'B'}],31);assert.equal(t.length,1+12+31);assert.deepEqual(t[1].slice(0,4),['C1','A','20-10-2026','Tue']);
 const r=readSheet([['x'],['Card No.','Employee Name','Date','Day','In Time','Out Time'],['C1','A','20-10-2026','Tue',0.375,'18:30'],['C1','A','21-10-2026','Wed','',''],['','','','','',''],['C2','B','22-10-2026','Thu','9:xx','18:00']]);
 assert.equal(r.rows.length,3);assert.deepEqual([r.rows[0].inn,r.rows[0].out,r.rows[0].date],['09:00','18:30','2026-10-20']);assert.equal(r.rows[1].inn,undefined);assert.equal(r.rows[2].inn,null);
 assert.ok(readSheet([['a','b'],[1,2]]).error);
});
test('A long duty may pass the days of the month in payable days (hours ÷ 8) but no other total may, and payable stops at twice the days',()=>{
 const {totalsFitMonth,emptyMonth:blank}=require(lib+'/payroll.ts');const t=(o)=>({worked:'',weeklyOff:'',holiday:'',leave:'',payable:'',absent:'',...o});
 assert.equal(totalsFitMonth(t({payable:41.5,worked:22}),31),true);assert.equal(totalsFitMonth(t({payable:62}),31),true);assert.equal(totalsFitMonth(t({payable:62.5}),31),false);
 assert.equal(totalsFitMonth(t({worked:31.5}),31),false);assert.equal(totalsFitMonth(t({absent:32}),31),false);assert.equal(totalsFitMonth(t({}),30),true);
 // the case of the live server: a guard on 11-hour days, 23 Oct on, is over 31 payable days by the hours rule
 const m=blank(employee.id,'2026-10');m.days=m.days.map(d=>({...d,first:'P',second:'P',workHours:'11:00'}));const w=withTotals(m);
 assert.ok(w.totals.payable>31);assert.equal(totalsFitMonth(w.totals,31),true);
});
// ---- Software requirements of the HR team (Attendance, Working Hours, Overtime, Night Duty, Reports): tailors, monthly OT adjustment, odd punches, arrival after lunch, consistency ----
const tc=require(lib+'/time-calc.ts'),mp=require(lib+'/multi-punch.ts'),{settingsSchema}=require(lib+'/hrm.ts');
const pin=(over={})=>setActiveRules(rulesFrom({marksBasis:'shift-window',halfDayMinutes:0,fullDayMinutes:0,postLunchRuleOn:false,preLunchRuleOn:false,lateMode:'original',oddPunchMode:'original',postLunchFirstHalf:true,...over}));
const day=(o={})=>({day:1,manualIn:'',manualOut:'',shift:'GN',first:'',second:'',ot:'',late:'',...o});
const manual=(i,o,tailor)=>tc.calcPunchDay({in:i,out:o,shift:tc.defaultShift,off:false,holiday:false,otAllowed:false,deduct:0,tailor});
test('Tailor: 20 minutes of P-Time from 6:45 of actual duty (not before), apart from the actual hours and not OT; short hours take it into account',()=>{
 pin();const t=manual('08:30','16:30',true),n=manual('08:30','16:30',false);
 assert.equal(t.workHours,'07:00');assert.equal(t.pCredit,'00:20');assert.equal(n.pCredit,undefined);assert.equal(t.shortHours,'00:40');assert.equal(n.shortHours,'01:00');assert.equal(t.ot,'');
 assert.equal(manual('09:00','16:44',true).pCredit,undefined);assert.equal(manual('09:00','16:45',true).pCredit,'00:20');assert.equal(manual('09:00','17:30',true).pCredit,'00:20');
 assert.equal(tc.monthFigures([day({workHours:'07:00',pCredit:'00:20',first:'P',second:'P'})]).work,440);   // present time = actual + credit
 pin({tailorPTimeOn:false});assert.equal(manual('08:30','16:30',true).pCredit,undefined);pin();
});
test('Tailor: night-duty credit of 1:30 for a day worked past 23:30, shown apart, not for others',()=>{
 pin();assert.equal(manual('09:00','23:45',true).nightCredit,'01:30');assert.equal(manual('09:00','23:00',true).nightCredit,undefined);assert.equal(manual('09:00','23:45',false).nightCredit,undefined);
 pin({tailorNightCreditMinutes:60});assert.equal(manual('09:00','23:45',true).nightCredit,'01:00');pin({tailorNightCreditOn:false});assert.equal(manual('09:00','23:45',true).nightCredit,undefined);pin();
 assert.ok(tc.isTailorEmployee({designation:'Tailor Helper'}));assert.ok(tc.isTailorEmployee({department:'SEWING'}));assert.ok(!tc.isTailorEmployee({designation:'Guard',department:'Security'}));
 pin({tailorWords:'cutting'});assert.ok(tc.isTailorEmployee({department:'Cutting'}));assert.ok(!tc.isTailorEmployee({department:'Sewing'}));pin();
});
test('Monthly OT adjustment: extra + tailor night credit cover short hours first, only the positive balance is payable; "none" pays all extra',()=>{
 const days=[day({workHours:'10:00',extraHours:'02:00'}),day({day:2,workHours:'07:00',shortHours:'01:00',nightCredit:'01:30'})];
 const net=tc.otAdjustment(days,'net'),none=tc.otAdjustment(days,'none');
 assert.deepEqual([net.regular,net.extra,net.short,net.nightCredit,net.adjustment,net.net,net.payable,net.shortLeft,net.nightDays],[900,120,60,90,60,150,150,0,1]);
 assert.deepEqual([none.adjustment,none.payable,none.shortLeft],[0,210,60]);
 const short=tc.otAdjustment([day({workHours:'04:00',shortHours:'04:00',extraHours:''}),day({day:2,workHours:'09:00',extraHours:'01:00'})],'net');assert.deepEqual([short.adjustment,short.payable,short.shortLeft],[60,0,180]);   // not enough extra: nothing payable, short hours left
});
test('Odd punches: the unmatched punch is found from the times (not assumed), kept out of the hours and shown; no guess when the times do not decide',()=>{
 const P=(...t)=>t.map(time=>({time,kind:'IN',dayOffset:0}));
 let r=mp.pairOddPunches(P('07:47','07:48','19:48'),5);assert.equal(r.inside,721);assert.equal(r.unmatched,'07:48');assert.deepEqual(r.issues,[]);
 r=mp.pairOddPunches(P('08:00','13:00','14:00','18:00','18:01'),5);assert.equal(r.inside,541);assert.equal(r.unmatched,'18:00');assert.equal(r.pairs.length,2);
 assert.equal(mp.pairOddPunches(P('08:00','12:00','13:00'),5),null);assert.equal(mp.pairOddPunches(P('08:00','12:00'),5),null);assert.equal(mp.pairOddPunches(P('09:00'),5),null);
 const punches=mp.alternatingPunches(['07:47','07:48','19:48']);const calc=()=>tc.calcPunchDay({in:'',out:'',shift:tc.defaultShift,off:false,holiday:false,otAllowed:false,deduct:0,punches});
 pin();let c=calc();assert.ok(c.punchIssues.length>0);assert.equal(c.unmatchedPunch,undefined);   // the original software's way: first to last, reported incomplete
 pin({oddPunchMode:'pairs'});c=calc();assert.deepEqual(c.punchIssues,[]);assert.equal(c.unmatchedPunch,'07:48');assert.ok(c.workHours);assert.notEqual(c.first,'MS');
 const flat=mp.alternatingPunches(['08:00','12:00','13:00']);c=tc.calcPunchDay({in:'',out:'',shift:tc.defaultShift,off:false,holiday:false,otAllowed:false,deduct:0,punches:flat});assert.ok(c.punchIssues.length>0);assert.equal(c.unmatchedPunch,undefined);   // ambiguous: reported, not guessed
 pin();
});
test('Arrival after lunch (rule on by default in the app; the tests pin the original\'s rules, so it is switched on here): 1:30 of work gives one half present, less is absent; the half and the minutes are settings',()=>{
 pin({postLunchRuleOn:false});assert.deepEqual(tc.marksOf(870,990,tc.defaultShift,100),['A','A']);
 pin({postLunchRuleOn:true});assert.deepEqual(tc.marksOf(870,990,tc.defaultShift,100),['P','A']);
 pin({postLunchRuleOn:true});assert.deepEqual(tc.marksOf(870,990,tc.defaultShift,100),['P','A']);assert.deepEqual(tc.marksOf(870,950,tc.defaultShift,80),['A','A']);
 pin({postLunchRuleOn:true,postLunchFirstHalf:false});assert.deepEqual(tc.marksOf(870,990,tc.defaultShift,100),['A','P']);
 pin({postLunchRuleOn:true,postLunchMinutes:150});assert.deepEqual(tc.marksOf(870,990,tc.defaultShift,100),['A','A']);assert.deepEqual(tc.marksOf(540,1080,tc.defaultShift,480),['P','P']);   // a morning arrival is not touched
 pin();
});
test('Consistency check: status against hours, punches against status, hours against the punch list; small differences are ignored',()=>{
 setActiveRules(rulesFrom({marksBasis:'work-hours'}));
 assert.ok(tc.dayConflicts(day({first:'A',second:'A',workHours:'06:30'}),5).some(x=>/A-A but/.test(x)));assert.equal(tc.dayConflicts(day({first:'A',second:'A',workHours:'05:34'}),5).length,0);   // the full day is 5:30 (330 min) + the tolerance
 assert.ok(tc.dayConflicts(day({first:'P',second:'P',workHours:'01:00'}),5).some(x=>/P-P but only/.test(x)));assert.equal(tc.dayConflicts(day({first:'P',second:'P',workHours:'08:00'}),5).length,0);
 assert.ok(tc.dayConflicts(day({machineIn:'09:00',machineOut:'18:00'}),5).includes('Punches without a status'));
 assert.ok(tc.dayConflicts(day({first:'P',second:'P',workHours:'05:00',machineIn:'09:00',machineOut:'10:00',punches:[{time:'09:00',kind:'IN'},{time:'10:00',kind:'OUT'}]}),5).some(x=>/exceed/.test(x)));
 assert.equal(tc.dayConflicts(day({first:'P',second:'A',machineIn:'',machineOut:''}),5).length,1);assert.equal(tc.dayConflicts(day({first:'P',second:'P',workHours:'08:00',manualIn:'09:00',manualOut:'18:00',machineIn:'09:00',machineOut:'18:00'}),5).length,0);
 pin();
});
test('HR Reports: OT Adjustment and Attendance Consistency Check build from saved attendance (imported months are not checked), and the new settings are valid',()=>{
 pin();assert.ok(settingsSchema.parse(defaultHrSettings));
 const m=emptyMonth(employee.id,'2026-10');m.days[0]=day({day:1,workHours:'10:00',extraHours:'02:00',first:'P',second:'P'});m.days[1]=day({day:2,workHours:'07:00',shortHours:'01:00',first:'P',second:'P',nightCredit:'01:30'});m.days[2]=day({day:3,first:'P',second:'P',workHours:'01:00'});
 const opts={from:'2026-10-01',to:'2026-10-31',group:'employee'};
 const ot=buildHrReport('ot-adjust',[employee],[m],[],[],defaultHrSettings,opts);assert.equal(ot.rows.length,1);assert.equal(ot.title,'OT Adjustment (extra vs short hours)');assert.equal(ot.rows[0][ot.columns.indexOf('Payable OT hours')],2.5);assert.equal(ot.rows[0][ot.columns.indexOf('Short hours')],1);
 const none=buildHrReport('ot-adjust',[employee],[m],[],[],{...defaultHrSettings,otAdjustMode:'none'},opts);assert.equal(none.rows[0][none.columns.indexOf('Payable OT hours')],3.5);
 setActiveRules(rulesFrom({marksBasis:'work-hours'}));const ck=buildHrReport('consistency',[employee],[m],[],[],defaultHrSettings,opts);assert.ok(ck.rows.some(r=>String(r[ck.columns.indexOf('Conflict')]).includes('only 01:00')));
 const imported=buildHrReport('consistency',[employee],[{...m,sourceDataset:'om_01_26',sourceKey:'x'}],[],[],defaultHrSettings,opts);assert.equal(imported.rows.length,0);pin();
});
// ---- Miss Punch, Other Destination, Calling Hrs, Incentive, Room Rent, Advance (Manual) ----
const {hrModules}=require(lib+'/hrm.ts');
const away=(place,from,to,over={})=>record('other-destination',{from,to,place,reason:'visit',evidence:'ticket'},over);
test('The six manual entries exist, are saved straight away (no approval step) and are employee entries',()=>{
 for(const key of ['miss-punch','other-destination','calling-hours','incentive','room-rent','advance-manual']){const m=hrModules.find(x=>x.key===key);assert.ok(m,key);assert.ok(m.employee,key);assert.ok(!m.workflow,key);}
 assert.deepEqual(hrModules.find(x=>x.key==='miss-punch').fields.map(f=>f.key),['date','time','reason','note']);
 assert.deepEqual(hrModules.find(x=>x.key==='other-destination').fields.find(f=>f.key==='place').options,['Delhi','Ranchi','Other']);
 assert.ok(hrModules.find(x=>x.key==='other-destination').fields.some(f=>f.key==='evidence'&&!f.required));assert.ok(hrModules.find(x=>x.key==='other-destination').fields.some(f=>f.key==='evidenceFiles'&&f.type==='files'));assert.ok(hrModules.find(x=>x.key==='calling-hours').fields.some(f=>f.key==='evidence'));
});
test('Calling Hrs evidence: a file (JPG / PNG / WebP / PDF) can be attached, the note is optional, other file types and shapes are refused',()=>{
 const {cleanHrData}=require(lib+'/hrm.ts'),mod=hrModules.find(x=>x.key==='calling-hours'),base={date:'2026-10-05',hours:3,work:'Calls'};
 const file={key:'owner/hr-evidence/12345678-1234-1234-1234-123456789abc',name:'calls.pdf',type:'application/pdf',size:1200};
 const ok=cleanHrData(mod,{...base,evidenceFile:JSON.stringify(file)});assert.equal(JSON.parse(ok.evidenceFile).name,'calls.pdf');assert.equal(ok.evidence,'');
 assert.equal(cleanHrData(mod,{...base,evidence:'screenshot'}).evidenceFile,'');
 assert.throws(()=>cleanHrData(mod,{...base,evidenceFile:JSON.stringify({...file,type:'application/zip'})}),/Invalid/);
 assert.throws(()=>cleanHrData(mod,{...base,evidenceFile:'not json'}),/Invalid/);
 assert.throws(()=>cleanHrData(mod,{...base,evidenceFile:JSON.stringify({key:1,name:'x',type:'application/pdf',size:1})}),/Invalid/);
});
test('Staff or worker: designation / department words from the rules; Other Destination days with the present days each one counts',()=>{
 pin();const staff={id:'s',designation:'ASSTT MERCHANDISER',department:'MERCHANDISER'},worker={id:'w',designation:'HELPER',department:'PACKING'};
 assert.ok(tc.isStaffEmployee(staff));assert.ok(!tc.isStaffEmployee(worker));
 const recs=[away('Delhi','2026-10-10','2026-10-12',{employeeId:'s'}),away('Delhi','2026-10-10','2026-10-12',{employeeId:'w'}),away('Ranchi','2026-10-20','2026-10-21',{employeeId:'s'}),away('Ranchi','2026-10-20','2026-10-21',{employeeId:'w'}),away('Delhi','2026-10-25','2026-11-03',{employeeId:'w'}),away('Delhi','2026-10-01','2026-10-02',{employeeId:'w',status:'draft'}),away('Delhi','2026-10-05','2026-10-05',{employeeId:'other'})];
 const s=tc.destinationDays(recs,staff,'2026-10'),w=tc.destinationDays(recs,worker,'2026-10');
 assert.deepEqual([s.get(10).credit,s.get(12).credit,s.get(20).credit,s.has(13)],[1.5,1.5,1,false]);assert.deepEqual([w.get(11).credit,w.get(20).credit],[1,1]);
 assert.equal(w.get(31).place,'Delhi');assert.equal(tc.destinationDays(recs,worker,'2026-11').size,3);assert.ok(!w.has(1)&&!w.has(5));   // a draft and another employee's entry do nothing; a range running into the next month
 pin({staffWords:'helper'});assert.ok(tc.isStaffEmployee(worker));assert.ok(!tc.isStaffEmployee(staff));pin({destStaffPresent:2,destRanchiPresent:1.25});assert.equal(tc.destinationDays([away('Delhi','2026-10-10','2026-10-10',{employeeId:'s'})],{id:'s',designation:'manager'},'2026-10').get(10).credit,2);assert.equal(tc.destinationDays([away('Ranchi','2026-10-10','2026-10-10',{employeeId:'s'})],{id:'s',designation:'manager'},'2026-10').get(10).credit,1.25);pin();
});
test('Other Destination in the attendance: on duty without a punch, 1.5 / 1 present, weekly off and holiday left alone, a leave entered by hand wins, an old entry leaves no OD behind',()=>{
 pin();const base=emptyMonth(employee.id,'2026-10').days;const sh=()=>tc.defaultShift;
 const job=(staffCredit)=>({doj:'2020-01-01',dol:'',daily:false,otAllowed:false,shiftName:'GN',offDays:new Set([11]),holidays:new Set([12]),dest:new Map([10,11,12,13,14].map(d=>[d,{place:'Delhi',credit:staffCredit}]))});
 let days=base.map(d=>({...d,first:'',second:''}));days[13]={...days[13],first:'CL',second:'CL'};   // 14 Oct: a leave entered by hand
 days[12]={...days[12],machineIn:'09:00',machineOut:'18:00'};   // 13 Oct: came to work while "away" (hours)
 const out=tc.processMonth('2026-10',days,job(1.5),sh);const at=n=>out.find(d=>d.day===n);
 assert.deepEqual([at(10).first,at(10).second,at(10).extraPresent,at(10).destination],['OD','OD',.5,'Delhi']);
 assert.ok(at(11).first.startsWith('WO'));assert.equal(at(11).extraPresent,undefined);assert.equal(at(11).destination,undefined);   // weekly off stays a weekly off (paid or not as the weekly-off rule says)
 assert.notEqual(at(12).first,'OD');assert.equal(at(12).extraPresent,undefined);   // holiday
 assert.equal(at(13).first,'P');assert.equal(at(13).extraPresent,.5);   // worked: marks from the hours, the credit still counts
 assert.deepEqual([at(14).first,at(14).extraPresent],['CL',undefined]);
 const worker=tc.processMonth('2026-10',days,job(1),sh);assert.deepEqual([worker.find(d=>d.day===10).first,worker.find(d=>d.day===10).extraPresent],['OD',undefined]);
 // present days: the two days on duty count 1 each, staff add the half
 const two=[at(10),{...at(10),day:15}];assert.equal(tc.monthFigures(two).payable,3);assert.equal(tc.monthFigures([worker.find(d=>d.day===10),{...worker.find(d=>d.day===10),day:15}]).payable,2);
 // the entry is removed: the OD of the entry goes, an OD entered by hand stays
 const gone=tc.processMonth('2026-10',out,{...job(1.5),dest:undefined},sh);assert.notEqual(gone.find(d=>d.day===10).first,'OD');assert.equal(gone.find(d=>d.day===10).extraPresent,undefined);
 const hand=tc.processMonth('2026-10',[{...base[19],first:'OD',second:'OD'}],{...job(1.5),dest:undefined},sh);assert.equal(hand.find(d=>d.day===20).first,'OD');
});
test('Incentive, Room Rent and Advance (Manual) go into the month\'s salary; a salary prepared again does not count them twice',()=>{
 pin();const a=withTotals({...emptyMonth(employee.id,month),days:Array.from({length:31},(_,k)=>({day:k+1,manualIn:'',manualOut:'',shift:'GN',first:'P',second:'P',ot:'',late:''}))});
 const notes=[record('incentive',{month,amount:1500,reason:'target'}),record('incentive',{month,amount:500,reason:'extra'}),record('room-rent',{month,amount:2000}),record('advance-manual',{month,amount:3000,reason:'medical'}),record('incentive',{month:'2026-09',amount:9999,reason:'other month'}),record('room-rent',{month,amount:777},{status:'draft'})];
 const plain=makeCalculator(salaryData(a,[{...profile,data:{...profile.data,pf:false}}],defaultHrSettings),defaultRules('manual'),month)(employee);
 const c=makeCalculator(salaryData(a,[{...profile,data:{...profile.data,pf:false}},...notes],defaultHrSettings),defaultRules('manual'),month)(employee);
 const earn=l=>c.result.earnings.find(h=>h.label===l)?.amount,ded=l=>c.result.deductions.find(h=>h.label===l)?.amount;
 assert.equal(earn('INCENTIVE'),2000);assert.equal(ded('ROOM RENT'),2000);assert.equal(ded('ADVANCE'),3000);assert.equal(plain.result.deductions.find(h=>h.label==='ROOM RENT'),undefined);
 assert.equal(c.result.net,plain.result.net+2000-2000-3000);assert.equal(c.result.gross,plain.result.gross+2000);
 // prepared again: the saved deductions come back as other deductions - the result is the same
 const again=makeCalculator(salaryData(a,[{...profile,data:{...profile.data,pf:false}},...notes],defaultHrSettings),defaultRules('manual'),month)(employee,{otherDeductions:{'ROOM RENT':2000,ADVANCE:3000}});
 assert.equal(again.result.net,c.result.net);assert.equal(again.result.deductions.find(h=>h.label==='ROOM RENT').amount,2000);assert.equal(again.result.deductions.find(h=>h.label==='ADVANCE').amount,3000);
 // a loan advance and a manual advance add up
 const loan=record('loan',{kind:'Advance',amount:5000,emi:1000,startMonth:month,notes:''});const both=makeCalculator(salaryData(a,[{...profile,data:{...profile.data,pf:false}},loan,record('advance-manual',{month,amount:3000,reason:'x'})],defaultHrSettings),defaultRules('manual'),month)(employee,{otherDeductions:{ADVANCE:4000}});
 assert.equal(both.result.deductions.find(h=>h.label==='ADVANCE').amount,4000);   // 1000 EMI + 3000 manual, the saved 4000 is not added again
});
test('A punch entered by hand is flagged manual and shown underlined in the HR punch list',()=>{
 const shift=()=>({start:540,end:1080,lunch:60,halfPresent:120});const {dutyDays}=require(lib+'/biometric.ts');
 const r=dutyDays(['2026-10-05 08:55','2026-10-05 13:05','2026-10-05 17:30'],shift,new Set(['2026-10-05 17:30'])).get('2026-10-05');
 assert.deepEqual(r.punches.map(p=>!!p.manual),[false,false,true]);assert.equal(r.n,3);
 assert.equal(dutyDays(['2026-10-05 08:55'],shift).get('2026-10-05').punches[0].manual,undefined);
 const txt=mp.punchTextMarked(r.punches);assert.ok(txt.includes('̲'));assert.ok(txt.startsWith('IN 08:55, OUT 13:05, '));assert.equal(txt.replace(/̲/g,''),'IN 08:55, OUT 13:05, IN 17:30');assert.ok(!mp.punchTextMarked([{time:'09:00',kind:'IN'}]).includes('̲'));
 assert.ok(monthSchema.shape.days.element.shape.punches.unwrap().element.parse({time:'17:30',kind:'OUT',manual:true}).manual);
 const odd=mp.alternatingPunches(['08:55','13:05']);assert.equal(odd.length%2,0);   // with the entered punch the day is even
});
// ---- Revised requirements copy (2026-11): the status table, late minutes, one punch, time after 6 PM, odd punches by pairs ----
test('Revised requirements: before lunch + 4 hours = P-A, after 2 PM = A-P, 1:30 half, 5:30 full, under 1:30 A-A (the company defaults)',()=>{
 setActiveRules(rulesFrom({}));const GN=tc.defaultShift;
 assert.deepEqual(tc.marksOf(679,1056,GN,301),['P','A']);          // 11:19 - 17:36, 5:01 of work: before lunch, 4 hours or more, not a full day
 assert.deepEqual(tc.marksOf(707,1190,GN,410),['P','P']);          // 6:50 stays P-P
 assert.deepEqual(tc.marksOf(855,1154,GN,299),['A','P']);          // 14:15 - 19:14: after 2:00 PM
 assert.deepEqual(tc.marksOf(840,1086,GN,246),['A','P']);          // 14:00 sharp counts as after lunch
 assert.deepEqual(tc.marksOf(1124,1184,GN,60),['A','A']);          // 18:44 - 19:44, 1:00 of work
 assert.deepEqual(tc.marksOf(540,630,GN,90),['P','A']);            // 1:30 exactly = half
 assert.deepEqual(tc.marksOf(540,629,GN,89),['A','A']);
 assert.deepEqual(tc.marksOf(790,1000,GN,200),['A','P']);          // before lunch is over (13:10), 3:20 of work: below the 4 hours, the first punch decides the half
});
test('Revised requirements: one punch (In = Out) is a missing punch; late is counted in minutes after 9:00 with no grace; time after 6 PM is kept apart',()=>{
 setActiveRules(rulesFrom({}));const GN={...tc.defaultShift,breakPolicy:'fixed'};const run=(i,o)=>tc.calcPunchDay({in:i,out:o,shift:GN,off:false,holiday:false,otAllowed:false,deduct:0});
 assert.equal(run('20:06','20:06').first,'MS');assert.equal(run('20:06','20:06').workHours,'');
 assert.equal(run('09:03','18:00').late,'00:03');assert.equal(run('14:51','19:44').late,'05:51');assert.equal(run('09:00','18:00').late,'');
 assert.equal(run('09:00','20:00').afterShift,'02:00');assert.equal(run('09:00','18:00').afterShift,undefined);assert.equal(run('19:00','21:00').afterShift,'02:00');
 const pn=tc.calcPunchDay({in:'',out:'',punches:mp.alternatingPunches(['09:00','13:00','14:00','19:30']),shift:GN,off:false,holiday:false,otAllowed:false,deduct:0});assert.equal(pn.afterShift,'01:30');
 setActiveRules(rulesFrom({lateMode:'original'}));assert.equal(tc.calcPunchDay({in:'09:03',out:'18:00',shift:GN,off:false,holiday:false,otAllowed:false,deduct:0}).late,'');   // the original's grace stays selectable
 setActiveRules(rulesFrom({}));
});
test('Revised requirements: the monthly OT adjustment keeps the time after 6 PM as gross OT, regular hours without it, and the same net balance',()=>{
 setActiveRules(rulesFrom({}));
 const d1={day:1,manualIn:'',manualOut:'',machineIn:'09:00',machineOut:'20:00',shift:'GN',first:'P',second:'P',ot:'',late:'',workHours:'10:00',extraHours:'02:00',afterShiftHours:'02:00'};
 const d2={day:2,manualIn:'',manualOut:'',machineIn:'11:00',machineOut:'20:00',shift:'GN',first:'P',second:'P',ot:'',late:'',workHours:'08:00',afterShiftHours:'02:00'};   // late day: regular 6:00, OT 2:00, short 2:00
 const r=tc.otAdjustment([d1,d2],'net');assert.deepEqual([r.regular,r.extra,r.short,r.net,r.payable],[480+360,240,120,120,120]);
 const old={...d1};delete old.afterShiftHours;assert.equal(tc.afterShiftMinutes(old),120);   // an older day: from its In / Out
 assert.equal(rulesFrom({}).odd.mode,'pairs');assert.equal(rulesFrom({}).lateMode,'minutes');
});
test('Revised requirements: company rules saved before them get A-P after 2 PM and odd punches by pairs; rules saved after them keep the company\'s own choice',()=>{
 const {withRevisedRules}=require(lib+'/rules.ts');
 const old={postLunchRuleOn:true,postLunchFirstHalf:true,oddPunchMode:'original',halfDayMinutes:90,fullDayMinutes:330};
 const m=withRevisedRules(old);assert.equal(m.postLunchFirstHalf,false);assert.equal(m.oddPunchMode,'pairs');assert.equal(m.halfDayMinutes,90);assert.equal(old.postLunchFirstHalf,true);
 const saved={...old,preLunchRuleOn:true,preLunchMinutes:240,lateMode:'minutes'};assert.equal(withRevisedRules(saved),saved);assert.equal(withRevisedRules(saved).postLunchFirstHalf,true);   // saved again after the revised rules: left alone
});
test('Other Destination evidence: a note, several files, or both; every file is checked; at most 10',()=>{
 const {cleanHrData,hrModules}=require(lib+'/hrm.ts'),mod=hrModules.find(x=>x.key==='other-destination'),base={from:'2026-11-02',to:'2026-11-04',place:'Delhi',reason:'Exhibition'};
 const file=(n)=>({key:'u/hr-evidence/'+n,name:n+'.pdf',type:'application/pdf',size:1000});
 assert.equal(cleanHrData(mod,{...base,evidence:'Mr Singh confirmed'}).evidenceFiles,'');                       // note only
 const two=cleanHrData(mod,{...base,evidenceFiles:JSON.stringify([file('a'),{...file('b'),type:'image/png',name:'bill.png'}])});assert.equal(JSON.parse(two.evidenceFiles).length,2);assert.equal(two.evidence,'');   // files only
 const both=cleanHrData(mod,{...base,evidence:'ticket attached',evidenceFiles:JSON.stringify([file('a')])});assert.equal(both.evidence,'ticket attached');assert.equal(JSON.parse(both.evidenceFiles)[0].name,'a.pdf');
 assert.equal(cleanHrData(mod,{...base,evidence:'x',evidenceFiles:'[]'}).evidenceFiles,'');                    // all files removed
 assert.throws(()=>cleanHrData(mod,{...base,evidenceFiles:JSON.stringify([file('a'),{...file('b'),type:'application/zip'}])}),/Invalid/);
 assert.throws(()=>cleanHrData(mod,{...base,evidenceFiles:'not json'}),/Invalid/);
 assert.throws(()=>cleanHrData(mod,{...base,evidenceFiles:JSON.stringify(Array.from({length:11},(_,i)=>file('f'+i)))}),/at most 10/);
 assert.throws(()=>cleanHrData(mod,{...base,evidenceFiles:JSON.stringify([{key:1,name:'x',type:'application/pdf',size:1}])}),/Invalid/);
});
test('Holiday pay of the salary sheet: working days count full days, half days (A-P / P-A) and miss-punch days; the holidays are paid from 18 working days',()=>{
 const day=(n,f,s)=>({day:n,manualIn:'',manualOut:'',machineIn:'',machineOut:'',shift:'GN',first:f,second:s,ot:'',late:''});
 const days=[];for(let i=1;i<=16;i++)days.push(day(i,'P','P'));days.push(day(17,'P','A'),day(18,'A','P'),day(19,'MS','MS'),day(20,'WO','WO'),day(21,'HD','HD'),day(22,'CL','CL'),day(23,'A','A'),day(24,'LO','LO'));
 const r=tc.holidayPay(days,18);assert.equal(r.working,18);   // 16 + 0.5 + 0.5 + 1 (the miss-punch day)
 assert.equal(r.holidays,1);assert.equal(r.eligible,true);assert.equal(r.paid,1);
 const less=days.map(d=>d.day===18?day(18,'A','A'):d);const l=tc.holidayPay(less,18);assert.equal(l.working,17.5);assert.equal(l.eligible,false);assert.equal(l.paid,0);   // half a day short: no holiday pay
 assert.equal(tc.holidayPay(days,18).paid,1);assert.equal(tc.holidayPay([...days,day(25,'HD','HD'),day(26,'HD','HD')],18).paid,3);   // every marked holiday is a day
 assert.equal(tc.workingDays([day(1,'WO','WO'),day(2,'HD','HD'),day(3,'CL','CL'),day(4,'A','A'),day(5,'LO','LO'),day(6,'OD','OD')]),1);   // only the on-duty day is worked
 assert.equal(tc.holidayPay(days).paid,1);                                                                       // the company's own minimum (18) by default
});
test('A lone punch from the lunch time on is the Out time and no delay; a lone morning punch is an arrival with its delay',()=>{
 setActiveRules(rulesFrom({}));const GN={...tc.defaultShift,breakPolicy:'fixed'};const lone=(time)=>tc.calcPunchDay({in:'',out:'',punches:[{time,kind:'IN',dayOffset:0}],shift:GN,off:false,holiday:false,otAllowed:false,deduct:0});
 assert.equal(lone('19:13').late,'');assert.equal(lone('19:13').first,'MS');assert.equal(lone('13:00').late,'');
 assert.equal(lone('09:20').late,'00:20');assert.equal(lone('12:59').late,'03:59');assert.equal(lone('09:20').first,'MS');
 const {dutyDays}=require(lib+'/biometric.ts');const d=dutyDays(['2026-11-20 19:13'],()=>({start:540,end:1080,lunch:60,halfPresent:120})).get('2026-11-20');assert.equal(d.in,'');assert.equal(d.out,'19:13');   // where Time Updation and the Present Report place it
});
test('Present Report = Daily Attendance: a day Time Updation has worked out (any P mark) is never recalculated, only a day without marks',()=>{
 assert.equal(tc.marksNeedWork('',''),true);assert.equal(tc.marksNeedWork('A','A'),true);assert.equal(tc.marksNeedWork('MS','MS'),true);
 for(const [a,b] of [['P','A'],['A','P'],['P','P'],['WO','WO'],['HD','HD'],['CL','CL'],['OD','OD'],['LO','LO']])assert.equal(tc.marksNeedWork(a,b),false,a+'-'+b);
});
test('Punch health: the office computer silent, a machine that cannot be reached and a machine gone quiet are reported; a healthy setup is silent',()=>{
 const {punchHealthAlerts}=require(lib+'/punch-health.ts');const now=new Date(2026,10,17,15,0);   // Tuesday 15:00
 const ok={hosted:true,link:{online:true,secondsAgo:120,agent:'x'},machines:[{name:'KE1',status:'online',message:null,lastPunch:'2026-11-17 14:55:00',syncedAt:null},{name:'KE2',status:'online',message:null,lastPunch:'2026-11-17 14:50:00',syncedAt:null}]};
 assert.deepEqual(punchHealthAlerts(ok,now),[]);assert.deepEqual(punchHealthAlerts({hosted:false},now),[]);assert.deepEqual(punchHealthAlerts(null,now),[]);
 const off=punchHealthAlerts({...ok,link:{online:false,secondsAgo:7200,agent:'x'}},now);assert.equal(off.length,1);assert.equal(off[0].level,'bad');assert.ok(/2 hour/.test(off[0].text));
 assert.equal(punchHealthAlerts({...ok,link:{online:false,secondsAgo:null,agent:''}},now)[0].id,'link-never');
 const b4=punchHealthAlerts({...ok,machines:[...ok.machines,{name:'b4',status:'error',message:'Cannot connect to 192.168.11.184:4370 (TCP: no answer)',lastPunch:null,syncedAt:null}]},now);assert.equal(b4.length,1);assert.equal(b4[0].id,'machine-b4');assert.ok(/NOT coming/.test(b4[0].text));
 const quiet=punchHealthAlerts({...ok,machines:[{...ok.machines[0],lastPunch:'2026-11-17 14:55:00'},{...ok.machines[1],lastPunch:'2026-11-17 10:00:00'}]},now);assert.equal(quiet.length,1);assert.equal(quiet[0].id,'quiet-KE2');
 assert.deepEqual(punchHealthAlerts({...ok,machines:[{...ok.machines[0],lastPunch:'2026-11-17 10:00:00'},{...ok.machines[1],lastPunch:'2026-11-17 10:05:00'}]},now),[]);   // every machine quiet: nobody is punching (a break / holiday), not a fault
 assert.deepEqual(punchHealthAlerts({...ok,machines:[{...ok.machines[0]},{...ok.machines[1],lastPunch:'2026-11-17 10:00:00'}]},new Date(2026,10,15,15,0)),[]);   // Sunday: no quiet-machine alert
});
pin();
console.log(`${count} HRM calculation and permission tests passed.`);
