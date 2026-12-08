'use client';
import './time-office.css';
import './lay-off.css';
import './letters.css';
import {useEffect,useMemo,useRef,useState,type CSSProperties,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {toast} from 'sonner';
import type {Employee} from '@/lib/payroll';
import {logEvent} from '@/lib/activity-client';
import {sortEmployees} from './employee-pick';
import {LETTERS,applyEdits,toDocx,type Block,type Extra,type LetterKind,type Run} from '@/lib/letters';
import {HindiBox} from './hindi-box';
import {topChoice} from '@/lib/hindi-translit';

// boxes that stay as typed even in Hindi typing: numbers, e-mail, phone, the English heading
const NO_HINDI=new Set(['mobile','phone','email','company','unit','ctc','basic','hra','conv','probation','date','reportDate']);
const toHindi=(text:string)=>text.replace(/[A-Za-z]+/g,w=>topChoice(w));

const ROMAN=['i','ii','iii','iv','v','vi','vii','viii','ix','x','xi','xii','xiii','xiv','xv','xvi','xvii','xviii','xix','xx'];
const FONT={arial:'Arial,Helvetica,sans-serif',mangal:"Mangal,'Noto Sans Devanagari','Nirmala UI',serif",times:"'Times New Roman',Times,serif"};
const pt=(twips:number)=>`${twips/20}pt`;
function runs(list:Run[],key:string):ReactNode{return list.map((r,i)=>r.br?<br key={key+i}/>:r.tab?null:<span key={key+i} style={{fontWeight:r.b?700:400,textDecoration:r.u?'underline':undefined}}>{r.t}</span>);}

// One letter as it is printed: the blocks with the fonts, sizes and spacing of the Word format.
function Letter({blocks,print}:{blocks:Block[];print?:boolean}){
 let n=0;
 return <div className={'lt-paper'+(print?' is-print':'')}>{blocks.map((b,i)=>{
  if(b.type==='table')return <div key={i} className="lt-table" style={{fontFamily:FONT[b.font],fontSize:'11pt',lineHeight:1.5}}><div>{runs(b.left,'l'+i)}</div><div style={{textAlign:'right'}}>{runs(b.right,'r'+i)}</div></div>;
  const style:CSSProperties={fontFamily:FONT[b.font],fontSize:`${(b.sz||22)/2}pt`,lineHeight:Math.max((b.line??276)/240,b.font==='mangal'?1.45:0),marginTop:pt(b.before??0),marginBottom:pt(b.after??200),textAlign:b.align==='both'?'justify':b.align,textIndent:b.first?pt(b.first):undefined,marginLeft:b.left?pt(b.left):undefined,borderBottom:b.ruleBottom?'1.5pt solid #1a1a1a':undefined,breakInside:'avoid-page'};
  if(b.list){n++;return <div key={i} style={{...style,display:'flex',paddingLeft:'18pt'}}><span style={{width:'18pt',flex:'none',textAlign:'right',paddingRight:'4pt'}}>{ROMAN[n-1]}.</span><div style={{flex:1}}>{runs(b.runs,'p'+i)}</div></div>;}
  if(b.tabRight){const at=b.runs.findIndex(r=>r.tab);return <div key={i} style={{...style,display:'flex',justifyContent:'space-between'}}><span>{runs(b.runs.slice(0,at),'a'+i)}</span><span>{runs(b.runs.slice(at+1),'b'+i)}</span></div>;}
  return <div key={i} style={style}>{b.runs.length?runs(b.runs,'p'+i):' '}</div>;})}</div>;
}

export function Letters({employees}:{employees:Employee[]}){
 const [kind,setKind]=useState<LetterKind>('warning');
 const [values,setValues]=useState<Record<LetterKind,Record<string,string>>>(()=>({warning:LETTERS.warning.initial(),offer:LETTERS.offer.initial()}));
 const [over,setOver]=useState<Record<LetterKind,Record<string,string>>>({warning:{},offer:{}});
 const [removed,setRemoved]=useState<Record<LetterKind,string[]>>({warning:[],offer:[]});const [extras,setExtras]=useState<Record<LetterKind,Extra[]>>({warning:[],offer:[]});
 const [printing,setPrinting]=useState(false);const [pick,setPick]=useState('');
 // the Warning Letter is in Hindi: its boxes start in Hindi typing; the Offer Letter starts in English
 const [hindi,setHindi]=useState<Record<LetterKind,boolean>>({warning:true,offer:false});
 // the preview is scaled down to fit its pane (never up)
 const pane=useRef<HTMLDivElement>(null);const [paneW,setPaneW]=useState(0);
 useEffect(()=>{const el=pane.current;if(!el)return;const m=()=>setPaneW(el.clientWidth);m();const ro=new ResizeObserver(m);ro.observe(el);return()=>ro.disconnect();},[]);
 const def=LETTERS[kind],v=values[kind];
 const parts=useMemo(()=>def.parts(v),[def,v]);
 const texts=useMemo(()=>Object.fromEntries(parts.map(p=>[p.id,over[kind][p.id]??p.text])),[parts,over,kind]);
 const blocks=useMemo(()=>applyEdits(def.blocks(v,texts),removed[kind],extras[kind]),[def,v,texts,removed,extras,kind]);
 const set=(k:string,val:string)=>setValues(s=>({...s,[kind]:{...s[kind],[k]:val}}));
 const people=useMemo(()=>sortEmployees(employees,'paycode'),[employees]);
 function fromEmployee(label:string){setPick(label);const e=people.find(x=>`${x.paycode} · ${x.name}`===label);if(!e)return;
  // in Hindi typing the employee's English name / address are turned into Hindi (best guess: check the spelling)
  const cv=(t:string)=>hindi[kind]?toHindi(t):t;const address=cv((e.localAddress||e.permanentAddress||'').trim());
  setValues(s=>({...s,[kind]:{...s[kind],name:cv(e.name),...(kind==='warning'?{father:cv(e.fatherName||''),mobile:e.phone||'',address}:{phone:e.phone||'',email:e.email||'',address,designation:cv(e.designation||s.offer.designation),title:e.sex?.toLowerCase().startsWith('f')?'Ms':'Mr'})}}));}
 async function download(){
  const name=(v.name||'').trim().replace(/[^\wऀ-ॿ]+/g,'_').replace(/^_|_$/g,'');
  const file=`${def.file}${name?'_'+name:''}.docx`;
  try{const bytes=toDocx(kind,blocks);const url=URL.createObjectURL(new Blob([bytes.buffer as ArrayBuffer],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}));
   const a=document.createElement('a');a.href=url;a.download=file;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),4000);logEvent('export',file);toast.success('Word file downloaded.');}
  catch(e){toast.error((e as Error).message||'Could not make the Word file.');}
 }
 function print(){setPrinting(true);logEvent('print',def.title);const done=()=>{setPrinting(false);window.removeEventListener('afterprint',done);};window.addEventListener('afterprint',done);setTimeout(()=>window.print(),150);}
 const pg=def.page;
 return <section className="lo-page lt-page">
  <div className="lo-head"><h1>Letters</h1>
   <div className="lo-tabs">{(Object.keys(LETTERS) as LetterKind[]).map(k=><button key={k} type="button" className={'to-btn'+(kind===k?' is-primary':'')} onClick={()=>setKind(k)}>{LETTERS[k].title}</button>)}</div></div>
  <div className="lt-lang" role="group" aria-label="Typing language"><b>Typing language</b>
   <button type="button" className={'to-btn'+(!hindi[kind]?' is-primary':'')} onClick={()=>setHindi(h=>({...h,[kind]:false}))}>English</button>
   <button type="button" className={'to-btn'+(hindi[kind]?' is-primary':'')} onClick={()=>setHindi(h=>({...h,[kind]:true}))}>हिंदी (Hindi)</button>
   <span className="subtle">{hindi[kind]?'Type in English letters (ram kumar); each finished word turns into Hindi, other spellings are shown below the box. Esc keeps the English word.':'Typing as it is.'}</span></div>
  <p className="to-note">Type the details, check the letter on the right, then print it or download it as a Word file (same format as the HR team's letter). Nothing is saved: the letter is made from what is on this screen.</p>
  <div className="lt-grid">
   <div className="lt-form">
    <label className="lt-wide">Fill from an employee (optional)<input className="to-input" list="lt-emps" value={pick} placeholder="Type code or name" onChange={e=>fromEmployee(e.target.value)}/></label>
    <datalist id="lt-emps">{people.slice(0,2500).map(e=><option key={e.id} value={`${e.paycode} · ${e.name}`}/>)}</datalist>
    {def.fields.map(f=><label key={f.key} className={f.wide||f.kind==='area'?'lt-wide':''}>{f.label}
     {f.kind==='area'?<HindiBox className="to-input" multiline rows={3} enabled={hindi[kind]&&!NO_HINDI.has(f.key)} value={v[f.key]||''} onChange={x=>set(f.key,x)}/>
      :f.kind==='text'?<HindiBox className="to-input" placeholder={f.hint} enabled={hindi[kind]&&!NO_HINDI.has(f.key)} value={v[f.key]||''} onChange={x=>set(f.key,x)}/>
      :<input className="to-input" type={f.kind==='date'?'date':'text'} inputMode={f.kind==='number'?'numeric':undefined} placeholder={f.hint} value={v[f.key]||''} onChange={e=>set(f.key,f.kind==='number'?e.target.value.replace(/[^\d]/g,''):e.target.value)}/>}</label>)}
    <div className="lt-wide lt-texts"><b>Letter text</b><p className="to-note">Every line of the letter can be typed or changed here (the boxes above only fill them in the first time). **word** makes a word bold. Add a line below any line, or remove a line.</p>
     {parts.map(p=>{const gone=removed[kind].includes(p.id);const typed=over[kind][p.id]!==undefined;
      const chain=(anchor:string):ReactNode=>extras[kind].filter(x=>x.after===anchor).map(x=><div key={x.id} className="lt-extra"><label className="lt-wide">Added line<HindiBox className="to-input" multiline rows={Math.max(2,Math.ceil(x.text.length/70))} enabled={hindi[kind]} value={x.text} onChange={t=>setExtras(z=>({...z,[kind]:z[kind].map(y=>y.id===x.id?{...y,text:t}:y)}))}/></label>
       <div className="lt-rowbtn"><button type="button" className="to-btn" onClick={()=>setExtras(z=>({...z,[kind]:[...z[kind],{id:'x'+Date.now()+Math.floor(Math.random()*999),after:x.id,text:''}]}))}>+ Add line below</button><button type="button" className="to-btn" onClick={()=>setExtras(z=>({...z,[kind]:z[kind].filter(y=>y.id!==x.id&&y.after!==x.id)}))}>Remove</button></div>{chain(x.id)}</div>);
      return <div key={p.id} className={'lt-part'+(gone?' is-gone':'')}>
       <label className="lt-wide">{p.label}{gone&&' (removed)'}{!gone&&<HindiBox className="to-input" multiline rows={Math.max(2,Math.min(9,Math.ceil(texts[p.id].length/70)+texts[p.id].split('\n').length-1))} enabled={hindi[kind]} value={texts[p.id]} onChange={x=>setOver(s=>({...s,[kind]:{...s[kind],[p.id]:x}}))}/>}</label>
       <div className="lt-rowbtn">{gone?<button type="button" className="to-btn" onClick={()=>setRemoved(z=>({...z,[kind]:z[kind].filter(x=>x!==p.id)}))}>Put back</button>:<>
        <button type="button" className="to-btn" onClick={()=>setExtras(z=>({...z,[kind]:[...z[kind],{id:'x'+Date.now()+Math.floor(Math.random()*999),after:p.id,text:''}]}))}>+ Add line below</button>
        <button type="button" className="to-btn" onClick={()=>setRemoved(z=>({...z,[kind]:[...z[kind],p.id]}))}>Remove</button>
        {typed&&<button type="button" className="to-btn" title="Take the text from the boxes above again" onClick={()=>setOver(s=>{const n={...s[kind]};delete n[p.id];return {...s,[kind]:n};})}>Reset</button>}</>}</div>{chain(p.id)}</div>;})}
     <button type="button" className="to-btn" onClick={()=>{setOver(s=>({...s,[kind]:{}}));setRemoved(z=>({...z,[kind]:[]}));setExtras(z=>({...z,[kind]:[]}));}}>Reset the whole text</button></div>
    <div className="lt-actions lt-wide"><button type="button" className="to-btn is-primary" onClick={print}>Print</button><button type="button" className="to-btn" onClick={()=>void download()}>Download Word (.docx)</button>
     <button type="button" className="to-btn" onClick={()=>{setValues(s=>({...s,[kind]:def.initial()}));setOver(s=>({...s,[kind]:{}}));setRemoved(z=>({...z,[kind]:[]}));setExtras(z=>({...z,[kind]:[]}));setPick('');}}>New letter</button></div>
   </div>
   <div className="lt-preview" ref={pane}><div className="lt-scale" style={{zoom:paneW?Math.min(1,(paneW-28)/(pg.w/20*96/72)):.8,width:pt(pg.w),padding:`${pt(pg.top)} ${pt(pg.right)} ${pt(pg.bottom)} ${pt(pg.left)}`,minHeight:pt(pg.h)}}><Letter blocks={blocks}/></div></div>
  </div>
  {printing&&createPortal(<div className="lt-print-root"><style>{`@page{size:${pt(pg.w)} ${pt(pg.h)};margin:${pt(pg.top)} ${pt(pg.right)} ${pt(pg.bottom)} ${pt(pg.left)}}`}</style><Letter blocks={blocks} print/></div>,document.body)}
 </section>;
}
