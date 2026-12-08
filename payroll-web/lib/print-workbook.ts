import {zipSync,strToU8} from 'fflate';
import {deductionRuns} from './deduction-columns';
// A ready-to-print Excel sheet: title lines, a shaded header row repeated on every printed page, bordered cells, a total row, A4 landscape fitted to the page width, page numbers in the footer.
export type PrintCell=string|number|null;
export type PrintColumn={label:string;width:number;text?:boolean;total?:boolean;ded?:boolean};   // ded: a deduction column (highlighted, under the common Deduction heading)
const esc=(s:unknown)=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const letters=(i:number)=>{let s='',n=i+1;while(n>0){const r=(n-1)%26;s=String.fromCharCode(65+r)+s;n=Math.floor((n-1)/26);}return s;};
const round=(n:number)=>Math.round(n*100)/100;
// style ids of styles.xml below: 1 title, 2 subtitle, 3 header, 4 text cell, 5 number cell, 6 total label, 7 total number, 8 Deduction heading, 9 deduction header, 10 deduction text, 11 deduction number, 12 deduction total
export function buildPrintWorkbook(title:string,subtitle:string,columns:PrintColumn[],rows:PrintCell[][],sheetName='Sheet1'):Uint8Array{
 const last=letters(columns.length-1),headRow=4;
 const cell=(r:number,c:number,v:PrintCell,s:number)=>{const a=letters(c)+r;return v===null||v===''?`<c r="${a}" s="${s}"/>`:typeof v==='number'?`<c r="${a}" s="${s}"><v>${round(v)}</v></c>`:`<c r="${a}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;};
 const body:string[]=[];
 body.push(`<row r="1" ht="24" customHeight="1">${cell(1,0,title,1)}</row>`,`<row r="2" ht="18" customHeight="1">${cell(2,0,subtitle,2)}</row>`,(()=>{const runs=deductionRuns(columns.map(c=>!!c.ded));return runs.length?`<row r="3" ht="18" customHeight="1">${runs.map(r=>Array.from({length:r.count},(_,k)=>cell(3,r.from+k,k===0?'Deduction':null,8)).join('')).join('')}</row>`:`<row r="3" ht="6" customHeight="1"/>`;})());
 body.push(`<row r="${headRow}" ht="34" customHeight="1">${columns.map((c,i)=>cell(headRow,i,c.label,c.ded?9:3)).join('')}</row>`);
 rows.forEach((row,k)=>{const r=headRow+1+k;body.push(`<row r="${r}">${columns.map((c,i)=>cell(r,i,row[i]??null,c.ded?(c.text?10:11):c.text?4:5)).join('')}</row>`);});
 const totalRow=headRow+1+rows.length;
 body.push(`<row r="${totalRow}" ht="20" customHeight="1">${columns.map((c,i)=>i===0?cell(totalRow,i,'Total',6):c.total?cell(totalRow,i,rows.reduce((s,row)=>s+(typeof row[i]==='number'?row[i] as number:0),0),c.ded?12:7):cell(totalRow,i,null,c.ded?12:6)).join('')}</row>`);
 const sheet=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${last}${totalRow}"/>`
  +`<sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane xSplit="4" ySplit="${headRow}" topLeftCell="E${headRow+1}" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>`
  +`<cols>${columns.map((c,i)=>`<col min="${i+1}" max="${i+1}" width="${c.width}" customWidth="1"/>`).join('')}</cols><sheetData>${body.join('')}</sheetData>`
  +`<mergeCells count="${2+deductionRuns(columns.map(c=>!!c.ded)).filter(r=>r.count>1).length}"><mergeCell ref="A1:${last}1"/><mergeCell ref="A2:${last}2"/>${deductionRuns(columns.map(c=>!!c.ded)).filter(r=>r.count>1).map(r=>`<mergeCell ref="${letters(r.from)}3:${letters(r.from+r.count-1)}3"/>`).join('')}</mergeCells><printOptions horizontalCentered="1"/>`
  +`<pageMargins left="0.3" right="0.3" top="0.5" bottom="0.55" header="0.25" footer="0.25"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>`
  +`<headerFooter><oddFooter>&amp;L${esc(title)}&amp;CPage &amp;P of &amp;N&amp;R&amp;D</oddFooter></headerFooter></worksheet>`;
 const styles=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
  +`<fonts count="4"><font><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="15"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>`
  +`<fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFD9E1F2"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF2F2F2"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFCE4D6"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF4B084"/></patternFill></fill></fills>`
  +`<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color auto="1"/></left><right style="thin"><color auto="1"/></right><top style="thin"><color auto="1"/></top><bottom style="thin"><color auto="1"/></bottom><diagonal/></border></borders>`
  +`<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>`
  +`<cellXfs count="13"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>`
  +`<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>`
  +`<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>`
  +`<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>`
  +`<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>`
  +`<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>`
  +`<xf numFmtId="0" fontId="1" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>`
  +`<xf numFmtId="0" fontId="1" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>`
  +`<xf numFmtId="0" fontId="1" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>`
  +`<xf numFmtId="0" fontId="1" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>`
  +`<xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>`
  +`<xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>`
  +`<xf numFmtId="0" fontId="1" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf></cellXfs></styleSheet>`;
 const ns='xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
 const files:Record<string,Uint8Array>={
  '[Content_Types].xml':strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'),
  '_rels/.rels':strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
  'xl/workbook.xml':strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook ${ns}><sheets><sheet name="${esc(sheetName.slice(0,31))}" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm.Print_Titles" localSheetId="0">'${esc(sheetName.slice(0,31))}'!$${headRow}:$${headRow}</definedName></definedNames></workbook>`),
  'xl/_rels/workbook.xml.rels':strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'),
  'xl/styles.xml':strToU8(styles),
  'xl/worksheets/sheet1.xml':strToU8(sheet)};
 return zipSync(files,{level:6,mtime:new Date(Date.UTC(2026,0,1))});
}
export function downloadPrintWorkbook(filename:string,bytes:Uint8Array){
 const url=URL.createObjectURL(new Blob([bytes as BlobPart],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
 const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
