-- Run from repository root with lua or texlua.
local source = assert(io.open("Library/Keitinn/Notion DB.md")):read("*a")
source = assert(source:match("```space%-lua\n(.-)\n```"))
local pages, tags, listeners, failure, mode, rollbackFailure, sideEffect, indexed = {}, {}, {}, nil, "rw", nil, nil, {}
system = {getMode=function() return mode end}
schema = {string=function() return {} end}
tag = {define=function(spec) tags[spec.name]=spec end}
event = {listen=function(spec) listeners[spec.name]=spec.run end}
query = function() return indexed end
yaml = {parse=function() return {tags={"notion-db"},dbTag="notion-db/legacy",dbColumns={}} end,
  stringify=function() return "synthetic: true" end}
space = {
  pageExists=function(path) return pages[path] ~= nil end,
  readPage=function(path) return assert(pages[path]) end,
  readPageWithMeta=function(path) return {text=assert(pages[path]),meta={created=1}} end,
  writePage=function(path, raw)
    if path==failure then
      if sideEffect then sideEffect() end
      error("injected write failure")
    end
    pages[path]=raw
    return {created=1}
  end,
  deletePage=function(path)
    if path==rollbackFailure then error("injected rollback failure") end
    pages[path]=nil
  end,
}
assert(load(source))()
local cols={{kind="text",key="col_name",label="Name"}}
local function checkError(fn, message)
  local ok, value = pcall(fn)
  assert(not ok and tostring(value):find(message,1,true), tostring(value))
end
pages["Existing"]="user data"
failure="Databases/test/Views/Calendar"
checkError(function() notionDB.create("Test","test",cols) end,"injected write failure")
assert(not pages["Databases/test"] and not pages["Databases/test/Views/Board"])
assert(pages.Existing=="user data" and not tags["notion-db/test"])
rollbackFailure="Databases/test/Views/Board"
checkError(function() notionDB.create("Test","test",cols) end,rollbackFailure)
assert(pages[rollbackFailure] and not pages["Databases/test"])
pages[rollbackFailure],rollbackFailure=nil,nil
sideEffect=function()
  pages["Databases/test"]="new external content"
  pages[failure]="ambiguous failed write"
end
checkError(function() notionDB.create("Test","test",cols) end,"could not roll back: Databases/test/Views/Calendar, Databases/test")
assert(pages["Databases/test"]=="new external content")
assert(pages[failure]=="ambiguous failed write")
checkError(function() notionDB.create("Test","test",cols) end,"already exists")
assert(pages["Databases/test"]=="new external content")
mode="ro"
checkError(function() notionDB.create("Other","other",cols) end,"read-only")
assert(not pages["Databases/other"])
assert(notionDB.render("notion-db/other","table"):find("Edge",1,true))
assert(notionDB.render("notion-db/other","board"):find("Edge",1,true))
assert(notionDB.render("notion-db/other","calendar"):find("Edge",1,true))
assert(not pages["Databases/other"])
mode,failure,sideEffect="rw",nil,nil
assert(notionDB.create("Other","other",cols)=="Databases/other")
for name in pairs(pages) do assert(not name:match("^Library/")) end
pages["Databases/legacy"]="---\nanything: fixture\n---\n"
assert(notionDB.getDefinition("notion-db/legacy"))
-- A stale already-installed generated page cannot overwrite a data hub.
notionDB.register("notion-db/legacy",cols)
assert(#notionDB.definitions["notion-db/legacy"].columns==0)
indexed={{name="Databases/indexed",tags={"notion-db"},dbTag="notion-db/indexed",dbColumns=cols},
  {name="Databases/broken",tags={"notion-db"},dbTag="notion-db/broken",dbColumns={{kind="invalid"}}}}
listeners["index:ready"]()
assert(tags["notion-db/indexed"] and not tags["notion-db/broken"])
print("PASS Phase A Lua: create compensation, retained paths, collisions, read-only, stable guards, hub discovery and direct legacy read")
