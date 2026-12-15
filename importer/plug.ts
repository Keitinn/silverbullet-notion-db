import { LIMIT, planZip, type Change } from "./plan.ts";
declare function syscall(name:string,...args:unknown[]):Promise<unknown>;
const view="notion-db-import";
let nonce=0, active:{token:number;files:Change[]}|undefined, busy=false;
export async function open(){await syscall("view.open",view);}
export function reset(){active=undefined;++nonce;}
async function assertNoCollision(files:Change[]){
  const existing=await syscall("space.listFiles") as {name:string}[];
  const names=new Set(existing.map(x=>x.name.normalize("NFC").toLowerCase()));
  for(const change of files){
    const name=(change.path+(change.page?".md":"")).normalize("NFC").toLowerCase();
    if(names.has(name))throw Error("Destination already exists: "+name);
    // A file at an ancestor cannot be used as a folder.
    let path=name;while(path.includes("/")){path=path.slice(0,path.lastIndexOf("/"));if(names.has(path))throw Error("Destination folder conflicts: "+path);}
    names.add(name);
  }
}
export async function preview(content:Uint8Array,rules:Parameters<typeof planZip>[1]){
  if(busy)throw Error("Import already in progress");
  const token=++nonce;active=undefined;
  const p=await planZip(content,rules);
  if(token!==nonce)throw Error("Superseded preview");
  await assertNoCollision(p.changes);
  if(token!==nonce)throw Error("Superseded preview");
  active={token,files:p.changes};
  return {token,writable:await syscall("system.getMode")==="rw",...{rowCount:p.rowCount,columns:p.columns,warnings:p.warnings.slice(0,100),warningCount:p.warnings.length,paths:p.changes.map(x=>x.path)}};
}
export async function apply(token:number){
  if(!active||active.token!==token||busy)throw Error("A current preview is required");
  const plan=active;active=undefined;busy=true;
  let done=0;
  try{
    if(await syscall("system.getMode")!=="rw")throw Error("This space is read-only");
    await assertNoCollision(plan.files);
    for(const f of plan.files){
      if(f.page)await syscall("space.writePage",f.path,f.data);
      else await syscall("space.writeDocument",f.path,f.data);
      done++;
    }
    return "Imported "+done+" files. Reload SilverBullet to activate the new DB schemas.";
  } catch(e) {
    throw Error("Import stopped after "+done+" writes. Existing files were not deliberately overwritten; inspect partial files before retrying. "+String(e));
  } finally {busy=false;}
}
export function panel(){
  return {
    html:'<section aria-label="Notion ZIP import"><h2>Import Notion (Markdown &amp; CSV)</h2><label>ZIP file <input type="file" accept=".zip,application/zip"></label> <button type="button" id="cancel">Clear</button><p id="status" role="status"></p><fieldset id="columns" hidden><legend>Types inferred from CSV; review before import</legend></fieldset><button type="button" id="review" disabled>Refresh preview</button> <button type="button" id="apply" disabled>Import these files</button><details id="details" hidden><summary>Destination files and warnings</summary><pre id="result" style="white-space:pre-wrap;overflow:auto;max-height:20em"></pre></details></section>',
    script:`
      const el=id=>document.querySelector("#"+id), input=document.querySelector("input"), status=el("status"), apply=el("apply"), review=el("review"), fields=el("columns"), details=el("details");
      const call=(name,...args)=>syscall("system.invokeFunction","notion-db-import."+name,...args);
      let gen=0, bytes, token, applying=false;
      const message=e=>String(e && e.message || e);
      function invalidate(){token=undefined;apply.disabled=true;}
      async function clear(){if(applying)return;const g=++gen;bytes=undefined;input.value="";invalidate();review.disabled=true;fields.hidden=true;details.hidden=true;await call("reset");if(g===gen)status.textContent="No file selected";}
      input.addEventListener("cancel",()=>clear().catch(e=>status.textContent=message(e)));
      el("cancel").onclick=()=>clear().catch(e=>status.textContent=message(e));
      async function run(rules,g){
        invalidate();review.disabled=true;status.textContent="Checking archive…";
        try{
          const p=await call("preview",bytes,rules);if(g!==gen)return;
          fields.replaceChildren(Object.assign(document.createElement("legend"),{textContent:"Review column types"}));
          for(const item of p.columns){
            const l=document.createElement("label");l.textContent=item.label+" ";
            const s=document.createElement("select");s.dataset.key=item.key;
            for(const k of ["text","number","check","url","date","select","relation"]){const o=document.createElement("option");o.textContent=k;o.value=k;s.append(o);}
            s.value=item.kind;s.onchange=()=>{invalidate();status.textContent="Refresh the preview to apply changed types.";};l.append(s);fields.append(l,document.createElement("br"));
          }
          fields.hidden=!p.columns.length;details.hidden=false;details.open=p.warningCount>0;
          el("result").textContent=p.paths.join("\\n")+(p.warningCount?"\\n\\nWarnings ("+p.warningCount+"):\\n"+p.warnings.join("\\n"):"");
          status.textContent=p.rowCount+" records, "+p.paths.length+" files, "+p.warningCount+" warnings. Nothing has been written.";
          token=p.token;apply.disabled=!p.writable;if(!p.writable)status.textContent+=" Read-only: preview only.";
        }catch(e){if(g===gen)status.textContent=message(e);}
        finally{if(g===gen)review.disabled=!bytes;}
      }
      input.onchange=async()=>{
        const g=++gen,file=input.files[0];bytes=undefined;invalidate();fields.hidden=true;details.hidden=true;review.disabled=true;
        try{
          await call("reset");
          if(!file||g!==gen)return;
          if(file.size>${LIMIT}){status.textContent="Archive exceeds 16 MiB and was not read.";return;}
          const data=new Uint8Array(await file.arrayBuffer());if(g!==gen)return;
          bytes=data;await run({},g);
        }catch(e){if(g===gen)status.textContent=message(e);}
      };
      review.onclick=()=>run(Object.fromEntries([...fields.querySelectorAll("select")].map(s=>[s.dataset.key,s.value])),++gen);
      apply.onclick=async()=>{
        if(token===undefined||applying)return;
        const t=token;invalidate();applying=true;input.disabled=true;review.disabled=true;el("cancel").disabled=true;
        try{status.textContent=await call("apply",t);}
        catch(e){status.textContent=message(e);}
        finally{applying=false;input.disabled=false;el("cancel").disabled=false;}
      };
    `
  };
}
