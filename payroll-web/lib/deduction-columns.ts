// The deduction columns of the monthly salary sheets: they are shown (and exported) highlighted, under one common "Deduction" heading.
// Staff / worker one-month layouts name their columns (letters); the other sheets are recognised by the heading of the column.
export const STAFF_DEDUCTION_KEYS=new Set(['X','AA','AB','AG','AH','AI']);        // ADV, ABS + Amt, PF, ESI, Total Deduction
export const WORKER_DEDUCTION_KEYS=new Set(['AA','AB','AC','AD','AE','AO','AP']); // Advance, Camera Absent + Amt, Absent + Amt, P.F., E.S.I.
const LABEL=/^\s*(total\s*ded|ded|deduction|p\.?\s?f\b|e\.?\s?s\.?\s?i\b|tds|advance|adv\b|loan|lwf|p\.?\s?tax)/i;
export const isDeductionLabel=(label:string)=>LABEL.test(label);
// Runs of neighbouring deduction columns, for the common heading: [{from,count}] over a list of flags.
export function deductionRuns(flags:boolean[]){
 const runs:{from:number;count:number}[]=[];
 flags.forEach((f,i)=>{if(!f)return;const last=runs[runs.length-1];if(last&&last.from+last.count===i)last.count++;else runs.push({from:i,count:1});});
 return runs;
}
