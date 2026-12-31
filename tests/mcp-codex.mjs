// Optional offline compatibility check. No changes to the user's real Codex config.
// Requires a local Codex CLI with app-server mcpServerStatus/list support.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
const home = await mkdtemp(join(tmpdir(), 'nak-codex-check-')),
  env = { ...process.env, CODEX_HOME: home }
let p
try {
  execFileSync(
    'codex',
    [
      'mcp',
      'add',
      'nak-voxel',
      '--env',
      'NAK_MCP_PORT=0',
      '--',
      process.execPath,
      resolve('scripts/nak-mcp.mjs'),
    ],
    { env, stdio: 'ignore' },
  )
  p = spawn('codex', ['app-server', '--listen', 'stdio://'], {
    env,
    stdio: ['pipe', 'pipe', 'ignore'],
  })
  const events = createInterface({ input: p.stdout })[Symbol.asyncIterator]()
  const send = (obj) => p.stdin.write(JSON.stringify(obj) + '\n')
  const receive = async (id) => {
    for (;;) {
      const line = await events.next()
      if (line.done) throw Error('Codex closed')
      const m = JSON.parse(line.value)
      if (m.id === id) {
        if (m.error) throw Error(m.error.message)
        return m.result
      }
    }
  }
  const timeout = setTimeout(() => p.kill(), 25000)
  try {
    send({
      id: 1,
      method: 'initialize',
      params: {
        clientInfo: { name: 'nak-isolated-check', version: '1' },
        capabilities: { experimentalApi: true },
      },
    })
    await receive(1)
    send({ method: 'initialized' })
    send({ id: 2, method: 'mcpServerStatus/list', params: { limit: 20 } })
    const m = (await receive(2)).data.find((s) => s.name === 'nak-voxel')
    assert.equal(m.serverInfo.name, 'nak-voxel-studio')
    assert.deepEqual(Object.keys(m.tools).sort(), ['nak_get_context', 'nak_propose_edits'])
    console.log(
      'PASS actual Codex app-server discovered Nak server and both MCP tools; no inference or account needed.',
    )
  } finally {
    clearTimeout(timeout)
  }
} finally {
  if (p && p.exitCode === null) {
    const exited = new Promise((ok) => p.once('exit', ok))
    p.kill()
    await exited
  }
  await rm(home, { recursive: true, force: true })
}
