-- Invoke from repository root using Lua 5.3+ (texlua also works).
local file=assert(io.open("Library/Keitinn/Notion DB.md","r"))
local doc=file:read("*a");file:close()
local start=assert(doc:find("notionDB.views = {}",1,true))
local stop=assert(doc:find("function notionDB.render",start,true))
notionDB={}
assert(load(doc:sub(start,stop-1)))()
local V=notionDB.views
local db={known={col_points={kind="number"},col_done={kind="check"},col_due={kind="date"},col_name={kind="text"}}}
local function fails(f,contains)
  local ok,err=pcall(f)
  assert(not ok and err:find(contains,1,true),tostring(err))
end
local rows={
  {id="one",col_points=3,col_done=true,col_due="2028-02-29",col_name="Orchid"},
  {id="two",col_points=8,col_done=false,col_due="2028-03-01",col_name="Lilac"},
  {id="three",col_points=8,col_done=true,col_due="2028-03-01",col_name="Orchid"},
  {id="four",col_done=true,col_name="Orchid"},
}
local defs={{id="v-1",name="Fictional", kind="table",
  filters={{key="col_name",op="contains",value="orCh"},{key="col_done",op="checked"},
    {key="col_due",op="within",value=1}},
  sort={{key="col_points",desc=true}},visible={"col_due","col_points"}}}
local v=V.validate(defs,db)[1]
local result=V.apply(rows,v,db,nil,"2028-02-29")
assert(#result==2 and result[1].id=="three" and result[2].id=="one")
assert(#V.apply({},v,db,nil,"2028-02-29")==0)
assert(V.matches({op="unchecked"},"check",false) and not V.matches({op="unchecked"},"check",nil))
assert(not V.matches({op="gt",value=2},"number","9"))
assert(not V.matches({op="contains",value="%"},"text","Orchid"))
assert(V.matches({op="empty"},"check",nil) and not V.matches({op="empty"},"check",false))
assert(V.apply(rows,{sort={{key="col_points",desc=true}}},db)[2].id=="three")
fails(function() V.validate({defs[1],{id="v-2",name=" FICTIONAL ",kind="table"}},db) end,"duplicate view name")
fails(function() V.validate({defs[1],{id="v-1",name="Next",kind="table"}},db) end,"duplicate view ID")
fails(function() V.validate({{id="a",name="",kind="table"}},db) end,"view name")
fails(function() V.validate({{id="a",name="A",kind="table",filters={{key="col_name",op="gt",value=3}}}},db) end,"Operator")
fails(function() V.validate({{id="a",name="A",kind="table",filters={{key="col_due",op="before",value="2027-02-29"}}}},db) end,"real date")
fails(function() V.validate({{id="a",name="A",kind="board",group="col_name"}},db) end,"Board grouping")
fails(function() V.validate({{id="a",name="A",kind="calendar",date="col_name"}},db) end,"needs a date")
local writes=0
local function write(_,values) writes=writes+1; assert(values[1].name=="Fictional") end
fails(function() V.save("hub",db,defs,function() return true end,write) end,"read-only")
assert(writes==0)
V.save("hub",db,defs,function() return false end,write)
assert(writes==1)
print("PASS saved views: typed AND, stable sort, empty or bad values, name/ID collision, calendar/board validation, read-only no writes")
