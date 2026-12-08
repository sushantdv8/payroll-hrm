import {z} from 'zod';

// Every attendance / payroll rule that used to be a number inside the code. They are company settings (Company HR & Payroll Rules screen, lib/hrm.ts HrSettings);
// the engine receives them as `Rules` and the defaults below are exactly the behaviour the software had before the rules had a panel,
// except `marksBasis`, which follows the HR team's rule: 1 h 30 min+ of work = half present, 5 h 30 min+ = full present, at any time of the day.
export type RuleFields={
 marksBasis:'work-hours'|'shift-window';
 halfDayMinutes:number;fullDayMinutes:number;
 paidDayHours:number;paidHalfFromMinutes:number;paidFullFromMinutes:number;
 holidayMinPresentDays:number;
 nightRuleOn:boolean;nightDutyStart:string;nightLateAfter:string;nightNoonAfter:string;nightMinDeductMinutes:number;
 absentAlertDays:number;
 fiveDayNetAbove:number;fiveDayAttendancePct:number;fiveDayPaidDays:number;
 settleNetFrom:number;settleNetTo:number;settleDays:number;
 elNetFrom:number;elNetTo:number;
 dutyEarlyMinutes:number;dutyAfterNightMinutes:number;
 pfAdminMinimum:number;
 activityLocationOn:boolean;
 tailorWords:string;tailorNightCreditOn:boolean;tailorNightCreditMinutes:number;tailorPTimeOn:boolean;tailorPTimeFromMinutes:number;tailorPTimeMinutes:number;
 otAdjustMode:'net'|'none'; lunchWorkOn:boolean;lunchWorkDates:string;lunchWorkFrom:string;lunchWorkTo:string;lunchWorkMinutes:number; staffDayDivisor:number; sheetPfOn:boolean;sheetPfEmployeePct:number;sheetPfEmployerPct:number;sheetPfWageCeiling:number;sheetPfBasis:'basic'|'total';sheetEsiOn:boolean;sheetEsiEmployeePct:number;sheetEsiEmployerPct:number;sheetEsiWageLimit:number;sheetEsiBasis:'basic'|'total';sheetPfEsiUseFlags:boolean;
 oddPunchMode:'original'|'pairs';oddPunchMinPairMinutes:number;
 postLunchRuleOn:boolean;postLunchMinutes:number;postLunchFirstHalf:boolean;
 preLunchRuleOn:boolean;preLunchMinutes:number;lateMode:'original'|'minutes';
 consistencyToleranceMinutes:number;
 staffWords:string;destStaffPresent:number;destWorkerPresent:number;destRanchiPresent:number;
};
export const defaultRuleFields:RuleFields={
 marksBasis:'work-hours',halfDayMinutes:90,fullDayMinutes:330,
 paidDayHours:8,paidHalfFromMinutes:166,paidFullFromMinutes:339,
 holidayMinPresentDays:18,
 nightRuleOn:true,nightDutyStart:'23:30',nightLateAfter:'10:05',nightNoonAfter:'12:00',nightMinDeductMinutes:90,
 absentAlertDays:10,
 fiveDayNetAbove:7000,fiveDayAttendancePct:40,fiveDayPaidDays:5,
 settleNetFrom:0,settleNetTo:5300,settleDays:5,
 elNetFrom:1000,elNetTo:5500,
 dutyEarlyMinutes:240,dutyAfterNightMinutes:240,
 pfAdminMinimum:500,
 activityLocationOn:true,
 // Software requirements of the HR team (Attendance, Working Hours, Overtime, Night Duty, Reports): tailors' credits and the monthly OT adjustment are on; the two rules that would change
 // the marks / hours of everybody (the odd-punch pairing and the arrival-after-lunch status) are off until HR has confirmed them.
 tailorWords:'tailor, sewing, stitch',tailorNightCreditOn:true,tailorNightCreditMinutes:90,tailorPTimeOn:true,tailorPTimeFromMinutes:405,tailorPTimeMinutes:20,
 otAdjustMode:'net', lunchWorkOn:true,lunchWorkDates:'',lunchWorkFrom:'13:00',lunchWorkTo:'14:00',lunchWorkMinutes:30, staffDayDivisor:25, sheetPfOn:true,sheetPfEmployeePct:12,sheetPfEmployerPct:12,sheetPfWageCeiling:25000,sheetPfBasis:'basic',sheetEsiOn:true,sheetEsiEmployeePct:0.75,sheetEsiEmployerPct:3.25,sheetEsiWageLimit:21000,sheetEsiBasis:'basic',sheetPfEsiUseFlags:false,
 // Revised requirements copy (2026-11): after 2:00 PM = A-P (1:30 or more of work, else A-A); before lunch with 4 hours of work = P-A; late counted in minutes from the shift start; odd punches by valid pairs.
 oddPunchMode:'pairs',oddPunchMinPairMinutes:5,
 postLunchRuleOn:true,postLunchMinutes:90,postLunchFirstHalf:false,
 preLunchRuleOn:true,preLunchMinutes:240,lateMode:'minutes',
 consistencyToleranceMinutes:5,
 // Other Destination (an employee sent to Delhi / Ranchi / elsewhere): present days per day away. Staff = designation / department with one of the words, everybody else is a worker.
 staffWords:'manager, merchandiser, marketting, marketing, accountant, account, erp, executive, assistant, asstt, operator, optr, office',destStaffPresent:1.5,destWorkerPresent:1,destRanchiPresent:1,
};
const hhmm=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/,'Use a time like 23:30');
export const ruleFieldsShape={
 marksBasis:z.enum(['work-hours','shift-window']),
 halfDayMinutes:z.number().int().min(0).max(1440),fullDayMinutes:z.number().int().min(0).max(1440),
 paidDayHours:z.number().min(1).max(24),paidHalfFromMinutes:z.number().int().min(1).max(1440),paidFullFromMinutes:z.number().int().min(1).max(1440),
 holidayMinPresentDays:z.number().min(0).max(31),
 nightRuleOn:z.boolean(),nightDutyStart:hhmm,nightLateAfter:hhmm,nightNoonAfter:hhmm,nightMinDeductMinutes:z.number().int().min(0).max(720),
 absentAlertDays:z.number().int().min(1).max(366),
 fiveDayNetAbove:z.number().min(0).max(1e9),fiveDayAttendancePct:z.number().min(0).max(100),fiveDayPaidDays:z.number().min(0).max(31),
 settleNetFrom:z.number().min(0).max(1e9),settleNetTo:z.number().min(0).max(1e9),settleDays:z.number().min(0).max(31),
 elNetFrom:z.number().min(0).max(1e9),elNetTo:z.number().min(0).max(1e9),
 dutyEarlyMinutes:z.number().int().min(0).max(1440),dutyAfterNightMinutes:z.number().int().min(0).max(1440),
 pfAdminMinimum:z.number().min(0).max(1e6),
 activityLocationOn:z.boolean(),
 tailorWords:z.string().max(200),tailorNightCreditOn:z.boolean(),tailorNightCreditMinutes:z.number().int().min(0).max(720),tailorPTimeOn:z.boolean(),tailorPTimeFromMinutes:z.number().int().min(1).max(1440),tailorPTimeMinutes:z.number().int().min(0).max(240),
 otAdjustMode:z.enum(['net','none']), lunchWorkOn:z.boolean(),lunchWorkDates:z.string().max(20000),lunchWorkFrom:z.string().regex(/^\d{1,2}:\d{2}$/),lunchWorkTo:z.string().regex(/^\d{1,2}:\d{2}$/),lunchWorkMinutes:z.number().int().min(0).max(240), staffDayDivisor:z.number().min(1).max(31), sheetPfOn:z.boolean(),sheetPfEmployeePct:z.number().min(0).max(100),sheetPfEmployerPct:z.number().min(0).max(100),sheetPfWageCeiling:z.number().min(0).max(1e7),sheetPfBasis:z.enum(['basic','total']),sheetEsiOn:z.boolean(),sheetEsiEmployeePct:z.number().min(0).max(100),sheetEsiEmployerPct:z.number().min(0).max(100),sheetEsiWageLimit:z.number().min(0).max(1e7),sheetEsiBasis:z.enum(['basic','total']),sheetPfEsiUseFlags:z.boolean(),
 oddPunchMode:z.enum(['original','pairs']),oddPunchMinPairMinutes:z.number().int().min(1).max(120),
 postLunchRuleOn:z.boolean(),postLunchMinutes:z.number().int().min(1).max(720),postLunchFirstHalf:z.boolean(),
 preLunchRuleOn:z.boolean(),preLunchMinutes:z.number().int().min(1).max(720),lateMode:z.enum(['original','minutes']),
 consistencyToleranceMinutes:z.number().int().min(0).max(120),
 staffWords:z.string().max(400),destStaffPresent:z.number().min(0).max(3),destWorkerPresent:z.number().min(0).max(3),destRanchiPresent:z.number().min(0).max(3),
};
// Cross-field checks shared by the settings schema (hrm.ts) and the tests.
export function ruleProblems(v:RuleFields):string[]{
 const out:string[]=[];
 if(v.halfDayMinutes&&v.fullDayMinutes&&v.halfDayMinutes>=v.fullDayMinutes)out.push('Half-day minutes must be less than full-day minutes.');
 if(v.paidHalfFromMinutes>=v.paidFullFromMinutes)out.push('Half-day paid minutes must be less than full-day paid minutes.');
 if(v.paidFullFromMinutes>v.paidDayHours*60)out.push('A full paid day cannot need more minutes than the working day has.');
 if(v.elNetFrom>v.elNetTo)out.push('EL credit net range: the lower limit is above the upper limit.');
 if(v.settleNetFrom>v.settleNetTo)out.push('Settlement net range: the lower limit is above the upper limit.');
 return out;
}

const toMinutes=(t:string)=>{const [h,m]=t.split(':').map(Number);return h*60+m;};
export type NightRule={on:boolean;dutyStart:number;lateAfter:number;noon:number;minDeduct:number};
export type Rules={
 marksBasis:RuleFields['marksBasis'];halfDay:number;fullDay:number;
 paidDay:number;paidHalfFrom:number;paidFullFrom:number;holidayMinPresent:number;
 night:NightRule;absentAlertDays:number;
 fiveDay:{netAbove:number;attendance:number;days:number};settle:{netFrom:number;netTo:number;days:number};
 el:{from:number;to:number};duty:{early:number;afterNight:number};pfAdminMin:number;activityLocation:boolean;
 tailor:{words:string[];nightOn:boolean;nightMinutes:number;pTimeOn:boolean;pTimeFrom:number;pTime:number};
 otAdjust:RuleFields['otAdjustMode'];odd:{mode:RuleFields['oddPunchMode'];minPair:number};postLunch:{on:boolean;minutes:number;firstHalf:boolean};preLunch:{on:boolean;minutes:number};lateMode:RuleFields['lateMode'];tolerance:number;
 destination:{staffWords:string[];staff:number;worker:number;ranchi:number}; lunchWork:{on:boolean;dates:string[];from:number;to:number;minutes:number}; staffDayDivisor:number; sheetPfEsi:{pfOn:boolean;pfEmployee:number;pfEmployer:number;pfCeiling:number;pfBasis:'basic'|'total';esiOn:boolean;esiEmployee:number;esiEmployer:number;esiLimit:number;esiBasis:'basic'|'total';useFlags:boolean};
};
/** Engine rules from the saved company settings (any missing field = the default). */
export function rulesFrom(s?:Partial<RuleFields>|null):Rules{
 const v={...defaultRuleFields,...(s||{})};
 return {marksBasis:v.marksBasis,halfDay:v.halfDayMinutes,fullDay:v.fullDayMinutes,
  paidDay:Math.round(v.paidDayHours*60),paidHalfFrom:v.paidHalfFromMinutes,paidFullFrom:v.paidFullFromMinutes,holidayMinPresent:v.holidayMinPresentDays,
  night:{on:v.nightRuleOn,dutyStart:toMinutes(v.nightDutyStart),lateAfter:toMinutes(v.nightLateAfter),noon:toMinutes(v.nightNoonAfter),minDeduct:v.nightMinDeductMinutes},
  absentAlertDays:v.absentAlertDays,
  fiveDay:{netAbove:v.fiveDayNetAbove,attendance:v.fiveDayAttendancePct/100,days:v.fiveDayPaidDays},
  settle:{netFrom:v.settleNetFrom,netTo:v.settleNetTo,days:v.settleDays},
  el:{from:v.elNetFrom,to:v.elNetTo},duty:{early:v.dutyEarlyMinutes,afterNight:v.dutyAfterNightMinutes},pfAdminMin:v.pfAdminMinimum,activityLocation:v.activityLocationOn,
  lunchWork:{on:v.lunchWorkOn,dates:v.lunchWorkDates.split(/[,;\s]+/).map(d=>d.trim()).filter(Boolean),from:(Number(v.lunchWorkFrom.split(':')[0])||0)*60+(Number(v.lunchWorkFrom.split(':')[1])||0),to:(Number(v.lunchWorkTo.split(':')[0])||0)*60+(Number(v.lunchWorkTo.split(':')[1])||0),minutes:v.lunchWorkMinutes}, staffDayDivisor:v.staffDayDivisor, sheetPfEsi:{pfOn:v.sheetPfOn,pfEmployee:v.sheetPfEmployeePct,pfEmployer:v.sheetPfEmployerPct,pfCeiling:v.sheetPfWageCeiling,pfBasis:v.sheetPfBasis,esiOn:v.sheetEsiOn,esiEmployee:v.sheetEsiEmployeePct,esiEmployer:v.sheetEsiEmployerPct,esiLimit:v.sheetEsiWageLimit,esiBasis:v.sheetEsiBasis,useFlags:v.sheetPfEsiUseFlags}, tailor:{words:v.tailorWords.split(/[,\n]/).map(w=>w.trim().toLowerCase()).filter(Boolean),nightOn:v.tailorNightCreditOn,nightMinutes:v.tailorNightCreditMinutes,pTimeOn:v.tailorPTimeOn,pTimeFrom:v.tailorPTimeFromMinutes,pTime:v.tailorPTimeMinutes},
  otAdjust:v.otAdjustMode,odd:{mode:v.oddPunchMode,minPair:v.oddPunchMinPairMinutes},postLunch:{on:v.postLunchRuleOn,minutes:v.postLunchMinutes,firstHalf:v.postLunchFirstHalf},preLunch:{on:v.preLunchRuleOn,minutes:v.preLunchMinutes},lateMode:v.lateMode,tolerance:v.consistencyToleranceMinutes,
  destination:{staffWords:v.staffWords.split(/[,\n]/).map(w=>w.trim().toLowerCase()).filter(Boolean),staff:v.destStaffPresent,worker:v.destWorkerPresent,ranchi:v.destRanchiPresent}};
}
export const defaultRules:Rules=rulesFrom(defaultRuleFields);
// Company rules saved before the revised requirements (they have no "arrival before lunch" setting yet) keep every value they have, except the two that the revised requirements changed:
// the half present after 2:00 PM is the second half (A-P) and an odd number of punches is paired by the times. The next save in Rules Manager writes all settings, so the company's own choice stands from then on.
export const withRevisedRules=<T extends Record<string,unknown>>(saved:T):T=>saved.preLunchRuleOn===undefined?{...saved,postLunchFirstHalf:false,oddPunchMode:'pairs'}:saved;
// The rules the engine uses when a function is not handed any: the company's saved rules. The browser sets them when a company's HR settings arrive (app/payroll-app.tsx), the server
// when it loads them (lib/hr-store.ts hrSettings), and scripts/test-hrm.cjs pins the original software's rules to test them. Until a company's settings are known they are the defaults.
let active:Rules=defaultRules;
export const activeRules=()=>active;
export const setActiveRules=(r:Rules)=>{active=r;};

// The Rules Manager screen: every rule, where it is edited. A rule that has its own screen links to it; the others are edited in place (Company HR & Payroll Rules).
// scripts/test-rules.cjs checks that every company setting appears here and that every group has an editor.
export type RuleGroup={id:string;title:string;note:string;keys:string[];screen?:{id:string;label:string}};
export const ruleGroups:RuleGroup[]=[
 {id:'marks',title:'Attendance marks (P / A)',note:'1 h 30 min or more = half present (P-A or A-P), 5 h 30 min or more = full present (P-P), at any time of the day. The hours are the Work Hrs of the day (lunch / tea / night-duty deduction already taken off). 0 minutes = use each shift\'s own half-day / full-day minutes from Shift Master.',keys:['marksBasis','halfDayMinutes','fullDayMinutes']},
 {id:'paid',title:'Paid days from hours',note:'The month\'s paid days = total hours ÷ working-day hours in whole days, plus the leftover rounded to a half or a whole day by the minutes below.',keys:['paidDayHours','paidHalfFromMinutes','paidFullFromMinutes','paidWeeklyOffMinimum']},
 {id:'holiday',title:'Holiday benefit (minimum present days)',note:'The holidays of a month (Holiday Master) are paid only to an employee who was present at least this many days in that month; lay-off days do not count as present. It applies to the attendance totals (HD / P.Day), the salary sheets (Holiday Presant) and the reports. Check who gets the benefit: Reports > Monthly Attendance > "Holiday Benefit (minimum present days rule)".',keys:['holidayMinPresentDays']},
 {id:'night',title:'Night-duty deduction',note:'A duty that runs past midnight and a late arrival next day: hours are deducted from the next day\'s work hours.',keys:['nightRuleOn','nightDutyStart','nightLateAfter','nightNoonAfter','nightMinDeductMinutes']},
 {id:'tailor',title:'Tailors: night-duty credit and 20-minute P-Time',note:'A tailor is an employee whose designation or department contains one of the words (comma separated). For every night-duty day (work after the "Night duty counts from" time above) a tailor gets the night-duty credit; it is shown separately and goes into the monthly OT adjustment. A tailor whose actual duty is at least the minutes below gets the extra P-Time minutes on top of the actual hours (not OT); actual hours and the credit are shown separately. 405 = 6:45.',keys:['tailorWords','tailorNightCreditOn','tailorNightCreditMinutes','tailorPTimeOn','tailorPTimeFromMinutes','tailorPTimeMinutes']},
 {id:'staffdayrate',title:'Staff salary sheet: per day rate',note:'The Per day rate of the staff salary sheet (Salary Sheet one month) is the monthly salary divided by this number of days (25). A day-rate employee\u2019s monthly salary is his per day rate multiplied by the same number. Every amount of the staff sheet (Basic, Holiday, OT Presant, hours / 8 ...) follows this rate.',keys:['staffDayDivisor']},
 {id:'sheetpfesi',title:'PF & ESI in the monthly salary sheets (worker and staff)',note:'PF: the employee contribution (12%) and the employer contribution (12%) are worked out on the Basic, up to the statutory wage ceiling of 25,000 a month. ESI: the employee contribution is 0.75% and the employer contribution 3.25% of the ESI wages; ESI applies only to an employee whose monthly wages (the Total Salary of the sheet) are up to 21,000 (25,000 for an employee with a specified disability: change the limit here for such a case). The monthly salary sheets show the EMPLOYEE PF and ESI and deduct them in the net salary; the employer contribution is worked out separately and paid with the monthly PF / ESI challan on or before the 15th of the next month. A typed PF / ESI cell in the sheet replaces the worked-out figure.',keys:['sheetPfOn','sheetPfEmployeePct','sheetPfEmployerPct','sheetPfWageCeiling','sheetPfBasis','sheetEsiOn','sheetEsiEmployeePct','sheetEsiEmployerPct','sheetEsiWageLimit','sheetEsiBasis','sheetPfEsiUseFlags']},
 {id:'lunchwork',title:'Worker Lunch Hours (work in the lunch time)',note:'On the dates marked in HR Management > Lunch Work Dates the workers are asked to work in the lunch time. A worker who was present before and after the lunch time of that date and has no punch between the From and To time (1:00 PM to 2:00 PM) gets the half hour below as Lunch Hours: it shows in the Lunch Hours column of the worker salary sheet (8 lunch hours = 1 paid day) and in the monthly attendance register. The dates are marked month by month in the Lunch Work Dates screen, not here.',keys:['lunchWorkOn','lunchWorkFrom','lunchWorkTo','lunchWorkMinutes']},
 {id:'otadjust',title:'Monthly OT adjustment',note:'Net: at month end the extra hours (and the tailors\' night-duty credit) first cover the short hours of other days; only the positive balance left is payable OT. None: all extra hours are payable OT and short hours are not covered. Shown in HR Reports > "OT Adjustment (extra vs short hours)".',keys:['otAdjustMode']},
 {id:'odd',title:'Odd number of punches',note:'Original: the punches in between are ignored and the day is taken from the first to the last punch, reported as incomplete (as the original software does). Pairs: the unmatched punch is found from the actual times (the one whose removal leaves the most sensible IN / OUT pairs), kept visible but left out of the hours, and a missing punch is reported only when the times do not decide. A pair shorter than the minutes below counts as a repeated punch, not as work.',keys:['oddPunchMode','oddPunchMinPairMinutes']},
 {id:'postlunch',title:'Arrival after lunch (after 2:00 PM)',note:'When the first punch is after the lunch break: work of at least the minutes below gives one half present (A-P, as the revised requirements say; P-A when "first half" is ticked), less is A-A. A full day of work (5 h 30 min) stays P-P. Off: the general half-day / full-day minutes above decide.',keys:['postLunchRuleOn','postLunchMinutes','postLunchFirstHalf']},
 {id:'prelunch',title:'Arrival before lunch with 4 hours of work',note:'When the first punch is before the lunch break is over and the work reaches the minutes below (240 = 4 hours) but not a full day, the status is P-A (the revised requirements). With less work the first punch decides the half (the shift\'s Before Punch minutes).',keys:['preLunchRuleOn','preLunchMinutes']},
 {id:'late',title:'Late arrival',note:'Minutes: the late time is the delay after the shift start (9:00 AM), in minutes, with no grace period and no upper limit. Original: the original software\'s way (the shift\'s grace minutes are free and a delay of half a day or more is not counted as late).',keys:['lateMode']},
 {id:'consistency',title:'Report consistency check',note:'HR Reports > "Attendance Consistency Check" lists days whose status, hours, punches or monthly totals do not agree. A difference up to these minutes is not reported.',keys:['consistencyToleranceMinutes']},
 {id:'destination',title:'Other Destination (staff / worker present days)',note:'HR > Other Destination: an employee sent to Delhi, Ranchi or elsewhere for a range of days gets present marks (On Duty) for those days without a punch, and the day is counted as the present days below: a staff member who went to Delhi / elsewhere counts the "staff" figure (1.5), a worker the "worker" figure (1), and for Ranchi everybody counts the Ranchi figure (1). Weekly offs and holidays inside the range are left as they are. Staff = designation or department contains one of the words (comma separated), everybody else is a worker.',keys:['staffWords','destStaffPresent','destWorkerPresent','destRanchiPresent']},
 {id:'duty',title:'Which duty day a punch belongs to',note:'Punches of a night shift and early punches before a shift start belong to the duty day they are worked for. Shift Master\'s Before Punch minutes win when a shift has them.',keys:['dutyEarlyMinutes','dutyAfterNightMinutes']},
 {id:'activity',title:'Activity log',note:'Every entry carries the visitor\'s IP address. With this on, the browser also asks the login for its location (the browser shows its own permission question; a refused or unavailable location is simply left empty).',keys:['activityLocationOn']},
 {id:'alerts',title:'Alerts',note:'Continuous Absence Alert report.',keys:['absentAlertDays']},
 {id:'unit3',title:'Unit 3: EL credit',note:'EL Credit report: workers whose net payable is in this range.',keys:['elNetFrom','elNetTo']},
 {id:'pf',title:'Provident fund reports',note:'Minimum amount for the A/c 2 admin charge.',keys:['pfAdminMinimum']},
 {id:'ranchi',title:'Ranchi Unit 3: 5-day scheme',note:'Eligibility and settlement of the 5-day scheme reports.',keys:['fiveDayNetAbove','fiveDayAttendancePct','fiveDayPaidDays','settleNetFrom','settleNetTo','settleDays']},
 {id:'salary',title:'Salary & hours basis',note:'How salary is worked out from days or hours, deductions and approvals.',keys:['salaryBasis','requiredMonthHours','requiredDayHours','paidLeaveInHours','excludeOtFromBaseHours','breakPolicy','lateDeduction','earlyDeduction','shortDeduction','deductionPriority','hourlyDeductionRate','requireAttendanceApproval','requireOtApproval','attendanceLockedUpTo','leaveAccrualStart']},
 {id:'tax',title:'Tax, settlement & gratuity',note:'TDS, full and final settlement, gratuity and notice recovery.',keys:['tdsMode','taxSlabs','taxAnnualExemption','taxCessPct','fnfDivisor','gratuityDays','gratuityDivisor','gratuityMinimumYears','gratuityRoundMonths','encashLeaveCode','noticeRecoveryRate']},
];
// Rules that live on their own screens (their values are per shift / department / lay-off, not company-wide).
export const ruleScreens:{id:string;title:string;note:string}[]=[
 {id:'otrules',title:'OT Rules & Report',note:'Overtime per department: on/off, minimum, step, rate, lunch saved.'},
 {id:'layoff',title:'Lay-Off',note:'Lay-off days per department.'},
 {id:'shifts',title:'Shift Master',note:'Per shift: start / end, lunch, tea, late grace, half-day / full-day minutes, "Before Punch" window.'},
];
