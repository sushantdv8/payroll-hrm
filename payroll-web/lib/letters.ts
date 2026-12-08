import {unzipSync,zipSync,strToU8} from 'fflate';
import {LETTER_PACKAGES} from './letter-templates';

// Letters (HR requirement, Oct 2026): the HR team's two formats - the Warning Letter (Hindi, A4) and the Offer Cum Appointment Letter (English, US Letter) - filled from data typed in the software.
// A letter is a list of blocks; the screen (components/letters.tsx) shows them as the preview and prints them, and toDocx() packs them into a copy of the original Word package (styles, numbering, page set-up).
export type LetterKind='warning'|'offer';
export type Run={t?:string;b?:boolean;u?:boolean;br?:boolean;tab?:boolean};
export type Font='arial'|'mangal'|'times';
export type Block=
 |{type:'p';id?:string;runs:Run[];font:Font;align?:'left'|'center'|'right'|'both';sz?:number;after?:number;before?:number;line?:number;first?:number;left?:number;list?:'roman';ruleBottom?:boolean;tabRight?:boolean;keep?:boolean}
 |{type:'table';id?:string;font:Font;left:Run[];right:Run[]};
export type Field={key:string;label:string;kind:'text'|'date'|'area'|'number';hint?:string;wide?:boolean};
export type TextPart={id:string;label:string;text:string};

const pad=(n:number)=>String(n).padStart(2,'0');
export const todayIso=()=>{const d=new Date();return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;};
export const dmy=(iso:string,sep='/')=>/^\d{4}-\d{2}-\d{2}$/.test(iso)?`${iso.slice(8,10)}${sep}${iso.slice(5,7)}${sep}${iso.slice(0,4)}`:iso;
// 22000 -> "Twenty Two Thousand" (Indian grouping: Thousand, Lakh, Crore)
const ONES=['','One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten','Eleven','Twelve','Thirteen','Fourteen','Fifteen','Sixteen','Seventeen','Eighteen','Nineteen'],TENS=['','','Twenty','Thirty','Forty','Fifty','Sixty','Seventy','Eighty','Ninety'];
const below100=(n:number)=>n<20?ONES[n]:TENS[Math.floor(n/10)]+(n%10?' '+ONES[n%10]:'');
const below1000=(n:number)=>(n>=100?ONES[Math.floor(n/100)]+' Hundred'+(n%100?' ':''):'')+(n%100?below100(n%100):'');
export function wordsOf(value:number|string):string{
 const n=Math.floor(Number(String(value).replace(/,/g,'')));if(!Number.isFinite(n)||n<=0)return '';
 const parts:string[]=[];let r=n;
 for(const [size,name] of [[10000000,'Crore'],[100000,'Lakh'],[1000,'Thousand']] as const){const q=Math.floor(r/size);if(q){parts.push(below1000(q)+' '+name);r-=q*size;}}
 if(r)parts.push(below1000(r));return parts.join(' ');
}
// 26000 -> "26,000", 1250000 -> "12,50,000"
export const inr=(v:string|number)=>{const n=Math.round(Number(String(v).replace(/,/g,'')));if(!Number.isFinite(n))return String(v);const s=String(Math.abs(n));const last=s.slice(-3),rest=s.slice(0,-3);return (n<0?'-':'')+(rest?rest.replace(/\B(?=(\d{2})+(?!\d))/g,',')+',':'')+last;};
// **bold** and line breaks of a typed text -> runs
export function rich(text:string,bold=false):Run[]{const out:Run[]=[];let b=bold;(text||'').split('\n').forEach((line,li)=>{if(li)out.push({br:true});line.split('**').forEach((seg,i)=>{if(i)b=!b;if(seg)out.push({t:seg,b});});});return out;}
const fillVars=(v:Record<string,string>)=>({...v,reportDate:dmy(v.reportDate||'','.'),probation:v.probation||'3'});
const fill=(text:string,v:Record<string,string>)=>text.replace(/\{(\w+)\}/g,(m,k)=>k in v?v[k]:m);
const lines=(s:string)=>s.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);

export type LetterDef={kind:LetterKind;title:string;file:string;fields:Field[];initial:()=>Record<string,string>;parts:(v:Record<string,string>)=>TextPart[];blocks:(v:Record<string,string>,t:Record<string,string>)=>Block[];page:{w:number;h:number;top:number;right:number;bottom:number;left:number}};

// ---------- Warning letter (Hindi) ----------
// EVERY line of a letter is a "part": its default is made from the fields above, and it can be typed over, removed, or a new line added after it (see components/letters.tsx). **text** is bold.
const WARN_TEXT:TextPart[]=[
 {id:'p1',label:'Paragraph 1',text:'प्रबंधन के संज्ञान में आया है कि आप कुछ दिनो से बिना किसी पूर्व सूचना या पूर्व स्वीकृति के अपने कार्य से निरंतर अनुपस्थित चल रहे हैं। अत्यंत गंभीर विषय यह है कि आपने अपना कार्यभार (Handover) किसी को नहीं सौंपा है और कंपनी के कई महत्वपूर्ण दस्तावेज तथा सैंपल्स अभी भी आपके पास अनाधिकृत रूप से रखे हुए हैं।'},
 {id:'p2',label:'Paragraph 2',text:"इस संबंध में आपके द्वारा प्रबंधन को आज दिनांक तक न तो मौखिक और न ही लिखित रूप से कोई सूचना दी गई है। आपका यह कृत्य न केवल कार्य के प्रति घोर लापरवाही और अनुशासनहीनता को दर्शाता है, बल्कि कंपनी की संपत्ति को बिना अनुमति अपने पास रखना एक गंभीर दुराचरण और 'विश्वासघात' (Breach of Trust) की श्रेणी में आता है। आपके इस गैर-जिम्मेदाराना रवैये के कारण संस्थान के कार्यों में भारी रुकावट आ रही है और कंपनी को प्रत्यक्ष रूप से आर्थिक नुकसान हो रहा है।"},
 {id:'p3',label:'Paragraph 3',text:'अतः इस पत्र के माध्यम से आपको स्पष्ट रूप से निर्देशित किया जाता है कि पत्र प्राप्ति के 24 घंटे के भीतर व्यक्तिगत रूप से कार्यालय में उपस्थित हों। उपस्थित होकर अपनी इस अनुपस्थिति का स्पष्टीकरण दें और अपने पास रखे गए कंपनी के सभी दस्तावेज़ व सैंपल्स तुरंत संस्थान को वापस कर अपना कार्यभार विधिवत रूप से सौंपें।'},
 {id:'p4',label:'Paragraph 4',text:'यदि आप निर्धारित समय-सीमा के भीतर उपस्थित होकर कार्यभार नहीं सौंपते हैं, तो प्रबंधन इसे अत्यंत गंभीरता से लेगा। ऐसी स्थिति में कंपनी आपके विरुद्ध सख्त अनुशासनात्मक कार्यवाही (जिसमें सेवा समाप्ति शामिल है) करने के लिए स्वतंत्र होगी। भविष्य में इसके जो भी परिणाम होंगे, उसकी पूर्ण जिम्मेदारी केवल और केवल आपकी होगी।'}];
const warning:LetterDef={kind:'warning',title:'Warning Letter (Hindi)',file:'Warning_Letter',page:{w:11909,h:16834,top:1152,right:1152,bottom:1152,left:1152},
 fields:[
  {key:'name',label:'Employee name',kind:'text'},{key:'father',label:'Father\'s name',kind:'text'},
  {key:'address',label:'Address (one line per row)',kind:'area',wide:true},{key:'mobile',label:'Mobile no.',kind:'text'},
  {key:'date',label:'Letter date',kind:'date'},{key:'subject',label:'Subject (विषय)',kind:'area',wide:true},
  {key:'company',label:'Heading',kind:'text'}],
 initial:()=>({name:'',father:'',address:'',mobile:'',date:todayIso(),company:'KISHOR EXPORTS, AGRA',subject:'बिना पूर्व सूचना के अनुपस्थित रहने, कंपनी की संपत्ति वापस न करने तथा घोर अनुशासनहीनता के संबंध में अंतिम चेतावनी।'}),
 parts:v=>[
  {id:'head',label:'Heading',text:v.company||'KISHOR EXPORTS, AGRA'},
  {id:'addr',label:'Address block (first line bold; one line per row)',text:['सेवा में,',`${v.name||''}${v.father?' पुत्र '+v.father:''}`,...lines(v.address||''),v.mobile?'मो० नं०- '+v.mobile:''].filter((x,i)=>i<2||x).join('\n')},
  {id:'dateLine',label:'Date line (right)',text:'**दिनांक- '+dmy(v.date)+'**'},
  {id:'subject',label:'Subject (bold, underlined)',text:'विषयः '+(v.subject||'')},
  {id:'salute',label:'Salutation',text:'**श्री '+(v.name||'')+',**'},
  ...WARN_TEXT,
  {id:'last',label:'Closing line',text:'**इसे अति-महत्वपूर्ण एवं अंतिम चेतावनी समझें।**'},
  {id:'sign',label:'Signature line (right)',text:'**वास्ते मै० किशोर एक्सपोर्ट्स(अधिकृत हस्ताक्षरकर्ता)**'}],
 blocks:(v,t)=>{
  const addr:Run[]=[];lines(t.addr||'').forEach((l,i)=>{if(i)addr.push({br:true});addr.push(...(i===0?[{t:l,b:true}]:rich(l)));});
  return [
   {type:'p',id:'head',font:'arial',align:'center',sz:36,after:80,runs:rich(t.head,true)},
   {type:'p',font:'arial',after:320,ruleBottom:true,runs:[]},
   {type:'table',id:'addr',font:'mangal',left:addr,right:rich(t.dateLine)},
   {type:'p',id:'subject',font:'mangal',after:280,runs:[{t:t.subject,b:true,u:true}]},
   {type:'p',id:'salute',font:'mangal',line:240,runs:rich(t.salute)},
   ...['p1','p2','p3','p4'].map((id):Block=>({type:'p',id,font:'mangal',line:240,first:576,align:'both',runs:rich(t[id])})),
   {type:'p',id:'last',font:'mangal',line:240,after:720,runs:rich(t.last)},
   {type:'p',id:'sign',font:'mangal',line:240,align:'right',runs:[...rich(t.sign),{br:true},{br:true}]}];}};

// ---------- Offer cum appointment letter (English) ----------
const CLAUSES:TextPart[]=[
 {id:'c2',label:'Clause ii',text:'On your having satisfactory completed the probation period specified in para iii below, you may be confirmed.'},
 {id:'c3',label:'Clause iii (probation)',text:'You will be on probation for a period of {probation} month (from the date you report for duty) which may be extended or curtailed at the discretion of the company. After the expiry of the probation period, the Company reserves the right either to confirm you or to extend the period of your probation period. The confirmation at the expiry of the prescribed period of your probation period of probation will not be deemed or presumed unless a letter to this effect has been issued by the company.'},
 {id:'c4',label:'Clause iv',text:'Before joining please understand the fact that the first month of your employment will involve intensive training, during which the Company incurs substantial training and onboarding costs. You are therefore requested not to resign during this period except for compelling reasons.'},
 {id:'c5',label:'Clause v',text:'If you will terminate your employment before one month then company will not be liable to pay you because of company will be expensing on your Trainings.'},
 {id:'c6',label:'Clause vi',text:'Your employment may be terminated by the Company either during the probationary period or the extended period of probation at any time without assigning any reason whatsoever.'},
 {id:'c7',label:'Clause vii',text:'After the 1st month of working in case you wish to resign, you will have to either give 1 month advance notice or to pay 1 month salary and discard your employment. The company can adjust unserved notice from F & F.'},
 {id:'c8',label:'Clause viii',text:'After the probation period or extended probation, Employer can terminate their services by giving 1 month notice as above or by paying the salary of 1 month.'},
 {id:'c9',label:'Clause ix',text:'In the event of your services being terminated for any reason whatsoever or your leaving the services of the company, you will be obliged to account for and return the property of the company, such as documents,instruments, tools, book, uniform, samples etc. held in possession, custody or charge. Failure to do this will result in the Company withholding your salary and deducting the value of such property there form and taking such action as may be deemed.'},
 {id:'c10',label:'Clause x',text:'Your employment shall be liable to summary termination without notice or compensation if at any time you are found to have concealed any material information from the company or given any false details to the company in the application form or otherwise.'},
 {id:'c11',label:'Clause xi',text:'You will be required to perform your duties as per the job description laid down by the company which will be binding on you.'},
 {id:'c12',label:'Clause xii',text:'During the period of your employment you shall not take-up services or be employed elsewhere or to any work either your own on account or otherwise, other than that of the Company.'},
 {id:'c13',label:'Clause xiii',text:'You are liable to be transferred from one post to another, from one job to another, from one department to another or to any establishment of the company in India, without however affecting your total emoluments, excluding special allowances, if any. On transfer, you will be governed by the terms and conditions of services of the establishment to which you are transferred. Such transfer will not be deemed to constitute a change in your condition of service and on transfer; no extra facilities or monetary benefit will be permissible.'},
 {id:'c14',label:'Clause xiv',text:'During and after your employment with the Company, you shall keep strictly confidential and shall not, disclose, communicate, or make available to any person or entity any information of the Company or its clients.'},
 {id:'t2',label:'Para 2',text:'2. Your continued employment will be subject to satisfactory results in the periodic trade/job tests if any, conducted by the company from time to time either during your probationary period or after your confirmation.'},
 {id:'t3',label:'Para 3',text:'3. By joining duties and continuing in employment with the Company, you implicitly confirm that you have read, understood and accepted all the terms and conditions set out in this letter, including the notice period and termination provisions.'},
 {id:'t4',label:'Para 4',text:'4. We are happy to welcome to our organization and wish you every success in your assignment.'},
 {id:'t5',label:'Para 5 (bold)',text:'**5. You are advised to report for duty on or before {reportDate}  at our office after complying with the conditions mentioned in para-3 above failing which this offer will stand cancelled.**'}];
const offer:LetterDef={kind:'offer',title:'Offer Cum Appointment Letter',file:'Offer_Letter',page:{w:12240,h:15840,top:1440,right:1260,bottom:1440,left:1440},
 fields:[
  {key:'date',label:'Letter date',kind:'date'},{key:'title',label:'Title (Mr / Ms / Mrs)',kind:'text'},{key:'name',label:'Candidate name',kind:'text'},
  {key:'phone',label:'Contact no(s).',kind:'text',hint:'+91 98xxxxxx01, +91 93xxxxxx27'},{key:'email',label:'Email',kind:'text'},{key:'address',label:'Address',kind:'area',wide:true},
  {key:'designation',label:'Position / designation',kind:'text'},{key:'unit',label:'Unit',kind:'text',hint:'Ranchi'},
  {key:'ctc',label:'CTC per month (Rs)',kind:'number'},{key:'basic',label:'Basic salary (Rs)',kind:'number'},{key:'hra',label:'HRA (Rs)',kind:'number'},{key:'conv',label:'Conveyance (Rs)',kind:'number'},
  {key:'probation',label:'Probation (months)',kind:'number'},{key:'reportDate',label:'Report for duty on or before',kind:'date'},
  {key:'signatory',label:'Signatory',kind:'text'},{key:'signatoryDesig',label:'Signatory designation',kind:'text'}],
 initial:()=>({date:todayIso(),title:'Mr',name:'',phone:'',email:'',address:'',designation:'',unit:'',ctc:'',basic:'',hra:'',conv:'',probation:'3',reportDate:'',signatory:'Anubhav Parashar',signatoryDesig:'Manager,HR'}),
 parts:v=>{const g=fillVars(v);return [
  {id:'to',label:'"To," line',text:'To,'},{id:'dateLine',label:'Date (right of "To,")',text:'**Date: '+dmy(v.date,'.')+'**'},
  {id:'l1',label:'Address block - name',text:`**${v.title?v.title+' ':''}${v.name}**`},{id:'l2',label:'Address block - contact',text:'**Cont. No.  —'+(v.phone||'')+'**'},
  {id:'l3',label:'Address block - email',text:'**Email:- '+(v.email||'')+'**'},{id:'l4',label:'Address block - address',text:'**Address: '+lines(v.address||'').join(', ')+'**'},
  {id:'head',label:'Letter heading (bold, underlined)',text:'Offer Cum Appointment Letter for '+(v.designation||'')},
  {id:'dear',label:'Salutation',text:`**Dear ${(v.name||'').trim().split(/\s+/)[0]||''},**`},
  {id:'intro',label:'Opening paragraph',text:fill('With reference to your application and your subsequent interview with us, we have pleasure in Offering you the position of “{designation}” in the company of our {unit} unit, However reserves the right to change your designation/ duties at any time at its discretion.',g)},
  {id:'terms',label:'Terms line',text:'1. The appointment shall be subject to following terms and conditions:-'},
  {id:'c1',label:'Clause i (salary)',text:`You shall draw salary **Rs ${inr(v.ctc)}/-(${wordsOf(v.ctc)} Rupees only)** per month as CTC. `},
  {id:'c1b',label:'Salary break-up (under clause i)',text:`Basic Salary = Rs ${inr(v.basic)} -/-  HRA = Rs ${inr(v.hra)} -/-  & Conv = Rs ${inr(v.conv)} -/-`},
  ...CLAUSES.map(c=>({...c,text:fill(c.text,g)})),
  {id:'forCo',label:'"For" line',text:'**For Kishor Exports**'},{id:'auth',label:'Signatory line 1',text:'** Authorised Signatory**'},
  {id:'signName',label:'Signatory name',text:'** '+(v.signatory||'')+' **'},{id:'signDesig',label:'Signatory designation',text:'** ('+(v.signatoryDesig||'')+')**'}];},
 blocks:(v,t)=>{
  const small=(id:string,runs:Run[],extra:Partial<Extract<Block,{type:'p'}>>={}):Block=>({type:'p',id,font:'times',after:0,line:276,runs,...extra});
  const body=(id:string,extra:Partial<Extract<Block,{type:'p'}>>={}):Block=>({type:'p',id,font:'times',sz:24,line:240,align:'both',after:120,runs:rich(t[id]),...extra});
  const clauses:Block[]=[
   {type:'p',id:'c1',font:'times',sz:24,line:240,after:120,list:'roman',runs:rich(t.c1)},
   {type:'p',id:'c1b',font:'times',sz:24,line:240,left:720,after:120,runs:rich(t.c1b)},
   ...['c2','c3','c4','c5','c6','c7','c8','c9','c10','c11','c12','c13','c14'].map((id):Block=>body(id,{list:'roman',...(id==='c10'||id==='c11'||id==='c12'?{align:undefined}:{})}))];
  const dl=rich(t.dateLine);
  return [
   small('to',[...rich(t.to),{tab:true},...dl],{tabRight:true}),
   small('l1',rich(t.l1)),small('l2',rich(t.l2)),small('l3',rich(t.l3)),small('l4',rich(t.l4)),
   small('gap',[]),
   {type:'p',id:'head',font:'times',align:'center',sz:28,runs:[{t:t.head,b:true,u:true}]},
   {type:'p',id:'dear',font:'times',runs:rich(t.dear)},
   {type:'p',id:'intro',font:'times',sz:24,align:'both',runs:rich(t.intro)},
   {type:'p',id:'terms',font:'times',runs:rich(t.terms)},
   ...clauses,
   body('t2'),body('t3'),body('t4',{after:200}),body('t5',{after:200}),
   {type:'p',id:'forCo',font:'times',sz:24,align:'both',keep:true,runs:rich(t.forCo)},
   small('auth',rich(t.auth),{sz:24}),small('signName',rich(t.signName),{sz:24}),small('signDesig',rich(t.signDesig),{sz:24})];}};

export type Extra={id:string;after:string;text:string};
// The letter as typed on the screen: removed lines are left out, an added line follows its anchor line and takes its style (numbered clause, justified paragraph ...).
export function applyEdits(base:Block[],removed:string[],extras:Extra[]):Block[]{
 const out:Block[]=[];const gone=new Set(removed);
 const add=(anchorId:string,root:Block|undefined)=>{for(const e of extras.filter(x=>x.after===anchorId)){
  if(root&&root.type==='p'){const {id:_i,runs:_r,...rest}=root;out.push({...rest,type:'p',id:e.id,runs:rich(e.text)});}else out.push({type:'p',id:e.id,font:root?.font??'times',runs:rich(e.text)});
  add(e.id,root);}};
 for(const b of base){if(!b.id||!gone.has(b.id))out.push(b);if(b.id)add(b.id,b);}
 return out;
}
export const LETTERS:Record<LetterKind,LetterDef>={warning,offer};

// ---------- Word package ----------
const esc=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const rFonts=(f:Font)=>f==='mangal'?'<w:rFonts w:ascii="Mangal" w:hAnsi="Mangal" w:cs="Mangal"/>':f==='arial'?'<w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>':'<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>';
const runXml=(run:Run,f:Font,sz?:number)=>{
 const rpr=`<w:rPr>${rFonts(f)}${run.b?'<w:b/><w:bCs/>':''}${run.u?'<w:u w:val="single"/>':''}${sz?`<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>`:''}${f==='mangal'?'<w:lang w:bidi="hi-IN"/>':'<w:lang w:val="en-IN"/>'}</w:rPr>`;
 if(run.br)return `<w:r>${rpr}<w:br/></w:r>`;if(run.tab)return `<w:r>${rpr}<w:tab/></w:r>`;
 return `<w:r>${rpr}<w:t xml:space="preserve">${esc(run.t||'')}</w:t></w:r>`;
};
function blockXml(b:Block,textWidth:number):string{
 if(b.type==='table'){
  const cell=(w:number,runs:Run[],right:boolean)=>`<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/></w:tcPr><w:p><w:pPr><w:spacing w:after="0"${right?'':' w:line="312" w:lineRule="auto"'}/>${right?'<w:jc w:val="right"/>':''}</w:pPr>${runs.map(r=>runXml(r,b.font)).join('')}</w:p></w:tc>`;
  return `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:jc w:val="center"/><w:tblLayout w:type="fixed"/><w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="1" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr><w:tblGrid><w:gridCol w:w="6480"/><w:gridCol w:w="3125"/></w:tblGrid><w:tr><w:trPr><w:jc w:val="center"/></w:trPr>${cell(6480,b.left,false)}${cell(3125,b.right,true)}</w:tr></w:tbl>`;}
 const sp=`<w:spacing${b.before!=null?` w:before="${b.before}"`:''}${b.after!=null?` w:after="${b.after}"`:''}${b.line!=null?` w:line="${b.line}" w:lineRule="auto"`:''}/>`;
 const ppr=`<w:pPr>${b.list?'<w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>':b.left?'<w:pStyle w:val="ListParagraph"/>':''}${b.keep?'<w:keepNext/>':''}${b.ruleBottom?'<w:pBdr><w:bottom w:val="single" w:sz="12" w:space="1" w:color="1A1A1A"/></w:pBdr>':''}${b.tabRight?`<w:tabs><w:tab w:val="right" w:pos="${textWidth}"/></w:tabs>`:''}${sp}${b.list||b.left?'<w:contextualSpacing w:val="0"/>':''}${b.first?`<w:ind w:firstLine="${b.first}"/>`:''}${b.align?`<w:jc w:val="${b.align}"/>`:''}</w:pPr>`;
 return `<w:p>${ppr}${b.runs.map(r=>runXml(r,b.font,b.sz)).join('')}</w:p>`;
}
export const b64=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
export function toDocx(kind:LetterKind,blocks:Block[]):Uint8Array{
 const pkg=LETTER_PACKAGES[kind],page=LETTERS[kind].page,files=unzipSync(b64(pkg.zip));
 const body=blocks.map(b=>blockXml(b,page.w-page.left-page.right)).join('');
 files['word/document.xml']=strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${pkg.root}<w:body>${body}${pkg.sect}</w:body></w:document>`);
 return zipSync(files,{level:6});
}
export const letterText=(blocks:Block[])=>blocks.map(b=>b.type==='table'?[...b.left,{t:'\t'},...b.right].map(r=>r.br?'\n':r.t||'').join(''):b.runs.map(r=>r.br?'\n':r.tab?'\t':r.t||'').join('')).join('\n');
