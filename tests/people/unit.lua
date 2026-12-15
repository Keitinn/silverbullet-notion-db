-- Run from the checkout root with Lua 5.3+ or texlua.
local source=assert(io.open("Library/Keitinn/Notion DB.md")):read("*a")
event={listen=function() end}
system={getMode=function() return "rw" end}
query=function() return {} end
assert(load(assert(source:match("```space%-lua\n(.-)\n```"))))()
local p=notionDB.people
local roster=p.normal({{username="sam",me=true},{username="sam"},{username="alex"},{username="invalid@".."example.invalid"},{me=true},{username=""}})
assert(#roster.names==2 and roster.me=="sam" and roster.names[1]=="alex")
assert(not p.normal({{username="alex",me=true},{username="sam",me=true}}).me)
assert(not p.normal({{me=true}}).me and not p.normal({}).me)
assert(not p.roster().me)
assert(p.text({"alex","former"},roster)=="alex, 不明なユーザー")
assert(p.text(nil,roster)=="" and p.text("invalid@".."example.invalid",roster)=="不明なユーザー")
assert(not p.has({"samuel"},"sam") and not p.has({},nil))
local function valid(multiple,v)
  local result,ok=p.valid({kind="person",multiple=multiple},v,roster)
  return ok
end
assert(valid(true,{"sam","alex"}) and valid(false,"sam") and valid(true,{}))
assert(not valid(true,{"sam","sam"}) and not valid(false,{"sam"}) and not valid(true,"sam"))
assert(not valid(true,{"former"}) and not valid(false,"former") and not valid(false,"bad@".."example.invalid"))
local flags={createdBy=true,createdAt=true,updatedBy=true,updatedAt=true}
local record={}
p.stamp(record,flags,true,roster)
assert(record.notionCreatedAt==record.notionUpdatedAt and record.notionUpdatedAt:match("Z$"))
assert(record.notionCreatedBy=="sam" and record.notionUpdatedBy=="sam")
p.stamp(record,flags,false,p.normal({{username="alex",me=true}}))
assert(record.notionCreatedBy=="sam" and record.notionUpdatedBy=="alex")
assert(not pcall(p.stamp,{},flags,true,p.normal({})))
local none={}
p.stamp(none,{},true,roster)
assert(not next(none))
local def={columns={},known={col_people={kind="person"}}}
p.attach(def,{createdAt=true,updatedAt=false})
assert(not def.managed and #def.columns==1 and def.columns[1].key=="notionCreatedAt")
local views=notionDB.views
local filters={{key="col_people",op="me"}}
local v=views.validate({{name="Mine",id="mine",kind="table",filters=filters}},def)[1]
local rows={{col_people={"sam"}},{col_people="samuel"},{col_people="alex"},{}}
assert(#views.apply(rows,v,def,nil,nil,"sam")==1 and #views.apply(rows,v,def,nil,nil,nil)==0)
filters[1].value="sam"
assert(not pcall(views.validate,{v},def))
filters[1]={key="col_people",op="eq",value="bad@".."example.invalid"}
assert(not pcall(views.validate,{v},def))
print("PASS people: empty, duplicate, stale and anonymous accounts, safe filtering, audit bindings and disabled fields")
