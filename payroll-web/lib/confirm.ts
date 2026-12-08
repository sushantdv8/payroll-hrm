import {headers} from 'next/headers';
import {env} from 'cloudflare:workers';
import {RequestError} from './server-store';

// Password confirmation for big changes (HR requirement: "a password whenever a user makes a big change"). Switched on by PAYROLL_CONFIRM_PASSWORD=1 (then the sign-in layer must be there too):
// the browser sends the password of the signed-in login with the request (header X-Confirm-Password), the sign-in layer checks it and tells the application with X-Payroll-Confirmed: 1 -
// the application never sees the password. Without it a big change is answered 428 and the browser asks for the password and sends the request again. Reading never needs it.
export async function requireConfirm(what:string){
 if(env.PAYROLL_CONFIRM_PASSWORD!=='1')return;
 if((await headers()).get('x-payroll-confirmed')==='1')return;
 throw new RequestError(`Enter your password to ${what}.`,428);
}