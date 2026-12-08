'use client';
import {useSyncExternalStore} from 'react';
import {Moon,Sun} from 'lucide-react';

// Top bar: light / dark. The choice is kept in this browser (localStorage 'pw-theme'); app/layout.tsx applies it before the first paint. Printed pages are always light (app/theme.css).
// The button follows the <html data-theme> attribute, so the page and the button never disagree.
export const THEME_KEY='pw-theme';
const subscribe=(onChange:()=>void)=>{const o=new MutationObserver(onChange);o.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});return()=>o.disconnect();};
export function ThemeToggle(){
 const dark=useSyncExternalStore(subscribe,()=>document.documentElement.dataset.theme==='dark',()=>false);
 function flip(){
  const next=dark?'light':'dark';document.documentElement.dataset.theme=next;
  try{localStorage.setItem(THEME_KEY,next);}catch{/* the choice is only not remembered */}
 }
 return <button type="button" className="icon-btn no-print" aria-label={dark?'Switch to light mode':'Switch to dark mode'} title={dark?'Light mode':'Dark mode'} onClick={flip}>{dark?<Sun size={14}/>:<Moon size={14}/>}</button>;
}
