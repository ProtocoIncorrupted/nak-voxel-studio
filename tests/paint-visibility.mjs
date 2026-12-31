// Offline standalone regression. The hidden middle cell is the only bridge
// between the near and far visible islands; its painted face must also survive.
import { chromium } from 'playwright-core'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { camera, projection } from '../src/space.js'
const p = JSON.parse(await readFile('samples/Ember Grove.nak', 'utf8'))
p.title = 'Paint visibility test'
const ink = '#62bdff',
  old = '#ee4422'
const cells = (p.entity.voxels = ['body', 'body', 'ear_l', 'body'].map((b, x) => ({
  b,
  p: [x, 0, 0],
  c: old,
})))
cells[2].f = { up: Array(16).fill('#abcdef') }
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium' })
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve(process.argv[2] || 'build/Nak Voxel Studio.html')).href)
  const act = (s) => page.locator('[data-do="' + s + '"]').first()
  await page
    .locator('#upload')
    .setInputFiles({
      name: 'visibility.nak',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(p)),
    })
  await page.waitForFunction((t) => document.title.startsWith(t), p.title)
  await act('mode:Paint').click()
  const scene = page.locator('#scene')
  const { width, height } = await scene.boundingBox()
  const [x, y] = projection(camera(p.entity), width, height, p.entity).transform([0.5, 0.5, 0])
  const pick = () => scene.click({ position: { x, y }, modifiers: ['Alt'] })
  await pick()
  assert.match(await page.locator('.faceTarget').innerText(), /Body.*\(0, 0, 0\)/)
  const field = page.locator('[data-field=face]')
  await field.focus()
  const initial = await field.inputValue()
  await field.press(initial === 'east' ? 'ArrowDown' : 'ArrowUp')
  assert.notEqual(await field.inputValue(), initial)
  const focusKept = await field.evaluate((el) => el === document.activeElement)
  const results = []
  for (const hiddenBone of ['ear_l', 'head', null]) {
    if (hiddenBone) await act('eye:' + hiddenBone).click()
    await act('swatch:' + ink).click()
    await act('tool:fill').click()
    await scene.click({ position: { x, y } })
    const save = page.waitForEvent('download')
    await page.keyboard.press('Control+s')
    const saved = JSON.parse(await readFile(await (await save).path(), 'utf8'))
    const vox = saved.entity.voxels
    results.push({ hiddenBone, colors: vox.map((v) => v.c), paintedFace: vox[2].f?.up?.[3] })
    await act('undo').click()
    if (hiddenBone) await act('allEyes').click()
  }
  assert.deepEqual(
    { focusKept, results, errors },
    {
      focusKept: true,
      results: ['ear_l', 'head', null].map((hiddenBone) => ({
        hiddenBone,
        colors: hiddenBone ? [ink, ink, old, old] : Array(4).fill(ink),
        paintedFace: hiddenBone ? '#abcdef' : undefined,
      })),
      errors: [],
    },
  )
  console.log(
    'PASS: keyboard face selector, direct and inherited hidden fill barriers, visible connected fill, preserved face detail and undo',
  )
} finally {
  await browser.close()
}
