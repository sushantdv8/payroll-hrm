// The activity log's kinds and rows (shared by the server and the Activity Log screen).
// 'request': the technical trail of one change request (what was sent, the answer, how long it took); 'search', 'view' and 'click' are what the browser reports about the work on a screen.
export type ActivityKind='login'|'logout'|'login-failed'|'open'|'add'|'edit'|'delete'|'print'|'export'|'import'|'generate'|'user'|'denied'|'search'|'view'|'click'|'request'|'other';
export const activityKinds:ActivityKind[]=['login','logout','login-failed','open','add','edit','delete','print','export','import','generate','search','view','click','request','user','denied','other'];
export const kindLabel:Record<ActivityKind,string>={login:'Sign in',logout:'Sign out','login-failed':'Sign-in failed',open:'Opened screen',add:'Added',edit:'Changed',delete:'Deleted',print:'Printed',export:'Exported',import:'Imported',generate:'Generated report',search:'Searched',view:'Looked at a record',click:'Pressed a button',request:'Request (technical)',user:'Users & roles',denied:'Access denied',other:'Other'};
export type ActivityInput={kind:ActivityKind;screen?:string;summary:string;dataset?:string;detail?:unknown;ok?:boolean};
// ts: the time as an ISO string (UTC); name: the full name of the login that did it.
// req: id of the request in the browser (links the rows and the field changes of one action); sid: id of the browser tab (links everything one sitting did); ua: the browser; method/path/status/ms: the request.
export type ActivityRow={id:string;ts:string;actor:string;name?:string;role:string;dataset:string;kind:ActivityKind;screen:string;summary:string;detail:string;ok:boolean;ip:string;geo:string;req?:string;sid?:string;ua?:string;method?:string;path?:string;status?:number;ms?:number;changes?:number};
// One record changed by a request: which table, which record, what it was before and after (field by field).
export type FieldChange={p:string;b?:unknown;a?:unknown};
export type ChangeRow={id:string;ts:string;actor:string;role:string;dataset:string;req:string;sid:string;tbl:string;op:'add'|'edit'|'delete'|'restore';emp:string;period:string;rec_key:string;label:string;fields:FieldChange[];total:number;snapshot?:Record<string,unknown>;ip:string};
export const tableLabel:Record<string,string>={employees:'Employee',attendance:'Attendance month',salary_snapshots:'Salary',master_records:'Master / setting record',holidays:'Holiday',hr_records:'HR record',hr_users:'Login (user)',hr_settings:'HR settings',backup_settings:'Company settings'};
