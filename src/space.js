import { add, sub, pose, bounds, coord, clamp, FACES, descendants } from './model.js'
export const radians = Math.PI / 180
export const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const mult = (v, s) => v.map((x) => x * s)
export function point(m, [x, y, z]) {
  return [
    m[0] * x + m[1] * y + m[2] * z + m[3],
    m[4] * x + m[5] * y + m[6] * z + m[7],
    m[8] * x + m[9] * y + m[10] * z + m[11],
  ]
}
export function combine(a, b) {
  let out = []
  for (let i = 0; i < 12; i += 4)
    for (let j = 0; j < 4; j++)
      out.push(a[i] * b[j] + a[i + 1] * b[j + 4] + a[i + 2] * b[j + 8] + (j === 3 ? a[i + 3] : 0))
  return out
}
export function matrix(pivot, { position, rotation, scale }) {
  const [x, y, z] = rotation.map((v) => v * radians)
  const [cx, cy, cz] = [Math.cos(x), Math.cos(y), Math.cos(z)]
  const [sx, sy, sz] = [Math.sin(x), Math.sin(y), Math.sin(z)]
  const m = combine(
    [cz, -sz, 0, 0, sz, cz, 0, 0, 0, 0, 1, 0],
    combine([cy, 0, sy, 0, 0, 1, 0, 0, -sy, 0, cy, 0], [1, 0, 0, 0, 0, cx, -sx, 0, 0, sx, cx, 0]),
  )
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m[i * 4 + j] *= scale[j]
  const delta = sub(add(position, pivot), point(m, pivot))
  delta.forEach((d, i) => (m[4 * i + 3] = d))
  return m
}
// Convert CSS pixels along the projected gizmo into the parent's local model units.
export function axisDrag(handle, dx, dy) {
  const amount = dx * handle.u + dy * handle.v
  // In perspective, projected displacement is t * scale / (1 + t * depthSlope).
  // A drag beyond the vanishing point has no finite in-front solution.
  const denominator = handle.pixelsPerUnit - amount * (handle.depthSlope || 0)
  return { amount, delta: denominator > 1e-8 ? amount / denominator : 0 }
}
export function transforms(a, clip, t) {
  let result = new Map()
  function build(b) {
    if (result.has(b.id)) return result.get(b.id)
    const m = matrix(b.pivot, pose(clip, b.id, t))
    const world = b.parent ? combine(build(a.bones.find((x) => x.id === b.parent)), m) : m
    result.set(b.id, world)
    return world
  }
  a.bones.forEach(build)
  return result
}
// Face normal, then U and V axes seen from outside the cube.
export const faces = [
  [
    [1, 0, 0],
    [0, 0, 1],
    [0, -1, 0],
  ],
  [
    [-1, 0, 0],
    [0, 0, -1],
    [0, -1, 0],
  ],
  [
    [0, 1, 0],
    [1, 0, 0],
    [0, 0, -1],
  ],
  [
    [0, -1, 0],
    [1, 0, 0],
    [0, 0, 1],
  ],
  [
    [0, 0, 1],
    [-1, 0, 0],
    [0, -1, 0],
  ],
  [
    [0, 0, -1],
    [1, 0, 0],
    [0, -1, 0],
  ],
]
export function hiddenBones(asset, hidden) {
  const skip = new Set()
  for (const id of hidden) for (const b of descendants(asset, id)) skip.add(b)
  return skip
}
export function surface(asset, hidden = new Set()) {
  const skip = hiddenBones(asset, hidden)
  const cells = new Map()
  for (const v of asset.voxels) if (!skip.has(v.b)) cells.set(coord(v.p), v)
  let items = []
  for (let i = 0; i < asset.voxels.length; i++) {
    const voxel = asset.voxels[i]
    if (skip.has(voxel.b)) continue
    const { p, b } = voxel
    for (let f = 0; f < 6; f++) {
      const [n, u, v] = faces[f],
        outside = add(p, n),
        near = cells.get(coord(outside))
      if (near?.b === b) continue
      let shade = 0
      for (const dir of [u, v])
        for (const sign of [-1, 1]) {
          if (cells.has(coord(add(outside, mult(dir, sign))))) shade += 0.063
        }
      const corner = p.map((x, j) => x + Number(n[j] > 0 || u[j] < 0 || v[j] < 0))
      items.push({ corner, b, i, f, shade })
    }
  }
  return items
}
export const DEFAULT_FOV = 45
export function camera(asset, fov = DEFAULT_FOV) {
  const { center } = bounds(asset.voxels)
  return {
    lens: 'perspective',
    fov,
    yaw: 32,
    pitch: 18,
    zoom: 1,
    pan: [0, 0],
    center: asset.voxels.length ? center : [0, 1, 0],
  }
}
export function projection(cam, w, h, asset, thumbnail = false) {
  const y = cam.yaw * radians,
    p = cam.pitch * radians
  const [cy, sy, cp, sp] = [Math.cos(y), Math.sin(y), Math.cos(p), Math.sin(p)]
  const basis = [
    [cy, 0, sy],
    [sy * sp, -cp, -cy * sp],
    [sy * cp, sp, -cy * cp],
  ]
  const project = (v) => basis.map((row) => dot(row, v))
  let ratio = cam.zoom
  if (!cam.fit) {
    // Fit projected voxel corners for the home view. Keep a stable scale while orbiting.
    let min = [0, 0],
      max = [0, 0]
    for (const { p } of asset.voxels) {
      const q = project(sub(p, cam.center))
      for (let i = 0; i < 2; i++) {
        min[i] = Math.min(min[i], q[i])
        max[i] = Math.max(max[i], q[i])
      }
    }
    cam.fit = [Math.max(6, max[0] - min[0] + 1.5), Math.max(6, max[1] - min[1] + 1.5)]
    cam.offset = [
      (min[0] + max[0] + basis[0].reduce((a, b) => a + b)) / 2,
      (min[1] + max[1] + basis[1].reduce((a, b) => a + b)) / 2,
    ]
  }
  const unit =
    ratio *
    Math.min((w * (thumbnail ? 0.88 : 0.79)) / cam.fit[0], (h * (thumbnail ? 0.88 : 0.76)) / cam.fit[1])
  const origin = [
    w / 2 + cam.pan[0] * w - unit * cam.offset[0],
    h / 2 + cam.pan[1] * h - unit * cam.offset[1],
    0,
  ]
  if (cam.lens === 'perspective' && !thumbnail) {
    // Fit the bounding sphere once at 1×. Orbit never pumps the scale;
    // zoom magnifies about the orbit target instead of moving through the mesh.
    const tangent = Math.tan((clamp(cam.fov || DEFAULT_FOV, 20, 85) * radians) / 2)
    const focal = h / (2 * tangent)
    const radius = (cam.radius ??= Math.max(3, Math.hypot(...bounds(asset.voxels).size) * 0.5))
    const halfFit = Math.atan(Math.min(0.79 * w, 0.76 * h) / (2 * focal))
    const distance = radius / Math.sin(halfFit)
    const pixels = focal * cam.zoom,
      near = 0.05
    const mid = [w / 2 + cam.pan[0] * w, h / 2 + cam.pan[1] * h]
    // Camera-space Z is positive in front of the eye.
    const eye = (v) => {
      const [u, v2, z] = project(sub(v, cam.center))
      return [u, v2, distance - z]
    }
    const screen = ([x, y, z]) => [mid[0] + (pixels * x) / z, mid[1] + (pixels * y) / z, 1 / z]
    const transform = (v) => {
      const e = eye(v)
      return e[2] >= near ? screen(e) : [NaN, NaN, -Infinity]
    }
    function floor(x, y) {
      const u = (x - mid[0]) / pixels,
        v = (y - mid[1]) / pixels
      const dir = basis[0].map((n, i) => n * u + basis[1][i] * v - basis[2][i])
      if (Math.abs(dir[1]) < 1e-9) return null
      const t = -(cam.center[1] + distance * sp) / dir[1]
      if (t < near) return null
      return [
        Math.floor(cam.center[0] + distance * basis[2][0] + t * dir[0]),
        0,
        Math.floor(cam.center[2] + distance * basis[2][2] + t * dir[2]),
      ]
    }
    return { basis, project, eye, screen, transform, floor, near, unit: pixels / distance, origin: mid }
  }
  const transform = (v) => add(origin, mult(project(sub(v, cam.center)), unit))
  const floor = (x, y) => {
    if (Math.abs(sp) < 0.012) return null
    let u = (x - origin[0]) / unit,
      v = ((y - origin[1]) / unit - cp * cam.center[1]) / sp
    return [Math.floor(cam.center[0] + u * cy + v * sy), 0, Math.floor(cam.center[2] + u * sy - v * cy)]
  }
  return { basis, transform, unit, origin, floor, project }
}
function drawFloor(ctx, view, w, h, a, grid) {
  const { transform: P, unit } = view
  if (grid) {
    ctx.lineWidth = 0.85
    const fade = ctx.createRadialGradient(
      w * 0.5,
      h * 0.59,
      0,
      w * 0.5,
      h * 0.59,
      Math.max(h * 0.86, w * 0.63),
    )
    fade.addColorStop(0, 'rgba(154,158,194,.27)')
    fade.addColorStop(0.7, 'rgba(154,158,194,.12)')
    fade.addColorStop(1, 'rgba(154,158,194,0)')
    ctx.strokeStyle = fade
    const line = (p1, p2) => {
      if (view.eye) {
        let a = view.eye(p1),
          b = view.eye(p2)
        if (a[2] < view.near && b[2] < view.near) return
        if (a[2] < view.near) a = intersectNear(a, b, view.near)
        if (b[2] < view.near) b = intersectNear(b, a, view.near)
        ctx.moveTo(...view.screen(a).slice(0, 2))
        ctx.lineTo(...view.screen(b).slice(0, 2))
      } else {
        ctx.moveTo(...P(p1).slice(0, 2))
        ctx.lineTo(...P(p2).slice(0, 2))
      }
    }
    const step = unit < 6 ? 8 : unit < 13 ? 4 : unit < 35 ? 2 : 1
    ctx.beginPath()
    for (let j = -128; j <= 128; j += step) {
      line([j, 0, -128], [j, 0, 128])
      line([-128, 0, j], [128, 0, j])
    }
    ctx.stroke()
    ctx.beginPath()
    line([-128, 0, 0], [128, 0, 0])
    ctx.strokeStyle = '#f8748542'
    ctx.stroke()
    ctx.beginPath()
    line([0, 0, -128], [0, 0, 128])
    ctx.strokeStyle = '#609eff59'
    ctx.stroke()
  }
  if (a.voxels.length && view.basis[2][1] > 0.01) {
    let { center, size } = bounds(a.voxels)
    const [x, y] = P([center[0], 0, center[2]])
    if (!Number.isFinite(x)) return
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(
      Math.max(3, unit * (size[0] + size[2]) * 0.42),
      Math.max(2, unit * (size[0] + size[2]) * 0.38 * view.basis[2][1]),
    )
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    g.addColorStop(0, '#060811bc')
    g.addColorStop(0.51, '#06081175')
    g.addColorStop(1, '#06081100')
    ctx.fillStyle = g
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
  }
}
function tint(c, l) {
  const n = parseInt(c.slice(1), 16)
  return (
    (255 << 24) |
    (Math.min(255, (n & 255) * l) << 16) |
    (Math.min(255, ((n >> 8) & 255) * l) << 8) |
    Math.min(255, (n >> 16) * l)
  )
}
// Clip before the divide. UVs are linearly interpolated in camera space.
function intersectNear(a, b, near) {
  const t = (near - a[2]) / (b[2] - a[2])
  return a.map((v, i) => (i === 2 ? near : v + (b[i] - v) * t))
}
function perspectiveFace(renderer, view, m, corner, face, base, texture, id) {
  const [, u, v] = faces[face]
  let quad = [corner, add(corner, u), add(add(corner, u), v), add(corner, v)].map((p, i) => [
    ...view.eye(point(m, p)),
    Number(i === 1 || i === 2),
    Number(i >= 2),
  ])
  if (quad.some((p) => p[2] < view.near)) {
    const clipped = []
    for (let i = 0; i < 4; i++) {
      const a = quad[(i + 3) % 4],
        b = quad[i]
      if (a[2] < view.near !== b[2] < view.near) clipped.push(intersectNear(a, b, view.near))
      if (b[2] >= view.near) clipped.push(b)
    }
    quad = clipped
  }
  const { W, H, d, hit, depth, color } = renderer
  const verts = quad.map((p) => {
    const [x, y, q] = view.screen(p)
    return [x * d, y * d, q, p[3] * q, p[4] * q]
  })
  for (let k = 1; k < verts.length - 1; k++) {
    const [a, b, c] = [verts[0], verts[k], verts[k + 1]]
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      vx = c[0] - a[0],
      vy = c[1] - a[1],
      det = ux * vy - uy * vx
    if (det < 0.002) continue
    const l = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))),
      r = Math.min(W, Math.ceil(Math.max(a[0], b[0], c[0])))
    const t = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))),
      bot = Math.min(H, Math.ceil(Math.max(a[1], b[1], c[1])))
    for (let y = t; y < bot; y++)
      for (let x = l, j = y * W + l; x < r; x++, j++) {
        const dx = x + 0.5 - a[0],
          dy = y + 0.5 - a[1],
          i = (dx * vy - dy * vx) / det,
          n = (ux * dy - uy * dx) / det,
          o = 1 - i - n
        if (i < -1e-7 || n < -1e-7 || o < -1e-7) continue
        const q = o * a[2] + i * b[2] + n * c[2]
        if (q <= depth[j]) continue
        const pixel =
          Math.min(3, Math.max(0, Math.floor((4 * (o * a[3] + i * b[3] + n * c[3])) / q))) +
          4 * Math.min(3, Math.max(0, Math.floor((4 * (o * a[4] + i * b[4] + n * c[4])) / q)))
        depth[j] = q
        hit[j] = id + pixel
        color[j] = texture ? texture[pixel] : base
      }
  }
}
// Perspective and orthographic software rasterizer. A depth and face buffer give precise picking
// even if hardware WebGL is disabled or two limbs cross during animation.
export class Renderer {
  constructor(canvas) {
    this.el = canvas
    this.ctx = canvas.getContext('2d')
    this.layer = document.createElement('canvas')
  }
  draw(a, surface, cam, opt = {}) {
    const { el, ctx } = this
    const w = opt.width || el.clientWidth,
      h = opt.height || el.clientHeight
    if (w < 1 || h < 1) return
    const d = opt.width ? 1 : Math.min(opt.playing ? 1.25 : 2, Math.sqrt(2250000 / (w * h)))
    const W = Math.round(w * d),
      H = Math.round(h * d)
    if (this.W !== W || this.H !== H) {
      el.width = this.layer.width = this.W = W
      el.height = this.layer.height = this.H = H
      this.img = ctx.createImageData(W, H)
      this.color = new Uint32Array(this.img.data.buffer)
      this.depth = new Float32Array(W * H)
      this.hit = new Int32Array(W * H)
    }
    this.d = d
    ctx.setTransform(d, 0, 0, d, 0, 0)
    ctx.clearRect(0, 0, w, h)
    const view = (this.view = projection(cam, w, h, a, opt.thumbnail))
    if (!opt.thumbnail) drawFloor(ctx, view, w, h, a, opt.grid)
    const matrices = transforms(a, opt.clip, opt.time)
    const { depth, color, hit } = this
    depth.fill(-Infinity)
    color.fill(0)
    hit.fill(-1)
    const data = new Map()
    for (const [id, m] of matrices) {
      const origin = point(m, [0, 0, 0])
      data.set(
        id,
        faces.map(([n, u, v], index) => {
          const dir = (vec) => mult(view.project(sub(point(m, vec), origin)), view.unit * d)
          const U = dir(u),
            V = dir(v),
            det = U[0] * V[1] - V[0] * U[1]
          if (!view.eye && det < 0.002) return null
          const normal = sub(point(m, n), origin)
          const light = 0.86 + dot(normal, [-0.18, 0.25, -0.101]) / Math.hypot(...normal)
          return { U, V, det, light }
        }),
      )
    }
    for (const { corner, b, i, f, shade } of surface) {
      const face = data.get(b)[f]
      if (!face) continue
      const { U, V, det, light } = face
      const voxel = a.voxels[i],
        texture = voxel.f?.[FACES[f]]
      const l = light * (1 - shade)
      const base = tint(voxel.c, l),
        px = texture?.map((c) => tint(c, l)),
        id = (i * 6 + f) * 16
      if (view.eye) {
        perspectiveFace(this, view, matrices.get(b), corner, f, base, px, id)
        continue
      }
      const [x, y, z] = mult(view.transform(point(matrices.get(b), corner)), d)
      const left = Math.max(0, Math.floor(x + Math.min(0, U[0]) + Math.min(0, V[0])))
      const top = Math.max(0, Math.floor(y + Math.min(0, U[1]) + Math.min(0, V[1])))
      const right = Math.min(W, Math.ceil(x + Math.max(0, U[0]) + Math.max(0, V[0])))
      const bottom = Math.min(H, Math.ceil(y + Math.max(0, U[1]) + Math.max(0, V[1])))
      if (left >= right || top >= bottom) continue
      for (let row = top; row < bottom; row++) {
        const dy = row + 0.5 - y
        for (let col = left, j = row * W + left; col < right; col++, j++) {
          const dx = col + 0.5 - x
          const u = (dx * V[1] - dy * V[0]) / det,
            v = (dy * U[0] - dx * U[1]) / det
          if (u < -0.00001 || v < -0.00001 || u > 1.00001 || v > 1.00001) continue
          const q = z + u * U[2] + v * V[2]
          if (q <= depth[j]) continue
          const pixel = Math.min(3, (u * 4) | 0) + 4 * Math.min(3, (v * 4) | 0)
          depth[j] = q
          hit[j] = id + pixel
          color[j] = px ? px[pixel] : base
        }
      }
    }
    if (opt.selected?.size || opt.hover != null || opt.outline || opt.face) {
      const faceId = opt.face ? opt.face.index * 6 + opt.face.face : -1
      const flags = a.voxels.map((v, i) =>
        opt.selected?.has(i) ? 1 : i === opt.hover ? 2 : v.b === opt.outline ? 3 : 0,
      )
      for (let j = W; j < hit.length - W; j++) {
        if (hit[j] === -1) continue
        const id = (hit[j] / 96) | 0,
          f = hit[j] >> 4 === faceId ? 4 : flags[id]
        if (!f) continue
        const edge = (k) =>
          hit[k] < 0 ||
          (f === 4
            ? hit[k] >> 4 !== faceId
            : f === 3
              ? flags[(hit[k] / 96) | 0] !== 3
              : ((hit[k] / 96) | 0) !== id)
        if (edge(j - 1) || edge(j + 1) || edge(j - W) || edge(j + W))
          color[j] = f === 4 ? 0xff68faff : f === 2 ? 0xffffffff : 0xffffb897
        else if (f === 1 && ((j % W) + ((j / W) | 0)) % 8 < 2) color[j] = 0xffffc8ae
      }
    }
    this.layer.getContext('2d').putImageData(this.img, 0, 0)
    ctx.drawImage(this.layer, 0, 0, w, h)
    this.handles = []
    if (opt.gizmo) {
      const bone = a.bones.find((b) => b.id === opt.gizmo)
      let p = point(matrices.get(bone.id), bone.pivot)
      if (opt.center) p = opt.center
      const [x, y] = view.transform(p)
      if (!Number.isFinite(x)) return
      const colors = ['#ff708a', '#75e0ac', '#78afff']
      const parent = matrices.get(bone.parent) || identity
      for (let k = 0; k < 3; k++) {
        const dir = [0, 0, 0]
        dir[k] = 1
        const step = sub(point(parent, dir), point(parent, [0, 0, 0]))
        const end = view.transform(add(p, step))
        const u = (end[0] - x) / view.unit,
          v = (end[1] - y) / view.unit
        const n = Math.hypot(u, v)
        if (!Number.isFinite(n) || n < 0.05) continue
        const X = x + (u * 68) / n,
          Y = y + (v * 68) / n
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(X, Y)
        ctx.strokeStyle = colors[k]
        ctx.lineWidth = 2.4
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(X, Y, 9, 0, 7)
        ctx.fillStyle = colors[k]
        ctx.fill()
        ctx.fillStyle = '#151520'
        ctx.textAlign = 'center'
        ctx.font = 'bold 11px sans-serif'
        ctx.fillText('XYZ'[k], X, Y + 4)
        const depthSlope = view.eye ? -dot(view.basis[2], step) / view.eye(p)[2] : 0
        this.handles.push({
          x: X,
          y: Y,
          axis: k,
          u: u / n,
          v: v / n,
          pixelsPerUnit: n * view.unit * (1 + depthSlope),
          depthSlope,
        })
      }
      ctx.beginPath()
      ctx.arc(x, y, 5, 0, 7)
      ctx.fillStyle = 'white'
      ctx.fill()
    }
  }
  pick(x, y) {
    if (!this.hit || x < 0 || y < 0 || x * this.d >= this.W || y * this.d >= this.H) return null
    const id = this.hit[Math.floor(y * this.d) * this.W + Math.floor(x * this.d)]
    return id < 0 ? null : { index: Math.floor(id / 96), face: Math.floor(id / 16) % 6, pixel: id % 16 }
  }
}
