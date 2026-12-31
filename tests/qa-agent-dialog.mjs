// Offline QA: no HTTP server, fetch is replaced with a controllable promise.
import { chromium } from 'playwright-core'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const html = await readFile(process.argv[2] || 'build/Nak Voxel Studio.html', 'utf8')
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
  headless: true,
})
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  await page.context().setOffline(true)
  await page.setContent(html)
  await page.waitForSelector('#scene')
  await page.evaluate(() => {
    window.mockCount = 0
    window.fetch = (_, options) => {
      window.mockCount++
      window.inspected = options.credentials
      return new Promise((resolve) => {
        // Deliberately finish late even if canceled, like a faulty provider.
        window.completeMock = () =>
          resolve(
            Response.json({
              choices: [
                {
                  message: {
                    content: JSON.stringify([{ op: 'pivot', bone: 'head', value: [1, 4, 2] }]),
                  },
                },
              ],
            }),
          )
      })
    }
  })
  const click = (name) =>
    page
      .locator('[data-do="' + name + '"]')
      .first()
      .click()
  await click('examples')
  await click('confirm')
  const title = () => page.locator('dialog h2').innerText()
  const choose = (sel) => page.locator('#provider').selectOption(sel)
  const local = async () => {
    await click('agent')
    await choose('local')
    await page.locator('#prompt').fill('move the head pivot')
  }
  await local()
  await click('confirm')
  assert.match(await page.locator('#dialogError').innerText(), /Approve/)
  assert.equal(await page.evaluate(() => window.mockCount), 0)
  const start = async () => {
    await page.locator('#consent').check()
    await click('confirm')
    await page.waitForFunction(() => !!window.completeMock)
    assert.equal(await page.locator('#consent').isChecked(), false)
  }
  const finish = async () => {
    await page.evaluate(() => {
      window.completeMock()
      delete window.completeMock
    })
    await page.waitForFunction(
      () => !document.querySelector('dialog [data-do="confirm"]')?.disabled,
    )
  }
  await start()
  await choose('demo')
  await finish()
  assert.equal(await title(), 'AI Agent', 'A stale local response must not replace offline recipes')
  assert.equal(await page.locator('#demo').isVisible(), true)
  await page.keyboard.press('Escape')
  await local()
  await start()
  await page.keyboard.press('Escape')
  await click('file')
  await click('properties')
  await finish()
  assert.equal(await title(), 'Project settings', 'Canceled results must not reopen the preview')
  await page.locator('#packName').fill('Offline QA fox')
  await click('confirm')
  const save = async () => {
    await click('file')
    const [download] = await Promise.all([page.waitForEvent('download'), click('save')])
    return JSON.parse(await readFile(await download.path(), 'utf8'))
  }
  const original = await save()
  assert.equal(original.title, 'Offline QA fox')
  await local()
  await start()
  await finish()
  assert.equal(await title(), 'Review edits')
  await page.keyboard.press('Escape')
  assert.deepEqual(await save(), original)
  await local()
  await start()
  await finish()
  await click('confirm')
  const changed = await save()
  assert.deepEqual(changed.entity.bones.find((b) => b.id === 'head').pivot, [1, 4, 2])
  await click('undo')
  assert.deepEqual(await save(), original)
  await click('redo')
  assert.deepEqual(await save(), changed)
  await page
    .locator('#upload')
    .setInputFiles({
      name: 'sample.nak',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(original)),
    })
  await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('Opened'))
  assert.deepEqual(await save(), original)
  assert.equal(await page.evaluate(() => window.mockCount), 4)
  console.log(
    'PASS offline UI: opt-in, source switch, cancel during request and review, apply/undo/redo, settings and exact file round trip',
  )
} finally {
  await browser.close()
}
