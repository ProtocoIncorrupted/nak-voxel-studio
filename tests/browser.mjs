// Drive the compiled user-facing HTML. Set NAK_OPEN=file for file URL on
// machines that permit local file navigation, or NAK_OPEN=offline for setContent.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { serve } from '../scripts/serve.mjs'
import { unzipSync } from 'fflate'
import { importAddon } from '../src/archive.js'

const documentPath = resolve(process.env.NAK_HTML || 'build/Nak Voxel Studio.html'),
  html = await readFile(documentPath, 'utf8')
const mode = process.env.NAK_OPEN || 'http'
const path =
  process.env.CHROME_PATH ||
  [
    '/usr/bin/chromium',
    '/usr/bin/google-chrome',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ].find(existsSync)
const browser = await chromium.launch({
  executablePath: path,
  headless: true,
  channel: path ? undefined : 'chrome',
})
let server
const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, acceptDownloads: true })
page.setDefaultTimeout(8000)
const errors = [],
  unexpected = []
page.on('pageerror', (e) => {
  errors.push(e.message)
  console.error(e)
})
page.on('request', (r) => {
  if (
    !r.isNavigationRequest() &&
    !r.url().startsWith('http://127.0.0.1:1234/') &&
    !/^(blob:|data:)/.test(r.url())
  )
    unexpected.push(r.url())
})
const get = (action) => page.locator('[data-do="' + action + '"]').first()
const click = async (action) => get(action).click()
const field = (name) => page.locator('[data-field="' + name + '"]').first()
async function enter(name, value) {
  const input = field(name)
  await input.fill(String(value))
  await input.press('Enter')
}
async function menu(action) {
  await click('file')
  await click(action)
}
async function download(action) {
  const [d] = await Promise.all([page.waitForEvent('download'), action()])
  return { name: d.suggestedFilename(), buffer: await readFile(await d.path()) }
}
async function drag(locator, start, end) {
  const r = await locator.boundingBox()
  const pos = (frac) => [r.x + r.width * frac, r.y + r.height * 0.5]
  await page.mouse.move(...pos(start))
  await page.mouse.down()
  await page.mouse.move(...pos(end), { steps: 4 })
  await page.mouse.up()
}
const log = (text) => console.log('PASS ' + text)
try {
  if (mode === 'file') await page.goto(pathToFileURL(documentPath).href)
  else if (mode === 'offline') {
    await page.context().setOffline(true)
    await page.setContent(html)
  } else {
    server = await serve(documentPath)
    await page.goto('http://127.0.0.1:' + server.address().port + '/')
  }
  await page.waitForFunction(() => document.querySelector('#scene')?.width > 400)
  assert.match(await page.locator('#stats').innerText(), /0 voxels/)
  assert.equal(await page.locator('body').getAttribute('data-mode'), 'Model')
  await click('firstVoxel')
  assert.match(await page.locator('#stats').innerText(), /1 voxels?/)
  await menu('sample')
  assert.match(await page.locator('dialog').innerText(), /unsaved changes/i)
  await click('confirm')
  await click('undo')
  assert.match(await page.locator('#stats').innerText(), /1 voxels?/)
  assert.equal(await page.locator('#status [data-do=save]').count(), 1)
  await click('newModel')
  assert.match(await page.locator('dialog').innerText(), /unsaved changes/i)
  await page.keyboard.press('Escape')
  assert.match(await page.locator('#stats').innerText(), /1 voxels?/)
  await click('undo')
  await click('examples')
  await page.locator('#example').selectOption('item')
  await click('confirm')
  assert.match(await page.locator('.asset').innerText(), /Sunberry Pop/)
  await click('undo')
  await click('examples')
  await click('confirm')
  assert.match(await page.locator('#stats').innerText(), /2,091 voxels/)
  assert.equal(await page.locator('.marker').count(), 11)
  const countPixels = () =>
    page.locator('#scene').evaluate((c) => {
      const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
      let n = 0
      for (let i = 0; i < data.length; i += 4)
        if (data[i] > 180 && data[i + 1] < 160 && data[i + 2] < 100 && data[i + 3] === 255) n++
      return n
    })
  assert.ok((await countPixels()) > 3000)
  log('compiled ' + mode + ' entry, rendered model and three timeline channels')
  await click('play')
  await page.waitForFunction(() => parseFloat(document.querySelector('#clock').textContent) > 0.1)
  await click('play')
  await click('start')
  await drag(page.locator('.ruler'), 0.2, 0.375)
  assert.match(await page.locator('#clock').innerText(), /^0\.75/)
  await enter('rotation-1', 27)
  assert.equal(await field('rotation-1').inputValue(), '27')
  assert.equal(await page.locator('.marker').count(), 12)
  await drag(page.locator('[data-channel=rotation]'), 0.375, 0.425)
  assert.equal(await page.locator('[data-marker="rotation,0.85"]').count(), 1)
  await click('undo')
  assert.equal(await page.locator('[data-marker="rotation,0.75"]').count(), 1)
  await click('redo')
  await click('deleteKeys')
  assert.equal(await page.locator('.marker').count(), 11)
  await field('interpolation').selectOption('step')
  await enter('length', 4)
  assert.equal(await page.locator('[data-marker="rotation,4"]').count(), 1)
  await click('clip:walk')
  await click('bone:paw_fr')
  await click('addKeys')
  await click('clip:air')
  log('scrub, play/pause, insert, drag, undo/redo, delete, retime and switch entity clips')
  await click('mode:Model')
  await click('bone:head')
  await click('box')
  await click('confirm')
  await page.waitForSelector('dialog', { state: 'hidden' })
  assert.match(await page.locator('#stats').innerText(), /2,099/)
  await click('newBone')
  await page.locator('#boneName').fill('hat')
  await click('confirm')
  assert.ok(await get('bone:hat').isVisible())
  assert.equal(await field('parent').inputValue(), 'head')
  await enter('pivot-0', 1)
  await field('parent').selectOption('body')
  await click('eye:hat')
  await click('eye:hat')
  await click('mode:Animate')
  await enter('position-1', 2)
  await enter('rotation-2', 15)
  await enter('scale-0', 1.25)
  log('box modeling, group assignment, pivot, hierarchy, visibility and transforms')
  await click('mode:Paint')
  await click('swatch:#62bdff')
  const canvas = page.locator('#scene')
  const r = await canvas.boundingBox()
  await canvas.click({ position: { x: r.width * 0.42, y: r.height * 0.47 } })
  await click('pixel:0')
  assert.equal(await get('pixel:0').evaluate((el) => el.style.backgroundColor), 'rgb(98, 189, 255)')
  await click('swatch:#ff8841')
  await click('pixel:0')
  await click('undo')
  assert.ok(await get('pixel:0').isEnabled(), 'Undo keeps the chosen voxel face open')
  assert.equal(await get('pixel:0').evaluate((el) => el.style.backgroundColor), 'rgb(98, 189, 255)')
  await click('redo')
  assert.equal(await get('pixel:0').evaluate((el) => el.style.backgroundColor), 'rgb(255, 136, 65)')
  await click('swatch:#62bdff')
  await click('paintFace')
  const png = await download(() => click('texture'))
  assert.equal(png.buffer.subarray(1, 4).toString(), 'PNG')
  log('canvas picking, 4x4 brush, face fill and texture download')
  await click('mode:Behavior')
  await enter('health', 37)
  await click('assets')
  await click('asset:item')
  await enter('nutrition', 8)
  await click('clip:use')
  await click('bone:berry')
  await enter('rotation-1', 32)
  await click('agent')
  assert.equal(await page.locator('#provider').inputValue(), 'mcp')
  await page.locator('#provider').selectOption('demo')
  await click('confirm')
  await page.waitForSelector('#agentPreview')
  const before = await field('rotation-1').inputValue()
  await click('confirm')
  await click('undo')
  assert.equal(await field('rotation-1').inputValue(), before)
  log('behavior editing, held asset use keys and offline agent preview/apply/undo')
  if (mode === 'http') {
    let requests = 0
    await page.route('http://127.0.0.1:1234/v1/chat/completions', async (route) => {
      requests++
      assert.equal(route.request().headers().authorization, undefined)
      assert.equal(route.request().headers().cookie, undefined)
      await route.fulfill({
        json: {
          choices: [{ message: { content: '[{"op":"pivot","bone":"berry","value":[1,4,0]}]' } }],
        },
        headers: { 'Access-Control-Allow-Origin': '*' },
      })
    })
    await click('agent')
    await page.locator('#provider').selectOption('local')
    await page.locator('#prompt').fill('move berry pivot')
    await click('confirm')
    assert.equal(requests, 0)
    assert.match(await page.locator('#dialogError').innerText(), /Approve/)
    await page.locator('#consent').check()
    await click('confirm')
    await page.waitForSelector('#agentPreview')
    assert.equal(requests, 1)
    assert.equal(await field('pivot-1').inputValue(), '7')
    await click('confirm')
    assert.equal(await field('pivot-1').inputValue(), '4')
    await click('undo')
    assert.equal(await field('pivot-1').inputValue(), '7')
    log('consent and one intercepted mock API call, no actual server or account')
  }
  const saved = await download(() => menu('save')),
    p = JSON.parse(saved.buffer)
  assert.equal(p.item.settings.nutrition, 8)
  assert.equal(p.entity.settings.health, 37)
  assert.equal(p.entity.voxels.filter((v) => v.b === 'hat').length, 8)
  assert.ok(p.entity.voxels.some((v) => v.f))
  assert.ok(!saved.buffer.includes('move berry pivot'))
  await click('export')
  const addon = await download(() => click('confirm'))
  assert.match(addon.name, /\.mcaddon$/)
  const packs = unzipSync(addon.buffer)
  assert.equal(Object.keys(packs).length, 2)
  assert.deepEqual(importAddon(addon.buffer), p)
  if (process.env.NAK_TEST_EXPORT) await writeFile(process.env.NAK_TEST_EXPORT, addon.buffer)
  log('actual project and .mcaddon downloads, nested packs, exact snapshot match')
  await menu('new')
  await click('confirm')
  await page.waitForSelector('#empty b')
  await get('box').click()
  await click('confirm')
  assert.match(await page.locator('#stats').innerText(), /8 voxels/)
  // Face picking and axis manipulation on a known box.
  await click('tool:add')
  const viewport = await canvas.boundingBox()
  const center = { x: viewport.width / 2, y: viewport.height / 2 }
  await canvas.click({ position: center })
  assert.match(await page.locator('#stats').innerText(), /9 voxels/)
  await click('tool:erase')
  await canvas.click({ position: center })
  assert.match(await page.locator('#stats').innerText(), /8 voxels/)
  await click('tool:boxSelect')
  await drag(canvas, 0.05, 0.94)
  await click('selectAll')
  await click('newBone')
  await page.locator('#boneName').fill('chunk')
  await click('confirm')
  await click('mode:Animate')
  await click('tool:position')
  await page.waitForTimeout(180)
  const handle = await canvas.evaluate((c) => {
    const ctx = c.getContext('2d'),
      buf = ctx.getImageData(0, 0, c.width, c.height).data
    let hits = 0,
      u = 0,
      v = 0
    for (let j = 0; j < buf.length; j += 4)
      if (buf[j] === 255 && buf[j + 1] === 112 && buf[j + 2] === 138) {
        hits++
        u += (j / 4) % c.width
        v += Math.floor(j / 4 / c.width)
      }
    return hits
      ? { x: ((u / hits) * c.clientWidth) / c.width, y: ((v / hits) * c.clientHeight) / c.height }
      : null
  })
  assert.ok(handle, 'Expected a red X-axis handle')
  const box = await canvas.boundingBox()
  await page.mouse.move(box.x + handle.x + 10, box.y + handle.y + 2)
  await page.mouse.down()
  await page.mouse.move(box.x + handle.x + 50, box.y + handle.y + 9, { steps: 5 })
  await page.mouse.up()
  assert.ok(Number(await field('position-0').inputValue()) > 0, 'Gizmo created a position key')
  log('direct voxel add, erase and draggable transform gizmo')
  await menu('open')
  await page.locator('#upload').setInputFiles({ ...saved, mimeType: 'application/json' })
  await click('confirm')
  await page.waitForFunction(() => document.querySelector('#stats').textContent.includes('2,099'))
  await menu('glb')
  await page.locator('#upload').setInputFiles('samples/Mint Crystal.glb')
  await page.waitForSelector('#converted')
  assert.match(await page.locator('#result').innerText(), /454 voxels/)
  await click('confirm')
  assert.match(await page.locator('#stats').innerText(), /454 voxels/)
  await click('undo')
  await click('redo')
  assert.match(await page.locator('#stats').innerText(), /454 voxels/)
  await menu('open')
  await page.locator('#upload').setInputFiles({ ...addon, mimeType: 'application/octet-stream' })
  await click('confirm')
  await page.waitForFunction(() => document.querySelector('#stats').textContent.includes('2,099'))
  assert.equal(await get('bone:hat').count(), 1)
  log('new project, .nak open, GLB conversion with undo/redo, actual .mcaddon reopen')
  await menu('new')
  await click('confirm')
  await click('box')
  await field('size-0').fill('1')
  await field('size-1').fill('2')
  await field('size-2').fill('1')
  await click('confirm')
  const voxelSnapshot = async () =>
    JSON.parse((await download(() => menu('save'))).buffer.toString()).entity.voxels
  const initialCells = await voxelSnapshot()
  for (let i = 0; i < 4; i++) await click('turn:2')
  assert.deepEqual(await voxelSnapshot(), initialCells, 'Mixed-parity selection must not drift')
  await click('deleteCells')
  await click('undo')
  assert.ok(await get('clearSelection').isVisible(), 'Undo restores the selection for subsequent edits')
  assert.equal(await page.locator('.miniStats strong').innerText(), '2')
  log('four-turn grid stability, paint-face undo and restored group selection')
  for (const width of [1920, 1280, 1024, 768, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 800 })
    await page.waitForTimeout(120)
    const sceneRect = await canvas.boundingBox()
    assert.ok(sceneRect.width > 300 && sceneRect.height > 300)
    assert.ok(await get('export').isVisible())
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  }
  await click('left')
  assert.ok(await page.locator('#left').isVisible())
  assert.deepEqual(errors, [])
  assert.deepEqual(unexpected, [])
  log('five viewport widths, side drawer, no uncaught page errors or unexpected network requests')
} catch (e) {
  console.error(
    'At failure:',
    await page
      .locator('body')
      .innerText()
      .catch(() => ''),
  )
  throw e
} finally {
  await browser.close()
  server?.close()
}
