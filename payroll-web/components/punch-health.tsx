'use client';
import {useEffect,useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {requestJson} from '@/lib/client-api';
import {punchHealthAlerts,type PunchHealth} from '@/lib/punch-health';

// A red notice at the top while the office computer or a machine is not delivering punches (lib/punch-health.ts). It can be hidden for 4 hours; it comes back by itself.
const HIDE_MS=4*3600000;
export function PunchHealthAlert({dataset,enabled}:{dataset:string;enabled:boolean}){
 const q=useQuery({queryKey:['punch-health',dataset],queryFn:()=>requestJson<PunchHealth>('/api/biometric?'+new URLSearchParams({dataset,view:'health'})),enabled,refetchInterval:180000,refetchOnWindowFocus:true,retry:false});
 const [hiddenAt,setHiddenAt]=useState(0);
 useEffect(()=>{try{setHiddenAt(Number(sessionStorage.getItem('punch-health-hidden:'+dataset))||0);}catch{/* storage blocked: the notice stays */}},[dataset]);
 const [now,setNow]=useState(()=>new Date());useEffect(()=>{const t=setInterval(()=>setNow(new Date()),60000);return()=>clearInterval(t);},[]);
 const alerts=punchHealthAlerts(q.data,now);
 if(!enabled||!alerts.length||Date.now()-hiddenAt<HIDE_MS)return null;
 const bad=alerts.some(a=>a.level==='bad');
 return <div role="alert" className="no-print" style={{position:'sticky',top:0,zIndex:60,background:bad?'#b42318':'#b54708',color:'#fff',padding:'8px 14px',fontSize:13,lineHeight:1.45,display:'flex',gap:12,alignItems:'flex-start'}}>
  <div style={{flex:1}}><b>Punches may be missing</b>{alerts.map(a=><div key={a.id}>{a.text}</div>)}</div>
  <button type="button" onClick={()=>{const t=Date.now();setHiddenAt(t);try{sessionStorage.setItem('punch-health-hidden:'+dataset,String(t));}catch{/* nothing */}}} style={{background:'transparent',color:'#fff',border:'1px solid #fff',borderRadius:4,padding:'2px 8px',cursor:'pointer'}}>Hide 4 h</button>
 </div>;
}
