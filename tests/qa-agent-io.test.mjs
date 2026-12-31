import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blankProject, validate, parseProject, FACES, PROJECT_BYTES } from '../src/model.js'
import { png, zip, importAddon } from '../src/archive.js'
import { localRequest } from '../src/agent.js'

test('both fully face-painted assets reopen from .nak and embedded addon copy', () => {
  const p = blankProject()
  for (const a of [p.entity, p.item]) {
    a.enabled = true
    a.voxels = Array.from({ length: 4096 }, (_, i) => ({
      p: [i % 16, (i >> 4) % 16, i >> 8],
      c: '#aaaaff',
      b: 'root',
      f: Object.fromEntries(
        FACES.map((face) => [
          face,
          Array.from({ length: 16 }, (_, n) => (n % 2 ? '#ff0000' : '#00ff00')),
        ]),
      ),
    }))
  }
  const raw = JSON.stringify(validate(p))
  assert.ok(Buffer.byteLength(raw) > 8 * 1024 * 1024)
  assert.equal(JSON.stringify(parseProject(raw)), raw)
  const icon = png(1, 1, Uint8Array.of(255, 255, 255, 255), p)
  const archive = zip({ 'nak_rp.mcpack': zip({ 'pack_icon.png': icon }) })
  assert.equal(JSON.stringify(importAddon(archive)), raw)
  assert.throws(() => parseProject(' '.repeat(PROJECT_BYTES + 1)), /16 MiB/)
})

test('local provider observes cancellation without sending credentials or using the network', async () => {
  const input = {
    port: 1234,
    model: 'mock',
    prompt: 'tilt',
    a: blankProject().entity,
    bone: 'root',
    clip: 'idle',
    consent: true,
  }
  const controller = new AbortController()
  let seen = false
  const promise = localRequest({ ...input, signal: controller.signal }, async (_, options) => {
    assert.equal(options.credentials, 'omit')
    return await new Promise((_, reject) =>
      options.signal.addEventListener('abort', () => {
        seen = true
        reject(options.signal.reason)
      }),
    )
  })
  controller.abort()
  await assert.rejects(promise, { name: 'AbortError' })
  assert.ok(seen)
})
