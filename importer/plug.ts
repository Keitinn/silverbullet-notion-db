import { translator, panelLanguage, panelScriptMessages, type Language } from "./locale.ts";
import { LIMIT, planZip, type Change } from "./plan.ts";
import { assertNoCollision, writeNewFiles } from "./write-plan.ts";
declare function syscall(name:string,...args:unknown[]):Promise<unknown>;
const view="notion-db-import";
let nonce=0, active:{token:number;files:Change[]}|undefined, busy=false;
export async function open(){
  if (await syscall("system.getMode") !== "rw") throw Error(translator(await panelLanguage(syscall))("readOnly"));
  await syscall("view.open",view);
}
export function reset(){active=undefined;++nonce;}
export async function preview(content:Uint8Array,rules:Parameters<typeof planZip>[1],language:Language="en"){
  const t=translator(language);
  if(busy)throw Error(t("busy"));
  const token=++nonce;active=undefined;
  const p=await planZip(content,rules,language);
  if(token!==nonce)throw Error(t("outdated"));
  await assertNoCollision(syscall, p.changes,language);
  if(token!==nonce)throw Error(t("outdated"));
  active={token,files:p.changes};
  return {token,writable:await syscall("system.getMode")==="rw",...{rowCount:p.rowCount,columns:p.columns,warnings:p.warnings.slice(0,100),warningCount:p.warnings.length,paths:p.changes.map(x=>x.path)}};
}
export async function apply(token:number,language:Language="en"){
  const t=translator(language);
  if(!active||active.token!==token||busy)throw Error(t("requirePreview"));
  const plan=active;active=undefined;busy=true;
  try{
    const done=await writeNewFiles(syscall,plan.files,language);
    return t("done",{count:done});
  } finally {busy=false;}
}
export async function panel(){
  const language = await panelLanguage(syscall);
  const t = translator(language);
  const html = (key: Parameters<typeof t>[0]) =>
    t(key).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll('"',"&quot;");
  if (await syscall("system.getMode") !== "rw") return { html: `<p>${html("readOnly")}</p>` };
  return {
    html:`<section lang="${language}" aria-label="${html("panel")}"><h2>${html("heading")}</h2><label>${html("file")} <input type="file" accept=".zip,application/zip"></label> <button type="button" id="cancel">${html("clear")}</button><p id="status" role="status" style="white-space:pre-wrap;overflow-wrap:anywhere"></p><fieldset id="columns" hidden><legend>${html("types")}</legend></fieldset><button type="button" id="review" disabled>${html("refresh")}</button> <button type="button" id="apply" disabled>${html("apply")}</button><details id="details" hidden><summary>${html("paths")}</summary><pre id="result" style="white-space:pre-wrap;overflow:auto;max-height:20em"></pre></details></section>`,
    script:`
      const lang=${JSON.stringify(language)}, labels=${panelScriptMessages(language)};
      const format=(key,values)=>labels[key].replace(/\\{(\\w+)\\}/g,(_,name)=>String(values[name]));
      const el=id=>document.querySelector("#"+id), input=document.querySelector("input"), status=el("status"), apply=el("apply"), review=el("review"), fields=el("columns"), details=el("details");
      const call=(name,...args)=>syscall("system.invokeFunction","notion-db-import."+name,...args);
      let gen=0, bytes, token, applying=false;
      const message=e=>String(e && e.message || e);
      function invalidate(){token=undefined;apply.disabled=true;}
      async function clear(){if(applying)return;const g=++gen;bytes=undefined;input.value="";invalidate();review.disabled=true;fields.hidden=true;details.hidden=true;await call("reset");if(g===gen)status.textContent=labels.empty;}
      input.addEventListener("cancel",()=>clear().catch(e=>status.textContent=message(e)));
      el("cancel").onclick=()=>clear().catch(e=>status.textContent=message(e));
      async function run(rules,g){
        invalidate();review.disabled=true;status.textContent=labels.checking;
        try{
          const p=await call("preview",bytes,rules,lang);if(g!==gen)return;
          fields.replaceChildren(Object.assign(document.createElement("legend"),{textContent:labels.review}));
          for(const item of p.columns){
            const l=document.createElement("label");l.textContent=item.label+" ";
            const s=document.createElement("select");s.dataset.key=item.key;
            for(const k of ["text","number","check","url","date","select","relation"]){const o=document.createElement("option");o.textContent=labels["kind."+k] || k;o.value=k;s.append(o);}
            s.value=item.kind;s.onchange=()=>{invalidate();status.textContent=labels.changed;};l.append(s);fields.append(l,document.createElement("br"));
          }
          fields.hidden=!p.columns.length;details.hidden=false;details.open=p.warningCount>0;
          el("result").textContent=p.paths.join("\\n")+(p.warningCount?"\\n\\n"+format("warnings",{count:p.warningCount})+"\\n"+p.warnings.join("\\n"):"");
          status.textContent=format("summary",{rows:p.rowCount,files:p.paths.length,warnings:p.warningCount});
          token=p.token;apply.disabled=!p.writable;if(!p.writable)status.textContent+=" "+labels.previewOnly;
        }catch(e){if(g===gen)status.textContent=message(e);}
        finally{if(g===gen)review.disabled=!bytes;}
      }
      input.onchange=async()=>{
        const g=++gen,file=input.files[0];bytes=undefined;invalidate();fields.hidden=true;details.hidden=true;review.disabled=true;
        try{
          await call("reset");
          if(!file||g!==gen)return;
          if(file.size>${LIMIT}){status.textContent=labels.sizeLimit;return;}
          const data=new Uint8Array(await file.arrayBuffer());if(g!==gen)return;
          bytes=data;await run({},g);
        }catch(e){if(g===gen)status.textContent=message(e);}
      };
      review.onclick=()=>run(Object.fromEntries([...fields.querySelectorAll("select")].map(s=>[s.dataset.key,s.value])),++gen);
      apply.onclick=async()=>{
        if(token===undefined||applying)return;
        const t=token;invalidate();applying=true;input.disabled=true;review.disabled=true;el("cancel").disabled=true;
        try{status.textContent=await call("apply",t,lang);}
        catch(e){status.textContent=message(e);}
        finally{applying=false;input.disabled=false;el("cancel").disabled=false;}
      };
    `
  };
}
