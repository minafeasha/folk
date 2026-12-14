/* XLSX/CSV offline reader. XLSX archives are read locally using bundled JSZip. */
(function(global){
'use strict';
const children=(el,name)=>el?Array.from(el.children).filter(x=>x.localName===name):[];
const all=(el,name)=>el?Array.from(el.getElementsByTagName('*')).filter(x=>x.localName===name):[];
const first=(el,name)=>all(el,name)[0]||null;
const value=el=>el?.textContent||'';
const attr=(el,key)=>el?.getAttribute(key)||'';
function parseXml(str){const doc=new DOMParser().parseFromString(str,'application/xml');if(doc.querySelector('parsererror'))throw new Error('ملف Excel غير صالح أو لا يمكن قراءته');return doc;}
function cleanText(x){return String(x??'').replace(/^\ufeff/,'').trim();}
function parseCSV(raw){
 let text=raw.replace(/^\ufeff/,''); const line=(text.split(/\r?\n/,1)[0]||''); const comma=(line.match(/,/g)||[]).length, semi=(line.match(/;/g)||[]).length, tab=(line.match(/\t/g)||[]).length; const delim=tab>Math.max(comma,semi)?'\t':semi>comma?';':',';
 const rows=[];let row=[],cell='',inQuote=false;
 for(let i=0;i<text.length;i++){const ch=text[i];if(ch==='"'){if(inQuote&&text[i+1]==='"'){cell+='"';i++;}else inQuote=!inQuote;}else if(ch===delim&&!inQuote){row.push(cleanText(cell));cell='';}else if((ch==='\n'||ch==='\r')&&!inQuote){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(cleanText(cell));if(row.some(x=>x!==''))rows.push(row);row=[];cell='';}else cell+=ch;}
 row.push(cleanText(cell));if(row.some(x=>x!==''))rows.push(row);return rows;
}
function colNum(ref){let n=0;for(const c of ref.match(/^[A-Za-z]+/)?.[0]||'')n=n*26+c.toUpperCase().charCodeAt(0)-64;return n-1;}
async function readXLSX(file){
 if(!global.JSZip)throw new Error('مكتبة قراءة Excel غير موجودة. تأكد من وجود مجلد vendor.');
 const zip=await global.JSZip.loadAsync(await file.arrayBuffer());
 const read=async path=>{const f=zip.file(path);return f?await f.async('string'):null;};
 const wbXML=await read('xl/workbook.xml');if(!wbXML)throw new Error('الملف لا يحتوي على مصنف Excel معروف');
 const wb=parseXml(wbXML),rels=parseXml(await read('xl/_rels/workbook.xml.rels')||'<Relationships/>');
 const relation={};for(const r of all(rels,'Relationship'))relation[attr(r,'Id')]=attr(r,'Target');
 const strings=[];const s=await read('xl/sharedStrings.xml');if(s){const xml=parseXml(s);for(const si of all(xml,'si'))strings.push(all(si,'t').map(value).join(''));}
 const date1904=['1','true'].includes(attr(first(wb,'workbookPr'),'date1904').toLowerCase());
 const workbook=[];
 for(const sheet of all(wb,'sheet')){
  const id=Array.from(sheet.attributes).find(a=>a.localName==='id')?.value||'';
  let target=relation[id]||'';
  if(target.startsWith('/'))target=target.replace(/^\//,'');
  else target=(target.startsWith('xl/')?target:'xl/'+target.replace(/^\.\.\//,''));
  if(!target||!zip.file(target))continue;
  const xml=parseXml(await read(target));const data=first(xml,'sheetData');const rows=[];
  for(const r of children(data,'row')){
   const mapped=[];
   for(const c of children(r,'c')){
    const idx=colNum(attr(c,'r')); if(idx<0||idx>1023)continue;
    const t=attr(c,'t');let val='';
    if(t==='inlineStr')val=all(first(c,'is'),'t').map(value).join('');
    else{const raw=value(first(c,'v'));val=t==='s'?(strings[Number(raw)]??''):raw;}
    mapped[idx]=cleanText(val);
   }
   if(mapped.some(x=>x!==undefined&&x!==''))rows.push(Array.from({length:Math.max(mapped.length,1)},(_,i)=>mapped[i]||''));
  }
  workbook.push({name:attr(sheet,'name')||'Sheet',rows,date1904});
 }
 if(!workbook.length)throw new Error('لم أجد أوراق بيانات قابلة للقراءة داخل ملف Excel');
 return workbook;
}
async function parseFile(file){
 const low=file.name.toLowerCase();
 if(low.endsWith('.xlsx'))return await readXLSX(file);
 if(low.endsWith('.xls'))throw new Error('صيغة XLS القديمة غير مدعومة. احفظ الملف بصيغة XLSX أو CSV.');
 if(low.endsWith('.csv')||low.endsWith('.txt')){
   let text;const buffer=await file.arrayBuffer();try{text=new TextDecoder('utf-8',{fatal:true}).decode(buffer);}catch(_){text=new TextDecoder('windows-1256').decode(buffer);}
   return [{name:'البيانات',rows:parseCSV(text)}];
 }
 throw new Error('الأنواع المتاحة: XLSX أو CSV فقط');
}
global.FolkExcel={parseFile,parseCSV};
})(window);
