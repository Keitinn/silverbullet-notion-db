import type { Change } from "./plan.ts";

export type Syscall = (name: string, ...args: unknown[]) => Promise<unknown>;

type Metadata = { created: number; lastModified: number; size: number };
type Entry = { name: string; data: Uint8Array; receipt: Metadata };
const canonical = (name: string) => name.normalize("NFC").toLowerCase();
const diskName = ({path,page}: Change) => path+(page?".md":"");
const errorText = (err: unknown) => err instanceof Error ? err.message : String(err);
const encoder = new TextEncoder();

async function existingNames(call: Syscall) {
  const files = await call("space.listFiles") as {name:string}[];
  return new Set(files.map(file=>canonical(file.name)));
}

export async function assertNoCollision(call: Syscall, files: Change[]) {
  const names = await existingNames(call);
  const parents=new Set<string>();
  function addParents(name: string) {
    while(name.includes("/")){
      name=name.slice(0,name.lastIndexOf("/"));
      parents.add(name);
    }
  }
  for(const name of names) addParents(name);
  for (const change of files) {
    const name = canonical(diskName(change));
    if(names.has(name)) throw Error("Destination already exists: "+name);
    // Reject either a file at an ancestor or descendants of this file.
    if(parents.has(name)) throw Error("Destination folder conflicts: "+name);
    let path=name;
    while(path.includes("/")){
      path=path.slice(0,path.lastIndexOf("/"));
      if(names.has(path)) throw Error("Destination folder conflicts: "+path);
    }
    names.add(name);
    addParents(name);
  }
}

function usableMeta(value: unknown): value is Metadata {
  if(!value || typeof value!=="object") return false;
  const meta=value as Metadata;
  return [meta.created,meta.lastModified,meta.size].every(n=>Number.isSafeInteger(n)&&n>=0);
}

function revisionMatches(current: unknown, entry: Entry) {
  return usableMeta(current)
    && current.created===entry.receipt.created
    && current.lastModified===entry.receipt.lastModified
    && current.size===entry.receipt.size;
}

function bytesMatch(a: unknown, b: Uint8Array) {
  return a instanceof Uint8Array && a.byteLength===b.byteLength && a.every((v,i)=>v===b[i]);
}

export async function writeNewFiles(call: Syscall, files: Change[]): Promise<number> {
  const written: Entry[]=[];
  let inFlight: string | undefined;
  try {
    if(await call("system.getMode")!=="rw") throw Error("This space is read-only");
    await assertNoCollision(call, files);

    for (const file of files) {
      const name=diskName(file);
      // Check again just before each write, in case the destination appeared
      // after preview or during a long import. The public API is not atomic.
      if(await call("space.fileExists",name)!==false)
        throw Error("Destination already exists: "+name);
      const data=typeof file.data==="string"?encoder.encode(file.data):file.data;
      inFlight=name;
      const receipt=await call("space.writeFile",name,data);
      if(!usableMeta(receipt)) throw Error("Could not verify the write receipt for "+name);
      written.push({name,data,receipt});
      inFlight=undefined;
    }
    return written.length;
  } catch (err) {
    const leftovers: string[]=[];
    let removed=0;
    // An exception may mean the write arrived but no acknowledgement did.
    // Don't claim ownership of that path, even if the bytes happen to match.
    if(inFlight) {
      try {
        if((await existingNames(call)).has(canonical(inFlight)))
          leftovers.push(inFlight+" (write not acknowledged; preserved)");
      } catch (listErr) {
        leftovers.push(inFlight+" (write not acknowledged and could not verify: "+errorText(listErr)+")");
      }
    }
    for(const entry of written.reverse()){
      let syncPending=false;
      async function settle() {
        syncPending=true;
        await call("sync.performFileSync",entry.name);
        syncPending=false;
      }
      try{
        const synced=await call("sync.isEnabled")===true;
        // A pending upload can restore a file after deletion (reproduced
        // on 3.0.1). Settle this path only, before checking and after removing.
        if(synced) await settle();
        // Check bytes and metadata together. Never delete a path that is not
        // positively identified as an unchanged write from this operation.
        const current=await call("space.readFileWithMeta",entry.name) as {data:unknown;meta:unknown};
        if(!revisionMatches(current.meta,entry) || !bytesMatch(current.data,entry.data)){
          leftovers.push(entry.name+" (changed since import; preserved)");
          continue;
        }
        await call("space.deleteFile",entry.name);
        if(synced) await settle();
        if(await call("space.fileExists",entry.name)!==false) {
          leftovers.push(entry.name+" (still exists after rollback)");
          continue;
        }
        removed++;
      }catch(rollbackErr){
        if(syncPending){
          leftovers.push(entry.name+" (could not verify sync: "+errorText(rollbackErr)+")");
          continue;
        }
        // Acknowledgement can also fail after a delete. Only a current
        // listing lets us omit a path from the unresolved list.
        let missing=false;
        try { missing=!(await existingNames(call)).has(canonical(entry.name)); }
        catch { /* Unable to verify. Report the path. */ }
        if(!missing) leftovers.push(entry.name+" ("+errorText(rollbackErr)+")");
      }
    }
    throw Error("Import stopped: "+errorText(err)+"\nRolled back "+removed+" newly created file(s)."+
      (leftovers.length?"\nCould not safely remove or verify:\n"+leftovers.map(p=>" - "+p).join("\n"):""));
  }
}
