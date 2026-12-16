/**
 * Offline Notion Markdown & CSV converter, Node.js >=24.
 * The browser plug never imports this file. No network or live Space API.
 */
import { openAsBlob } from "node:fs";
import { link, mkdir, mkdtemp, open, readFile, rm, rmdir, stat, unlink } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { BlobReader, ZipReader, type FileEntry } from "@zip.js/zip.js";
import { pathParts, planEntries, type Rules } from "./plan.ts";

const MiB = 1024 ** 2, GiB = 1024 ** 3;
const MAX_ZIP = 4 * GiB, MAX_EXPANDED = 8 * GiB;
const MAX_ENTRIES = 50_000, MAX_PARTS = 32;
const MAX_TEXT = 8 * MiB, MAX_CSV_TOTAL = 16 * MiB, MAX_IMAGE = 512 * MiB;
const MAX_DIRECTORY = 32 * MiB;
const usage = "node large-zip.ts EXPORT.zip [--out NEW_FOLDER [--rules rules.json]]";
const abort = new AbortController();
const signal = abort.signal;

type Kind = "images" | "markdown" | "csv" | "parts" | "other";
function kind(name:string):Kind {
  if (/\.(png|jpe?g|gif|webp)$/i.test(name)) return "images";
  if (/\.(md|markdown)$/i.test(name)) return "markdown";
  if (/\.csv$/i.test(name)) return "csv";
  if (/\.zip$/i.test(name)) return "parts";
  return "other";
}

function inventory() {
  const group = () => ({ files:0, bytes:0 });
  return {
    entries:0, expandedBytes:0, largestBytes:0,
    images:group(), markdown:group(), csv:group(), parts:group(), other:group(),
  };
}

// zip.js reads a central directory in one request. Bound it *before*
// allocation even if the metadata in an otherwise small ZIP is malformed.
export class DiskReader extends BlobReader {
  metadataBudget?:{ remaining:number };
  async readUint8Array(start:number, length:number) {
    signal.throwIfAborted();
    if (!Number.isSafeInteger(start) || start < 0 || !Number.isSafeInteger(length) ||
        length < 0 || length > MAX_DIRECTORY || start > this.size || length > this.size - start) throw Error("Invalid ZIP offset or directory exceeds 32 MiB");
    if (this.metadataBudget && (this.metadataBudget.remaining -= length) < 0)
      throw Error("ZIP directory reads exceed 64 MiB in total");
    return super.readUint8Array(start, length);
  }
}

class Archive {
  totals = inventory();
  files = new Map<string,FileEntry>();
  private names = new Set<string>();
  private budget = { remaining:64 * MiB };
  private readers:ZipReader<Blob>[] = [];

  async scan(path:string) {
    if (!(await stat(path)).isFile()) throw Error("Expected a ZIP file");
    const data = await openAsBlob(path);
    if (data.size > MAX_ZIP) throw Error("ZIP exceeds 4 GiB");
    const disk = new DiskReader(data);
    disk.metadataBudget = this.budget;
    const reader = new ZipReader(disk, { useWebWorkers:false });
    this.readers.push(reader);
    const t = this.totals;
    for await (const e of reader.getEntriesGenerator()) {
      signal.throwIfAborted();
      if (++t.entries > MAX_ENTRIES) throw Error("More than 50,000 ZIP entries");
      const name = e.directory ? e.filename.replace(/\/$/, "") : e.filename;
      pathParts(name);
      const key = name.normalize("NFC").toLowerCase();
      const type = (e.externalFileAttributes >>> 16) & 0xf000;
      if (type === 0xa000 || e.encrypted) throw Error("Symbolic link or encrypted ZIP member");
      // Identical directory declarations can recur in different Notion parts.
      if (e.directory) continue;
      if (this.names.has(key)) throw Error("Archive paths collide");
      this.names.add(key);
      const n = e.uncompressedSize;
      if (!Number.isSafeInteger(n) || n < 0 || t.expandedBytes + n > MAX_EXPANDED)
        throw Error("Invalid ZIP size or expansion exceeds 8 GiB");
      t.expandedBytes += n;
      t.largestBytes = Math.max(n, t.largestBytes);
      const bucket = t[kind(name)];
      bucket.files++;
      bucket.bytes += n;
      this.files.set(name, e);
    }
    disk.metadataBudget = undefined;
    return data.size;
  }

  async close() {
    for (const r of this.readers) await r.close();
  }
}

async function extract(entry:FileEntry, consume:(bytes:Uint8Array)=>void|Promise<void>) {
  let count = 0;
  await entry.getData(new WritableStream<Uint8Array>({
    async write(chunk) {
      signal.throwIfAborted();
      count += chunk.byteLength;
      if (count > entry.uncompressedSize) throw Error("ZIP actual expansion exceeds declared length");
      await consume(chunk);
    }
  }), { checkSignature:true, signal });
  if (count !== entry.uncompressedSize) throw Error("ZIP size mismatch");
}

async function textBytes(e:FileEntry) {
  if (e.uncompressedSize > MAX_TEXT) throw Error("Markdown or CSV exceeds 8 MiB");
  const result = new Uint8Array(e.uncompressedSize);
  let offset = 0;
  await extract(e, chunk => {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  });
  return result;
}

// Return only the signature used by the shared planner, never the full asset.
async function spool(e:FileEntry, file:string) {
  const out = await open(file, "wx", 0o600);
  const prefix = new Uint8Array(Math.min(12, e.uncompressedSize));
  let offset = 0;
  try {
    await extract(e, async chunk => {
      if (offset < prefix.length) prefix.set(chunk.subarray(0, prefix.length-offset), offset);
      await out.writeFile(chunk);
      offset += chunk.byteLength;
    });
  } finally { await out.close(); }
  return prefix;
}

// Only the recognized single-level Notion wrapper is supported, not general
// recursive extraction. Numbering, input names and budgets span all parts.
async function unwrap(outer:Archive, inner:Archive, work:string) {
  if (!outer.totals.parts.files) return outer;
  if (outer.files.size > MAX_PARTS || outer.totals.parts.bytes > MAX_ZIP)
    throw Error("More than 32 parts or 4 GiB of inner ZIPs");
  let prefix:string|undefined;
  const parts = new Map<number,FileEntry>();
  for (const [name,e] of outer.files) {
    const m = /^([^/]+)-Part-([0-9]{1,3})\.zip$/i.exec(name);
    if (!m || (prefix !== undefined && m[1] !== prefix) || parts.has(Number(m[2])))
      throw Error("Expected only numbered ZIPs of the same Notion export");
    prefix = m[1];
    parts.set(Number(m[2]),e);
  }
  for (let i=1;i<=parts.size;i++) {
    const e = parts.get(i);
    if (!e) throw Error("Missing or nonconsecutive Notion ZIP part");
    const file = join(work, "part-" + i);
    await spool(e,file);
    await inner.scan(file);
    if (inner.totals.parts.files) throw Error("Multiple levels of nested ZIPs are unsupported");
  }
  return inner;
}

// Reserve a new private directory and exclusively create all files. Remove
// only our own outputs on failure; never recursively delete the chosen path.
class Stage {
  root:string;
  work = "";
  private folders = new Set<string>();
  private written:string[] = [];
  constructor(root:string) { this.root = resolve(root); }

  async reserve() {
    await mkdir(this.root, { mode:0o700 });
    this.folders.add(this.root);
    this.work = await mkdtemp(join(this.root, ".working-"));
  }

  private async ensure(dir:string) {
    if (this.folders.has(dir)) return;
    await this.ensure(dirname(dir));
    await mkdir(dir, { mode:0o700 });
    this.folders.add(dir);
  }

  async write(path:string, value:string, asset = false) {
    signal.throwIfAborted();
    pathParts(path);
    const dest = join(this.root, path);
    await this.ensure(dirname(dest));
    if (asset) {
      // Hard-link the checked image in the same filesystem, exclusively.
      await link(value, dest);
      this.written.push(dest);
    } else {
      const f = await open(dest, "wx", 0o600);
      this.written.push(dest);
      try { await f.writeFile(value); } finally { await f.close(); }
    }
  }

  async discardWork() {
    if (this.work) await rm(this.work, { recursive:true, force:true });
  }

  async rollback() {
    const failed:string[] = [];
    await this.discardWork().catch(() => failed.push(this.work));
    for (const p of this.written.reverse()) await unlink(p).catch(() => failed.push(p));
    for (const d of [...this.folders].reverse()) await rmdir(d).catch(() => failed.push(d));
    if (failed.length) console.error("Incomplete cleanup:", JSON.stringify(failed));
  }
}

async function convert(source:Archive, stage:Stage, rules:Rules) {
  const t = source.totals;
  if (t.csv.bytes > MAX_CSV_TOTAL || t.csv.files > 1000) throw Error("CSV exceeds 16 MiB total or 1,000 tables");
  const files = new Map<string,Uint8Array>(), images = new Map<string,string>();
  const warnings:string[] = [];
  for (const [name,e] of source.files) {
    signal.throwIfAborted();
    switch (kind(name)) {
      case "images": {
        if (e.uncompressedSize > MAX_IMAGE) throw Error("Image exceeds 512 MiB");
        const temp = join(stage.work, "image-" + images.size);
        images.set(name, temp);
        files.set(name, await spool(e,temp));
        break;
      }
      case "csv": files.set(name, await textBytes(e)); break;
      case "markdown": files.set(name, new Uint8Array()); break;
      default: warnings.push("Skipped unsupported attachment: " + name);
    }
  }

  const { plan,assets,pages,pageData } = planEntries(files, rules, warnings, true);
  const known = new Set(plan.columns.map(c => c.key));
  if (Object.keys(rules).some(k => !known.has(k))) throw Error("Unknown CSV column in rules");
  const paths:string[] = [];
  for (const [name,path] of assets) {
    await stage.write(path, images.get(name)!, true);
    paths.push(path);
  }
  for (const [name,path] of pages) {
    const md = pageData(name, await textBytes(source.files.get(name)!));
    await stage.write(path + ".md", md);
    paths.push(path + ".md");
  }
  for (const change of plan.changes) {
    if (!change.page || typeof change.data !== "string") throw Error("Unexpected planner output");
    await stage.write(change.path + ".md", change.data);
    paths.push(change.path + ".md");
  }
  return {
    paths, warnings, columns:plan.columns, records:plan.rowCount, files:paths.length,
    importedImages:assets.size, skippedImages:t.images.files - assets.size,
    unsupportedFiles:t.other.files,
  };
}

async function main() {
  const { values,positionals } = parseArgs({ allowPositionals:true, options:{
    out:{type:"string"}, rules:{type:"string"}, help:{type:"boolean"}
  } });
  if (values.help) { console.log(usage); return; }
  if (positionals.length !== 1 || values.out === "" || (values.rules !== undefined && !values.out)) throw Error(usage);
  let rules:Rules = {};
  if (values.rules !== undefined) {
    const st = await stat(values.rules);
    if (!st.isFile() || st.size > MiB) throw Error("Expected a rules JSON file <= 1 MiB");
    rules = JSON.parse(await readFile(values.rules,"utf8"));
    if (!rules || typeof rules !== "object" || Array.isArray(rules) ||
        Object.values(rules).some(v => typeof v !== "string")) throw Error("Expected column rules object");
  }
  const outer = new Archive(), inner = new Archive();
  const stage = values.out ? new Stage(values.out) : undefined;
  try {
    const zipBytes = await outer.scan(positionals[0]);
    if (!stage) {
      console.log(JSON.stringify({ zipBytes, outer:outer.totals, inventoryOnly:true }, null, 2));
      return;
    }
    await stage.reserve();
    const source = await unwrap(outer, inner, stage.work);
    const result = await convert(source, stage, rules);
    await stage.discardWork();
    const summary = { zipBytes, parts:outer.totals.parts.files, contents:source.totals,
      records:result.records, files:result.files, warnings:result.warnings.length,
      importedImages:result.importedImages, skippedImages:result.skippedImages,
      unsupportedFiles:result.unsupportedFiles };
    await stage.write("report.json", JSON.stringify({...summary,...result},null,2)+"\n");
    signal.throwIfAborted();
    console.log(JSON.stringify(summary, null, 2));
  } catch (err) {
    await stage?.rollback();
    throw err;
  } finally {
    await inner.close();
    await outer.close();
  }
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) {
  for (const sig of ["SIGINT","SIGTERM"] as const) process.on(sig, () => abort.abort());
  main().catch(err => {
    console.error(signal.aborted ? "Import cancelled" : JSON.stringify(String(err.message ?? err)));
    process.exitCode = signal.aborted ? 130 : 1;
  });
}
