// Check the built, offline editor. No mocked DOM and no external services.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
})
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  await page.context().setOffline(true)
  await page.setContent(await readFile('build/Nak Voxel Studio.html', 'utf8'))
  page.setDefaultTimeout(4000)
  const button = (action) => page.locator('[data-do="' + action + '"]').first()
  const ensureFocus = (selector) =>
    page.waitForFunction((s) => document.activeElement.matches(s), selector)

  await button('file').click()
  assert.equal(await page.locator('#popup').isVisible(), true)
  await button('file').click()
  assert.equal(await page.locator('#popup').isVisible(), false, 're-click must dismiss')
  await ensureFocus('#file')

  await button('export').click()
  await ensureFocus('#inc-entity')
  await page.keyboard.press('Enter')
  assert.equal(await page.getByRole('dialog', { name: 'Export to Minecraft' }).isVisible(), true)
  await page.keyboard.press('Escape')
  await ensureFocus('[data-do="export"]')

  await button('help').click()
  await ensureFocus('#dialogTitle')
  await page.keyboard.press('Tab')
  await ensureFocus('dialog [data-do="close"]')
  await page.keyboard.press('Escape')
  await ensureFocus('[data-do="help"]')

  await page.locator('#left [data-do="newBone"]').click()
  await ensureFocus('#boneName')
  await page.locator('#boneName').fill('continuity')
  await page.keyboard.press('Enter')
  await ensureFocus('#left [data-do="newBone"]')
  assert.equal(await page.locator('[data-bone="continuity"]').count(), 1)
  console.log('PASS: disclosure toggle, export focus, help reading order, focus after bone creation')
} finally {
  await browser.close()
}
