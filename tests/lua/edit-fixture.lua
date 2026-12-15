function notionDB.editSmoke()
  local m=notionDB.edit
  local c={key="col_example",kind="select",label="Example",options={"Open","Closed"}}
  local h={dbColumns={c},dbViews={{group=c.key,visible={c.key},filters={{key=c.key,value="Open"}}}},
    dbTemplates={{name="Starter",values={[c.key]="Open"},body="# Fiction"}}}
  local rows={{name="Fiction",before="original",attrs={[c.key]="Open",keep=true},body="# Keep"}}
  local out,updates,count,bad=m.plan(h,rows,{kind="option",key=c.key,old="Open",new="Ready"})
  assert(count==1 and bad==0 and updates[1].attrs[c.key]=="Ready")
  assert(rows[1].attrs[c.key]=="Open" and updates[1].attrs.keep and updates[1].body=="# Keep")
  assert(out.dbViews[1].filters[1].value=="Ready" and out.dbTemplates[1].values[c.key]=="Ready")
  assert(not pcall(m.plan,h,rows,{kind="option",key=c.key,new="Open"}))
  assert(not pcall(m.plan,h,rows,{kind="move",key=c.key,by=-1}))
  local new={key="col_effort",kind="number",label="Effort"}
  local added=m.plan(h,rows,{kind="add",key=new.key,column=new})
  assert(#added.dbColumns==2 and added.dbColumns[2].key=="col_effort")
  assert(not pcall(m.plan,added,rows,{kind="add",key=new.key,column=new}))
  local moved=m.plan(added,rows,{kind="move",key=c.key,by=1})
  assert(moved.dbColumns[2].key==c.key)
  local renamed=m.plan(moved,rows,{kind="rename",key=c.key,label="Progress"})
  assert(renamed.dbColumns[2].label=="Progress" and renamed.dbColumns[2].key==c.key)
  local deleted,delUpdates,affected=m.plan(h,rows,{kind="delete",key=c.key})
  assert(affected==1 and delUpdates[1].attrs[c.key]==nil and deleted.dbViews[1].group==nil)
  assert(deleted.dbTemplates[1].values[c.key]==nil)
  local x={dbColumns={c}}
  out,updates,count,bad=m.plan(x,rows,{kind="type",key=c.key,column={key=c.key,kind="number"}})
  assert(count==1 and bad==1)
  out,updates,count,bad=m.plan(x,{}, {kind="delete",key=c.key})
  assert(count==0 and #updates==0)
  local _,valid=m.convert({kind="date"},"2025-02-29"); assert(not valid)
  local v;m=nil
  v,valid=notionDB.edit.convert({kind="check"},"false"); assert(valid and v==false)
  return "PASS: column edit planning, defaults, conflicts, conversion counts and false checkbox."
end
```

```space-lua
command.define {name="Test: settings",run=function() notionDB.edit.open("notion-db/test") end}
command.define {name="Test: add record",run=function() notionDB.edit.addRecord("notion-db/test") end}
