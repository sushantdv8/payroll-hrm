// "Salary Sheet (one month)" in the layout of the WORKER sheets (KISHOR WORKER / UNIT-2 of the AGRA ACTUAL SALARY sheet): the headings of those sheets, in their order and with their own letters.
// Staff keep the staff OT layout (salary-worker-sheet.ts). A worker's rate is the PER DAY salary, so every amount is per day rate x days (or x hours / 8).
// What the application knows is filled in: Per day salary, Paid days (P.day), Basic, Holiday Present (+Amt), Incentive, Advance. Every other heading is an input (typed on the screen) and its Amt is worked out;
// the Lunch Hours / B/4 / Calling / N/P / Q/C / G/P / DP&RP / Camera / Absent / Night / OT hours cells stay empty until their rule is mapped (the company has not defined how the sheet gets them).
import {workerRow,type WorkerBase,type WorkerValues} from './salary-worker-sheet';

export type WorkerLayoutColumn={key:string;label:string;kind:'from'|'input'|'calc';text?:boolean};
export const workerLayoutColumns:WorkerLayoutColumn[]=[
 {key:'A',label:'Sno',kind:'calc'},{key:'B',label:'Card No.',kind:'from',text:true},{key:'C',label:'EMP.NAME',kind:'from',text:true},{key:'D',label:'Category',kind:'input',text:true},{key:'E',label:'Complince Salary',kind:'input'},
 {key:'F',label:'Per day salary',kind:'from'},{key:'G',label:'Paid days',kind:'from'},{key:'H',label:'Basic',kind:'calc'},
 {key:'I',label:'Lunch Hours',kind:'input'},{key:'J',label:'Amt',kind:'calc'},{key:'K',label:'B/4 Hours',kind:'input'},{key:'L',label:'Amt',kind:'calc'},{key:'M',label:'Calling Hours',kind:'input'},{key:'N',label:'Amt',kind:'calc'},
 {key:'O',label:'Holiday Presant',kind:'from'},{key:'P',label:'Amt',kind:'calc'},{key:'Q',label:'N/P',kind:'input'},{key:'R',label:'Amt',kind:'calc'},{key:'S',label:'Q/C',kind:'input'},{key:'T',label:'Amt',kind:'calc'},
 {key:'U',label:'G/P',kind:'input'},{key:'V',label:'Amt',kind:'calc'},{key:'W',label:'DP&RP',kind:'input'},{key:'X',label:'Amt',kind:'calc'},{key:'Y',label:'Incentiv by adity sir',kind:'from'},{key:'Z',label:'Total Salary',kind:'calc'},
 {key:'AA',label:'Advance',kind:'from'},{key:'AB',label:'Camera Absent',kind:'input'},{key:'AC',label:'Amt',kind:'calc'},{key:'AD',label:'Absent',kind:'input'},{key:'AE',label:'Amt',kind:'calc'},
 {key:'AF',label:'Night Hours',kind:'input'},{key:'AG',label:'Amt',kind:'calc'},{key:'AH',label:'OT Presant',kind:'input'},{key:'AI',label:'Amt',kind:'calc'},{key:'AJ',label:'OT haours',kind:'input'},{key:'AK',label:'Amt',kind:'calc'},
 {key:'AL',label:'Total Paid Days',kind:'calc'},{key:'AM',label:'Total Hours',kind:'calc'},{key:'AN',label:'Net Salary (Actual)',kind:'calc'},{key:'AO',label:'P.F.',kind:'input'},{key:'AP',label:'E.S.I.',kind:'input'},{key:'AQ',label:'Net Salary (after PF & ESI)',kind:'calc'},
];
const n=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:0;
const money=(v:number)=>Math.round(v);
// The sums the worker sheets total at the foot of a column (money and day / hour columns).
export const workerLayoutSums=new Set(['G','H','I','J','K','L','M','N','O','P','Q','R','S','T','U','V','W','X','Y','Z','AA','AB','AC','AD','AE','AF','AG','AH','AI','AJ','AK','AL','AM','AN','AO','AP','AQ']);
// Formulas of the worker sheets (checked against the October KISHOR WORKER sheet):
//  Basic = per day x paid days; hour columns: Amt = per day x hours / 8; day columns (Holiday, N/P, Q/C, G/P, DP&RP, Camera, Absent, OT Presant): Amt = per day x days;
//  Total Salary = Basic + all earning Amts + Incentive; Net = Total Salary - Advance - Camera - Absent - Night - OT Presant - OT hours amounts;
//  Total Paid Days = Paid days + Holiday + N/P + Q/C + G/P + DP&RP + whole days of the Lunch Hours (8 hours = 1 day); Total Hours = the Lunch Hours that stay below a whole day - Night Hours.
export function workerLayoutRow(sno:number,base:WorkerBase,entries:WorkerValues={}):WorkerValues{
 const core=workerRow(sno,base,entries.G!==undefined?{I:entries.G}:{});
 const rate=entries.F!==undefined?n(entries.F):n(core.H);
 const v:WorkerValues={B:base.card,C:base.name,F:rate,G:core.I===null?null:n(core.I)+n(core.O)+n(core.M),O:core.K,...(base.callingHours&&base.callingHours>0?{M:base.callingHours}:{}),...(base.b4Hours&&base.b4Hours>0?{K:base.b4Hours}:{}),...(base.absentDays&&base.absentDays>0?{AD:base.absentDays}:{}),Y:core.U,AA:core.X,...(base.lunchHours&&base.lunchHours>0?{I:base.lunchHours}:{}),...(base.nightHours&&base.nightHours>0?{AF:base.nightHours}:{}),...entries};v.A=sno;
 v.H=money(rate*n(v.G));
 v.J=money(rate*n(v.I)/8);v.L=money(rate*n(v.K)/8);v.N=money(rate*n(v.M)/8);
 v.P=money(rate*n(v.O));v.R=money(rate*n(v.Q));v.T=money(rate*n(v.S));v.V=money(rate*n(v.U));v.X=money(rate*n(v.W));
 v.Z=money(n(v.H)+n(v.J)+n(v.L)+n(v.N)+n(v.P)+n(v.R)+n(v.T)+n(v.V)+n(v.X)+n(v.Y));
 v.AC=money(rate*n(v.AB));v.AE=money(rate*n(v.AD));v.AG=money(rate*n(v.AF)/8);v.AI=money(rate*n(v.AH));v.AK=money(rate*n(v.AJ)/8);
 const lunchDays=Math.floor(n(v.I)/8);
 v.AL=n(v.G)+n(v.O)+n(v.Q)+n(v.S)+n(v.U)+n(v.W)+lunchDays;
 v.AM=Math.round((n(v.I)-8*lunchDays-n(v.AF))*100)/100;
 v.AN=money(n(v.Z)-n(v.AA)-n(v.AC)-n(v.AE)-n(v.AG)-n(v.AI)-n(v.AK));
 // PF / ESI of the company's rules (Rules Manager) on the Basic (H) and the Total Salary (Z): typed cells win. Net after PF & ESI = Net Salary (Actual) - PF - ESI.
 if(entries.AO===undefined)v.AO=base.pfSaved??null;if(entries.AP===undefined)v.AP=base.esiSaved??null;   // PF / ESI of this month's saved salary record, never recalculated
 v.AQ=money(n(v.AN)-n(v.AO)-n(v.AP));
 return v;
}
