// New Comers Attendance (HR requirement, Oct 2026): the guard keeps the attendance of the new comers on paper until their fingerprints are on the machines; at the month end the in/out times of the days
// without punches are typed into an Excel sheet and uploaded. This file builds that sheet and reads it back (the screen is components/new-comers.tsx).
const pad=(n:number)=>String(n).padStart(2,'0');
export const dmy=(iso:string)=>`${iso.slice(8,10)}-${iso.slice(5,7)}-${iso.slice(0,4)}`;
export const WEEKDAYS=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
export const dayName=(iso:string)=>WEEKDAYS[new Date(iso+'T12:00:00Z').getUTCDay()];

// A time as typed in the sheet -> 'HH:MM'; undefined = empty cell; null = not a time.
export function parseClock(v:unknown):string|null|undefined{
 if(v==null)return undefined;
 let h:number,m:number;
 if(typeof v==='number'){
  if(!Number.isFinite(v)||v<0)return null;
  if(v<1){const t=Math.round(v*1440);if(t>=1440)return null;h=Math.floor(t/60);m=t%60;}              // Excel time (fraction of a day)
  else if(Number.isInteger(v)&&v>=100){h=Math.floor(v/100);m=v%100;}                                    // 905 -> 09:05
  else if(Number.isInteger(v)){h=v;m=0;}                                                                 // 9 -> 09:00
  else{h=Math.floor(v);m=Math.round((v-h)*100);}                                                         // 9.30 -> 09:30
 }else{
  let s=String(v).trim().toLowerCase().replace(/\s+/g,'');if(s==='')return undefined;
  const pm=/pm$/.test(s),am=/am$/.test(s);s=s.replace(/(am|pm)$/,'');
  let k:RegExpExecArray|null;
  if((k=/^(\d{1,2})[:.;](\d{1,2})(?::\d{2})?$/.exec(s))){h=Number(k[1]);m=Number(k[2].length===1?k[2]+'0':k[2]);}
  else if((k=/^(\d{3,4})$/.exec(s))){const n=Number(k[1]);h=Math.floor(n/100);m=n%100;}
  else if((k=/^(\d{1,2})$/.exec(s))){h=Number(k[1]);m=0;}
  else return null;
  if(pm&&h<12)h+=12;if(am&&h===12)h=0;
 }
 return h>=0&&h<24&&m>=0&&m<60?`${pad(h)}:${pad(m)}`:null;
}
// A date as typed in the sheet (dd-mm-yyyy, dd/mm/yyyy, yyyy-mm-dd, an Excel date number or a Date) -> 'YYYY-MM-DD'; null = not a date.
export function parseDate(v:unknown):string|null{
 if(v instanceof Date&&!Number.isNaN(v.getTime()))return `${v.getFullYear()}-${pad(v.getMonth()+1)}-${pad(v.getDate())}`;
 if(typeof v==='number'&&v>20000&&v<80000){const d=new Date(Date.UTC(1899,11,30)+Math.round(v)*864e5);return `${d.getUTCFullYear()}-${pad(d.getUTCMonth()+1)}-${pad(d.getUTCDate())}`;}
 const s=String(v??'').trim();let k:RegExpExecArray|null;
 const ok=(y:number,m:number,d:number)=>{const t=new Date(Date.UTC(y,m-1,d));return t.getUTCFullYear()===y&&t.getUTCMonth()===m-1&&t.getUTCDate()===d?`${y}-${pad(m)}-${pad(d)}`:null;};
 if((k=/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s)))return ok(Number(k[3]),Number(k[2]),Number(k[1]));
 if((k=/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s)))return ok(Number(k[1]),Number(k[2]),Number(k[3]));
 return null;
}

export type SheetPerson={key:string;name:string;doj?:string};
export const SHEET_HEADER=['Card No.','Employee Name','Date','Day','In Time','Out Time'];
// The blank sheet: one row per new comer and day (from the joining day when it is in the month), In/Out empty.
export function templateRows(month:string,people:SheetPerson[],days:number):(string|number)[][]{
 const rows:(string|number)[][]=[SHEET_HEADER];
 for(const p of people)for(let d=1;d<=days;d++){const iso=`${month}-${pad(d)}`;if(p.doj&&iso<p.doj)continue;rows.push([p.key,p.name,dmy(iso),dayName(iso),'','']);}
 return rows;
}
export const HOW_TO:string[][]=[
 ['How to fill the New Comers Attendance sheet'],
 [''],
 ['1. Fill only In Time and Out Time of the days the person has NO punch on the machine (use 24-hour time, e.g. 09:05 and 18:30).'],
 ['2. Leave In Time and Out Time empty for a day the person was absent or already has a machine punch.'],
 ['3. Do not change the Card No. and the Date columns. Rows may be deleted.'],
 ['4. Upload the sheet in Transaction > New Comers Attendance. Days that already have a machine punch are not changed (unless you tick the option).'],
];

export type SheetRow={line:number;card:string;name:string;date:string|null;rawDate:string;inn:string|null|undefined;out:string|null|undefined};
// The rows of an uploaded sheet (cells as read by the xlsx library, header: 1). The header row is found by its Card and Date columns.
export function readSheet(cells:unknown[][]):{rows:SheetRow[];error?:string}{
 const norm=(v:unknown)=>String(v??'').toLowerCase().replace(/[^a-z]/g,'');
 let h=-1,col={card:-1,name:-1,date:-1,inn:-1,out:-1};
 for(let i=0;i<Math.min(cells.length,15);i++){const c=(cells[i]||[]).map(norm);const card=c.findIndex(x=>x==='cardno'||x==='card'||x==='paycode'||x==='cardnumber'||x==='passcode'),date=c.findIndex(x=>x==='date');if(card>=0&&date>=0){h=i;col={card,date,name:c.findIndex(x=>x==='employeename'||x==='name'),inn:c.findIndex(x=>x==='intime'||x==='in'),out:c.findIndex(x=>x==='outtime'||x==='out')};break;}}
 if(h<0)return {rows:[],error:'The sheet has no header row with "Card No." and "Date". Use the sheet downloaded from this screen.'};
 if(col.inn<0&&col.out<0)return {rows:[],error:'The sheet has no "In Time" / "Out Time" columns.'};
 const rows:SheetRow[]=[];
 for(let i=h+1;i<cells.length;i++){const r=cells[i]||[];const card=String(r[col.card]??'').trim();if(!card&&r.every(x=>x==null||x===''))continue;
  rows.push({line:i+1,card,name:col.name>=0?String(r[col.name]??'').trim():'',date:parseDate(r[col.date]),rawDate:String(r[col.date]??''),inn:col.inn>=0?parseClock(r[col.inn]):undefined,out:col.out>=0?parseClock(r[col.out]):undefined});}
 return {rows};
}
