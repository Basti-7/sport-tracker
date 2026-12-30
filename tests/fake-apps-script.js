// Runs apps-script/Code.gs in Node against an in-memory spreadsheet.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
exports.PASSCODE='test-passcode-123456';
exports.loadScript=function({passcode=exports.PASSCODE,activities=[],goals=[],pastYears}={}){
  const tabs={},stats={writes:0,locked:false},props={},cache={},logs=[];
  if(passcode)props.PASSCODE=passcode;
  const book={getSheetByName:n=>tabs[n]||null,insertSheet:n=>(tabs[n]=makeSheet())};
  const ctx=vm.createContext({
    SpreadsheetApp:{getActiveSpreadsheet:()=>book,flush(){}},
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]??null,setProperty(k,v){props[k]=v}})},
    CacheService:{getScriptCache:()=>({get:k=>cache[k]??null,put(k,v){cache[k]=v}})},
    LockService:{getScriptLock:()=>({tryLock:()=>!stats.locked,releaseLock(){}})},
    Utilities:{getUuid:()=>require('node:crypto').randomUUID()},
    Logger:{log:t=>logs.push(t)},
    ContentService:{MimeType:{JSON:'json'},createTextOutput:t=>({text:t,setMimeType(){return this}})}
  });
  const SheetDate=vm.runInContext('Date',ctx);
  function makeSheet(){
    const rows=[],text=new Set();
    // Like Google Sheets: date and time texts become Date values unless the cell is formatted as text.
    const convert=v=>{
      if(typeof v!=='string')return v;
      const d=/^(\d{4})-(\d\d)-(\d\d)$/.exec(v),t=/^(\d{1,2}):(\d\d)$/.exec(v);
      return d?new SheetDate(+d[1],d[2]-1,+d[3]):t?new SheetDate(1899,11,30,+t[1],+t[2]):v;
    };
    const put=(r,c,v)=>{stats.writes++;(rows[r-1]??=[])[c-1]=text.has(r+','+c)?v:convert(v)};
    return{
      rows,
      appendRow(r){const n=rows.length+1;r.forEach((v,i)=>put(n,i+1,v))},
      getLastRow:()=>rows.length,
      deleteRow(r){stats.writes++;rows.splice(r-1,1)},
      getDataRange:()=>({getValues:()=>rows.map(r=>[...r])}),
      getRange:(row,col,h=1,w=1)=>({
        setValue:v=>put(row,col,v),
        setValues:vs=>vs.forEach((r,y)=>r.forEach((v,x)=>put(row+y,col+x,v))),
        setNumberFormat(f){for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(f==='@')text.add((row+y)+','+(col+x))}
      })
    };
  }
  const fill=(name,header,rows)=>[header,...rows].forEach(r=>(tabs[name]??=makeSheet()).appendRow(r));
  fill('Aktivitäten',['Datum','Wer','Sportart','km','Pace','Beste Pace','Beschreibung'],activities);
  fill('Ziele',['Wer','Kategorie','Ziel'],goals);
  stats.writes=0;
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../apps-script/Code.gs'),'utf8'),ctx);
  if(pastYears)ctx.PAST_YEARS_TO_ADD=pastYears;
  const body=r=>JSON.parse(r.text);
  return{
    tabs,stats,props,logs,setup:()=>ctx.einrichten(),
    raw:contents=>body(ctx.doPost({postData:{contents}})),
    get:action=>body(ctx.doGet({parameter:{action}})),
    post:data=>body(ctx.doPost({postData:{contents:JSON.stringify({passcode:exports.PASSCODE,...data})}}))
  };
};
