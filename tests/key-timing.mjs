// Exercise the compiled standalone editor. Keys in this fixture are closer
// together on screen than the diamonds are wide.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { sampleProject } from '../src/sample.js'

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium' })
try {
  const page = await browser.newPage({ viewport: { width: 1152, height: 720 } })
  await page.context().setOffline(true)
  page.setDefaultTimeout(4500)
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  const button = (id) => page.locator('[data-do="' + id + '"]').first()
  const marker = (t) => page.locator('[data-marker="rotation,' + t + '"]')
  const find = (s) => page.locator(s)
  const clock = async () => parseFloat(await find('#clock').textContent())
  const p = sampleProject(),
    c = p.entity.clips.idle
  c.length = 20
  c.tracks.head.rotation = Array.from({ length: 8 }, (_, i) => ({
    t: (200 + i) / 20,
    v: [i + 30, 0, 0],
  }))
  await page.setContent(await readFile('build/Nak Voxel Studio.html', 'utf8'))
  await find('#upload').setInputFiles({
    name: 'dense.nak',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(p)),
  })
  await marker(10.15).waitFor()
  const box = await marker(10.15).boundingBox(),
    next = await marker(10.2).boundingBox()
  assert.ok(next.x - box.x < box.width, 'fixture must overlap')
  const choose = async () => {
    await button('keyTiming').click()
    await find('#timingKey').selectOption({ label: 'Rotation · 10.15 s · frame 203' })
    assert.equal(await find('#timingFrame').inputValue(), '203')
  }
  await choose()
  await button('confirm').click()
  assert.equal(await clock(), 10.15)
  assert.equal(await find('[data-field="rotation-0"]').inputValue(), '33')
  assert.equal(await marker(10.15).evaluate((m) => document.activeElement === m), true)
  await choose()
  for (const invalid of ['206', '-1', '401', '5.5', '']) {
    await find('#timingFrame').fill(invalid)
    await button('confirm').click()
    assert.match(
      await find('#dialogError').textContent(),
      invalid === '206' ? /already exists/ : /whole frame/,
    )
    assert.equal(await marker(10.15).count(), 1)
  }
  await find('#timingFrame').fill('212')
  await page.keyboard.press('Escape')
  assert.equal(await marker(10.6).count(), 0)
  assert.equal(await clock(), 10.15)
  await choose()
  await find('#timingFrame').fill('212')
  await button('confirm').click()
  assert.equal(await clock(), 10.6)
  assert.equal(await marker(10.15).count(), 0)
  assert.equal(await marker(10.6).evaluate((m) => document.activeElement === m), true)
  assert.equal(await find('[data-field="rotation-0"]').inputValue(), '33')
  await button('undo').click()
  assert.equal(await marker(10.15).count(), 1)
  assert.equal(await marker(10.6).count(), 0)
  await button('redo').click()
  assert.equal(await marker(10.15).count(), 0)
  assert.equal(await marker(10.6).count(), 1)
  assert.deepEqual(errors, [])
  console.log('PASS dense key picker, seek, collision/invalid frame guard, cancel, move, focus, undo/redo')
} finally {
  await browser.close()
}
