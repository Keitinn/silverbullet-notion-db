import {ZipReader, Uint8ArrayReader} from "@zip.js/zip.js";

export const LIMIT = 16 * 1024 * 1024;
const TOTAL = 48 * 1024 * 1024;
const MAX_ENTRY = 8 * 1024 * 1024;
type Kind = "text" | "number" | "check" | "url" | "date" | "select" | "relation";
type Column = {key:string;label:string;kind:Kind;options?:string[];target?:string};
export type Change = {path:string;data:string|Uint8Array;page:boolean};
type Rules = Record<string, Kind>;
const dec = new TextDecoder("utf-8", {fatal:true});
const ext = (s:string) => s.split(".").at(-1)?.toLowerCase() ?? "";
const leaf = (s:string) => s.split("/").at(-1)!;
const stem = (s:string) => leaf(s).replace(/\.[^.]+$/, "");
const foundId = (s:string) => s.match(/(?:^|[^\da-f])([\da-f]{32}|[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})(?=[^\da-f]|$)/i)?.[1].replaceAll("-", "").toLowerCase();
const safe = (s:string) => s.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,55)||"untitled";
function pathParts(path:string) {
  if (!path || path.length>800 || /[\u0000-\u001f\\:]/.test(path)) throw Error("Unsafe archive path");
  const parts=path.split("/");
  if(parts.some(x=>!x||x==="."||x==="..")) throw Error("Unsafe archive path");
  return parts;
}
export function parseCSV(csv:string):string[][] {
  csv=csv.replace(/^\ufeff/,""); const rows:string[][]=[], row:string[]=[];
  let field="", quoted=false, closed=false;
  function flush() {row.push(field);if(row.length>40)throw Error("A database can have at most 40 columns");field="";closed=false;}
  function finish(){flush();if(row.some(x=>x!==""))rows.push(row.splice(0));else row.length=0;if(rows.length>5000)throw Error("Too many rows");}
  for(let i=0;i<csv.length;i++) {
    const c=csv[i];
    if(quoted) {if(c==='"'){if(csv[i+1]==='"'){field+='"';i++;} else {quoted=false;closed=true;}}else field+=c;continue;}
    if(c===","){flush();continue;}
    if(c==="\n"||c==="\r"){if(c==="\r"&&csv[i+1]==="\n")i++;finish();continue;}
    if(closed)throw Error("Unexpected data after quoted CSV field");
    if(c==='"'){if(field)throw Error("Unexpected CSV quote");quoted=true;}else field+=c;
  }
  if(quoted)throw Error("Unclosed quoted CSV field");
  if(field||row.length||closed)finish();
  if(rows.length && rows.some(x=>x.length!==rows[0].length)) throw Error("Inconsistent CSV field count");
  return rows;
}
const isDate=(v:string)=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const isNum=(v:string)=>/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(v)&&Number.isFinite(Number(v))&&Math.abs(Number(v))<=Number.MAX_SAFE_INTEGER;
const isBool=(v:string)=>/^(true|false)$/i.test(v);
function isURL(s:string){try {let u=new URL(s);return ["https:","http:"].includes(u.protocol)&&!u.username&&!u.password;}catch{return false;}}
const isNotion=(s:string)=>{try {return /(^|\.)(notion\.so|notion\.site)$/i.test(new URL(s).hostname)&&isURL(s)}catch{return false}};
function infer(x:string[]):Kind {
  return !x.length?"text":x.every(isBool)?"check":x.every(isDate)?"date":x.every(isNum)?"number":x.every(isURL)?"url":"text";
}
function yaml(attrs:Record<string, unknown>,body:string){return ["---",...Object.entries(attrs).map(([a,b])=>a+": "+JSON.stringify(b)),"---","",body].join("\n")+"\n";}
const luastr=(s:string)=>'"'+s.replace(/["\\\x00-\x1f\x60\x7f]/g,c=>c==='"'?'\\"':c==="\\"?"\\\\":"\\x"+c.charCodeAt(0).toString(16).padStart(2,"0"))+'"';
function lua(x:unknown):string{
  if(typeof x==="string")return luastr(x);
  if(Array.isArray(x))return "{"+x.map(lua).join(",")+"}";
  if(x&&typeof x==="object")return "{"+Object.entries(x).map(([k,v])=>"["+luastr(k)+"]="+lua(v)).join(",")+"}";
  throw Error("Unsupported schema value");
}
// Keep ordinary Markdown, but disable live expressions, executable fences,
// raw HTML and SilverBullet wiki links/transclusion in all imported source.
export function inert(md:string):string {
  return md.replace(/^\ufeff/,"")
    .replace(/^---\s*\r?\n([\s\S]*?)^---[ \t]*$/m,(_whole,body,offset)=>offset===0?"`\`\`text\n"+body+"\n`\`\`":_whole)
    .replace(/\$\s*\{/g,"&#36;{").replace(/\[\[/g,"&#91;[")
    .replace(/^[ \t]*(`{3,}|~{3,})[^\r\n]*/gm,(_all,fence)=>fence)
    .replace(/<(?=[A-Za-z!/?])/g,"&lt;");
}
export async function planZip(bytes:Uint8Array, rules:Rules = {}) {
  if(!(bytes instanceof Uint8Array) || bytes.byteLength>LIMIT)throw Error("ZIP exceeds 16 MiB");
  const reader=new ZipReader(new Uint8ArrayReader(bytes),{useWebWorkers:false});
  const files=new Map<string,Uint8Array>(), names=new Set<string>(), warnings:string[]=[], changes:Change[]=[];
  try {
    let total=0, count=0;
    for await(const e of reader.getEntriesGenerator()){
      if(++count>1800)throw Error("Too many archive entries");
      const path=e.directory?e.filename.replace(/\/$/,""):e.filename;
      pathParts(path);
      const identity=path.normalize("NFC").toLowerCase();
      if(names.has(identity))throw Error("Archive paths collide");
      names.add(identity);
      const unixType=(Number(e.externalFileAttributes)>>>16)&0xf000;
      if(unixType===0xa000)throw Error("ZIP contains a symbolic link");
      const type=ext(path);
      if(type==="zip")throw Error("Nested ZIP files are not supported");
      if(e.directory)continue;
      if(e.encrypted || e.uncompressedSize>MAX_ENTRY || total+e.uncompressedSize>TOTAL)throw Error("ZIP expansion limit or encryption");
      total+=e.uncompressedSize;
      if(!["md","markdown","csv","png","jpg","jpeg","gif","webp"].includes(type)){warnings.push("Skipped unsupported attachment: "+path);continue;}
      const chunks:Uint8Array[]=[]; let n=0;
      await e.getData(new WritableStream<Uint8Array>({write(chunk){n+=chunk.byteLength;if(n>e.uncompressedSize||n>MAX_ENTRY)throw Error("ZIP actual expansion limit");chunks.push(chunk);}}),{checkSignature:true});
      if(n!==e.uncompressedSize) throw Error("ZIP size mismatch");
      const buf=new Uint8Array(n);let offset=0;for(const ch of chunks){buf.set(ch,offset);offset+=ch.byteLength;}
      files.set(path,buf);
    }
  } finally {await reader.close();}
  const prefix = "Databases/Notion Import";
  const assets=new Map<string,string>(), pages=new Map<string,string>(), ids=new Map<string,string|null>();
  for (const p of files.keys()) {
    const idx=changes.length;
    if(["png","jpg","jpeg","gif","webp"].includes(ext(p))){
      const b=files.get(p)!;
      const signatures:Record<string,number[]>={png:[137,80,78,71,13,10,26,10],jpg:[255,216,255],jpeg:[255,216,255],gif:[71,73,70,56],webp:[82,73,70,70]};
      if(!signatures[ext(p)].every((v,i)=>b[i]===v)||ext(p)==="webp"&&String.fromCharCode(...b.slice(8,12))!=="WEBP"){warnings.push("Skipped invalid image: "+p);continue;}
      const dest=prefix+"/Assets/"+(idx+1)+"-"+safe(stem(p))+"."+ext(p);assets.set(p,dest);changes.push({path:dest,data:b,page:false});
    } else if (["md","markdown"].includes(ext(p))){
      const dest=prefix+"/Pages/"+(pages.size+1)+"-"+safe(stem(p));
      pages.set(p,dest);
      const id=foundId(stem(p));if(id)ids.set(id,ids.has(id)?null:dest);
    }
  }
  function render(src:string,md:string){
    const literals=(v:string)=>v.replace(/!\[/g,"&#33;[");
    const clean=inert(md);let start=0,out="";
    for(const m of clean.matchAll(/(!?\[[^\]\n]*\])\(([^\s)]+)\)/g)){
      const [all,label,href]=m;
      out+=literals(clean.slice(start,m.index));start=m.index+all.length;
      let target="";
      try {
        if(!/^[\w+.-]+:|^\//.test(href)){
          const relative=href.split("#")[0].split("/").map(decodeURIComponent).join("/");
          const parts=src.split("/").slice(0,-1);
          for(const part of relative.split("/")){if(part===".."){if(!parts.length)throw Error();parts.pop();}else if(part!==".")parts.push(part);}
          target=(label.startsWith("!")?assets:pages).get(parts.join("/"))??"";
        }
      }catch{/* Keep label only. */}
      if(target)out+=label+"(/"+target.split("/").map(encodeURIComponent).join("/")+")";
      else out+=!label.startsWith("!")&&isURL(href)?label+"("+href+")":label.replace(/^!/,"").slice(1,-1);
    }
    return out+literals(clean.slice(start));
  }
  for(const [p,dest] of pages) changes.push({path:dest,data:yaml({displayName:stem(p).replace(/ [\da-f]{32}$/i,"")},render(p,dec.decode(files.get(p)!))),page:true});
  const columnsPreview:{key:string;label:string;kind:Kind}[]=[];
  let dbIndex=0,rowCount=0;
  const recordIds = new Map<string,{tag:string,path:string}|null>();
  const tables=Array.from(files).filter(([p])=>ext(p)==="csv").flatMap(([p,b])=>{
    const table=parseCSV(dec.decode(b)),header=table.shift();if(!header)return [];
    rowCount+=table.length;if(rowCount>8000)throw Error("Too many records");
    const slug="import-"+(++dbIndex)+"-"+safe(stem(p)), tag="notion-db/"+slug, hub="Databases/"+slug;
    const records=table.map((row,i)=>{
      const name=row[0]||"Untitled", id=isNotion(name)?foundId(name):undefined;
      const path=hub+"/Records/"+(i+1)+"-"+safe(name);
      if(id)recordIds.set(id,recordIds.has(id)?null:{tag,path});
      return {row,id,path};
    });
    return [{p,header,records,slug,tag,hub}];
  });
  function matchRecord(link:string){return isNotion(link)?recordIds.get(foundId(link)??""):undefined;}
  for(const {p,header,records,slug,tag,hub} of tables){
    const table=records.map(x=>x.row);
    const unattached=records.filter(x=>!x.id||!ids.get(x.id)).length;
    if(unattached&&pages.size) warnings.push(stem(p)+": "+unattached+" CSV record(s) have no verified Markdown ID; imported documents remain separate pages.");
    const cols:Column[]=header.map((raw,i)=>{
      const label=raw||"Column "+(i+1), key="col_"+(i+1)+"_"+safe(label).replaceAll("-","_");
      if(new TextEncoder().encode(label).length>160) throw Error("Column labels must be at most 160 UTF-8 bytes");
      const values=table.map(x=>x[i]).filter(Boolean);
      const k=p+"#"+i,kind=rules[k]??infer(values);
      if(!["text","number","check","url","date","select","relation"].includes(kind)) throw Error("Unsupported column type");
      columnsPreview.push({key:k,label:stem(p)+" / "+label,kind});
      if(kind==="relation"){
        const targets=[...new Set(values.flatMap(v=>v.split(/\s*,\s*/).map(x=>matchRecord(x)?.tag).filter(Boolean)))];
        if(targets.length!==1){
          warnings.push("Relation has no single verified target database; retained as text: "+label);
          return {key,label,kind:"text"};
        }
        return {key,label,kind,target:targets[0]};
      }
      const options=kind==="select"?[...new Set(values)]:undefined;
      if(options&&(options.length===0||options.length>40||options.some(v=>new TextEncoder().encode(v).length>160))) throw Error("Select columns require 1–40 options with at most 160 UTF-8 bytes each");
      return {key,label,kind,...(options?{options}:{})};
    });
    const viewPage=(name:string,view:string)=>{
      let body='${notionDB.page('+JSON.stringify(hub)+','+JSON.stringify(tag)+','+JSON.stringify(view)+')}';
      changes.push({path:name,page:true,data:yaml({displayName:stem(p),...(view==="table"?{tags:["notion-db"],dbTag:tag,dbColumns:cols}:{})},body)});
    };
    viewPage(hub,"table");for(const v of ["Board","Calendar","Gallery"])viewPage(hub+"/Views/"+v,v.toLowerCase());
    changes.push({path:"Library/Keitinn/Notion DB Generated/"+slug,page:true,data:"```space-lua\n-- boot: true\nnotionDB.register("+lua(tag)+","+lua(cols)+",nil)\n```\n"});
    records.forEach(({row,id,path},i)=>{
      const attrs:Record<string,unknown>={tags:[tag],displayName:row[0]||"Untitled"};
      for(const [j,col] of cols.entries()){
        const v=row[j];if(v==="")continue;
        if(col.kind==="number"&&isNum(v))attrs[col.key]=Number(v);
        else if(col.kind==="check"&&isBool(v))attrs[col.key]=/^true$/i.test(v);
        else if((col.kind==="date"&&!isDate(v))||(col.kind==="url"&&!isURL(v))||col.kind==="number"||col.kind==="check"){
          attrs[col.key+"_raw"]=v;warnings.push("Unconverted value retained: "+stem(p)+" row "+(i+2)+" / "+col.label);
        } else if(col.kind==="relation"){
          const links=v.split(/\s*,\s*/);const matching=links.map(x=>matchRecord(x)?.tag===col.target?matchRecord(x)?.path:undefined);
          const resolved=[...new Set(matching.filter(Boolean))];
          if(resolved.length)attrs[col.key]="[["+resolved[0]+"]]";
          if(resolved.length>1||matching.some(x=>!x)){attrs[col.key+"_raw"]=v;warnings.push("Unresolved or extra relation retained: "+stem(p)+" row "+(i+2));}
        }else attrs[col.key]=v;
      }
      const linked=id?ids.get(id):null;
      const body=linked?"[Open matching imported page](/"+linked.split("/").map(encodeURIComponent).join("/")+")":"";
      changes.push({path,page:true,data:yaml(attrs,body)});
    });
  }
  if(!changes.length)throw Error("No supported Markdown, CSV or image files");
  if(changes.length>9500)throw Error("Too many output files");
  return {changes,warnings,columns:columnsPreview,rowCount};
}
