const fs = require("node:fs/promises");
const path = require("node:path");
const assert = require("node:assert/strict");
const {chromium}=require(process.env.PLAYWRIGHT_MODULE);
(async()=>{
 const b=await chromium.launch({...(process.env.CHROMIUM_BINARY ? {executablePath:process.env.CHROMIUM_BINARY} : {}),args:["--no-sandbox"]});
 try {
 const p=await b.newPage();
 p.on("console",m=>console.log(m.type(),m.text().slice(0,250)));
 await p.goto(process.env.SB_URL);
 await p.locator("input[name=username]").fill("probe");
 await p.locator("input[name=password]").fill("fictional-local-probe-4321");
 await p.getByRole("button",{name:"Sign in"}).click();
 await p.getByText("PASS: column edit planning, defaults, conflicts, conversion counts and false checkbox.",{exact:false}).waitFor({timeout:20000});
 console.log("PASS: column edit planning, defaults, conflicts, conversion counts and false checkbox.");
 const button=n=>p.getByRole("button",{name:n,exact:true});
 const pick=async n=>{await p.getByText(n,{exact:true}).last().click({timeout:8000});};
 const enter=async v=>{await p.locator(".sb-prompt-input").fill(v);await p.locator(".sb-prompt").getByRole("button",{name:/^Ok/}).click();};
 const file=n=>path.join(process.env.SB_SPACE,"Databases/test/Records",n+".md");
 await button("New record").click();
 await pick("Starter");
 await enter("Fiction");
 await p.getByText("A record with this name already exists",{exact:false}).waitFor({timeout:8000});
 assert.match(await fs.readFile(file("Fiction"),"utf8"),/# Preserve me/);
 await button("New record").click();
 await pick("Starter");
 await enter("Fiction II");
 for(let i=0;i<40;i++){try{await fs.access(file("Fiction II"));break}catch{await new Promise(r=>setTimeout(r,250));}}
 assert.match(await fs.readFile(file("Fiction II"),"utf8"),/col_example: Open[\s\S]*# Fiction/);
 console.log("PASS: real template picker creates a record with defaults and body; duplicate preserves original.");

 const rename=async ()=>{
   await button("Settings").click();
   await pick("Example (col_example)");
   await pick("Edit options");
   await pick("Open");
   await pick("Rename option");
   await enter("Ready");
   await p.getByText("This change affects 2 existing record(s). Apply it?",{exact:true}).waitFor({timeout:8000});
 };
 const original=await fs.readFile(file("Fiction"),"utf8");
 await rename();
 await p.getByRole("button",{name:/^Cancel/}).click();
 assert.equal(await fs.readFile(file("Fiction"),"utf8"),original);
 await rename();
 await p.getByRole("button",{name:/^Ok/}).click();
 await p.getByText("Database updated",{exact:true}).waitFor({timeout:8000});
 const updated=await fs.readFile(file("Fiction"),"utf8");
 assert.match(updated,/col_example: Ready/);
 assert.match(updated,/keep: true/);
 assert.match(updated,/# Preserve me/);
 const typeChange=async()=>{
   await button("Settings").click();
   await pick("Example (col_example)");
   await pick("Change type");
   await pick("number");
   await p.getByText("2 record(s) and 1 template(s) cannot be converted",{exact:false}).waitFor({timeout:8000});
 };
 await typeChange();
 await p.getByRole("button",{name:/^Cancel/}).click();
 assert.equal(await fs.readFile(file("Fiction"),"utf8"),updated);
 await typeChange();
 await p.getByRole("button",{name:/^Ok/}).click();
 await p.getByText("Database updated",{exact:true}).last().waitFor({timeout:8000});
 await p.waitForFunction(()=>!document.querySelector(".sb-prompt"));
 let converted;
 for(let i=0;i<40;i++){
   converted=await fs.readFile(file("Fiction"),"utf8");
   if(converted.includes("notionDBPreviousValues"))break;
   await new Promise(r=>setTimeout(r,250));
 }
 assert.doesNotMatch(converted,/^col_example:/m);
 assert.match(converted,/notionDBPreviousValues:\s+col_example: Ready/);
 assert.match(converted,/# Preserve me/);
 console.log("PASS: confirmed option rename preserves body; type conversion previews, cancels, and confirms with original-value backups.");

 if (process.env.SB_READONLY_URL) {
   const read = await b.newPage();
   await read.goto(process.env.SB_READONLY_URL);
   const before=await fs.readFile(file("Fiction"),"utf8");
   await read.getByRole("button",{name:"Settings",exact:true}).click();
   await read.getByText("Space is read-only",{exact:false}).waitFor({timeout:8000});
   assert.equal(await fs.readFile(file("Fiction"),"utf8"),before);
   console.log("PASS: read-only space rejects edit entry point and keeps record bytes.");
 }

 } finally {await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
