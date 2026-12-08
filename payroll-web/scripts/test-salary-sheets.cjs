// Pure calculation regressions; fixtures contain synthetic employee data only.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),ts=require('typescript');
require.extensions['.ts']=(mod,file)=>mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,file);
const {sheetTemplates,defaultSheetRules,computeSheet,excelRound,calculateExpression,freshMonth,workbookRows}=require(path.join(__dirname,'../lib/salary-sheets.ts'));
const t=sheetTemplates.find(t=>t.id==='unit-unit-2');
const doc={templateId:t.id,month:'2026-08',revision:0,rules:defaultSheetRules(t,'2026-08'),rows:[{card:'TEST',values:{B:'TEST',C:'Example',D:479,E:24,G:1,I:2,K:6,X:1579,Y:99}}]};
let result=computeSheet(t,doc)[0];assert.equal(result.values.F,11496);assert.equal(result.values.L,359);assert.equal(result.values.Z,11614);assert.deepEqual(result.errors,[]);
doc.rows[0].values.E=25;result=computeSheet(t,doc)[0];assert.equal(result.values.F,11975);assert.equal(result.values.Z,12093);
doc.rows[0].overrides={F:100};assert.equal(computeSheet(t,doc)[0].values.F,100);delete doc.rows[0].overrides;
const fresh=freshMonth(t,doc,'2027-02');assert.equal(fresh.rows[0].values.D,479);assert.equal(fresh.rows[0].values.E,undefined);assert.equal(fresh.rows[0].values.X,undefined);assert.throws(()=>workbookRows(t,fresh));
assert.equal(excelRound(-2.5),-3);assert.equal(excelRound(2.5),3);assert.equal(calculateExpression('ROUNDUP(0.01,0)',()=>0),1);assert.throws(()=>calculateExpression('1/0',()=>0));assert.throws(()=>calculateExpression('globalThis.alert(1)',()=>0));
const unit=sheetTemplates.find(t=>t.id==='unit3-actual-sheet');const monthly={templateId:unit.id,month:'2027-02',revision:0,rules:defaultSheetRules(unit,'2027-02'),rows:[{card:'TEST',values:{B:'TEST',C:'Example',T:31000,U:31000,V:28}}]};
assert.equal(computeSheet(unit,monthly)[0].values.AG,31000);monthly.month='2028-02';assert.equal(computeSheet(unit,monthly)[0].values.AG,29931);monthly.month='2026-08';assert.equal(computeSheet(unit,monthly)[0].values.AG,28000);
doc.formulaEdits={F:'ZZ*E'};assert(computeSheet(t,doc)[0].errors.some(e=>e.includes('Unknown column')));doc.formulaEdits={F:'Q',Q:'F'};assert(computeSheet(t,doc)[0].errors.some(e=>e.includes('Circular')));delete doc.formulaEdits;
const rows=workbookRows(t,doc);assert.equal(rows[2][5].f,'ROUND(D3*E3,0)');assert.equal(rows[2][5].v,11975);
assert.equal(calculateExpression('MROUND(9,0)',()=>0),0);assert.equal(calculateExpression('MROUND(-2.5,-1)',()=>0),-3);assert.throws(()=>calculateExpression('MROUND(-2.5,1)',()=>0));
console.log('Salary-sheet regressions passed: sample arithmetic, rounding, editable values, overrides, fresh months, 28/29/31-day divisors, missing-input blocks, invalid/circular formulas and live Excel formulas.');
const {buildSalaryWorkbook}=require(path.join(__dirname,'../lib/salary-sheet-export.ts'));
const XLSX=require('xlsx'),{unzipSync,strFromU8}=require('fflate');
doc.rows[0].sourceRow=3;doc.footerValues={AA59:0};
const bytes=buildSalaryWorkbook('unit',{[t.id]:doc},[t.id]),book=XLSX.read(bytes,{type:'array',cellFormula:true});
assert.equal(book.Sheets[t.sheetName].F3.v,11975);assert.equal(book.Sheets[t.sheetName].Z4.f,'SUM(Z3:Z3)');assert.equal(book.Sheets[t.sheetName].AA9.v,0);
const parts=unzipSync(bytes);assert(strFromU8(parts['xl/worksheets/sheet1.xml']).includes('<cols>'));assert(strFromU8(parts['xl/styles.xml']).includes('<fonts'));
delete doc.footerValues;assert.throws(()=>buildSalaryWorkbook('unit',{[t.id]:doc},[t.id]),/summary/);doc.footerValues={AA59:0};
assert.throws(()=>buildSalaryWorkbook('unit',{[t.id]:doc}),/Add or import/);
const comparison=sheetTemplates.find(t=>t.id==='comparison-sheet1'),compDoc={templateId:comparison.id,month:'2027-02',revision:0,rules:defaultSheetRules(comparison,'2027-02'),rows:[{card:'TEST',sourceRow:5,values:{A:1,B:'TEST',C:'TEST',D:'Example',G:100,H:20,I:0,J:0,K:0,L:0,M:110,N:22,O:0,P:0,Q:0,R:0}}]};
const comp=XLSX.read(buildSalaryWorkbook('comparison',{[comparison.id]:compDoc}),{type:'array',cellFormula:true});
assert.deepEqual(comp.SheetNames,['Sheet1','Sheet2','Sheet3']);assert.equal(comp.Sheets.Sheet1.S5.f,'M5-G5');assert.equal(comp.Sheets.Sheet1.S5.v,10);assert(comp.Sheets.Sheet1.A2.v.includes('Jan-2027 and Feb-2027'));
console.log('Sample-layout exports passed: original styles/columns, exact header rows, moving totals/adjustments, missing summaries, complete-tab enforcement and comparison month groups.');

// Salary Sheet (one month): Holiday P / Amt = the days worked on marked holidays at the per day rate, paid once (kept out of P.day) and part of Total Earned.
{const {workerRow,workerColumns}=require(path.join(__dirname,'../lib/salary-worker-sheet.ts'));
 assert.deepEqual(workerColumns.filter(c=>c.key==='K'||c.key==='L').map(c=>c.label),['Holiday P','Amt']);
 const none=workerRow(1,{card:'1',name:'A',perDay:1000,salary:25000,paidDays:null,workHours:200,holidayHours:0});
 assert.equal(none.K,0);assert.equal(none.L,0);assert.equal(none.I,25);
 const hol=workerRow(1,{card:'1',name:'A',perDay:1000,salary:25000,paidDays:null,workHours:192,holidayHours:16});
 assert.equal(hol.K,2);assert.equal(hol.L,2000);assert.equal(hol.I,24);assert.equal(hol.W,hol.J+2000);
 const half=workerRow(1,{card:'1',name:'A',perDay:1000,salary:25000,paidDays:null,workHours:200,holidayHours:4});assert.equal(half.K,0.5);assert.equal(half.L,500);
 console.log('Holiday P / Amt column passed.');}

// Slry Mode from OT Rules & Report: "OT", "N fix" (25 / 27 / 28 ...: at most N days, no OT) and "Np- 1/2 ot" are shown in column E and N is the cap of a fixed department.
{const {workerRow}=require(path.join(__dirname,'../lib/salary-worker-sheet.ts'));
 const {salaryModeLabel,fixedDaysOf,fixed25Days,defaultOtRule}=require(path.join(__dirname,'../lib/ot-rules.ts'));
 const r=(over)=>({...defaultOtRule('CUTTING'),...over});
 assert.equal(salaryModeLabel(undefined),'');assert.equal(salaryModeLabel(r({})),'OT');assert.equal(salaryModeLabel(r({enabled:false})),'No OT');
 assert.equal(salaryModeLabel(r({fixed25:true})),'25 fix');assert.equal(salaryModeLabel(r({fixed25:true,fixedDays:27})),'27 fix');assert.equal(salaryModeLabel(r({fixed25:true,fixedDays:28})),'28 fix');
 assert.equal(salaryModeLabel(r({halfOt:true,halfOtDays:29})),'29p- 1/2 ot');assert.equal(salaryModeLabel(r({halfOt:true})),'25p- 1/2 ot');
 assert.equal(fixedDaysOf([r({fixed25:true,fixedDays:27})],'CUTTING'),27);assert.equal(fixedDaysOf([r({fixed25:true})],'CUTTING'),25);assert.equal(fixedDaysOf([r({})],'CUTTING'),0);assert.equal(fixedDaysOf([],'X'),0);
 assert.equal(fixed25Days(27*8*60,0,27),27);assert.equal(fixed25Days(30*8*60,0,27),27);assert.equal(fixed25Days(20*8*60,0,27),20);assert.equal(fixed25Days(30*8*60,0),25);
 const base={card:'1',name:'A',perDay:1000,salary:25000,paidDays:null};
 const fix27=workerRow(1,{...base,workHours:240,fixed25:true,fixedDays:27,salaryMode:'27 fix'});assert.equal(fix27.E,'27 fix');assert.equal(fix27.I,27);assert.equal(fix27.F,0);assert.equal(fix27.AC,0);
 const fix25=workerRow(1,{...base,workHours:240,fixed25:true,salaryMode:'25 fix'});assert.equal(fix25.I,25);assert.equal(fix25.F,0);
 // N fix: all the paid days together (P.day + Holiday P + Miss Punch + Delhi& Ranchi P) are at most N, any N (here 26)
 {const f=workerRow(1,{...base,workHours:240,fixed25:true,fixedDays:26,salaryMode:'26 fix',holidayPaidDays:2});assert.equal(f.I,26);assert.equal(f.K,0);
  const g=workerRow(1,{...base,workHours:22*8,fixed25:true,fixedDays:26,salaryMode:'26 fix',holidayPaidDays:2});assert.equal(g.I,22);assert.equal(g.K,2);
  const h=workerRow(1,{...base,workHours:24*8,fixed25:true,fixedDays:26,salaryMode:'26 fix',holidayPaidDays:3});assert.equal(h.I+h.K,26);assert.equal(h.K,2);}
 const ot=workerRow(1,{...base,workHours:240,salaryMode:'OT'});assert.equal(ot.E,'OT');assert.equal(ot.I,30);assert.equal(ot.F,5);
 assert.equal(workerRow(1,{...base,workHours:200,salaryMode:'OT'},{E:'typed'}).E,'typed');   // a typed Slry Mode wins
 console.log('Slry Mode from OT Rules passed.');}

// Employee rules: one employee differs from the department (salary mode only; the department's minimum / step / rate stay).
{const {salaryModeLabel,fixedDaysOf,isFixed25,otRuleFor,defaultOtRule}=require(path.join(__dirname,'../lib/ot-rules.ts'));
 const dep={...defaultOtRule('CUTTING'),fixed25:true,fixedDays:25,multiplier:1.5,minimum:45};
 const half={...defaultOtRule(''),employee:'20093',halfOt:true,halfOtDays:29},none={...defaultOtRule(''),employee:'20100',enabled:false},ot={...defaultOtRule(''),employee:'20200',enabled:true},fix27={...defaultOtRule(''),employee:'20300',fixed25:true,fixedDays:27};
 const rules=[dep,half,none,ot,fix27];
 assert.equal(salaryModeLabel(otRuleFor(rules,'CUTTING')),'25 fix');assert.equal(salaryModeLabel(otRuleFor(rules,'CUTTING','99999')),'25 fix');   // an employee without an override follows the department
 assert.equal(salaryModeLabel(otRuleFor(rules,'CUTTING','20093')),'29p- 1/2 ot');assert.equal(salaryModeLabel(otRuleFor(rules,'CUTTING','20100')),'No OT');assert.equal(salaryModeLabel(otRuleFor(rules,'CUTTING','20200')),'OT');assert.equal(salaryModeLabel(otRuleFor(rules,'CUTTING','20300')),'27 fix');
 assert.equal(fixedDaysOf(rules,'CUTTING'),25);assert.equal(fixedDaysOf(rules,'CUTTING','20200'),0);assert.equal(fixedDaysOf(rules,'CUTTING','20300'),27);assert.equal(isFixed25(rules,'CUTTING','20093'),false);
 const merged=otRuleFor(rules,'CUTTING','20200');assert.equal(merged.multiplier,1.5);assert.equal(merged.minimum,45);   // the rest of the rule is the department's
 assert.equal(salaryModeLabel(otRuleFor(rules,'STITCHING','20200')),'OT');                                      // a department without a rule: the override still works (default OT parameters)
 assert.equal(otRuleFor([half],''),undefined);assert.equal(otRuleFor(rules,'NO SUCH'),undefined);              // an employee override is never a department rule
 console.log('Employee rules passed.');}

// Holiday P = the paid holidays (1 day each, from the monthly sheet's AG) + the days worked on a holiday; amount at the per day rate.
{const {workerRow}=require(path.join(__dirname,'../lib/salary-worker-sheet.ts'));
 const base={card:'1',name:'A',perDay:1000,salary:25000,paidDays:null,workHours:200};
 const paid=workerRow(1,{...base,holidayPaidDays:2});assert.equal(paid.K,2);assert.equal(paid.L,2000);assert.equal(paid.W,paid.J+2000);
 const none=workerRow(1,{...base,holidayPaidDays:0});assert.equal(none.K,0);assert.equal(none.L,0);
 const both=workerRow(1,{...base,holidayPaidDays:2,holidayHours:8});assert.equal(both.K,2);assert.equal(both.L,2000);   // two paid holidays; working on one of them does not pay a third day
 const worked=workerRow(1,{...base,holidayPaidDays:1,holidayHours:6.3});assert.equal(worked.K,1);const wk=workerRow(1,{...base,holidayPaidDays:1,holidayHours:8.33});assert.equal(wk.K,1);const more=workerRow(1,{...base,holidayPaidDays:1,holidayHours:12});assert.equal(more.K,1.5);   // 6:18 or 8:20 on the holiday: 1 day; 12 hours: 1.5
 const ineligible=workerRow(1,{...base,holidayPaidDays:0,holidayHours:8});assert.equal(ineligible.K,1);   // below 18 working days: no holiday pay, but the day he worked is paid
 assert.equal(workerRow(1,{...base,holidayPaidDays:null}).K,0);
 console.log('Paid holidays in Holiday P passed.');}

// N fix (25 / 27 / 28): only N days are paid; the per day rate is ALWAYS the monthly salary / 25 (so 27 fix pays 27 days of salary / 25); OT keeps /25 and its OT days.
{const {workerRow}=require(path.join(__dirname,'../lib/salary-worker-sheet.ts'));
 const b=(salary,hours,over)=>workerRow(1,{card:'1',name:'A',perDay:null,salary,paidDays:null,workHours:hours,...over});
 const f27=b(27000,240,{fixed25:true,fixedDays:27,salaryMode:'27 fix'});assert.equal(f27.H,1080);assert.equal(f27.I,27);assert.equal(f27.J,29160);assert.equal(f27.F,0);
 const f28=b(28000,300,{fixed25:true,fixedDays:28,salaryMode:'28 fix'});assert.equal(f28.H,1120);assert.equal(f28.I,28);assert.equal(f28.J,31360);   // more hours than N days: still only N days
 const f28less=b(28000,200,{fixed25:true,fixedDays:28});assert.equal(f28less.I,25);assert.equal(f28less.J,28000);                              // 200 hours = 25 days of 28
 const f25=b(25000,240,{fixed25:true});assert.equal(f25.H,1000);assert.equal(f25.J,25000);
 const ot=b(27000,240,{salaryMode:'OT'});assert.equal(ot.H,1080);assert.equal(ot.I,30);assert.equal(ot.F,5);   // OT: salary / 25 and the days above 25 are the (OT) days
 console.log('N fix per day rate passed.');}

// ADV of the Salary Sheet (one month) comes from the month's ADVANCE deduction (HR > Advance & Loan / Advance (Manual)); a typed value wins.
{const {workerRow}=require(path.join(__dirname,'../lib/salary-worker-sheet.ts'));
 const base={card:'1',name:'A',perDay:1000,salary:25000,paidDays:null,workHours:200};
 const adv=workerRow(1,{...base,advance:3000});assert.equal(adv.X,3000);assert.equal(adv.AI,3000);assert.equal(adv.AJ,adv.W-3000);
 assert.equal(workerRow(1,{...base,advance:3000},{X:500}).X,500);assert.equal(workerRow(1,{...base}).X,0);assert.equal(workerRow(1,{...base,advance:null}).X,0);
 console.log('ADV from the advance deduction passed.');}

// Inc. By A.D Sir (U) comes from the month's INCENTIVE earning (HR > Incentive); a typed value wins; it is part of Total Earned.
{const {workerRow}=require(path.join(__dirname,'../lib/salary-worker-sheet.ts'));
 const base={card:'1',name:'A',perDay:1000,salary:25000,paidDays:null,workHours:200};
 const inc=workerRow(1,{...base,incentive:6000}),plain=workerRow(1,{...base});assert.equal(inc.U,6000);assert.equal(inc.W,plain.W+6000);
 assert.equal(workerRow(1,{...base,incentive:6000},{U:100}).U,100);assert.equal(workerRow(1,{...base,incentive:null}).U,0);
 console.log('Inc. By A.D Sir from the incentive passed.');}

// Total Deduction = ADV + Night Amt + ABS Amt + (OT) Presant Amt + (OT) Hours Amt + PF + ESI, rounded off; (OT) Hours Amt = hours / 8 x the per day rate.
{const {workerRow,workerColumns}=require(path.join(__dirname,'../lib/salary-worker-sheet.ts'));
 assert.deepEqual(workerColumns.filter(c=>c.key==='AE'||c.key==='AF').map(c=>c.label),['(OT) Hours','Amt']);
 const r=workerRow(1,{card:'1',name:'A',perDay:1800,salary:45000,paidDays:null,workHours:200},{AE:14,X:500,Y:8,AA:1,AC:1,AG:2286,AH:100});
 assert.equal(r.AF,3150);assert.equal(r.Z,1800);assert.equal(r.AB,1800);assert.equal(r.AD,1800);                    // 14 h / 8 x 1800; night 8 h; 1 ABS day; 1 (OT) Presant day
 assert.equal(r.AI,Math.round(100+2286+3150+1800+1800+1800+500));assert.equal(r.AJ,r.W-r.AI);
 const odd=workerRow(1,{card:'1',name:'A',perDay:1000,salary:25000,paidDays:null,workHours:200},{AE:3,AG:100.4});assert.equal(Number.isInteger(odd.AI),true);assert.equal(odd.AI,Math.round(375+100.4));   // rounded off to the rupee
 console.log('Total Deduction with (OT) Hours passed.');}

// "Np - 1/2 OT": the OT starts after N present days (not 25) and is paid at half the rate; an employee's own mode beats the department's.
{const {workerRow}=require(path.join(__dirname,'../lib/salary-worker-sheet.ts'));
 const {otRuleFor,defaultOtRule}=require(path.join(__dirname,'../lib/ot-rules.ts'));
 const base={card:'20035',name:'S',perDay:1000,salary:25000,paidDays:null,workHours:272};   // 272 h = 34 days
 assert.equal(workerRow(1,base).F,9);                                                    // OT: after 25 days
 const h29=workerRow(1,{...base,otAfterDays:29,salaryMode:'29p- 1/2 ot'});assert.equal(h29.F,5);assert.equal(h29.I,34);assert.equal(h29.E,'29p- 1/2 ot');
 assert.equal(workerRow(1,{...base,otAfterDays:29,workHours:200}).F,0);                    // below N: no OT
 const rules=[{...defaultOtRule('E.R.P SECTION'),fixed25:true,fixedDays:25},{...defaultOtRule(''),employee:'20035',halfOt:true,halfOtDays:29,department:''},{...defaultOtRule(''),employee:'22106',fixed25:true,fixedDays:27,department:''}];
 assert.equal(otRuleFor(rules,'E.R.P SECTION','20035').multiplier,0.5);assert.equal(otRuleFor(rules,'E.R.P SECTION','20035').halfOtDays,29);assert.equal(otRuleFor(rules,'E.R.P SECTION','20035').fixed25,false);
 assert.equal(otRuleFor(rules,'E.R.P SECTION','22106').fixedDays,27);assert.equal(otRuleFor(rules,'E.R.P SECTION','99999').fixedDays,25);   // the department's own rule for everybody else
 console.log('Np- 1/2 ot passed.');}
// Worker layout (headings of the KISHOR WORKER sheet): the October sheet's own figures.
{const {workerLayoutRow,workerLayoutColumns}=require(path.join(__dirname,'../lib/salary-worker-layout.ts'));
 assert.deepEqual(workerLayoutColumns.filter(c=>['I','K','Q','S','U','W','AB','AD','AF','AJ'].includes(c.key)).map(c=>c.label),['Lunch Hours','B/4 Hours','N/P','Q/C','G/P','DP&RP','Camera Absent','Absent','Night Hours','OT haours']);
 const base={card:'20083',name:'A',perDay:340,salary:8500,paidDays:null,workHours:188,holidayPaidDays:1};
 const a=workerLayoutRow(1,base,{I:4,Q:1,S:1});   // per day 340, 23.5 paid days, 4 lunch hours, one N/P and one Q/C day, one holiday
 assert.equal(a.F,340);assert.equal(a.G,23.5);assert.equal(a.H,7990);assert.equal(a.J,170);assert.equal(a.O,1);assert.equal(a.P,340);assert.equal(a.R,340);assert.equal(a.T,340);assert.equal(a.Z,9180);assert.equal(a.AL,26.5);assert.equal(a.AM,4);assert.equal(a.AN,9180);
 const b=workerLayoutRow(1,{...base,perDay:470,salary:11750,workHours:264},{I:5.5,AF:3});   // night hours are deducted: 16303 - 176 = 16127
 assert.equal(b.G,33);assert.equal(b.AG,176);assert.equal(b.AN,b.Z-176);assert.equal(b.AM,2.5);
 const c=workerLayoutRow(1,{...base,perDay:395,salary:9875,workHours:124},{I:8,Q:2});assert.equal(c.AL,c.G+1+2+1);assert.equal(c.AM,0);   // 8 lunch hours make one paid day
 const empty=workerLayoutRow(1,base);assert.equal(empty.I,undefined);assert.equal(empty.J,0);assert.equal(empty.AN,empty.H+empty.P);
 console.log('Worker layout passed.');}

// Worker Lunch Hours: half an hour on the marked dates for a worker with no punch between 1 and 2 PM.
{const {lunchWorkOfDay,lunchWorkOfMonth,lunchDateKey}=require(path.join(__dirname,'../lib/lunch-work.ts'));const {workerLayoutRow}=require(path.join(__dirname,'../lib/salary-worker-layout.ts'));
 const P=(...t)=>({punches:t.map((time,i)=>({time,kind:i%2?'OUT':'IN',dayOffset:0}))});
 assert.equal(lunchWorkOfDay({day:1,...P('09:00','18:30')},780,840,30),30);
 assert.equal(lunchWorkOfDay({day:1,first:'A',second:'P',...P('12:30','18:30')},780,840,30),30);   // came before 1 PM: the marks of the halves are not looked at
 assert.equal(lunchWorkOfDay({day:1,first:'P',second:'P',...P('14:05','18:30')},780,840,30),0);   // came after 2 PM: nothing                    // in 9:00, out 18:30, nothing between 1 and 2: worked through the lunch
 assert.equal(lunchWorkOfDay({day:1,...P('09:00','13:10','13:50','18:30')},780,840,30),0);     // punched in the lunch time: took the lunch
 assert.equal(lunchWorkOfDay({day:1,...P('09:00','12:40','14:20','18:30')},780,840,30),30);    // out before 1, back after 2: no punch inside, still present across the lunch time
 assert.equal(lunchWorkOfDay({day:1,...P('14:10','18:30')},780,840,30),0);                     // came after the lunch time
 assert.equal(lunchWorkOfDay({day:1,...P('09:00','12:30')},780,840,30),0);                     // left before the lunch time
 assert.equal(lunchWorkOfDay({day:1,...P('09:00')},780,840,30),0);                             // one punch only
 const lw={on:true,dates:['2026-10-07','08-10-2026','2026-11-09','garbage'],from:780,to:840,minutes:30};
 const days=[{day:7,...P('09:00','18:30')},{day:8,...P('09:00','18:30')},{day:9,...P('09:00','18:30')},{day:10,...P('09:00','18:30')}];
 const m=lunchWorkOfMonth(days,'2026-10',lw);assert.equal(m.minutes,60);assert.equal(m.hours,1);assert.deepEqual(m.dates,['2026-10-07','2026-10-08']);   // 9 Nov is another month, the 10th is not marked
 assert.equal(lunchWorkOfMonth(days,'2026-10',{...lw,on:false}).hours,0);assert.equal(lunchWorkOfMonth(days,'2026-10',{...lw,dates:[]}).hours,0);assert.equal(lunchWorkOfMonth(days,'2026-10',undefined).hours,0);
 assert.equal(lunchDateKey('7-10-2026'),'2026-10-07');assert.equal(lunchDateKey('2026-10-7'),'2026-10-07');assert.equal(lunchDateKey('x'),null);
 const row=workerLayoutRow(1,{card:'1',name:'A',perDay:400,salary:10000,paidDays:null,workHours:200,lunchHours:4.5});assert.equal(row.I,4.5);assert.equal(row.J,225);   // the sheet's Lunch Hours come from the marked dates, 400 x 4.5 / 8
 assert.equal(workerLayoutRow(1,{card:'1',name:'A',perDay:400,salary:10000,paidDays:null,workHours:200,lunchHours:4.5},{I:2}).I,2);   // a typed value wins
 console.log('Worker lunch hours passed.');}

{const {workerLayoutRow}=require(path.join(__dirname,'../lib/salary-worker-layout.ts'));const {workerRow}=require(path.join(__dirname,'../lib/salary-worker-sheet.ts'));
  // PF / ESI are the amounts of the month's saved salary record, as they are: nothing is worked out any more
  const base={card:'1',name:'W',perDay:400,paidDays:26,pfSaved:1248,esiSaved:78};
  const w=workerLayoutRow(1,base);assert.equal(w.H,10400);assert.equal(w.AO,1248);assert.equal(w.AP,78);assert.equal(w.AQ,w.AN-1248-78);
  const w2=workerLayoutRow(1,base,{AO:0});assert.equal(w2.AO,0);assert.equal(w2.AQ,w2.AN-78);   // a typed PF replaces the saved one
  const w3=workerLayoutRow(1,{card:'1',name:'W',perDay:400,paidDays:26});assert.equal(w3.AO,null);assert.equal(w3.AP,null);assert.equal(w3.AQ,10400);   // no saved record: no figure, nothing worked out
  const s=workerRow(1,{card:'2',name:'S',perDay:null,salary:20000,paidDays:25,pfSaved:777,esiSaved:33});assert.equal(s.AG,777);assert.equal(s.AH,33);assert.equal(s.AJ,s.W-810);   // not 12% / 0.75%: exactly the saved amounts
  const s2=workerRow(1,{card:'3',name:'S',perDay:null,salary:30000,paidDays:25});assert.equal(s2.AG,null);assert.equal(s2.AH,null);assert.equal(s2.AJ,s2.W);
  console.log('PF & ESI sheet columns passed.');}

{const {workerRow}=require(path.join(__dirname,'../lib/salary-worker-sheet.ts'));
 // P.day from the hours = the register's paid-days-from-hours rule (8 h a day, rest from 2:46 half, from 5:39 full), not hours / 8 rounded to .5
 const day=(hh,mm)=>workerRow(1,{card:'1',name:'x',perDay:null,salary:25000,paidDays:null,workHours:hh+mm/60}).I;
 assert.equal(day(226,16),28);assert.equal(day(182,10),23);assert.equal(day(186,42),23);assert.equal(day(203,48),25.5);assert.equal(day(193,41),24);assert.equal(day(178,36),22);
 console.log('P.day from hours (register rule) passed.');}

{const {workerRow}=require(path.join(__dirname,'../lib/salary-worker-sheet.ts'));const {defaultRules}=require(path.join(__dirname,'../lib/rules.ts'));
 assert.equal(defaultRules.staffDayDivisor,25);
 const a=workerRow(1,{card:'1',name:'x',perDay:null,salary:26000,paidDays:10});assert.equal(a.H,1040);                    // no divisor handed in: 25
 const b=workerRow(1,{card:'1',name:'x',perDay:null,salary:26000,paidDays:10,dayDivisor:26});assert.equal(b.H,1000);assert.equal(b.J,10000);   // the company's divisor
 assert.equal(workerRow(1,{card:'1',name:'x',perDay:1000,salary:null,paidDays:10,dayDivisor:26}).G,26000);   // a day-rate employee: rate x divisor
 console.log('Per day rate divisor passed.');}

{const {nightDeductOfMonth}=require(path.join(__dirname,'../lib/night-hours.ts'));const {workerRow}=require(path.join(__dirname,'../lib/salary-worker-sheet.ts'));const {workerLayoutRow}=require(path.join(__dirname,'../lib/salary-worker-layout.ts'));
 // day 1 works past midnight, day 2 arrives 11:00 (after 10:05): 90 minutes were taken off day 2's hours; day 3 follows a day that ended before midnight: nothing
 const days=[{day:1,machineIn:'10:00',machineOut:'01:30',first:'P',second:'P',workHours:'13:30'},{day:2,machineIn:'11:00',machineOut:'20:00',first:'P',second:'P',workHours:'07:30'},{day:3,machineIn:'11:00',machineOut:'20:00',first:'P',second:'P',workHours:'08:00'}];
 assert.equal(nightDeductOfMonth(days),90);
 assert.equal(nightDeductOfMonth(days.map(d=>d.day===2?{...d,first:'HD'}:d)),0);       // a holiday day carries none
 // the sheet: Night Hours = the deduction hours, deducted at per day rate x hours / 8; P.day hours are the full hours
 const w=workerRow(1,{card:'1',name:'x',perDay:null,salary:25000,paidDays:null,workHours:200,nightHours:7.5});assert.equal(w.I,25);assert.equal(w.Y,7.5);assert.equal(w.Z,937.5);assert.equal(w.AI,938);
 assert.equal(workerRow(1,{card:'1',name:'x',perDay:null,salary:25000,paidDays:null,workHours:200}).Y,undefined);
 const wl=workerLayoutRow(1,{card:'1',name:'x',perDay:400,paidDays:26,nightHours:4});assert.equal(wl.AF,4);assert.equal(wl.AG,200);
 console.log('Night hours deduction passed.');}

{const {onDutyDays}=require(path.join(__dirname,'../lib/time-calc.ts'));const {workerRow}=require(path.join(__dirname,'../lib/salary-worker-sheet.ts'));const {workerLayoutRow}=require(path.join(__dirname,'../lib/salary-worker-layout.ts'));
 // Other Destination: on-duty half days without hours + the part above one present day; a day with hours only brings its extra
 const days=[{day:1,first:'OD',second:'OD',workHours:''},{day:2,first:'OD',second:'OD',workHours:'',extraPresent:.5},{day:3,first:'P',second:'P',workHours:'08:00',extraPresent:.5},{day:4,first:'P',second:'P',workHours:'08:00'}];
 const od=onDutyDays(days);assert.equal(od.onDuty,2);assert.equal(od.extra,1);assert.equal(od.total,3);
 // staff sheet: Delhi& Ranchi P (O) from the OD days, Calling Hr (S) from the Calling Hrs entries, both paid at the per day rate; typed cells win
 const s=workerRow(1,{card:'1',name:'x',perDay:null,salary:25000,paidDays:null,workHours:200,odDays:3,callingHours:4});assert.equal(s.I,25);assert.equal(s.O,3);assert.equal(s.P,3000);assert.equal(s.S,4);assert.equal(s.T,500);
 assert.equal(workerRow(1,{card:'1',name:'x',perDay:null,salary:25000,paidDays:null,workHours:200,odDays:3},{O:1}).P,1000);
 // no hours recorded: the paid days already hold the OD days, they are taken out of P.day so they are not paid twice
 const n=workerRow(1,{card:'1',name:'x',perDay:null,salary:25000,paidDays:5,odDays:2,odInPaid:2});assert.equal(n.I,3);assert.equal(n.O,2);assert.equal(n.J+n.P,5000);
 // an "N fix" employee: OD days stay inside the 25
 const f=workerRow(1,{card:'1',name:'x',perDay:null,salary:25000,paidDays:null,workHours:210,fixed25:true,odDays:3});assert.equal(f.I,25);assert.equal(f.O,0);
 // worker layout: OD days join the paid days, Calling Hours (M) from the entries
 const w=workerLayoutRow(1,{card:'1',name:'x',perDay:400,paidDays:20,odDays:2,callingHours:8});assert.equal(w.G,22);assert.equal(w.M,8);assert.equal(w.N,400);assert.equal(w.H,8800);
 assert.equal(workerLayoutRow(1,{card:'1',name:'x',perDay:400,paidDays:20,odDays:2,callingHours:8},{G:20,M:0}).G,20);
 // Miss Punch days (MS) are paid in the Miss Punch column; the staff layout pays rate x days, the worker layout adds them to Paid days
 const ms=workerRow(1,{card:'1',name:'x',perDay:null,salary:25000,paidDays:null,workHours:200,missDays:2});assert.equal(ms.M,2);assert.equal(ms.N,2000);
 assert.equal(workerLayoutRow(1,{card:'1',name:'x',perDay:400,paidDays:20,missDays:1}).G,21);
 // B4 Attendance hours: staff B4/ Hr (Q, Amt = rate x hours / 8), worker B/4 Hours (K)
 const b4=workerRow(1,{card:'1',name:'x',perDay:null,salary:25000,paidDays:null,workHours:200,b4Hours:8});assert.equal(b4.Q,8);assert.equal(b4.R,1000);
 const b4w=workerLayoutRow(1,{card:'1',name:'x',perDay:400,paidDays:20,b4Hours:4});assert.equal(b4w.K,4);assert.equal(b4w.L,200);
 // Absent (Manual Deduction) days: staff ABS (AA, Amt = rate x days, deducted), worker Absent (AD)
 const ab=workerRow(1,{card:'1',name:'x',perDay:null,salary:25000,paidDays:null,workHours:200,absentDays:2});assert.equal(ab.AA,2);assert.equal(ab.AB,2000);assert.equal(ab.AI,2000);
 const abw=workerLayoutRow(1,{card:'1',name:'x',perDay:400,paidDays:20,absentDays:1});assert.equal(abw.AD,1);assert.equal(abw.AE,400);assert.equal(abw.AN,abw.Z-400);
 console.log('Other Destination and Calling Hrs in the salary sheet passed.');}
