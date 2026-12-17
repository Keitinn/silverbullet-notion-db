-- Run from checkout root: texlua tests/lua/i18n.lua
-- Only execute the library's own Space Lua block; all records here are fictional.
local source=assert(io.open("Library/Keitinn/Notion DB.md")):read("*a")
local fence=string.rep(string.char(96),3)
local library=assert(source:match(fence.."space%-lua\n(.-)\n"..fence))
local pref,button,callback,refreshes=nil,nil,nil,0
local root={lang="ja"}
local win={document={documentElement=root,getElementById=function(id)
  assert(id=="sb-ja-language"); return button
end},navigator={language="en-US"},MutationObserver={}}
js={window=win,new=function(ctor,fn)
  assert(ctor==win.MutationObserver); callback=fn
  return {observe=function(el,opts)
    assert(el==root and opts.attributeFilter[1]=="lang" and opts.attributes)
  end}
end}
config={get=function(key,default)
  assert(key=="notionDB.language" and default=="auto");return pref or default
end}
local events={}
event={listen=function(spec) events[spec.name]=spec.run end}
system={getMode=function() return "ro" end}
editor={invokeCommand=function(name) assert(name=="Widgets: Refresh All");refreshes=refreshes+1 end}
query=function() return {} end
assert(load(library))()
local t,language=notionDB.t,notionDB.language
local importer=assert(events["notionDB:language"])
assert(language()=="en" and importer()=="en") -- upstream html.lang alone is not a preference
win.navigator.language="ja-JP"
assert(language()=="ja" and importer()=="ja")
win.navigator.webdriver=true
assert(language()=="legacy" and importer()=="en" and t("Person / 人物")=="Person / 人物")
button=true
callback();callback()
assert(refreshes==1 and language()=="ja")
root.lang="en"
callback()
assert(refreshes==2 and language()=="en")
pref="ja"
assert(importer()=="ja" and t("View settings")=="ビュー設定")
assert(t("Unknown message")=="Unknown message")
assert(t("Delete view {name}? Records will not be changed.",{name="%1{name} Table"})==
  "ビュー「%1{name} Table」を削除しますか？レコードは変更されません。")
pref="en"
root.lang="ja"
assert(t("不明なユーザー")=="Unknown user" and importer()=="en")
pref="invalid"; assert(language()=="ja")
pref="auto"; assert(language()=="ja")
js=nil
assert(language()=="legacy" and t("不明なユーザー")=="不明なユーザー")
pref="ja"; assert(language()=="ja")
print("PASS locale: explicit ja/en, host language switch, navigator, headless legacy, importer, literal interpolation")

-- Exercise the actual control builder. Identically spelled saved tab names are user data.
local function identity(v) return v end
dom={button=identity,div=identity,text=identity}
widget={htmlBlock=identity}
local views=notionDB.views
local defs=views.defaults()
local function tabs(isDefault)
  return views.controls("Databases/demo","notion-db/demo",{},defs,defs[1],"tabs",isDefault)
end
local ui=tabs(true)
assert(ui[1][1]=="表" and ui[2][1]=="ボード" and ui[3][1]=="カレンダー" and ui[4][1]=="ギャラリー")
assert(#ui==4 and defs[1].name=="Table" and defs[1].kind=="table")
assert(tabs(false)[1][1]=="Table")
defs[1].name="Delete"
assert(tabs(false)[1][1]=="Delete")
local records={{col_name="Table",displayName="Gallery"}}
local db={known={col_name={kind="text",label="Date"}}}
local v={id="test",kind="table",name="Table",filters={{key="col_name",op="contains",value="Table"}}}
assert(views.validate({v},db)[1]==v)
assert(views.apply(records,v,db)[1]==records[1])
assert(db.known.col_name.label=="Date" and v.filters[1].op=="contains" and v.filters[1].value=="Table")
local roster=notionDB.people.normal({{username="Gallery"}})
assert(notionDB.people.text({"Gallery","removed"},roster)=="Gallery, 不明なユーザー")
pref="en"
assert(tabs(true)[2][1]=="Board" and notionDB.people.text({"Gallery","removed"},roster)=="Gallery, Unknown user")
print("PASS boundaries: virtual tabs only, read-only controls, literal names, filter values and operator, people")
