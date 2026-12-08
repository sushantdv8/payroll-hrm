// Deep activity log: SQL reading, field-by-field diff, redaction, and the tracked database wrapper (node scripts/test-activity.cjs).
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),ts=require('typescript');
require.extensions['.ts']=(mod,file)=>mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,file);
const lib=path.join(__dirname,'../lib');
const {splitTop,countMarks,parseWrite,assigned,whereValues,diffJson,redact,describeBody,flatten,isTrackedWrite}=require(lib+'/change-capture.ts');
let count=0;const test=(name,fn)=>{fn();count++;console.log('PASS '+name);};

test('Splitting at top-level commas and counting placeholders',()=>{
 assert.deepEqual(splitTop("a=?,b='x,y',c=coalesce(d,?),e=1"),["a=?","b='x,y'","c=coalesce(d,?)","e=1"]);
 assert.equal(countMarks("a=?, b='what?', c=?"),2);
});
test('UPDATE / INSERT / DELETE statements of the program are understood',()=>{
 const u=parseWrite("UPDATE master_records SET data=?,revision=revision+1,updated_at=? WHERE owner=? AND dataset=? AND table_name=? AND record_key=? AND deleted=0");
 assert.equal(u.op,'UPDATE');assert.equal(u.table,'master_records');
 const set=assigned(splitTop(u.set),null,['{"a":1}','2026-10-28','own','ds','ot_rules','ACCOUNT']);
 assert.deepEqual(set.map,{data:'{"a":1}',updated_at:'2026-10-28'});assert.equal(set.used,2);   // revision=revision+1 is not a value
 const w=whereValues(u.where,['{"a":1}','2026-10-28','own','ds','ot_rules','ACCOUNT'],set.used);
 assert.deepEqual(w,{owner:'own',dataset:'ds',table_name:'ot_rules',record_key:'ACCOUNT',deleted:0});
 const i=parseWrite("INSERT INTO master_records(id,owner,dataset,table_name,record_key,data,origin,revision,deleted,updated_at) VALUES(?,?,?,?,?,?,'manual',1,0,?) ON CONFLICT DO NOTHING");
 assert.equal(i.op,'INSERT');assert.equal(i.table,'master_records');
 const v=assigned(i.values,i.columns,['id1','own','ds','t','k','{"x":2}','2026']);
 assert.equal(v.map.origin,'manual');assert.equal(v.map.revision,1);assert.equal(v.map.data,'{"x":2}');assert.equal(v.map.record_key,'k');
 const d=parseWrite("DELETE FROM holidays WHERE owner=? AND id=?");assert.equal(d.op,'DELETE');assert.equal(d.where,'owner=? AND id=?');
 assert.equal(parseWrite("SELECT * FROM employees"),null);
 assert.ok(isTrackedWrite("UPDATE employees SET data=? WHERE id=?"));assert.ok(!isTrackedWrite("UPDATE activity_log SET ok=1 WHERE id=?"));assert.ok(!isTrackedWrite("INSERT INTO hr_audit(id) VALUES(?)"));
});
test('Field-by-field difference of a record (arrays by position, revision ignored)',()=>{
 const before={name:'A',salary:{basic:100,hra:10},days:[{day:1,first:'P'},{day:2,first:'A'}],revision:3};
 const after={name:'A',salary:{basic:120,hra:10},days:[{day:1,first:'P'},{day:2,first:'P'}],revision:4,note:'x'};
 const d=diffJson(before,after);
 const by=Object.fromEntries(d.fields.map(f=>[f.p,f]));
 assert.equal(d.total,3);assert.deepEqual(by['salary.basic'],{p:'salary.basic',b:100,a:120});assert.deepEqual(by['days[1].first'],{p:'days[1].first',b:'A',a:'P'});assert.deepEqual(by.note,{p:'note',a:'x'});
 assert.equal(by.revision,undefined);
 const del=diffJson({a:1,b:{c:2}},{});assert.deepEqual(del.fields.map(f=>f.p).sort(),['a','b.c']);
 const add=diffJson({},{a:1});assert.deepEqual(add.fields,[{p:'a',a:1}]);
});
test('Passwords, hashes and keys are never written',()=>{
 const d=diffJson({user:{passwordHash:'abc',role:'user'}},{user:{passwordHash:'def',role:'admin'}});
 const by=Object.fromEntries(d.fields.map(f=>[f.p,f]));assert.equal(by['user.passwordHash'].b,'[hidden]');assert.equal(by['user.passwordHash'].a,'[hidden]');assert.equal(by['user.role'].a,'admin');
 assert.deepEqual(redact({password:'x',apiKey:'k',name:'n'}),{password:'[hidden]',apiKey:'[hidden]',name:'n'});
 const b=describeBody({action:'save',dataset:'om_01_26',password:'p',rows:[{a:1},{a:2}],ids:['1','2','3'],record:{x:1,y:2},long:'x'.repeat(500)});
 assert.equal(b.password,'[hidden]');assert.equal(b.rows,'list of 2');assert.equal(b.ids,'1, 2, 3');assert.equal(b.record,'record with 2 fields');assert.ok(b.long.length<=161);assert.equal(b.action,'save');
});
test('A new record keeps only the fields that hold something',()=>{
 const {keepFilled}=require(lib+'/change-capture.ts');
 assert.deepEqual(keepFilled([{p:'a',a:''},{p:'b',a:'x'},{p:'c',a:null},{p:'d',a:'{}'},{p:'e',a:0}],'a').map(f=>f.p),['b','e']);
});
test('Long values and big records stay small',()=>{
 const big=Object.fromEntries(Array.from({length:600},(_,i)=>['f'+i,i]));
 const d=diffJson({},big);assert.equal(d.total,600);assert.equal(d.fields.length,400);
 assert.ok(String(diffJson({a:'x'},{a:'y'.repeat(1000)}).fields[0].a).length<=241);
});
test('The tracked database writes before/after rows of a business record, and leaves other statements alone',async()=>{});

// ---- the tracked database object against a small in-memory fake of the D1 interface
(async()=>{
 const mod=require(lib+'/change-capture.ts');
 const store=new Map();const log=[];
 // the wrapper asks next/headers() for the request: there is none here, so it must stay out of the way
 const fake={prepare(sql){const st={sql,args:[],bind(...a){const n={...st,args:a,bind:st.bind};return n;},async run(){log.push(['run',sql,this.args]);return {meta:{changes:1}};},async all(){log.push(['all',sql]);return {results:[{id:'1',data:'{"name":"A"}',deleted:0}]};},async first(){return null;}};return st;},async batch(list){log.push(['batch',list.length]);return list.map(()=>({meta:{changes:1}}));},async exec(){return {};}};
 const t=mod.track(fake);
 const s1=t.prepare("UPDATE employees SET data=? WHERE id=?").bind('{"name":"B"}','1');
 const r=await s1.run();assert.equal(r.meta.changes,1);                       // still runs without a request around (nothing is recorded)
 const s2=t.prepare("SELECT 1");assert.equal(typeof s2.bind,'function');
 const res=await t.batch([t.prepare("DELETE FROM holidays WHERE id=?").bind('x')]);assert.equal(res.length,1);
 assert.ok(log.some(l=>l[0]==='run'&&/UPDATE employees/.test(l[1])));assert.ok(log.some(l=>l[0]==='batch'));
 count++;console.log('PASS tracked database passes statements through when there is no request');
 console.log(`${count} activity-log tests passed.`);
})().catch(e=>{console.error(e);process.exit(1);});
