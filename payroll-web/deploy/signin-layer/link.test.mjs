// Tests of the punch intake: the server side (link.mjs, also inside the sign-in layer) and Punch Sync of the office computer (biometric-web/link/punch-sync.mjs).
//   node --test deploy/signin-layer/link.test.mjs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import zlib from 'node:zlib';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createLink,cleanPush,cleanJobs,cleanResults} from './link.mjs';
import {createLayer,hashPassword,makeLimiter,ipBucket,readConfig} from './server.mjs';
import {createSync,checkKey,cleanServer,cleanKey,cleanApp,parseLogsCsv,toLogs,ranges,parseArgs,loadPreset} from '../../../biometric-web/link/punch-sync.mjs';

const KEY='A1b2C3d4'.repeat(6),H={Authorization:'Bearer '+KEY};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const listen=(srv,host='127.0.0.1')=>new Promise(r=>srv.listen(0,host,()=>r(`http://${host}:${srv.address().port}`)));
const closeServer=srv=>new Promise(r=>{srv.closeAllConnections?.();srv.close(r);});
const rawStatus=(base,p,headers)=>new Promise((resolve,reject)=>{const u=new URL(base);const q=http.request({host:u.hostname,port:u.port,path:p,headers},res=>{res.resume();resolve(res.statusCode);});q.on('error',reject);q.end();});
const PUSH={agent:'Punch Sync 2.0 on PC1',version:'2.0',devices:[{id:1,name:'KE1',ip:'192.168.11.180',port:4370,status:'online',storedLogs:3,storedUsers:2}],autoMinutes:15,from:'2026-10-01',to:'2026-10-02',
 logs:[['5','2026-10-01 09:00:07','KE1','Ann'],['5','2026-10-01 18:01','KE1','Ann'],['6','2026-10-02 08:55:00','KE1','Bob']]};
const gz=o=>zlib.gzipSync(Buffer.from(typeof o==='string'?o:JSON.stringify(o)));
const post=(base,body,headers={})=>fetch(base+'/__link/punches',{method:'POST',headers:{...H,'Content-Type':'application/json','Content-Encoding':'gzip',...headers},body});

// a link server on its own (the same routes the layer gives it), the application is a function the test gives
async function rig(forward,opts={}){
 const got=[];
 const link=createLink({key:KEY,limiter:makeLimiter(),ipBucket,forward:forward??(async body=>{got.push(body);return {ok:true,status:200,json:()=>({added:body.logs.length})};}),...opts});
 const srv=http.createServer((req,res)=>link.route(req,res,new URL(req.url,'http://x'),req.headers['x-test-ip']||'10.0.0.1'));
 const base=await listen(srv);
 return {link,base,got,close:async()=>{link.close();await closeServer(srv);}};
}

test('inactive-user cleanup: the Punch IDs to remove and the results are checked and passed on',async()=>{
 const calls=[];
 const call=async (method,p,body)=>{calls.push([method,p,body]);return {ok:true,status:200,json:()=>({remove:[{job:'j1',punchId:'00123'},{job:'j2',punchId:'bad id;'},{job:'',punchId:'5'},null]})};};
 const r=await rig(undefined,{call});
 try{
  assert.equal((await fetch(r.base+'/__link/commands')).status,401);
  const got=await (await fetch(r.base+'/__link/commands',{headers:H})).json();
  assert.deepEqual(got,{remove:[{job:'j1',punchId:'00123'}]});assert.deepEqual(calls[0],['GET','/api/machine-commands',undefined]);
  const body={results:[{job:'j1',machines:[{machine:'KE1',result:'removed',name:'Ann',card:5,uid:3,privilege:0,extra:1},{machine:'b4',result:'weird'},{machine:'KE2',result:'not-on-machine'}]},{job:'',machines:[]},'x']};
  const sent=await fetch(r.base+'/__link/results',{method:'POST',headers:{...H,'Content-Type':'application/json'},body:JSON.stringify(body)});
  assert.equal(sent.status,200);
  assert.deepEqual(calls[1][2],{results:[{job:'j1',machines:[{machine:'KE1',result:'removed',name:'Ann',card:5,uid:3,privilege:0,error:''},{machine:'KE2',result:'not-on-machine',name:'',card:0,uid:0,privilege:0,error:''}]}]});
  assert.equal((await fetch(r.base+'/__link/results',{method:'POST',headers:{...H,'Content-Type':'application/json'},body:'not json'})).status,400);
 }finally{await r.close();}
 assert.deepEqual(cleanJobs('x'),[]);assert.deepEqual(cleanResults(null),[]);
 // without the application callback these routes do not exist
 const plain=await rig();try{assert.equal((await fetch(plain.base+'/__link/commands',{headers:H})).status,404);}finally{await plain.close();}
});

test('a push is checked and cleaned before the application gets it',()=>{
 const c=cleanPush({...PUSH,junk:1});
 assert.deepEqual(c.logs,[['5','2026-10-01 09:00:07','KE1','Ann'],['5','2026-10-01 18:01:00','KE1','Ann'],['6','2026-10-02 08:55:00','KE1','Bob']]);
 assert.equal(c.devices[0].name,'KE1');assert.equal(c.autoMinutes,15);assert.equal('junk' in c,false);
 // rows that are not punches are dropped, not trusted
 const d=cleanPush({logs:[['','2026-10-01 09:00:00','KE1'],['7','not a time','KE1'],['7','2026-10-01 09:00:00',''],['__proto__','2026-10-01 09:00:00','KE1'],['8','2026-10-01 09:00:00','KE1'],'x',null,['9']],devices:'no'});
 assert.deepEqual(d.logs,[['8','2026-10-01 09:00:00','KE1','']]);assert.deepEqual(d.devices,[]);
 for(const bad of [null,[],'x',{},{logs:'no'}])assert.throws(()=>cleanPush(bad),/Invalid request/);
 assert.throws(()=>cleanPush({logs:new Array(250001).fill(['1','2026-10-01 09:00:00','KE1'])}),/Too many/);
});

test('every call needs the key: no key, a wrong key, a browser (Origin) and the lock after many wrong keys',async()=>{
 const r=await rig();
 try{
  assert.equal((await fetch(r.base+'/__link/hello')).status,401);
  assert.equal((await fetch(r.base+'/__link/hello',{headers:{Authorization:'Bearer wrong'}})).status,401);
  assert.equal((await fetch(r.base+'/__link/hello',{headers:{...H,Origin:'https://evil.example'}})).status,403);
  assert.equal((await fetch(r.base+'/__link/hello',{headers:H})).status,200);
  assert.equal((await fetch(r.base+'/__link/hello',{headers:H,method:'POST'})).status,404);
  assert.equal((await fetch(r.base+'/__link/next',{headers:H})).status,404,'the old relay calls no longer exist');
  assert.equal((await post(r.base,gz(PUSH),{Authorization:'Bearer nope'})).status,401);assert.deepEqual(r.got,[],'a wrong key never reaches the application');
  for(let i=0;i<30;i++)await fetch(r.base+'/__link/hello',{headers:{Authorization:'Bearer wrong-'+i},});
  assert.equal((await fetch(r.base+'/__link/hello',{headers:{Authorization:'Bearer wrong-x'}})).status,429);
  assert.equal((await fetch(r.base+'/__link/hello',{headers:H})).status,200,'the right key is never held back');
  assert.ok(r.link.status().lastSeen);
 }finally{await r.close();}
});

test('a push reaches the application cleaned; bad bodies are refused; a failing application is a 502/4xx, never a hang',async()=>{
 const r=await rig();
 try{
  const ok=await post(r.base,gz(PUSH));assert.equal(ok.status,200);assert.deepEqual(await ok.json(),{ok:true,received:3,added:3});
  assert.equal(r.got.length,1);assert.equal(r.got[0].logs.length,3);assert.ok(r.link.status().lastPush);
  assert.equal((await post(r.base,JSON.stringify(PUSH),{'Content-Encoding':'identity'})).status,200,'plain JSON is fine too');
  assert.equal((await post(r.base,gz('not json'))).status,400);
  assert.equal((await post(r.base,Buffer.from('not gzip'))).status,400);
  assert.equal((await post(r.base,gz({logs:'x'}))).status,400);
  assert.equal(r.got.length,2);
 }finally{await r.close();}
 const big=await rig(null,{maxWire:2000,maxBody:50000});
 try{
  const huge=await post(big.base,gz({...PUSH,logs:Array.from({length:3000},(_,i)=>[String(i),'2026-10-01 09:00:00','KE1','x'.repeat(30)])}));assert.equal(huge.status,413);
  const bomb=await post(big.base,zlib.gzipSync(Buffer.alloc(200000,32)));assert.ok([400,413].includes(bomb.status),'a gzip bomb is not unpacked: '+bomb.status);
 }finally{await big.close();}
 const broken=await rig(async()=>({ok:false,status:500,json:()=>({error:'db down'})}));
 try{const x=await post(broken.base,gz(PUSH));assert.equal(x.status,502);assert.match((await x.json()).error,/db down/);}finally{await broken.close();}
 const refused=await rig(async()=>({ok:false,status:403,json:()=>({error:'This request is not allowed.'})}));
 try{assert.equal((await post(refused.base,gz(PUSH))).status,502);}finally{await refused.close();}
});

// ---- inside the sign-in layer: the intake has no cookie but its own key and reaches the application only as the internal call ----
test('in the layer /__link needs the key and forwards a push to /api/machine-punches with the internal key; the application is still closed without a login',async()=>{
 const seen=[];const stub=http.createServer((req,res)=>{const chunks=[];req.on('data',c=>chunks.push(c));req.on('end',()=>{seen.push({url:req.url,method:req.method,internal:req.headers['x-payroll-internal'],origin:req.headers.origin,body:Buffer.concat(chunks).toString()});
  res.writeHead(200,{'Content-Type':'application/json'});res.end(req.url==='/api/machine-punches'?'{"added":2}':'{}');});});
 const stubBase=await listen(stub);const adminHash=await hashPassword('correct-horse-battery');
 const start=async extra=>{const probe=net.createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));
  const layer=createLayer({host:'127.0.0.1',port,upstream:new URL(stubBase),publicOrigin:`http://127.0.0.1:${port}`,adminHash,internalKey:'internal-secret-0123456789',cookieSecure:false,idleMs:7200000,absoluteMs:43200000,chooseMs:900000,trustProxy:true,maxSessions:50,...extra},()=>{});
  await new Promise(r=>layer.server.listen(port,'127.0.0.1',r));return {layer,base:`http://127.0.0.1:${port}`};};
 const on=await start({linkKey:KEY}),off=await start({});
 try{
  assert.equal((await fetch(on.base+'/__link/hello')).status,401);assert.equal((await fetch(on.base+'/__link/hello',{headers:H})).status,200);
  assert.equal((await fetch(off.base+'/__link/hello',{headers:H})).status,404,'no BIOMETRIC_LINK_KEY: the intake does not exist');
  assert.equal((await fetch(on.base+'/api/records?dataset=x')).status,401);assert.equal((await fetch(on.base+'/__companies')).status,401);
  assert.equal(await rawStatus(on.base,'/__link/hello',{...H,Host:'evil.example'}),421,'only the public host name');
  assert.deepEqual(seen,[],'nothing reached the application yet');
  const r=await post(on.base,gz(PUSH));assert.equal(r.status,200);assert.equal((await r.json()).added,2);
  assert.equal(seen.length,1);assert.equal(seen[0].url,'/api/machine-punches');assert.equal(seen[0].method,'POST');assert.equal(seen[0].internal,'internal-secret-0123456789');assert.ok(seen[0].origin);
  assert.equal(JSON.parse(seen[0].body).logs.length,3);
  assert.equal((await post(off.base,gz(PUSH))).status,404);
  // a wrong key does not lock the sign-in of the same address
  for(let i=0;i<30;i++)await fetch(on.base+'/__link/hello',{headers:{Authorization:'Bearer wrong-'+i}});
  assert.equal((await fetch(on.base+'/__link/hello',{headers:{Authorization:'Bearer wrong-x'}})).status,429);assert.equal((await fetch(on.base+'/__link/hello',{headers:H})).status,200);
  const login=await fetch(on.base+'/__login',{method:'POST',headers:{'Content-Type':'application/json',Origin:on.base},body:JSON.stringify({id:'admin01',password:'wrong-password-1'})});
  assert.equal(login.status,401,'the sign-in limiter is separate: a wrong password is answered, not locked');
 }finally{await on.layer.close();await off.layer.close();await closeServer(stub);}
});
test('a key of the wrong shape switches the intake off and says so; it does not stop the sign-in layer',async()=>{
 const env={PUBLIC_ORIGIN:'https://hrm.example.com',ADMIN_PASSWORD_HASH:'scrypt$1$2$3$a$b'};
 for(const bad of ['short','a'.repeat(40)+' ']){const c=readConfig({...env,BIOMETRIC_LINK_KEY:bad});assert.equal(c.linkKey,'');assert.match(c.linkProblem,/BIOMETRIC_LINK_KEY/);}
 assert.equal(readConfig({...env,BIOMETRIC_LINK_KEY:KEY}).linkKey,KEY);assert.equal(readConfig(env).linkKey,'');
 const logs=[];const layer=createLayer({host:'127.0.0.1',port:1,upstream:new URL('http://127.0.0.1:1'),publicOrigin:'http://127.0.0.1:1',adminHash:'scrypt$x',internalKey:'',cookieSecure:false,idleMs:7200000,absoluteMs:43200000,chooseMs:900000,trustProxy:true,maxSessions:50,
  ...readConfig({...env,BIOMETRIC_LINK_KEY:'short'})},m=>logs.push(m));
 try{assert.equal(layer.link,null);assert.ok(logs.some(l=>/punch intake is NOT switched on: BIOMETRIC_LINK_KEY must be/.test(l)),JSON.stringify(logs));}finally{await layer.close();}
});

// ---- Punch Sync of the office computer ----
test('the settings of Punch Sync are checked: a server address has no path, a key has the right alphabet',()=>{
 assert.equal(cleanServer('https://hrm.example.com'),'https://hrm.example.com');assert.equal(cleanServer(' https://hrm.example.com/ '),'https://hrm.example.com');assert.equal(cleanServer('http://127.0.0.1:8080'),'http://127.0.0.1:8080');
 for(const bad of ['hrm.example.com','ftp://x.com','https://x.com/path','https://x.com/?a=1','https://user:pw@x.com','','javascript:alert(1)','http://hrm.example.com','http://192.168.11.5:8080'])assert.equal(cleanServer(bad),null,bad);
 assert.equal(cleanApp('http://127.0.0.1:5180'),'http://127.0.0.1:5180');assert.equal(cleanApp('http://127.0.0.1:5180/x'),null);
 assert.equal(cleanKey(KEY),KEY);assert.equal(cleanKey('short'),null);assert.equal(cleanKey('a'.repeat(129)),null);assert.equal(cleanKey('a'.repeat(40)+' !'),null);
 const {has,value}=parseArgs(['--key','--abc','--once']);assert.equal(value('key'),'--abc');assert.equal(has('once'),true);assert.throws(()=>parseArgs(['--server']).value('server'),/needs a value/);
 assert.deepEqual(loadPreset('/no/such/file.json'),{});
});
test('the export of the app is read into punches the server takes; dates are split into short ranges',()=>{
 const csv='﻿User ID,Name,Date Time,Machine,Verify Mode,Punch\r\n5,"Ann ""A"" Lee",2026-10-01 09:00:07,KE1,Finger,In\r\n\'=7,Bob,2026-10-01 18:01:00,KE2,Finger,Out\r\n,NoId,2026-10-01 10:00:00,KE1,Finger,In\r\n8,Cy,garbage,KE1,Finger,In\r\n';
 const rows=parseLogsCsv(csv);assert.equal(rows.length,3,'a row without a user ID is not a punch');assert.equal(rows[0].name,'Ann "A" Lee');assert.equal(rows[1].userId,'=7');
 assert.deepEqual(toLogs(rows),[['5','2026-10-01 09:00:07','KE1','Ann "A" Lee'],['=7','2026-10-01 18:01:00','KE2','Bob']]);
 assert.deepEqual(ranges('2026-01-01','2026-01-10',4),[['2026-01-01','2026-01-04'],['2026-01-05','2026-01-08'],['2026-01-09','2026-01-10']]);
 assert.equal(ranges('2026-01-01','2026-12-31',30).length,13);assert.deepEqual(ranges('2026-02-01','2026-01-01'),[]);
});

function localApp(state){
 const seen=[];
 const srv=http.createServer((req,res)=>{const chunks=[];req.on('data',c=>chunks.push(c));req.on('end',()=>{
  const body=Buffer.concat(chunks).toString(),send=(code,text,type='application/json')=>{res.writeHead(code,{'Content-Type':type});res.end(text);};
  seen.push(`${req.method} ${req.url}${body?' '+body:''}`);
  if(req.method==='GET'&&req.url==='/api/state')return send(200,JSON.stringify({devices:state.devices,autoMinutes:state.autoMinutes,totals:{logs:state.logs}}));
  if(req.method==='GET'&&req.url.startsWith('/api/export/logs?')){const q=new URL(req.url,'http://x').searchParams;const [head,...lines]=state.csv.split('\r\n');return send(200,[head,...lines.filter(l=>{const m=/(\d{4}-\d{2}-\d{2}) /.exec(l);return m&&m[1]>=q.get('from')&&m[1]<=q.get('to');})].join('\r\n')+'\r\n','text/csv; charset=utf-8');}
  if(req.method==='POST'&&/^\/api\/devices\/\d+\/download$/.test(req.url)){state.downloads=(state.downloads||0)+1;return send(200,'{"newLogs":0}');}
  if(req.method==='PUT'&&req.url==='/api/settings'){state.autoMinutes=JSON.parse(body).autoMinutes;return send(200,'{"ok":true}');}
  send(404,'{"error":"Not found"}');});});
 return {srv,seen};
}
test('Punch Sync: first round sends everything since the start day, later rounds only a heartbeat until the app has new punches; machines are asked to download; the server sees who sent',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'punch-sync-'));
 const state={devices:[{id:1,name:'KE1',ip:'192.168.11.180',port:4370,status:'online',syncedAt:null,lastPunch:'2026-10-01 18:01:00',storedLogs:2,storedUsers:1,busy:null}],autoMinutes:0,logs:2,
  csv:'﻿User ID,Name,Date Time,Machine,Verify Mode,Punch\r\n5,Ann,2026-10-01 09:00:07,KE1,Finger,In\r\n5,Ann,2026-10-01 18:01:00,KE1,Finger,Out\r\n'};
 const app=localApp(state),appBase=await listen(app.srv);
 const r=await rig();const logs=[];
 try{
  const sync=createSync({server:r.base,key:KEY,app:appBase,data:dir,log:m=>logs.push(m),since:'2026-09-20',startLocal:false});
  const first=await sync.round();
  assert.equal(first.offline,false);assert.equal(r.got.length>=1,true);assert.equal(r.got[0].logs.length,2);
  assert.equal(r.got[0].from,'2026-09-20');assert.equal(r.got[0].devices[0].name,'KE1');assert.equal(state.autoMinutes,15,'the automatic download of the app is switched on');assert.equal(state.downloads,1,'the machine was asked to download');
  assert.match(r.link.status().agent,/^Punch Sync 2\.0 on /);
  const n=r.got.length;
  const second=await sync.round();assert.equal(second.sent,0);assert.equal(r.got.length,n+1,'a heartbeat is still sent');assert.deepEqual(r.got[n].logs,[]);assert.equal(r.got[n].from,'');
  state.logs=3;state.csv+='6,Bob,2026-10-02 08:55:00,KE1,Finger,In\r\n';
  const third=await sync.round();assert.equal(third.sent,3);assert.equal(r.got.at(-1).logs.length,3);
  assert.ok(app.seen.some(l=>/^GET \/api\/export\/logs\?from=\d{4}-\d{2}-\d{2}&to=/.test(l)));
  assert.ok(!app.seen.some(l=>/^(DELETE|PUT \/api\/devices|POST \/api\/devices$)/.test(l)),'nothing on the app is changed except the download and the interval');
 }finally{await r.close();await closeServer(app.srv);fs.rmSync(dir,{recursive:true,force:true});}
});
test('Punch Sync: the app not running is reported and nothing is sent; a refused key or a down server fails the round',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'punch-sync-'));const r=await rig();const logs=[];
 try{
  const none=createSync({server:r.base,key:KEY,app:'http://127.0.0.1:1',data:dir,log:m=>logs.push(m),startLocal:false,downloadWaitMs:1000,retryMs:50});
  const out=await none.round();assert.equal(out.offline,true);assert.deepEqual(r.got,[]);assert.ok(logs.some(l=>/not running/.test(l)));
  const state={devices:[],autoMinutes:15,logs:0,csv:'﻿User ID,Name,Date Time,Machine,Verify Mode,Punch\r\n'};const app=localApp(state),appBase=await listen(app.srv);
  try{
   const wrong=createSync({server:r.base,key:'Z'.repeat(43),app:appBase,data:dir,log:()=>{},startLocal:false});
   await assert.rejects(()=>wrong.round(),/refused the key/);
   const c=await checkKey({server:r.base,key:'Z'.repeat(43)});assert.equal(c.kind,'key');assert.equal((await checkKey({server:r.base,key:KEY})).ok,true);
   const gone=await checkKey({server:'http://127.0.0.1:1',key:KEY,timeoutMs:2000});assert.equal(gone.kind,'network');
   const dead=createSync({server:'http://127.0.0.1:1',key:KEY,app:appBase,data:dir,log:()=>{},startLocal:false});await assert.rejects(()=>dead.round());
  }finally{await closeServer(app.srv);}
 }finally{await r.close();fs.rmSync(dir,{recursive:true,force:true});}
});
