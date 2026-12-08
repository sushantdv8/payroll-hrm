import {datasetYear} from './dataset-year';

// Smart defaults and steps for every date / month picker. All of them use the LOCAL day of this computer (new Date().toISOString() is the UTC day: before 5:30 in the morning
// it is still yesterday in India).
const p2=(n:number)=>String(n).padStart(2,'0');
export const localISO=(d=new Date())=>`${d.getFullYear()}-${p2(d.getMonth()+1)}-${p2(d.getDate())}`;
export const todayISO=()=>localISO();
export const thisMonth=()=>todayISO().slice(0,7);
const utc=(iso:string)=>new Date(iso+'T00:00:00Z');
export const addDays=(iso:string,n:number)=>{const d=utc(iso);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
export const addMonths=(month:string,n:number)=>{const d=utc(month+'-01');d.setUTCMonth(d.getUTCMonth()+n);return d.toISOString().slice(0,7);};
export const monthStart=(month:string)=>month+'-01';
export const monthEnd=(month:string)=>{const d=utc(month+'-01');d.setUTCMonth(d.getUTCMonth()+1,0);return d.toISOString().slice(0,10);};
// the financial year (April - March) that holds a day
export const fyStart=(iso=todayISO())=>{const y=Number(iso.slice(0,4)),m=Number(iso.slice(5,7));return `${m>=4?y:y-1}-04-01`;};
export const fyEnd=(iso=todayISO())=>`${Number(fyStart(iso).slice(0,4))+1}-03-31`;

// The months a company dataset covers: om_01_26 = January 2026 ... March 2027 (months 13-15 are the next January - March); the manual dataset has no limit.
export function datasetRange(dataset:string|undefined){
 if(!dataset||dataset==='manual'||!/^om_\d{2}_\d{2}$/.test(dataset))return null;
 const y=datasetYear(dataset);return {first:`${y}-01`,last:`${y+1}-03`};
}
// The month a screen opens on: this month, or - for a company of another year - the nearest month of that company's year.
export function defaultMonth(dataset?:string,now=thisMonth()){
 const r=datasetRange(dataset);if(!r)return now;return now<r.first?r.first:now>r.last?r.last:now;
}
// The day a screen opens on: today, or the last day of the nearest month of the company's year when today is outside it.
export function defaultDate(dataset?:string,today=todayISO()){
 const month=defaultMonth(dataset,today.slice(0,7));return month===today.slice(0,7)?today:month>today.slice(0,7)?monthStart(month):monthEnd(month);
}
// A period for the "from / to" pickers: this month so far (the whole month for another year's company).
export function defaultRange(dataset?:string,today=todayISO()){
 const d=defaultDate(dataset,today);return {from:monthStart(d.slice(0,7)),to:d};
}
export const RANGE_PRESETS:{id:string;label:string;pick:(today:string)=>{from:string;to:string}}[]=[
 {id:'today',label:'Today',pick:t=>({from:t,to:t})},
 {id:'yesterday',label:'Yesterday',pick:t=>{const y=addDays(t,-1);return {from:y,to:y};}},
 {id:'month',label:'This month',pick:t=>({from:monthStart(t.slice(0,7)),to:t})},
 {id:'last',label:'Last month',pick:t=>{const m=addMonths(t.slice(0,7),-1);return {from:monthStart(m),to:monthEnd(m)};}},
 {id:'fy',label:'This FY',pick:t=>({from:fyStart(t),to:fyEnd(t)})}];