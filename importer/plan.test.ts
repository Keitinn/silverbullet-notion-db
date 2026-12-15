import test from "node:test";
import assert from "node:assert/strict";
import { ZipWriter, Uint8ArrayWriter, TextReader } from "@zip.js/zip.js";
import { LIMIT, inert, parseCSV, planZip } from "./plan.ts";
async function fixture(files:Record<string,string>){
  const writer=new ZipWriter(new Uint8ArrayWriter(),{useWebWorkers:false});
  for(const [path,body] of Object.entries(files))await writer.add(path,new TextReader(body),{level:0});
  return await writer.close();
}
test("CSV BOM, quoted comma, quotes and newline",()=>{
  assert.deepEqual(parseCSV('\uFEFFName,Notes\r\n"Moon, rock","A ""quote""\nB"'), [["Name","Notes"],["Moon, rock",'A "quote"\nB']]);
  assert.throws(()=>parseCSV("x,y\nrow"));
  assert.throws(()=>parseCSV('a,b\n"bad'));
});
test("writes plan, typed fields, ordinary Markdown and data-only DB definition",async()=>{
  const result=await planZip(await fixture({"Archive/Team.md":"# Team\n\nPlain **text**.","Archive/Tasks.csv":"Title,Number,Done,Date,Site\r\nEmber,12.5,true,2026-12-15,https://example.com\nAsh,0,false,2026-12-16,https://example.org"}));
  assert.equal(result.rowCount,2);
  const record=String(result.changes.find(x=>x.path.includes("/Records/2-ash"))?.data);
  assert.match(record,/col_2_number: 0/);
  assert.match(record,/col_3_done: false/);
  assert.match(record,/col_4_date: "2026-12-16"/);
  assert.ok(result.changes.every(x=>x.path.startsWith("Databases/")));
  const hub=String(result.changes.find(x=>x.path==="Databases/import-1-tasks")?.data);
  assert.match(hub,/dbTag: "notion-db\/import-1-tasks"/);
  assert.match(hub,/dbColumns: \[.*"kind":"number"/);
  assert.doesNotMatch(hub,/space-lua|notionDB[.]register/);
  assert.match(String(result.changes.find(x=>x.path.includes("/Pages/"))?.data),/Plain \*\*text\*\*/);
});
test("explicit type override preserves malformed values",async()=>{
  const bytes=await fixture({"List.csv":"Name,Amount\nFiction,unknown"});
  const result=await planZip(bytes,{"List.csv#1":"number"});
  assert.equal(result.warnings.length,1);
  assert.match(String(result.changes.find(x=>x.path.includes("/Records/"))?.data),/col_2_amount_raw: "unknown"/);
});
test("size gate, archive exclusions and content hygiene",async()=>{
  await assert.rejects(planZip(new Uint8Array(LIMIT+1)),/16 MiB/);
  await assert.rejects(planZip(await fixture({"old.zip":"not opened"})),/Nested ZIP/);
  await assert.rejects(planZip(await fixture({"a/Oak.md":"A","a/OAK.md":"B"})),/collide/);
  const cleaned=inert("# Heading\n\n<em>ordinary</em>\n\n\x60\x60\x60typescript\nlesson\n\x60\x60\x60");
  assert.match(cleaned,/^# Heading/);assert.doesNotMatch(cleaned,/typescript|<em>/);
});
test("only uniquely identified CSV record relations get a target; unresolved originals stay",async()=>{
  const a="0123456789abcdef0123456789abcdef", b="fedcba9876543210fedcba9876543210";
  const good="https://www.notion.so/Good-"+a, missing="https://www.notion.so/Missing-"+b;
  const bytes=await fixture({"Related.csv":"Name\n"+good,"Main.csv":'Name,People\nOak,"'+good+', '+missing+'"'});
  const r=await planZip(bytes,{"Main.csv#1":"relation"});
  const main=r.changes.find(x=>x.path.includes("import-2-main/Records/"));
  const hub=r.changes.find(x=>x.path==="Databases/import-2-main");
  assert.match(String(main?.data),/\[\[Databases\/import-1-related\/Records\//);
  assert.match(String(main?.data),/col_2_people_raw: /);
  assert.match(String(hub?.data),/"target":"notion-db\/import-1-related"/);
  assert.ok(r.warnings.some(w=>w.includes("Unresolved")));
});
test("image syntax without verified local asset cannot fetch a remote preview",async()=>{
  const bytes=await fixture({"Picture.md":"![No](https://example.com/p.png)\n![Reference][img]\n[img]: https://example.com/ref.png\n![Titled](<https://example.com/other.png> \"title\")"});
  const r=await planZip(bytes);
  const body=String(r.changes.find(x=>x.path.includes("/Pages/"))?.data);
  assert.doesNotMatch(body,/!\[/);
  assert.match(body,/&#33;\[Reference\]/);
});
