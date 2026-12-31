import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { unzipSync, strFromU8, unzlibSync } from 'fflate'
import { sampleProject } from '../src/sample.js'
import { setPixel, blankProject, cellBox, coord } from '../src/model.js'
import { exportAddon, geometry, cuboids, animations } from '../src/bedrock.js'
import { importAddon, zip } from '../src/archive.js'

function extract(bytes) {
  const packs = unzipSync(bytes)
  const bp = unzipSync(packs['nak_grove_bp.mcpack']),
    rp = unzipSync(packs['nak_grove_rp.mcpack'])
  for (const files of [bp, rp])
    for (const [name, data] of Object.entries(files)) {
      if (name.endsWith('.json')) files[name] = JSON.parse(strFromU8(data))
      if (name.endsWith('.png')) assert.equal(data[0], 137)
    }
  return { bp, rp }
}
test('nested packs have matching dependencies and unique module and header UUIDs across exports', () => {
  const p = sampleProject(),
    ids = new Set()
  for (let i = 0; i < 2; i++) {
    const { bp, rp } = extract(exportAddon(p))
    const b = bp['manifest.json'],
      r = rp['manifest.json']
    assert.deepEqual(b.dependencies, [{ uuid: r.header.uuid, version: r.header.version }])
    assert.deepEqual(r.dependencies, [{ uuid: b.header.uuid, version: b.header.version }])
    assert.equal(r.header.pack_scope, 'world')
    assert.equal(b.modules[0].type, 'data')
    assert.equal(r.modules[0].type, 'resources')
    for (const item of [b.header, r.header, b.modules[0], r.modules[0]]) {
      assert.match(item.uuid, /^[a-f0-9-]{36}$/)
      ids.add(item.uuid)
    }
  }
  assert.equal(ids.size, 8)
})
test('both sample assets resolve render, geometry, texture, animation, controller, behavior and display references', () => {
  const { rp, bp } = extract(readFileSync('samples/Ember Grove.mcaddon'))
  const p = sampleProject()
  for (const kind of ['entity', 'item']) {
    const held = kind === 'item',
      key = 'nak_grove_' + p[kind].id
    const desc = held
      ? rp['attachables/' + key + '.json']['minecraft:attachable'].description
      : rp['entity/' + key + '.entity.json']['minecraft:client_entity'].description
    const server = held
      ? bp['items/' + key + '.json']['minecraft:item']
      : bp['entities/' + key + '.json']['minecraft:entity']
    assert.equal(server.description.identifier, desc.identifier)
    assert.ok(strFromU8(rp['texts/en_US.lang']).includes(desc.identifier + '.name='))
    assert.ok(rp[desc.textures.default + '.png'])
    const geo = rp['models/entity/' + key + '.geo.json']['minecraft:geometry'][0]
    assert.equal(desc.geometry.default, geo.description.identifier)
    assert.ok(rp['render_controllers/' + key + '.json'].render_controllers[desc.render_controllers[0]])
    const anim = rp['animations/' + key + '.animation.json'].animations
    const controller =
      rp['animation_controllers/' + key + '.json'].animation_controllers[desc.animations.motion]
    assert.equal(controller.initial_state, 'idle')
    const states = controller.states
    for (const state of Object.values(states)) {
      for (const t of state.transitions) assert.ok(states[Object.keys(t)[0]])
      for (const name of state.animations) assert.ok(anim[desc.animations[name]])
    }
    for (const clip of Object.values(anim))
      for (const bone of Object.keys(clip.bones)) assert.ok(geo.bones.some((b) => b.name === bone))
    assert.ok(desc.scripts.animate.includes('motion'))
    if (held) {
      assert.equal(geo.bones[0].binding, 'q.item_slot_to_bone_name(context.item_slot)')
      assert.ok(desc.item[desc.identifier])
      assert.ok(server.components['minecraft:food'])
      assert.equal(states.idle.transitions[0].use, 'query.is_using_item')
      const icon = server.components['minecraft:icon'].textures.default
      assert.ok(rp[rp['textures/item_texture.json'].texture_data[icon].textures + '.png'])
    } else {
      assert.ok(desc.spawn_egg.base_color)
      assert.ok(server.description.is_spawnable && server.description.is_summonable)
      assert.equal(states.idle.transitions[0].air, '!query.is_on_ground')
    }
  }
})
test('reopening Studio exports preserves rig, settings, timelines and pixels, omits excluded assets', () => {
  const p = sampleProject()
  setPixel(p.entity.voxels[100], 'west', 1, '#abcdef')
  assert.deepEqual(importAddon(exportAddon(p)), p)
  p.item.enabled = false
  const bytes = exportAddon(p),
    restored = importAddon(bytes)
  assert.equal(restored.item.voxels.length, 0)
  assert.ok(!Object.keys(extract(bytes).rp).some((s) => s.includes('sunberry')))
  p.entity.enabled = false
  assert.throws(() => exportAddon(p))
  assert.throws(() => exportAddon(blankProject()))
})
test('cuboids reconstruct all cells with original color and parent', () => {
  const a = sampleProject().entity,
    boxes = cuboids(a),
    lookup = new Map(a.voxels.map((v) => [coord(v.p), v]))
  assert.ok(boxes.length < 200)
  for (const { v, size } of boxes) {
    const p = blankProject()
    cellBox(p.entity, v.p, size, v.c, v.b)
    for (const cell of p.entity.voxels) {
      const id = coord(cell.p)
      assert.deepEqual(lookup.get(id), cell)
      lookup.delete(id)
    }
  }
  assert.equal(lookup.size, 0)
})
test('PNG atlas stores painted pixels at the UV assigned to the intended face', () => {
  const a = blankProject().entity
  cellBox(a, [0, 0, 0], [2, 1, 1], '#ffffff', 'root')
  setPixel(a.voxels[0], 'north', 6, '#123456')
  const { geo, texture } = geometry(a, 'test')
  const g = geo['minecraft:geometry'][0],
    cubes = g.bones[0].cubes
  assert.equal(cubes.length, 2)
  const [u, v] = cubes[0].uv.north.uv
  const compressed = Buffer.from(texture),
    raw = unzlibSync(compressed.subarray(41, 41 + compressed.readUInt32BE(33)))
  const i = (1 + 4 * g.description.texture_width) * (v + 1) + 1 + 4 * (u + 2)
  assert.deepEqual([...raw.subarray(i, i + 4)], [18, 52, 86, 255])
})
test('step exports pre/post pairs, smooth exports sampled positions', () => {
  const a = sampleProject().entity
  a.clips.idle.interpolation = 'step'
  const keys = () =>
    animations(a, 'test', false).animations.animations['animation.test.idle'].bones.head.rotation
  assert.deepEqual(keys()['0.50'], { pre: [0, 0, 0], post: [4, -10, -5] })
  a.clips.idle.interpolation = 'smooth'
  assert.deepEqual(keys()['0.25'], [2, -5, -2.5])
})
test('unsupported, truncated and damaged archives are rejected', () => {
  const data = exportAddon(sampleProject())
  assert.throws(() => importAddon(data.slice(0, -3)))
  assert.throws(() => importAddon(zip({ 'other.txt': new Uint8Array() })))
  data[125] ^= 128
  assert.throws(() => importAddon(data))
})

test('held-only exports can be decorative, with no server eating action or hidden entity', () => {
  const p = sampleProject()
  p.entity.enabled = false
  p.item.settings.food = false
  const bytes = exportAddon(p)
  const { bp, rp } = extract(bytes)
  assert.equal(
    Object.keys(bp).some((path) => path.startsWith('entities/')),
    false,
  )
  assert.equal(
    Object.keys(rp).some((path) => path.startsWith('entity/')),
    false,
  )
  const item = bp['items/nak_grove_sunberry_pop.json']['minecraft:item']
  assert.ok(!item.components['minecraft:food'] && !item.components['minecraft:use_modifiers'])
  assert.deepEqual(importAddon(bytes).item, p.item)
})
