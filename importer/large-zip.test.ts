import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile, symlink } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { ZipWriter, Uint8ArrayWriter, Uint8ArrayReader } from "@zip.js/zip.js";
import { DiskReader } from "./large-zip.ts";
import { planEntries, planZip } from "./plan.ts";

const run = promisify(execFile);
const cli = join(import.meta.dirname, "large-zip.ts");
const png = new Uint8Array([137,80,78,71,13,10,26,10,1,2,3]);

async function zip(entries:Record<string,string|Uint8Array>) {
  const w = new ZipWriter(new Uint8ArrayWriter(), { useWebWorkers:false });
  for (const [name,body] of Object.entries(entries)) {
    const bytes = typeof body === "string" ? Buffer.from(body) : body;
    await w.add(name,new Uint8ArrayReader(bytes),{ level:6 });
  }
  return w.close();
}

async function setup(t:TestContext) {
  const root = await mkdtemp(join(tmpdir(),"notion-large-"));
  t.after(() => rm(root,{recursive:true,force:true}));
  const input = join(root,"input file.zip"), out = join(root,"fresh");
  const execute = async (...args:string[]) => {
    const {stdout} = await run(process.execPath,[cli,input,...args]);
    return JSON.parse(stdout);
  };
  return {root,input,out,execute,convert:(...args:string[])=>execute("--out",out,...args)};
}

test("inventory is read-only; CLI output equals browser plan byte for byte",async t => {
  const {root,input,out,execute,convert} = await setup(t);
  const id = "abcd".repeat(8), url = "https://www.notion.so/Person-"+id;
  const bytes = await zip({
    "Images/x.png":png, "Images/oops.png":"bad", "ignored.pdf":"skip",
    ["Person "+id+".md"]:"# Fiction\n![OK](Images/x.png)\n![external](https://example.invalid/image)\n${noop}",
    "People.csv":"Name\n"+url,
    "Jobs.csv":"Name,Owner,Hours\nTree,"+url+",12\n",
  });
  const rules = {"Jobs.csv#1":"relation"} as const;
  await writeFile(input,bytes);
  const inv = await execute();
  assert.equal(inv.outer.entries,6);
  assert.equal(inv.outer.other.files,1);
  assert.doesNotMatch(JSON.stringify(inv), /Person|Images/);
  assert.deepEqual(await readdir(root),["input file.zip"]);
  const overrides = join(root,"rules.json");
  await writeFile(overrides,JSON.stringify(rules));
  const result = await convert("--rules",overrides);
  const want = await planZip(bytes,rules);
  assert.equal(result.records,2);
  assert.equal(result.files,want.changes.length);
  assert.equal(result.skippedImages,1);
  assert.equal(result.unsupportedFiles,1);
  const report = JSON.parse(await readFile(join(out,"report.json"),"utf8"));
  assert.deepEqual(report.columns,want.columns);
  assert.deepEqual(report.warnings,want.warnings);
  assert.deepEqual((await readdir(out)).sort(),["Databases","report.json"]);
  for (const c of want.changes) {
    const path = c.path+(c.page?".md":"");
    assert.ok(report.paths.includes(path));
    assert.deepEqual(await readFile(join(out,path)),Buffer.from(c.data as Uint8Array));
  }
  const original = await readFile(join(out,"report.json"));
  await assert.rejects(convert(),/EEXIST/);
  assert.deepEqual(await readFile(join(out,"report.json")),original);
  assert.deepEqual(await readFile(input),Buffer.from(bytes));
});

test("numbered parts are joined in order, preserving cross-part image links",async t => {
  const {input,out,convert} = await setup(t);
  await writeFile(input,await zip({
    "Export-test-Part-2.zip":await zip({"Folder/x.png":png}),
    "Export-test-Part-1.zip":await zip({"Folder/page.md":"![Local](x.png)"}),
  }));
  const result = await convert();
  assert.equal(result.parts,2);
  const page = await readFile(join(out,"Databases/Notion Import/Pages/1-page.md"),"utf8");
  assert.match(page,/!\[Local\]\(\/Databases\/Notion%20Import\/Assets\/1-x.png\)/);
});

test("unexpected, missing, duplicate and recursive parts refuse partial conversion",async t => {
  const {root,input,convert} = await setup(t);
  const part = await zip({"a.md":"test"});
  for (const files of [
    {"other.zip":part},
    {"Test-Part-1.zip":part,"Test-Part-3.zip":part},
    {"Test-Part-1.zip":part,"Test-Part-2.zip":part},
    {"Test-Part-1.zip":await zip({"Again-Part-1.zip":part})},
  ] as Record<string,Uint8Array>[]) {
    await writeFile(input,await zip(files));
    await assert.rejects(convert(),/numbered ZIPs|Missing|collide|Multiple levels/);
    assert.deepEqual(await readdir(root),["input file.zip"]);
  }
});

test("failure after first valid page and asset rolls back only new files; retry works",async t => {
  const {root,input,out,convert} = await setup(t);
  const live = join(root,"existing");
  await mkdir(live);
  const original = join(live,"important.md");
  await writeFile(original,"existing content");
  await writeFile(input,await zip({"image.png":png,"good.md":"hello","bad.md":new Uint8Array([255])}));
  await assert.rejects(convert(),/encoded data|UTF-8/i);
  assert.deepEqual((await readdir(root)).sort(),["existing","input file.zip"]);
  assert.equal(await readFile(original,"utf8"),"existing content");
  await writeFile(input,await zip({"good.md":"hello"}));
  await symlink(live,out,"dir");
  await assert.rejects(convert(),/EEXIST/);
  assert.deepEqual(await readdir(live),["important.md"]);
  await rm(out);
  assert.equal((await convert()).files,1);
});

test("bound directory reads and fail closed on invalid column rules or text size",async t => {
  const {root,input,convert} = await setup(t);
  const reader = new DiskReader(new Blob(["test"]));
  await assert.rejects(reader.readUint8Array(0,33*1024**2),/directory/);
  await assert.rejects(reader.readUint8Array(-1,1),/offset/);
  await assert.rejects(reader.readUint8Array(2,3),/offset/);
  reader.metadataBudget = { remaining:1 };
  await assert.rejects(reader.readUint8Array(0,2),/64 MiB/);
  const rules = join(root,"rules.json");
  await writeFile(rules,'{"Unknown.csv#0":"text"}');
  await writeFile(input,await zip({"People.csv":"Name\nOrchid"}));
  await assert.rejects(convert("--rules",rules),/Unknown CSV column/);
  await writeFile(input,await zip({"large.md":new Uint8Array(8*1024**2+1)}));
  await assert.rejects(convert(),/exceeds 8 MiB/);
  assert.deepEqual((await readdir(root)).sort(),["input file.zip","rules.json"]);
});

test("more than 1,800 entries can be inventoried and converted; browser limits remain",async t => {
  const {input,convert} = await setup(t);
  const files:Record<string,string> = {"one.md":"one"};
  for(let i=0;i<1800;i++) files[i+".txt"]="x";
  const bytes = await zip(files);
  await writeFile(input,bytes);
  const result = await convert();
  assert.equal(result.files,1);
  assert.equal(result.unsupportedFiles,1800);
  await assert.rejects(planZip(bytes),/Too many archive entries/);
});

test("offline record budget differs from the existing browser budget", async () => {
  const csv = "Name\n" + "Example\n".repeat(8001);
  const files = new Map([["Many.csv", Buffer.from(csv)]]);
  assert.equal(planEntries(files,{},[],true).plan.rowCount,8001);
  await assert.rejects(planZip(await zip({"Many.csv":csv})),/Too many rows/);
  files.set("Many.csv",Buffer.from("Name\n"+"x\n".repeat(50001)));
  assert.throws(()=>planEntries(files,{},[],true),/Too many rows/);
});

test("empty or unsupported-only archive and duplicate source names leave no stage", async t => {
  const {root,input,convert} = await setup(t);
  for (const files of [{},{"only.pdf":"document"},{"A.md":"one","a.md":"two"}] as Record<string,string>[]) {
    await writeFile(input,await zip(files));
    await assert.rejects(convert(),/No supported|collide/);
    assert.deepEqual(await readdir(root),["input file.zip"]);
  }
});
