const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const { randomBytes } = require('node:crypto')
const base = process.env.SB_MULTI_URL
const record = 'Databases/team/Records/Orchid.md'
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
const row=(p,key='Orchid')=>grid(p).locator('.sb-table-row').filter({hasText:key})
const button=(p,label)=>byRole(p,'button',label)
const cell=(p,label)=>button(p,'Edit '+label+' · Orchid')
async function open(p,role) {
  if (role==='admin') await p.goto(base+'/')
  else await login(p,role)
  await p.getByText('Roster size 3',{exact:true}).waitFor({timeout:25000})
  await p.goto(base+'/Databases/team')
  await row(p).waitFor({timeout:30000})
}
async function tab(p,label){
  const b=button(p,label)
  await b.click()
  await p.locator('button[aria-current="page"]').filter({hasText:label}).waitFor()
}
async function waitForRecord(test) {
  for(let i=0;i<100;i++){
    const raw=await read()
    if(test(raw))return raw
    await new Promise(r=>setTimeout(r,150))
  }
  throw Error('Expected record change did not arrive')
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
    const capture=async(p,scene)=>{
      for(const colorScheme of ['light','dark']){
        await p.emulateMedia({colorScheme})
        await p.locator('html[data-sb-scheme="'+colorScheme+'"]').waitFor()
        await p.waitForTimeout(250)
        await p.screenshot({path:path.join(process.env.SB_SCREENSHOTS,'multi-'+scene+'-'+colorScheme+'.png'),animations:'disabled'})
      }
      console.log('Captured',scene,'in light and dark')
    }
    assert.equal(await viewer.locator('.notion-db-person-edit').count(),0)
    assert.match(await row(viewer).innerText(),/atlas-admin/)
    assert.doesNotMatch(await grid(viewer).innerText(),/@/)
    console.log('PASS people: viewer sees account names, no email addresses or editing controls')
    const pick=async label=>editor.locator('.sb-nav-root:visible').getByText(label,{exact:true}).click()
    const confirm=async answer=>editor.getByRole('button',{name:answer?/^Ok/:/^Cancel/}).click()
    const initial=await read()
    await cell(editor,'Owner').click()
    await pick('atlas-viewer')
    await confirm(false)
    assert.equal(await read(),initial)
    await cell(editor,'Owner').click()
    await pick('atlas-viewer')
    await confirm(true)
    await waitForRecord(raw=>raw.includes('col_owner: atlas-viewer'))
    await cell(editor,'Collaborators').click()
    await pick('+ atlas-editor')
    await pick('+ atlas-viewer')
    await pick('Save assignments')
    await confirm(true)
    const updated=await waitForRecord(raw=>raw.includes('atlas-editor') && raw.match(/atlas-viewer/g)?.length===2)
    assert.match(updated,/notionCreatedBy: atlas-admin/)
    assert.match(updated,/notionCreatedAt: .?2026-12-11T09:12:00Z/)
    assert.match(updated,/notionUpdatedBy: atlas-editor/)
    assert.match(updated,/notionUpdatedAt: .?2026-12-15T12:/)
    assert.doesNotMatch(updated,/@/)
    assert.match(updated,/Fictional project: Orchid\./)
    console.log('PASS people: cancel kept exact bytes, confirmed single and multi assignment stamped only the editor and change time')
    await row(editor).getByText('atlas-admin, atlas-editor, atlas-viewer',{exact:true}).waitFor()
    await capture(editor,'people')
    await tab(editor,'Edit history')
    await row(editor).getByText('atlas-editor',{exact:true}).waitFor()
    await row(editor).getByText('atlas-admin',{exact:true}).waitFor()
    await capture(editor,'audit')
    await tab(viewer,'Assigned to me')
    await row(viewer,'Indigo').waitFor()
    await row(viewer,'Lantern').waitFor({state:'hidden'})
    await row(viewer).waitFor({timeout:30000})
    await tab(editor,'Assigned to me')
    await row(editor,'Lantern').waitFor()
    for(const key of ["Orchid","Lantern","Indigo"]) await row(editor,key).waitFor()
    console.log('PASS people: shared Assigned to me view resolves to different records per signed-in user')
    await admin.goto(base+'/.dashboard/users/atlas-viewer?section=account')
    admin.once('dialog',async dialog=>{
      assert.match(dialog.message(),/Delete user "atlas-viewer"/)
      await dialog.accept()
    })
    await button(admin,'Delete user').click()
    await admin.waitForURL('**/.dashboard/users')
    await editor.goto(base+'/')
    await editor.reload()
    await editor.getByText('Roster size 2',{exact:true}).waitFor()
    await editor.goto(base+'/Databases/team')
    await button(editor,'Project team').click()
    await row(editor).getByText('不明なユーザー',{exact:true}).waitFor()
    assert.match(await cell(editor,'Collaborators').innerText(),/不明なユーザー/)
    assert.equal(await read(),updated)
    await cell(editor,'Owner').click()
    const picker=editor.locator('.sb-nav-root:visible')
    await picker.getByText('atlas-admin',{exact:true}).waitFor()
    assert.doesNotMatch(await picker.innerText(),/atlas-viewer/)
    await editor.keyboard.press('Escape')
    assert.equal(await read(),updated)
    console.log('PASS people: deleting the synthetic viewer removed the picker option; both cells kept original bytes and show 不明なユーザー')
  } finally {await browser.close()}
})().catch(error=>{
  let message=String(error.stack||error)
  for(const value of Object.values(password)) message=message.replaceAll(value,'[redacted]')
  console.error(message)
  process.exitCode=1
})
