// Worker Lunch Hours (HR requirement, Nov 2026): on the dates HR marks as lunch-work dates (Company HR & Payroll Rules > Worker Lunch Hours) a worker who was present before and after the lunch time
// and punched NOTHING between the lunch From and To time (1:00 PM - 2:00 PM) worked through the lunch: he gets the set minutes (30 = half an hour) as Lunch Hours for that date.
// The month's Lunch Hours = those minutes added up / 60; they show in the Lunch Hours column of the worker salary sheet (8 lunch hours = 1 paid day) and in the monthly attendance register.
import type {Rules} from './rules';

type DayLike={day:number;punches?:{time:string;dayOffset?:number}[];machineIn?:string;machineOut?:string;manualIn?:string;manualOut?:string};
const toMin=(t:string|undefined)=>{const m=/^(\d{1,2}):(\d{2})/.exec(String(t||''));return m?Number(m[1])*60+Number(m[2]):null;};
// 2026-10-07 and 07-10-2026 / 07/10/2026 both work; anything else is ignored.
export function lunchDateKey(text:string):string|null{
 const s=text.trim();let m=/^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);if(m)return `${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`;
 m=/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s);return m?`${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`:null;
}
// Minutes of Lunch Hours of one day: the day's punches (the machine's and the manual ones of the same day) start at or before the lunch From time and end at or after the To time, with none inside it.
export function lunchWorkOfDay(day:DayLike,from:number,to:number,minutes:number):number{
 // Only the punches decide (not the attendance marks of the two halves): arrived at or before the lunch From time, nothing punched inside the lunch time, still there at the To time.
 const times=(day.punches?.length?day.punches.filter(p=>!p.dayOffset).map(p=>toMin(p.time)):[toMin(day.machineIn),toMin(day.machineOut),toMin(day.manualIn),toMin(day.manualOut)]).filter((t):t is number=>t!==null);
 if(times.length<2||to<=from)return 0;
 const first=Math.min(...times),last=Math.max(...times);
 if(first>from||last<to)return 0;                 // not present across the lunch time
 if(times.some(t=>t>=from&&t<=to))return 0;       // a punch in the lunch time: the lunch was taken / marked
 return minutes;
}
export function lunchWorkOfMonth(days:DayLike[],month:string,lw:Rules['lunchWork']|undefined):{minutes:number;hours:number;dates:string[]}{
 if(!lw||!lw.on||!lw.minutes||!lw.dates.length)return {minutes:0,hours:0,dates:[]};
 const wanted=new Set(lw.dates.map(lunchDateKey).filter((d):d is string=>!!d&&d.startsWith(month+'-')));
 let minutes=0;const dates:string[]=[];
 for(const d of days){const key=`${month}-${String(d.day).padStart(2,'0')}`;if(!wanted.has(key))continue;const m=lunchWorkOfDay(d,lw.from,lw.to,lw.minutes);if(m>0){minutes+=m;dates.push(key);}}
 return {minutes,hours:Math.round(minutes/60*100)/100,dates};
}
