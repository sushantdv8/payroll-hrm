// "Salary Sheet (one month)": the columns of the staff OT salary sheet (SEPTEMBER OT SHEET), with its calculations; the keys are that sheet's column letters.
// kind 'from': filled from the application (see WorkerBase); 'input': typed in on the screen; 'calc': worked out with the sheet's own formula.
import {paidDaysFromHours} from './time-calc';
export type WorkerColumn={key:string;label:string;kind:'from'|'input'|'calc';text?:boolean};
export const workerColumns:WorkerColumn[]=[
 {key:'A',label:'Days',kind:'input'},{key:'B',label:'S.No',kind:'calc'},{key:'C',label:'Card No.',kind:'from',text:true},{key:'D',label:'EMP.NAME',kind:'from',text:true},
 {key:'E',label:'Slry Mode',kind:'input',text:true},{key:'F',label:'(OT) P',kind:'from'},{key:'G',label:'Monthly sallery',kind:'from'},{key:'H',label:'Per day rate',kind:'calc'},
 {key:'I',label:'P.day',kind:'from'},{key:'J',label:'Basic Salary',kind:'calc'},{key:'K',label:'Holiday P',kind:'from'},{key:'L',label:'Amt',kind:'calc'},{key:'M',label:'Miss Punch',kind:'input'},{key:'N',label:'Amt',kind:'calc'},
 {key:'O',label:'Delhi& Ranchi P',kind:'input'},{key:'P',label:'Amt',kind:'calc'},{key:'Q',label:'B4/ Hr',kind:'input'},{key:'R',label:'Amt',kind:'calc'},
 {key:'S',label:'Calling Hr',kind:'input'},{key:'T',label:'Amt',kind:'calc'},{key:'U',label:'Inc. By A.D Sir',kind:'input'},{key:'V',label:'Room rent',kind:'from'},
 {key:'W',label:'Total Earned',kind:'calc'},{key:'X',label:'ADV',kind:'input'},{key:'Y',label:'Night Hours',kind:'input'},{key:'Z',label:'Amt',kind:'calc'},
 {key:'AA',label:'ABS',kind:'input'},{key:'AB',label:'Amt',kind:'calc'},{key:'AC',label:'(OT) Presant',kind:'from'},{key:'AD',label:'Amt',kind:'calc'},{key:'AE',label:'(OT) Hours',kind:'input'},{key:'AF',label:'Amt',kind:'calc'},
 {key:'AG',label:'PF',kind:'input'},{key:'AH',label:'ESI',kind:'input'},{key:'AI',label:'Total Deduction',kind:'calc'},{key:'AJ',label:'Take Home Net Paid',kind:'calc'},
];
// Holiday P / Amt: Holiday P = the paid holidays (each marked holiday is 1 day = 8 hours, only for an employee with at least the company's minimum of WORKING days: monthly sheet AG, see holidayPay in time-calc.ts), or the days he worked on the holidays when that is more (a holiday is never paid twice: working on it does not add a second day) - an employee below the minimum is paid only the days he worked on the holiday (the hours worked on those days / 8, to the half day) and their amount at the per day rate. Those hours are kept out of P.day (see
// salary-sheet-monthly.ts), so they are paid once, in their own column.
// P.day = the month's total working hours (holiday work apart) / 8; the hours above OT_AFTER_HOURS, / 8, are the (OT) Presant days (deducted again below, so the days paid stay at the month's 25). Without recorded working hours P.day is the present days.
export const OT_AFTER_DAYS=25;
export type WorkerBase={card:string;name:string;perDay:number|null;salary?:number|null;paidDays:number|null;workHours?:number|null;otHours?:number|null;roomRent?:number|null;fixed25?:boolean;fixedDays?:number|null;otAfterDays?:number|null;salaryMode?:string;holidayHours?:number|null;holidayPaidDays?:number|null;advance?:number|null;incentive?:number|null;lunchHours?:number|null;nightHours?:number|null;odDays?:number|null;odInPaid?:number|null;callingHours?:number|null;missDays?:number|null;b4Hours?:number|null;absentDays?:number|null;dayDivisor?:number|null;pfSaved?:number|null;esiSaved?:number|null};
export type WorkerValues=Record<string,number|string|null>;
const n=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:0;
const money=(v:number)=>Math.round(v);
// The sheet's own formulas (H = per day rate). `entries` hold the typed cells and replace the values taken from the application.
export function workerRow(sno:number,base:WorkerBase,entries:WorkerValues={}):WorkerValues{
 const div=base.dayDivisor&&base.dayDivisor>0?base.dayDivisor:25;   // Per day rate = monthly salary / div (Rules Manager: Staff salary sheet, per day rate; 25)
 const h=base.workHours&&base.workHours>0?base.workHours:null;
 // P.day is rounded off to whole days; a "25 Fix" department (OT Rules) gets hours / 8 to the half day, at most 25, and no OT
 const rawDays=entries.I!==undefined?n(entries.I):h!==null?paidDaysFromHours(h*60):base.paidDays===null?null:Math.max(0,base.paidDays-n(base.odInPaid));   // without recorded hours the paid days hold the on-duty (OD) days: they go to Delhi& Ranchi P instead, so they are not paid twice;   // P.day from the hours = the paid-days-from-hours rule of the attendance register (Rules Manager: whole days of the paid-day hours, the rest from the half / full minutes), not a plain hours / 8 rounding
 const half=(x:number)=>Math.round(x*2)/2;   // round figures are kept in multiples of 0.5
 const cap=base.fixed25?(base.fixedDays&&base.fixedDays>0?base.fixedDays:OT_AFTER_DAYS):0;   // an "N fix" department: at most N days (25, 27, 28 ...)
 const days=rawDays===null?null:cap?Math.min(cap,half(rawDays)):half(rawDays);
 // the days above the month's OT_AFTER_DAYS (25), rounded off, are shown as (OT) Presant
 const after=base.otAfterDays&&base.otAfterDays>0?base.otAfterDays:OT_AFTER_DAYS;   // "Np - 1/2 OT": the OT starts after N present days (29p, 27p ...), else after 25
 const extra=!cap&&days!==null&&days>after?half(days-after):0;   // (OT) P and (OT) Presant: what P.day is above 25, else 0
 const v:WorkerValues={C:base.card,D:base.name,E:base.salaryMode||'',F:extra,K:Math.max(base.holidayPaidDays&&base.holidayPaidDays>0?base.holidayPaidDays:0,base.holidayHours&&base.holidayHours>0?half(base.holidayHours/8):0),V:base.roomRent||0,X:base.advance&&base.advance>0?base.advance:0,U:base.incentive&&base.incentive>0?base.incentive:0,G:base.salary??(base.perDay!==null?base.perDay*div:null),I:days,AC:extra,...(base.nightHours&&base.nightHours>0?{Y:base.nightHours}:{}),...(base.odDays&&base.odDays>0?{O:base.odDays}:{}),...(base.missDays&&base.missDays>0?{M:base.missDays}:{}),...(base.b4Hours&&base.b4Hours>0?{Q:base.b4Hours}:{}),...(base.absentDays&&base.absentDays>0?{AA:base.absentDays}:{}),...(base.callingHours&&base.callingHours>0?{S:base.callingHours}:{}),...entries};v.B=sno;   // O (Delhi& Ranchi P): the Other Destination days; S (Calling Hr): the Calling Hrs entries of HR
 // "N fix": the days paid in all (P.day + Holiday P + Miss Punch + Delhi& Ranchi P) never go above N; what is over N is cut from the last heads first (Delhi& Ranchi, Miss Punch, Holiday).
 if(cap){let room=cap;for(const k of ['I','K','M','O'] as const){const x=n(v[k]),y=Math.min(x,Math.max(0,room));if(y!==x)v[k]=y;room-=y;}}
 const H=n(v.G)/div;v.H=H;   // Per day rate = the monthly salary / the company's divisor (25), always (also for an "N fix" employee: 27 fix pays 27 days of salary / 25)
 v.J=money(H*n(v.I));v.L=money(H*n(v.K));v.N=H*n(v.M);v.P=H*n(v.O);v.R=H*n(v.Q)/8;v.T=H*n(v.S)/8;
 v.W=money(n(v.V)+n(v.U)+n(v.T)+n(v.R)+n(v.P)+n(v.N)+n(v.L)+n(v.J));
 // PF / ESI: the amounts of this month's saved salary record (matched by paycode), as they are - never recalculated; blank without a saved record, typed values win
 if(entries.AG===undefined)v.AG=base.pfSaved??null;if(entries.AH===undefined)v.AH=base.esiSaved??null;
 v.Z=H*n(v.Y)/8;v.AB=H*n(v.AA);v.AD=H*n(v.AC);v.AF=H*n(v.AE)/8;   // (OT) Hours Amt = the OT hours / 8 x the per day rate
 v.AI=money(n(v.AH)+n(v.AG)+n(v.AF)+n(v.AD)+n(v.AB)+n(v.Z)+n(v.X));   // Total Deduction = ESI + PF + (OT) Hours Amt + (OT) Presant Amt + ABS Amt + Night Amt + ADV, rounded off to the rupee
 v.AJ=money(n(v.W)-n(v.AI));
 return v;
}
