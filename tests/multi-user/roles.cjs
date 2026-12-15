const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const { randomBytes } = require('node:crypto')
const base = process.env.SB_MULTI_URL
const record = 'Databases/fictional-studio/Records/Orchid Atlas.md'
const read = () => fs.readFile(path.join(process.env.SB_SPACE, record), 'utf8')
const name = role => 'atlas-' + role
const password = { admin:process.env.ACL_SYNTHETIC_PASSWORD, editor:randomBytes(16).toString('hex'),viewer:randomBytes(16).toString('hex') }
const byRole = (p,role,name) => p.getByRole(role,{name,exact:true})
async function login(p,role,start='') {
  await p.goto(base + '/' + start)
  await p.locator('input[name=username]').fill(name(role))
  await p.locator('input[name=password]').fill(password[role])
  await byRole(p,'button','Sign in').click()
}
async function provision(p, role) {
  await p.goto(base + '/.dashboard/users/new')
  await p.locator('#new-user-username').fill(name(role))
  await p.locator('#new-user-password').fill(password[role])
  await byRole(p,'button','Create user').click()
  await p.waitForURL('**/.dashboard/users/'+name(role))
}
async function access(p){
  await p.goto(base+'/.dashboard/')
  await byRole(p,'link','Settings for Atlas Lab').click()
  await p.getByText('Access',{exact:true}).first().click()
  const permission=(role,level)=>byRole(p,'checkbox',name(role)+': '+level)
  await permission('editor','Write').check()
  await permission('viewer','Read').check()
  await byRole(p,'button','Save changes').click()
  await p.waitForTimeout(500)
  await p.reload()
  await permission('viewer','Read').waitFor()
  for(const role of ['admin','editor','viewer']) {
    assert(await permission(role,'Read').isChecked())
    assert.equal(await permission(role,'Write').isChecked(),role!=='viewer')
    console.log('PASS dashboard membership:',role,role==='viewer'?'read-only':'read/write')
  }
}
const grid = p => p.locator('.notion-db-table-grid')
const orchid = p => grid(p).locator('.sb-table-row').filter({hasText:'Orchid Atlas'})
async function open(p,role) {
  if(role==='admin') await p.goto(base+'/')
  else await login(p,role)
  await p.getByText('Synthetic indexed rows: 3',{exact:true}).waitFor({timeout:25000})
  await p.getByText('Fictional Studio Projects',{exact:true}).click()
  await orchid(p).waitFor()
}
;(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined})
  const pages={}
  try{
    for(const role of ['admin','editor','viewer']) {
      const context=await browser.newContext({colorScheme:'light',timezoneId:'UTC',viewport:{width:1440,height:1040}})
      const p=pages[role]=await context.newPage()
      await p.clock.install({time:new Date("2026-12-15T12:00:00Z")})
      p.setDefaultTimeout(25000)
    }
    const {admin,editor,viewer}=pages
    await login(admin,'admin','.dashboard/')
    await admin.waitForURL('**/.dashboard/')
    assert.equal(new Set(Object.values(pages).map(p=>p.context())).size,3)
    await provision(admin,'editor')
    await provision(admin,'viewer')
    await access(admin)
    await Promise.all(Object.entries(pages).map(([role,p])=>open(p,role)))
    if(process.env.SB_CONFLICT==="1") return await require("./conflict.cjs")(pages)
    const tabs=viewer.getByRole('navigation',{name:'Database views'})
    const tab=async(label,selector)=>{
      await byRole(tabs,'button',label).click()
      await viewer.locator(selector).first().waitFor({timeout:20000})
    }
    const before=await read()
    assert.equal(await grid(viewer).locator('.sb-data-edit, [aria-description="Press Enter to edit"], input, select').count(),0)
    assert.equal(await tabs.locator('[role=menuitem], [aria-haspopup=menu], [aria-label="Add view"]').count(),0)
    assert.equal(await byRole(viewer,'button','Add record').count(),0)
    await tab('Board','.sb-board-card')
    assert.equal(await viewer.locator('.sb-board [draggable=true], .sb-board .sb-data-edit').count(),0)
    await tab('Calendar','.sb-cal-pill')
    assert.equal(await viewer.locator('.sb-cal-pill[draggable=true], .sb-cal-card[draggable=true]').count(),0)
    await tab('Table','.notion-db-table-grid')
    await orchid(viewer).waitFor()
    for(const page of [editor,viewer]){
      await page.keyboard.press('Control+Slash')
      const palette=page.locator('.sb-nav-root:visible')
      await palette.waitFor()
      await palette.locator('input').fill('Notion DB')
      await page.waitForTimeout(500)
      for(const name of ['Notion DB: Create database','Notion DB: Import ZIP']){
        const command=palette.getByText(name,{exact:true}).first()
        if(page===editor) await command.waitFor()
        else assert.equal(await command.isVisible(),false,name)
      }
      await page.keyboard.press('Escape')
    }
    console.log('PASS viewer: no cell editors, drag handles, DB creation, view/column controls or ZIP import; editor commands present')
    const result=await viewer.request.put(base+'/.fs/fictional-denied.md',{data:'This synthetic write should be denied.',headers:{'Content-Type':'application/octet-stream'}})
    assert.equal(result.status(),403)
    await assert.rejects(fs.access(path.join(process.env.SB_SPACE,'fictional-denied.md')),{code:'ENOENT'})
    assert.equal(await read(),before)
    console.log('PASS viewer: API PUT HTTP 403, no file created')
    const capture=async(p,scene)=>{
      for(const colorScheme of ['light','dark']){
        await p.emulateMedia({colorScheme})
        await p.locator('html[data-sb-scheme="'+colorScheme+'"]').waitFor()
        await p.waitForTimeout(250)
        await p.screenshot({path:path.join(process.env.SB_SCREENSHOTS,'multi-'+scene+'-'+colorScheme+'.png'),animations:'disabled'})
      }
      console.log('Captured',scene,'in light and dark')
    }
    await capture(viewer,'viewer')
    const cell=(p,key)=>orchid(p).locator('[data-attribute="col_'+key+'"]')
    const stage=async(p,key,text)=>{
      const c=cell(p,key)
      await c.press('Enter')
      await c.locator('input').fill(text)
      return c.locator('input')
    }
    const waitField=async(p,key,value)=>cell(p,key).getByText(value,{exact:true}).waitFor({timeout:30000})
    await (await stage(editor,'budget','143')).press('Enter')
    await Promise.all([waitField(admin,'budget','143'),waitField(viewer,'budget','143')])
    assert.match(await read(),/^col_budget: 143$/m)
    console.log('PASS live sync: editor budget 143 visible to admin and viewer without reload')
    const pair=async(key1,value1,key2,value2)=>{
      // Both editors hold their own uncommitted value before either submits.
      const edits=await Promise.all([stage(admin,key1,value1),stage(editor,key2,value2)])
      assert.deepEqual(await Promise.all(edits.map(e=>e.inputValue())),[value1,value2])
      await Promise.all([admin.keyboard.press('Enter'),editor.keyboard.press('Enter')])
    }
    await editor.waitForTimeout(1500)
    await pair('budget','175','estimate','25')
    await Promise.all([waitField(viewer,'budget','175'),waitField(viewer,'estimate','25')])
    const both=await read()
    assert.match(both,/^col_budget: 175$/m)
    assert.match(both,/^col_estimate: 25$/m)
    assert(!both.includes('<<<<<<<'))
    assert.equal(both.split('\n---\n').at(-1),before.split('\n---\n').at(-1))
    console.log('PASS concurrent different columns: Budget=175, Estimate=25 on disk and in third browser; Markdown body preserved')
    await capture(viewer,'concurrent')
    for(const p of [admin,editor]){
      await p.reload()
      await waitField(p,'budget','175')
      await waitField(p,'estimate','25')
    }
    await pair('budget','190','budget','201')
    await viewer.waitForTimeout(5000)
    const collision=await read()
    const fields=collision.split('\n').filter(line=>/^(col_budget: |<<<<|>>>>|====|\|\|\|\|)/.test(line))
    console.log('OBSERVED concurrent same column: 190 vs 201;',JSON.stringify(fields.map(line=>line.replace(/ sha256:[0-9a-f]+/g,''))))
    assert.match(collision,/^col_budget: (190|201)$/m)
    assert.match(collision,/^col_estimate: 25$/m)
    assert.equal(collision.split('\n---\n').at(-1),before.split('\n---\n').at(-1))
    if(collision.includes('<<<<<<<')) {
      assert.match(collision,/^col_budget: 190$/m)
      assert.match(collision,/^col_budget: 201$/m)
      assert(collision.includes('>>>>>>>'))
      console.log('OBSERVED native conflict markers; viewer table contains record:',await orchid(viewer).count()===1)
    } else console.log('OBSERVED one committed value, no native conflict markers')
  } catch(e){
    // Never put generated test credentials in error diagnostics.
    let safe=String(e.stack||e)
    for(const value of Object.values(password)) safe=safe.replaceAll(value,'[redacted]')
    throw Error(safe)
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
