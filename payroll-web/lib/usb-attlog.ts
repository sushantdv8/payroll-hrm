// Punch files that an eSSL / ZKTeco machine writes to a USB drive (machine menu > USB Manager > Download > Attendance data): <serial number>_attlog.dat, one punch a line,
//   <user ID>\t<YYYY-MM-DD HH:MM:SS>\t<verify mode>\t<in/out mode>\t<work code>\t<reserved>      (the user ID is often padded with spaces)
// Only the user ID and the time are used: IN / OUT is worked out from the order of the day's punches, as it is for the punches that Punch Sync sends.
// Any other file (the machine's own log.txt, a spreadsheet, a photo) has no such lines and is refused, so it can never put anything into the punches.
export type AttlogResult={serial:string;rows:[string,string][];lines:number;skipped:{notPunch:number;badDate:number};users:number;from:string;to:string;error?:string};
const LINE=/^\s*(\d{1,12})[\t ]+(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/;
const MIN_YEAR=2010;

/** The machine's serial number from a file name like AEXY210960047_attlog.dat ('' when the name does not carry one). */
export const serialOf=(name:string)=>{const m=/^([A-Za-z0-9]{4,24})_attlog\.dat$/i.exec(String(name).trim().split(/[\\/]/).pop()||'');return m?m[1].toUpperCase():'';};

const realTime=(y:number,mo:number,d:number,h:number,mi:number,s:number)=>{if(h>23||mi>59||s>59||mo<1||mo>12||d<1)return false;const t=new Date(Date.UTC(y,mo-1,d));return t.getUTCFullYear()===y&&t.getUTCMonth()===mo-1&&t.getUTCDate()===d;};

/** Reads the text of one file. `now` is only for the "not in the future" check. */
export function parseAttlog(name:string,text:string,now:number=Date.now()):AttlogResult{
  const out:AttlogResult={serial:serialOf(name),rows:[],lines:0,skipped:{notPunch:0,badDate:0},users:0,from:'',to:''};
  const seen=new Set<string>(),users=new Set<string>();const latest=new Date(now+2*864e5).toISOString().slice(0,10);
  for(const raw of String(text).replace(/^﻿/,'').split(/\r?\n/)){
    if(!raw.trim())continue;out.lines++;
    const m=LINE.exec(raw);if(!m){out.skipped.notPunch++;continue;}
    const [y,mo,d,h,mi,s]=[2,3,4,5,6,7].map(i=>Number(m[i]));
    // a machine whose clock was reset writes 2000-01-01 and the like: those punches are left out, not guessed
    const date=`${m[2]}-${m[3]}-${m[4]}`;if(y<MIN_YEAR||date>latest||!realTime(y,mo,d,h,mi,s)){out.skipped.badDate++;continue;}
    const ts=`${date} ${m[5]}:${m[6]}:${m[7]}`,key=m[1]+'\u0000'+ts;if(seen.has(key))continue;seen.add(key);users.add(m[1]);out.rows.push([m[1],ts]);
    if(!out.from||ts<out.from)out.from=ts;if(!out.to||ts>out.to)out.to=ts;
  }
  out.users=users.size;
  if(!out.rows.length)out.error=out.lines?'This is not a punch file: no line has a user ID followed by a date and time. Use the file named <serial number>_attlog.dat from the USB drive.':'The file is empty.';
  else if(out.skipped.notPunch>out.lines*0.2)out.error='Most lines of this file are not punches, so it is not used. Use the file named <serial number>_attlog.dat from the USB drive.';
  return out;
}

/** Punches of `list` that are not stored yet: `stored` holds "user\0time" of every punch of the month on every machine (the same person cannot punch on two machines in the same second, so a
 *  punch already stored, by Punch Sync or by an earlier file, is not added again), and a punch repeated inside `list` counts once. */
export function freshPunches(stored:Iterable<string>,list:[string,string][]):[string,string][]{
  const seen=new Set<string>(stored),out:[string,string][]=[];
  for(const r of list){const k=r[0]+'\u0000'+r[1];if(!seen.has(k)){seen.add(k);out.push(r);}}
  return out;
}

/** The machine name the punches are stored under: what the person typed, else the serial number, else the file name. */
export function usbMachineName(typed:unknown,serial:string,fileName:string){
  const clean=(v:string)=>v.replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,60);
  const name=clean(typeof typed==='string'?typed:'')||(serial?'USB '+serial:clean('USB '+String(fileName).replace(/\.[^.]*$/,'')));
  return name==='__proto__'?'USB drive':name;
}
