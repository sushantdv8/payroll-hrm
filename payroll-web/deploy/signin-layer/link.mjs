// The punch intake of a hosted Payroll Workspace (plain Node.js, no packages).
//
// The machines are on the office network, a hosting cannot reach them. A small program on an office computer ("Punch Sync", biometric-web/link/server-link.mjs)
// reads the punches from the Biometric Attendance app there and PUSHES them to this server over HTTPS - outgoing calls only, nothing is opened in the office router:
//
//   machines --> Biometric Attendance app (office PC) --> Punch Sync --POST /__link/punches--> this layer --> the application (/api/machine-punches) --> its database
//
// * Only two calls exist: GET /__link/hello (is the key right?) and POST /__link/punches (a gzip or plain JSON body, at most MAX_BODY after unpacking).
// * Every call needs the key (BIOMETRIC_LINK_KEY, Authorization: Bearer ...), compared in constant time. Wrong keys are counted per address and locked out like wrong
//   passwords (a limiter of its own), and answered without reading their body. A call with an Origin header (a browser) is refused.
// * What arrives is checked here (shape, sizes, dates) before the application gets it; the application checks it again.
import crypto from 'node:crypto';
import zlib from 'node:zlib';

export const MAX_BODY=24*1024*1024,MAX_WIRE=6*1024*1024,MAX_LOGS=250000;
const TS=/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/;

// Cleans one push; throws {status,message} for something that is not a push. The result is what the application is sent.
export function cleanPush(input){
 const bad=m=>Object.assign(new Error(m),{status:400});
 if(!input||typeof input!=='object'||Array.isArray(input))throw bad('Invalid request.');
 const str=(v,n)=>typeof v==='string'?v.replace(/[\u0000-\u001f]/g,'').slice(0,n):'';
 const devices=(Array.isArray(input.devices)?input.devices:[]).slice(0,100).map(d=>d&&typeof d==='object'?{id:Number(d.id)||0,name:str(d.name,60),ip:str(d.ip,60),port:Number(d.port)||0,status:str(d.status,20),message:d.message==null?null:str(d.message,200),syncedAt:d.syncedAt==null?null:str(d.syncedAt,30),lastPunch:d.lastPunch==null?null:str(d.lastPunch,30),storedLogs:Number(d.storedLogs)||0,storedUsers:Number(d.storedUsers)||0}:null).filter(Boolean);
 if(!Array.isArray(input.logs))throw bad('Invalid request.');
 if(input.logs.length>MAX_LOGS)throw bad('Too many punches in one push.');
 const logs=[];
 for(const l of input.logs){
  if(!Array.isArray(l)||l.length<3)continue;
  const user=str(l[0],40).trim(),ts=str(l[1],19),machine=str(l[2],60),name=str(l[3],80);
  if(!user||user==='__proto__'||!machine||!TS.test(ts))continue;
  logs.push([user,ts.length===16?ts+':00':ts,machine,name]);
 }
 return {agent:str(input.agent,60),version:str(input.version,20),devices,autoMinutes:Number(input.autoMinutes)||0,from:str(input.from,10),to:str(input.to,10),logs};
}


// The cleanup lists and results, checked here (shape and sizes) before they are passed on; the application checks them again.
const idStr=(v,n)=>typeof v==='string'||typeof v==='number'?String(v).replace(/[\u0000-\u001f]/g,'').slice(0,n):'';
export function cleanJobs(list){return (Array.isArray(list)?list:[]).slice(0,100).map(j=>j&&typeof j==='object'?{job:idStr(j.job,60),punchId:idStr(j.punchId,24)}:null).filter(j=>j&&j.job&&/^[A-Za-z0-9_.-]{1,24}$/.test(j.punchId));}
export function cleanResults(list){
 const RESULTS=new Set(['removed','not-on-machine','kept-admin','error']);
 return (Array.isArray(list)?list:[]).slice(0,200).map(r=>r&&typeof r==='object'?{job:idStr(r.job,60),machines:(Array.isArray(r.machines)?r.machines:[]).slice(0,30).map(m=>m&&typeof m==='object'&&RESULTS.has(m.result)?{machine:idStr(m.machine,60),result:m.result,name:idStr(m.name,80),card:Number(m.card)||0,uid:Number(m.uid)||0,privilege:Number(m.privilege)||0,error:idStr(m.error,200)}:null).filter(Boolean)}:null).filter(r=>r&&r.job);
}
// limiter / ipBucket come from the sign-in layer; forward(body) hands a cleaned push to the application and answers {status, json()}
export function createLink({key,log=()=>{},limiter,ipBucket,forward,call,now=Date.now,maxWire=MAX_WIRE,maxBody=MAX_BODY}){
 if(!/^[A-Za-z0-9_-]{32,128}$/.test(key||''))throw new Error('BIOMETRIC_LINK_KEY must be 32 to 128 characters (letters, digits, - and _).');
 const secret=crypto.randomBytes(32),keyMac=crypto.createHmac('sha256',secret).update(key).digest();
 const keyOk=v=>crypto.timingSafeEqual(crypto.createHmac('sha256',secret).update(String(v)).digest(),keyMac);
 let lastSeen=0,agent='',lastPush=0,refused=null,busy=false,lastLogged=0;const wrongLogged=new Map();
 const send=(res,code,body,extra={})=>{if(res.headersSent)return;res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...extra});res.end(JSON.stringify(body));};
 const refuse=(req,res,code,body,extra={})=>{if(res.headersSent){req.socket.destroy();return;}res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',Connection:'close',...extra});res.end(JSON.stringify(body),()=>req.socket.destroy());};
 const agentName=req=>String(req.headers['x-link-agent']||'').replace(/[^A-Za-z0-9 ._/()-]/g,'').slice(0,60);
 const turnedAway=(req,ip,keyLength)=>{const t=now(),name=agentName(req);refused={at:t,ip:ip||'',agent:name,keyLength};const last=wrongLogged.get(ip)||0;
  if(t-last>60000){wrongLogged.set(ip,t);if(wrongLogged.size>1000)wrongLogged.clear();log(`punch intake: a call from ${ip||'an unknown address'}${name?` (${name})`:''} was turned away: ${keyLength?`a wrong key (${keyLength} characters)`:'no key'}`);}};
 const readBody=(req,limit,ms=120000)=>new Promise((resolve,reject)=>{
  const fail=(status,message)=>reject(Object.assign(new Error(message),{status}));
  const declared=req.headers['content-length'];if(declared!==undefined&&(!/^\d+$/.test(declared)||Number(declared)>limit))return fail(413,'Too large.');
  const parts=[];let size=0;const timer=setTimeout(()=>fail(408,'Too slow.'),ms);
  req.on('data',c=>{size+=c.length;if(size>limit){clearTimeout(timer);fail(413,'Too large.');req.destroy();}else parts.push(c);});
  req.on('end',()=>{clearTimeout(timer);resolve(Buffer.concat(parts));});req.on('error',()=>{clearTimeout(timer);fail(400,'Invalid request.');});req.on('close',()=>clearTimeout(timer));
 });
 const gunzip=buf=>new Promise((resolve,reject)=>zlib.gunzip(buf,{maxOutputLength:maxBody},(e,out)=>e?reject(Object.assign(new Error('Invalid request.'),{status:400})):resolve(out)));
 // a successful call: who is the office computer (a copy of the key used from another address shows up in the log)
 const seen=(req,ip)=>{const t=now();lastSeen=t;refused=null;const name=agentName(req);if(name)agent=name;if(t-lastLogged>3600000){lastLogged=t;log(`punch intake: call from ${ip||'an unknown address'}${agent?` (${agent})`:''}`);}};

 async function push(req,res){
  if(busy){req.resume();return send(res,503,{error:'Busy. Try again in a minute.'},{'Retry-After':'30'});}
  busy=true;
  try{
   let buf=await readBody(req,maxWire);
   if(/^gzip$/i.test(String(req.headers['content-encoding']||'')))buf=await gunzip(buf);
   let input;try{input=JSON.parse(buf.toString('utf8'));}catch{return send(res,400,{error:'Invalid request.'});}
   const clean=cleanPush(input);
   const r=await forward(clean);
   let j={};try{j=r.json();}catch{/* not json */}
   if(!r.ok){log(`punch intake: the application answered ${r.status}`);return send(res,r.status>=400&&r.status<500&&r.status!==403?r.status:502,{error:typeof j.error==='string'?j.error.slice(0,200):'The server could not save the punches.'});}
   lastPush=now();
   log(`punch intake: ${clean.logs.length} punches received (${j.added??'?'} new) from ${agent||'the office'}`);
   return send(res,200,{ok:true,received:clean.logs.length,added:Number(j.added)||0});
  }finally{busy=false;}
 }
 // One entry for the layer: GET /__link/hello, POST /__link/punches. Never throws.
 function route(req,res,url,ip){
  const fail=e=>{if(e&&e.status&&e.status<500)return send(res,e.status,{error:e.status===413?'Too large.':'Invalid request.'},e.status===413||e.status===408?{Connection:'close'}:{});log('punch intake: '+String(e&&e.message||e));return send(res,500,{error:'Something went wrong.'});};
  try{
   if(req.headers.origin!==undefined)return refuse(req,res,403,{error:'Not allowed.'});
   const bucket=ipBucket(ip);
   const auth=/^Bearer ([A-Za-z0-9_-]{1,200})$/.exec(String(req.headers.authorization||''));
   if(!auth||!keyOk(auth[1])){
    const locked=limiter.checkIp(bucket),length=auth?auth[1].length:0;
    if(locked){turnedAway(req,ip,length);return refuse(req,res,429,{error:'Too many attempts.'},{'Retry-After':String(locked)});}
    limiter.fail(bucket,bucket+'|link');turnedAway(req,ip,length);return refuse(req,res,401,{error:'Not allowed.'});
   }
   limiter.ok(bucket+'|link');
   seen(req,ip);
   const p=url.pathname;
   if(p==='/__link/hello'&&req.method==='GET')return send(res,200,{ok:true,time:now()});
   if(p==='/__link/punches'&&req.method==='POST'){push(req,res).catch(fail);return;}
   // Inactive-user cleanup: the Punch IDs to remove from the machines (GET) and what the office computer did (POST). The application decides; this layer only checks the shape.
   if(p==='/__link/commands'&&req.method==='GET'&&call){req.resume();call('GET','/api/machine-commands').then(r=>{let j={};try{j=r.json();}catch{/* not json */}if(!r.ok)return send(res,502,{error:'The server could not answer.'});send(res,200,{remove:cleanJobs(j.remove)});}).catch(fail);return;}
   if(p==='/__link/results'&&req.method==='POST'&&call){readBody(req,2*1024*1024,30000).then(async buf=>{let input;try{input=JSON.parse(buf.toString('utf8'));}catch{return send(res,400,{error:'Invalid request.'});}
    const results=cleanResults(input&&input.results);const r=await call('POST','/api/machine-commands',{results});if(!r.ok)return send(res,502,{error:'The server could not save the results.'});log(`punch intake: cleanup results for ${results.length} Punch ID(s)`);send(res,200,{ok:true});}).catch(fail);return;}
   req.resume();return send(res,404,{error:'Not found.'});
  }catch(e){fail(e);}
 }
 const status=()=>({enabled:true,lastSeen:lastSeen||null,lastPush:lastPush||null,agent,turnedAway:refused&&now()-refused.at<3600000?{secondsAgo:Math.round((now()-refused.at)/1000),ip:refused.ip,agent:refused.agent,keyLength:refused.keyLength}:null});
 return {route,status,close:()=>undefined};
}
