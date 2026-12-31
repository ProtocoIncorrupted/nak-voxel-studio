// Open the standalone file, offline, then exercise lens changes, layout hit targets and saving.
import { chromium } from 'playwright-core'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium' })
try {
  const page = await browser.newPage({ viewport: { width: 911, height: 512 }, acceptDownloads: true })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve(process.argv[2] || 'build/Nak Voxel Studio.html')).href)
  const b = (id) => page.locator('[data-do="' + id + '"]').first(),
    click = (id) => b(id).click()
  // Explicitly load the example so this test works with both blank and demo startup.
  await click('file')
  await click('sample')
  await click('confirm')
  const snapshot = async () => {
    await click('file')
    const [dl] = await Promise.all([page.waitForEvent('download'), click('save')])
    return readFile(await dl.path(), 'utf8')
  }
  const before = await snapshot()
  for (const [width, height] of [
    [911, 512],
    [390, 576],
  ]) {
    await page.setViewportSize({ width, height })
    await click('mode:Animate')
    for (const id of ['camera', 'grid', 'zoomIn', 'zoomOut', 'fit', 'addKeys', 'deleteKeys']) {
      assert.ok(
        await b(id).evaluate((b) => {
          const r = b.getBoundingClientRect(),
            x = r.x + r.width / 2,
            y = r.y + r.height / 2
          return (
            r.width > 0 &&
            r.height > 0 &&
            r.top >= 0 &&
            r.bottom <= innerHeight &&
            r.left >= 0 &&
            r.right <= innerWidth &&
            b.contains(document.elementFromPoint(x, y))
          )
        }),
        width + ' unreachable ' + id,
      )
    }
    await click('camera')
    await click('lens')
    await click('fov:75')
    assert.match(await b('camera').innerText(), /75°/)
    await click('camera')
    await click('view:front')
    assert.match(await b('camera').innerText(), /Front/)
    await click('camera')
    await click('lens')
    await click('fov:reset')
    assert.match(await b('camera').innerText(), /45°/)
    assert.ok(await b('camera').evaluate((el) => el === document.activeElement))
  }
  assert.equal(await snapshot(), before, 'camera changes leaked into the project')
  assert.deepEqual(errors, [])
  console.log(
    'PASS actual offline standalone: FOV, reset, axis views, keyboard focus, unchanged project download, compact control hits at both requested sizes',
  )
} finally {
  await browser.close()
}
