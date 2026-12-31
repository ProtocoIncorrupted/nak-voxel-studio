import test from 'node:test'
import assert from 'node:assert/strict'
import { blankProject } from '../src/model.js'
import { camera, DEFAULT_FOV, projection, Renderer, surface, faces } from '../src/space.js'

const asset = () => {
  const a = blankProject().entity
  a.voxels = [
    { p: [0, 0, 0], b: 'root', c: '#ffffff' },
    { p: [2, 1, 3], b: 'root', c: '#8899aa' },
  ]
  return a
}
const approximately = (x, y) => assert.ok(Math.abs(x - y) < 1e-7, `${x} ≠ ${y}`)
test('lens, orbit, zoom, pan and floor inverse agree; orthographic remains depth-independent', () => {
  const a = asset(),
    cam = camera(a),
    snapshot = JSON.stringify(a)
  assert.equal(cam.fov, DEFAULT_FOV)
  for (const fov of [25, 45, 75])
    for (const yaw of [-40, 32, 85])
      for (const zoom of [0.7, 1.6]) {
        Object.assign(cam, { fov, yaw, zoom, pan: [0.1, -0.2] })
        const view = projection(cam, 800, 450, a)
        const pivot = view.transform(cam.center)
        approximately(pivot[0], 480)
        approximately(pivot[1], 135)
        assert.deepEqual(view.floor(...view.transform([0.5, 0, 1.5])), [0, 0, 1])
      }
  cam.yaw = cam.pitch = 0
  const width = (v, z) => v.transform([1, 1, z])[0] - v.transform([0, 1, z])[0]
  for (const fov of [25, 75]) {
    cam.fov = fov
    const perspective = projection(cam, 800, 450, a)
    assert.ok(width(perspective, 0) > width(perspective, 2))
  }
  cam.lens = 'ortho'
  const ortho = projection(cam, 800, 450, a)
  approximately(width(ortho, 0), width(ortho, 2))
  assert.equal(JSON.stringify(a), snapshot)
})
test('oblique perspective texels pick the correct face, voxel and UV for both extremes', () => {
  const a = asset()
  const context = new Proxy(
    {
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      createRadialGradient: () => ({ addColorStop() {} }),
    },
    { get: (obj, k) => obj[k] ?? (() => {}) },
  )
  const canvas = { clientWidth: 600, clientHeight: 500, getContext: () => context }
  const renderer = Object.assign(Object.create(Renderer.prototype), {
    el: canvas,
    ctx: context,
    layer: canvas,
  })
  const mesh = surface(a)
  for (const fov of [25, 45, 75]) {
    const cam = camera(a, fov)
    renderer.draw(a, mesh, cam, { width: 600, height: 500 })
    const face = mesh.find((o) => o.i === 0 && faces[o.f][0][2] === -1)
    const [, u, v] = faces[face.f]
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 4; i++) {
        const world = face.corner.map((n, k) => n + ((i + 0.5) / 4) * u[k] + ((j + 0.5) / 4) * v[k])
        const [x, y] = renderer.view.transform(world)
        assert.deepEqual(renderer.pick(x, y), { index: 0, face: face.f, pixel: 4 * j + i })
      }
  }
})
