const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const galleryUrl = 'https://fictional-cover.example/cover.png'
const hubPath = 'Databases/fictional-studio.md'
const mode = process.env.SB_PHASE_C
const output = process.env.SB_SCREENSHOTS
const fixture = process.env.SB_SPACE
const files = async () => {
  const tree = await fs.readdir(fixture, { recursive: true, withFileTypes: true })
  return Object.fromEntries(await Promise.all(tree.filter(entry => entry.isFile()).map(async entry => {
    const absolute = path.join(entry.parentPath, entry.name)
    return [path.relative(fixture, absolute), (await fs.readFile(absolute)).toString('base64')]
  })))
}

async function open(page, dark) {
  await page.clock.setFixedTime(new Date('2026-12-15T12:00:00Z'))
  await page.goto(process.env.SB_ACCEPTANCE_URL)
  if (mode !== 'readonly') {
    await page.locator('input[name=username]').fill(process.env.SB_ACCEPTANCE_USER)
    await page.locator('input[name=password]').fill(process.env.SB_ACCEPTANCE_PASSWORD)
    await page.getByRole('button', { name: 'Sign in' }).click()
  }
  const scheme = dark ? 'dark' : 'light'
  await page.locator('html[data-sb-scheme="' + scheme + '"]').waitFor({ timeout: 15000 })
  await page.getByText('Synthetic indexed rows: ' + (mode === 'screenshots' ? '3' : '4'), { exact: true }).waitFor({ timeout: 25000 })
  await page.getByText('Fictional Studio Projects', { exact: true }).click({ timeout: 25000 })
}

async function tab(page, name, selector) {
  await page.getByRole('navigation', { name: 'Database views' }).getByRole('button', { name, exact: true }).click()
  await page.locator(selector).first().waitFor({ timeout: 25000 })
}

async function images(page, n) {
  await page.waitForFunction(count => {
    const covers = [...document.querySelectorAll('.notion-db-gallery img')]
    return covers.length === count && covers.every(cover => cover.complete && cover.naturalWidth > 0)
  }, n, { timeout: 12000 })
}

async function screenshots(browser) {
  for (const dark of [false, true]) {
    const scheme = dark ? 'dark' : 'light'
    const page = await browser.newPage({ viewport: { width: 1440, height: 1040 }, timezoneId: 'UTC', colorScheme: scheme })
    await open(page, dark)
    const shot = async name => {
      const p = path.join(output, scheme + '-' + name + '.png')
      await page.screenshot({ path: p, animations: 'disabled' })
      console.log('Captured', scheme + '-' + name)
    }
    await page.locator('.notion-db-table-grid').getByText('Orchid Atlas', { exact: true }).waitFor()
    await shot('table')
    await tab(page, 'Board', '.sb-board')
    await page.locator('.sb-board').getByText('Orchid Atlas', { exact: true }).waitFor()
    await shot('board')
    await tab(page, 'Calendar', '.sb-cal-day')
    await page.locator('.sb-cal-day[data-date="2026-12-14"] .sb-cal-pill').waitFor({ timeout: 15000 })
    // A full month is taller than the week. Avoid clipping its final row.
    await page.setViewportSize({ width: 1440, height: 1440 })
    const monthEnd = page.locator('.sb-cal-day[data-date="2026-12-31"]')
    await monthEnd.waitFor()
    const endBox = await monthEnd.boundingBox()
    assert(endBox && endBox.y + endBox.height <= page.viewportSize().height, 'Month is cropped')
    await shot('calendar-month')
    await page.setViewportSize({ width: 1440, height: 1040 })
    await page.getByRole('button', { name: 'Week', exact: true }).click()
    await page.locator('.sb-cal-week').getByText('Orchid Atlas', { exact: true }).waitFor()
    await shot('calendar-week')
    await tab(page, 'Gallery', '.notion-db-gallery')
    await images(page, 3)
    await shot('gallery')
    await page.close()
  }
}

async function interactive(browser) {
  const page = await browser.newPage({ viewport: { width: 800, height: 940 }, timezoneId: 'UTC', colorScheme: 'light' })
  if (process.env.SB_PHASE_C_DEBUG) {
    page.on('console', message => console.log('browser console:', message.text()))
    page.on('pageerror', error => console.error('browser error:', error))
    page.on('requestfailed', request => console.log('browser request failed:', request.url(), request.failure()))
  }
  page.setDefaultTimeout(8000)
  const fixtureBytes = await files()
  const coverRequests = []
  // Reserved example domains are intercepted; this test never contacts an external server.
  await page.context().route('https://fictional-cover.example/**', async route => {
    coverRequests.push({ url: route.request().url(), referer: route.request().headers().referer })
    if (route.request().url().endsWith('/missing.png')) return route.abort('failed')
    await route.fulfill({ status: 200, contentType: 'image/png', body: await fs.readFile(path.join(fixture, 'assets/orchid.png')) })
  })
  await open(page, false)
  const table = page.locator('.notion-db-table-grid')
  try { await table.getByText('Orchid Atlas', { exact: true }).waitFor({timeout: 18000}) }
  catch(error) { console.error((await page.locator('body').innerText()).slice(0,3500)); throw error }
  const orchid = table.locator('.sb-table-row').filter({ hasText: 'Orchid Atlas' })
  await orchid.getByText('240', { exact: true }).first().waitFor()
  await orchid.getByText(/Error: .*Division by zero/).first().waitFor()
  console.log('PASS: a formula cell error leaves a neighboring calculation readable')
  const relations = await table.locator('.notion-db-relation-label').allTextContents()
  assert(relations.includes('Juniper Display Name'))
  assert(relations.includes('Pebble Studio'))
  assert(relations.every(text => !text.includes('/')))
  const geometry = await table.evaluate(el => {
    const first = el.querySelector('.sb-table-row > [role=columnheader]:first-child')
    const ancestors = []
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      ancestors.push([p.className, p.clientWidth, p.scrollWidth, getComputedStyle(p).overflowX, getComputedStyle(p).display, getComputedStyle(p).maxWidth])
    }
    const overflow = node => node && getComputedStyle(node).overflowX
    let parent = el
    while (parent && !(parent.scrollWidth > parent.clientWidth + 2 && ['auto','scroll'].includes(overflow(parent)))) parent = parent.parentElement
    if (!parent) return null
    const data = el.querySelector('.sb-table-row:not(.sb-table-header) > [role=cell]:first-child')
    const relativeX = cell => cell.getBoundingClientRect().left - parent.getBoundingClientRect().left
    const before = relativeX(first)
    const beforeData = relativeX(data)
    parent.scrollLeft = 180
    const after = relativeX(first)
    const afterData = relativeX(data)
    const width = document.querySelector('.cm-content').getBoundingClientRect().width
    return {
      ancestors, before, after, beforeData, afterData, width: parent.getBoundingClientRect().width, editorWidth: width,
      scrollLeft: parent.scrollLeft, wrap: getComputedStyle(first).whiteSpace, position: getComputedStyle(first).position,
    }
  })
  assert(geometry, 'No local horizontally scrollable table wrapper')
  assert(geometry.scrollLeft > 0, JSON.stringify(geometry))
  assert(Math.abs(geometry.before - geometry.after) <= 1, JSON.stringify(geometry))
  assert(Math.abs(geometry.beforeData - geometry.afterData) <= 1, JSON.stringify(geometry))
  assert(geometry.width <= geometry.editorWidth + 2, JSON.stringify(geometry))
  assert.equal(geometry.wrap, 'nowrap')
  assert.equal(geometry.position, 'sticky')
  console.log('PASS: readable relation labels, local table scrolling, sticky header, no wrapping')
  const scrollCue = await table.evaluate(el => {
    const container=el.closest('.notion-db-table-container')
    const css=getComputedStyle(container)
    return {client:container.clientWidth,scroll:container.scrollWidth,
      attachment:css.backgroundAttachment,paint:css.backgroundImage,ancestors:container.className}
  })
  assert(scrollCue.scroll > scrollCue.client,JSON.stringify({scrollCue,geometry}))
  assert.equal(scrollCue.attachment,'local, scroll')
  assert.equal(scrollCue.paint.match(/linear-gradient/g)?.length,2)
  const compact = await orchid.locator('.notion-db-path').first().evaluate(el => ({
    title:el.title,text:el.textContent,clipped:el.scrollWidth>el.clientWidth,
    wrap:getComputedStyle(el).whiteSpace,cue:getComputedStyle(el).textOverflow,
  }))
  assert.deepEqual(compact,{title:galleryUrl,text:galleryUrl,clipped:true,wrap:'nowrap',cue:'ellipsis'})
  const local = table.locator('.notion-db-path').filter({hasText:'assets/moon.png'})
  assert.equal(await local.getAttribute('title'),'assets/moon.png')
  console.log('PASS: table overflow shadow, path and URL tooltips, clipped URL preserves full text')

  await tab(page, 'Board', '.sb-board')
  const board = page.locator('.sb-board')
  await board.getByText('Juniper Display Name', {exact:true}).first().waitFor()
  await board.getByText('Pebble Studio', {exact:true}).first().waitFor()
  assert(!(await board.innerText()).includes('Databases/fictional-clients/Records/'))
  console.log('PASS: board relation fields use displayName and filename fallback')
  await tab(page, 'Gallery', '.notion-db-gallery')
  const gallery = page.locator('.notion-db-gallery')
  const placeholders = card => gallery.locator('article').filter({ has: page.getByRole('button', { name: card, exact: true }) })
    .getByRole('button', { name: 'External image. Click to show.', exact: true })
  const remote = placeholders('Orchid Atlas')
  await remote.waitFor({ timeout: 12000 })
  await images(page, 1)
  assert.equal(coverRequests.length, 0, 'A remote cover request ran before opting in')
  assert.equal(await placeholders('Paper Lantern').count(), 0, 'Invalid scheme should not produce an opt-in control')
  await remote.click()
  try { await images(page, 2) }
  catch (err) {
    console.error({ coverRequests, gallery: await page.locator('.notion-db-gallery').innerHTML() })
    throw err
  }
  assert.deepEqual(coverRequests, [{ url: galleryUrl, referer: undefined }])
  await placeholders('Broken Cover').click()
  await page.getByText('Could not load the external image.', { exact: true }).waitFor()
  assert.deepEqual(coverRequests, [
    { url: galleryUrl, referer: undefined },
    { url: 'https://fictional-cover.example/missing.png', referer: undefined },
  ])
  assert.deepEqual(await files(), fixtureBytes, 'Viewing records must not change any source file')
  console.log('PASS: opt-in remote requests omitted referrer; invalid and failed images safe; source unchanged')

  if (mode === 'readonly') {
    await tab(page, 'Table', '.notion-db-table-grid')
    assert.equal(await page.getByRole('button', { name: 'Add a row', exact: true }).count(), 0)
    console.log('PASS: read-only visuals and click-to-load preserve source and cannot add records')
    return
  }

  await page.goto(process.env.SB_ACCEPTANCE_URL + '/index')
  await page.getByRole('button', { name: 'Open database setup', exact: true }).click({ timeout: 20000 })
  if (process.env.SB_PHASE_C_DEBUG) console.log('Form:', (await page.locator('body').innerText()).slice(-3600))
  const input = name => page.getByRole('textbox', { name, exact: true })
  const select = name => page.getByRole('combobox', { name, exact: true })
  await input('Database name').fill('Synthetic Phase C Database')
  await input('Database ID').fill('fictional-studio')
  await input('Column 2 label').fill('Status')
  await input('Column 2 options').fill('Open, Done')
  await input('Column 5 label').fill('Client')
  await input('Column 6 label').fill('Client Count')
  await select('Column 5 target database').getByRole('option', { name: 'Fictional Studios (notion-db/fictional-clients)', exact: true }).waitFor({ state: 'attached' })
  assert.equal(await input('Column 1 options').count(), 0)
  assert.equal(await input('Column 5 options').count(), 0)
  assert.equal(await select('Column 2 target database').count(), 0)
  assert.equal(await input('Column 6 target field').count(), 0)
  const create = page.getByRole('button', { name: 'Create database', exact: true })
  await create.click()
  await page.getByText(/Choose a target database for Client/).first().waitFor()
  assert.deepEqual(await files(), fixtureBytes, 'An empty relation target changed a source file')
  console.log('PASS: empty relation target rejected before any file was written')
  await select('Column 5 target database').selectOption('notion-db/fictional-clients')
  await select('Column 6 relation column').selectOption('col_client')
  {
    await input('Column 1 label').fill('Example formula')
    await select('Column 1 type').selectOption('formula')
    await input('Column 1 formula expression').fill('1 + 2')
    await input('Column 3 label').fill('Stage')
    await select('Column 3 type').selectOption('status')
    await input('Column 3 complete options').fill('Closed')
  }
  if (process.env.SB_PHASE_C_DEBUG) console.log('Form options and grouped fields ready')
  await create.click()
  await page.getByText(/already exists|already registered|already in use|Destination.*exists|Name collision/).first().waitFor({ timeout: 10000 })
  assert.deepEqual(await files(), fixtureBytes, 'A colliding creation changed a source file')
  await input('Database ID').fill('phase-c-form')
  await create.click()
  await page.getByRole('navigation', { name: 'Database views' }).waitFor({ timeout: 20000 })
  const newHub = await fs.readFile(path.join(fixture, 'Databases/phase-c-form.md'), 'utf8')
  assert.match(newHub, /kind: select[\s\S]*- Open[\s\S]*- Done/)
  assert.match(newHub, /target: notion-db\/fictional-clients/)
  assert.match(newHub, /relation: col_client/)
  {
    assert.match(newHub, /expression: 1 \+ 2/)
    assert.match(newHub, /kind: status[\s\S]*complete:[\s\S]*- Closed/)
  }
  assert.equal((await files())[hubPath], fixtureBytes[hubPath])
  console.log('PASS: type-specific form, verified target DB selection, rollup relation, and collision protection')
}

;(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ['--no-sandbox'] })
  try {
    if (mode === 'screenshots') await screenshots(browser)
    else await interactive(browser)
  } finally {
    await browser.close()
  }
})().catch(error => { console.error(error); process.exitCode = 1 })
