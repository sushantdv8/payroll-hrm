'use client';
import {searcher,splitSearches,type SearchHay,type SearchText} from '@/lib/smart-search';

// "Enter list" of an employee list: every Enter in the find box adds what was typed (several separated by commas / pasted from Excel) to the list,
// and exactly the employees that fit the list are ticked - nobody else. These helpers keep that the same on every screen.
export const addTerms=(terms:string[],typed:string)=>[...new Set([...terms,...splitSearches(typed).map(s=>s.trim()).filter(Boolean)])];
export function matchTerms<T>(terms:string[],rows:T[],hay:(r:T)=>[SearchHay,Record<string,SearchText>|undefined]):T[]{
 const tests=terms.map(t=>searcher(t));
 return rows.filter(r=>{const [h,f]=hay(r);return tests.some(t=>t(h,f));});
}
// Shown while a search has results: tick exactly the employees that were found, or add them to the ticked ones. (A search also takes the "Checked For All Employee" tick away - see `searchStarts`.)
export function FoundActions({found,onOnly,onAdd}:{found:number;onOnly:()=>void;onAdd:()=>void}){
 if(!found)return null;
 const style={border:'1px solid #1f6f8b',borderRadius:4,background:'#fff',color:'#1f6f8b',cursor:'pointer',padding:'0 8px',marginLeft:6,fontSize:'.8rem'} as const;
 return <span className="found-actions"><button type="button" style={{...style,background:'#1f6f8b',color:'#fff'}} title="Tick exactly the employees found by the search; everybody else is un-ticked" onClick={onOnly}>Select only the {found} found</button><button type="button" style={style} title="Keep the employees already ticked and tick the ones found too" onClick={onAdd}>+ Add the {found} found</button></span>;
}
export function TickChips({terms,found,onRemove,onClear}:{terms:string[];found:number;onRemove:(t:string)=>void;onClear:()=>void}){
 if(!terms.length)return null;
 return <div className="tick-chips" style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:4,margin:'3px 0',fontSize:'.8rem'}}>
  <b>Listed ({found} found):</b>
  {terms.map(t=><span key={t} style={{border:'1px solid #9ab',borderRadius:10,background:'#f3f7fb',padding:'0 6px'}}>{t} <button type="button" aria-label={'Remove '+t} onClick={()=>onRemove(t)} style={{border:0,background:'none',cursor:'pointer',padding:0}}>×</button></span>)}
  <button type="button" onClick={onClear} style={{border:'1px solid #9ab',borderRadius:4,background:'#fff',cursor:'pointer',padding:'0 6px'}}>Clear list</button>
 </div>;
}
