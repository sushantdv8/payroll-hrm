// Tells the activity log what the signed-in login did in the browser (a screen opened, a report generated, printed or exported, something searched, a record looked at, a button pressed).
// Fire and forget: the log never slows or stops the work.
import {activeRules} from './rules';
export type ClientEvent='open'|'print'|'export'|'generate'|'search'|'view'|'click';
export type EventDetail=Record<string,string|number|boolean|null>;
let current={screen:'',dataset:''};
export const setActivityScreen=(screen:string,dataset:string)=>{current={screen,dataset};};

// The login's location, when the company setting is on and the browser (its own permission question) allows it. Asked again every five minutes;
// a refusal, a timeout or a browser without it just leaves the location out - the IP address is always written by the server.
let geo:{lat:number;lon:number;acc:number}|null=null,geoAsked=0;
const FIVE_MINUTES=5*60*1000;
function refreshLocation(){
 try{
  if(typeof navigator==='undefined'||!navigator.geolocation||!activeRules().activityLocation||Date.now()-geoAsked<FIVE_MINUTES)return;
  geoAsked=Date.now();
  navigator.geolocation.getCurrentPosition(p=>{geo={lat:p.coords.latitude,lon:p.coords.longitude,acc:p.coords.accuracy};},()=>{geo=null;},{enableHighAccuracy:true,maximumAge:FIVE_MINUTES,timeout:15000});
 }catch{}
}

export function logEvent(event:ClientEvent,summary='',screen=current.screen,dataset=current.dataset,detail?:EventDetail){
 try{
  refreshLocation();
  const place=activeRules().activityLocation&&geo?{geo}:{};
  void fetch('/api/activity',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({event,screen,summary:summary.slice(0,200),dataset,...(detail&&Object.keys(detail).length?{detail:clip(detail)}:{}),...place})}).catch(()=>{});
 }catch{}
}
// at most 20 plain values of at most 300 characters each
function clip(d:EventDetail):EventDetail{const o:EventDetail={};for(const [k,v] of Object.entries(d).slice(0,20))o[k.slice(0,40)]=typeof v==='string'?v.slice(0,300):v;return o;}
