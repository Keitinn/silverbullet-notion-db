const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const space = process.env.SB_SPACE
const folder = 'Library/Keitinn/Notion DB Generated/'
const snapshot = async () => {
  const files = {}
  for (const name of await fs.readdir(space, { recursive: true })) {
    if ((await fs.stat(path.join(space, name))).isFile()) files[name] = await fs.readFile(path.join(space, name))
  }
  return files
}
async function synthetic() {
  // Original CLI-import and form encodings, in addition to both historical sample pages.
  for (const slug of ['zip-format', 'old-form']) {
    const tag = 'notion-db/' + slug
    const col = {key:'col_sky',label:'Sky',kind:'text'}
    const hub = ['---','tags: [notion-db]', 'dbTag: '+tag, 'dbColumns: '+JSON.stringify([col]),'---','', 'Example.'].join('\n')
    await fs.writeFile(path.join(space, 'Databases', slug+'.md'), hub)
    const manual = slug === 'old-form'
    const quote = s => manual ? 'encoding.utf8Decode(encoding.base64Decode("'+Buffer.from(s).toString('base64')+'"))' : JSON.stringify(s)
    const fields = Object.entries(col).map(([k,v]) => '['+quote(k)+']='+quote(v))
    if (manual) fields.sort()
    const row = (manual ? '[1]=' : '')+'{'+fields.join(',')+'}'
    const line = 'notionDB.register('+quote(tag)+',{'+row+'},nil)'
    await fs.writeFile(path.join(space,folder,slug+'.md'), ['```space-lua','-- boot: true',line,'```',''].join('\n'))
  }
}
;(async () => {
  await synthetic()
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM || undefined})
  const page = await browser.newPage()
  try {
    page.setDefaultTimeout(15000)
    await page.goto(process.env.SB_ACCEPTANCE_URL)
    await page.locator('input[name=username]').fill(process.env.SB_ACCEPTANCE_USER)
    await page.locator('input[name=password]').fill(process.env.SB_ACCEPTANCE_PASSWORD)
    await page.getByRole('button',{name:'Sign in'}).click()
    const button = page.getByRole('button',{name:'Migrate old test files'})
    await button.waitFor()
    const original = await snapshot()
    const old = Object.keys(original).filter(name=>name.startsWith(folder))
    assert.equal(old.length,4)
    await button.click()
    const confirm = page.getByText('Delete these old generated files?',{exact:false})
    await confirm.waitFor()
    for (const name of old) assert.ok((await confirm.innerText()).includes(name))
    await page.getByRole('button',{name:/^Cancel/}).click()
    assert.deepEqual(await snapshot(),original)
    console.log('PASS migration: four legacy pages listed; Cancel preserved the entire Space')
    await button.click()
    await confirm.waitFor()
    await page.getByRole('button',{name:/^Ok/}).click()
    for (const name of old) delete original[name]
    for(let i=0;i<100;i++){
      // Files disappear during sync: wait on names only before the exact byte comparisons.
      if (!(await fs.readdir(space,{recursive:true})).some(name=>name.startsWith(folder))) break
      await page.waitForTimeout(150)
    }
    assert.deepEqual(Object.keys(await snapshot()).sort(), Object.keys(original).sort())
    assert.deepEqual(await snapshot(),original)
    console.log('PASS migration: confirmation removed only generated files; hub, records and other bytes unchanged')
    await page.reload()
    await page.getByText('Fictional Studio Projects',{exact:true}).click()
    await page.getByRole('navigation',{name:'Database views'}).getByRole('button',{name:'Gallery',exact:true}).click()
    await page.locator('.notion-db-gallery').getByRole('button',{name:'Orchid Atlas',exact:true}).waitFor()
    console.log('PASS migration: legacy gallery and records still open after reload')
  } catch(e) {
    console.error((await page.locator('body').innerText()).slice(0,1400))
    throw e
  } finally { await browser.close() }
})().catch(e=>{console.error(e);process.exitCode=1})
