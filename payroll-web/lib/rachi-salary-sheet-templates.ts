import type {SheetTemplate,SheetColumn} from './salary-sheets';

const letters=(index:number)=>{let n=index+1,out='';while(n){const r=(n-1)%26;out=String.fromCharCode(65+r)+out;n=Math.floor((n-1)/26);}return out;};
function makeTemplate(input:{id:string;name:string;sheetName:string;title:string;sampleFile:string;headerRow:number;labels:string[];textKeys:string[];formulas?:Record<string,string>;persistent:string[];dayColumn:string;rateColumn:string;netColumn:string;required:string[]}):SheetTemplate{
 const columns:SheetColumn[]=input.labels.map((label,i)=>{const key=letters(i);return {key,label,numeric:!input.textKeys.includes(key),date:false,formula:input.formulas?.[key]||null};});
 return {id:input.id,group:'rachi',name:input.name,sheetName:input.sheetName,title:input.title,sampleMonth:'2026-10',sampleFile:input.sampleFile,headerRow:input.headerRow,columns,persistent:input.persistent,required:input.required,dayColumn:input.dayColumn,rateColumn:input.rateColumn,netColumn:input.netColumn,links:{}};
}

export const rachiSalarySheetTemplates:SheetTemplate[]=[
 makeTemplate({id:'rachi-admin-october',name:'ADMIN',sheetName:'ADMIN',title:'ADMIN SALARY SHEET',sampleFile:'ADMIN SALARY SHEET MONTH OF OCTOBER-2026.xlsx',headerRow:2,
  labels:['S.NO','Paycode','U.A.N','ESI NO.','EMP.NAME','Basic','HRA','Conv','Rate Total','EL','CL','HD','Sunday','Pay Days','DAYS','days',' E. Basic','HRA','EHRa','Conv.','Earn Salary','INC','TOTAL','PF','E.S.I.','TDS','Net Payable'],
  textKeys:['B','C','D','E'],formulas:{Q:'ROUND(F/31*P,0)',S:'ROUND(G/31*P,0)',T:'H/30*P',U:'ROUND(Q+S+T,0)',W:'ROUND(U+V,0)',X:'IF(I<=25000,ROUND(Q*12%,0),0)',Y:'IF(F<=21000,ROUNDUP(Q*0.75%,0),0)',AA:'ROUND(W-X-Y,0)'},persistent:['B','C','D','E','F','G','H','I'],dayColumn:'P',rateColumn:'I',netColumn:'AA',required:['B','E']}),
 makeTemplate({id:'rachi-tailors-october',name:'TAILORS',sheetName:'TAILORS',title:'TAILORS SALARY SHEET',sampleFile:'TAILORS SHEET MONTH OF OCTOBER-2026.xlsx',headerRow:3,
  labels:['Sno','Code No.','SN.NO','PUNCH','UAN NO.','ESI NO.','EMP.NAME','FATHER NAME','Rate Total','EL','CL','SUN','HOLIDAY','DAYS','TOTAL','TO.DAYS','Earn Total','Incentive','Total','PF','ESI','Ded Total','Net Salary'],
  textKeys:['B','D','E','F','G','H'],formulas:{O:'N+M+L+K+J',Q:'ROUND(P*I/31,0)',S:'ROUND(Q+R,0)',T:'ROUND(16030/30*P*12%,0)',U:'ROUNDUP(Q*0.75%,0)',V:'T+U',W:'ROUND(S-V,0)'},persistent:['B','D','E','F','G','H','I'],dayColumn:'P',rateColumn:'I',netColumn:'W',required:['D','G']}),
 makeTemplate({id:'rachi-unit1-october',name:'UNIT 1',sheetName:'UNIT-1',title:'UNIT 1 SALARY SHEET',sampleFile:'Unit 1 SALARY SHEET MONTH OF OCTOBER-2026.xlsx',headerRow:2,
  labels:['S.NO','Paycode','UAN','ESI NO.','EMP.NAME','FATHER/HUS NAME','BASIC','EL','CL','H D','SUN','per day','H.RA','','TOTAL day','Earn Total','CONV','INCENTIVE','TOTAL','PF','ESI','Ded Total','Net Salary'],
  textKeys:['B','C','D','E','F'],formulas:{N:'L+K+J+I+H',P:'ROUND(O*G/31,0)',S:'ROUND(R+Q+P,0)',T:'ROUND(P*12%,0)',U:'ROUNDUP(P*0.75%,0)',V:'T+U',W:'S-V'},persistent:['B','C','D','E','F','G','M'],dayColumn:'O',rateColumn:'G',netColumn:'W',required:['B','E']}),
 makeTemplate({id:'rachi-unit2-october',name:'UNIT 2',sheetName:'UNIT-2',title:'UNIT 2 SALARY SHEET',sampleFile:'UNIT-2 SALARY SHEET MONTH OF OCTOBER-2026.xlsx',headerRow:4,
  labels:['S.No','Paycode','UAN','ESI NO.','NAME','Father.Name/HUSBAND NAME','SUN','H.D','EL','CL','pday','DAY','Basic','HRA','TO.Pday','Earn Total','Earn HRA','INCENTIVE','TOTAL','PF','ESI','Ded Total','Net Salary'],
  textKeys:['B','C','D','E','F'],formulas:{L:'K+J+I+H+G',P:'O*M/31',S:'ROUND(R+P,0)',T:'ROUND(P*12%,0)',U:'ROUNDUP(P*0.75%,0)',V:'T+U',W:'ROUND(S-V,0)'},persistent:['B','C','D','E','F','M','N'],dayColumn:'O',rateColumn:'M',netColumn:'W',required:['B','E']})
];
