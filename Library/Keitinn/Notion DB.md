---
name: Library/Keitinn/Notion DB
files: [notion-db-import.plug.js]
tags: meta/library
description: Markdown databases with native SilverBullet views
---

# Notion DB

Use **Notion DB: Create database** from the command palette. Markdown files remain editable without the library.

```space-lua
-- priority: 5

notionDB = notionDB or {}
notionDB.definitions = {}

local kinds = {text=true, number=true, date=true, select=true, check=true, url=true, relation=true}
local aggregates = {count=true, sum=true, latest=true}
local viewNames = {{"table","Table"},{"board","Board"},{"calendar","Calendar"},{"gallery","Gallery"}}

local function validKey(key)
  return type(key) == "string" and #key <= 64 and key:match("^col_[a-z0-9][a-z0-9_]*$") ~= nil
end

local function tagSlug(value)
  return type(value) == "string" and value:match("^notion%-db/([a-z0-9%-]+)$")
end

local function props(c)
  if c.kind == "number" then return schema.number() end
  if c.kind == "check" then return schema.boolean() end
  if c.kind == "date" then return schema.date() end
  if c.kind == "select" then return schema.enum(c.options) end
  if c.kind == "relation" then
    local ref = schema.ref(c.target)
    return c.multiple and schema.array(ref) or ref
  end
  if c.kind == "url" then return {type="string",pattern="^https?://[^\\s]+$"} end
  return schema.string()
end

local function validateDefinition(dbTag, columns, cover)
  if not tagSlug(dbTag) then error("Invalid Notion DB tag") end
  if type(columns) ~= "table" or #columns > 40 then error("Invalid column list") end
  local known, properties = {}, {}
  for _, c in ipairs(columns) do
    if type(c) ~= "table" or not validKey(c.key) or known[c.key] or type(c.label) ~= "string" or c.label == "" or #c.label > 160 then
      error("Invalid or duplicate column")
    end
    if not (kinds[c.kind] or aggregates[c.kind]) then error("Unsupported column type") end
    if c.kind == "relation" and not tagSlug(c.target) then error("Invalid target database tag") end
    if c.kind == "select" then
      if type(c.options) ~= "table" or #c.options == 0 or #c.options > 40 then error("Select requires 1–40 options") end
      local seen = {}
      for _, option in ipairs(c.options) do
        if type(option) ~= "string" or option == "" or #option > 160 or seen[option] then error("Invalid or duplicate option") end
        seen[option] = true
      end
    end
    if not aggregates[c.kind] then properties[c.key] = props(c) end
    known[c.key] = c
  end
  for _, c in ipairs(columns) do
    if aggregates[c.kind] then
      if not known[c.relation] or known[c.relation].kind ~= "relation" then error("Rollup requires a relation") end
      if c.kind ~= "count" and not validKey(c.field) then error("Rollup requires a target field") end
    end
  end
  if cover and (not known[cover] or not (known[cover].kind == "url" or known[cover].kind == "text")) then
    error("Cover must be a text or URL column")
  end
  return {columns=columns, known=known, cover=cover}, properties
end

notionDB.validate = validateDefinition

-- Kept for already-deployed generated pages and sample spaces. No new code is generated.
function notionDB.register(dbTag, columns, cover)
  local definition, properties = validateDefinition(dbTag, columns, cover)
  tag.define {name=dbTag, tagPage="Databases/" .. tagSlug(dbTag), schema={type="object",properties=properties}}
  notionDB.definitions[dbTag] = definition
  return notionDB.definitions[dbTag]
end

local function registerHub(path, attrs)
  if type(attrs) ~= "table" then return end
  local slug = tagSlug(attrs.dbTag)
  if not slug or path ~= "Databases/" .. slug then return end
  local isDefinition = false
  for _, value in ipairs(type(attrs.tags) == "table" and attrs.tags or {attrs.tags}) do
    if value == "notion-db" then isDefinition=true end
  end
  if not isDefinition then return end
  return notionDB.register(attrs.dbTag, attrs.dbColumns, attrs.dbCover)
end

function notionDB.refreshDefinitions()
  local hubs = query[[from p = index.pages("notion-db")]]
  for _, hub in ipairs(hubs) do
    -- A malformed definition must not stop unrelated databases from loading.
    pcall(registerHub, hub.name, hub)
  end
end

function notionDB.getDefinition(dbTag)
  local slug = tagSlug(dbTag)
  if not slug then return end
  if notionDB.definitions[dbTag] then return notionDB.definitions[dbTag] end
  local path = "Databases/" .. slug
  local ok, result = pcall(function()
    local raw = space.readPage(path)
    local fm = raw:match("^%-%-%-\r?\n(.-)\r?\n%-%-%-")
    if fm then return registerHub(path, yaml.parse(fm)) end
  end)
  if ok then return result end
end

-- Indexing may still be in progress on a fresh client; the first view can also
-- load its hub directly. The early boot sandbox cannot query the Space.
pcall(notionDB.refreshDefinitions)
event.listen {name="index:ready", run=notionDB.refreshDefinitions}

local function supported(mode)
  return mode == "gallery" or (type(widgets) == "table" and type(widgets[mode]) == "function")
end

notionDB.supported = supported

local function readOnly()
  return system.getMode() ~= "rw"
end

local function segment(value)
  if type(value) ~= "string" then return nil end
  if value == "" or #value > 100 or value == "." or value == ".." or value:find("[%c/\\:%[%]#?|*<>%\"]") or value:match("^%.") then return nil end
  return value
end

local function viewPage(hub, key, label)
  if key == "table" then return hub end
  return hub .. "/Views/" .. label
end

local function hasPage(path)
  return space.pageExists(path)
end

-- Each snapshot is compared before compensation. Never remove a path that was
-- present before this operation, a failed write, or a page whose bytes changed.
function notionDB.createPages(pages)
  if readOnly() then error("Space is read-only") end
  local seen, created, pending = {}, {}, nil
  for _, page in ipairs(pages) do
    if seen[page.path] or hasPage(page.path) then error("Page already exists: " .. page.path) end
    seen[page.path] = true
  end
  local ok, failure = pcall(function()
    for _, page in ipairs(pages) do
      if hasPage(page.path) then error("Page already exists: " .. page.path) end
      pending = page.path
      local meta = space.writePage(page.path, page.raw)
      created[#created+1] = {path=page.path, raw=page.raw, meta=meta}
      pending = nil
    end
  end)
  if ok then return end
  local leftovers = {}
  if pending then
    local checked, exists = pcall(hasPage, pending)
    if not checked or exists then leftovers[#leftovers+1] = pending end
  end
  for index=#created,1,-1 do
    local page = created[index]
    local reverted = pcall(function()
      local synced = sync and sync.isEnabled and sync.performFileSync and sync.isEnabled()
      if synced then sync.performFileSync(page.path .. ".md") end
      if not hasPage(page.path) then return end
      if space.readPageWithMeta then
        local current = space.readPageWithMeta(page.path)
        if current.text ~= page.raw then error("Page changed") end
        for _, key in ipairs({"created","lastModified"}) do
          if page.meta and page.meta[key] and (not current.meta or current.meta[key] ~= page.meta[key]) then
            error("Page revision changed")
          end
        end
      elseif space.readPage(page.path) ~= page.raw then
        error("Page changed")
      end
      space.deletePage(page.path)
      if synced then sync.performFileSync(page.path .. ".md") end
      if hasPage(page.path) then error("Page still exists after rollback") end
    end)
    if not reverted then leftovers[#leftovers+1] = page.path end
  end
  local message = tostring(failure)
  if #leftovers > 0 then message=message .. "; could not roll back: " .. table.concat(leftovers, ", ") end
  error(message)
end

function notionDB.create(name, slug, columns, cover)
  if readOnly() then error("Space is read-only") end
  if type(slug) ~= "string" or #slug > 48 or not slug:match("^[a-z0-9][a-z0-9%-]*$") then error("Use a short database ID with a-z, 0-9 and hyphens") end
  if not segment(name) then error("Enter a valid name") end
  local dbTag, hub = "notion-db/" .. slug, "Databases/" .. slug
  local generated = "Library/Keitinn/Notion DB Generated/" .. slug
  if notionDB.definitions[dbTag] or hasPage(generated) then error("Database ID already exists") end
  for _, pair in ipairs(viewNames) do
    if hasPage(viewPage(hub,pair[1],pair[2])) then error("A database view path already exists") end
  end
  validateDefinition(dbTag, columns, cover)
  local pages = {}
  for _, c in ipairs(columns) do
    if c.kind == "relation" and c.target ~= dbTag and not notionDB.getDefinition(c.target) then error("Unknown relation target database: " .. c.target) end
    if c.kind == "sum" or c.kind == "latest" then
      local rel
      for _, item in ipairs(columns) do if item.key == c.relation and item.kind == "relation" then rel=item end end
      local target = rel and notionDB.getDefinition(rel.target)
      local col = target and target.known[c.field]
      if not col and rel and rel.target == dbTag then
        for _, item in ipairs(columns) do if item.key == c.field then col=item end end
      end
      if not col or col.kind ~= (c.kind == "sum" and "number" or "date") then error("Rollup target must be a " .. (c.kind == "sum" and "number" or "date") .. " column") end
    end
  end
  for _, pair in ipairs(viewNames) do
    local kind, label = pair[1], pair[2]
    local attrs = {displayName=name .. (kind == "table" and "" or " · " .. label), dbTag=dbTag}
    if kind == "table" then attrs.tags={"notion-db"}; attrs.dbColumns=columns; attrs.dbCover=cover end
    local body = '# Database\n\n${notionDB.page("' .. hub .. '","' .. dbTag .. '","' .. kind .. '")}\n'
    local raw = "---\n" .. yaml.stringify(attrs):gsub("%s+$","") .. "\n---\n\n" .. body
    pages[#pages+1] = {path=viewPage(hub,kind,label), raw=raw}
  end
  notionDB.createPages(pages)
  notionDB.register(dbTag, columns, cover)
  return hub
end

function notionDB.tabs(hub, active, onSelect)
  local children = {class="notion-db-tabs", role="navigation", ["aria-label"]="Database views"}
  for _, pair in ipairs(viewNames) do
    local path = viewPage(hub, pair[1], pair[2])
    local attributes = {type="button", onclick=function() if onSelect then onSelect(pair[1]) else editor.navigate(path) end end, dom.text(pair[2])}
    if pair[1] == active then attributes["aria-current"]="page" end
    children[#children+1] = dom.button(attributes)
  end
  return widget.htmlBlock(dom.nav(children))
end

local function canonicalRef(value)
  if type(value) ~= "string" then return nil end
  return value:match("^%[%[([^%]|]+)%]%]$") or value:match("^%[%[([^%]|]+)|[^%]]+%]%]$") or value
end

local function rollup(row, spec, targets)
  local values = row[spec.relation]
  if type(values) ~= "table" then values = {values} end
  local count, total, latest, seen = 0, 0, nil, {}
  for _, raw in ipairs(values) do
    local ref = canonicalRef(raw)
    local related = ref and targets[ref]
    if related and not seen[ref] then
      seen[ref] = true
      count = count + 1
      local value = related[spec.field]
      if type(value) == "number" and value == value and math.abs(value) < math.huge then total=total+value end
      if type(value) == "string" and value:match("^%d%d%d%d%-%d%d%-%d%d$") and (not latest or value > latest) then latest=value end
    end
  end
  if spec.kind == "count" then return count end
  if spec.kind == "sum" then return total end
  return latest
end

local function addRecord(dbTag, dateKey, dateValue)
  local title = editor.prompt("Record title")
  if not title then return end
  if not segment(title) then editor.flashNotification("Invalid record title", "error"); return end
  local attrs = {tags={dbTag},displayName=title}
  if dateKey and type(dateValue) == "string" then attrs[dateKey] = dateValue:sub(1,10) end
  local path = "Databases/" .. tagSlug(dbTag) .. "/Records/" .. title
  local ok, result = pcall(object.createPage,path,attrs,"")
  if ok then return result.ref end
  editor.flashNotification(tostring(result),"error")
end

local function titleOf(row)
  return tostring(row.displayName or (row.name or ""):match("([^/]+)$") or row.ref)
end

local function safeCover(value)
  if type(value) ~= "string" then return nil end
  -- A Space-relative raster path only: no external tracking URL or active SVG.
  local ext = value:lower():match("%.([a-z0-9]+)$")
  if not (ext == "png" or ext == "jpg" or ext == "jpeg" or ext == "avif" or ext == "webp" or ext == "gif") then return nil end
  if value:match("^/") or value:find("..",1,true) or value:find("[%c:#?%%\\]") then return nil end
  local path = {}
  for part in value:gmatch("[^/]+") do path[#path+1] = encoding.urlEncode(part) end
  local base = system.getBaseURI():gsub("/+$", "")
  return base .. "/.fs/" .. table.concat(path,"/")
end

function notionDB.render(dbTag, mode)
  if not supported(mode) then return "Edge版が必要です (SilverBullet Edge is required)." end
  local db = notionDB.getDefinition(dbTag)
  if not db then return "Database schema is not loaded." end
  local rows = query[[from row = index.pages(dbTag)]]
  local state = "notion-db:" .. dbTag
  local group, dateKey
  for _, c in ipairs(db.columns) do
    if c.kind == "select" and not group then group=c.key end
    if c.kind == "date" and not dateKey then dateKey=c.key end
  end
  if mode == "board" then
    if not group then return "Add a select column to use Board." end
    return widgets.board(rows,{tag=dbTag,groupBy=group,editable=true,stateKey=state})
  elseif mode == "calendar" then
    if not dateKey then return "Add a date column to use Calendar." end
    local dateStore = state .. ":date-field"
    local chosen = clientStore.get(dateStore)
    if chosen and db.known[chosen] and db.known[chosen].kind == "date" then dateKey=chosen end
    local picker = {["aria-label"]="Calendar date column",onchange=function(event)
      clientStore.set(dateStore,event.target.value)
      editor.invokeCommand("Widgets: Refresh All")
    end}
    for _, column in ipairs(db.columns) do
      if column.kind == "date" then picker[#picker+1]=dom.option {
        value=column.key, selected=column.key==dateKey and "selected" or nil, dom.text(column.label)
      } end
    end
    local controls = widget.htmlBlock(dom.label {dom.text("Date column: "), dom.select(picker)})
    local calendar = widgets.calendar(rows,{tag=dbTag,start=dateKey,endDate=false,views={"month","week"},stateKey=state,
      onAdd=function(day) return addRecord(dbTag,dateKey,day) end})
    return controls .. "\n\n" .. calendar
  elseif mode == "gallery" then
    if #rows == 0 then return "No records yet." end
    local cards = {class="notion-db-gallery"}
    for _, row in ipairs(rows) do
      local path, title, cover = row.name, titleOf(row), safeCover(db.cover and row[db.cover])
      local items = {class="notion-db-card"}
      if cover then items[#items+1] = dom.img {src=cover,alt="",loading="lazy"} end
      items[#items+1] = dom.button {type="button",onclick=function() editor.navigate(path) end,dom.text(title)}
      cards[#cards+1] = dom.article(items)
    end
    return widget.htmlBlock(dom.div(cards))
  end
  if #rows == 0 then
    return widget.htmlBlock(dom.div {
      dom.p {dom.text("No records yet.")},
      not readOnly() and dom.button {type="button",onclick=function()
        if addRecord(dbTag) then editor.invokeCommand("Widgets: Refresh All") end
      end,dom.text("Add record")} or nil,
    })
  end
  local columns = {{label="Record",value=titleOf,type="text",sortable=true,filter=true,render=function(row)
    return dom.button {type="button",class="notion-db-record-link", onclick=function() editor.navigate(row.name) end, dom.text(titleOf(row))}
  end}}
  local indexes = {}
  for _, col in ipairs(db.columns) do
    local c = col
    if aggregates[c.kind] then
      local target = db.known[c.relation].target
      if not indexes[target] then
        local related = {}
        for _, row in ipairs(query[[from p = index.pages(target)]]) do related[row.name] = row end
        indexes[target] = related
      end
      local lookup = indexes[target]
      columns[#columns+1] = {label=c.label, value=function(row) return rollup(row,c,lookup) end,
        schema=c.kind == "latest" and schema.date() or schema.number(),sortable=true,filter=true}
    else
      columns[#columns+1] = {attribute=c.key,label=c.label,editable=true,sortable=true,filter=true}
    end
  end
  return widgets.table(rows,{tag=dbTag,columns=columns,stateKey=state,onAdd=function() return addRecord(dbTag) end})
end

function notionDB.page(hub, dbTag, initial)
  local key = "keitinn.notion-db.view:" .. dbTag
  local mode = clientStore.get(key) or initial or "table"
  local controls = notionDB.tabs(hub,mode,function(value)
    clientStore.set(key,value)
    editor.invokeCommand("Widgets: Refresh All")
  end)
  return controls .. "\n\n" .. notionDB.render(dbTag,mode)
end

```

```space-lua
local draft

local function clean(value)
  return (tostring(value or ""):gsub("^%s+", ""):gsub("%s+$", ""))
end

local function strings(value)
  local items = {}
  for item in tostring(value or ""):gmatch("[^,]+") do
    local edited = clean(item)
    if edited ~= "" then items[#items+1] = edited end
  end
  return items
end

local function field(label, value, assign, placeholder, accessibility)
  return dom.label {
    dom.text(label),
    dom.input {type="text",value=value or "",placeholder=placeholder or "",autocomplete="off",
      ["aria-label"]=accessibility or label,oninput=function(event) assign(event.target.value) end},
  }
end

local kinds = {{"text","Text"},{"number","Number"},{"date","Date"},{"select","Select"},{"check","Checkbox"},
  {"url","URL"},{"relation","Relation"},{"count","Rollup: count"},{"sum","Rollup: sum"},{"latest","Rollup: latest date"}}

local function columnRow(col, i)
  local types = {["aria-label"]="Column " .. i .. " type",onchange=function(event) col.kind = event.target.value end}
  for _, pair in ipairs(kinds) do types[#types+1]=dom.option {
    value=pair[1],selected=col.kind==pair[1] and "selected" or nil,dom.text(pair[2]),
  } end
  return dom.fieldset {
    dom.legend {dom.text("Column " .. i)},
    field("Label",col.label,function(v) col.label=v end,"e.g. Due","Column " .. i .. " label"),
    field("Key",col.key,function(v) col.key=v end,"e.g. col_due","Column " .. i .. " key"),
    dom.label {dom.text("Type"),dom.select(types)},
    field("Options / target DB / relation key",col.extra,function(v) col.extra=v end,"Comma-separated options, target DB ID, or relation key","Column " .. i .. " input"),
    field("Target field for sum/latest",col.field,function(v) col.field=v end,"e.g. col_amount","Column " .. i .. " target field"),
    dom.label {dom.input {type="checkbox",checked=col.multiple and "checked" or nil,onchange=function(event) col.multiple=event.target.checked == true end},
      dom.text("Allow multiple related pages")},
  }
end

local function keyFor(label)
  return "col_" .. (label:lower():gsub("[^a-z0-9_]+","_"):gsub("^_+",""):gsub("_+$",""))
end

local function compile(data)
  local output = {}
  for _, raw in ipairs(data.rows) do
    local label = clean(raw.label)
    if label ~= "" then
      local extra = clean(raw.extra)
      local c = {key=clean(raw.key),label=label,kind=raw.kind}
      if c.key == "" then
        c.key=keyFor(label)
        if c.key=="col_" then c.key="col_field_"..tostring(#output+1) end

      end
      if c.kind == "select" then c.options=strings(extra) end
      if c.kind == "relation" then
        c.target=extra:match("^notion%-db/") and extra or "notion-db/" .. extra
        c.multiple=raw.multiple==true
      end
      if c.kind == "count" or c.kind == "sum" or c.kind == "latest" then
        c.relation=extra
        if c.kind ~= "count" then c.field=clean(raw.field) end
      end
      output[#output+1]=c
    end
  end
  if #output==0 then error("Add at least one column") end
  local cover=clean(data.cover)
  return output, cover ~= "" and cover or nil
end

view.define {
  name="notion-db-create", title="Create database", dock="modal",refreshOnOpen=true,
  content=function()
    if not draft then return dom.div {dom.text("Open with Notion DB: Create database.")} end
    local data=draft
    local items={class="notion-db-form"}
    items[#items+1]=field("Database name",data.name,function(v) data.name=v end,"Project tracker")
    items[#items+1]=field("Database ID",data.slug,function(v) data.slug=v end,"project-tracker")
    items[#items+1]=field("Gallery cover column key (optional)",data.cover,function(v) data.cover=v end,"col_cover")
    for i,col in ipairs(data.rows) do items[#items+1]=columnRow(col,i) end
    items[#items+1]=dom.button {type="button",onclick=function()
      if #data.rows>=40 then editor.flashNotification("Maximum of 40 columns", "error"); return end
      data.rows[#data.rows+1]={kind="text"}
      view.open("notion-db-create",{focus=false})
    end,dom.text("Add column")}
    items[#items+1]=dom.button {type="button",onclick=function()
      if data.busy then return end
      data.busy=true
      local ok,result=pcall(function()
        local columns,cover=compile(data)
        return notionDB.create(clean(data.name),clean(data.slug),columns,cover)
      end)
      data.busy=false
      if not ok then editor.flashNotification(tostring(result),"error"); return end
      draft=nil
      editor.hidePanel("modal")
      editor.navigate(result)
      editor.flashNotification("Database created")
    end,dom.text("Create database")}
    return dom.div(items)
  end,
}

command.define {
  name="Notion DB: Create database",requireMode="rw",opensInput=true,
  run=function()
    draft={rows={{kind="text"},{kind="select"},{kind="date"},{kind="text"},{kind="relation"},{kind="count"},{kind="sum"},{kind="latest"}}}
    view.open("notion-db-create",{focus=false})
  end,
}
```

```space-style
.notion-db-form { display: grid; gap: .5rem; max-height: 70vh; overflow: auto; padding: .7rem; }
.notion-db-form fieldset { display: grid; gap: .3rem; }
.notion-db-form label { display: grid; gap: .15rem; }
.notion-db-tabs { display: flex; flex-wrap: wrap; gap: .4rem; margin-block: .5rem; }
.notion-db-tabs button[aria-current=page] { font-weight: 700; border-bottom: 2px solid currentColor; }
.notion-db-gallery { display: grid; grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr)); gap: .8rem; }
.notion-db-card { border: 1px solid currentColor; border-radius: .45rem; overflow: hidden; }
.notion-db-card img { width: 100%; height: 10rem; object-fit: cover; display: block; }
.notion-db-record-link { cursor: pointer; color: var(--link-color, currentColor); text-decoration: underline; border: 0; background: transparent; }
.notion-db-card button { width: 100%; text-align: left; padding: .65rem; }
```
