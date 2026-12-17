import { test } from "node:test";
import assert from "node:assert/strict";
import { ZipWriter, Uint8ArrayWriter, TextReader } from "@zip.js/zip.js";
import { messages } from "./messages.generated.ts";
import { translator, panelLanguage, panelScriptMessages } from "./locale.ts";
import { parseCSV, planZip } from "./plan.ts";
import { panel, preview, apply, reset } from "./plug.ts";
import { writeNewFiles, type Syscall } from "./write-plan.ts";

test("explicit language wins; auto accepts only known language codes and defaults to English", async () => {
  const resolve = (config: unknown, responses: unknown) => panelLanguage(async (name, key) => {
    if (name === "config.get" && key === "notionDB.language") return config;
    if (name === "event.dispatch" && key === "notionDB:language") return responses;
    throw Error("unexpected syscall");
  });
  assert.equal(await resolve("ja", ["en"]), "ja");
  assert.equal(await resolve("en", ["ja"]), "en");
  assert.equal(await resolve("auto", [null, "ja"]), "ja");
  assert.equal(await resolve(undefined, ["ja"]), "ja");
  assert.equal(await resolve("es", ["invalid"]), "en");
  assert.equal(await resolve(undefined, []), "en");
  assert.equal(await panelLanguage(async () => {throw Error("not installed");}), "en");
});

test("missing Japanese label falls back; placeholder-like names are not reinterpreted", () => {
  const saved = messages.ja.file;
  try {
    Reflect.deleteProperty(messages.ja, "file");
    assert.equal(translator("ja")("file"), "ZIP file");
    assert.equal(JSON.parse(panelScriptMessages("ja")).file, "ZIP file");
  } finally {
    Reflect.set(messages.ja, "file", saved);
  }
  const path = "Delete/{count}/$&/Table";
  assert.equal(translator("ja")("exists", {path}), "保存先に同名ファイルがあります: " + path);
});

async function table() {
  const writer = new ZipWriter(new Uint8ArrayWriter(), {useWebWorkers:false});
  await writer.add("Delete.csv", new TextReader("Table,Amount,Date\nGallery,unknown,2026-12-16"), {level:0});
  await writer.add("Clear.md", new TextReader("Refresh preview"), {level:0});
  return writer.close();
}

test("the same import produces byte-identical pages, paths and values in both languages", async () => {
  const bytes = await table();
  const rules = {"Delete.csv#1":"number"} as const;
  const ja = await planZip(bytes, rules, "ja");
  const en = await planZip(bytes, rules, "en");
  assert.deepEqual(ja.changes, en.changes);
  assert.deepEqual(ja.columns, en.columns);
  assert.equal(ja.columns[0].label, "Delete / Table");
  assert.ok(ja.changes.some(c => String(c.data).includes("Refresh preview")));
  assert.match(ja.warnings.join("\n"), /変換できなかった値を保持しました: Delete 2行目 \/ Amount/);
  assert.match(en.warnings.join("\n"), /Unconverted value retained: Delete row 2 \/ Amount/);
  assert.throws(() => parseCSV("x,y\nz", "ja"), /CSV の列数が揃っていません/);
});

test("ZIP panel uses localized controls without changing type keys; read-only never writes", async t => {
  let language = "ja", mode = "rw";
  const calls: string[] = [];
  const host = globalThis as typeof globalThis & {syscall?:Syscall};
  const old = host.syscall;
  t.after(() => { reset(); if (old) host.syscall = old; else delete host.syscall; });
  host.syscall = async name => {
    calls.push(name);
    if (name === "config.get") return "auto";
    if (name === "event.dispatch") return [language];
    if (name === "system.getMode") return mode;
    if (name === "space.listFiles") return [];
    throw Error("unexpected syscall " + name);
  };
  const jp = await panel();
  assert.match(jp.html, /ZIP ファイル/);
  assert.match(jp.html, /プレビューを更新/);
  assert.match(jp.script!, /"kind.date":"日付"/);
  assert.match(jp.script!, /o.value=k/);
  language = "en";
  assert.match((await panel()).html, /Refresh preview/);
  const p = await preview(await table(), {}, "ja");
  assert.equal(p.columns[2].kind, "date");
  mode = "ro";
  language = "ja";
  assert.match((await panel()).html, /読み取り専用/);
  await assert.rejects(apply(p.token, "ja"), /読み取り専用/);
  await assert.rejects(apply(p.token, "ja"), /最新のプレビュー/);
  assert.ok(!calls.includes("space.writeFile"));
});

test("localized collision and rollback preserve paths and refuse overwrites", async () => {
  const call: Syscall = async name => {
    if (name === "system.getMode") return "rw";
    if (name === "space.listFiles") return [{name:"table.md"}];
    throw Error("unexpected syscall");
  };
  await assert.rejects(writeNewFiles(call, [{path:"table", data:"Delete", page:true}], "ja"),
    /同名ファイルがあります: table.md\n新規ファイル0件の作成を取り消しました。/);
});
