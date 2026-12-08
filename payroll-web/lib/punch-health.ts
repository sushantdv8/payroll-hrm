// Punch health: what could make a punch of an employee NOT reach the software, shown to the people who work with attendance as a red notice (components/punch-health.tsx).
// The punches are made on the machines, read by the Punch Sync program of the office computer and pushed to the server. A punch can be missing from the software when
//   1. the office computer / Punch Sync is off or cannot reach the server (the punches stay on the machines, but are not in the software yet),
//   2. a machine cannot be reached (punches made on it do not come in at all until it is reachable or its USB file is loaded),
//   3. one machine has gone quiet while the others are busy (a machine that hung, or lost its network).
// A punch that was never made (finger not read, forgotten) cannot be seen from here; the day then shows as a missing punch (MS-MS) and is listed under Daily Reports > Mispunch.
export type HealthMachine={name:string;status:string;message:string|null;lastPunch:string|null;syncedAt:string|null};
export type PunchHealth={hosted:boolean;link?:{online:boolean;secondsAgo:number|null;agent:string};machines?:HealthMachine[]};
export type HealthAlert={id:string;level:'bad'|'warn';text:string};
const QUIET_MS=3*3600000,BUSY_MS=30*60000;
const clock=(ts:string)=>ts.slice(11,16);
const ago=(seconds:number)=>seconds>=86400?Math.floor(seconds/86400)+' day(s)':seconds>=3600?Math.floor(seconds/3600)+' hour(s)':Math.max(1,Math.round(seconds/60))+' minute(s)';
// ts is the machine's own clock time 'YYYY-MM-DD HH:MM:SS' (local time of the factory); now is the browser's local time, so they compare directly
const at=(ts:string|null)=>{if(!ts)return null;const m=/^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d)/.exec(ts);return m?new Date(+m[1],+m[2]-1,+m[3],+m[4],+m[5]).getTime():null;};
export function punchHealthAlerts(h:PunchHealth|null|undefined,now:Date=new Date()):HealthAlert[]{
 if(!h||!h.hosted)return [];
 const out:HealthAlert[]=[];const t=now.getTime();
 if(!h.link||h.link.secondsAgo===null)out.push({id:'link-never',level:'bad',text:'No punch has ever arrived from the office computer. Install / start Punch Sync there: until then no machine punch is in the software.'});
 else if(!h.link.online)out.push({id:'link-off',level:'bad',text:`The office computer has not sent punches for ${ago(h.link.secondsAgo)}. Punches made since then are safe on the machines but are NOT in the software until it is back: ask the office to switch the computer / Punch Sync on and check its internet.`});
 const machines=(h.machines||[]).filter(m=>m.status!=='usb');
 for(const m of machines)if(m.status==='error')out.push({id:'machine-'+m.name,level:'bad',text:`Machine ${m.name} cannot be reached${m.message?' ('+m.message.split(/[.:(]/)[0].trim()+')':''}. Punches made on ${m.name} are NOT coming into the software. Fix its network / IP, or load its USB file (Biometric Setup), and check who punched on it.`});
 // one machine silent for hours while another has just had a punch
 const live=machines.filter(m=>m.status!=='error');const times=live.map(m=>at(m.lastPunch));const newest=Math.max(0,...times.map(x=>x||0));
 const workHours=now.getHours()>=9&&now.getHours()<20&&now.getDay()!==0;
 if(workHours&&live.length>1&&t-newest<BUSY_MS)for(const m of live){const x=at(m.lastPunch);if(x!==null&&t-x>QUIET_MS)out.push({id:'quiet-'+m.name,level:'warn',text:`Machine ${m.name} has had no punch since ${m.lastPunch?clock(m.lastPunch):'?'} while the other machines are busy. Check that it is switched on and connected.`});}
 return out;
}
