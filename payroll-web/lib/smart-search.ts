// One search for every search box of the app: all the words must be found (in any order, anywhere in the row),
// "quoted words" are found together, -word leaves out the rows that have it, a|b finds either, and field:word
// looks only in that field (name:ram dept:stitching). Capitals, accents and extra spaces do not matter.
export type SearchText=string|number|null|undefined;
export type SearchHay=SearchText|SearchText[];
type Clause={any:string[];not:boolean;field?:string};

export const SEARCH_HINT='Search: several words (all must match) · "exact words" · -leave out · a|b either · field:word (e.g. name:ram dept:stitching) · comma, Enter or paste from Excel = many searches (type 101, press Enter, type 102, press Enter ...)';

export const fold=(v:SearchText)=>String(v??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/\s+/g,' ').trim();

function clausesOf(query:string):Clause[]{
 const out:Clause[]=[];const re=/(-|!)?(?:([a-z_][a-z0-9_]*):)?(?:"([^"]*)"|(\S+))/gi;let m:RegExpExecArray|null;
 const text=query.normalize('NFD').replace(/[̀-ͯ]/g,'');
 while((m=re.exec(text))){
  const raw=m[3]!==undefined?m[3]:m[4];if(raw===undefined)continue;
  const any=(m[3]!==undefined?[raw]:raw.split('|')).map(s=>fold(s)).filter(Boolean);if(!any.length)continue;
  out.push({any,not:!!m[1],field:m[2]?m[2].toLowerCase():undefined});}
 return out;
}

// Several searches in one box: separate them with a comma, semicolon, new line or tab (a column or row copied from Excel) - a row that fits ANY of them is found
// (101, 102, 103 or "ram kumar, sita devi"). A comma between digits (1,500) stays part of the number; text inside "quotes" is never split.
export function splitSearches(query:string):string[]{
 const out:string[]=[];let cur='',quoted=false;
 for(let i=0;i<query.length;i++){const ch=query[i];
  if(ch==='"')quoted=!quoted;
  if(!quoted&&(ch===';'||ch==='\n'||ch==='\r'||ch==='\t'||(ch===','&&!(/\d/.test(query[i-1]||'')&&/\d/.test(query[i+1]||''))))){if(cur.trim())out.push(cur);cur='';}
  else cur+=ch;}
 if(cur.trim())out.push(cur);
 return out;
}
const hasSeparators=(q:string)=>/[,;\n\r\t]/.test(q);

// search(query) -> test(hay, fields?): hay = the text (or the cells) of the row, fields = named parts for field:word
export function searcher(query:string){
 const groups=(hasSeparators(query||'')?splitSearches(query):[query||'']).map(clausesOf).filter(g=>g.length);
 if(!groups.length)return (_hay:SearchHay,_fields?:Record<string,SearchText>)=>true;
 return (hay:SearchHay,fields?:Record<string,SearchText>)=>{
  const all=fold(Array.isArray(hay)?hay.map(v=>fold(v)).join(' '):hay);
  const named=fields?Object.fromEntries(Object.entries(fields).map(([k,v])=>[k.toLowerCase(),fold(v)])):undefined;
  return groups.some(clauses=>{
   for(const c of clauses){
    // a field name this row does not have is just part of the typed words (e.g. a time like 09:30)
    const scope=c.field&&named&&c.field in named?named[c.field]:c.field?null:all;
    const text=scope??all;const terms=scope===null?c.any.map(a=>c.field+':'+a):c.any;
    const hit=terms.some(t=>text.includes(t));
    if(c.not?hit:!hit)return false;}
   return true;});};
}

// Pasting a column / row from Excel into a search box: the new lines and tabs become commas (a one-line box would otherwise glue them into one long AND search).
const SEARCH_BOX=/find|search/i;
export function isSearchBox(el:EventTarget|null):el is HTMLInputElement{
 if(!(el instanceof HTMLInputElement)||!['text','search',''].includes(el.type))return false;
 return SEARCH_BOX.test((el.getAttribute('aria-label')||'')+' '+(el.placeholder||'')+' '+el.className);
}
// Enter in a search box that does nothing else with Enter adds a comma and waits for the next search: 101 [Enter] 102 [Enter] ram = three searches in one box (a row that fits ANY of them is found).
// A box that has its own Enter (opens the match, finds the next one, adds to a list, sits in a form) says so with data-enter-own or by handling the key itself (preventDefault).
export function installEnterSeparator():()=>void{
 const onKey=(e:KeyboardEvent)=>{
  if(e.key!=='Enter'||e.defaultPrevented||e.isComposing||e.ctrlKey||e.altKey||e.metaKey||e.shiftKey)return;
  const el=e.target;if(!isSearchBox(el)||el.form||el.dataset.enterOwn!==undefined||el.readOnly||el.disabled)return;
  const v=el.value;if(!v.trim()||/[,;]\s*$/.test(v))return;
  e.preventDefault();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')?.set?.call(el,v.replace(/\s+$/,'')+', ');
  el.setSelectionRange(el.value.length,el.value.length);
  el.dispatchEvent(new Event('input',{bubbles:true}));};
 // the bubble phase: the boxes' own handlers (React) have run by then and a key they handled is left alone
 document.addEventListener('keydown',onKey);
 return ()=>document.removeEventListener('keydown',onKey);
}
export function installMultiPaste():()=>void{
 const stopEnter=installEnterSeparator();
 const onPaste=(e:ClipboardEvent)=>{
  const el=e.target;if(!isSearchBox(el))return;
  const text=e.clipboardData?.getData('text/plain')||'';if(!/[\n\r\t]/.test(text.trim()))return;
  const joined=text.split(/[\r\n\t]+/).map(s=>s.trim()).filter(Boolean).join(', ');
  e.preventDefault();
  const a=el.selectionStart??el.value.length,b=el.selectionEnd??el.value.length;
  const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')?.set;
  set?.call(el,el.value.slice(0,a)+joined+el.value.slice(b));
  el.setSelectionRange(a+joined.length,a+joined.length);
  el.dispatchEvent(new Event('input',{bubbles:true}));};
 document.addEventListener('paste',onPaste,true);
 return ()=>{document.removeEventListener('paste',onPaste,true);stopEnter();};
}
export const searchMatch=(query:string,hay:SearchHay,fields?:Record<string,SearchText>)=>searcher(query)(hay,fields);
// the fields of an employee for field:word
export const employeeFields=(e:{name?:string;paycode?:string;cardNo?:string;department?:string;location?:string;designation?:string;category?:string}):Record<string,SearchText>=>({name:e.name,code:e.paycode,paycode:e.paycode,card:e.cardNo,cardno:e.cardNo,dept:e.department,department:e.department,loc:e.location,location:e.location,desig:e.designation,designation:e.designation,cat:e.category,category:e.category});
