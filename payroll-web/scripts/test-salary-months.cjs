const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),ts=require('typescript');
require.extensions['.ts']=(mod,file)=>mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,file);
const root=path.join(__dirname,'../lib');const {generateMonthlySheets,monthEligible}=require(root+'/salary-sheet-monthly.ts'),{computeSheet,sheetTemplates}=require(root+'/salary-sheets.ts'),{buildSalaryWorkbook}=require(root+'/salary-sheet-export.ts');const XLSX=require('xlsx');
function basis(month,paid,rate,gross,net){return {employee:{id:'test',name:'Synthetic employee',paycode:'TEST',cardNo:'TEST',doj:'2026-01-01',active:true,department:'Test',dataset:'manual'},attendance:{employeeId:'test',month},salary:{payableDays:paid,gross,net,earnings:[{label:'Basic',amount:gross}],deductions:[{label:'PF',amount:100},{label:'ESI',amount:50},{label:'ADVANCE',amount:200},{label:'TDS',amount:25}]},calculated:{payableDays:paid,salMode:'1',pf:true,esi:true,hasRates:true,result:{earnings:[],deductions:[],gross:0,net:0,ot:{amount:0}}},rate,divisor:30};}
const july=basis('2026-07',20,300,6000,5625),aug=basis('2026-08',22,310,6820,6445);
const a=generateMonthlySheets('manual','2026-08',[aug],[july],'all');const t=sheetTemplates.find(t=>t.id==='comparison-sheet1'),r=computeSheet(t,a.documents[t.id],a.documents)[0];assert.equal(r.values.M,310);assert.equal(r.values.G,300);assert.equal(r.values.R,6820);assert.equal(r.values.L,6000);assert.equal(r.values.X,820);assert.deepEqual(r.errors,[]);
const u=sheetTemplates.find(t=>t.id==='unit-unit-2'),ur=computeSheet(u,a.documents[u.id],a.documents)[0];assert.equal(ur.values.E,22);assert.equal(ur.values.Z,6445);assert.deepEqual(ur.errors,[]);
const empty={...aug,salary:undefined,attendance:undefined,calculated:{...aug.calculated,hasRates:true,payableDays:0,result:{earnings:[],deductions:[],gross:0,net:0,ot:{amount:0}}}};const future=generateMonthlySheets('manual','2028-02',[empty],[],'all');assert.equal(future.documents[u.id].rows.length,0);assert.equal(future.stats[u.id].excluded.length,1);assert.throws(()=>buildSalaryWorkbook('unit',future.documents,[u.id]),/No employees/);
assert.equal(monthEligible({...aug.employee,doj:'2027-01-01'},'2026-07'),false);assert.equal(monthEligible({...aug.employee,resignDate:'2026-06-30'},'2026-07'),false);assert.equal(monthEligible({...aug.employee,resignDate:'2100-01-01'},'2026-07'),true);
const format=generateMonthlySheets('manual','2026-07',[july],[],'format');assert.equal(format.documents['unit3-actual-sheet'].rows.length,0);assert.equal(format.documents[t.id].rows.length,1);
const group={...a.documents};group['unit-ware-house']={...group['unit-ware-house'],rows:[]};group['unit-traning']={...group['unit-traning'],rows:[]};const book=XLSX.read(buildSalaryWorkbook('unit',group),{type:'array'});assert.equal(book.SheetNames.length,4);assert.equal(book.Sheets[u.sheetName].Z3.v,6445);
const julyDoc=generateMonthlySheets('manual','2026-07',[july],[],'all').documents[u.id];assert.equal(julyDoc.rows[0].values.E,20);assert.equal(julyDoc.month,'2026-07');assert.equal(julyDoc.footerValues.AA59,0);
// Holiday Presant of the unit sheets: each holiday is 1 day, paid from 18 WORKING days (full days, half days A-P / P-A and miss-punch days count).
{const u=sheetTemplates.find(t=>t.id==='unit-unit-2');
 const day=(n,f,s)=>({day:n,manualIn:'',manualOut:'',machineIn:'',machineOut:'',shift:'GN',first:f,second:s,ot:'',late:''});
 const mk=(days)=>({...aug,holidays:2,attendance:{...aug.attendance,days}});
 const full=[];for(let i=1;i<=16;i++)full.push(day(i,'P','P'));full.push(day(17,'P','A'),day(18,'A','P'),day(19,'MS','MS'),day(20,'HD','HD'));
 const hp=(days)=>generateMonthlySheets('manual','2026-08',[mk(days)],[july],'all').documents[u.id].rows[0].values.I;
 assert.equal(hp(full),2);                                                          // 16 + 0.5 + 0.5 + 1 = 18 working days: both holidays are paid
 assert.equal(hp(full.map(d=>d.day===18?day(18,'A','A'):d)),0);                      // 17.5: no holiday pay
 assert.equal(hp(full.map(d=>d.day===19?day(19,'A','A'):d)),0);                      // without the miss-punch day: 17
 assert.equal(hp(full.map(d=>d.day===19?day(19,'P','P'):d)),2);}
assert.equal(a.documents[t.id].rows[0].values.AH,200);
{const b0=generateMonthlySheets('manual','2026-08',[{...aug,advance:750}],[july],'all');assert.equal(b0.documents[t.id].rows[0].values.AH,750);}   // the month's advance of the HR records wins over a snapshot saved before it existed   // AH: the month's ADVANCE deduction (the salary snapshot) for the Salary Sheet (one month)
assert.equal(a.documents[t.id].rows[0].values.AI,0);   // AI: the month's INCENTIVE earning (none here) for Inc. By A.D Sir
console.log('Monthly generation passed: different months/rates/payroll/deductions, comparison, company group selection, employment dates, missing future attendance, cleared monthly adjustments and full workbook with empty group tabs.');

// PF / ESI: the saved salary record of the exact month, by paycode - never recalculated
{const {rachiSalarySheetTemplates}=require(root+'/salary-sheets.ts');const cmp=sheetTemplates.find(t=>t.id==='comparison-sheet1');const aug2=generateMonthlySheets('manual','2026-08',[aug],[july],'all').documents[cmp.id].rows[0].values;assert.equal(aug2.AT,100);assert.equal(aug2.AU,50);
 const none=generateMonthlySheets('manual','2026-08',[{...aug,salary:undefined}],[july],'all').documents[cmp.id].rows[0].values;assert.equal(none.AT,null);assert.equal(none.AU,null);
 // Compliance sheets keep their own formulas (no saved-record override). The regular Unit 3 sheets show exactly the compliance sheet's PF / ESI for the same employee and month (paycode 20130, 2026-10, Admin: basic 19050 x 20 pay days -> PF 1475, ESI 93).
 {const {compliancePfEsi,pfEsiOverrideKeys,refreshPfEsiOverrides}=require(root+'/salary-sheet-monthly.ts');
  const emp={...aug.employee,id:'e20130',paycode:'20130',cardNo:'20130',name:'SUNIL GARG'},comp={group:'ADMIN',basic:19050,hra:null,conv:null,rateTotal:19050,sunday:4};
  const saved={payableDays:20,gross:15240,net:15125,earnings:[{label:'SAMPLING MASTER',amount:15240,rate:762}],deductions:[{label:'PF',amount:0},{label:'ESI',amount:115},{label:'TDS',amount:0}]};
  const mk=(salary,cm)=>({...aug,employee:emp,salary,calculated:{...aug.calculated,pf:true,esi:true,payableDays:20},rate:762,divisor:25,complianceMaster:cm});
  // compliance Admin sheet: the formula result, never the salary snapshot's 0 / 115
  const rr=generateMonthlySheets('manual','2026-10',[{...mk(saved,comp),rate:19050,masterRate:19050}],[],'all',{},'2026-09',false,rachiSalarySheetTemplates).documents,adm=rachiSalarySheetTemplates.find(t=>t.id==='rachi-admin-october'),ac=computeSheet(adm,rr[adm.id],rr)[0];
  assert.equal(ac.values.X,1475);assert.equal(ac.values.Y,93);assert.equal(rr[adm.id].rows[0].overrides,undefined);assert.equal(ac.values.AA,Math.round(ac.values.W-1475-93));
  assert.deepEqual(compliancePfEsi('2026-10',mk(saved,comp)),{pf:1475,esi:93});assert.deepEqual(compliancePfEsi('2026-10',mk(undefined,comp)),{pf:1475,esi:93});assert.equal(compliancePfEsi('2026-10',mk(saved,undefined)),undefined);
  for(const g of [['TAILORS','rachi-tailors-october'],['UNIT 1','rachi-unit1-october'],['UNIT 2','rachi-unit2-october']]){const x=compliancePfEsi('2026-10',mk(saved,{...comp,group:g[0]})),d=generateMonthlySheets('manual','2026-10',[{...mk(saved,{...comp,group:g[0]}),rate:19050,masterRate:19050}],[],'all',{},'2026-09',false,rachiSalarySheetTemplates).documents,t=rachiSalarySheetTemplates.find(t=>t.id===g[1]),v=computeSheet(t,d[g[1]],d)[0].values;assert.equal(x.pf,v.T,g[0]+' PF');assert.equal(x.esi,v.U,g[0]+' ESI');}
  // the regular (actual) sheets
  for(const id of ['unit3-actual-sheet','unit3-5-days-sheet','unit3-nats-actual-salary']){
   assert.deepEqual(pfEsiOverrideKeys(id),['AH','AJ'],id);const t=sheetTemplates.find(t=>t.id===id);
   const docs=generateMonthlySheets('manual','2026-10',[mk(saved,comp)],[],'all').documents,c=computeSheet(t,docs[id],docs)[0];
   assert.equal(c.values.AH,1475,id+' PF');assert.equal(c.values.AJ,93,id+' ESI');assert.equal(c.values.AM,(c.values.AL||0)+1475+93,id+' total deduction');
   if(typeof c.values.AG==='number')assert.equal(c.values.AN,c.values.AG-c.values.AM,id+' transfer amount');
   const other=generateMonthlySheets('manual','2026-10',[mk(saved,undefined)],[],'all').documents,r=other[id].rows[0];assert.ok(!r||r.overrides?.AJ===undefined,id+' employee not on a compliance sheet: sheet formula stays');}
  // the current saved compliance groups decide the sheet (October master group only as the default); one group per paycode
  {const {complianceSheetGroup}=require(root+'/salary-sheet-monthly.ts');
   assert.equal(complianceSheetGroup('20130',[],'ADMIN'),'ADMIN');assert.equal(complianceSheetGroup('20130',[],'NOPE'),undefined);assert.equal(complianceSheetGroup('20130',[],undefined),undefined);
   assert.equal(complianceSheetGroup('20130',[{name:'Admin',paycodes:['20130','23895']}],'TAILORS'),'ADMIN','saved group wins over the October default');
   assert.equal(complianceSheetGroup('020130',[{name:'ADMIN',paycodes:['1']},{name:' unit  1 ',paycodes:['20130']}],'ADMIN'),'UNIT 1','moved to another sheet group (names and leading zeros normalised)');
   assert.equal(complianceSheetGroup('20130',[{name:'Staff',paycodes:['20130']}],'ADMIN'),undefined,'moved to a group that is no sheet: no compliance figures');
   assert.equal(complianceSheetGroup('20130',[{name:'ADMIN',paycodes:['1']}],'ADMIN'),undefined,'saved groups exist and the paycode is in none');
   // moved from Admin to Tailors: the regular sheets take the Tailors sheet's PF / ESI, not the Admin ones
   const moved={...comp,group:complianceSheetGroup('20130',[{name:'TAILORS',paycodes:['20130']}],'ADMIN')},basisMoved=mk(saved,moved),tail=rachiSalarySheetTemplates.find(t=>t.id==='rachi-tailors-october');
   const td=generateMonthlySheets('manual','2026-10',[{...basisMoved,rate:19050,masterRate:19050}],[],'all',{},'2026-09',false,rachiSalarySheetTemplates).documents,tv=computeSheet(tail,td[tail.id],td)[0].values;
   const was=compliancePfEsi('2026-10',mk(saved,comp)),now=compliancePfEsi('2026-10',basisMoved);assert.equal(now.pf,tv.T);assert.equal(now.esi,tv.U);assert.notDeepEqual(now,was,'the old group formula is no longer used');
   const ud=generateMonthlySheets('manual','2026-10',[basisMoved],[],'all').documents,uid='unit3-actual-sheet',uc=computeSheet(sheetTemplates.find(t=>t.id===uid),ud[uid],ud)[0];assert.equal(uc.values.AH,tv.T);assert.equal(uc.values.AJ,tv.U);}
  assert.equal(pfEsiOverrideKeys('unit3-complaince-sheet'),undefined);assert.equal(pfEsiOverrideKeys('unit-unit-2'),undefined);
  // a previously saved regular sheet takes the fresh PF / ESI overrides, a hand-typed one stays when there is none; unrelated overrides stay
  const keep={card:'a',values:{},overrides:{AJ:99,P:7}};refreshPfEsiOverrides(keep,{card:'a',values:{}},['AH','AJ'],false);assert.deepEqual(keep.overrides,{AJ:99,P:7});refreshPfEsiOverrides(keep,{card:'a',values:{},overrides:{AH:1475,AJ:93}},['AH','AJ'],false);assert.deepEqual(keep.overrides,{AJ:93,P:7,AH:1475});
  const drop={card:'a',values:{},overrides:{X:1,Y:2}};refreshPfEsiOverrides(drop,{card:'a',values:{}},['X','Y']);assert.equal(drop.overrides,undefined);refreshPfEsiOverrides(drop,undefined,['X']);assert.equal(drop.overrides,undefined);}
 console.log('Saved PF / ESI in the sheets passed.');}