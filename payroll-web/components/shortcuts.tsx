'use client';
import {Flag,X} from 'lucide-react';
import {findItem,groupOf} from '@/lib/menu';
import {itemAllowed} from '@/lib/access';
import type {HrIdentity} from '@/lib/hrm';
import './shortcuts.css';

// The horizontal menu bar of the flagged sub-menus (like the pinned menu of a seller account): one tab per flagged screen, opens with one click.
// The flags belong to the login (saved on the server, /api/menu-favorites), not to the browser.
export function FavoritesBar({ids,active,identity,onOpen,onUnflag}:{ids:string[];active:string;identity:HrIdentity;onOpen:(id:string)=>void;onUnflag:(id:string)=>void}){
 const items=ids.map(id=>({id,item:findItem(id)})).filter((s):s is {id:string;item:NonNullable<ReturnType<typeof findItem>>}=>!!s.item&&!s.item.children&&itemAllowed(identity,s.item));
 if(!items.length)return null;
 return <nav className="fav-bar no-print" aria-label="Flagged menus"><span className="fav-title"><Flag size={13} fill="currentColor"/>Flagged</span><ul>{items.map(({id,item})=><li key={id} className={id===active?'is-active':''}>
  <button type="button" className="fav-open" onClick={()=>onOpen(id)} aria-current={id===active?'page':undefined} title={(groupOf(id)?.label||'')+' › '+item.label}>{item.label}</button>
  <button type="button" className="fav-remove" aria-label={'Remove flag from '+item.label} title="Remove flag" onClick={()=>onUnflag(id)}><X size={12}/></button></li>)}</ul></nav>;
}
