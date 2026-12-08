'use client';
import {searchMatch} from '@/lib/smart-search';
import {useMemo,useState} from 'react';
import {BarChart3,ChevronDown,ChevronRight,ClipboardList,DatabaseZap,FileText,Flag,LogOut,Menu as MenuIcon,Search,Settings2,X} from 'lucide-react';
import {menu,groupOf,findItem,type MenuItem} from '@/lib/menu';
import './app-sidebar.css';
import type {HrIdentity} from '@/lib/hrm';
import {itemAllowed} from '@/lib/access';

const icons:Record<string,typeof ClipboardList>={master:DatabaseZap,transaction:ClipboardList,reports:FileText,specific:BarChart3,utilities:Settings2};

function matches(item:MenuItem,q:string):boolean{return searchMatch(q,item.label)||!!item.children?.some(c=>matches(c,q));}

export function AppSidebar({active,onSelect,signOutHref,identity,favorites=[],onToggleFavorite}:{active:string;onSelect:(id:string)=>void;signOutHref:string;identity?:HrIdentity;favorites?:string[];onToggleFavorite?:(id:string)=>void}){
 // Every group starts closed while the opening screen is a hidden one (the HR Dashboard has no menu entry, so its group must not open by itself).
 const [open,setOpen]=useState<Set<string>>(()=>{if(findItem(active)?.hidden)return new Set<string>();const g=groupOf(active);const parent=active.split('/').slice(0,2).join('/');return new Set([g?.id||'master',parent]);});
 const [search,setSearch]=useState('');const [mobileOpen,setMobileOpen]=useState(false);
 const q=search.trim().toLowerCase();
 // A menu or sub-menu the login has no right for is not shown at all - and until the login is known nothing is shown (never the whole menu).
 const allowed=(i:MenuItem)=>!!identity&&itemAllowed(identity,i);
 const groups=useMemo(()=>menu.map(g=>({...g,items:g.items.filter(i=>!i.hidden&&(!q||matches(i,q))&&allowed(i))})).filter(g=>g.items.length),[q,identity]);
 // the main groups work as an accordion: opening one closes the others; sub-menus inside a group open and close on their own
 function toggle(id:string){setOpen(prev=>{const isGroup=menu.some(g=>g.id===id);const next=new Set(prev);
  if(next.has(id)){next.delete(id);return next;}
  if(isGroup)for(const g of menu)if(g.id!==id)for(const k of [...next])if(k===g.id||k.startsWith(g.id+'/'))next.delete(k);
  next.add(id);return next;});}
 function choose(id:string){onSelect(id);setMobileOpen(false);}
 // `first`: the first item shown of its list (a divider before it would hang at the top, because the items before it are hidden).
 function renderItem(item:MenuItem,depth:number,first:boolean){
  const line=item.separatorBefore&&!first?'with-separator':'';
  if(item.children){const expanded=!!q||open.has(item.id);return <li key={item.id} className={line}><button type="button" className={'nav-item nav-parent depth-'+depth} aria-expanded={expanded} onClick={()=>toggle(item.id)}><span>{item.label}</span>{expanded?<ChevronDown size={15}/>:<ChevronRight size={15}/>}</button>{expanded&&<ul className="nav-sub">{item.children.filter(c=>(!q||matches(c,q))&&allowed(c)).map((c,n)=>renderItem(c,depth+1,n===0))}</ul>}</li>;}
  const flagged=favorites.includes(item.id);
  return <li key={item.id} className={line+' nav-leaf'}><button type="button" className={'nav-item depth-'+depth+(active===item.id?' is-active':'')} aria-current={active===item.id?'page':undefined} onClick={()=>choose(item.id)}>{item.label}</button>
   {onToggleFavorite&&<button type="button" className={'nav-flag'+(flagged?' is-flagged':'')} aria-pressed={flagged} aria-label={(flagged?'Remove flag from ':'Flag ')+item.label} title={flagged?'Remove from the flagged menu bar':'Flag: add to the menu bar at the top'} onClick={()=>onToggleFavorite(item.id)}><Flag size={13} fill={flagged?'currentColor':'none'}/></button>}</li>;
 }
 return <>
  <button type="button" className="sidebar-toggle no-print" aria-label={mobileOpen?'Close menu':'Open menu'} onClick={()=>setMobileOpen(v=>!v)}>{mobileOpen?<X size={20}/>:<MenuIcon size={20}/>}<span>Menu</span></button>
  <nav className={'app-sidebar no-print'+(mobileOpen?' is-open':'')} aria-label="Main menu">
   <div className="sidebar-search"><Search size={15}/><input aria-label="Find a menu" placeholder="Find menu…" value={search} onChange={e=>setSearch(e.target.value)}/></div>
   <ul className="nav-groups">{groups.map(g=>{const Icon=icons[g.id]||ClipboardList;const expanded=!!q||open.has(g.id);const hasActive=active.startsWith(g.id+'/');return <li key={g.id} className="nav-group">
    <button type="button" className={'nav-group-title'+(hasActive?' has-active':'')} aria-expanded={expanded} onClick={()=>toggle(g.id)}><Icon size={17}/><span>{g.label}</span>{expanded?<ChevronDown size={16}/>:<ChevronRight size={16}/>}</button>
    {expanded&&<ul className="nav-items">{g.items.map((i,n)=>renderItem(i,0,n===0))}</ul>}</li>;})}
    {!identity&&<li className="nav-note" role="status">Checking your access…</li>}
    {!q||'exit'.includes(q)?<li className="nav-group"><a className="nav-group-title nav-exit" href={signOutHref}><LogOut size={17}/><span>Exit</span></a></li>:null}
   </ul>
  </nav>
  {mobileOpen&&<button type="button" className="sidebar-backdrop no-print" aria-label="Close menu" onClick={()=>setMobileOpen(false)}/>}
 </>;
}
