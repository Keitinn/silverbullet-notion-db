-- Load the extension's own fixed source fragment; never evaluate user data.
local doc=assert(io.open("Library/Keitinn/Notion DB.md")):read("*a")
local start=assert(doc:find("function notionDB.deviceKey(",1,true))
local stop=assert(doc:find("local function hubViews(",start,true))
notionDB={}
assert(load(doc:sub(start,stop-1)))()
local expected="unchanged"
local mode,raw,buffer="rw",expected,expected
local users={{username="atlas",me=true}}
system={getMode=function() return mode end, listAccounts=function() return users end}
space={readPage=function(name) assert(name=="Databases/check");return raw end}
editor={getCurrentPage=function() return "Databases/check" end,getText=function() return buffer end}
local syncCalls=0
sync={isEnabled=function()return true end,performFileSync=function(file)
  assert(file=="Databases/check.md")
  syncCalls=syncCalls+1
end}
local function verify() return notionDB.assertUnchanged("Databases/check",expected) end
local function blocked(msg)
  local ok,err=pcall(verify)
  assert(not ok and tostring(err):find(msg or "他の人が変更しました。開き直してください",1,true))
end
assert(verify() and syncCalls==1)
mode="ro"; blocked("Space is read-only"); assert(syncCalls==1)
mode="rw";raw="changed";blocked()
raw=expected;buffer="local draft";blocked()
raw=nil;buffer=expected;blocked()
raw=expected
sync.performFileSync=function() error("fixture sync failure") end
blocked()
local alice=notionDB.deviceKey("notion-db/check","table")
users={{username="second",me=true}}
assert(alice~=notionDB.deviceKey("notion-db/check","table"))
assert(alice~=notionDB.deviceKey("notion-db/check","board"))
users={{username="alias@example.invalid",me=true}}
assert(not notionDB.deviceKey("notion-db/check","table"):find("@",1,true))
print("PASS conflict: no write permission, stale disk, dirty editor, missing definition and failed sync rejected; device scope separated")
