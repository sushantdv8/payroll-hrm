// Rules Manager: the attendance / payroll rules are company settings, the engine follows them, and no rule number hides in the code.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),ts=require('typescript');
require.extensions['.ts']=(mod,file)=>mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,file);
const root=path.join(__dirname,'..'),lib=path.join(root,'lib');
const {calcPunchDay,defaultShift,marksOf,paidDaysFromHours,monthFigures,nightDeduct}=require(lib+'/time-calc.ts');
const {rulesFrom,setActiveRules,activeRules,defaultRules,defaultRuleFields,ruleGroups,ruleScreens,ruleProblems}=require(lib+'/rules.ts');
const {settingsSchema,defaultHrSettings}=require(lib+'/hrm.ts');
const {ranchiRules}=require(lib+'/ranchi-rules.ts');
const {dutyDays}=require(lib+'/biometric.ts');
let count=0;const test=(name,fn)=>{setActiveRules(defaultRules);fn();count++;console.log('PASS '+name);};
const GN={...defaultShift,breakPolicy:'fixed'};
const day=(inn,out,shift=GN)=>calcPunchDay({in:inn,out:out,shift,off:false,holiday:false,otAllowed:false,deduct:0});
const marks=r=>r.first+'-'+r.second;
const wm=h=>{const [a,b]=h.split(':').map(Number);return a*60+b;};

test('Default rule = HR team: 3+ hours of work is half present, 6+ hours full present, at any time of the day',()=>{
 assert.equal(activeRules().marksBasis,'work-hours');
 // 09:00 start, lunch 13:00-14:00 is taken off the hours
 assert.equal(marks(day('09:00','10:29')),'A-A');                       // 1:29 of work
 assert.ok(['P-A','A-P'].includes(marks(day('09:00','10:30'))));        // 1:30 exactly = half (HR, 2026-11-09)
 assert.ok(['P-A','A-P'].includes(marks(day('09:00','11:59'))));        // 2:59 of work
 assert.ok(['P-A','A-P'].includes(marks(day('09:00','12:00'))));
});
test('Half / full by the hours of work (lunch taken off), whatever the clock says',()=>{
 // full day from 5:30 of work (HR, 2026-11-09): 09:00-15:30 = 6:30 on the clock, 5:30 of work: full. 09:00-15:29 = 5:29 of work: half.
 assert.ok(['P-A','A-P'].includes(marks(day('09:00','15:29'))));
 assert.equal(marks(day('09:00','15:30')),'P-P');
 assert.equal(marks(day('09:00','15:45')),'P-P');
 // overtime outside the shift window counts: 12:15-21:46 is 8:31 of work (the window rule gives only A-P)
 assert.equal(marks(day('12:15','21:46')),'P-P');
 // three hours worked wholly outside the shift window (evening) are a half day, not A-A
 const eve=day('19:00','22:00');assert.ok(['P-A','A-P'].includes(marks(eve)),marks(eve));
 // six hours worked wholly outside the window = full
 assert.equal(marks(day('19:00','01:00')),'P-P');
});
test('Hours are worked out for every day, also below 3 hours (marks A-A, hours stay)',()=>{
 const r=day('09:00','10:20');assert.equal(marks(r),'A-A');assert.equal(r.workHours,'01:20');
});
test('Punch list days follow the same rule',()=>{
 const {parsePunchText}=require(lib+'/multi-punch.ts');
 const r=calcPunchDay({in:'',out:'',punches:parsePunchText('IN 19:00, OUT 22:00, IN 22:30, OUT 02:30 +1'),shift:GN,off:false,holiday:false,otAllowed:false,deduct:0});
 assert.equal(marks(r),'P-P');                                                     // 3:00 + 4:00 = 7:00 of work, all outside the window
 const s=calcPunchDay({in:'',out:'',punches:parsePunchText('IN 09:00, OUT 11:30, IN 12:00, OUT 14:30'),shift:GN,off:false,holiday:false,otAllowed:false,deduct:0});
 assert.ok(['P-A','A-P'].includes(marks(s)),marks(s));                            // 2:30 + 2:30 minus the hour of lunch worked = 4:00 of work
});
test('The original software\'s rule stays available (marksBasis shift-window)',()=>{
 setActiveRules(rulesFrom({marksBasis:'shift-window',halfDayMinutes:0,fullDayMinutes:0}));
 assert.equal(marks(day('12:15','21:46')),'A-P');
 assert.deepEqual(marksOf(wm('09:00'),wm('15:00'),GN),['P','P']);                  // 6:00 inside the window, lunch included
});
test('Company minutes replace the shift\'s: 4 h half, 7 h full',()=>{
 setActiveRules(rulesFrom({halfDayMinutes:240,fullDayMinutes:420}));
 assert.equal(marks(day('09:00','12:59')),'A-A');                                  // 3:59
 assert.ok(['P-A','A-P'].includes(marks(day('09:00','13:00'))));                   // 4:00 (lunch not reached)
 assert.ok(['P-A','A-P'].includes(marks(day('09:00','16:59'))));                   // 6:59 of work
 assert.equal(marks(day('09:00','18:00')),'P-P');                                  // 8:00
});
test('Paid days from hours follow the company minutes',()=>{
 assert.equal(paidDaysFromHours(165),0);assert.equal(paidDaysFromHours(166),0.5);assert.equal(paidDaysFromHours(339),1);   // defaults unchanged
 const r=rulesFrom({paidDayHours:9,paidHalfFromMinutes:200,paidFullFromMinutes:400});
 assert.equal(paidDaysFromHours(199,r),0);assert.equal(paidDaysFromHours(200,r),0.5);assert.equal(paidDaysFromHours(400,r),1);assert.equal(paidDaysFromHours(540+200,r),1.5);
 const days=Array.from({length:3},(_,k)=>({day:k+1,manualIn:'',manualOut:'',shift:'GN',first:'P',second:'P',ot:'',late:'',workHours:'08:00'}));
 assert.equal(monthFigures(days).payable,3);                                       // 24 h / 8 = 3 days
 setActiveRules(rulesFrom({paidDayHours:12}));
 assert.equal(monthFigures(days).payable,2);                                       // 24 h / 12 = 2 days (the rule is picked up without being passed)
});
test('Holiday benefit minimum days',()=>{
 const days=Array.from({length:20},(_,k)=>({day:k+1,manualIn:'',manualOut:'',shift:'GN',first:'P',second:'P',ot:'',late:'',workHours:''}));
 assert.equal(monthFigures(days).holidayEligible,true);                            // 20 >= 18
 setActiveRules(rulesFrom({holidayMinPresentDays:25}));
 assert.equal(monthFigures(days).holidayEligible,false);
});
test('Night-duty deduction: default, own times, switched off',()=>{
 const prev={day:1,manualIn:'',manualOut:'',shift:'GN',first:'P',second:'P',ot:'',late:'',punches:[{type:'IN',time:'22:00'},{type:'OUT',time:'02:00',dayOffset:1}]};
 const next=(t)=>({day:2,manualIn:t,manualOut:'18:00',shift:'GN',first:'',second:'',ot:'',late:''});
 const prevM={...prev,manualIn:'22:00',manualOut:'02:00',punches:undefined};                // out at 02:00 the next day = 1560 min
 assert.equal(nightDeduct(prevM,next('10:00')),0);                                  // before 10:05
 assert.equal(nightDeduct(prevM,next('11:00')),90);
 assert.equal(nightDeduct(prevM,next('12:30')),Math.max(90,1560-(23*60+30)));
 setActiveRules(rulesFrom({nightLateAfter:'09:00',nightMinDeductMinutes:120}));
 assert.equal(nightDeduct(prevM,next('09:30')),120);
 setActiveRules(rulesFrom({nightRuleOn:false}));
 assert.equal(nightDeduct(prevM,next('12:30')),0);
});
test('Duty day of a punch: minutes after a night shift and the early-punch fallback are settings',()=>{
 // 09:30 after a 20:00-08:00 night shift: 90 min after its end. (The early window is switched off here so that only the after-night minutes decide.)
 const night={start:20*60,end:8*60,lunch:0};const shiftFor=()=>night;
 setActiveRules(rulesFrom({dutyEarlyMinutes:1300,dutyAfterNightMinutes:240}));
 assert.equal(dutyDays(['2026-10-01 20:05','2026-10-02 09:30'],shiftFor).size,1);   // inside 240 minutes: still that night
 setActiveRules(rulesFrom({dutyEarlyMinutes:1300,dutyAfterNightMinutes:60}));
 assert.equal(dutyDays(['2026-10-01 20:05','2026-10-02 09:30'],shiftFor).size,2);   // outside 60 minutes: a new duty day
 // early punches before a 09:00 shift: 04:30 is 270 minutes before it
 const day9={start:9*60,end:18*60,lunch:60};const f9=()=>day9;
 setActiveRules(rulesFrom({dutyEarlyMinutes:240}));
 assert.equal(dutyDays(['2026-10-02 04:30','2026-10-02 18:00'],f9).size,2);         // more than 240 early: the day before
 setActiveRules(rulesFrom({dutyEarlyMinutes:300}));
 assert.equal(dutyDays(['2026-10-02 04:30','2026-10-02 18:00'],f9).size,1);
});
test('Ranchi 5-day and settlement numbers come from the rules',()=>{
 assert.deepEqual(ranchiRules(),{FIVE_DAY_NET_ABOVE:7000,FIVE_DAY_ATTENDANCE:0.4,FIVE_DAYS:5,SETTLE_NET_FROM:0,SETTLE_NET_TO:5300,SETTLE_DAYS:5});
 setActiveRules(rulesFrom({fiveDayNetAbove:8000,fiveDayAttendancePct:50,fiveDayPaidDays:4,settleNetTo:6000,settleDays:3}));
 const r=ranchiRules();assert.equal(r.FIVE_DAY_NET_ABOVE,8000);assert.equal(r.FIVE_DAY_ATTENDANCE,0.5);assert.equal(r.FIVE_DAYS,4);assert.equal(r.SETTLE_NET_TO,6000);assert.equal(r.SETTLE_DAYS,3);
});
test('Company settings: defaults parse, an old saved record without the new fields still loads, bad values are refused',()=>{
 assert.deepEqual(settingsSchema.parse(defaultHrSettings),defaultHrSettings);
 const {marksBasis,halfDayMinutes,fullDayMinutes,paidDayHours,paidHalfFromMinutes,paidFullFromMinutes,holidayMinPresentDays,nightRuleOn,nightDutyStart,nightLateAfter,nightNoonAfter,nightMinDeductMinutes,absentAlertDays,fiveDayNetAbove,fiveDayAttendancePct,fiveDayPaidDays,settleNetFrom,settleNetTo,settleDays,elNetFrom,elNetTo,dutyEarlyMinutes,dutyAfterNightMinutes,pfAdminMinimum,activityLocationOn,...old}=defaultHrSettings;
 void [marksBasis,halfDayMinutes,fullDayMinutes,paidDayHours,paidHalfFromMinutes,paidFullFromMinutes,holidayMinPresentDays,nightRuleOn,nightDutyStart,nightLateAfter,nightNoonAfter,nightMinDeductMinutes,absentAlertDays,fiveDayNetAbove,fiveDayAttendancePct,fiveDayPaidDays,settleNetFrom,settleNetTo,settleDays,elNetFrom,elNetTo,dutyEarlyMinutes,dutyAfterNightMinutes,pfAdminMinimum,activityLocationOn];
 assert.equal(settingsSchema.parse({...defaultHrSettings,...old}).marksBasis,'work-hours');   // how hrSettings() reads a record saved before the rules had fields
 for(const bad of [{halfDayMinutes:360,fullDayMinutes:180},{paidHalfFromMinutes:400,paidFullFromMinutes:339},{paidFullFromMinutes:600},{nightDutyStart:'25:00'},{nightLateAfter:'9:5'},{marksBasis:'x'},{absentAlertDays:0},{elNetFrom:6000,elNetTo:5000},{settleNetFrom:9000,settleNetTo:100}])
  assert.equal(settingsSchema.safeParse({...defaultHrSettings,...bad}).success,false,JSON.stringify(bad));
 assert.deepEqual(ruleProblems({...defaultRuleFields,halfDayMinutes:300,fullDayMinutes:200}).length,1);
});
test('Every company setting belongs to exactly one panel group, and every group key is a real setting',()=>{
 const keys=Object.keys(defaultHrSettings),listed=ruleGroups.flatMap(g=>g.keys);
 assert.deepEqual(keys.filter(k=>!listed.includes(k)&&k!=='lunchWorkDates'),[],'settings without a panel group');   // lunchWorkDates is marked in its own screen (HR Management > Lunch Work Dates)
 assert.deepEqual(listed.filter(k=>!keys.includes(k)),[],'panel keys that are not settings');
 assert.equal(new Set(listed).size,listed.length,'a setting in two groups');
 const tools=fs.readFileSync(path.join(root,'components/hr-tools.tsx'),'utf8');
 for(const k of keys)assert.ok(new RegExp('[{,]'+k+':\'').test(tools),'no label for '+k);       // the panel's label list
 for(const s of ruleScreens)assert.ok(fs.readFileSync(path.join(root,'app/payroll-app.tsx'),'utf8').includes("case '"+s.id+"'")||s.id==='shifts','no screen for '+s.id);
});
test('No rule number hides in the code: every numeric NAME=123 constant is either a rule (rules.ts) or a known non-rule',()=>{
 // Layout, size and technical limits that are not business rules. A new constant must be added here knowingly - or become a rule with a panel.
 const known=new Set(['HOLIDAY_MIN_PRESENT','PAYROLL_NO_MEMBERSHIP','PAYROLL_CONFIRM_PASSWORD','WAIT_MS','AHEAD','ONLINE_MS','EVERY_MS','PER_DAY','KEEP','MIN_COVERAGE','HEAD','MAXFILTER','FIRST_ROWS','NEXT_ROWS','MR_ROW0','MR_PITCH','MR_PER_PAGE','MP_FIRST','MP_NEXT','MAX_LINE_BYTES','MAX_PACKETS','MAX_RETRIES','FIVE_MINUTES','MAX_FIELDS','MAX_TEXT','MAX_DIFF','MAX_ROWS','MAX_PER_REQUEST','MAX_FILES','MIN_YEAR']);
 const found=[];const walk=dir=>{for(const f of fs.readdirSync(dir,{withFileTypes:true})){if(f.name==='node_modules'||f.name.startsWith('.'))continue;const p=path.join(dir,f.name);if(f.isDirectory())walk(p);else if(/\.(ts|tsx)$/.test(f.name)){const t=fs.readFileSync(p,'utf8');for(const m of t.matchAll(/\b([A-Z][A-Z0-9_]{3,})=[0-9.]+\b/g))if(!known.has(m[1]))found.push(path.relative(root,p)+': '+m[1]);}}};
 for(const d of ['lib','components','app'])walk(path.join(root,d));
 assert.deepEqual(found,[],'New fixed rule numbers: make them company settings (lib/rules.ts + Rules Manager panel) or add them to the known list here');
});
console.log(count+' rule tests passed.');
