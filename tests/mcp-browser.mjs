// Real stdio subprocess + loopback + compiled Studio; no LLM/API or external service.
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
const bridge = spawn(process.execPath, ['scripts/nak-mcp.mjs'], {
  env: { ...process.env, NAK_MCP_PORT: '0' },
  stdio: ['pipe', 'pipe', 'inherit'],
})
const lines = createInterface({ input: bridge.stdout })[Symbol.asyncIterator]()
let id = 0,
  browser
const write = (o) => bridge.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n')
async function rpc(method, params = {}) {
  write({ id: ++id, method, params })
  const { value } = await lines.next()
  const msg = JSON.parse(value)
  assert.equal(msg.id, id)
  return msg
}
async function call(name, args = {}) {
  const r = await rpc('tools/call', { name, arguments: args })
  assert.ok(r.result)
  return { ...r.result, data: JSON.parse(r.result.content[0].text) }
}
async function until(fn, seconds = 8) {
  const end = Date.now() + seconds * 1000
  while (Date.now() < end) {
    const value = await fn()
    if (value) return value
    await delay(80)
  }
  throw Error('Timed out waiting for editor bridge')
}
const close = () => bridge.stdin.end()
const timeout = setTimeout(() => {
  bridge.kill()
  process.exitCode = 1
  console.error('MCP browser test timed out')
  browser?.close()
}, 45000)
try {
  assert.equal((await rpc('tools/list')).error.code, -32600)
  const init = (
    await rpc('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'nak-integration-test', version: '1' },
    })
  ).result
  assert.equal(init.protocolVersion, '2025-06-18')
  assert.ok(init.capabilities.tools)
  const origin = init.instructions.match(/http:\/\/127\.0\.0\.1:\d+/)[0]
  write({ method: 'notifications/initialized' })
  assert.deepEqual(
    (await rpc('tools/list')).result.tools.map((x) => x.name),
    ['nak_get_context', 'nak_propose_edits'],
  )
  assert.equal((await call('nak_get_context')).isError, true)
  const unsafe = await fetch(origin + '/ui/connect', {
    method: 'POST',
    headers: {
      origin: 'https://example.invalid',
      'content-type': 'application/json',
      'x-nak-ui': '1',
    },
    body: '{}',
  })
  assert.equal(unsafe.status, 403)
  const anonymous = await fetch(origin + '/ui/sync', {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json', 'x-nak-ui': '1' },
    body: '{}',
  })
  assert.equal(anonymous.status, 403)
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
    headless: true,
  })
  const page = await browser.newPage(),
    errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(5000)
  await page.goto(origin + '/studio')
  const click = (id) =>
    page
      .locator('[data-do="' + id + '"]')
      .first()
      .click()
  await click('agent')
  assert.equal(await page.locator('#provider').inputValue(), 'mcp')
  await page.locator('#mcpPane summary').click()
  await page.locator('#mcpShell').selectOption('ps')
  assert.match(await page.locator('#mcpCommand').inputValue(), /^codex mcp add nak-voxel -- node /)
  await page.locator('#mcpClient').selectOption('claude')
  assert.match(
    await page.locator('#mcpCommand').inputValue(),
    /^claude mcp add --scope local --transport stdio /,
  )
  await page.locator('#mcpPair').click()
  const before = await until(async () => {
    const r = await call('nak_get_context')
    return !r.isError && r.data
  })
  assert.ok(before.project.title)
  const bone = before.selectedBone
  const pivot = before.asset.bones.find((b) => b.id === bone).pivot
  const value = [pivot[0] === 7 ? 8 : 7, 3, 2]
  const commands = [{ op: 'pivot', bone, value }],
    proposal = { revision: before.revision, commands }
  assert.ok(
    (await call('nak_propose_edits', { ...proposal, commands: [{ op: 'shell', bone }] })).isError,
  )
  assert.ok((await call('nak_propose_edits', { ...proposal, revision: 'bad' })).isError)
  assert.equal((await call('nak_propose_edits', proposal)).data.applied, false)
  assert.ok((await call('nak_propose_edits', proposal)).isError)
  await page.locator('#mcpReview').click()
  assert.equal(await page.locator('#dialogTitle').innerText(), 'Review edits')
  assert.deepEqual(
    (await call('nak_get_context')).data.asset.bones.find((b) => b.id === bone).pivot,
    pivot,
  )
  await click('confirm')
  assert.equal(
    await until(async () => {
      const c = (await call('nak_get_context')).data
      return (
        c.lastProposal === 'Applied by user' &&
        JSON.stringify(c.asset.bones.find((b) => b.id === bone).pivot) === JSON.stringify(value)
      )
    }),
    true,
  )
  await click('undo')
  await until(
    async () =>
      JSON.stringify(
        (await call('nak_get_context')).data.asset.bones.find((b) => b.id === bone).pivot,
      ) === JSON.stringify(pivot),
  )
  const again = (await call('nak_get_context')).data
  assert.equal(
    (await call('nak_propose_edits', { ...proposal, revision: again.revision })).data.applied,
    false,
  )
  await click('redo') // edit while a queued proposal is in transit or pending
  await click('agent')
  await until(async () => {
    if (await page.locator('#mcpReview').isVisible()) await page.locator('#mcpReview').click()
    return /Rejected/.test((await call('nak_get_context')).data.lastProposal || '')
  })
  await page.locator('#mcpPair').click()
  await until(async () => (await call('nak_get_context')).isError)
  assert.deepEqual(errors, [])
  console.log(
    'PASS real MCP init/list/call, two setup commands, explicit pairing, origin/token denial, schema and stale rejection, review-before-apply, undo, revocation.',
  )
} finally {
  clearTimeout(timeout)
  await browser?.close()
  const exit = once(bridge, 'exit')
  close()
  await exit
}
