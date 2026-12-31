import test from 'node:test'
import assert from 'node:assert/strict'
import { blankProject, cellBox, putKey } from '../src/model.js'
import { geometry } from '../src/bedrock.js'
import { point, transforms } from '../src/space.js'

test('visibility encloses a creature moving eight blocks away from its resting geometry', () => {
  const a = blankProject().entity
  cellBox(a, [0, 0, 0], [1, 1, 1], '#ff0000', 'root')
  putKey(a.clips.idle, 'root', 'position', 1, [128, 0, 0])
  const d = geometry(a, 'moving').geo['minecraft:geometry'][0].description
  assert.ok(d.visible_bounds_width * 8 >= 129)
})

test('nested parent motion, scale and intermediate rotations remain inside exported bounds', () => {
  const a = blankProject().entity
  a.bones.push({ id: 'arm', parent: 'root', pivot: [0, 5, 0] })
  cellBox(a, [60, 5, 0], [4, 2, 2], '#ff0000', 'arm')
  const clip = a.clips.walk
  for (const [t, val] of [[0, 0], [1, 180]]) {
    putKey(clip, 'arm', 'rotation', t, [0, 0, val])
    putKey(clip, 'root', 'scale', t, [2, 2, 2])
    putKey(clip, 'root', 'position', t, [0, 40, 0])
  }
  const {visible_bounds_width: w, visible_bounds_height: h} =
    geometry(a, 'nested').geo['minecraft:geometry'][0].description
  for (let i = 0; i <= 100; i++) {
    const m = transforms(a, clip, i / 100).get('arm')
    for (const x of [60, 64]) for (const y of [5, 7]) for (const z of [0, 2]) {
      const p = point(m, [x, y, z]).map(Math.abs)
      assert.ok(p[0] <= w*8 && p[2] <= w*8 && p[1] <= h*8)
    }
  }
})
