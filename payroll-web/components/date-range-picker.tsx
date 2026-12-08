'use client';
import {useState} from 'react';
import {CalendarDays,X} from 'lucide-react';
import {Calendar} from '@/components/ui/calendar';
import {Popover,PopoverContent,PopoverTrigger} from '@/components/ui/popover';
import {RANGE_PRESETS,localISO,monthEnd,monthStart,todayISO} from '@/lib/smart-dates';
import './smart-date.css';

// One calendar for a "from - to" pair: click the first day, then the last day (the same day twice is a single day). Quick periods on the left.
// month: limits the days to that month ("2026-10"); min / max: limit the days; allowEmpty: the pair may be empty ("whole month"), with a Clear button.
const toDate=(iso:string)=>{const [y,m,d]=iso.split('-').map(Number);return new Date(y,m-1,d);};
const ok=(v:string)=>/^\d{4}-\d{2}-\d{2}$/.test(v);
const show=(iso:string)=>ok(iso)?iso.split('-').reverse().join('/'):'';
export function DateRangePicker({from,to,onChange,month,min,max,allowEmpty,emptyText='Choose dates',presets=true,disabled,className,...rest}:{from:string;to:string;onChange:(from:string,to:string)=>void;month?:string;min?:string;max?:string;allowEmpty?:boolean;emptyText?:string;presets?:boolean;disabled?:boolean;className?:string;'aria-label'?:string}){
 const [open,setOpen]=useState(false);const [pending,setPending]=useState<string|null>(null);   // pending: the first day of a range that waits for its last day
 const lo=month?monthStart(month):min,hi=month?monthEnd(month):max;
 const has=ok(from)&&ok(to);const today=todayISO();
 const shownMonth=has?toDate(from):month?toDate(monthStart(month)):new Date();
 const choose=(a:string,b:string)=>{const x=lo&&a<lo?lo:a,y=hi&&b>hi?hi:b;if(x>y)return;onChange(x,y);setPending(null);setOpen(false);};
 const click=(d:Date)=>{const iso=localISO(d);if((lo&&iso<lo)||(hi&&iso>hi))return;
  if(pending===null){setPending(iso);onChange(iso,iso);return;}
  if(iso<pending){setPending(iso);onChange(iso,iso);return;}
  onChange(pending,iso);setPending(null);setOpen(false);};
 const text=has?(from===to?show(from):`${show(from)}  -  ${show(to)}`):allowEmpty?emptyText:'Choose dates';
 return <span className={'sd sd-range '+(className||'')}>
  <Popover open={open} onOpenChange={v=>{setOpen(v);if(!v)setPending(null);}}>
   <PopoverTrigger asChild><button type="button" className="sd-rb" aria-label={rest['aria-label']} disabled={disabled}><CalendarDays size={14}/><span>{text}</span></button></PopoverTrigger>
   <PopoverContent align="start" className="sd-pop w-auto p-0">
    <div className="sd-pop-in">
     {presets&&<div className="sd-pop-presets">{RANGE_PRESETS.map(p=>{const r=p.pick(today);return <button key={p.id} type="button" className="sd-t" onClick={()=>choose(r.from,r.to)}>{p.label}</button>;})}
      {month&&<button type="button" className="sd-t" onClick={()=>choose(monthStart(month),monthEnd(month))}>Whole month</button>}
      {allowEmpty&&<button type="button" className="sd-t" onClick={()=>{onChange('','');setPending(null);setOpen(false);}}><X size={11}/> Clear</button>}</div>}
     <Calendar mode="range" numberOfMonths={month?1:2} defaultMonth={shownMonth} selected={has?{from:toDate(from),to:toDate(to)}:undefined} onDayClick={click}
      disabled={[...(lo?[{before:toDate(lo)}]:[]),...(hi?[{after:toDate(hi)}]:[])]}/>
    </div>
    <p className="sd-hint">{pending?'Now click the last day.':'Click the first day, then the last day.'}</p>
   </PopoverContent>
  </Popover></span>;
}
// A from / to pair of day numbers inside one month (Leave Direct Entry, Lay-Off, Biometric Fetch ...) as one calendar of that month; 0 = no day chosen yet.
export function DayRangePicker({month,from,to,onChange,disabled,className}:{month:string;from:number;to:number;onChange:(from:number,to:number)=>void;disabled?:boolean;className?:string}){
 const iso=(d:number)=>d>0?`${month}-${String(d).padStart(2,'0')}`:'';
 return <DateRangePicker month={month} from={iso(from)} to={iso(to)} disabled={disabled} className={className} aria-label="Days" presets={false} emptyText="Choose days" onChange={(a,b)=>onChange(Number(a.slice(8,10)),Number(b.slice(8,10)))}/>;
}
// One control for a "from month - to month" pair: pick the first month and then the last month on a year grid (the year has its own arrows). min / max: the months that may be chosen.
const MONTH_NAMES=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const okMonth=(v:string)=>/^\d{4}-\d{2}$/.test(v);
const showMonth=(v:string)=>okMonth(v)?`${MONTH_NAMES[Number(v.slice(5,7))-1]} ${v.slice(0,4)}`:'';
export function MonthRangePicker({from,to,onChange,min,max,disabled,className,...rest}:{from:string;to:string;onChange:(from:string,to:string)=>void;min?:string;max?:string;disabled?:boolean;className?:string;'aria-label'?:string}){
 const [open,setOpen]=useState(false);const [pending,setPending]=useState<string|null>(null);
 const has=okMonth(from)&&okMonth(to);const now=todayISO().slice(0,7);
 const [year,setYear]=useState(()=>Number((has?from:now).slice(0,4)));
 const allowed=(m:string)=>(!min||m>=min)&&(!max||m<=max);
 const choose=(a:string,b:string)=>{const x=min&&a<min?min:a,y=max&&b>max?max:b;if(x>y)return;onChange(x,y);setPending(null);setOpen(false);};
 const click=(m:string)=>{if(!allowed(m))return;
  if(pending===null||m<pending){setPending(m);onChange(m,m);return;}
  onChange(pending,m);setPending(null);setOpen(false);};
 const fy=(offset:number)=>{const y=Number(now.slice(0,4)),s=Number(now.slice(5,7))>=4?y:y-1;return [`${s+offset}-04`,`${s+offset+1}-03`] as const;};
 const back=(n:number)=>{const d=new Date(Number(now.slice(0,4)),Number(now.slice(5,7))-1-n,1);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;};
 const presets:{label:string;a:string;b:string}[]=[{label:'This month',a:now,b:now},{label:'Last month',a:back(1),b:back(1)},{label:'Last 3 months',a:back(2),b:now},{label:'Last 6 months',a:back(5),b:now},{label:'This FY',a:fy(0)[0],b:fy(0)[1]<=now?fy(0)[1]:now},{label:'Last FY',a:fy(-1)[0],b:fy(-1)[1]}];
 const text=has?(from===to?showMonth(from):`${showMonth(from)}  -  ${showMonth(to)}`):'Choose months';
 return <span className={'sd sd-range '+(className||'')}>
  <Popover open={open} onOpenChange={v=>{setOpen(v);if(!v)setPending(null);}}>
   <PopoverTrigger asChild><button type="button" className="sd-rb" aria-label={rest['aria-label']} disabled={disabled}><CalendarDays size={14}/><span>{text}</span></button></PopoverTrigger>
   <PopoverContent align="start" className="sd-pop w-auto p-0">
    <div className="sd-pop-in">
     <div className="sd-pop-presets">{presets.map(p=><button key={p.label} type="button" className="sd-t" onClick={()=>choose(p.a,p.b)}>{p.label}</button>)}</div>
     <div className="sd-months">
      <div className="sd-year"><button type="button" className="sd-b" aria-label="Previous year" onClick={()=>setYear(y=>y-1)}>&lsaquo;</button><b>{year}</b><button type="button" className="sd-b" aria-label="Next year" onClick={()=>setYear(y=>y+1)}>&rsaquo;</button></div>
      <div className="sd-mgrid">{MONTH_NAMES.map((name,i)=>{const m=`${year}-${String(i+1).padStart(2,'0')}`;const inside=has&&m>=from&&m<=to;return <button key={m} type="button" disabled={!allowed(m)} className={'sd-m'+(inside?' is-in':'')+(has&&(m===from||m===to)?' is-end':'')} onClick={()=>click(m)}>{name}</button>;})}</div>
     </div>
    </div>
    <p className="sd-hint">{pending?'Now click the last month.':'Click the first month, then the last month.'}</p>
   </PopoverContent>
  </Popover></span>;
}