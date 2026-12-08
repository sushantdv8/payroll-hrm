// Head Count: entry formats, validation, tailor / shift-worker detection, punch counts and the manual-vs-punch comparison (pure functions, no database).
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),ts=require('typescript');
require.extensions['.ts']=(mod,file)=>mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,file);
const lib=path.join(__dirname,'../lib'),h=require(lib+'/head-count.ts'),{accessRows}=require(lib+'/access.ts');
let count=0;const test=(name,fn)=>{fn();count++;console.log('PASS '+name);};

test('Layout follows the installation: Ranchi units (no membership) vs Agra',()=>{
 assert.equal(h.formatOf('1'),'ranchi');assert.equal(h.formatOf(undefined),'agra');assert.equal(h.formatOf('0'),'agra');
 assert.deepEqual(h.categoriesOf('agra').map(c=>c.label),['All']);assert.deepEqual(h.categoriesOf('ranchi').map(c=>c.label),['Tailor','Non-Tailor']);
});
test('Counts are whole numbers; Agra ignores tailor cells',()=>{
 assert.deepEqual(h.cleanCounts({tm:'2',tf:1,nm:5,nf:'3'},'ranchi'),{tm:2,tf:1,nm:5,nf:3});
 assert.deepEqual(h.cleanCounts({tm:2,tf:1,nm:5,nf:3},'agra'),{tm:0,tf:0,nm:5,nf:3});
 for(const bad of [{nm:-1},{nm:1.5},{nm:'x'},{nf:1e9}])assert.throws(()=>h.cleanCounts(bad,'agra'));
 const c=h.categoriesOf('agra')[0];assert.equal(h.totalOf({tm:0,tf:0,nm:5,nf:3},c),8);
});
test('Dates are strict ISO days',()=>{assert.ok(h.isDay('2026-10-31'));for(const bad of ['2026-02-30','2026-13-01','31-10-2026','',null,'2026-1-1'])assert.ok(!h.isDay(bad));});
test('Settings keep tailor words (lower case, default when empty) and unique shift codes',()=>{
 assert.deepEqual(h.cleanConfig({shiftCodes:['2',' 2 ','3',''],tailorWords:['  Tailor ']}),{shiftCodes:['2','3'],tailorWords:['tailor'],offDepartments:[],offCells:[]});
 assert.deepEqual(h.cleanConfig(null),h.defaultHeadConfig);assert.deepEqual(h.cleanConfig({tailorWords:[]}).tailorWords,h.defaultHeadConfig.tailorWords);
});
test('Sex and tailor detection',()=>{
 assert.equal(h.sexOf('Male'),'m');assert.equal(h.sexOf('F'),'f');assert.equal(h.sexOf('female'),'f');assert.equal(h.sexOf('0'),'');assert.equal(h.sexOf(''),'');
 const w=h.defaultHeadConfig.tailorWords;assert.ok(h.isTailor('TAILOR','STITCHING',w));assert.ok(h.isTailor('Sewing Operator','',w));assert.ok(!h.isTailor('Helper','CUTTING',w));
});
const P=(id,department,designation,sex,shiftCode)=>({id,department,designation,sex,shiftCode});
const people=[P('1','STITCH','Tailor','Male','2'),P('2','STITCH','Tailor','Female','2'),P('3','STITCH','Helper','Female','2'),P('4','STITCH','Tailor','Male','1'),P('5','CUT','Cutter','Male','2'),P('6','CUT','Cutter','','2'),P('7','CUT','Cutter','Male','2')];
const D=(day,punch=true)=>({day,machineIn:punch?'09:00':'',machineOut:punch?'18:00':''});
const days=new Map([['1',[D(5)]],['2',[D(5)]],['3',[D(5)]],['4',[D(5)]],['5',[D(5)]],['6',[D(5)]],['7',[D(5,false)]]]);
test('Punch counts: shift workers with a punch, by department, tailor split, unknown sex kept apart',()=>{
 const cfg={shiftCodes:['2'],tailorWords:['tailor']},r=h.punchCounts(people,days,'2026-10-05',cfg,'ranchi');
 assert.deepEqual(r.counts.get('STITCH'),{tm:1,tf:1,nm:0,nf:1});   // person 4 is on shift 1 (not a shift worker)
 assert.deepEqual(r.counts.get('CUT'),{tm:0,tf:0,nm:1,nf:0});assert.equal(r.unknown.get('CUT'),1);   // person 7 has no punch that day
 const a=h.punchCounts(people,days,'2026-10-05',cfg,'agra');assert.deepEqual(a.counts.get('STITCH'),{tm:0,tf:0,nm:1,nf:2});
 const all=h.punchCounts(people,days,'2026-10-05',{shiftCodes:[],tailorWords:['tailor']},'agra');assert.equal(all.counts.get('STITCH').nm,2);   // nobody ticked = everybody
});
test('A day without a punch is not present (other days do not count)',()=>{
 assert.ok(h.cameToWork({day:1,machineIn:'09:00'}));assert.ok(h.cameToWork({day:1,punches:[1]}));assert.ok(!h.cameToWork({day:1}));assert.ok(!h.cameToWork(undefined));
 assert.equal(h.punchCounts(people,days,'2026-10-06',{shiftCodes:[],tailorWords:[]},'agra').counts.size,0);
});
const entry=(date,department,counts,status='submitted')=>({date,department,counts:{tm:0,tf:0,nm:0,nf:0,...counts},status,by:'t',at:''});
test('A date is one record; department-wise records of earlier days read as their sum and are never lost',()=>{
 const legacy=[entry('2026-10-05','CUT',{nm:4,nf:1}),entry('2026-10-05','STITCH',{nm:2,nf:2},'submitted')];
 const d=h.dayTotals(legacy,'2026-10-05');assert.deepEqual(d.counts,{tm:0,tf:0,nm:6,nf:3});assert.ok(d.legacy&&d.exists);assert.equal(d.status,'submitted');
 const now=[...legacy,entry('2026-10-05','',{nm:9,nf:9},'draft')];const n=h.dayTotals(now,'2026-10-05');assert.deepEqual(n.counts,{tm:0,tf:0,nm:9,nf:9});assert.ok(!n.legacy);
 const none=h.dayTotals([],'2026-10-06');assert.ok(!none.exists);assert.equal(none.counts.nm,0);
});
test('Comparison (Agra): manual of the date vs punch of the departments that are on, by date',()=>{
 const punch=new Map([['2026-10-05',{counts:new Map([['CUT',{tm:0,tf:0,nm:3,nf:1}],['STITCH',{tm:0,tf:0,nm:1,nf:1}]])}]]);
 const rows=h.compareHeadCount('agra',[entry('2026-10-05','',{nm:4,nf:2})],punch);
 assert.equal(rows.length,1);assert.deepEqual([rows[0].manual,rows[0].punch,rows[0].diff],[[4,2,6],[4,2,6],[0,0,0]]);
 const off=h.compareHeadCount('agra',[entry('2026-10-05','',{nm:4,nf:2})],punch,{...h.defaultHeadConfig,offDepartments:['STITCH']});
 assert.deepEqual([off[0].punch,off[0].diff],[[3,1,4],[1,1,2]]);
 const legacy=h.compareHeadCount('agra',[entry('2026-10-05','CUT',{nm:3,nf:1}),entry('2026-10-05','STITCH',{nm:1,nf:1})],punch);assert.deepEqual(legacy[0].diff,[0,0,0]);
});
test('Comparison (Ranchi): Tailor and Non-Tailor rows; draft marked; off cells blank',()=>{
 const punch=new Map([['2026-10-05',{counts:new Map([['STITCH',{tm:1,tf:1,nm:0,nf:1}],['CUT',{tm:0,tf:0,nm:2,nf:0}]])}]]);
 const rows=h.compareHeadCount('ranchi',[entry('2026-10-05','',{tm:1,tf:0,nm:2,nf:1},'draft')],punch);
 assert.deepEqual(rows.map(r=>r.category),['Tailor','Non-Tailor']);assert.deepEqual([rows[0].manual,rows[0].punch,rows[0].diff],[[1,0,1],[1,1,2],[0,-1,-1]]);assert.deepEqual(rows[1].diff,[0,0,0]);assert.ok(rows.every(r=>r.status==='draft'));
 const cell=h.compareHeadCount('ranchi',[entry('2026-10-05','',{tm:1,nm:2})],punch,{...h.defaultHeadConfig,offCells:['tm','tf','nf']});
 assert.deepEqual(cell.map(r=>r.category),['Non-Tailor']);assert.deepEqual([cell[0].manual,cell[0].diff],[[2,null,2],[0,null,0]]);
});
test('Settings: defaults, cleaning and category / total helpers',()=>{
 assert.deepEqual([h.defaultHeadConfig.offDepartments,h.defaultHeadConfig.offCells],[[],[]]);
 const c=h.cleanConfig({offDepartments:['CUT',' CUT ','X'],offCells:['tf','zz','tm']});assert.deepEqual(c.offDepartments,['CUT','X']);assert.deepEqual(c.offCells,['tm','tf']);
 assert.deepEqual(h.categoriesOn('ranchi',{...h.defaultHeadConfig,offCells:['tm','tf']}).map(x=>x.key),['nontailor']);
 assert.equal(h.categoriesOn('agra',{...h.defaultHeadConfig,offCells:['nm','nf']}).length,0);
 const cat=h.categoriesOf('agra')[0];assert.equal(h.totalOf({tm:0,tf:0,nm:5,nf:3},cat,{...h.defaultHeadConfig,offCells:['nf']}),5);
});test('The screen is a View/Edit right in Users & Roles',()=>{const row=accessRows.get('transaction/head-count');assert.ok(row);assert.deepEqual(row.rights,['view','edit']);});
console.log(`${count} Head Count tests passed.`);
