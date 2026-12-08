import type {SheetCell} from './salary-sheets';

// The pay slip of the Monthly Salary Sheets: the figures of the employee's row of the sheet (Unit-2, Ware House, Training, KISHOR), so the slip and the sheet always say the same.
// Per sheet: the rate column, the paid-days column, the earning lines (quantity column + amount column), the total, the deduction lines and the net column (keys are the sheet's column letters).
type Line={label:string;qty?:string;amount:string};
type Config={rate:string;days:string;basic:string;earnings:Line[];total:string;deductions:Line[];net:string};
export const SHEET_SLIP:Record<string,Config>={
 'unit-kishor-salary-sheet':{rate:'D',days:'E',basic:'F',earnings:[{label:'Holiday Presant',qty:'G',amount:'H'},{label:'New Presant',qty:'I',amount:'J'},{label:'Lunch Hours',qty:'K',amount:'L'},{label:'Quality Presant',qty:'M',amount:'N'},{label:'G/P Presant',qty:'O',amount:'P'},{label:'DP&RP',qty:'Q',amount:'R'}],total:'S',
  deductions:[{label:'Advance',amount:'T'},{label:'Late Hours',qty:'U',amount:'V'},{label:'Night Hours',qty:'W',amount:'X'},{label:'Camera Absent',qty:'Y',amount:'Z'}],net:'AA'},
 'unit-unit-2':{rate:'D',days:'E',basic:'F',earnings:[{label:'New Presant',qty:'G',amount:'H'},{label:'Holiday Presant',qty:'I',amount:'J'},{label:'Lunch Hours',qty:'K',amount:'L'},{label:'Q/C Presant',qty:'M',amount:'N'},{label:'Gate Presant',qty:'O',amount:'P'}],total:'Q',
  deductions:[{label:'Advance',amount:'R'},{label:'Late Hours',qty:'S',amount:'T'},{label:'Camera Absent',qty:'U',amount:'V'},{label:'PF',amount:'X'},{label:'ESI',amount:'Y'}],net:'Z'},
 'unit-ware-house':{rate:'D',days:'E',basic:'F',earnings:[{label:'New Presant',qty:'G',amount:'H'},{label:'Holiday Presant',qty:'I',amount:'J'},{label:'Lunch Hours',qty:'K',amount:'L'},{label:'Delhi Presant',qty:'M',amount:'N'}],total:'O',deductions:[{label:'Absent',qty:'P',amount:'Q'}],net:'R'},
 'unit-traning':{rate:'D',days:'E',basic:'F',earnings:[{label:'Holiday Presant',qty:'G',amount:'H'},{label:'Lunch Hours',qty:'I',amount:'J'}],total:'K',deductions:[{label:'ESI',amount:'L'}],net:'M'},
};
export const bareCard=(v:string)=>String(v).trim().toLowerCase().replace(/^0+(?=.)/,'');
export type SlipLine={label:string;qty:number|null;amount:number};
export type SheetSlipData={templateId:string;rate:number;days:number;earnings:SlipLine[];total:number;deductions:SlipLine[];deduction:number;net:number};
const num=(v:SheetCell|undefined)=>typeof v==='number'&&Number.isFinite(v)?v:0;
export function sheetSlip(templateId:string,values:Record<string,SheetCell>):SheetSlipData|null{
 const c=SHEET_SLIP[templateId];if(!c)return null;
 const line=(l:Line):SlipLine=>({label:l.label,qty:l.qty?num(values[l.qty]):null,amount:num(values[l.amount])});
 const earnings=[{label:'Basic',qty:num(values[c.days]),amount:num(values[c.basic])},...c.earnings.map(line).filter(l=>l.amount!==0)];
 const deductions=c.deductions.map(line).filter(l=>l.amount!==0);
 const total=num(values[c.total]),net=num(values[c.net]);
 return {templateId,rate:num(values[c.rate]),days:num(values[c.days]),earnings,total,deductions,deduction:Math.max(0,Math.round((total-net)*100)/100),net};
}