'use client';
import {useLayoutEffect,useRef,useState,type KeyboardEvent} from 'react';
import {learnChoice,suggest,topChoice} from '@/lib/hindi-translit';

// A text box (or text area) that turns English letters into Hindi while typing: a finished word (space, Enter, punctuation) becomes its best Hindi
// spelling, and the spellings of the word being typed are shown below the box (arrow keys + space, or a click, pick another one; Esc keeps the English word).
type Props={value:string;onChange:(v:string)=>void;enabled:boolean;multiline?:boolean;rows?:number;className?:string;placeholder?:string;title?:string};
const LATIN=/[A-Za-z]+$/;
export function HindiBox({value,onChange,enabled,multiline,rows,className,placeholder,title}:Props){
 const ref=useRef<HTMLInputElement&HTMLTextAreaElement>(null);const caretTo=useRef<number|null>(null);const hold=useRef(false);
 const [caret,setCaret]=useState(0);const [sel,setSel]=useState(0);const [focus,setFocus]=useState(false);
 useLayoutEffect(()=>{if(caretTo.current!==null&&ref.current){const c=caretTo.current;caretTo.current=null;ref.current.setSelectionRange(c,c);setCaret(c);}});
 const token=enabled&&focus?LATIN.exec(value.slice(0,caret)):null;const start=token?token.index:0;
 const options=token&&!hold.current?suggest(token[0]):[];
 function change(next:string,at:number){
  if(enabled&&at>0){const typed=next[at-1];
   if(typed&&!/[A-Za-z]/.test(typed)){const before=next.slice(0,at-1);const m=LATIN.exec(before);
    if(m){if(hold.current)hold.current=false;else{const dev=topChoice(m[0]);next=before.slice(0,m.index)+dev+typed+next.slice(at);at=m.index+dev.length+1;caretTo.current=at;}}}}
  setSel(0);onChange(next);setCaret(at);}
 function pickOption(i:number,tail:string){if(!token)return;const w=options[i];if(i>0||w!==options[0])learnChoice(token[0],w);
  const next=value.slice(0,start)+w+tail+value.slice(caret);const at=start+w.length+tail.length;caretTo.current=at;hold.current=false;setSel(0);onChange(next);setCaret(at);}
 function key(e:KeyboardEvent){
  if(!options.length)return;
  if(e.key==='ArrowDown'){e.preventDefault();setSel(s=>Math.min(options.length-1,s+1));}
  else if(e.key==='ArrowUp'){e.preventDefault();setSel(s=>Math.max(0,s-1));}
  else if(sel>0&&(e.key===' '||e.key==='Tab'||(e.key==='Enter'&&!multiline))){e.preventDefault();pickOption(sel,e.key===' '?' ':e.key==='Enter'&&multiline?'\n':'');}
  else if(e.key==='Escape'){hold.current=true;setSel(0);setCaret(c=>c);}}
 const common={ref:ref as never,className,placeholder,title,value,onFocus:()=>setFocus(true),onBlur:()=>setFocus(false),onKeyDown:key,onClick:()=>setCaret(ref.current?.selectionStart??0),onKeyUp:()=>setCaret(ref.current?.selectionStart??0)};
 return <>{multiline
  ?<textarea {...common} rows={rows} onChange={e=>change(e.target.value,e.target.selectionStart??e.target.value.length)}/>
  :<input {...common} type="text" onChange={e=>change(e.target.value,e.target.selectionStart??e.target.value.length)}/>}
  {options.length>0&&<div className="hb-sug" role="listbox" aria-label="Hindi spellings">{options.map((o,i)=><button type="button" role="option" aria-selected={i===sel} key={o+i} className={i===sel?'is-on':''} onMouseDown={e=>{e.preventDefault();pickOption(i,'');}}>{o}</button>)}<span className="hb-help">↑↓ choose · Space picks · Esc keeps English</span></div>}</>;
}
