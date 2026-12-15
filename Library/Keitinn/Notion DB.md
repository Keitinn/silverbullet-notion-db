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

do
notionDB = notionDB or {}
local F = {}
notionDB.formula = F

local precedence = {["="]=1,["!="]=1,["<"]=1,["<="]=1,[">"]=1,[">="]=1,
  ["&"]=2,["+"]=3,["-"]=3,["*"]=4,["/"]=4}
local arity = {["if"]=3,daysBetween=2,today=0}
local function finite(n)
  return type(n) == "number" and n == n and n > -math.huge and n < math.huge
end

function F.compile(input)
  if type(input) ~= "string" or #input == 0 or #input > 1024 then
    return nil, "Formula must contain 1–1024 characters"
  end
  local function run()
    local tokens, i = {}, 1
    while i <= #input do
      local rest = input:sub(i)
      local ch = rest:sub(1,1)
      local skip = rest:match("^%s+")
      local kind, value, size
      if skip then size = #skip
      elseif ch == "[" then
        local e = rest:find("]",2,true)
        if not e or e == 2 then error("Invalid column reference at " .. i,0) end
        kind,value,size = "ref",rest:sub(2,e-1),e
      elseif ch == '"' or ch == "'" then
        local j, parts = 2, {}
        while j <= #rest and rest:sub(j,j) ~= ch do
          local c = rest:sub(j,j)
          if c == "\\" then
            j = j + 1
            c = rest:sub(j,j)
            if c ~= ch and c ~= "\\" then error("Invalid string escape",0) end
          end
          parts[#parts+1] = c
          j = j + 1
        end
        if j > #rest then error("Unclosed string at " .. i,0) end
        kind,value,size = "literal",table.concat(parts),j
      else
        local number = rest:match("^%d+%.%d+") or rest:match("^%d+") or rest:match("^%.%d+")
        local name = rest:match("^[a-zA-Z_][a-zA-Z_0-9]*")
        local two = rest:sub(1,2)
        if number then
          kind,value,size = "literal",tonumber(number),#number
        elseif name then
          kind,value,size = "name",name,#name
          if name == "true" or name == "false" then kind,value = "literal",name == "true" end
        elseif precedence[two] then kind,size = two,2
        elseif precedence[ch] or ch == "(" or ch == ")" or ch == "," then kind,size = ch,1
        else error("Unexpected character at " .. i,0) end
      end
      if kind then tokens[#tokens+1] = {kind=kind,value=value,pos=i} end
      if #tokens > 160 then error("Formula has too many tokens",0) end
      i = i + size
    end
    tokens[#tokens+1] = {kind="end",pos=i}
    local cursor = 1
    local function take(kind)
      local t = tokens[cursor]
      if t.kind ~= kind then error("Expected " .. kind .. " at " .. t.pos,0) end
      cursor = cursor + 1
    end
    local parse
    parse = function(minimum, depth)
      if depth > 24 then error("Formula is nested too deeply",0) end
      local t = tokens[cursor]
      local left
      if t.kind == "literal" or t.kind == "ref" then
        left = t
        cursor = cursor + 1
      elseif t.kind == "-" then
        cursor = cursor + 1
        left = {kind="negative",child=parse(5,depth+1)}
      elseif t.kind == "(" then
        take("(")
        left = parse(1,depth+1)
        take(")")
      elseif t.kind == "name" and arity[t.value] ~= nil then
        cursor = cursor + 1
        take("(")
        local args = {}
        for index = 1, arity[t.value] do
          if index > 1 then take(",") end
          args[index] = parse(1,depth+1)
        end
        take(")")
        left = {kind=t.value,args=args}
      else error("Expected a value or supported function at " .. t.pos,0) end
      while true do
        local operator = tokens[cursor].kind
        local p = precedence[operator]
        if not p or p < minimum then break end
        cursor = cursor + 1
        left = {kind=operator,left=left,right=parse(p+1,depth+1)}
      end
      return left
    end
    local tree = parse(1,0)
    take("end")
    return tree
  end
  local ok,result = pcall(run)
  if not ok then return nil,tostring(result) end
  return result
end

-- Gregorian date ordinals without time zone, DST, or permissive date parsing.
local function day(s)
  if type(s) ~= "string" then return nil end
  local y,m,d = s:match("^(%d%d%d%d)%-(%d%d)%-(%d%d)$")
  if not y then return nil end
  y,m,d = tonumber(y),tonumber(m),tonumber(d)
  local leap = y % 4 == 0 and (y % 100 ~= 0 or y % 400 == 0)
  local lengths = {31,leap and 29 or 28,31,30,31,30,31,31,30,31,30,31}
  if y == 0 or not lengths[m] or d < 1 or d > lengths[m] then return nil end
  local yr = y - 1
  local result = yr*365 + math.floor(yr/4) - math.floor(yr/100) + math.floor(yr/400) + d
  for index = 1, m-1 do result = result + lengths[index] end
  return result
end

function F.evaluate(tree, lookup, today)
  local count = 0
  local function visit(node)
    count = count + 1
    if count > 160 then error("Formula evaluation limit exceeded",0) end
    local op = node.kind
    if op == "literal" then
      if type(node.value) == "number" and not finite(node.value) then error("Number is not finite",0) end
      return node.value
    end
    if op == "ref" then
      local v,err = lookup(node.value)
      if err then error(err,0) end
      if v ~= nil and type(v) ~= "boolean" and type(v) ~= "string" and not finite(v) then
        error("Column must be a scalar: " .. node.value,0)
      end
      if type(v) == "string" and #v > 4096 then error("Text exceeds 4096 characters",0) end
      return v
    end
    if op == "today" then
      if not day(today) then error("Today is unavailable",0) end
      return today
    end
    if op == "if" then
      local cond = visit(node.args[1])
      if type(cond) ~= "boolean" then error("if expects a true/false condition",0) end
      if cond then return visit(node.args[2]) end
      return visit(node.args[3])
    end
    if op == "daysBetween" then
      local a,b = day(visit(node.args[1])),day(visit(node.args[2]))
      if not a or not b then error("daysBetween expects two valid yyyy-mm-dd dates",0) end
      return b-a
    end
    if op == "negative" then
      local n = visit(node.child)
      if not finite(n) then error("Expected a number",0) end
      return -n
    end
    local a,b = visit(node.left),visit(node.right)
    if op == "=" then return a == b end
    if op == "!=" then return a ~= b end
    if op == "&" then
      local s = (a == nil and "" or tostring(a)) .. (b == nil and "" or tostring(b))
      if #s > 4096 then error("Text exceeds 4096 characters",0) end
      return s
    end
    if op == "<" or op == ">" or op == "<=" or op == ">=" then
      if not ((finite(a) and finite(b)) or (type(a) == "string" and type(b) == "string")) then
        error("Comparison expects two numbers or two strings",0)
      end
      if op == "<" then return a < b end
      if op == ">" then return a > b end
      if op == "<=" then return a <= b end
      return a >= b
    end
    if not finite(a) or not finite(b) then error("Arithmetic expects two numbers",0) end
    local value
    if op == "+" then value = a + b
    elseif op == "-" then value = a - b
    elseif op == "*" then value = a * b
    else
      if b == 0 then error("Division by zero",0) end
      value = a / b
    end
    if not finite(value) then error("Result is not finite",0) end
    return value
  end
  local ok,result = pcall(visit,tree)
  if not ok then return nil,tostring(result) end
  return result
end

function F.cell(columns, row, key, today)
  local byKey, byLabel, active, memo = {}, {}, {}, {}
  for _,col in ipairs(columns) do
    byKey[col.key] = col
    if byLabel[col.label] == nil then byLabel[col.label] = col.key else byLabel[col.label] = false end
  end
  local resolve
  resolve = function(name)
    local target = name
    if not byKey[target] then
      target = byLabel[name]
      if target == false then return nil,"Ambiguous column: " .. name end
      if not target then return nil,"Unknown column: " .. name end
    end
    local col = byKey[target]
    if col.kind ~= "formula" then return row[target] end
    if active[target] then return nil,"Circular formula: " .. target end
    if memo[target] then return memo[target].value,memo[target].err end
    active[target] = true
    local ast,err = F.compile(col.expression)
    local v
    if ast then v,err = F.evaluate(ast,resolve,today) end
    active[target] = nil
    memo[target] = {value=v,err=err}
    return v,err
  end
  return resolve(key)
end

function notionDB.statusOptions(groups)
  local ordered = {"notStarted","inProgress","complete"}
  if groups == nil then groups = {
    notStarted={"未着手"},inProgress={"進行中"},complete={"完了"},
  } end
  if type(groups) ~= "table" then return nil,"Status requires three groups" end
  local seen, choices = {}, {}
  for _,group in ipairs(ordered) do
    local options = groups[group]
    if type(options) ~= "table" or #options == 0 then return nil,"Empty status group: " .. group end
    for _,value in ipairs(options) do
      if type(value) ~= "string" or #value > 160 or value:match("^%s*$") or seen[value] then
        return nil,"Invalid or duplicate status option"
      end
      seen[value] = true
      choices[#choices+1] = value
      if #choices > 40 then return nil,"Status must have at most 40 options" end
    end
  end
  return choices, nil, groups
end

end


-- People and automatic metadata in a database are regular Markdown data.
-- Keep only account names. A deployment without usernames is not a named user.
local P = {}
notionDB.people=P
P.fields = {
  {flag="createdBy",key="notionCreatedBy",label="Created by",by=true,new=true},
  {flag="createdAt",key="notionCreatedAt",label="Created at",new=true},
  {flag="updatedBy",key="notionUpdatedBy",label="Updated by",by=true},
  {flag="updatedAt",key="notionUpdatedAt",label="Updated at"},
}

function P.normal(raw)
  local out={names={},known={}}
  local duplicate=false
  for _,a in ipairs(type(raw)=="table" and raw or {}) do
    local n=type(a)=="table" and a.username
    if type(n)=="string" and n~="" and not n:find("[%c%s@]") then
      if not out.known[n] then out.known[n]=true;out.names[#out.names+1]=n end
      if a.me==true then
        if out.me and out.me~=n then duplicate=true end
        out.me=n
      end
    end
  end
  if duplicate then out.me=nil end
  table.sort(out.names)
  return out
end
function P.roster()
  local ok,value=pcall(function() return system.listAccounts() end)
  return P.normal(ok and value or {})
end
function P.values(v)
  if type(v)=="table" then return v end
  if v==nil or v=="" then return {} end
  return {v}
end
function P.has(v,name)
  if not name then return false end
  for _,n in ipairs(P.values(v)) do if n==name then return true end end
  return false
end
function P.text(v,accounts)
  local out={}
  for _,n in ipairs(P.values(v)) do
    out[#out+1]=accounts.known[n] and n or "不明なユーザー"
  end
  return table.concat(out,", ")
end
function P.valid(c,v,accounts)
  if v==nil or v=="" then return nil,true end
  if (c.multiple==true)~=(type(v)=="table") then return nil,false end
  local names,seen=P.values(v),{}
  for k,name in pairs(names) do
    if type(k)~="number" or k<1 or k>#names or k%1~=0 or not accounts.known[name] or seen[name] then return nil,false end
    seen[name]=true
  end
  return v,true
end
function P.stamp(attrs,flags,creation,accounts)
  local now
  for _,f in ipairs(P.fields) do
    if flags and flags[f.flag]==true and (creation or not f.new) then
      if f.by then
        accounts=accounts or P.roster()
        if not accounts.me then error("No signed-in account available for automatic metadata") end
        attrs[f.key]=accounts.me
      else
        now=now or os.date("!%Y-%m-%dT%H:%M:%SZ")
        attrs[f.key]=now
      end
    end
  end
end
function P.attach(db,flags)
  db.audit=type(flags)=="table" and flags or {}
  local columns={}
  for i,c in ipairs(db.columns) do columns[i]=c end
  for _,f in ipairs(P.fields) do
    if db.audit[f.flag]==true then
      local c={key=f.key,label=f.label,kind="audit",by=f.by}
      columns[#columns+1]=c
      db.known[c.key]=c
    end
  end
  db.columns=columns
  db.managed=db.audit.updatedBy==true or db.audit.updatedAt==true
end
function P.cell(row,c,tag,roster,editable,rendered)
  local v=row[c.key]
  local shown
  if c.kind=="person" or c.by then shown=P.text(v,roster)
  elseif c.kind=="relation" then shown=rendered
  elseif v~=nil then shown=tostring(v) end
  if not shown or shown=="" then shown="—" end
  if not editable then return dom.span {class="notion-db-path",title=shown,dom.text(shown)} end
  return dom.button {type="button",class="notion-db-person-edit",
    ["aria-label"]="Edit "..c.label.." · "..(row.displayName or row.name:match("[^/]+$")),
    title=shown,onclick=function() notionDB.edit.cell(tag,row,c) end,dom.text(shown)}
end
function P.actions(tag,db,key)
  if not db.managed or system.getMode()~="rw" then return nil end
  local c=db.known[key]
  return {{label="Edit "..c.label,run=function(row) notionDB.edit.cell(tag,row,c) end}}
end

local kinds = {person=true,text=true, number=true, date=true, select=true, check=true, url=true, relation=true, status=true, formula=true}
local aggregates = {count=true, sum=true, latest=true}
local viewNames = {{"table","Table"},{"board","Board"},{"calendar","Calendar"},{"gallery","Gallery"}}

local function validKey(key)
  return type(key) == "string" and #key <= 64 and key:match("^col_[a-z0-9][a-z0-9_]*$") ~= nil
end

local function tagSlug(value)
  return type(value) == "string" and value:match("^notion%-db/([a-z0-9%-]+)$")
end

local function props(c)
  if c.kind=="person" then return c.multiple and schema.array(schema.string()) or schema.string() end
  if c.kind == "number" then return schema.number() end
  if c.kind == "check" then return schema.boolean() end
  if c.kind == "date" then return schema.date() end
  if c.kind == "select" then return schema.enum(c.options) end
  if c.kind == "status" then
    local choices,err=notionDB.statusOptions(c.groups)
    if not choices then error(err) end
    return schema.enum(choices)
  end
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
    if c.kind=="person" and c.multiple~=nil and type(c.multiple)~="boolean" then error("Invalid person mode") end
    if c.kind == "relation" and not tagSlug(c.target) then error("Invalid target database tag") end
    if c.kind == "select" then
      if type(c.options) ~= "table" or #c.options == 0 or #c.options > 40 then error("Select requires 1–40 options") end
      local seen = {}
      for _, option in ipairs(c.options) do
        if type(option) ~= "string" or option == "" or #option > 160 or seen[option] then error("Invalid or duplicate option") end
        seen[option] = true
      end
    end
    if c.kind == "formula" then
      if type(c.expression)~="string" or #c.expression<1 or #c.expression>1024 then error("Invalid formula expression") end
    elseif not aggregates[c.kind] then properties[c.key] = props(c) end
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
local hubAuthority,hubFingerprint={},{}
function notionDB.register(dbTag, columns, cover, fromHub)
  if not fromHub and hubAuthority[dbTag] then return notionDB.definitions[dbTag] end
  local definition, properties = validateDefinition(dbTag, columns, cover)
  tag.define {name=dbTag, tagPage="Databases/" .. tagSlug(dbTag), schema={type="object",properties=properties}}
  notionDB.definitions[dbTag] = definition
  if fromHub then hubAuthority[dbTag]=true end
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
  local signature=yaml.stringify({columns=attrs.dbColumns,cover=attrs.dbCover,audit=attrs.dbAudit})
  if hubAuthority[attrs.dbTag] and hubFingerprint[attrs.dbTag]==signature then return notionDB.definitions[attrs.dbTag] end
  local definition=notionDB.register(attrs.dbTag, attrs.dbColumns, attrs.dbCover,true)
  P.attach(definition,attrs.dbAudit)
  hubFingerprint[attrs.dbTag]=signature
  return definition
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
  local path = "Databases/" .. slug
  local ok, result = pcall(function()
    local raw = editor and editor.getCurrentPage and editor.getCurrentPage()==path and editor.getText() or space.readPage(path)
    local fm = raw:match("^%-%-%-\r?\n(.-)\r?\n%-%-%-")
    if fm then return registerHub(path, yaml.parse(fm)) end
  end)
  if ok and result then return result end
  return notionDB.definitions[dbTag]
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

local function relationLabel(path, related)
  local title = related and related.displayName
  if type(title) == "string" and title:match("%S") then return title end
  return path:match("([^/]+)/*$") or path
end

local function relationValues(value)
  if type(value) ~= "table" then value = {value} end
  local refs = {}
  for _, raw in ipairs(value) do
    local path = canonicalRef(raw)
    if path and path ~= "" then refs[#refs+1] = path end
  end
  return refs
end

function notionDB.relationText(value, targets)
  local labels = {}
  for _, path in ipairs(relationValues(value)) do
    labels[#labels+1] = relationLabel(path, targets[path])
  end
  return table.concat(labels, ", ")
end

function notionDB.relationContent(value, targets)
  local labels = {class="notion-db-relation-label"}
  for _, path in ipairs(relationValues(value)) do
    if #labels > 0 then labels[#labels+1] = dom.text(", ") end
    local label = dom.text(relationLabel(path, targets[path]))
    if targets[path] then
      labels[#labels+1] = dom.a {href="#",title=path,onclick=function(event)
        event.preventDefault()
        event.stopPropagation()
        editor.navigate(path)
      end,label}
    else
      labels[#labels+1] = dom.span {title=path,label}
    end
  end
  return dom.span(labels)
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

-- Saved view definitions are plain data; inputs are never evaluated as code.
notionDB.views = {}
local saved = notionDB.views
local viewKinds = {table=true,board=true,calendar=true,gallery=true}
local scalarOps={eq=true,empty=true,not_empty=true}
local typedOps={
  person={me=true,contains=true},
  text={contains=true}, url={contains=true}, relation={contains=true},
  number={gt=true,lt=true}, count={gt=true,lt=true}, sum={gt=true,lt=true},
  date={before=true,within=true}, latest={before=true,within=true},
  check={checked=true,unchecked=true},
}
local labels={me="自分を含む",eq="equals",empty="is empty",not_empty="is not empty",contains="contains",
  gt="greater than",lt="less than",before="before",within="within next N days",
  checked="is checked",unchecked="is unchecked"}
local noValue={me=true,empty=true,not_empty=true,checked=true,unchecked=true}
local function blank(v) return v==nil or v=="" or (type(v)=="table" and next(v)==nil) end
local function trimView(s) return (s:gsub("^%s+",""):gsub("%s+$","")) end
local function dayNumber(s)
  if type(s)~="string" then return end
  local y,m,d=s:match("^(%d%d%d%d)%-(%d%d)%-(%d%d)$")
  if not y then return end
  y,m,d=tonumber(y),tonumber(m),tonumber(d)
  local leap=y%4==0 and (y%100~=0 or y%400==0)
  if y<1 or m<1 or m>12 or d<1 or d>({31,leap and 29 or 28,31,30,31,30,31,31,30,31,30,31})[m] then return end
  local year=y-1
  return year*365+math.floor(year/4)-math.floor(year/100)+math.floor(year/400)+
    ({0,31,59,90,120,151,181,212,243,273,304,334})[m]+d+(leap and m>2 and 1 or 0)
end
local function viewKind(db,key)
  if key=="displayName" then return "text" end
  return db.known[key] and db.known[key].kind
end
local function naturalValues(kind,value)
  if kind=="number" or kind=="count" or kind=="sum" then
    if type(value)~="number" or value~=value or value==math.huge or value==-math.huge then return end
    return value
  elseif kind=="check" then
    if type(value)=="boolean" then return value end
  elseif type(value)=="string" then return value
  end
end
function saved.matches(filter,kind,value,today,username)
  if filter.op=="me" then return kind=="person" and notionDB.people.has(value,username) end
  local op,want=filter.op,filter.value
  if op=="empty" then return blank(value) end
  if op=="not_empty" then return not blank(value) end
  if op=="checked" then return value==true end
  if op=="unchecked" then return value==false end
  if op=="contains" then
    if type(want)~="string" then return false end
    local function has(v) return type(v)=="string" and v:lower():find(want:lower(),1,true)~=nil end
    if type(value)=="table" then
      for _,v in ipairs(value) do if has(v) then return true end end
      return false
    end
    return has(value)
  end
  if op=="before" or op=="within" then
    local actual,base=dayNumber(value),dayNumber(op=="before" and want or today)
    if not actual or not base then return false end
    if op=="before" then return actual<base end
    return type(want)=="number" and actual>=base and actual<=base+want
  end
  value=naturalValues(kind,value)
  if value==nil then return false end
  if op=="eq" then return value==want end
  return type(value)=="number" and type(want)=="number" and
    ((op=="gt" and value>want) or (op=="lt" and value<want))
end
function saved.validate(defs,db)
  if type(defs)~="table" or #defs<1 or #defs>30 then error("Keep between 1 and 30 views") end
  local names,ids={},{}
  local function groupOK(key)
    local c=db.known[key]
    return c and ((c.kind=="select" and not c.multiple) or c.kind=="check" or c.kind=="status")
  end
  for _,v in ipairs(defs) do
    if type(v.id)~="string" or not v.id:match("^[%w%-]+$") or #v.id>64 or ids[v.id] then error("Invalid or duplicate view ID") end
    if type(v.name)~="string" or #v.name>90 or trimView(v.name)=="" or v.name:find("[%c]") or names[trimView(v.name):lower()] then error("Invalid or duplicate view name") end
    if not viewKinds[v.kind] then error("Unknown view type") end
    ids[v.id],names[trimView(v.name):lower()]=true,true
    if v.group and (v.kind~="board" or not groupOK(v.group)) then error("Board grouping needs a single-select, status, or checkbox column") end
    if v.date and (v.kind~="calendar" or viewKind(db,v.date)~="date") then error("Calendar needs a date column") end
    local keys={}
    for _,key in ipairs(v.visible or {}) do
      if not db.known[key] or keys[key] then error("Unknown or duplicate visible column") end
      keys[key]=true
    end
    keys={}
    for _,rule in ipairs(v.sort or {}) do
      if not viewKind(db,rule.key) or keys[rule.key] or (rule.desc~=nil and type(rule.desc)~="boolean") then error("Invalid or duplicate sorting column") end
      keys[rule.key]=true
    end
    if #(v.filters or {})>30 then error("Up to 30 filter conditions") end
    for _,f in ipairs(v.filters or {}) do
      local kind=viewKind(db,f.key)
      if not kind or not (scalarOps[f.op] or (typedOps[kind] or {})[f.op]) then error("Operator does not fit column type") end
      if (kind=="person" or kind=="audit") and type(f.value)=="string" and f.value:find("@",1,true) then error("Use account names, not email addresses") end
      if f.op=="me" and f.value~=nil then error("Personal filters store no username") end
      if f.op=="within" then
        if type(f.value)~="number" or f.value%1~=0 or f.value<0 or f.value>3650 then error("Days must be an integer between 0 and 3650") end
      elseif f.op=="before" or (f.op=="eq" and (kind=="date" or kind=="latest")) then
        if not dayNumber(f.value) then error("Enter a real date (YYYY-MM-DD)") end
      elseif not noValue[f.op] and (naturalValues(kind,f.value)==nil or blank(f.value)) then
        error("Enter a value matching the column type")
      end
    end
  end
  return defs
end
function saved.apply(rows,v,db,get,today,username)
  local result={}
  get=get or function(row,key) return row[key] end
  for i,row in ipairs(rows) do
    local keep=true
    for _,filter in ipairs(v.filters or {}) do
      if not saved.matches(filter,viewKind(db,filter.key),get(row,filter.key),today,username) then keep=false;break end
    end
    if keep then result[#result+1]={row=row,index=i} end
  end
  table.sort(result,function(a,b)
    for _,rule in ipairs(v.sort or {}) do
      local kind=viewKind(db,rule.key)
      local x,y=naturalValues(kind,get(a.row,rule.key)),naturalValues(kind,get(b.row,rule.key))
      if x~=y then
        if x==nil then return false end
        if y==nil then return true end
        if type(x)=="boolean" then x=x and 1 or 0; y=y and 1 or 0 end
        if rule.desc then return x>y end
        return x<y
      end
    end
    return a.index<b.index
  end)
  local out={}
  for _,entry in ipairs(result) do out[#out+1]=entry.row end
  return out
end
function saved.save(hub,db,defs,isReadOnly,write)
  if isReadOnly() then error("This space is read-only") end
  saved.validate(defs,db)
  return write(hub,defs)
end

function saved.defaults()
  local defs={}
  for _,pair in ipairs(viewNames) do defs[#defs+1]={id=pair[1],name=pair[2],kind=pair[1]} end
  return defs
end
local function copyView(value,depth)
  if type(value)~="table" then return value end
  depth=depth or 0
  if depth>8 then error("Saved view configuration is nested too deeply") end
  local out={}
  for k,v in pairs(value) do out[k]=copyView(v,depth+1) end
  return out
end
-- Store only device-local presentation under a user-specific clientStore key.
function notionDB.deviceKey(dbTag, viewId)
  local who = "anonymous"
  local ok, users = pcall(function() return system.listAccounts() end)
  if ok and type(users)=="table" then
    for _,u in ipairs(users) do
      if u.me and type(u.username)=="string" and u.username~="" and not u.username:find("@",1,true) then
        who = "user:" .. #u.username .. ":" .. u.username
        break
      end
    end
  end
  return "notion-db.local:"..who..":"..dbTag..":"..(viewId or "tabs")
end

-- Never replace a whole definition using values from a stale dialog. For an
-- object.update on a record, compare only the fields in the proposed patch.
local function changed()
  error("他の人が変更しました。開き直してください",0)
end
local function frontmatter(raw)
  local header=raw:match("^%-%-%-\r?\n(.-)\r?\n%-%-%-[ \t]*\r?\n")
  if not header then changed() end
  local fields=yaml.parse(header)
  if type(fields)~="table" then changed() end
  return fields
end
local function checkSnapshot(expected, current, fields)
  if expected==current then return end
  if not fields or not fields[1] then changed() end
  local before,after=frontmatter(expected),frontmatter(current)
  if yaml.stringify({tags=before.tags})~=yaml.stringify({tags=after.tags}) then changed() end
  for _,key in ipairs(fields) do
    if yaml.stringify({value=before[key]})~=yaml.stringify({value=after[key]}) then changed() end
  end
end
function notionDB.assertUnchanged(path,expected,fields)
  if system.getMode()~="rw" then error("Space is read-only",0) end
  if type(expected)~="string" then changed() end
  local ok,current=pcall(function()
    if sync and sync.isEnabled and sync.isEnabled() then sync.performFileSync(path..".md") end
    return space.readPage(path)
  end)
  if not ok or type(current)~="string" then changed() end
  checkSnapshot(expected,current,fields)
  -- A currently open editor can also contain an unsaved change. Do not replace it.
  if editor and editor.getCurrentPage and editor.getCurrentPage()==path then
    checkSnapshot(expected:gsub("\r\n","\n"),editor.getText(),fields)
  end
  if system.getMode()~="rw" then error("Space is read-only",0) end
  return true
end

local function hubViews(hub,dbTag)
  local raw=editor.getCurrentPage()==hub and editor.getText() or space.readPage(hub)
  local header=raw:match("^%-%-%-%s*\n(.-)\n%-%-%-%s*\n")
  local attrs=header and yaml.parse(header)
  if type(attrs)~="table" or attrs.dbTag~=dbTag then error("Database definition does not match the page") end
  return attrs.dbViews and copyView(attrs.dbViews) or saved.defaults(), raw
end
local function chooseViewValue(message,options,current)
  if #options==0 then error("No available options") end
  local valid={}
  for _,v in ipairs(options) do valid[v]=true end
  local value=editor.prompt(message.." ["..table.concat(options,", ").."]",current or options[1])
  if value==nil then return end
  if not valid[value] then error("Select one of the listed options") end
  return value
end
local function listColumns(db,accept)
  local keys={}
  for _,c in ipairs(db.columns) do if not accept or accept(c) then keys[#keys+1]=c.key end end
  return keys
end
local function typeViewValue(kind,input)
  if kind=="check" then
    if input=="true" then return true elseif input=="false" then return false end
    error("Enter true or false")
  end
  if kind=="number" or kind=="count" or kind=="sum" then return tonumber(input) end
  return input
end
local function viewConfig(view,db,dbTag)
  local action=chooseViewValue("View settings",{"kind","filter","remove-filter","sort","remove-sort","columns","group","date","width"})
  if not action then return false end
  if action=="kind" then
    local kind=chooseViewValue("View type",{"table","board","calendar","gallery"},view.kind)
    if not kind then return false end
    view.kind,view.group,view.date=kind,nil,nil
  elseif action=="width" then
    if view.kind~="table" then error("Use a table view to set local column widths") end
    local keys=listColumns(db)
    table.insert(keys,1,"displayName")
    local key=chooseViewValue("Local column width",keys)
    if not key then return false end
    local storage=notionDB.deviceKey(dbTag,view.id)..":width:"..key
    local value=editor.prompt("Width in rem (6–64), or auto. This browser only.",tostring(clientStore.get(storage) or "auto"))
    if not value then return false end
    if value=="auto" then clientStore.set(storage,"auto")
    else
      local n=tonumber(value)
      if not n or n~=math.floor(n) or n<6 or n>64 then error("Enter an integer from 6 to 64, or auto") end
      clientStore.set(storage,n)
    end
    editor.invokeCommand("Widgets: Refresh All")
    return false
  elseif action=="columns" then
    local keys=listColumns(db)
    local input=editor.prompt("Column keys in display order, comma-separated; * means all; blank means title only. Available: "..table.concat(keys,", "),view.visible and table.concat(view.visible,",") or "*")
    if input==nil then return false end
    if trimView(input)=="*" then view.visible=nil else
      view.visible={}
      for key in input:gmatch("[^,]+") do view.visible[#view.visible+1]=trimView(key) end
    end
  elseif action=="group" or action=="date" then
    if (action=="group" and view.kind~="board") or (action=="date" and view.kind~="calendar") then error("This setting does not apply to the view type") end
    local keys=listColumns(db,function(c)
      if action=="date" then return c.kind=="date" end
      return c.kind=="check" or c.kind=="status" or (c.kind=="select" and not c.multiple)
    end)
    local key=chooseViewValue("Column",keys,view[action])
    if not key then return false end
    view[action]=key
  elseif action=="remove-filter" or action=="remove-sort" then
    local rules=action=="remove-filter" and (view.filters or {}) or (view.sort or {})
    local choices={}
    for i,r in ipairs(rules) do choices[i]=i..": "..r.key.." "..(labels[r.op] or (r.desc and "descending" or "ascending")).." "..tostring(r.value~=nil and r.value or "") end
    local choice=chooseViewValue("Remove rule",choices)
    if not choice then return false end
    table.remove(rules,tonumber(choice:match("^%d+")))
  else
    local keys=listColumns(db)
    table.insert(keys,1,"displayName")
    local key=chooseViewValue("Column",keys)
    if not key then return false end
    if action=="filter" then
      local kind=viewKind(db,key)
      local ops={}
      for op in pairs(scalarOps) do ops[#ops+1]=op end
      for op in pairs(typedOps[kind] or {}) do ops[#ops+1]=op end
      table.sort(ops)
      local options,lookup={},{}
      for _,op in ipairs(ops) do options[#options+1]=labels[op];lookup[labels[op]]=op end
      local choice=chooseViewValue("Filter operator",options)
      if not choice then return false end
      local op, val=lookup[choice]
      if not noValue[op] then
        local input=editor.prompt("Filter value")
        if input==nil then return false end
        if op=="within" then val=tonumber(input) else val=typeViewValue(kind,input) end
      end
      view.filters=view.filters or {}
      view.filters[#view.filters+1]={key=key,op=op,value=val}
    else
      local direction=chooseViewValue("Sort direction",{"ascending","descending"})
      if not direction then return false end
      view.sort=view.sort or {}
      view.sort[#view.sort+1]={key=key,desc=direction=="descending"}
    end
  end
  return true
end

-- Keep the menu inside this widget. No shared selection state or global listeners.
local function actionMenu(actions)
  local trigger, panel
  local nodes={}
  local function close(restore)
    panel.setAttribute("hidden","")
    trigger.setAttribute("aria-expanded","false")
    if restore then trigger.focus() end
  end
  local function show(index)
    panel.removeAttribute("hidden")
    trigger.setAttribute("aria-expanded","true")
    nodes[index].focus()
  end
  trigger=dom.button {
    type="button",["aria-label"]="View actions",title="View actions",
    ["aria-haspopup"]="menu",["aria-expanded"]="false",
    onclick=function()
      if panel.hasAttribute("hidden") then show(1) else close(true) end
    end,
    onkeydown=function(e)
      if e.key=="ArrowDown" or e.key=="ArrowUp" then
        e.preventDefault();e.stopPropagation()
        show(e.key=="ArrowUp" and #actions or 1)
      end
    end,
    dom.text("…")
  }
  for i,item in ipairs(actions) do
    local index, choice=i,item
    nodes[i]=dom.button {type="button",role="menuitem",tabindex="-1",
      onclick=function() close(true);choice.run() end,
      onkeydown=function(e)
        local key=e.key
        if key=="Tab" then close(true);return end
        local nextIndex
        if key=="ArrowDown" then nextIndex=index%#actions+1
        elseif key=="ArrowUp" then nextIndex=index==1 and #actions or index-1
        elseif key=="Home" then nextIndex=1
        elseif key=="End" then nextIndex=#actions
        elseif key~="Escape" then return end
        e.preventDefault();e.stopPropagation()
        if nextIndex then nodes[nextIndex].focus() else close(true) end
      end,
      dom.text(item.label)}
  end
  panel=dom.div {class="notion-db-action-menu",["aria-label"]="View actions",role="menu",hidden="",nodes}
  local group
  group=dom.div {class="notion-db-menu-group",onfocusout=function(e)
    if not e.relatedTarget or not group.contains(e.relatedTarget) then close(false) end
  end,trigger,panel}
  return group
end

function saved.controls(hub,dbTag,db,defs,selected,storageKey)
  local controls={class="notion-db-tabs",role="navigation",["aria-label"]="Database views"}
  for _,def in ipairs(defs) do
    local id,name=def.id,def.name
    controls[#controls+1]=dom.button {type="button",["aria-current"]=id==selected.id and "page" or nil,
      onclick=function() clientStore.set(storageKey,id);editor.invokeCommand("Widgets: Refresh All") end,dom.text(name)}
  end
  local actions={}
  local function action(label,mutate)
    actions[#actions+1]={label=label,run=function()
      local ok,err=pcall(function()
        if readOnly() then error("This space is read-only") end
        local latest,before=hubViews(hub,dbTag)
        local index
        for i,v in ipairs(latest) do if v.id==selected.id then index=i;break end end
        if not index then error("View no longer exists; reload this page") end
        local changed,nextId=mutate(latest,index)
        if not changed then return end
        local active
        for _,v in ipairs(latest) do if v.id==(nextId or selected.id) then active=v;break end end
        if active and not supported(active.kind) then error("Edge版が必要です (SilverBullet Edge is required).") end
        saved.save(hub,notionDB.getDefinition(dbTag) or db,latest,readOnly,function(path,data)
          notionDB.assertUnchanged(path,before)
          object.update({page=path,ref=path},{dbViews=data})
          if editor.getCurrentPage()==path then editor.save() end
        end)
        if nextId then clientStore.set(storageKey,nextId) end
        editor.invokeCommand("Widgets: Refresh All")
      end)
      if not ok then editor.flashNotification(tostring(err),"error") end
    end}
  end
  local function newId(list)
    local ids={}
    for _,v in ipairs(list) do ids[v.id]=true end
    local i=1
    while ids["view-"..i] do i=i+1 end
    return "view-"..i
  end
  if not readOnly() and object and type(object.update)=="function" then
    action("Add view",function(list)
      local name=editor.prompt("New view name")
      if name==nil then return false end
      local kind=chooseViewValue("View type",{"table","board","calendar","gallery"})
      if not kind then return false end
      local id=newId(list)
      list[#list+1]={id=id,name=trimView(name),kind=kind}
      return true,id
    end)
    action("Rename view",function(list,i)
      local name=editor.prompt("View name",list[i].name)
      if name==nil then return false end
      list[i].name=trimView(name);return true
    end)
    action("Duplicate view",function(list,i)
      local name=editor.prompt("Duplicate view name",list[i].name.." copy")
      if name==nil then return false end
      local duplicate=copyView(list[i])
      duplicate.id,duplicate.name=newId(list),trimView(name)
      table.insert(list,i+1,duplicate);return true,duplicate.id
    end)
    action("Delete view",function(list,i)
      if #list==1 then error("Keep at least one view") end
      if not editor.confirm("Delete view "..list[i].name.."? Records will not be changed.") then return false end
      table.remove(list,i);return true,list[math.min(i,#list)].id
    end)
    action("Move view left",function(list,i)
      if i==1 then return false end
      local moving=table.remove(list,i);table.insert(list,i-1,moving);return true
    end)
    action("Move view right",function(list,i)
      if i==#list then return false end
      local moving=table.remove(list,i);table.insert(list,i+1,moving);return true
    end)
    action("View settings",function(list,i) return viewConfig(list[i],db,dbTag) end)
    if notionDB.edit then actions[#actions+1]={label="Columns and templates",
      run=function() notionDB.edit.open(dbTag) end} end
    controls[#controls+1]=dom.button {type="button",["aria-label"]="Add view",title="Add view",
      onclick=actions[1].run,dom.text("＋")}
    controls[#controls+1]=actionMenu(actions)
  end
  return widget.htmlBlock(dom.div(controls))
end

-- Remote covers are deliberately not elements with an image URL until clicked.
-- Set the no-referrer policy before setting src (dom attribute order is unspecified).
local function externalCover(value)
  if type(value) ~= "string" or #value > 2048 or value:find("[%c%s\\]") then return nil end
  local host = value:match("^https?://([^/?#]+)")
  if not host or host:find("[@%%]") then return nil end
  return value
end

function notionDB.coverContent(value)
  local localPath = safeCover(value)
  if localPath then return dom.img {src=localPath,alt="",loading="lazy"} end
  local remote = externalCover(value)
  if not remote then return nil end
  local control
  control = dom.button {
    type="button", class="notion-db-remote-cover",
    onclick=function()
      local image = dom.img {
        alt="", referrerpolicy="no-referrer", decoding="async",
      }
      image.addEventListener("error", function()
        image.replaceWith(dom.p {class="notion-db-remote-cover-error",dom.text("Could not load the external image.")})
      end)
      control.replaceWith(image)
      image.setAttribute("src", remote)
    end,
    dom.text("External image. Click to show."),
  }
  return control
end

-- Keep ordinary headings readable and allow unusually long ones to ellipsize.
local function readableWidths(columns,state,shown)
  for i, col in ipairs(columns) do
    local min = math.max(8, math.min(24, math.ceil(#col.label * 0.42 + 3)))
    local key=(i==1 and "displayName" or shown[i-1].key)
    local width=tonumber(clientStore.get(state..":width:"..key))
    if width and width>=6 and width<=64 and width==math.floor(width) then col.width=width.."rem"
    else col.width = "minmax(" .. min .. "rem, 1fr)" end
  end
  return columns
end

-- The underlying value stays intact for edit, sort and filter. Only the
-- presentation is clipped; no URL is requested to display this field.
local function compactField(value)
  if type(value)~="string" or not (value:find("/",1,true) or value:find("\\",1,true)) then return value end
  return dom.span {class="notion-db-path",title=value,dom.text(value)}
end

function notionDB.decorateTable(result)
  if type(result) == "table" and result.html then
    result.html.classList.add("notion-db-table-grid")
    result.cssClasses = result.cssClasses or {}
    result.cssClasses[#result.cssClasses+1] = "notion-db-table-container"
  end
  return result
end

function notionDB.render(dbTag, mode, view)
  if not supported(mode) then return "Edge版が必要です (SilverBullet Edge is required)." end
  local db = notionDB.getDefinition(dbTag)
  if not db then return "Database schema is not loaded." end
  local rows = query[[from row = index.pages(dbTag)]]
  local state = notionDB.deviceKey(dbTag,view and view.id or mode)
  local today=os.date("%Y-%m-%d")
  local indexes={}
  local function lookupFor(target)
    if not indexes[target] then
      local related={}
      for _,r in ipairs(query[[from p = index.pages(target)]]) do related[r.name]=r end
      indexes[target]=related
    end
    return indexes[target]
  end
  local function computed(row,key)
    if key=="displayName" then return titleOf(row) end
    local c=db.known[key]
    if c and c.kind=="formula" and notionDB.formula then
      return notionDB.formula.cell(db.columns,row,key,today)
    elseif c and aggregates[c.kind] then
      local target=db.known[c.relation].target
      return rollup(row,c,lookupFor(target))
    end
    return row[key]
  end
  local roster=P.roster()
  if view then rows=saved.apply(rows,view,db,computed,today,roster.me) end
  local shown=db.columns
  if view and view.visible then
    shown={}
    for _,key in ipairs(view.visible) do if db.known[key] then shown[#shown+1]=db.known[key] end end
  end
  local function add(dateKey,day,defaults)
    if notionDB.edit then return notionDB.edit.addRecord(dbTag,dateKey,day,defaults) end
    return addRecord(dbTag,dateKey,day)
  end
  local function display(row,c)
    if c.kind=="person" or c.by then return P.text(row[c.key],roster) end
    if c.kind == "relation" then return notionDB.relationText(row[c.key],lookupFor(c.target)) end
    local value,err=computed(row,c.key)
    if err then return "Error: "..tostring(err) end
    if value==nil then return "" end
    if type(value)=="table" then
      local parts={}
      for _,v in ipairs(value) do if type(v)~="table" then parts[#parts+1]=tostring(v) end end
      return table.concat(parts,", ")
    end
    return tostring(value)
  end
  local group, dateKey
  for _, c in ipairs(db.columns) do
    if (c.kind == "select" or c.kind=="status" or c.kind=="check") and not c.multiple and not group then group=c.key end
    if c.kind == "date" and not dateKey then dateKey=c.key end
  end
  if view then group,dateKey=view.group or group,view.date or dateKey end
  if mode == "board" then
    if not group then return "Add a select column to use Board." end
    local fields={}
    for _,c in ipairs(shown) do
      if c.key~=group then
        local column=c
        if c.kind=="person" or (db.managed and c.kind~="formula" and c.kind~="audit" and not aggregates[c.kind]) then
          fields[#fields+1]={label=c.label,value=function(row) return display(row,column) end,
            render=function(row) return P.cell(row,column,dbTag,roster,not readOnly(),display(row,column)) end,editable=false}
        elseif c.kind=="audit" or c.kind=="formula" or aggregates[c.kind] then
          fields[#fields+1]={label=c.label,value=function(row) return display(row,column) end,editable=false}
        else
          local field={attribute=c.key,label=c.label}
          if c.kind == "relation" then
            local lookup=lookupFor(c.target)
            field.render=function(row) return notionDB.relationContent(row[column.key],lookup) end
          end
          fields[#fields+1]=field
        end
      end
    end
    local lanes=db.known[group].kind=="check" and {{value=true,label="Checked"},{value=false,label="Unchecked"}} or nil
    if lanes then
      local grouped={}
      for i,row in ipairs(rows) do
        if row[group]==nil then
          local copy={};for k,v in pairs(row) do copy[k]=v end;copy[group]=false
          grouped[i]=copy
        else grouped[i]=row end
      end
      rows=grouped
    end
    local onAdd=notionDB.edit and function(value) return add(nil,nil,{[group]=value}) end or nil
    return widgets.board(rows,{tag=dbTag,groupBy=group,columns=lanes,fields=fields,editable=not db.managed,readOnly=db.managed,actions=P.actions(dbTag,db,group),stateKey=state,onAdd=onAdd})
  elseif mode == "calendar" then
    if not dateKey then return "Add a date column to use Calendar." end
    local dateStore = state .. ":date-field"
    local chosen = clientStore.get(dateStore)
    if not (view and view.date) and chosen and db.known[chosen] and db.known[chosen].kind == "date" then dateKey=chosen end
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
    local calendarTitle
    if view and view.visible and #shown>0 then
      calendarTitle=function(row)
        local parts={titleOf(row)}
        for _,c in ipairs(shown) do
          local value=display(row,c)
          if value~="" then parts[#parts+1]=c.label..": "..value end
        end
        return table.concat(parts," · ")
      end
    end
    local calendar = widgets.calendar(rows,{tag=dbTag,start=dateKey,endDate=false,views={"month","week"},stateKey=state,title=calendarTitle,
      readOnly=db.managed,actions=P.actions(dbTag,db,dateKey),
      onAdd=function(day) return add(dateKey,day) end})
    return (view and view.date) and calendar or (controls .. "\n\n" .. calendar)
  elseif mode == "gallery" then
    if #rows == 0 then return "No records yet." end
    local cards = {class="notion-db-gallery"}
    for _, row in ipairs(rows) do
      local path, title = row.name, titleOf(row)
      local items = {class="notion-db-card"}
      local cover = notionDB.coverContent(db.cover and row[db.cover])
      if cover then items[#items+1] = cover end
      items[#items+1] = dom.button {type="button",onclick=function() editor.navigate(path) end,dom.text(title)}
      if view and view.visible then
        for _,c in ipairs(shown) do items[#items+1]=dom.p {dom.text(c.label..": "..display(row,c))} end
      end
      cards[#cards+1] = dom.article(items)
    end
    return widget.htmlBlock(dom.div(cards))
  end
  if #rows == 0 then
    return widget.htmlBlock(dom.div {
      dom.p {dom.text("No records yet.")},
      not readOnly() and dom.button {type="button",onclick=function()
        if add() then editor.invokeCommand("Widgets: Refresh All") end
      end,dom.text("Add record")} or nil,
    })
  end
  local columns = {{label="Record",value=titleOf,type="text",sortable=true,filter=true,render=function(row)
    return dom.button {type="button",class="notion-db-record-link",title=row.name, onclick=function() editor.navigate(row.name) end, dom.text(titleOf(row))}
  end}}
  for _, col in ipairs(shown) do
    local c = col
    if aggregates[c.kind] then
      columns[#columns+1] = {label=c.label, value=function(row) return computed(row,c.key) end,
        schema=c.kind == "latest" and schema.date() or schema.number(),sortable=true,filter=true}
    elseif c.kind=="person" or (db.managed and c.kind~="formula" and c.kind~="audit") then
      columns[#columns+1]={label=c.label,value=function(row) return display(row,c) end,
        render=function(row) return P.cell(row,c,dbTag,roster,not readOnly(),display(row,c)) end,editable=false}
    elseif c.kind=="audit" or c.kind=="formula" then
      columns[#columns+1]={label=c.label,value=function(row) return display(row,c) end, editable=false}
    else
      local entry = {attribute=c.key,label=c.label,editable=true,sortable=true,filter=true}
      if c.kind == "relation" then
        local lookup = lookupFor(c.target)
        entry.render = function(row) return notionDB.relationContent(row[c.key],lookup) end
      elseif c.kind=="text" or c.kind=="url" then
        entry.render=function(row) return compactField(display(row,c)) end
      end
      columns[#columns+1] = entry
    end
  end
  return notionDB.decorateTable(widgets.table(rows,{tag=dbTag,columns=readableWidths(columns,state,shown),stateKey=state,onAdd=function() return add() end}))
end

function notionDB.page(hub, dbTag, initial)
  local key = notionDB.deviceKey(dbTag)
  local db=notionDB.getDefinition(dbTag)
  if not db then return "Database schema is not loaded." end
  local ok,defs=pcall(function() return saved.validate(hubViews(hub,dbTag),db) end)
  if not ok then return "Invalid saved views: "..tostring(defs) end
  local wanted=clientStore.get(key) or initial or "table"
  local selected=defs[1]
  for _,v in ipairs(defs) do if v.id==wanted then selected=v;break end end
  local controls=saved.controls(hub,dbTag,db,defs,selected,key)
  return controls .. "\n\n" .. notionDB.render(dbTag,selected.kind,selected)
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
  {"url","URL"},{"person","Person / 人物"},{"relation","Relation"},{"status","Status"},{"formula","Formula"},{"count","Rollup: count"},{"sum","Rollup: sum"},{"latest","Rollup: latest date"}}

local function keyFor(label)
  return "col_" .. (label:lower():gsub("[^a-z0-9_]+","_"):gsub("^_+",""):gsub("_+$",""))
end

local function draftColumnKey(raw, position)
  local key = clean(raw.key)
  if key == "" then
    key=keyFor(clean(raw.label))
    if key=="col_" then key="col_field_"..tostring(position) end
  end
  return key
end

local function relationChoices()
  local tag = "notion-db"
  local found, seen = {{"$self","This database"}}, {}
  local rows = query[[from p = index.pages(tag)]]
  for _, row in ipairs(rows) do
    local target = row.dbTag
    if type(target) == "string" and target:match("^notion%-db/[a-z0-9%-]+$") and not seen[target] then
      seen[target] = true
      local name = clean(row.displayName)
      if name == "" then name = target:match("([^/]+)$") end
      found[#found+1] = {target,name .. " (" .. target .. ")"}
    end
  end
  table.sort(found,function(a,b) return a[1]=="$self" and b[1]~="$self" or
    a[1]~="$self" and b[1]~="$self" and (a[2]<b[2] or (a[2]==b[2] and a[1]<b[1])) end)
  return found
end

local function choices(input, selected, items)
  input.replaceChildren()
  input.appendChild(dom.option {value="", selected="selected", dom.text("Choose…")})
  for _, item in ipairs(items) do
    input.appendChild(dom.option {value=item[1],selected=item[1]==selected and "selected" or nil, dom.text(item[2])})
  end
end

local function choice(label, accessibility, selected, items, assign)
  local input = dom.select {["aria-label"]=accessibility,onchange=function(event) assign(event.target.value) end}
  choices(input,selected,items)
  return dom.label {dom.text(label),input}, input
end

local function columnRow(col, i, dbChoices, draftRelations, trackRelation, refreshRelations)
  local a11y = "Column " .. i
  local types = {["aria-label"]=a11y .. " type",onchange=function(event)
    col.kind=event.target.value
    view.open("notion-db-create",{focus=false})
  end}
  for _, pair in ipairs(kinds) do types[#types+1]=dom.option {
    value=pair[1],selected=col.kind==pair[1] and "selected" or nil,dom.text(pair[2]),
  } end
  local fields={class="notion-db-column",
    dom.legend {dom.text(a11y)},
    field("Label",col.label,function(v) col.label=v; refreshRelations() end,"e.g. Due",a11y .. " label"),
    field("Key",col.key,function(v) col.key=v; refreshRelations() end,"e.g. col_due",a11y .. " key"),
    dom.label {dom.text("Type"),dom.select(types)},
  }
  if col.kind == "select" then
    fields[#fields+1] = field("Options",col.options,function(v) col.options=v end,"Planned, In progress, Done",a11y .. " options")
  elseif col.kind == "status" then
    fields[#fields+1] = field("Not started options",col.notStarted or "未着手",function(v) col.notStarted=v end,"未着手",a11y .. " not started options")
    fields[#fields+1] = field("In progress options",col.inProgress or "進行中",function(v) col.inProgress=v end,"進行中",a11y .. " in progress options")
    fields[#fields+1] = field("Complete options",col.complete or "完了",function(v) col.complete=v end,"完了",a11y .. " complete options")
  elseif col.kind == "formula" then
    fields[#fields+1] = field("Formula expression",col.expression,function(v) col.expression=v end,"[Amount] * 2",a11y .. " formula expression")
  elseif col.kind=="person" then
    fields[#fields+1]=dom.label {dom.input {type="checkbox",checked=col.multiple and "checked" or nil,
      onchange=function(event) col.multiple=event.target.checked==true end},dom.text("Allow multiple people")}
  elseif col.kind == "relation" then
    fields[#fields+1] = choice("Target database",a11y .. " target database",col.target,dbChoices,function(v) col.target=v end)
    fields[#fields+1] = dom.label {dom.input {type="checkbox",checked=col.multiple and "checked" or nil,
      onchange=function(event) col.multiple=event.target.checked == true end},dom.text("Allow multiple related pages")}
  elseif col.kind == "count" or col.kind == "sum" or col.kind == "latest" then
    local label, selector = choice("Relation column",a11y .. " relation column",col.relation,draftRelations(),function(v) col.relation=v end)
    fields[#fields+1] = label
    trackRelation(selector,col)
    if col.kind ~= "count" then
      fields[#fields+1] = field("Target field",col.field,function(v) col.field=v end,"e.g. col_amount",a11y .. " target field")
    end
  end
  return dom.fieldset(fields)
end

local function compile(data)
  local output = {}
  for _, raw in ipairs(data.rows) do
    local label = clean(raw.label)
    if label ~= "" then
      local c = {key=draftColumnKey(raw,#output+1),label=label,kind=raw.kind}
      if c.kind == "select" then c.options=strings(raw.options) end
      if c.kind == "status" then
        c.groups={notStarted=strings(raw.notStarted or "未着手"),
          inProgress=strings(raw.inProgress or "進行中"),complete=strings(raw.complete or "完了")}
      end
      if c.kind == "formula" then c.expression=clean(raw.expression) end
      if c.kind=="person" then c.multiple=raw.multiple==true end
      if c.kind == "relation" then
        if not raw.target or raw.target=="" then error("Choose a target database for " .. label) end
        c.target=raw.target=="$self" and ("notion-db/" .. clean(data.slug)) or raw.target
        c.multiple=raw.multiple==true
      end
      if c.kind == "count" or c.kind == "sum" or c.kind == "latest" then
        c.relation=clean(raw.relation)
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
    local dbChoices, trackedRelations = relationChoices(), {}
    local function draftRelations()
      local relations, nonempty = {}, 0
      for _, raw in ipairs(data.rows) do
        local label = clean(raw.label)
        if label ~= "" then
          nonempty=nonempty+1
          if raw.kind=="relation" then relations[#relations+1] = {draftColumnKey(raw,nonempty),label} end
        end
      end
      return relations
    end
    local function trackRelation(node,col)
      trackedRelations[#trackedRelations+1]={node,col}
    end
    local function refreshRelations()
      local relations = draftRelations()
      for _, pair in ipairs(trackedRelations) do choices(pair[1],pair[2].relation,relations) end
    end
    for i,col in ipairs(data.rows) do items[#items+1]=columnRow(col,i,dbChoices,draftRelations,trackRelation,refreshRelations) end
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
.notion-db-person-edit { max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.notion-db-form { display: grid; gap: .5rem; max-height: 70vh; overflow: auto; padding: .7rem; }
.notion-db-form fieldset { display: grid; gap: .3rem; }
.notion-db-form label { display: grid; gap: .15rem; }
.notion-db-tabs { display: flex; flex-wrap: wrap; gap: .4rem; margin-block: .5rem; }
.notion-db-tabs button[aria-current=page] { font-weight: 700; border-bottom: 2px solid currentColor; }
.notion-db-menu-group { display: contents; }
.notion-db-action-menu[hidden] { display: none; }
.notion-db-action-menu:not([hidden]) {
  display: flex; flex-wrap: wrap; flex: 1 0 100%; gap: .3rem; padding-block: .3rem;
  border-block: 1px solid var(--ui-surface-border-color, currentColor);
}
.notion-db-action-menu button:focus-visible { outline: 2px solid var(--ui-accent-color, currentColor); }
.notion-db-gallery { display: grid; grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr)); gap: .8rem; }
.notion-db-card { border: 1px solid currentColor; border-radius: .45rem; overflow: hidden; }
.notion-db-card img { width: 100%; height: 10rem; object-fit: cover; display: block; }
.notion-db-record-link { cursor: pointer; color: var(--link-color, currentColor); text-decoration: underline; border: 0; background: transparent; }
.notion-db-card button { width: 100%; text-align: left; padding: .65rem; }
.notion-db-remote-cover { min-height: 5rem; }
.notion-db-remote-cover-error { margin: .65rem; }
.notion-db-table-container {
  width: 100%; max-width: 100%; min-width: 0; overflow-x: auto;
  /* The local cover hides the shadow at the end and when every column fits. */
  background-image: linear-gradient(to left, var(--ui-surface-background-color, Canvas) 65%, transparent),
    linear-gradient(to left, color-mix(in srgb, currentColor 22%, transparent), transparent);
  background-attachment: local, scroll;
  background-position: right center;
  background-repeat: no-repeat;
  background-size: 2.4rem 100%, 1.4rem 100%;
}
.notion-db-table-grid :is(.notion-db-path, .notion-db-record-link, .notion-db-relation-label) {
  display: block; min-width: 0; max-width: 100%; overflow: hidden;
  white-space: nowrap; text-overflow: ellipsis; overflow-wrap: normal; word-break: normal;
}
.notion-db-table-grid .sb-in-select-styled { min-width: 0; max-width: 100%; }
.notion-db-table-grid .sb-in-select-trigger { min-width: 0; max-width: 100%; }
.notion-db-table-grid .sb-table-head { white-space: nowrap; flex-wrap: nowrap; }
.notion-db-table-grid .sb-table-sort { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.notion-db-table-grid .sb-table-row > :is([role="cell"], [role="columnheader"]):first-child {
  position: sticky;
  inset-inline-start: 4px;
  z-index: 2;
  background: var(--ui-surface-background-color, Canvas);
}
.notion-db-table-grid .sb-table-row:hover > [role="cell"]:first-child {
  background: var(--ui-surface-hover-background-color, Canvas);
}
```

```space-lua
-- boot: true

-- Phase B: database editing. All previews are data, never Lua source.
notionDB = notionDB or {}
notionDB.edit = {}
do
local M = notionDB.edit
local types = {"text","number","date","select","check","url","relation","status","formula","person"}
local groups = {"notStarted","inProgress","complete"}
local function need(ok, msg) if not ok then error(msg, 0) end return ok end
local function copy(value)
  if type(value) ~= "table" then return value end
  local result = {}; for k,v in pairs(value) do result[k]=copy(v) end; return result
end
local function column(cols, key)
  for i,c in ipairs(cols) do if c.key == key then return c,i end end
end
local function oneOf(arr,v)
  for _,x in ipairs(arr or {}) do if x==v then return true end end
  return false
end
local function title(v)
  return type(v)=="string" and #v<=100 and v:match("%S") and not v:match("^%.") and not v:find("[%c/\\:%[%]#?|*<>%\"]")
end
local function validLabel(cols,label,ignore)
  need(type(label)=="string" and label:match("%S") and #label<=160,"Invalid column label")
  for _,c in ipairs(cols) do need(c.key==ignore or c.label~=label,"Duplicate column label") end
end
local function options(c)
  if c.kind == "select" then return c.options or {} end
  local out = {}
  if c.kind == "status" then
    for _,g in ipairs(groups) do for _,v in ipairs((c.groups or {})[g] or {}) do out[#out+1]=v end end
  end
  return out
end
local function validDate(v)
  local y,m,d
  if type(v)=="string" then y,m,d=v:match("^(%d%d%d%d)%-(%d%d)%-(%d%d)$") end
  if not y then return false end
  y,m,d=tonumber(y),tonumber(m),tonumber(d)
  local days={31,y%4==0 and (y%100~=0 or y%400==0) and 29 or 28,31,30,31,30,31,31,30,31,30,31}
  return days[m] and d>=1 and d<=days[m]
end
function M.convert(c, v)
  if v == nil or v == "" then return nil,true end
  if c.kind=="person" then return notionDB.people.valid(c,v,notionDB.people.roster()) end
  if c.kind=="formula" then return nil,false end
  if c.kind=="text" then
    if type(v)=="table" then return nil,false end
    return tostring(v),true
  elseif c.kind=="number" then
    local n=(type(v)=="number" or type(v)=="string") and tonumber(v)
    if n and n==n and n~=math.huge and n~=-math.huge then return n,true end
  elseif c.kind=="check" then
    if v==true or v=="true" then return true,true elseif v==false or v=="false" then return false,true end
  elseif c.kind=="date" then
    if validDate(v) then return v,true end
  elseif c.kind=="url" then
    if type(v)=="string" and v:match("^https?://[^%s]+$") then return v,true end
  elseif c.kind=="select" or c.kind=="status" then
    if oneOf(options(c),v) then return v,true end
  elseif c.kind=="relation" then
    return nil,false -- do not reinterpret unverified values as page links
  end
  return nil,false
end
local function dropViewRefs(hub,key)
  for _,view in ipairs(hub.dbViews or {}) do
    if view.group==key then view.group=nil end
    if view.date==key then view.date=nil end
    for _,name in ipairs({"filters","sort","visible"}) do
      local a=view[name] or {}
      for i=#a,1,-1 do if a[i]==key or (type(a[i])=="table" and a[i].key==key) then table.remove(a,i) end end
    end
  end
end
local function backup(attrs,key,old)
  local name,n="notionDBPreviousValues",1
  while attrs[name]~=nil do
    n=n+1; need(n<=100,"Too many backup fields; no changes made")
    name="notionDBPreviousValues"..n
  end
  attrs[name]={[key]=copy(old)}
end
function M.plan(hub, rows, op)
  hub=copy(hub)
  local cols = hub.dbColumns
  local c,i=column(cols,op.key)
  local transform, count, invalid, invalidTemplates = nil,0,0,0
  if op.kind=="add" then
    need(#cols<40 and not c and op.column and not column(cols,op.column.key), "Duplicate column key or column limit reached")
    validLabel(cols,op.column.label)
    cols[#cols+1]=copy(op.column)
  else
    need(c,"Unknown column")
    if op.kind=="rename" then validLabel(cols,op.label,c.key); c.label=op.label
    elseif op.kind=="move" then
      local by=need(op.by==1 or op.by==-1,"Invalid direction") and op.by
      need(cols[i+by],"Column already at edge")
      cols[i],cols[i+by]=cols[i+by],cols[i]
    elseif op.kind=="delete" or op.kind=="type" then
      for _,other in ipairs(cols) do need(other.relation~=c.key and other.field~=c.key,"A rollup depends on this column") end
      if op.kind=="delete" then table.remove(cols,i); transform=function(v) return nil,true,v~=nil end
      else
        need(op.column and op.column.key==c.key and op.column.kind~=c.kind,"Choose a different type")
        cols[i]=copy(op.column)
        transform=function(v)
          if v==nil then return nil,true,false end
          local new,valid=M.convert(op.column,v)
          return new,valid,true
        end
      end
      if hub.dbCover==c.key then hub.dbCover=nil end
      dropViewRefs(hub,c.key)
    elseif op.kind=="option" then
      need(c.kind=="status" or c.kind=="select","Not a choice column")
      local all=options(c)
      local list=c.options
      if c.kind=="status" then need(oneOf(groups,op.group),"Choose a status group"); list=c.groups[op.group] end
      local index; for j,option in ipairs(list) do if option==op.old then index=j end end
      need(not op.old or index,"Option was not found in this group")
      need(not op.new or (#op.new<=160 and op.new:match("%S") and not oneOf(all,op.new)), "Duplicate or invalid option")
      if index and op.new then list[index]=op.new elseif index then table.remove(list,index) elseif op.new then list[#list+1]=op.new end
      if index then
        transform=function(v) if v==op.old then return op.new,true,true end; return v,true,false end
        for _,view in ipairs(hub.dbViews or {}) do
          for j=#(view.filters or {}),1,-1 do
            local filter=view.filters[j]
            if filter.key==c.key and filter.value==op.old then
              if op.new then filter.value=op.new else table.remove(view.filters,j) end
            end
          end
        end
      end
    else error("Unknown column operation",0) end
  end
  local updates={}
  if transform then
    for _,row in ipairs(rows) do
      local value,valid,changed=transform(row.attrs[op.key])
      if changed then
        local nextAttrs=copy(row.attrs); nextAttrs[op.key]=value
        updates[#updates+1]={name=row.name,before=row.before,attrs=nextAttrs,body=row.body}
        count=count+1; if not valid then invalid=invalid+1; backup(nextAttrs,op.key,row.attrs[op.key]) end
      end
    end
    for _,t in ipairs(hub.dbTemplates or {}) do
      local value,valid,changed=transform(t.values[op.key])
      if changed then
        if not valid then invalidTemplates=invalidTemplates+1; backup(t,op.key,t.values[op.key]) end
        t.values[op.key]=value
      end
    end
  end
  return hub,updates,count,invalid,invalidTemplates
end
local function parse(raw)
  local head,body=raw:match("^%-%-%-\r?\n(.-)\r?\n%-%-%-[ \t]*\r?\n(.*)$")
  need(head,"Cannot safely read page frontmatter")
  local attrs=yaml.parse(head)
  need(type(attrs)=="table","Invalid frontmatter")
  return attrs,body
end
local function packed(attrs,body) return "---\n"..yaml.stringify(attrs):gsub("\n$","").."\n---\n"..body end
local function rw() need(system.getMode()=="rw","Space is read-only") end
local function hubName(tag) return "Databases/"..need(type(tag)=="string" and tag:match("^notion%-db/([a-z0-9%-]+)$"),"Invalid DB ID") end
local function load(tag)
  local name=hubName(tag)
  local raw=space.readPage(name)
  local attrs,body=parse(raw)
  need(attrs.dbTag==tag and type(attrs.dbColumns)=="table","Database definition mismatch")
  return name,raw,attrs,body
end
local function scan(tag)
  local rows,selected={},{}
  local prefix=hubName(tag).."/Records/"
  for _,record in ipairs(query[[from row = index.pages(tag)]]) do
    if type(record.name)=="string" then selected[record.name]=true end
  end
  for _,record in ipairs(space.listPages()) do
    local name=type(record)=="table" and record.name or record
    if type(name)=="string" and name:sub(1,#prefix)==prefix then selected[name]=true end
  end
  for name in pairs(selected) do
    local raw=space.readPage(name)
    local attrs,body=parse(raw)
    if oneOf(attrs.tags,tag) then rows[#rows+1]={name=name,before=raw,attrs=attrs,body=body} end
  end
  table.sort(rows,function(a,b) return a.name<b.name end)
  return rows
end
-- Keep the open page's editor and the synchronized file on the same revision.
-- Replacing the file under an open editor leaves stale in-memory frontmatter.
local function writeCheckedPage(path, before, after)
  if editor and editor.getCurrentPage and editor.getCurrentPage()==path then
    editor.setText(after,true)
    local ok,err=pcall(editor.save)
    if not ok then
      if editor.getCurrentPage()==path and editor.getText()==after then editor.setText(before,true) end
      error(err,0)
    end
  else
    space.writePage(path,after)
  end
end

local function apply(pages)
  rw()
  for _,p in ipairs(pages) do notionDB.assertUnchanged(p.name,p.before) end
  local tried={}
  local ok,err=pcall(function()
    for _,p in ipairs(pages) do
      p.after=packed(p.attrs,p.body)
      notionDB.assertUnchanged(p.name,p.before)
      tried[#tried+1]=p
      writeCheckedPage(p.name,p.before,p.after)
      need(space.readPage(p.name)==p.after,"Page could not be verified: "..p.name)
    end
  end)
  if not ok then
    local failures={}
    for i=#tried,1,-1 do
      local p=tried[i]
      local restored=pcall(function()
        local current=space.readPage(p.name)
        if current==p.before then return end
        need(current==p.after,"Page changed externally")
        notionDB.assertUnchanged(p.name,p.after)
        writeCheckedPage(p.name,p.after,p.before)
        need(space.readPage(p.name)==p.before,"Restore verification failed")
      end)
      if not restored then failures[#failures+1]=p.name end
    end
    error(tostring(err)..(#failures>0 and ("; not restored: "..table.concat(failures,", ")) or ""),0)
  end
end
M.apply=apply
local function saveOp(tag,op,opening)
  rw()
  local name,raw,hub,body=load(tag)
  if opening then notionDB.assertUnchanged(name,opening) end
  local alters=op.kind=="delete" or op.kind=="type" or (op.kind=="option" and op.old)
  local rows=alters and scan(tag) or {}
  local dest,pages,count,invalid,invalidTemplates=M.plan(hub,rows,op)
  local warning=""
  if invalid>0 or invalidTemplates>0 then
    warning=" "..invalid.." record(s) and "..invalidTemplates.." template(s) cannot be converted; their cells will become empty. Original values will be kept in separate notionDBPreviousValues backup fields."
  end
  if alters and not editor.confirm("This change affects "..count.." existing record(s)."..warning.." Apply it?",{destructive=true}) then return end
  if alters then
    local after=scan(tag)
    need(#rows==#after,"Records changed; retry the preview")
    for i,row in ipairs(rows) do need(row.name==after[i].name and row.before==after[i].before,"Records changed; retry the preview") end
  end
  if notionDB.validate then notionDB.validate(tag,dest.dbColumns,dest.dbCover) end
  for _,page in ipairs(pages) do notionDB.people.stamp(page.attrs,dest.dbAudit,false) end
  pages[#pages+1]={name=name,before=raw,attrs=dest,body=body}
  apply(pages)
  notionDB.register(tag,dest.dbColumns,dest.dbCover,true)
  editor.flashNotification("Database updated")
end
M.saveOp=saveOp
local function guard(f)
  local ok,result=pcall(f)
  if not ok then editor.flashNotification(tostring(result),"error"); return nil end
  return result
end
local function choose(label, names)
  local choices={}
  for i,v in ipairs(names) do choices[i]={name=v, value=tostring(i)} end
  local choice=editor.filterBox(label,choices)
  return choice and tonumber(choice.value)
end
local function prompt(label,default)
  return editor.prompt(label,default)
end
local function split(value)
  local result={}
  for word in value:gmatch("[^,]+") do
    word=word:gsub("^%s+",""):gsub("%s+$","")
    if word~="" then need(not oneOf(result,word),"Duplicate option"); result[#result+1]=word end
  end
  return result
end
local people=notionDB.people
local function pickPeople(c,prior)
  local roster=people.roster()
  local wanted,selected={},{}
  local previous=people.values(prior)
  for _,n in ipairs(previous) do wanted[n]=true end
  if not c.multiple then
    local names={"Clear assignment"}
    for _,n in ipairs(roster.names) do names[#names+1]=n end
    local index=choose("Person · "..c.label,names)
    if not index then return nil,false end
    if index==1 then return nil,true end
    return names[index],true
  end
  while true do
    local names={"Save assignments"}
    for _,n in ipairs(roster.names) do names[#names+1]=(wanted[n] and "✓ " or "+ ")..n end
    local index=choose("People · "..c.label,names)
    if not index then return nil,false end
    if index==1 then break end
    local n=roster.names[index-1]
    wanted[n]=not wanted[n]
  end
  -- Removed accounts are not offered as choices, nor discarded by other edits.
  for _,n in ipairs(previous) do
    if not roster.known[n] then
      need(type(n)=="string" and not n:find("[%c%s@]"),"Invalid existing account; no changes made")
      selected[#selected+1]=n
    end
  end
  for _,n in ipairs(roster.names) do if wanted[n] then selected[#selected+1]=n end end
  if #selected==0 then return nil,true end
  return selected,true
end
local function same(a,b)
  if type(a)~="table" or type(b)~="table" then return a==b end
  if #a~=#b then return false end
  for i,v in ipairs(a) do if v~=b[i] then return false end end
  return true
end
function M.cell(tag,row,c)
  return guard(function()
    rw()
    local hub,hubBefore,def=load(tag)
    local declared=column(def.dbColumns,c.key)
    need(declared and declared.kind==c.kind and yaml.stringify(declared)==yaml.stringify(c),"他の人が変更しました。開き直してください")
    local before=space.readPage(row.name)
    local attrs=parse(before)
    need(oneOf(attrs.tags,tag) and same(attrs[c.key],row[c.key]),"他の人が変更しました。開き直してください")
    local prior=attrs[c.key]
    local new
    if c.kind=="person" then
      local ok;new,ok=pickPeople(c,prior);if not ok then return end
    elseif c.kind=="select" or c.kind=="status" then
      local opts={"Clear value"};for _,v in ipairs(options(c)) do opts[#opts+1]=v end
      local i=choose(c.label,opts);if not i then return end
      if i>1 then new=opts[i] end
    elseif c.kind=="check" then
      local i=choose(c.label,{"Checked","Unchecked"});if not i then return end
      new=i==1
    elseif c.kind=="relation" then
      local records=scan(c.target)
      local names={"Clear relation"}
      for i,r in ipairs(records) do names[i+1]=r.attrs.displayName or r.name:match("[^/]+$") end
      local i=choose(c.label,names);if not i then return end
      if i>1 then
        local link="[["..records[i-1].name.."]]"
        if c.multiple then
          new={};local was=false
          for _,r in ipairs(people.values(prior)) do if r==link then was=true else new[#new+1]=r end end
          if not was then new[#new+1]=link end
          if #new==0 then new=nil end
        else new=link end
      end
    else
      local s=prompt(c.label,prior~=nil and tostring(prior) or "")
      if not s then return end
      local ok;new,ok=M.convert(c,s);need(ok,"Value does not match "..c.label)
    end
    if same(prior,new) then return end
    if prior~=nil and (new==nil or c.kind=="person" or c.kind=="relation") and not editor.confirm("Replace the existing "..c.label.." value on this record?") then return end
    local patch={[c.key]=new}
    people.stamp(patch,def.dbAudit,false)
    rw()
    if notionDB.assertUnchanged then
      notionDB.assertUnchanged(hub,hubBefore)
      notionDB.assertUnchanged(row.name,before,{c.key})
    else
      need(space.readPage(hub)==hubBefore and space.readPage(row.name)==before,"他の人が変更しました。開き直してください")
    end
    object.update({page=row.name,ref=row.name},patch,new==nil and {remove={c.key}} or {})
    editor.invokeCommand("Widgets: Refresh All")
  end)
end
local function chooseAudit(tag,before,attrs,body)
  local flags=copy(attrs.dbAudit or {})
  local list={}
  for i,f in ipairs(people.fields) do list[i]=(flags[f.flag] and "Disable " or "Enable ")..f.label end
  local n=choose("Automatic columns",list)
  if not n then return end
  local f=people.fields[n]
  local enabled=not flags[f.flag]
  if not editor.confirm(list[n].."? Existing record values are retained. When update tracking is on, use the cell and card actions instead of dragging.") then return end
  flags[f.flag]=enabled
  attrs.dbAudit=flags
  if not enabled then dropViewRefs(attrs,f.key) end
  if notionDB.assertUnchanged then notionDB.assertUnchanged(hubName(tag),before) end
  local path=hubName(tag)
  rw()
  object.update({page=path,ref=path},{dbAudit=flags,dbViews=attrs.dbViews})
  if editor.getCurrentPage()==path then editor.save() end
  editor.invokeCommand("Widgets: Refresh All")
end

local function spec(tag,key,label)
  local choice=choose("Column type",types)
  if not choice then return end
  local c={key=key,label=label,kind=types[choice]}
  if c.kind=="person" then c.multiple=editor.confirm("Allow multiple people?")
  elseif c.kind=="select" then
    local s=prompt("Comma-separated options")
    if not s then return end
    c.options=split(s); need(#c.options>0,"Add at least one option")
  elseif c.kind=="status" then
    c.groups={notStarted={"未着手"},inProgress={"進行中"},complete={"完了"}}
  elseif c.kind=="formula" then
    c.expression=prompt("Formula: use stable column keys, e.g. [col_cost] * 2")
    if not c.expression then return end
    need(c.expression:match("%S"),"Enter a formula")
  elseif c.kind=="relation" then
    c.target=prompt("Target DB tag",tag)
    if not c.target then return end
    need(c.target==tag or notionDB.definitions[c.target],"Unknown target database")
    c.multiple=editor.confirm("Allow multiple linked pages?")
  end
  return c
end
local function relationDefault(c,v)
  local function ref(value)
    need(type(value)=="string","Relation default must reference a page")
    local name=value:match("^%[%[([^%[%]#|]+)%]%]$") or value
    local attrs=parse(space.readPage(name))
    need(oneOf(attrs.tags,c.target),"Relation default must be a record of "..c.target)
    return "[["..name.."]]"
  end
  if not c.multiple then return ref(v) end
  need(type(v)=="table","Multiple relations require a list")
  local out={}
  for i,item in pairs(v) do
    need(type(i)=="number" and i%1==0 and i>=1 and i<=#v,"Multiple relations require a list")
    out[i]=ref(item)
  end
  return out
end
local function template(tag,opening)
  local name,raw,attrs,body=load(tag)
  notionDB.assertUnchanged(name,opening)
  local templates=attrs.dbTemplates or {}
  local actions={"Add template"}
  for i,t in ipairs(templates) do actions[i+1]=t.name end
  local pick=choose("Record templates",actions)
  if not pick then return end
  local old=templates[pick-1]
  if old then
    local action=choose(old.name,{"Edit template","Delete template"})
    if not action then return end
    if action==2 then
      if not editor.confirm("Delete template '"..old.name.."'? Existing records are unchanged.") then return end
      table.remove(templates,pick-1)
      attrs.dbTemplates=templates
      apply({{name=name,before=raw,attrs=attrs,body=body}})
      return
    end
  end
  local label=prompt("Template name",old and old.name or "")
  if not label then return end
  need(title(label),"Invalid template name")
  for _,t in ipairs(templates) do need(t==old or t.name~=label,"Duplicate template name") end
  local text=prompt("Markdown body (use \\n for newlines)",old and old.body:gsub("\n","\\n") or "")
  if not text then return end
  local defaults=prompt("Initial values as YAML (use \\n for newlines)", old and yaml.stringify(old.values):gsub("\n","\\n") or "{}")
  if not defaults then return end
  local input=yaml.parse(defaults:gsub("\\n","\n"))
  need(type(input)=="table","Initial values must be a YAML mapping")
  local values={}
  for key,v in pairs(input) do
    local c=need(column(attrs.dbColumns,key),"Unknown initial value column: "..tostring(key))
    if c.kind=="relation" then values[key]=relationDefault(c,v)
    else
      local value,valid=M.convert(c,v); need(valid,"Invalid initial value for "..key)
      values[key]=value
    end
  end
  need(#templates<40 or old,"Too many templates")
  local nextTemplate=copy(old or {})
  nextTemplate.name,nextTemplate.values,nextTemplate.body=label,values,text:gsub("\\n","\n")
  templates[old and pick-1 or #templates+1]=nextTemplate
  attrs.dbTemplates=templates
  apply({{name=name,before=raw,attrs=attrs,body=body}})
  editor.flashNotification("Template saved")
end
function M.open(tag)
  guard(function()
    rw()
    local _,auditBefore,data,auditBody=load(tag)
    local actions={"Add column","Record templates"}
    for i,c in ipairs(data.dbColumns) do actions[i+2]=c.label.." ("..c.key..")" end
    actions[#actions+1]="Automatic columns"
    local selected=choose("Database settings",actions)
    if selected==#actions then return chooseAudit(tag,auditBefore,data,auditBody) end
    if not selected then return end
    if selected==2 then return template(tag,auditBefore) end
    if selected==1 then
      local label=prompt("New column label")
      if not label then return end
      local key="col_"..label:lower():gsub("[^a-z0-9_]+","_"):gsub("^_+",""):gsub("_+$","")
      if not key:match("^col_[a-z0-9]") then key="col_field" end
      local base,n=key:sub(1,60),2
      key=base
      while column(data.dbColumns,key) do key=base.."_"..n; n=n+1 end
      local c=spec(tag,key,label)
      if c then saveOp(tag,{kind="add",key=key,column=c},auditBefore) end
      return
    end
    local c=data.dbColumns[selected-2]
    local action=choose(c.label,{"Rename","Move up","Move down","Delete","Change type","Edit options"})
    if not action then return end
    local op={key=c.key}
    if action==1 then op.kind="rename"; op.label=prompt("Column label (formulas using the old label may show an error; stable keys keep working)",c.label); if not op.label then return end
    elseif action==2 or action==3 then op.kind="move"; op.by=action==2 and -1 or 1
    elseif action==4 then op.kind="delete"
    elseif action==5 then op.kind="type"; op.column=spec(tag,c.key,c.label); if not op.column then return end
    elseif action==6 then
      need(c.kind=="status" or c.kind=="select","Not a choice column")
      op.kind="option"
      local list=c.options
      if c.kind=="status" then local g=choose("Status group",{"Not started","In progress","Done"}); if not g then return end; op.group=groups[g]; list=c.groups[op.group] end
      local choices={"Add option"}; for i,v in ipairs(list) do choices[i+1]=v end
      local j=choose("Options",choices); if not j then return end
      op.old=list[j-1]
      local operation=not op.old and 1 or choose(op.old,{"Rename option","Delete option"})
      if not operation then return end
      if operation==1 then op.new=prompt("Option label",op.old or ""); if not op.new then return end end
    end
    saveOp(tag,op,auditBefore)
  end)
end
function M.addRecord(tag,dateKey,dateValue,defaults)
  return guard(function()
    rw()
    local name,opened,data=load(tag)
    local chosen
    if #(data.dbTemplates or {})>0 then
      local names={"Blank record"}
      for i,t in ipairs(data.dbTemplates) do names[i+1]=t.name end
      local i=choose("Record template",names)
      if not i then return end
      chosen=data.dbTemplates[i-1]
    end
    local label=prompt("Record title")
    if not label then return end
    need(title(label),"Invalid record title")
    local attrs=copy(chosen and chosen.values or {})
    for key,value in pairs(attrs) do
      local c=need(column(data.dbColumns,key),"Template has unknown column: "..key)
      if c.kind=="relation" then attrs[key]=relationDefault(c,value)
      else local checked,valid=M.convert(c,value); need(valid,"Invalid template value for "..key); attrs[key]=checked end
    end
    for key,value in pairs(defaults or {}) do
      local c=column(data.dbColumns,key)
      if c then local converted,valid=M.convert(c,value); if valid then attrs[key]=converted end end
    end
    attrs.tags={tag}; attrs.displayName=label
    people.stamp(attrs,data.dbAudit,true)
    if dateKey and type(dateValue)=="string" and validDate(dateValue:sub(1,10)) then attrs[dateKey]=dateValue:sub(1,10) end
    local path=name.."/Records/"..label
    rw()
    need(not space.pageExists(path),"A record with this name already exists")
    if notionDB.assertUnchanged then notionDB.assertUnchanged(name,opened) end
    return object.createPage(path,attrs,chosen and chosen.body or "").ref
  end)
end
end

```

```space-lua
-- priority: 6
-- Only recognize the three literal formats shipped by this library. Compare
-- strings in memory: never execute a candidate file or use its cached schema.
do
  local folder = "Library/Keitinn/Notion DB Generated/"
  local function need(value, message)
    if not value then error(message,0) end
  end

  local function signature(attrs, style)
    local encoded, sample = style=="encoded", style=="sample"
    local function quoted(s)
      if encoded then
        return 'encoding.utf8Decode(encoding.base64Decode("' .. encoding.base64Encode(s) .. '"))'
      end
      s=s:gsub('[%c"\\`]',function(c)
        if c=='"' or c=='\\' then return '\\'..c end
        return string.format("\\x%02x",string.byte(c))
      end)
      return '"'..s..'"'
    end
    local sep = sample and ", " or ","
    local function list(items)
      if encoded then table.sort(items) end
      return "{"..table.concat(items,sep).."}"
    end
    local function item(i, text)
      if encoded then return "["..tostring(i).."]="..text end
      return text
    end
    local function scalar(v)
      if v==nil then return "nil" end
      if type(v)=="boolean" then return v and "true" or "false" end
      if type(v)=="string" then return quoted(v) end
      local options={}
      for i,opt in ipairs(v) do options[i]=item(i,quoted(opt)) end
      return list(options)
    end
    local columns={}
    for index,c in ipairs(attrs.dbColumns) do
      local parts={}
      for _,key in ipairs({"key","label","kind","options","target","multiple","relation","field"}) do
        if c[key]~=nil then
          local prefix=sample and key.." = " or "["..quoted(key).."]="
          parts[#parts+1]=prefix..scalar(c[key])
        end
      end
      columns[index]=item(index,list(parts))
    end
    return "notionDB.register("..quoted(attrs.dbTag)..sep..list(columns)..sep..scalar(attrs.dbCover)..")"
  end

  local function read(path)
    local raw=space.readPage(path)
    if editor.getCurrentPage()==path then
      need(raw==editor.getText(),"Unsaved changes: "..path)
    end
    return raw
  end
  local function inspect(path,slug)
    local hub="Databases/"..slug
    local raw, definition=read(path),read(hub)
    local fm=definition:match("^%-%-%-\r?\n(.-)\r?\n%-%-%-\r?\n")
    need(fm,"Missing frontmatter: "..hub)
    local attrs=yaml.parse(fm)
    local tagged=false
    for _,t in ipairs(type(attrs.tags)=="table" and attrs.tags or {attrs.tags}) do
      if t=="notion-db" then tagged=true end
    end
    need(tagged and attrs.dbTag=="notion-db/"..slug and type(attrs.dbColumns)=="table"
      and #attrs.dbColumns>0,"Incomplete database: "..hub)
    notionDB.validate(attrs.dbTag,attrs.dbColumns,attrs.dbCover)
    local fenced=raw:gsub("\r\n","\n")
    local line=fenced:match("^```space%-lua\n%-%- boot: true\n([^\n]+)\n```%s*$")
    need(line and (line==signature(attrs,"zip") or line==signature(attrs,"sample")
      or line==signature(attrs,"encoded")),"Unrecognized file or different definition: "..path)
    return {path=path,hub=hub,raw=raw,definition=definition}
  end

  local function scan()
    local plans,paths,issues,seen={},{},{},{}
    for _,page in ipairs(space.listPages()) do
      local name=type(page)=="table" and page.name or page
      if type(name)=="string" and name:sub(1,#folder)==folder then
        local slug=name:sub(#folder+1)
        if slug:match("^[a-z0-9][a-z0-9%-]*$") then
          need(not seen[name],"Duplicate generated path: "..name)
          seen[name]=true
          paths[#paths+1]=name
        end
      end
    end
    table.sort(paths)
    for _,name in ipairs(paths) do
      local ok,plan=pcall(inspect,name,name:sub(#folder+1))
      if ok then plans[#plans+1]=plan
      else issues[#issues+1]=name..".md" end
    end
    return plans,issues
  end

  local function current(p)
    need(system.getMode()=="rw","Space is read-only")
    need(read(p.hub)==p.definition and read(p.path)==p.raw,
      "他の人が変更しました。開き直してください: "..p.path)
  end

  local function migrate()
    need(system.getMode()=="rw","Space is read-only")
    local plans,issues=scan()
    local paths={}
    for _,p in ipairs(plans) do paths[#paths+1]=p.path..".md" end
    if #issues>0 then
      editor.alert("No files deleted. Missing, changed, or unverifiable definitions:\n"..table.concat(issues,"\n")
        .."\nRecognized files (also kept):\n"..table.concat(paths,"\n"))
      return
    end
    if #paths==0 then editor.flashNotification("No legacy database files found."); return end
    if not editor.confirm("Delete these old generated files? Validated database pages will be kept.\n"
      ..table.concat(paths,"\n"),{destructive=true}) then return end
    local synced=sync and sync.isEnabled and sync.performFileSync and sync.isEnabled()
    for _,p in ipairs(plans) do
      if synced then sync.performFileSync(p.hub..".md"); sync.performFileSync(p.path..".md") end
      current(p)
    end
    local retained={}
    for _,p in ipairs(plans) do
      local ok=pcall(function()
        current(p)
        space.deletePage(p.path)
        if synced then sync.performFileSync(p.path..".md") end
        need(not space.pageExists(p.path),"Could not verify removal")
      end)
      if not ok then retained[#retained+1]=p.path..".md" end
    end
    if #retained>0 then
      editor.alert("Could not remove or verify:\n"..table.concat(retained,"\n"))
    else
      editor.flashNotification("Removed "..#plans.." legacy database file(s). Reload SilverBullet.")
    end
  end
  command.define {
    name="Notion DB: Remove legacy generated files",requireMode="rw",opensInput=true,
    run=function()
      local ok,message=pcall(migrate)
      if not ok then editor.flashNotification(tostring(message),"error") end
    end,
  }
end
```
