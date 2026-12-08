// A report asks the automatic punch update (the headless Time Office the app mounts once, components/time-office.tsx) to work the newest machine punches
// into the attendance FIRST, so a Daily / Multi Punch / attendance report is never older than the punches that have arrived.
// Nothing listens (no login with the right, no browser time office yet): the report simply goes on after at most a few seconds.
export const PUNCH_REFRESH_EVENT='payroll:punch-refresh';
export type PunchRefreshDetail={dataset:string;promises:Promise<void>[]};

export async function requestPunchRefresh(dataset:string,maxMs=60000):Promise<void>{
 if(typeof window==='undefined')return;
 const detail:PunchRefreshDetail={dataset,promises:[]};
 window.dispatchEvent(new CustomEvent(PUNCH_REFRESH_EVENT,{detail}));
 if(!detail.promises.length)return;
 await Promise.race([Promise.allSettled(detail.promises),new Promise(done=>setTimeout(done,maxMs))]);
}
