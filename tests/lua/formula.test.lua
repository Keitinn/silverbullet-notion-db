local F = notionDB.formula
local assertions = 0
local function eq(a,b)
  assertions = assertions + 1
  assert(a == b, "expected " .. tostring(b) .. ", got " .. tostring(a))
end
local function eval(input)
  local ast,err = F.compile(input)
  if not ast then return nil,err end
  return F.evaluate(ast, function(key) return ({score=4,check=false})[key] end, "2028-02-29")
end
local function fail(input, expected)
  local val,err = eval(input)
  eq(val,nil)
  eq(type(err),"string")
  assert(err:find(expected,1,true) ~= nil, "expected " .. expected .. ", got " .. err)
end
eq(eval("[score] * -2 + (4 / 2)"),-6)
eq(eval("'春' & ' ' & [score]"),"春 4")
eq(eval("if(true, 'yes', 1 / 0)"),"yes")
eq(eval("if([check] != false, 1 / 0, false)"),false)
eq(eval("daysBetween('2028-02-28', today())"),1)
eq(eval("daysBetween('2028-03-01', today())"),-1)
eq(eval("daysBetween('2000-02-29', '2000-03-01')"),1)
eq(eval("1 + 2 * 3 >= 7"),true)
fail("1/0","Division by zero")
fail("'1' + 2","Arithmetic expects")
fail("if(1, 1, 2)","true/false")
fail("daysBetween('1900-02-29', today())","valid yyyy-mm-dd")
fail("today(1)","Expected")
fail("today() stray","Expected end")
fail("notAFunction()","supported function")
fail("","Formula must contain")
fail(string.rep("(",26).."1"..string.rep(")",26),"nested too deeply")
fail(string.rep("1+",81).."1","too many tokens")
fail(string.rep("x",1025),"Formula must contain")
local columns = {
  {key="one",label="Amount",kind="number"},
  {key="two",label="Double",kind="formula",expression="[Amount] * 2"},
  {key="cycleA",label="Cycle A",kind="formula",expression="[cycleB]"},
  {key="cycleB",label="Cycle B",kind="formula",expression="[cycleA]"},
  {key="amb",label="Amount",kind="number"},
  {key="foo",label="Test",kind="formula",expression="[bad]"},
}
eq(F.cell({columns[1],columns[2]},{one=5},"two"),10)
local _,cycle = F.cell(columns,{},"cycleA")
assert(cycle:find("Circular formula",1,true))
local _,ambiguous = F.cell(columns,{one=5},"two")
assert(ambiguous:find("Ambiguous column",1,true))
local _,unknown = F.cell(columns,{},"foo")
assert(unknown:find("Unknown column",1,true))
local defaults = notionDB.statusOptions()
eq(#defaults,3)
eq(defaults[2],"進行中")
local _,invalid = notionDB.statusOptions({notStarted={"a"},inProgress={"a"},complete={"c"}})
assert(invalid:find("duplicate",1,true))
_,invalid = notionDB.statusOptions({notStarted={},inProgress={"b"},complete={"c"}})
assert(invalid:find("Empty status group",1,true))
print("PASS formula and status: " .. assertions .. " equality checks plus cycle, ambiguous, unknown, and invalid status checks")
