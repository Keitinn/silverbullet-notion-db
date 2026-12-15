import test from "node:test";
import assert from "node:assert/strict";
import type { Change } from "./plan.ts";
import { assertNoCollision, writeNewFiles, type Syscall } from "./write-plan.ts";

const page=(path:string,data="Fiction"):Change=>({path:"Databases/"+path,data,page:true});
const bytes=(s:string)=>new TextEncoder().encode(s);

function harness(mode="rw",synced=false) {
  let tick=0;
  const files=new Map<string,{data:Uint8Array;meta:{created:number;lastModified:number;size:number}}>();
  const operations:string[]=[];
  const failOnWrite=new Set<string>();
  const failAfterWrite=new Set<string>();
  const failOnDelete=new Set<string>();
  const failOnSync=new Set<number>();
  let syncs=0;
  let beforeWrite=(_name:string)=>{};
  let beforeExists=(_name:string)=>{};
  let listFailure=false;
  function put(name:string, data:Uint8Array) {
    const meta={created:++tick,lastModified:tick,size:data.length};
    files.set(name,{data:data.slice(),meta});
    return {...meta};
  }
  const call: Syscall=async(sys,nameArg,dataArg)=>{
    const name=String(nameArg);
    if(sys==="system.getMode") return mode;
    if(sys==="sync.isEnabled") return synced;
    if(sys==="sync.performFileSync") {
      operations.push("sync "+name);
      if(failOnSync.has(++syncs)) throw Error("injected sync error");
      return;
    }
    if(sys==="space.listFiles") {
      if(listFailure) throw Error("injected list failure");
      return [...files.keys()].map(name=>({name}));
    }
    if(sys==="space.fileExists"){
      beforeExists(name);
      return files.has(name);
    }
    if(sys==="space.writeFile"){
      beforeWrite(name);
      operations.push("write "+name);
      if(failOnWrite.has(name)) throw Error("injected write failure");
      const meta=put(name,dataArg as Uint8Array);
      if(failAfterWrite.has(name)) throw Error("injected lost acknowledgement");
      return meta;
    }
    if(sys==="space.readFileWithMeta"){
      if(!files.has(name)) throw Error("not found");
      return files.get(name);
    }
    if(sys==="space.deleteFile"){
      operations.push("delete "+name);
      if(failOnDelete.has(name)) throw Error("injected delete failure");
      files.delete(name);
      return;
    }
    throw Error("Unexpected syscall "+sys);
  };
  return {call,put,files,operations,failOnWrite,failAfterWrite,failOnDelete,failOnSync,
    onWrite(fn:typeof beforeWrite){beforeWrite=fn;},
    onExists(fn:typeof beforeExists){beforeExists=fn;},
    breakListing(){listFailure=true;},
  };
}

test("transaction writes page bytes and binary bytes", async()=>{
  const h=harness(), image=Uint8Array.of(137,80,78,71);
  assert.equal(await writeNewFiles(h.call,[page("Fiction","月"),{path:"Databases/Image.png",data:image,page:false}]),2);
  assert.deepEqual(h.files.get("Databases/Fiction.md")?.data,bytes("月"));
  assert.deepEqual(h.files.get("Databases/Image.png")?.data,image);
});

test("mid-import write failure rolls back confirmed files, in reverse order, and keeps existing files", async()=>{
  const h=harness();
  h.put("Databases/Existing.md",bytes("Keep"));
  const asset:Change={path:"Databases/Asset.png",data:Uint8Array.of(137,80,78,71),page:false};
  h.failOnWrite.add("Databases/Blocked.md");
  await assert.rejects(writeNewFiles(h.call,[asset,page("New"),page("Blocked"),page("Never")]),err=>{
    assert.match(String(err),/injected write failure/);
    assert.match(String(err),/Rolled back 2 newly created file/);
    assert.doesNotMatch(String(err),/Could not safely remove/);
    return true;
  });
  assert.deepEqual(h.operations,[
    "write Databases/Asset.png","write Databases/New.md","write Databases/Blocked.md",
    "delete Databases/New.md","delete Databases/Asset.png",
  ]);
  assert.deepEqual([...h.files.keys()],["Databases/Existing.md"]);
  assert.deepEqual(h.files.get("Databases/Existing.md")?.data,bytes("Keep"));
});

test("rollback reports each unsuccessful deletion and skips modified files", async()=>{
  const h=harness();
  h.failOnWrite.add("Databases/Blocked.md");
  h.failOnDelete.add("Databases/Locked.md");
  h.onWrite(name=>{
    if(name==="Databases/Blocked.md") h.put("Databases/Edited.md",bytes("Someone edited this."));
  });
  await assert.rejects(writeNewFiles(h.call,[page("Locked"),page("Edited"),page("Blocked")]),err=>{
    assert.match(String(err),/Databases\/Locked\.md \(injected delete failure\)/);
    assert.match(String(err),/Databases\/Edited\.md \(changed since import; preserved\)/);
    return true;
  });
  assert.deepEqual([...h.files.keys()],["Databases/Locked.md","Databases/Edited.md"]);
  assert.deepEqual(h.files.get("Databases/Edited.md")?.data,bytes("Someone edited this."));
});

test("lost write acknowledgement is not permission to delete but any leftovers are listed", async()=>{
  const h=harness();
  h.failAfterWrite.add("Databases/Ambiguous.md");
  await assert.rejects(writeNewFiles(h.call,[page("Owned"),page("Ambiguous")]),err=>{
    assert.match(String(err),/Databases\/Ambiguous\.md \(write not acknowledged; preserved\)/);
    assert.match(String(err),/Rolled back 1 newly created file/);
    return true;
  });
  assert.deepEqual([...h.files.keys()],["Databases/Ambiguous.md"]);
});

test("failed write with an unavailable listing reports path as unverifiable", async()=>{
  const h=harness();
  h.failAfterWrite.add("Databases/Ambiguous.md");
  h.onWrite(()=>h.breakListing());
  await assert.rejects(writeNewFiles(h.call,[page("Ambiguous")]),/Databases\/Ambiguous\.md \(write not acknowledged and could not verify: injected list failure\)/);
});

test("read-only, collisions (case, Unicode, ancestor, descendant), and duplicate outputs write nothing", async()=>{
  const ro=harness("ro");
  await assert.rejects(writeNewFiles(ro.call,[page("No")]),/read-only/);
  assert.deepEqual(ro.operations,[]);

  const h=harness();
  h.put("Databases/CAFÉ.md",bytes("Keep"));
  h.put("Databases/Ancestor.md/child",bytes("Keep"));
  h.put("Databases/Descent",bytes("Keep"));
  for(const dest of ["cafe\u0301","Ancestor","Descent/child"])
    await assert.rejects(writeNewFiles(h.call,[page("New"),page(dest)]),/Destination (already exists|folder conflicts)/);
  await assert.rejects(writeNewFiles(h.call,[page("Same"),page("same")]),/already exists/);
  assert.deepEqual(h.operations,[]);
});

test("a file appearing between preflight and its write is not overwritten or deleted",async()=>{
  const h=harness();
  h.onExists(name=>{
    if(name==="Databases/Existing.md") h.put(name,bytes("Preserve concurrent file"));
  });
  await assert.rejects(writeNewFiles(h.call,[page("Owned"),page("Existing")]),/Destination already exists/);
  assert.deepEqual([...h.files.keys()],["Databases/Existing.md"]);
  assert.deepEqual(h.files.get("Databases/Existing.md")?.data,bytes("Preserve concurrent file"));
});

test("an empty change list has no collision",async()=>{
  const h=harness();
  await assert.doesNotReject(assertNoCollision(h.call,[]));
});


test("synced rollback settles the created path before deletion and after it", async()=>{
  const h=harness("rw",true);
  h.failOnWrite.add("Databases/Blocked.md");
  await assert.rejects(writeNewFiles(h.call,[page("New"),page("Blocked")]),/Rolled back 1 newly created file/);
  assert.deepEqual(h.operations,[
    "write Databases/New.md","write Databases/Blocked.md",
    "sync Databases/New.md","delete Databases/New.md","sync Databases/New.md",
  ]);
  assert.equal(h.files.size,0);
});

test("sync failure before or after delete is reported as unverifiable", async()=>{
  for(const step of [1,2]){
    const h=harness("rw",true);
    h.failOnSync.add(step);
    h.failOnWrite.add("Databases/Blocked.md");
    await assert.rejects(writeNewFiles(h.call,[page("New"),page("Blocked")]),err=>{
      assert.match(String(err),/Rolled back 0/);
      assert.match(String(err),/Databases\/New.md \(could not verify sync: injected sync error\)/);
      return true;
    });
    assert.equal(h.files.has("Databases/New.md"),step===1);
  }
});
