// Punch Sync: sends the punches of the eSSL machines to a Payroll Workspace server, by itself, every few minutes.
//
// The machines are on the office network, a server on the internet cannot reach them. The Biometric Attendance app on THIS computer downloads them
// (http://127.0.0.1:5180); this program starts that app when it is not running, reads its punches and PUSHES them to the server over HTTPS (outgoing calls only:
// nothing has to be opened in the office router). The server keeps them; Time Updation there has an "Update from machines" button, nothing else to do.
//
//   node --no-warnings punch-sync.mjs                       run (the first time it asks for the server address and the key unless punch-sync.json came with it)
//   node --no-warnings punch-sync.mjs --server https://hrm.example.com --key <key>     save these and run
//   node --no-warnings punch-sync.mjs --once                one round (download, send) and stop
//   node --no-warnings punch-sync.mjs --test                ask the server once whether it is reachable and accepts the key (nothing is saved)
//   node --no-warnings punch-sync.mjs --status              show the saved settings (the key is not shown)
//   node --no-warnings punch-sync.mjs --install-startup     start it by itself when this Windows user signs in (--remove-startup undoes it)
//   A file punch-sync.json next to this program (or --settings <file>) with {"server": "...", "key": "..."} is used as it is: a package made for this office needs no typing.
//   --app http://127.0.0.1:5180  the local Biometric Attendance app      --data <folder>  where settings/log are kept      --every <minutes>  (default 10)
//   --since YYYY-MM-DD  the first day to send on the first round (default: 150 days back)      --quiet  no window output      --no-start  do not start the app
//
// Safety: this program only READS from the local app (the machine list, the punches export, and the app's own "download this machine now"), and only talks to the one
// server it is set up for. A redirect is never followed, what the server answers is size-limited and never written to the log as it is. The key is the
// BIOMETRIC_LINK_KEY of the server. No packages: Node.js 22.13 or newer (the Node of Biometric Attendance / Payroll Workspace is fine).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import readline from 'node:readline';
import {execFile,spawn} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';

export const VERSION='2.0';
const here=path.dirname(fileURLToPath(import.meta.url));
const defaultData=()=>process.env.BIOMETRIC_DATA||(process.env.LOCALAPPDATA?path.join(process.env.LOCALAPPDATA,'BiometricAttendance'):path.join(os.homedir(),'.biometric-attendance'));
const pad=n=>String(n).padStart(2,'0');
const stamp=()=>{const d=new Date();return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;};
const dayOf=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const daysAgo=n=>{const d=new Date();d.setDate(d.getDate()-n);return dayOf(d);};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const clean=s=>String(s).replace(/[^\x20-\x7e]/g,'?').slice(0,160);
const reason=e=>(e&&e.cause&&(e.cause.code||e.cause.message))||(e&&e.message)||e;
const drain=r=>{try{return r.body?r.body.cancel().catch(()=>{}):undefined;}catch{return undefined;}};
const DATE=/^(\d{4})-(\d{2})-(\d{2})$/;
export const realDay=s=>{const m=DATE.exec(String(s));if(!m)return false;const d=new Date(Date.UTC(+m[1],+m[2]-1,+m[3]));return d.getUTCFullYear()===+m[1]&&d.getUTCMonth()===+m[2]-1&&d.getUTCDate()===+m[3];};

// the server address: https (a key travels in every call), or http to this very computer (tests); no path
export function cleanServer(value){
 let u;try{u=new URL(String(value||'').trim());}catch{return null;}
 if(!/^https?:$/.test(u.protocol)||u.pathname.replace(/\/+$/,'')!==''||u.search||u.hash||u.username||u.password)return null;
 if(u.protocol==='http:'&&!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname))return null;
 return u.origin;
}
export function cleanApp(value){
 let u;try{u=new URL(String(value||'').trim());}catch{return null;}
 if(!/^https?:$/.test(u.protocol)||u.pathname.replace(/\/+$/,'')!==''||u.search||u.hash||u.username||u.password)return null;
 return u.origin;
}
export const cleanKey=v=>/^[A-Za-z0-9_-]{32,128}$/.test(String(v||'').trim())?String(v).trim():null;

// The app's "Punch logs" CSV: User ID,Name,Date Time,Machine,Verify Mode,Punch (quoted cells, '=' / '+' / '@' prefixed with ').
export function parseLogsCsv(text){
 const out=[];let row=[],cell='',quoted=false,header=true;
 const s=text.replace(/^﻿/,'');
 const unquote=v=>/^'[=+@]/.test(v)?v.slice(1):v;
 const end=()=>{row.push(cell);cell='';if(header)header=false;else if(row.length>=4&&row[0])out.push({userId:unquote(row[0]).trim(),name:unquote(row[1]||'').trim(),ts:row[2].trim(),machine:unquote(row[3]).trim()});row=[];};
 for(let i=0;i<s.length;i++){const c=s[i];
  if(quoted){if(c==='"'){if(s[i+1]==='"'){cell+='"';i++;}else quoted=false;}else cell+=c;continue;}
  if(c==='"')quoted=true;else if(c===',')row.push(cell),cell='';else if(c==='\n')end();else if(c!=='\r')cell+=c;}
 if(cell||row.length)end();
 return out;
}
// one punch as the server wants it: [user, 'YYYY-MM-DD HH:MM:SS', machine, name]
export function toLogs(rows){
 const out=[];
 for(const r of rows){const m=/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(:\d{2})?/.exec(r.ts||'');if(!m||!r.userId||!r.machine)continue;out.push([r.userId,`${m[1]} ${m[2]}${m[3]||':00'}`,r.machine,r.name||'']);}
 return out;
}
// ranges of at most `span` days from `from` to `to` (YYYY-MM-DD)
export function ranges(from,to,span=30){
 const out=[];let a=Date.parse(from+'T00:00:00Z');const end=Date.parse(to+'T00:00:00Z');
 while(a<=end){const b=Math.min(end,a+(span-1)*864e5);out.push([new Date(a).toISOString().slice(0,10),new Date(b).toISOString().slice(0,10)]);a=b+864e5;}
 return out;
}

const agentHeader=()=>`Punch Sync ${VERSION} on ${os.hostname()}`.replace(/[^A-Za-z0-9 ._/()-]/g,'').slice(0,60);
const refusedKey=key=>`The server refused the key (the one given has ${key.length} characters; a key made by the server has 43).`;
// Asks the server once - GET /__link/hello - whether it is reachable and accepts the key. {ok, kind: 'ok' | 'key' | 'wait' | 'off' | 'status' | 'network', message}
export async function checkKey({server,key,fetchImpl=fetch,timeoutMs=20000}){
 try{
  const r=await fetchImpl(`${server}/__link/hello`,{headers:{Authorization:`Bearer ${key}`,'X-Link-Agent':agentHeader()},redirect:'error',signal:AbortSignal.timeout(timeoutMs)});
  await drain(r);
  if(r.ok)return {ok:true,kind:'ok',message:'The server accepted the key.'};
  if(r.status===401)return {ok:false,kind:'key',message:refusedKey(key)};
  if(r.status===429)return {ok:false,kind:'wait',message:'The server asks to wait (too many wrong keys came from this address). Try again in a few minutes.'};
  if(r.status===404)return {ok:false,kind:'off',message:'The server does not have the punch intake switched on (BIOMETRIC_LINK_KEY is not set there).'};
  return {ok:false,kind:'status',message:`The server answered ${r.status}.`};
 }catch(e){return {ok:false,kind:'network',message:`Cannot reach ${server} (${clean(reason(e))}). Check the internet connection of this computer, and the server address.`};}
}

// ---- the local Biometric Attendance app ----
async function localJson(fetchImpl,app,p,{method='GET',timeout=30000,json}={}){
 const r=await fetchImpl(app+p,{method,headers:json===undefined?{}:{'Content-Type':'application/json'},body:json===undefined?undefined:JSON.stringify(json),redirect:'manual',signal:AbortSignal.timeout(timeout)});
 if(r.status>=300&&r.status<400){await drain(r);throw new Error('The Biometric Attendance app answered with a redirect.');}
 if(!r.ok){let m='';try{m=String((await r.json()).error||'');}catch{/* no text */}throw new Error(m?clean(m):`The Biometric Attendance app answered ${r.status}.`);}
 return r;
}
// where the Biometric Attendance app is installed (next to this program, or the per-user install of its setup)
export function findApp(extra=[]){
 const roots=[...extra,path.join(here,'..'),path.join(here,'BiometricAttendance'),process.env.LOCALAPPDATA&&path.join(process.env.LOCALAPPDATA,'Programs','BiometricAttendance')].filter(Boolean);
 for(const root of roots){
  const nodeExe=path.join(root,'node','node.exe'),dir=path.join(root,'app');
  if(fs.existsSync(path.join(dir,'server.mjs'))&&fs.existsSync(nodeExe))return {node:nodeExe,dir};
  if(fs.existsSync(path.join(root,'server.mjs'))&&fs.existsSync(path.join(root,'lib','zk.mjs')))return {node:process.execPath,dir:root};   // a plain copy of the source folder
 }
 return null;
}
let started=0;
function startApp(log,data){
 const found=findApp();if(!found){log('The Biometric Attendance app is not installed on this computer (install BiometricAttendance_Setup).');return false;}
 if(Date.now()-started<60000)return true;started=Date.now();
 try{const child=spawn(found.node,['--no-warnings','server.mjs',`--data=${process.env.LOCALAPPDATA?path.join(process.env.LOCALAPPDATA,'BiometricAttendance'):data}`],{cwd:found.dir,detached:true,stdio:'ignore',windowsHide:true});child.unref();log('Started the Biometric Attendance app.');return true;}
 catch(e){log('Could not start the Biometric Attendance app: '+clean(reason(e)));return false;}
}

// ---- one round: make sure the app runs, ask it to download the machines, send the punches the server does not have ----
export function createSync({server,key,app='http://127.0.0.1:5180',data,log=console.log,fetchImpl=fetch,since,startLocal=true,downloadWaitMs=300000,retryMs=5000}){
 const stateFile=path.join(data,'punch-sync-state.json');
 const load=()=>{try{return JSON.parse(fs.readFileSync(stateFile,'utf8'))||{};}catch{return {};}};
 const save=s=>{try{fs.mkdirSync(data,{recursive:true});fs.writeFileSync(stateFile,JSON.stringify(s));}catch{/* a state that cannot be kept only makes the next round send more */}};
 const headers={Authorization:`Bearer ${key}`,'X-Link-Agent':agentHeader()};
 let lastError='';const say=m=>{if(m!==lastError){lastError=m;log(m);}};
 async function ready(){
  for(let i=0;i<3;i++){try{return await (await localJson(fetchImpl,app,'/api/state')).json();}catch{if(i===0&&startLocal)startApp(log,data);await sleep(i===0&&startLocal?15000:retryMs);}}
  return null;
 }
 async function push(body){
  const gz=zlib.gzipSync(Buffer.from(JSON.stringify(body)));
  const r=await fetchImpl(server+'/__link/punches',{method:'POST',headers:{...headers,'Content-Type':'application/json','Content-Encoding':'gzip'},body:gz,redirect:'error',signal:AbortSignal.timeout(120000)});
  let text='';try{text=(await r.text()).slice(0,500);}catch{/* ignored */}
  if(r.status===401)throw new Error(refusedKey(key));
  if(r.status===404)throw new Error('The server does not have the punch intake switched on (BIOMETRIC_LINK_KEY is not set there).');
  if(r.status===429)throw new Error('The server asks to wait (too many wrong keys from this address).');
  if(!r.ok)throw new Error(`The server answered ${r.status}${text?' ('+clean(text)+')':''}.`);
  try{return JSON.parse(text);}catch{return {};}
 }
 // Inactive-user cleanup: the server lists the Punch IDs of people with no attendance for 60 days (GET /__link/commands); the local app removes them from every machine
 // (POST /api/remove-users) and the outcome - who was removed, from which machine - is reported back (POST /__link/results). Nothing happens when the list is empty.
 const bare=v=>String(v).trim().toLowerCase().replace(/^0+(?=.)/,'');
 async function cleanup(){
  let jobs;
  try{const r=await fetchImpl(server+'/__link/commands',{headers,redirect:'error',signal:AbortSignal.timeout(60000)});if(!r.ok){await drain(r);return 0;}jobs=(await r.json()).remove;}catch{return 0;}
  if(!Array.isArray(jobs)||!jobs.length)return 0;
  const report=async results=>{try{const r=await fetchImpl(server+'/__link/results',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({results}),redirect:'error',signal:AbortSignal.timeout(60000)});await drain(r);}catch(e){log('Could not report the cleanup: '+clean(reason(e)));}};
  let answers;
  try{answers=(await (await localJson(fetchImpl,app,'/api/remove-users',{method:'POST',json:{ids:jobs.map(j=>String(j.punchId))},timeout:600000})).json()).results||[];}
  catch(e){log('Inactive-user cleanup failed: '+clean(reason(e)));await report(jobs.map(j=>({job:String(j.job),machines:[{machine:'',result:'error',error:clean(reason(e)).slice(0,200)}]})));return 0;}
  const results=jobs.map(j=>({job:String(j.job),machines:answers.map(m=>{
   if(m.error)return {machine:m.machine,result:'error',error:String(m.error).slice(0,200)};
   const gone=(m.removed||[]).find(u=>bare(u.userId)===bare(j.punchId)),kept=(m.kept||[]).find(u=>bare(u.userId)===bare(j.punchId));
   if(gone)return {machine:m.machine,result:'removed',name:String(gone.name||''),card:Number(gone.card)||0,uid:Number(gone.uid)||0,privilege:Number(gone.privilege)||0};
   if(kept)return {machine:m.machine,result:'kept-admin',name:String(kept.name||''),uid:Number(kept.uid)||0,privilege:14};
   return {machine:m.machine,result:'not-on-machine'};})}));
  await report(results);
  const n=results.reduce((a,r)=>a+r.machines.filter(m=>m.result==='removed').length,0);log(`Inactive-user cleanup: ${jobs.length} Punch ID(s), removed ${n} machine entr${n===1?'y':'ies'}.`);
  return n;
 } // returns {sent, added, state}; throws when the server could not be reached or refused
 async function round({force=false}={}){
  let state=await ready();
  if(!state){say('The Biometric Attendance app is not running on this computer and could not be started - nothing was sent.');return {sent:0,added:0,state:null,offline:true};}
  if(!Number(state.autoMinutes)){try{await localJson(fetchImpl,app,'/api/settings',{method:'PUT',json:{autoMinutes:15}});}catch{/* the app keeps its own interval */}}
  // the machines: ask the app to read each one that has not been read in the last few minutes (one at a time; a machine that is off is only a log line)
  for(const d of state.devices||[]){
   const age=d.syncedAt?Date.now()-Date.parse(String(d.syncedAt).replace(' ','T')):Infinity;
   if(d.busy||age<8*60000)continue;
   try{await localJson(fetchImpl,app,`/api/devices/${Number(d.id)}/download`,{method:'POST',timeout:downloadWaitMs});}catch(e){log(`Machine ${clean(d.name)}: ${clean(reason(e))}`);}
  }
  try{state=await (await localJson(fetchImpl,app,'/api/state')).json();}catch{/* the first answer does */}
  const saved=load();const total=Number(state.totals?.logs)||0;
  // The punches of the last 35 days are sent whenever the app has a different number of punches than at the last send (a machine that was off for days brings OLD punches),
  // everything since `since` on the first round and once a day; otherwise only the machine list goes (it shows the server that this computer is alive).
  const today=dayOf(new Date());
  const full=force||!saved.sentAt||Date.now()-(saved.fullAt||0)>20*3600000;
  const changed=total!==saved.total;
  const from=full?(since&&realDay(since)?since:daysAgo(150)):changed?daysAgo(35):'';
  const devices=(state.devices||[]).slice(0,100).map(d=>({id:d.id,name:d.name,ip:d.ip,port:d.port,status:d.status,message:d.message??null,syncedAt:d.syncedAt??null,lastPunch:d.lastPunch??null,storedLogs:d.storedLogs,storedUsers:d.storedUsers}));
  const base={agent:agentHeader(),version:VERSION,devices,autoMinutes:Number(state.autoMinutes)||0,from:from||'',to:today};
  let sent=0,added=0;
  if(!from){await push({...base,logs:[]});}
  else{
   let logs=[];
   for(const [a,b] of ranges(from,today)){
    const r=await localJson(fetchImpl,app,'/api/export/logs?'+new URLSearchParams({from:a,to:b}),{timeout:180000});
    logs=logs.concat(toLogs(parseLogsCsv(await r.text())));
   }
   const parts=[];for(let i=0;i<logs.length;i+=40000)parts.push(logs.slice(i,i+40000));if(!parts.length)parts.push([]);
   for(const part of parts){const j=await push({...base,logs:part});sent+=part.length;added+=Number(j.added)||0;}
  }
  save({...saved,total,sentAt:Date.now(),...(full?{fullAt:Date.now()}:{})});
  if(lastError){log('Connected again.');lastError='';}
  if(sent)log(`Sent ${sent} punches (${added} new on the server), ${devices.length} machines.`);
  const cleaned=await cleanup().catch(e=>{log('Inactive-user cleanup: '+clean(reason(e)));return 0;});
  return {sent,added,state,offline:false,cleaned};
 }
 return {round};
}

// ---- settings and the command line ----
const fileOf=data=>path.join(data,'punch-sync.json');
export function loadSettings(data){try{const j=JSON.parse(fs.readFileSync(fileOf(data),'utf8'));return j&&typeof j==='object'?j:{};}catch{return {};}}
export function saveSettings(data,s){fs.mkdirSync(data,{recursive:true});fs.writeFileSync(fileOf(data),JSON.stringify(s,null,1),{mode:0o600});}
export function parseArgs(argv){
 const has=n=>argv.includes('--'+n);
 const value=n=>{const i=argv.indexOf('--'+n);if(i<0)return undefined;if(i+1>=argv.length)throw new Error(`--${n} needs a value.`);return argv[i+1];};
 return {has,value};
}
export const ask=(question,stdin=process.stdin,stdout=process.stdout)=>new Promise(resolve=>{const rl=readline.createInterface({input:stdin,output:stdout});rl.question(question,a=>{rl.close();resolve(a.trim());});});
export function loadPreset(file){try{const j=JSON.parse(fs.readFileSync(file,'utf8'));return j&&typeof j==='object'&&!Array.isArray(j)?j:{};}catch{return {};}}

const STARTUP_NAME='Punch Sync.lnk';
const startupFolder=()=>path.join(process.env.APPDATA||'','Microsoft','Windows','Start Menu','Programs','Startup');
function startupShortcut(on){
 if(process.platform!=='win32'){console.log('--install-startup works on Windows only.');return Promise.resolve();}
 const link=path.join(startupFolder(),STARTUP_NAME),cmd=path.join(here,'Start Punch Sync.cmd');
 if(!on){try{fs.unlinkSync(link);console.log('Removed the shortcut from the Startup folder.');}catch{console.log('There was no shortcut in the Startup folder.');}return Promise.resolve();}
 try{fs.mkdirSync(startupFolder(),{recursive:true});}catch{/* the shortcut says if it cannot be made */}
 const q=s=>s.replace(/'/g,"''");
 const ps=`$s=(New-Object -ComObject WScript.Shell).CreateShortcut('${q(link)}');$s.TargetPath='${q(cmd)}';$s.Arguments='--quiet';$s.WorkingDirectory='${q(here)}';$s.WindowStyle=7;$s.Description='Punch Sync';$s.Save()`;
 return new Promise(resolve=>execFile('powershell',['-NoProfile','-NonInteractive','-Command',ps],{windowsHide:true,timeout:20000},err=>{console.log(err?'Could not make the shortcut: '+err.message:`Done: Punch Sync starts by itself when you sign in to Windows (${link}).`);resolve();}));
}

async function main(){
 const [major,minor]=process.versions.node.split('.').map(Number);
 if(major<20||(major===20&&minor<3)||typeof fetch!=='function'||typeof AbortSignal.any!=='function'){console.error(`This Node.js is too old (${process.versions.node}). Install Node.js 22.13 or newer from https://nodejs.org (LTS).`);process.exit(1);}
 const {has,value}=parseArgs(process.argv.slice(2));
 let dataArg,serverArg,keyArg,appArg,settingsArg,everyArg,sinceArg;
 try{dataArg=value('data');serverArg=value('server');keyArg=value('key');appArg=value('app');settingsArg=value('settings');everyArg=value('every');sinceArg=value('since');}catch(e){console.error(e.message);process.exit(2);}
 const data=path.resolve(dataArg??defaultData());
 if(has('install-startup')){await startupShortcut(true);return;}
 if(has('remove-startup')){await startupShortcut(false);return;}
 const saved=loadSettings(data);
 const presetFile=path.resolve(settingsArg??path.join(here,'punch-sync.json'));
 if(settingsArg!==undefined&&!fs.existsSync(presetFile)){console.error(`The settings file ${presetFile} does not exist.`);process.exit(2);}
 const preset=fs.existsSync(presetFile)&&presetFile!==fileOf(data)?loadPreset(presetFile):{};
 const usePreset=!!(preset.server||preset.key);
 const s={...saved,...preset};
 if(has('status')){console.log(s.server?`Server: ${s.server}\nKey: ${s.key?'set ('+String(s.key).length+' characters)':'not set'}\nLocal app: ${s.app||'http://127.0.0.1:5180'}\nSettings file: ${usePreset?presetFile:fileOf(data)}`:`Not set up yet (settings file: ${fileOf(data)}).`);return;}
 const quiet=has('quiet');
 let server=serverArg!==undefined?cleanServer(serverArg):cleanServer(s.server),key=keyArg!==undefined?cleanKey(keyArg):cleanKey(s.key);
 const app=appArg!==undefined?cleanApp(appArg):(cleanApp(s.app)||'http://127.0.0.1:5180');
 const every=Math.max(2,Math.min(120,Number(everyArg??s.every)||10));
 if(serverArg!==undefined&&!server){console.error('The server address must look like https://hrm.example.com (https, no path).');process.exit(2);}
 if(keyArg!==undefined&&!key){console.error('That is not a key (32 to 128 letters, digits, - and _).');process.exit(2);}
 if(!server||!key){
  if(quiet||!process.stdin.isTTY){console.error('Punch Sync is not set up yet: run it once without --quiet and enter the server address and the key.');process.exit(2);}
  console.log('Punch Sync sends the punches of the machines to your Payroll Workspace server.\n');
  while(!server){server=cleanServer(await ask('Server address (for example https://hrm.example.com): '));if(!server)console.log('That does not look like an address. Use https://... with no path.');}
  while(!key){key=cleanKey(await ask('Key (paste it here with a right-click, then press Enter): '));if(!key)console.log('That is not a key (32 to 128 letters, digits, - and _).');}
 }
 if(has('test')){const c=await checkKey({server,key});console.log(c.ok?`OK: ${server} accepts the key (${key.length} characters).`:c.message);process.exitCode=c.ok?0:1;return;}
 if(!usePreset&&(server!==saved.server||key!==saved.key||(appArg!==undefined&&app!==saved.app))){saveSettings(data,{...saved,server,key,...(appArg!==undefined?{app}:{})});console.log(`Saved in ${fileOf(data)}`);}
 const logFile=path.join(data,'punch-sync.log');
 const log=m=>{const line=`[${stamp()}] ${m}`;if(!quiet)console.log(line);try{fs.mkdirSync(data,{recursive:true});if(fs.existsSync(logFile)&&fs.statSync(logFile).size>1024*1024)fs.renameSync(logFile,logFile+'.old');fs.appendFileSync(logFile,line+'\r\n');}catch{/* the log must never stop the sync */}};
 log(`Punch Sync ${VERSION}: ${app} -> ${server} every ${every} minutes`);
 if(!quiet)console.log('Keep this window open (or let it run minimised). Close it to stop.\n');
 const sync=createSync({server,key,app,data,log,since:sinceArg,startLocal:!has('no-start')});
 if(has('once')){try{const r=await sync.round({force:true});process.exitCode=r.offline?1:0;}catch(e){log('Failed: '+clean(reason(e)));process.exitCode=1;}return;}
 let lastMsg='';
 for(;;){
  let wait=every*60000;
  try{await sync.round();}
  catch(e){const m=`Not sent: ${clean(reason(e))} Trying again soon.`;if(m!==lastMsg){lastMsg=m;log(m);}wait=Math.min(wait,2*60000);}
  await sleep(wait);
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error(e&&e.message||e);process.exit(1);});
