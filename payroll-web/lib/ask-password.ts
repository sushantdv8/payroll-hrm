// The password box of the confirmation of big changes (lib/confirm.ts, the sign-in layer): a small dialog built by hand so that any request function can ask for the password without a React tree.
// Resolves with the password, or null when it is cancelled.
export function askPassword(message:string):Promise<string|null>{
 if(typeof document==='undefined')return Promise.resolve(null);
 return new Promise(resolve=>{
  const overlay=document.createElement('div');overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');
  overlay.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;z-index:2147483000;font:14px system-ui,Arial,sans-serif';
  const box=document.createElement('form');box.style.cssText='background:#fff;color:#111;border-radius:8px;padding:20px 22px;width:min(380px,92vw);box-shadow:0 10px 40px rgba(0,0,0,.35);display:grid;gap:12px';
  const title=document.createElement('b');title.textContent='Password needed';title.style.fontSize='16px';
  const text=document.createElement('div');text.textContent=message;
  const input=document.createElement('input');input.type='password';input.autocomplete='current-password';input.setAttribute('aria-label','Your password');input.style.cssText='padding:8px 10px;border:1px solid #8a96a3;border-radius:4px;font-size:15px';
  const row=document.createElement('div');row.style.cssText='display:flex;gap:8px;justify-content:flex-end';
  const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Cancel';
  const ok=document.createElement('button');ok.type='submit';ok.textContent='Confirm';
  for(const b of [cancel,ok])b.style.cssText='padding:7px 16px;border-radius:4px;border:1px solid #6b7785;background:#f2f5f8;cursor:pointer;font-size:14px';
  ok.style.background='#0a64d6';ok.style.color='#fff';ok.style.borderColor='#0a64d6';
  const done=(value:string|null)=>{overlay.remove();document.removeEventListener('keydown',onKey,true);resolve(value);};
  const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();done(null);}};
  document.addEventListener('keydown',onKey,true);
  cancel.onclick=()=>done(null);box.onsubmit=e=>{e.preventDefault();done(input.value||null);};
  for(const el of [cancel,ok])row.appendChild(el);for(const el of [title,text,input,row])box.appendChild(el);overlay.appendChild(box);document.body.appendChild(overlay);input.focus();
 });
}