import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blankProject, putKey } from '../src/model.js'
import { camera, Renderer, axisDrag } from '../src/space.js'

// Use the actual renderer's handles and a minimal canvas sink. Nothing is captured.
test('an axis-constrained drag tracks the pointer through rotated/scaled parents and oblique views', () => {
  const a = blankProject().entity
  a.bones.push({ id: 'arm', parent: 'root', pivot: [3, 2, 0] })
  const clip = a.clips.walk
  const ctx = new Proxy({
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  }, { get: (obj, key) => obj[key] ?? (() => {}) })
  const canvas = { clientWidth: 120, clientHeight: 100, getContext: () => ctx }
  const renderer = Object.assign(Object.create(Renderer.prototype), { el: canvas, ctx, layer: canvas })
  for (const [yaw, pitch, scale, rot] of [[0, 0, [2, 2, 2], [0, 0, 0]], [63, 28, [0.5, 1.5, 2], [17, 40, 12]]]) {
    const cam = { ...camera(a), yaw, pitch }
    putKey(clip, 'root', 'scale', 0, scale)
    putKey(clip, 'root', 'rotation', 0, rot)
    const render = () => renderer.draw(a, [], cam, { gizmo: 'arm', clip, time: 0 })
    for (const axis of [0, 1, 2]) {
      putKey(clip, 'arm', 'position', 0, [0, 0, 0])
      render()
      const before = renderer.handles.find(h => h.axis === axis)
      if (!before) continue // axes parallel to the camera ray have no usable handle
      const dx = 30 * before.u, dy = 30 * before.v
      const { amount, delta } = axisDrag(before, dx, dy)
      assert.ok(Math.abs(amount - 30) < 1e-8)
      const value = [0, 0, 0]
      value[axis] = delta
      putKey(clip, 'arm', 'position', 0, value)
      render()
      const after = renderer.handles.find(h => h.axis === axis)
      assert.ok(Math.abs(after.x - before.x - dx) < 1e-8)
      assert.ok(Math.abs(after.y - before.y - dy) < 1e-8)
    }
  }
})
