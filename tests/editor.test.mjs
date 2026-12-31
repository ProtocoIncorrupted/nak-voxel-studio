import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sampleProject } from '../src/sample.js'
import {
  blankProject,
  cellBox,
  coord,
  descendants,
  parseProject,
  validate,
  renameBone,
  putKey,
  sampleKeys,
  pose,
  setPixel,
} from '../src/model.js'
import { point, transforms, surface, projection, camera } from '../src/space.js'
import { voxelize } from '../src/glb.js'
import { crystal } from '../scripts/crystal.mjs'
import { recipe, plan, localRequest } from '../src/agent.js'

test('project round trip, rename and hierarchy references', () => {
  const s = sampleProject(),
    a = s.entity
  assert.deepEqual(parseProject(JSON.stringify(s)), s)
  renameBone(a, 'head', 'face')
  assert.ok(a.clips.idle.tracks.face)
  assert.ok(!a.voxels.some((v) => v.b === 'head'))
  assert.ok(descendants(a, 'face').has('ear_r'))
  validate(s)
  a.bones[1].parent = 'face'
  assert.throws(() => validate(s))
})
test('bounds, overlap and unsafe project data rejected', () => {
  assert.throws(() => parseProject('{"__proto__":{}}'))
  const s = blankProject(),
    a = s.entity
  assert.throws(() => cellBox(a, [0, 0, 0], [64, 64, 64], '#abcdef', 'root'))
  cellBox(a, [-1, 1, 1], [2, 3, 1], '#abcdef', 'root')
  assert.equal(a.voxels.length, 6)
  assert.equal(surface(a).length, 22)
  a.voxels[1].p = [-1, 1, 1]
  assert.throws(() => validate(s))
  a.voxels[1].p = [128, 1, 1]
  assert.throws(() => validate(s))
})
test('sample interpolation and child pivot in a moving hierarchy', () => {
  const s = blankProject(),
    a = s.entity,
    c = a.clips.idle
  a.bones.push({ id: 'child', parent: 'root', pivot: [1, 0, 0] })
  putKey(c, 'root', 'position', 0, [0, 0, 0])
  putKey(c, 'root', 'position', 1, [4, 0, 0])
  putKey(c, 'child', 'rotation', 0, [0, 0, 90])
  putKey(c, 'child', 'scale', 0, [2, 1, 1])
  putKey(c, 'child', 'scale', 0, [2, 1, 1])
  assert.equal(c.tracks.child.scale.length, 1)
  assert.deepEqual(pose(c, 'root', 0.25).position, [1, 0, 0])
  assert.equal(sampleKeys(c.tracks.root.position, 0.25, 'step')[0], 0)
  assert.equal(sampleKeys(c.tracks.root.position, 0.25, 'smooth')[0], 0.625)
  assert.deepEqual(point(transforms(a, c, 0.5).get('child'), [2, 0, 0]).map(Math.round), [3, 2, 0])
  assert.throws(() => putKey(c, 'root', 'scale', 0.5, [0, 1, 1]))
})
test('orthographic ground placement agrees with projected points', () => {
  const a = sampleProject().entity
  for (const yaw of [35, -42, 118]) {
    const cam = camera(a)
    cam.yaw = yaw
    const v = projection(cam, 600, 500, a)
    assert.deepEqual(v.floor(...v.transform([3.5, 0, -2.5])), [3, 0, -3])
  }
})
test('paint is face-local and retains the base voxel color', () => {
  const v = { c: '#abcdef' }
  setPixel(v, 'north', 7, '#ffffff')
  assert.equal(v.f.north[7], '#ffffff')
  assert.equal(v.f.north[6], v.c)
  assert.equal(v.f.west, undefined)
  setPixel(v, 'north', 7, v.c)
  assert.equal(v.f.north, undefined)
})
test('indexed GLB generates distinct colored, bounded cells', () => {
  const result = voxelize(crystal(), 16)
  assert.equal(result.triangles, 12)
  assert.equal(result.voxels.length, 454)
  assert.equal(new Set(result.voxels.map((v) => v.c)).size, 2)
  assert.equal(new Set(result.voxels.map((v) => coord(v.p))).size, 454)
  assert.equal(Math.max(...result.voxels.map((v) => v.p[1])), 15)
})
function mutate(change) {
  const source = crystal(),
    n = source.readUInt32LE(12)
  const doc = JSON.parse(source.subarray(20, 20 + n))
  change(doc)
  const text = JSON.stringify(doc),
    json = Buffer.from(text.padEnd(4 * Math.ceil(text.length / 4)))
  const bytes = Buffer.concat([source.subarray(0, 20), json, source.subarray(20 + n)])
  bytes.writeUInt32LE(bytes.length, 8)
  bytes.writeUInt32LE(json.length, 12)
  return bytes
}
test('GLB rejects size, cycles, off-buffer access, invalid indices, external resources and excess sampling', () => {
  for (const cb of [
    (d) => (d.nodes[0].children = [0]),
    (d) => (d.bufferViews[0].byteOffset = 1024),
    (d) => (d.buffers[0].uri = 'https://invalid.test'),
    (d) => (d.accessors[0].count = 1),
    (d) => (d.nodes[0].skin = 0),
    (d) => (d.meshes[0].primitives = Array(1000).fill(d.meshes[0].primitives[0])),
  ]) {
    assert.throws(() => voxelize(mutate(cb), 32))
  }
  assert.throws(() => voxelize(crystal(), 65))
  assert.throws(() => voxelize(new Uint8Array(13000000)))
  assert.throws(() => voxelize(crystal().subarray(1)))
})
test('agent preview is atomic, validates effects and enforces limits', () => {
  const p = sampleProject(),
    raw = JSON.stringify(p)
  const commands = recipe(p.entity, 'idle', 'head', 'tilt', '#112233')
  const result = plan(p, 'entity', commands)
  assert.equal(pose(result.next.entity.clips.idle, 'head', 1).rotation[1], 22)
  for (const cmd of [
    { op: 'execute', bone: 'root' },
    { op: 'box', origin: [0, 0, 0], size: [64, 64, 64], color: '#222222', bone: 'root' },
    { op: 'key', channel: 'scale', clip: 'idle', bone: 'root', value: [-1, 0, 1], time: 0 },
    { op: 'pivot', bone: 'missing', value: [1, 2, 3] },
  ]) {
    assert.throws(() => plan(p, 'entity', [...commands, cmd]))
  }
  assert.equal(JSON.stringify(p), raw)
})
test('local transport is opt-in, strips ambient credentials, refuses redirects and rejects bad responses', async () => {
  const p = sampleProject(),
    data = { port: 1234, model: 'mock', prompt: 'tilt', a: p.entity, clip: 'idle', bone: 'head' }
  let attempts = 0
  const mock = async (url, opts) => {
    attempts++
    assert.equal(url, 'http://127.0.0.1:1234/v1/chat/completions')
    assert.equal(opts.credentials, 'omit')
    assert.equal(opts.redirect, 'error')
    assert.equal(opts.referrerPolicy, 'no-referrer')
    assert.deepEqual(Object.keys(opts.headers), ['Content-Type'])
    assert.ok(!opts.body.includes('Ember Fox'))
    return Response.json({
      choices: [{ message: { content: '[{"op":"pivot","bone":"head","value":[1,2,3]}]' } }],
    })
  }
  await assert.rejects(localRequest(data, mock))
  assert.equal(attempts, 0)
  data.consent = true
  await assert.rejects(localRequest({ ...data, port: '1234@bad' }, mock))
  assert.equal(attempts, 0)
  const result = plan(p, 'entity', await localRequest(data, mock))
  assert.equal(attempts, 1)
  assert.deepEqual(result.next.entity.bones.find((b) => b.id === 'head').pivot, [1, 2, 3])
  await assert.rejects(localRequest(data, async () => new Response('x'.repeat(66000))))
  await assert.rejects(localRequest(data, async () => new Response('untrusted')))
})
