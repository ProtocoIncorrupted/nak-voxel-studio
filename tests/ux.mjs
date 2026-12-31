// Exercise the compiled, self-contained editor with network access disabled.
import { chromium } from 'playwright-core'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium' })
const page = await browser.newPage({ hasTouch: true, viewport: { width: 1366, height: 768 } })
await page.context().setOffline(true)
page.setDefaultTimeout(3500)
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('download', () => errors.push('Unexpected download'))
const find = (selector) => page.locator(selector).first()
const button = (name) => find('[data-do="' + name + '"]')
const key = (k) => page.keyboard.press(k)
const focused = (el) => el.evaluate((b) => b === document.activeElement)
const check = (ok, msg) => {
  if (!ok) errors.push(msg)
}
const resize = async (width, height) => {
  await page.setViewportSize({ width, height })
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  )
}
const reachable = (el) =>
  el.evaluate((b) => {
    const { left, top, bottom, right, width, height } = b.getBoundingClientRect()
    return (
      width > 0 &&
      height > 0 &&
      top >= 0 &&
      bottom <= innerHeight &&
      left >= 0 &&
      right <= innerWidth &&
      b.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2))
    )
  })
try {
  await page.setContent(await readFile('build/Nak Voxel Studio.html', 'utf8'))
  for (const [w, h] of [[320, 240], [390, 844], [720, 600], [940, 540], [1366, 768]]) {
    await resize(w, h)
    for (const id of ['newModel', 'file', 'firstVoxel', 'examples', 'mode:Model', 'export'])
      check(await reachable(button(id)), 'onboarding control clipped: ' + id + ' at ' + w)
  }
  await button('examples').click()
  await button('confirm').click()
  await page.waitForSelector('.marker')
  await button('tool:rotation').click()
  await button('file').press('Enter')
  check(await focused(button('new')), 'menu entry')
  await key('ArrowDown')
  check(await focused(button('open')), 'menu navigation')
  await key('Home')
  await key('Escape')
  check(await focused(button('file')), 'menu focus return')
  check(
    (await find('#tools .chosen').getAttribute('data-do')) === 'tool:rotation',
    'dismissal reset tool',
  )
  await button('file').click()
  await button('new').press('Enter')
  check(await focused(find('#packName')), 'pack name focus')
  check((await page.getByRole('dialog', { name: 'New model' }).count()) === 1, 'dialog name')
  await key('Escape')
  await find('dialog').waitFor({ state: 'hidden' })
  check(await focused(button('file')), 'dialog focus return')
  await button('export').click()
  await find('#inc-entity').press('Enter')
  check(await find('dialog').isVisible(), 'checkbox submitted')
  if (await find('dialog').isVisible()) await key('Escape')
  await resize(640, 360)
  await button('agent').click()
  await find('#provider').selectOption('local')
  check(await reachable(button('confirm')), 'pinned agent actions')
  await find('#consent').press('Enter')
  check(!(await find('#dialogError').textContent()), 'consent submitted')
  await key('Escape')
  for (const [w, h] of [
    [455, 256],
    [320, 240],
  ]) {
    await resize(w, h)
    await button('file').click()
    check(await reachable(button('new')), 'menu clipped ' + w)
    await key('Escape')
  }
  await resize(1366, 768)
  const marker = find('[data-marker="rotation,0.5"]')
  const clock = async () => parseFloat(await find('#clock').textContent())
  await marker.press('Enter')
  check((await clock()) === 0.5, 'marker seek')
  await marker.press('ArrowRight')
  check(await focused(find('[data-marker="rotation,0.55"]')), 'frame nudge')
  await button('undo').click()
  await button('start').click()
  await button('next').press('Space')
  check((await clock()) === 0.5, 'next key space')
  await button('start').click()
  const r = await find('#tracks').boundingBox(),
    m = await marker.boundingBox()
  await page.mouse.move(m.x + m.width / 2, m.y + m.height / 2)
  await page.mouse.down()
  await page.mouse.move(r.x + r.width * 0.375, m.y + m.height / 2, { steps: 3 })
  check(
    (await clock()) === 0.75 && (await find('[data-field="rotation-1"]').inputValue()) === '-10',
    'preview pose',
  )
  check(await marker.evaluate((b) => b.classList.contains('here')), 'drag highlight')
  await page.mouse.up()
  await button('undo').click()
  const duration = find('[data-field=length]')
  await duration.fill('1.55')
  await duration.press('Enter')
  check((await page.locator('.ruler em').last().textContent()) === '1.55s', 'tick precision')
  await button('undo').click()
  await button('mode:Paint').click()
  const swatch = button('swatch:#62bdff')
  await swatch.press('Enter')
  check(await focused(swatch), 'swatch focus')
  const canvas = find('#scene'),
    c = await canvas.boundingBox()
  const point = { x: c.width * 0.42, y: c.height * 0.47 }
  await page.mouse.move(c.x + c.width * 0.14, c.y + point.y)
  await page.mouse.down()
  await page.mouse.move(c.x + point.x, c.y + point.y, { steps: 8 })
  await page.mouse.up()
  check(!(await find('#status [data-do=save]').count()), 'empty drag painted')
  await button('fit').click()
  await canvas.click({ position: point, modifiers: ['Alt'] })
  const pixel = button('pixel:0')
  await swatch.click()
  await pixel.press('Enter')
  check(await focused(pixel), 'pixel focus')
  const picked = await find('.treeRow.selected').getAttribute('data-bone')
  await button('eye:' + picked).click()
  check(await pixel.isDisabled(), 'hidden face active')
  await button('allEyes').click()
  await canvas.click({ position: point, modifiers: ['Alt'] })
  await button('eye:root').click()
  check(await pixel.isDisabled(), 'hidden ancestor face active')
  await button('allEyes').click()
  for (const [w, h] of [
    [1280, 720],
    [1366, 768],
    [911, 512],
    [390, 576],
  ]) {
    await resize(w, h)
    for (const mode of ['Animate', 'Model', 'Paint', 'Behavior']) {
      await button('mode:' + mode).tap()
      for (const id of [
        'camera',
        'grid',
        'zoomIn',
        'zoomOut',
        'fit',
        ...(mode === 'Animate' ? ['deleteKeys', 'addKeys'] : []),
      ]) {
        check(await reachable(button(id)), w + ' ' + mode + ' ' + id)
      }
    }
  }
  assert.deepEqual(errors, [])
  console.log('PASS standalone focus, gestures, timeline preview and responsive controls')
} finally {
  console.log(errors.join(', '))
  await browser.close()
}
