const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const records = 'Databases/fictional-studio/Records'
const row = records + '/Orchid Atlas'
const out = process.env.SB_SCREENSHOTS
;(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ['--no-sandbox'] })
  const page = await browser.newPage({ viewport: { width: 1440, height: 1040 }, timezoneId: 'UTC' })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const shot = async name => {
    await page.screenshot({ path: path.join(out, name + '.png'), animations: 'disabled' })
    console.log('Captured', name)
  }
  try {
    await page.clock.setFixedTime(new Date('2026-12-15T12:00:00Z'))
    await page.goto(process.env.SB_ACCEPTANCE_URL)
    await page.locator('input[name=username]').fill(process.env.SB_ACCEPTANCE_USER)
    await page.locator('input[name=password]').fill(process.env.SB_ACCEPTANCE_PASSWORD)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByText('Synthetic indexed rows: 3', { exact: true }).waitFor({ timeout: 25000 })
    await page.getByText('Fictional Studio Projects', { exact: true }).click({ timeout: 25000 })
    const tabs = page.getByRole('navigation', { name: 'Database views' })
    const change = async (name, selector) => {
      await tabs.getByRole('button', { name, exact: true }).click()
      await page.locator(selector).first().waitFor({ timeout: 25000 })
    }
    const label = text => page.getByText(text, { exact: true })
    const table = page.locator('.sb-table')
    await table.waitFor({ timeout: 25000 })
    await table.getByText(/Orchid Atlas/).first().waitFor()
    await table.getByText('Studio points', { exact: true }).waitFor()
    await table.getByText('17', { exact: true }).waitFor()
    await table.getByText('2026-12-12', { exact: true }).waitFor()
    await shot('table')
    await change('Board', '.sb-board')
    for (const status of ['Planned', 'In progress', 'Done']) await page.locator('.sb-board').getByText(status, { exact: true }).waitFor()
    await shot('board')
    await change('Calendar', '.sb-cal-day')
    const monthSource = page.locator('.sb-cal-day[data-date="2026-12-14"] .sb-cal-pill')
    await monthSource.waitFor({ timeout: 15000 })
    await shot('calendar-month')
    const original = await fs.readFile(path.join(process.env.SB_SPACE, row + '.md'), 'utf8')
    async function drag(from, to) {
      await from.waitFor({ timeout: 8000 })
      await to.waitFor({ timeout: 8000 })
      const anchor = from.locator('a[data-ref][draggable="false"]')
      // Indexed row/overlay updates can rerender the calendar after the first drag.
      // Wait for an attached, stable pair rather than using geometry from a detached node.
      const box = async () => JSON.stringify([await anchor.boundingBox({ timeout: 2000 }), await to.boundingBox({ timeout: 2000 })])
      let a, z
      for (let attempt = 0; attempt < 10; attempt++) {
        try {
          await anchor.scrollIntoViewIfNeeded({ timeout: 8000 })
          await to.scrollIntoViewIfNeeded({ timeout: 8000 })
          const before = await box()
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
          const after = await box()
          if (before !== after) continue
          ;[a, z] = JSON.parse(after)
          if (a && z) break
        } catch (error) {
          if (!String(error).includes('not attached to the DOM')) throw error
        }
      }
      assert(a && z, 'Both drag endpoints must be visible and stable')
      await page.mouse.move(a.x + Math.max(2, Math.floor(a.width / 3)), a.y + Math.floor(a.height / 2))
      await page.mouse.down()
      await page.mouse.move(z.x + z.width / 2, z.y + Math.min(z.height / 2, 25), { steps: 25 })
      await page.mouse.move(z.x + z.width / 2 + 2, z.y + Math.min(z.height / 2, 25))
      await page.mouse.up()
    }
    async function assertDate(expected) {
      const dateLine = /^col_due: .*$/m
      for (let i = 0; i < 50; i++) {
        const actual = await fs.readFile(path.join(process.env.SB_SPACE, row + '.md'), 'utf8')
        if (actual.match(dateLine)?.[0]?.includes(expected)) {
          assert.equal(actual.replace(dateLine, ''), original.replace(dateLine, ''), 'Only date may change')
          console.log('Persisted calendar move:', expected)
          return
        }
        await new Promise(resolve => setTimeout(resolve, 100))
      }
      throw new Error('Calendar move was not persisted: ' + expected)
    }
    await drag(monthSource, page.locator('.sb-cal-day[data-date="2026-12-15"]'))
    await assertDate('2026-12-15')
    await page.getByRole('button', { name: 'Week', exact: true }).click()
    const week = page.locator('.sb-cal-week')
    await week.waitFor()
    await shot('calendar-week')
    await drag(week.locator('.sb-cal-week-col-compact[data-date="2026-12-15"] .sb-cal-card').filter({ hasText: 'Orchid Atlas' }).first(), week.locator('.sb-cal-week-col-compact[data-date="2026-12-17"]'))
    await assertDate('2026-12-17')
    await change('Gallery', '.notion-db-gallery')
    await page.locator('.notion-db-gallery').getByRole('button', { name: 'Orchid Atlas' }).waitFor()
    await page.waitForFunction(() => [...document.querySelectorAll('.notion-db-gallery img')].length === 3 && [...document.querySelectorAll('.notion-db-gallery img')].every(image => image.complete && image.naturalWidth > 0))
    await shot('gallery')
    await page.locator('.notion-db-gallery').getByRole('button', { name: 'Orchid Atlas' }).click()
    await label('Fictional sample project. Preserve this body.').waitFor()
    await page.keyboard.press('Control+Slash')
    await label('Notion DB: Create database').first().click({ timeout: 10000 })
    await page.getByRole('textbox', { name: 'Database name', exact: true }).fill('Fictional created database')
    await page.getByRole('textbox', { name: 'Database ID', exact: true }).fill('fictional-created')
    await page.getByRole('textbox', { name: 'Column 1 label', exact: true }).fill('Status')
    await page.getByRole('button', { name: 'Create database', exact: true }).click()
    await page.getByRole('navigation', { name: 'Database views' }).waitFor({ timeout: 20000 })
    await page.reload()
    await page.getByRole('navigation', { name: 'Database views' }).waitFor({ timeout: 20000 })
    await page.getByRole('button', { name: 'Add record', exact: true }).waitFor({ timeout: 15000 })
    const hub = await fs.readFile(path.join(process.env.SB_SPACE, 'Databases/fictional-created.md'), 'utf8')
    assert(hub.includes('notion-db/fictional-created'))
    assert(hub.includes('col_status'))
    await assert.rejects(
      fs.access(path.join(process.env.SB_SPACE, 'Library/Keitinn/Notion DB Generated/fictional-created.md')),
      { code: 'ENOENT' }
    )
    await page.getByRole('button', { name: 'Add record', exact: true }).click()
    // The frontmatter editor can also expose a visible input before the dialog opens.
    const titlePrompt = page.locator('.sb-prompt-input')
    await titlePrompt.fill('Sample record')
    await titlePrompt.press('Enter')
    const record = path.join(process.env.SB_SPACE, 'Databases/fictional-created/Records/Sample record.md')
    for (let i = 0; i < 40; i++) {
      if (await fs.access(record).then(() => true, () => false)) break
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    assert.match(await fs.readFile(record, 'utf8'), /notion-db\/fictional-created/)
    console.log('PASS: data-only database loaded after reload and created a tagged record; no generated Library file')
    await page.goto(process.env.SB_ACCEPTANCE_URL)
    await page.getByRole('button', { name: 'Open database setup', exact: true }).click({ timeout: 25000 })
    await page.getByRole('textbox', { name: 'Database name', exact: true }).fill('Fictional rollback test')
    await page.getByRole('textbox', { name: 'Database ID', exact: true }).fill('fictional-rollback')
    await page.getByRole('textbox', { name: 'Column 1 label', exact: true }).fill('Title')
    const rollbackHub = path.join(process.env.SB_SPACE, 'Databases/fictional-rollback.md')
    await page.exposeFunction('waitForWrittenFixture', async () => {
      for (let i = 0; i < 60; i++) {
        if (await fs.access(rollbackHub).then(() => true, () => false)) return
        await new Promise(resolve => setTimeout(resolve, 200))
      }
      throw new Error('Fixture hub never reached server disk')
    })
    await page.evaluate(() => {
      const space = client.space
      const write = space.writePage
      space.writePage = async function (name, ...args) {
        if (name === 'Databases/fictional-rollback/Views/Board') {
          await window.waitForWrittenFixture()
          throw new Error('Injected second page write failure')
        }
        return write.call(this, name, ...args)
      }
    })
    await page.getByRole('button', { name: 'Create database', exact: true }).click()
    await page.getByText(/Injected second page write failure/).waitFor({ timeout: 18000 })
    for (let i = 0; i < 75; i++) {
      if (!(await fs.access(rollbackHub).then(() => true, () => false))) break
      await new Promise(resolve => setTimeout(resolve, 200))
    }
    await assert.rejects(fs.access(rollbackHub), { code: 'ENOENT' })
    await assert.rejects(fs.access(path.join(process.env.SB_SPACE, 'Databases/fictional-rollback/Views/Board.md')), { code: 'ENOENT' })
    assert.match(await fs.readFile(record, 'utf8'), /notion-db\/fictional-created/)
    console.log('PASS: injected second DB page write removed the first server file and preserved the existing record')
  } catch (error) {
    console.error((await page.locator('body').innerText()).slice(0, 6000));
    throw error;
  } finally {
    await browser.close()
    if (errors.length) console.error('Browser page errors:', errors)
  }
})().catch(error => { console.error(error); process.exitCode = 1 })
