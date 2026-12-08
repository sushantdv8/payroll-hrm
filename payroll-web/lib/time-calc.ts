import {analysePunches,lenientPunches,pairOddPunches,clockMinute,type Punch} from './multi-punch';
import {monthDays,type AttendanceDay,type AttendanceMonth} from './payroll';
import {roundOtMinutes} from './salary-engine';
import {otByRule,type OtRule} from './ot-rules';
import {activeRules,type NightRule,type Rules} from './rules';

// Time Updation rules, checked against the original software's processed attendance (KISHOR EXPORT om_01_26, Aug-2026;
// the same rules give within 0.5% of these rates for Jul-2026):
//  work hours  out − in − the part of the shift's lunch break inside the punches − its tea breaks − the day's break
//              deduction (lunch sits in the middle of the shift: GN 09:00–18:00, 60 min → 13:00–14:00)   5983/5987 days
//  punches     an even number of punches is paired in, out, in, out … and the breaks between the pairs are not worked (48 of 48 days of the raw
//              machine punches of 2026-09-23, the one day of them kept in the original's archive); an odd number (a missing punch) is taken as one
//              stretch from the first to the last punch (4 of 4: lib/multi-punch.ts lenientPunches) and stays reported as incomplete; every punch counts,
//              also two a minute apart (lib/biometric.ts). 'fixed' breaks: the lunch is taken off as far as the pairs worked it, plus a tea break
//              on each side of it that the day reaches (shift GN2: lunch 30 + 2 × tea 15)
//  late        in − shift start, when more than the grace minutes (GN: 15) and less than half-day − grace   5954/5987 days
//  marks       both punches: the time inside the SHIFT WINDOW (lunch included) ≥ full-day minutes → P/P, ≥ half-day minutes →
//              one half only: the first when the person came at least "Before Punch" minutes (GN 120) before the lunch
//              starts, else the second; less → A/A (44,530 of 44,663 days = 99.7%, all of the rest are punches outside the
//              window; the earlier rule - net time with the lunch taken off - gave 98.6%); one punch only → MS/MS (207/207);
//              no punch → A/A, weekly off WO, holiday HD, before joining NJ (45476/45514 days)
//  late        in − shift start, when more than the grace minutes and less than half-day − grace, on every working day with
//              an in punch whatever its marks - also with the out punch missing (100% of 90,000 days; weekly offs and holidays: none)
//  paid days   (monthFigures) when working hours are recorded: total hours ÷ 8 in whole days plus what is left over rounded to the half day
//              (from 2:46 hours half a day, from 5:39 a whole day); weekly offs and holidays are not added (14,041 of 14,045 employee-months
//              of the year with hours; the four others are months of 3 to 8 days worked). The original's months with hours hold no leave day (and
//              it has no on-duty mark), so the paid leave of the month and the on-duty days without hours are added on top, as they always were
//              here; without hours: the paid marks
//  weekly off  daily-wage employees (salary mode 1, 2) get WO* (unpaid); monthly staff get WO when present at least
//              3 of the 6 working days before it (the days after it at the start of a month), otherwise WO*
//  OT          only for employees with OT allowed: minutes after shift end, rounded by the shift's OT slabs
//              (Shift Ot Setup, day type 0); work on a weekly off / holiday uses the day type 1 slabs
export type Mark=AttendanceDay['first'];
export type Band={min:number;max:number;paid:number};
export type ShiftRule={code:string;name:string;start:number;end:number;lunch:number;tea:number;grace:number;halfDay:number;fullDay:number;otBands:Band[];offBands:Band[];breakPolicy?:'actual'|'fixed';earlyGrace?:number;requiredMinutes?:number;halfPresent?:number;marksBasis?:'work-hours'|'shift-window';markHalf?:number;markFull?:number};
export const defaultShift:ShiftRule={code:'1',name:'GN',start:540,end:1080,lunch:60,tea:0,grace:15,halfDay:180,fullDay:360,otBands:[],offBands:[],halfPresent:120};
type Row={values:Record<string,string|null>};

export function toMin(value:string|null|undefined){const m=/^(\d{1,3}):([0-5]\d)$/.exec((value||'').trim());return m?Number(m[1])*60+Number(m[2]):null;}
export function hhmm(minutes:number){if(!Number.isFinite(minutes)||minutes<=0)return '';const m=Math.round(minutes);return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');}
const clock=(minutes:number)=>{const m=((Math.round(minutes)%1440)+1440)%1440;return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');};
const dayDuration=(minutes:number)=>hhmm(Math.min(minutes,1440));
const cell=(r:Row,c:string)=>(r.values[c]??'').trim();

export function shiftRulesFrom(shifts:Row[],settings:Row[]):ShiftRule[]{
 return shifts.map(r=>{const code=cell(r,'sft_code');const n=(c:string,d:number)=>{const v=Number(cell(r,c));return cell(r,c)!==''&&Number.isFinite(v)&&v>=0?v:d;};
  const bands=(type:string)=>settings.filter(s=>cell(s,'sft_code')===code&&(cell(s,'day_type')||'0')===type).map(s=>({min:Number(cell(s,'mintime'))||0,max:Number(cell(s,'maxtime'))||0,paid:Number(cell(s,'ret_time'))||0})).sort((a,b)=>a.min-b.min);
  return {code,name:cell(r,'sft_name')||code,start:toMin(cell(r,'sft_bg'))??defaultShift.start,end:toMin(cell(r,'sft_en'))??defaultShift.end,lunch:Number(cell(r,'sft_lunch'))||0,tea:Number(cell(r,'sft_tea'))||0,grace:n('sft_lateg',15),halfDay:n('hf_day',180)||180,fullDay:n('fl_day',360)||360,earlyGrace:n('sft_earlyg',0),requiredMinutes:n('req_work',0)||undefined,halfPresent:n('sf_befp',120)||120,otBands:bands('0'),offBands:bands('1')};});
}

// Late minutes as the original counts them: the delay after the grace, not once it reaches half-day minutes less the grace.
// Revised requirements (rules.ts lateMode 'minutes', the default): the delay after the shift start in minutes, with no grace and no upper limit.
export const lateOf=(first:number,s:ShiftRule)=>{const by=first-s.start;if(activeRules().lateMode==='minutes')return by>0?by:0;return by>s.grace&&by<s.halfDay-s.grace?by:0;};
// The marks of a day with a first and a last punch (minutes; the last may be after midnight): see "marks" above.
// `worked` = the day's work minutes (Work Hrs). With the shift's marksBasis 'work-hours' (the HR team's rule: 3+ hours of work = half, 6+ hours = full, at any time of the day) the marks go by them;
// otherwise (the original software's rule, the default of this function) by the time inside the shift window. markHalf / markFull replace the shift's half-day / full-day minutes for the marks only.
export function marksOf(first:number,last:number,s:ShiftRule,worked?:number):[Mark,Mark]{
 const end=s.end<=s.start?s.end+1440:s.end,lunchStart=s.start+Math.max(0,Math.floor((end-s.start-s.lunch)/2));
 const R=activeRules(),basis=s.marksBasis??R.marksBasis,inside=basis==='work-hours'&&worked!==undefined?Math.max(0,worked):Math.max(0,Math.min(last,end)-Math.max(first,s.start));
 // arrival after the lunch break (rule of the HR team, off by default): work of the set minutes gives one half present, less is absent
 // (a full day of work stays P-P whenever it started: evening / night workers are not cut to a half day)
 if(inside>=(s.markFull||R.fullDay||s.fullDay))return ['P','P'];
 if(R.postLunch.on&&first>=lunchStart+s.lunch)return inside>=R.postLunch.minutes?(R.postLunch.firstHalf?['P','A']:['A','P']):['A','A'];
 const half=s.markHalf||R.halfDay||s.halfDay;
 // arrival before the lunch break is over with enough work (revised requirements: 4 hours) but not a full day: the first half is present
 if(R.preLunch.on&&basis==='work-hours'&&inside>=Math.max(half,R.preLunch.minutes))return ['P','A'];
 if(inside>=half)return first<=lunchStart-(s.halfPresent??120)?['P','A']:['A','P'];
 return ['A','A'];
}
// Paid days of a month with recorded working hours: see "paid days" above.
export function paidDaysFromHours(minutes:number,r:Pick<Rules,'paidDay'|'paidHalfFrom'|'paidFullFrom'>=activeRules()){const m=Math.round(minutes),whole=Math.floor(m/r.paidDay),rest=m-whole*r.paidDay;return whole+(rest>=r.paidFullFrom?1:rest>=r.paidHalfFrom?0.5:0);}

// Half-day codes from the original attendance dictionary (tbattd).
const workMarks=new Set<string>(['P','OD']);
export const leaveMarks=new Set<string>(['EL','PL','CL','SL','CO','MT','SP']);
const unpaidMarks=new Set<string>(['A','LWP','MS','LF','WO*','HD*']);
// Night duty (requirement of the HR team): a day that runs past midnight is a night duty. When the employee reports the NEXT day after 10:05, 1.5 hours are deducted from that day's
// work hours; when he reports at 12:00 or later the whole night-duty period (from 23:30 of the night duty to its last punch) is deducted, never less than 1.5 hours.

const dayStamp=(m:string|undefined)=>{const v=toMin(m);return v==null?null:v;};
// last punch of a day as minutes from its midnight (more than 1440 = after midnight) and its first punch
function dayEnds(d:AttendanceDay|undefined):{first:number|null;last:number|null}{
 if(!d)return {first:null,last:null};
 if(!d.manualIn&&!d.manualOut&&d.punches?.length){const ms=d.punches.map(p=>{const c=clockMinute(p.time);return c===null?null:c+1440*(p.dayOffset||0);}).filter((x):x is number=>x!==null);return ms.length?{first:Math.min(...ms),last:Math.max(...ms)}:{first:null,last:null};}
 const i=dayStamp(d.manualIn||d.machineIn),o=dayStamp(d.manualOut||d.machineOut);
 return {first:i,last:o==null?null:i!=null&&o<=i?o+1440:o};
}
export function nightDeduct(previous:AttendanceDay|undefined,today:AttendanceDay|undefined,rule:NightRule=activeRules().night):number{
 if(!rule.on)return 0;
 const p=dayEnds(previous),t=dayEnds(today);
 if(p.last==null||p.last<=1440||t.first==null||t.first<=rule.lateAfter)return 0;
 if(t.first>=rule.noon)return Math.max(rule.minDeduct,p.last-rule.dutyStart);
 return rule.minDeduct;
}
// A day whose marks are not worked out yet: both halves blank, A or MS. Reports that list who was present work such a day out from its punches; every other day shows its saved marks (Present Report = Daily Attendance).
export const marksNeedWork=(first:string,second:string)=>['','A','MS'].includes(first||'')&&['','A','MS'].includes(second||'');
// Marks entered by hand (leave, on duty, leave without pay) are kept when punches are processed again.
const enteredMarks=new Set<string>([...leaveMarks,'OD','LWP','LO']);

export type DayResult={first:Mark;second:Mark;late:string;ot:string;otLunch?:string;workHours:string;outsideHours?:string;earlyHours?:string;shortHours?:string;extraHours?:string;punchIssues?:string[];nightCredit?:string;pCredit?:string;unmatchedPunch?:string;afterShift?:string};
// Tailors (rules.ts tailor*): a night-duty credit for every day worked past the night-duty start, and extra P-Time minutes when the actual duty reaches the set minutes.
// Both are kept apart from the actual hours (nightCredit, pCredit) and are never OT.
export function isTailorEmployee(e:{designation?:string;department?:string}){const words=activeRules().tailor.words;if(!words.length)return false;const text=((e.designation||'')+' '+(e.department||'')).toLowerCase();return words.some(w=>text.includes(w));}
function tailorCredits(tailor:boolean|undefined,work:number,last:number|null){
 const R=activeRules(),T=R.tailor;if(!tailor)return {night:0,pTime:0};
 return {night:T.nightOn&&last!==null&&last>=R.night.dutyStart?T.nightMinutes:0,pTime:T.pTimeOn&&work>=T.pTimeFrom?T.pTime:0};
}
// A department OT rule (lib/ot-rules.ts), when the department has one, replaces the employee's OT flag and the shift's OT slabs: OT = the stay after the shift end (by the rule's minimum and step) + the lunch time saved.
// The lunch time of a shift (minutes from midnight): a lone punch from then on is the Out time of the day, not an arrival (the original's one-punch rule, lib/biometric.ts), so it is no delay.
const lunchAt=(s:ShiftRule)=>{const end=s.end<=s.start?s.end+1440:s.end;return s.start+Math.floor((end-s.start-s.lunch)/2);};
export function calcPunchDay(x:{in:string;out:string;shift:ShiftRule;off:boolean;holiday:boolean;otAllowed:boolean;deduct:number;punches?:Punch[];otRule?:OtRule;tailor?:boolean}):DayResult{
 if(x.punches?.length){
  const s=x.shift;const rest:Mark|null=x.off?'WO':x.holiday?'HD':null;
  const strict=analysePunches(x.punches);
  // odd number of punches, rule "Pairs": the unmatched punch is found from the times and the hours come from the matched pairs (null = the times do not decide: the original's way below)
  const odd=activeRules().odd.mode==='pairs'&&x.punches.length%2===1&&strict.issues.length?pairOddPunches(x.punches,activeRules().odd.minPair):null;
  const lenient=odd?null:strict.issues.length?lenientPunches(x.punches,strict):null;const p=odd||lenient||strict;const issues=odd?[]:strict.issues;
  // one punch only (or one that cannot be used): the day is incomplete (MS), but the delay of the first punch is still counted
  const earliest=x.punches.map(q=>{const c=clockMinute(q.time);return c===null?null:c+1440*(q.dayOffset||0);}).filter((m):m is number=>m!==null).sort((a,b)=>a-b)[0]??null;
  if((issues.length&&!lenient)||p.first===null||p.last===null)return {first:rest||'MS',second:rest||'MS',late:rest||earliest===null||(x.punches.length===1&&earliest>=lunchAt(s))?'':dayDuration(lateOf(earliest,s)),ot:'',workHours:'',outsideHours:hhmm(p.outside),punchIssues:strict.issues};
  const end=s.end<=s.start?s.end+1440:s.end,start=s.start;const lunchStart=start+Math.floor((end-start-s.lunch)/2),lunchEnd=lunchStart+s.lunch;
  // 'fixed' break policy: the lunch comes off whatever part of it was worked, and a tea break on each side of it that the day reaches (as in the in/out calculation below)
  const fixed=s.breakPolicy==='fixed'?p.pairs.reduce((n,v)=>n+Math.max(0,Math.min(v.end,lunchEnd)-Math.max(v.start,lunchStart)),0)+(p.first<lunchStart?s.tea:0)+(p.last>lunchEnd?s.tea:0):0;
  const work=Math.max(0,p.inside-fixed-x.deduct),required=s.requiredMinutes??Math.max(0,end-start-s.lunch-s.tea);
  const credit=tailorCredits(x.tailor,work,p.last);
  const early=Math.max(0,end-p.last),short=Math.max(0,required-work-credit.pTime),extra=Math.max(0,work-required);
  const [first,second]=marksOf(p.first,p.last,s,work);
  const byRule=x.otRule?otByRule(x.otRule,{last:p.last,end,work,rest:!!rest,pairs:p.pairs,lunchStart,lunchEnd}):null;
  return {first:rest||first,second:rest||second,workHours:dayDuration(work),outsideHours:dayDuration(p.outside),late:rest?'':dayDuration(lateOf(p.first,s)),earlyHours:dayDuration(early>(s.earlyGrace??0)?early:0),shortHours:dayDuration(rest?0:short),extraHours:dayDuration(extra),ot:byRule?dayDuration(byRule.total):x.otAllowed?dayDuration(roundOtMinutes(rest?work:extra,rest?s.offBands:s.otBands)):'',otLunch:byRule&&byRule.lunch?dayDuration(byRule.lunch):undefined,punchIssues:issues,nightCredit:credit.night?dayDuration(credit.night):undefined,pCredit:credit.pTime?dayDuration(credit.pTime):undefined,unmatchedPunch:odd?.unmatched,afterShift:rest?undefined:dayDuration(p.pairs.reduce((n,v)=>n+Math.max(0,v.end-Math.max(v.start,end)),0))||undefined};
 }
 const i=toMin(x.in),o=toMin(x.out);const rest:Mark|null=x.off?'WO':x.holiday?'HD':null;const s=x.shift;
 // the same time as IN and OUT is ONE punch (an In time copied into the Out time): a missing punch, never a 24-hour day
 if(i!=null&&o!=null&&i===o){const m:Mark=rest||'MS';return {first:m,second:m,late:rest?'':dayDuration(lateOf(i,s)),ot:'',workHours:''};}
 if(i==null||o==null){const m:Mark=rest||(i==null&&o==null?'A':'MS');return {first:m,second:m,late:rest||i==null?'':dayDuration(lateOf(i,s)),ot:'',workHours:''};}
 const start=s.start;let end=s.end;if(end<=start)end+=1440;
 const a=i;let b=o;if(b<=a)b+=1440;
 const lunchStart=start+Math.max(0,Math.floor((end-start-s.lunch)/2)),lunchEnd=lunchStart+s.lunch;
 const tea=(a<lunchStart?s.tea:0)+(b>lunchEnd?s.tea:0);
 // The marks go by the time inside the shift window; the lunch and the break deduction only shorten the work hours shown.
 const inside=Math.max(0,b-a-Math.max(0,Math.min(b,lunchEnd)-Math.max(a,lunchStart))-tea);const work=Math.max(0,inside-(x.deduct||0));
 if(rest)return {first:rest,second:rest,late:'',ot:x.otRule?dayDuration(otByRule(x.otRule,{last:b,end,work,rest:true,lunchStart,lunchEnd}).total):x.otAllowed?dayDuration(roundOtMinutes(work,s.offBands)):'',workHours:dayDuration(work)};
 const [first,second]=marksOf(a,b,s,work);const cr=tailorCredits(x.tailor,work,b);
 const ot=x.otRule?otByRule(x.otRule,{last:b,end,work,rest:false,lunchStart,lunchEnd}).total:x.otAllowed&&b>end?roundOtMinutes(b-end,s.otBands):0;
 return {first,second,late:dayDuration(lateOf(a,s)),ot:dayDuration(ot),workHours:dayDuration(work),earlyHours:dayDuration(Math.max(0,end-b)>(s.earlyGrace??0)?Math.max(0,end-b):0),shortHours:dayDuration(Math.max(0,(s.requiredMinutes??end-start-s.lunch-s.tea)-work-cr.pTime)),extraHours:dayDuration(Math.max(0,work-(s.requiredMinutes??end-start-s.lunch-s.tea))),outsideHours:'',nightCredit:cr.night?dayDuration(cr.night):undefined,pCredit:cr.pTime?dayDuration(cr.pTime):undefined,afterShift:dayDuration(Math.max(0,b-Math.max(a,end)))||undefined};
}

// Minutes the original deducted from a day (breaks recorded by the machine), recovered from its saved work hours.
export function impliedDeduct(inTime:string,outTime:string,workHours:string|undefined,shift:ShiftRule){
 const w=toMin(workHours);if(w==null)return 0;const r=calcPunchDay({in:inTime,out:outTime,shift,off:false,holiday:false,otAllowed:false,deduct:0});const full=toMin(r.workHours);return full==null?0:Math.max(0,full-w);
}

const paidPresence=(d:AttendanceDay)=>[d.first,d.second].reduce((s,m)=>s+(workMarks.has(m)||leaveMarks.has(m)||m==='HD'?0.5:0),0);
export function resolveWeeklyOffs(days:AttendanceDay[],offDays:Set<number>,daily:boolean,minimum=3){
 return days.map((d,idx)=>{
  if(!offDays.has(d.day)||!(d.first==='WO'||d.first==='WO*')||!(d.second==='WO'||d.second==='WO*'))return d;
  let mark:Mark='WO*';
  if(!daily){const window:AttendanceDay[]=[];for(let k=idx-1;k>=0&&window.length<6;k--)if(!offDays.has(days[k].day))window.push(days[k]);for(let k=idx+1;k<days.length&&window.length<6;k++)if(!offDays.has(days[k].day))window.push(days[k]);
   if(window.reduce((s,w)=>s+paidPresence(w),0)>=minimum)mark='WO';}
  return {...d,first:mark,second:mark};});
}

// A holiday of the Holiday Master shows as HD on the attendance sheet by itself: a day that has no punches, no entered times and no entered mark (blank or absent) becomes HD.
export function applyHolidayMarks(days:AttendanceDay[],holidays:Set<number>):AttendanceDay[]{
 if(!holidays.size)return days;
 return days.map(d=>{if(!holidays.has(d.day))return d;
  const open=(m:string)=>m===''||m==='A';const untouched=!d.manualIn&&!d.manualOut&&!d.machineIn&&!d.machineOut&&!(d.punches&&d.punches.length)&&!d.workHours;
  return open(d.first)&&open(d.second)&&untouched?{...d,first:'HD' as Mark,second:'HD' as Mark,late:'',ot:''}:d;});
}
export type Employment={doj:string;dol:string;daily:boolean;otAllowed:boolean;shiftName:string;offDays:Set<number>;holidays:Set<number>;weeklyOffMinimum?:number;layoffDays?:Set<number>;otRule?:OtRule;night?:NightRule;tailor?:boolean;dest?:Map<number,{place:string;credit:number}>};
// Other Destination (HR > Other Destination, rules.ts destination*): the days of the month an employee was sent away, with the present days each one counts: Ranchi = the Ranchi figure for
// everybody, any other place = the staff figure (1.5) for staff and the worker figure (1) for a worker. Staff = designation / department with one of the staff words.
export function isStaffEmployee(e:{designation?:string;department?:string}){const words=activeRules().destination.staffWords;if(!words.length)return false;const text=((e.designation||'')+' '+(e.department||'')).toLowerCase();return words.some(w=>text.includes(w));}
export function destinationDays(records:{module:string;employeeId:string;status:string;data:Record<string,unknown>}[],e:{id:string;designation?:string;department?:string},month:string):Map<number,{place:string;credit:number}>{
 const R=activeRules().destination,staff=isStaffEmployee(e),out=new Map<number,{place:string;credit:number}>(),n=monthDays(month);
 for(const r of records){
  if(r.module!=='other-destination'||r.employeeId!==e.id||r.status!=='approved')continue;
  const from=String(r.data.from||''),to=String(r.data.to||''),place=String(r.data.place||'Other');const credit=place==='Ranchi'?R.ranchi:staff?R.staff:R.worker;
  for(let d=1;d<=n;d++){const date=dateOf(month,d);if(date>=from&&date<=to)out.set(d,{place,credit});}
 }
 return out;
}
export const dateOf=(month:string,day:number)=>`${month}-${String(day).padStart(2,'0')}`;
export function blankDay(day:number):AttendanceDay{return {day,manualIn:'',manualOut:'',shift:'',first:'',second:'',ot:'',late:''};}

// "Machine Download": works the month out again from the punches (manual times take precedence over machine times).
export function processMonth(month:string,days:AttendanceDay[],job:Employment,shiftOf:(name:string)=>ShiftRule):AttendanceDay[]{
 const n=monthDays(month);const byDay=new Map(days.map(d=>[d.day,d]));
 const out=Array.from({length:n},(_,k):AttendanceDay=>{const d=k+1;const base=byDay.get(d)||blankDay(d);const shift=base.shift||job.shiftName;const date=dateOf(month,d);
  const clean:AttendanceDay={...base,shift,sourceStatus:undefined,sourceFirstCode:undefined,sourceSecondCode:undefined,sourceLateHours:undefined,extraPresent:undefined,destination:undefined};
  if(job.doj&&date<job.doj)return {...clean,first:'NJ',second:'NJ',late:'',ot:'',workHours:''};
  if(job.dol&&date>job.dol)return {...clean,first:'LF',second:'LF',late:'',ot:'',workHours:''};
  // a day of a lay-off declared for the department: an employee who did not come (no punch, no time, no mark entered by hand) is on lay-off; one who came to work is worked out as usual
  if(job.layoffDays?.has(d)&&!job.offDays.has(d)&&!job.holidays.has(d)&&!(base.manualIn||base.manualOut||base.machineIn||base.machineOut||(base.punches&&base.punches.length))&&!enteredMarks.has(base.first))return {...clean,first:'LO' as Mark,second:'LO' as Mark,late:'',ot:'',workHours:''};
  const nightDed=nightDeduct(byDay.get(d-1),base,job.night);   // the extra deduction after a night duty (reports it separately: nightDeductHours)
  const r=calcPunchDay({in:base.manualIn||base.machineIn||'',out:base.manualOut||base.machineOut||'',shift:shiftOf(shift),off:job.offDays.has(d),holiday:job.holidays.has(d),otAllowed:job.otAllowed,otRule:job.otRule,deduct:(base.deduct||0)+nightDed,punches:base.manualIn||base.manualOut?undefined:base.punches,tailor:job.tailor});
  // an OD that an earlier Other Destination put on the day is not a hand-entered mark: when that entry is gone (or the range changed) the day is worked out again
  const dest=job.dest?.get(d),oldDest=!!base.destination&&!dest;
  const keepFirst=enteredMarks.has(base.first)&&!(oldDest&&base.first==='OD'),keepSecond=enteredMarks.has(base.second)&&!(oldDest&&base.second==='OD');
  const row:AttendanceDay={...clean,first:keepFirst?base.first:r.first,second:keepSecond?base.second:r.second,late:keepFirst?'':r.late,ot:r.ot,otLunch:r.otLunch,workHours:r.workHours||undefined,earlyHours:r.earlyHours,shortHours:r.shortHours,extraHours:r.extraHours,outsideHours:r.outsideHours,punchIssues:r.punchIssues,nightCredit:r.nightCredit,pCredit:r.pCredit,unmatchedPunch:r.unmatchedPunch,afterShiftHours:r.afterShift,nightDeductHours:nightDed&&toMin(r.workHours)!=null?dayDuration(nightDed):undefined};
  // days away (Other Destination): present on duty without a punch, counted as the entry says; a weekly off / holiday stays what it is, a leave entered by hand wins
  const leaveEntered=(keepFirst&&base.first!=='OD')||(keepSecond&&base.second!=='OD');
  if(dest&&!job.offDays.has(d)&&!job.holidays.has(d)&&!leaveEntered){
   if(!toMin(r.workHours)){row.first='OD';row.second='OD';row.late='';}
   row.destination=dest.place;if(dest.credit>1)row.extraPresent=Math.round((dest.credit-1)*100)/100;
  }
  return row;});
 return resolveWeeklyOffs(out,job.offDays,job.daily,job.weeklyOffMinimum);
}

// Holiday benefit: a holiday is paid only to an employee who was present at least this many days of the month.
export const HOLIDAY_MIN_PRESENT=18;   // the default; monthFigures uses the company's rule (rules.ts holidayMinPresent) unless it is given a number
export type MonthFigures={worked:number;weeklyOff:number;holiday:number;leave:number;payable:number;absent:number;late:number;ot:number;work:number;layoff:number;present:number;holidayEligible:boolean};
export function monthFigures(days:AttendanceDay[],holidayMinPresent=activeRules().holidayMinPresent,rules:Pick<Rules,'paidDay'|'paidHalfFrom'|'paidFullFrom'>=activeRules()):MonthFigures{
 const t:MonthFigures={worked:0,weeklyOff:0,holiday:0,leave:0,payable:0,absent:0,late:0,ot:0,work:0,layoff:0,present:0,holidayEligible:false};
 let extraPresent=0;   // Other Destination: the part of a day away that is counted above one present day (staff in Delhi: 1.5 = 1 + 0.5)
 let onDuty=0;   // half days marked OD (on duty) that have no hours of their own: paid on top of the days the hours make
 for(const d of days){const hours=toMin(d.workHours)||0;for(const m of [d.first,d.second]){if(workMarks.has(m)){t.worked+=.5;if(m==='OD'&&!hours)onDuty+=.5;}else if(m==='WO')t.weeklyOff+=.5;else if(m==='HD')t.holiday+=.5;else if(m==='LO')t.layoff+=.5;else if(leaveMarks.has(m))t.leave+=.5;else if(unpaidMarks.has(m))t.absent+=.5;}
  extraPresent+=d.extraPresent||0;
  t.late+=toMin(d.late)||0;t.ot+=toMin(d.ot)||0;t.work+=hours+(hours?toMin(d.pCredit)||0:0);}   // a tailor's extra P-Time counts as present time
 // With recorded working hours the paid days are the original's hours rule (see "paid days" above), otherwise the paid marks.
 // Days the employee was present: the hours rule when hours are recorded, else the days worked. Holidays are paid only from holidayMinPresent days of presence (lay-off days are not presence).
 t.present=t.work>0?paidDaysFromHours(t.work,rules)+onDuty:t.worked;t.holidayEligible=t.present>=holidayMinPresent;
 t.payable=(t.work>0?paidDaysFromHours(t.work,rules)+t.leave+onDuty:t.worked+t.weeklyOff+(t.holidayEligible?t.holiday:0)+t.leave)+extraPresent;return t;
}
// Other Destination in the salary sheets (the "Delhi& Ranchi P" column): the days away that are paid on top of the hours: half days marked OD that have no hours of their own (on duty) + the part counted above one present day (staff in Delhi: 0.5).
// Miss Punch days: each half marked MS (a missing punch nobody has entered yet) is half a day; such a day has no worked hours, so it is paid here and not in P.day.
export function missPunchDays(days:AttendanceDay[]):number{let n=0;for(const d of days)if(!toMin(d.workHours))for(const m of [d.first,d.second])if(m==='MS')n+=.5;return n;}
export function onDutyDays(days:AttendanceDay[]):{onDuty:number;extra:number;total:number}{let onDuty=0,extra=0;for(const d of days){const hours=toMin(d.workHours)||0;for(const m of [d.first,d.second])if(m==='OD'&&!hours)onDuty+=.5;extra+=d.extraPresent||0;}extra=Math.round(extra*100)/100;return {onDuty,extra,total:onDuty+extra};}
export function withTotals(m:AttendanceMonth):AttendanceMonth{const f=monthFigures(m.days);
 const takenMonth=(code:string)=>m.days.reduce((s,d)=>s+(d.first===code?.5:0)+(d.second===code?.5:0),0);
 const ledger=m.leaveLedger.map(l=>{const taken=takenMonth(l.code);const open=typeof l.opening==='number'?l.opening:0;const year=typeof l.takenYear==='number'?l.takenYear:0;return {...l,takenMonth:Math.min(31,taken),balance:Math.max(-10000,Math.min(10000,open+(typeof l.earning==='number'?l.earning:0)-year-taken))};});
 return {...m,totals:{worked:f.worked,weeklyOff:f.weeklyOff,holiday:f.holiday,leave:f.leave,payable:f.payable,absent:f.absent},leaveLedger:ledger};}

// Holiday pay of the Salary Sheet (one month), Holiday P: a marked holiday is one day (8 hours) of holiday present, but only for an employee who WORKED at least holidayMinPresent days of the month
// (the company's rule, 18). Working days = the days he really worked: a present day counts 1, a half day (A-P / P-A) 0.5, a miss-punch day (MS) 1 (the half days of OD, on duty, count too);
// weekly offs, holidays, leave, lay-off and absent days are not working days. (It is not the hours-based "present" of monthFigures.)
export function workingDays(days:AttendanceDay[]):number{let n=0;for(const d of days)for(const m of [d.first,d.second])if(workMarks.has(m)||m==='MS')n+=.5;return n;}
export function holidayPay(days:AttendanceDay[],minDays:number=activeRules().holidayMinPresent){
 const working=workingDays(days),holidays=days.reduce((s,d)=>s+(d.first==='HD'?.5:0)+(d.second==='HD'?.5:0),0);
 return {working,holidays,eligible:working>=minDays,paid:working>=minDays?holidays:0};
}
// Monthly OT adjustment (requirement of the HR team; rules.ts otAdjust): the extra time worked beyond the required hours and a tailor's night-duty credit first cover the short hours of other
// days; only the positive balance left is payable OT. Mode 'none': no adjustment, all extra time is payable. Everything in minutes, so the report can show each step.
export type OtAdjustment={regular:number;extra:number;short:number;nightCredit:number;nightDays:number;pCredit:number;adjustment:number;net:number;payable:number;shortLeft:number};
// Revised requirements: the time worked after the shift end (6:00 PM) is first recorded as OT, never as regular working time. It is saved with the day (afterShiftHours); a day saved
// before that is worked out from its In / Out times and the usual shift end.
export function afterShiftMinutes(d:AttendanceDay,end:number=defaultShift.end):number|null{
  if(d.afterShiftHours!==undefined)return toMin(d.afterShiftHours)||0;
  const i=toMin(d.manualIn||d.machineIn),o=toMin(d.manualOut||d.machineOut);if(i==null||o==null||i===o)return null;
  const b=o<=i?o+1440:o;return Math.max(0,b-Math.max(i,end));
}
export function otAdjustment(days:AttendanceDay[],mode:Rules['otAdjust']=activeRules().otAdjust):OtAdjustment{
  let regular=0,extra=0,short=0,night=0,nightDays=0,p=0;
  for(const d of days){const w=toMin(d.workHours)||0,e=toMin(d.extraHours)||0,sh=toMin(d.shortHours)||0,pc=toMin(d.pCredit)||0;
    const n=toMin(d.nightCredit)||0;night+=n;if(n)nightDays++;p+=pc;
    const known=afterShiftMinutes(d);
    if(/^(WO|HD)/.test(d.first||'')||!w||known===null){regular+=Math.max(0,w-e);extra+=e;short+=sh;continue;}   // weekly off / holiday work, days without hours and days without punch times: as before
    // a working day: the time after 6 PM is the gross OT, the regular hours are the rest, and the short hours are what the regular hours lack of the required hours (the net balance stays the same)
    const as=Math.min(known,w),required=w-e+sh+pc;
    regular+=w-as;extra+=as;short+=Math.max(0,required-(w-as)-pc);}
  const pool=extra+night,adjustment=mode==='net'?Math.min(pool,short):0;
  return {regular,extra,short,nightCredit:night,nightDays,pCredit:p,adjustment,net:pool-adjustment,payable:Math.max(0,pool-adjustment),shortLeft:short-adjustment};
}
// Report consistency (rules.ts consistencyToleranceMinutes): what in ONE saved day does not agree with the rest of the same day (status, hours, punches). A difference up to `tolerance` minutes is not reported.
export function dayConflicts(d:AttendanceDay,tolerance:number=activeRules().tolerance):string[]{
  const R=activeRules(),out:string[]=[],work=toMin(d.workHours)||0;const marks=d.first+'-'+d.second;
  const typed=!!(d.manualIn||d.manualOut),hasPunches=!!(d.punches&&d.punches.length)||!!(d.machineIn||d.machineOut);
  const full=R.fullDay||defaultShift.fullDay,half=R.halfDay||defaultShift.halfDay;
  if(R.marksBasis==='work-hours'&&!typed&&!enteredMarks.has(d.first)&&!enteredMarks.has(d.second)){
    if(marks==='A-A'&&work>=full+tolerance)out.push(`Marked A-A but ${hhmm(work)} was worked`);
    if(marks==='P-P'&&work>0&&work<half-tolerance)out.push(`Marked P-P but only ${hhmm(work)} was worked`);
  }
  if(hasPunches&&!d.first&&!d.second)out.push('Punches without a status');
  if(d.machineIn!==undefined&&!typed&&!hasPunches&&(d.first==='P'||d.second==='P'))out.push('Present without any punch');
  if(d.punches&&d.punches.length>1&&!typed){
    const m=d.punches.map(p=>{const c=clockMinute(p.time);return c===null?null:c+1440*(p.dayOffset||0);}).filter((v):v is number=>v!==null);
    if(m.length>1){const span=Math.max(...m)-Math.min(...m);if(work>span+tolerance)out.push(`Work hours ${hhmm(work)} exceed the ${hhmm(span)} between the first and last punch`);}
    const firstClock=Math.min(...m)%1440;
    if(m.length>1&&d.machineIn&&toMin(d.machineIn)!==firstClock)out.push(`Machine IN ${d.machineIn} is not the first punch of the punch list`);
  }
  return out;
}
// Seeded random numbers so a generated register comes out the same each time for the same employee and month.
function seeded(seed:string){let h=1779033703^seed.length;for(let i=0;i<seed.length;i++){h=Math.imul(h^seed.charCodeAt(i),3432918353);h=h<<13|h>>>19;}
 return ()=>{h=Math.imul(h^h>>>16,2246822507);h=Math.imul(h^h>>>13,3266489909);h^=h>>>16;return (h>>>0)/4294967296;};}
const between=(rand:()=>number,from:number,to:number)=>from+Math.floor(rand()*(to-from+1));
function shuffle<T>(items:T[],rand:()=>number){const a=[...items];for(let i=a.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}

// "T.Download" in Times: the register takes the Time Updation marks, with regular times on the days worked.
export function registerFromDaily(month:string,daily:AttendanceDay[],job:Employment,shiftOf:(name:string)=>ShiftRule,seed:string):AttendanceDay[]{
 const rand=seeded(seed+'|T|'+month);const byDay=new Map(daily.map(d=>[d.day,d]));
 return Array.from({length:monthDays(month)},(_,k)=>{const d=k+1;const src=byDay.get(d)||blankDay(d);const shift=src.shift||job.shiftName;const s=shiftOf(shift);
  const fallback:Mark=job.offDays.has(d)?'WO*':'A';const first:Mark=src.first||fallback;const second:Mark=src.second||first;
  let end=s.end;if(end<=s.start)end+=1440;const lunchStart=s.start+Math.max(0,Math.floor((end-s.start-s.lunch)/2)),lunchEnd=lunchStart+s.lunch;
  const am=workMarks.has(first),pm=workMarks.has(second);
  const inTime=am?clock(between(rand,s.start-5,s.start+4)):pm?clock(between(rand,lunchEnd-5,lunchEnd+4)):'';
  const outTime=pm?clock(between(rand,end,end+5)):am?clock(between(rand,lunchStart,lunchStart+5)):'';
  return {day:d,machineIn:'',machineOut:'',manualIn:inTime,manualOut:outTime,shift,first,second,ot:'',late:''};});
}

// "Day" in Times: builds a register month for the given paid days (Pd) with EL / CL / SL leave days and Hr overtime hours.
export function generateRegister(month:string,target:{pd:number;el:number;cl:number;sl:number;hr:number},job:Employment,shiftOf:(name:string)=>ShiftRule,seed:string):AttendanceDay[]{
 const rand=seeded(seed+'|D|'+month);const n=monthDays(month);const s=shiftOf(job.shiftName);
 const days:AttendanceDay[]=Array.from({length:n},(_,k)=>({...blankDay(k+1),machineIn:'',machineOut:'',shift:job.shiftName}));
 const working:number[]=[];let paidRest=0;
 for(const d of days){const date=dateOf(month,d.day);
  if(job.doj&&date<job.doj){d.first=d.second='NJ';continue;}if(job.dol&&date>job.dol){d.first=d.second='LF';continue;}
  if(job.offDays.has(d.day)){d.first=d.second='WO';paidRest++;continue;}if(job.holidays.has(d.day)){d.first=d.second='HD';paidRest++;continue;}
  working.push(d.day);}
 const leaves=[...Array(Math.max(0,Math.floor(target.el))).fill('EL'),...Array(Math.max(0,Math.floor(target.cl))).fill('CL'),...Array(Math.max(0,Math.floor(target.sl))).fill('SL')].slice(0,working.length) as Mark[];
 const present=Math.max(0,Math.min(working.length-leaves.length,Math.floor(target.pd)-paidRest-leaves.length));
 const order=shuffle(working,rand);const presentDays=new Set(order.slice(0,present));const leaveDays=order.slice(present,present+leaves.length);
 leaveDays.forEach((day,i)=>{const d=days[day-1];d.first=d.second=leaves[i];});
 const otDays=shuffle([...presentDays],rand);let otLeft=Math.max(0,Math.round(target.hr*60));const otOf=new Map<number,number>();
 for(let i=0;otLeft>0&&otDays.length&&i<otDays.length*4;i++){const day=otDays[i%otDays.length];const add=Math.min(60,otLeft);otOf.set(day,(otOf.get(day)||0)+add);otLeft-=add;}
 for(const day of working){const d=days[day-1];if(presentDays.has(day)){const ot=otOf.get(day)||0;d.first=d.second='P';d.machineIn=clock(between(rand,s.start-10,s.start+4));d.machineOut=clock(between(rand,s.end,s.end+5)+ot);d.ot=dayDuration(ot);}else if(!leaveDays.includes(day)){d.first=d.second='A';}}
 return days;
}
