'use client';
import {ChevronLeft,ChevronRight} from 'lucide-react';
import type {InputHTMLAttributes} from 'react';
import {RANGE_PRESETS,addDays,addMonths,defaultMonth,thisMonth,todayISO} from '@/lib/smart-dates';
import './smart-date.css';

// Date and month pickers with the quick steps people reach for: a date has previous / next day and Today, a month has previous / next month and This month,
// a from / to pair has Today, Yesterday, This month, Last month and This FY. They wrap the browser's own picker, so keyboard and typing work as before.
type Base=Omit<InputHTMLAttributes<HTMLInputElement>,'type'|'value'|'onChange'>;
const valid=(v:string)=>/^\d{4}-\d{2}-\d{2}$/.test(v);
export function SmartDate({value,onChange,quick=true,className,...rest}:Base&{value:string;onChange:(v:string)=>void;quick?:boolean}){
 const today=todayISO();const base=valid(value)?value:today;
 return <span className={'sd '+(className||'')}>
  {quick&&<button type="button" className="sd-b" title="Previous day" aria-label="Previous day" disabled={rest.disabled} onClick={()=>onChange(addDays(base,-1))}><ChevronLeft size={13}/></button>}
  <input {...rest} type="date" value={value} onChange={e=>onChange(e.target.value)}/>
  {quick&&<button type="button" className="sd-b" title="Next day" aria-label="Next day" disabled={rest.disabled} onClick={()=>onChange(addDays(base,1))}><ChevronRight size={13}/></button>}
  {quick&&<button type="button" className="sd-t" title="Set to today" disabled={rest.disabled||value===today} onClick={()=>onChange(today)}>Today</button>}</span>;
}
export function SmartMonth({value,onChange,dataset,quick=true,className,...rest}:Base&{value:string;onChange:(v:string)=>void;dataset?:string;quick?:boolean}){
 const now=defaultMonth(dataset);const base=/^\d{4}-\d{2}$/.test(value)?value:now;
 return <span className={'sd '+(className||'')}>
  {quick&&<button type="button" className="sd-b" title="Previous month" aria-label="Previous month" disabled={rest.disabled} onClick={()=>onChange(addMonths(base,-1))}><ChevronLeft size={13}/></button>}
  <input {...rest} type="month" value={value} onChange={e=>{if(/^\d{4}-(0[1-9]|1[0-2])$/.test(e.target.value))onChange(e.target.value);}}/>
  {quick&&<button type="button" className="sd-b" title="Next month" aria-label="Next month" disabled={rest.disabled} onClick={()=>onChange(addMonths(base,1))}><ChevronRight size={13}/></button>}
  {quick&&<button type="button" className="sd-t" title="Set to this month" disabled={rest.disabled||value===now} onClick={()=>onChange(now)}>This month</button>}</span>;
}
// Quick periods for a from / to pair (or any pair of state setters).
export function RangePresets({onPick,disabled,only}:{onPick:(from:string,to:string)=>void;disabled?:boolean;only?:string[]}){
 const today=todayISO();
 return <span className="sd-presets" role="group" aria-label="Quick periods">{RANGE_PRESETS.filter(p=>!only||only.includes(p.id)).map(p=><button key={p.id} type="button" className="sd-t" disabled={disabled} onClick={()=>{const r=p.pick(today);onPick(r.from,r.to);}}>{p.label}</button>)}</span>;
}
export {thisMonth};