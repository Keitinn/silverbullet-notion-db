-- Run from the repository root. Only the product source is loaded, not any
-- file in the simulated Space, even when its name is in the generated folder.
local doc=assert(io.open("Library/Keitinn/Notion DB.md")):read("*a")
local code=assert(doc:match("```space%-lua\n%-%- priority: 6\n(%-%- Only recognize.-)\n```"))
local folder="Library/Keitinn/Notion DB Generated/"
local slug="fictional-clients"
local original=assert(io.open("tests/migration/fixtures/"..slug..".md")):read("*a")
local target=folder..slug
local hub="Databases/"..slug
local base="---\nsynthetic: true\n---\nHub body\n"
local outside={folder.."nested/other",folder.."../sibling",folder.."not-canonical!",folder:sub(1,-2).."-other/also"}
local spec,mode,counter,pages,postConfirm,notice,dup,deny,frontmatter
local function reset()
  mode,counter,notice,dup,deny="rw",0,nil,false,false
  postConfirm=function() return true end
  pages={[target]=original,[hub]=base}
  for _,path in ipairs(outside) do pages[path]="Private note" end
  frontmatter={dbTag="notion-db/"..slug,tags={"notion-db"},dbColumns={
    {key="col_points",label="Points",kind="number"},{key="col_date",label="Recent date",kind="date"}}}
end
system={getMode=function() return mode end}
command={define=function(c) spec=c end}
encoding={base64Encode=function() return "stub" end}
editor={getCurrentPage=function() return "index" end,
  alert=function(text) notice=text end,
  flashNotification=function(text) notice=text end,
  confirm=function(text,opts)
    counter=counter+1
    assert(text:find(target..".md",1,true) and opts.destructive)
    return postConfirm()
  end}
yaml={parse=function(_) return frontmatter end}
space={
  listPages=function()
    local result={}
    for n in pairs(pages) do result[#result+1]={name=n} end
    if dup then result[#result+1]={name=target} end
    return result
  end,
  readPage=function(n) return assert(pages[n]) end,
  deletePage=function(n)
    assert(mode=="rw" and counter==1 and n==target)
    if deny then error("Denied") end
    pages[n]=nil
  end,
  pageExists=function(n) return pages[n]~=nil end,
}
-- Priority 6 registers the command before the main DB library loads.
notionDB=nil
assert(load(code))()
notionDB={validate=function(_,cols) assert(cols[1].kind=="number") end}
assert(spec.requireMode=="rw" and spec.name=="Notion DB: Remove legacy generated files")
local function run()
  spec.run()
  for _,path in ipairs(outside) do assert(pages[path]=="Private note") end
end
local function refusal(change)
  reset();change();local before=pages[target];run()
  assert(counter==0 and pages[target]==before and type(notice)=="string",notice)
end
refusal(function() mode="ro" end)
refusal(function() pages[target]=nil end)
refusal(function() dup=true end)
refusal(function() pages[hub]=nil end)
refusal(function() pages[hub]="Ordinary page" end)
refusal(function() frontmatter.dbTag="notion-db/mismatch" end)
refusal(function() frontmatter.tags={"unrelated"} end)
refusal(function() frontmatter.dbColumns={} end)
refusal(function() frontmatter.dbColumns[1].label="Changed" end)
refusal(function() frontmatter.dbColumns[1].kind="bad" end)
refusal(function() pages[target]=original.."\nPersonal note" end)
refusal(function() pages[folder.."another"]="Unrelated file" end)
refusal(function() pages[target]=original:gsub("notionDB.register","unexpectedCall") end)
print("PASS migration: read-only, empty, duplicate, missing or unequal schemas, extra content and unknown files fail closed")
reset();postConfirm=function() return false end;run();assert(counter==1 and pages[target]==original)
reset();postConfirm=function() mode="ro";return true end;run();assert(counter==1 and pages[target]==original)
reset();postConfirm=function() pages[hub]=base.."New edit";return true end;run();assert(counter==1 and pages[target]==original)
reset();postConfirm=function() pages[target]="New data";return true end;run();assert(counter==1 and pages[target]=="New data")
reset();deny=true;run();assert(counter==1 and pages[target]==original and notice:find(target..".md",1,true))
reset();run();assert(counter==1 and not pages[target] and pages[hub]==base)
print("PASS migration: cancel, permission change, concurrent edits, retained paths and exact deletion")
