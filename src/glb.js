import { check, vector, clamp, LIMIT, coord, add, sub } from './model.js'
import { point, combine, identity, mult } from './space.js'
// Restricted GLB 2.0 reader. Never fetches external files or decodes images.
function local(node) {
  const sane = (x) => Number.isFinite(x) && Math.abs(x) <= 1e7
  if (node.matrix) {
    const m = node.matrix
    check(Array.isArray(m) && m.length === 16 && m.every(sane), 'Invalid node matrix')
    return [0, 4, 8, 12, 1, 5, 9, 13, 2, 6, 10, 14].map((i) => m[i])
  }
  const t = node.translation || [0, 0, 0],
    s = node.scale || [1, 1, 1],
    q = node.rotation || [0, 0, 0, 1]
  check(
    vector(t, -1e7, 1e7) && vector(s, -1e7, 1e7) && Array.isArray(q) && q.length === 4 && q.every(sane),
    'Invalid node transform',
  )
  const [x, y, z, w] = q
  return [
    1 - 2 * (y * y + z * z),
    2 * (x * y - z * w),
    2 * (x * z + y * w),
    t[0],
    2 * (x * y + z * w),
    1 - 2 * (x * x + z * z),
    2 * (y * z - x * w),
    t[1],
    2 * (x * z - y * w),
    2 * (y * z + x * w),
    1 - 2 * (x * x + y * y),
    t[2],
  ].map((x, i) => x * (s[i % 4] ?? 1))
}
export function voxelize(bytes, resolution = 16) {
  check(
    bytes.byteLength <= 12 * 1024 * 1024 && bytes.byteLength >= 32,
    'GLB size must be 32 bytes to 12 MiB',
  )
  check(Number.isInteger(resolution) && resolution >= 4 && resolution <= 32, 'Resolution must be 4–32')
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const u = (i) => dv.getUint32(i, true)
  check(
    u(0) === 0x46546c67 && u(4) === 2 && u(8) === bytes.length && u(16) === 0x4e4f534a,
    'Expected GLB 2.0',
  )
  const end = 20 + u(12)
  check(
    end <= 2 * 1024 * 1024 &&
      end + 8 <= bytes.length &&
      u(end + 4) === 0x004e4942 &&
      end + 8 + u(end) === bytes.length,
    'Expected embedded BIN and ≤2 MiB JSON',
  )
  const doc = JSON.parse(new TextDecoder().decode(bytes.subarray(20, end)))
  check(
    doc.asset?.version === '2.0' &&
      doc.buffers?.length === 1 &&
      !doc.buffers[0].uri &&
      doc.buffers[0].byteLength <= u(end),
    'Expected one internal GLB buffer',
  )
  check(
    !doc.extensionsRequired?.length && !doc.images?.some((i) => i.uri),
    'External images and required extensions are unsupported',
  )
  const integer = (n) => Number.isSafeInteger(n) && n >= 0
  function accessor(index, position) {
    const a = doc.accessors?.[index],
      b = doc.bufferViews?.[a?.bufferView]
    check(
      integer(index) &&
        a &&
        b &&
        !a.sparse &&
        !a.normalized &&
        b.buffer === 0 &&
        !b.extensions &&
        integer(a.count) &&
        a.count > 0 &&
        a.count <= 180000,
      'Unsupported or oversized accessor',
    )
    const width = position ? 12 : { 5121: 1, 5123: 2, 5125: 4 }[a.componentType]
    check(
      position ? a.type === 'VEC3' && a.componentType === 5126 : a.type === 'SCALAR' && width,
      'Expected float positions and unsigned indices',
    )
    const off = b.byteOffset ?? 0,
      start = a.byteOffset ?? 0,
      stride = b.byteStride ?? width
    check(
      [off, start, stride, b.byteLength].every(integer) &&
        stride >= width &&
        stride <= 252 &&
        start + (a.count - 1) * stride + width <= b.byteLength &&
        off + b.byteLength <= doc.buffers[0].byteLength,
      'GLB accessor outside buffer',
    )
    return {
      count: a.count,
      get(i) {
        check(integer(i) && i < a.count, 'Invalid GLB vertex index')
        const k = end + 8 + off + start + i * stride
        if (position) return [0, 4, 8].map((j) => dv.getFloat32(k + j, true))
        return width === 1 ? dv.getUint8(k) : width === 2 ? dv.getUint16(k, true) : u(k)
      },
    }
  }
  const triangles = [],
    seen = new Set(),
    min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity]
  let primitiveCount = 0
  function visit(id, world, depth) {
    const n = doc.nodes?.[id]
    check(
      integer(id) && n && !seen.has(id) && depth <= 48 && seen.size < 1024,
      'Invalid or overly complex scene tree',
    )
    seen.add(id)
    world = combine(world, local(n))
    if (n.mesh !== undefined) {
      const mesh = doc.meshes?.[n.mesh]
      check(mesh && n.skin === undefined, 'Use an unskinned mesh')
      for (const prim of mesh.primitives) {
        check(
          ++primitiveCount <= 2048 && (prim.mode ?? 4) === 4 && !prim.targets,
          'Only static triangle meshes are supported',
        )
        const positions = accessor(prim.attributes?.POSITION, true),
          indices = prim.indices == null ? null : accessor(prim.indices, false)
        const length = (indices || positions).count
        check(length % 3 === 0 && triangles.length + length / 3 <= 50000, 'Maximum 50,000 triangles')
        let material
        if (prim.material !== undefined) {
          material = doc.materials?.[prim.material]
          check(integer(prim.material) && material && typeof material === 'object', 'Invalid material index')
        }
        // glTF factors are linear; the editor palette is stored as sRGB bytes.
        const factor = material?.pbrMetallicRoughness?.baseColorFactor
        const rgba = factor === undefined ? [1, 1, 1, 1] : factor
        check(Array.isArray(rgba) && rgba.length === 4 &&
          rgba.every((v) => Number.isFinite(v) && v >= 0 && v <= 1), 'Invalid material color')
        const c = '#' + rgba.slice(0, 3).map((v) => {
          const srgb = v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055
          return Math.round(255 * srgb).toString(16).padStart(2, '0')
        }).join('')
        for (let j = 0; j < length; j += 3) {
          const tri = [0, 1, 2].map((k) => {
            const p = point(world, positions.get(indices ? indices.get(j + k) : j + k))
            check(vector(p, -1e9, 1e9), 'Invalid transformed vertex')
            p.forEach((v, i) => {
              min[i] = Math.min(min[i], v)
              max[i] = Math.max(max[i], v)
            })
            return p
          })
          triangles.push({ tri, c })
        }
      }
    }
    for (const child of n.children || []) visit(child, world, depth + 1)
  }
  const roots = doc.scenes?.[doc.scene ?? 0]?.nodes
  check(Array.isArray(roots), 'No active scene')
  for (const id of roots) visit(id, identity, 0)
  const size = sub(max, min),
    extent = Math.max(...size)
  check(triangles.length && extent > 1e-9, 'No nonempty mesh')
  const factor = (resolution - 0.001) / extent
  const shift = [-Math.floor((size[0] * factor) / 2), 0, -Math.floor((size[2] * factor) / 2)]
  const cells = new Map()
  let budget = 1500000
  for (const { tri, c } of triangles) {
    const [a, b, d] = tri.map((v) => mult(sub(v, min), factor)),
      ab = sub(b, a),
      ac = sub(d, a)
    const n = Math.max(
      1,
      Math.ceil(Math.max(Math.hypot(...ab), Math.hypot(...ac), Math.hypot(...sub(b, d))) * 1.8),
    )
    budget -= ((n + 1) * (n + 2)) / 2
    check(budget >= 0, 'Sampling budget exceeded. Reduce resolution or simplify the mesh.')
    for (let j = 0; j <= n; j++)
      for (let k = 0; k <= n - j; k++) {
        const p = a.map(
          (v, i) => clamp(Math.floor(v + (ab[i] * j + ac[i] * k) / n), 0, resolution - 1) + shift[i],
        )
        cells.set(coord(p), { p, c, b: 'root' })
        check(cells.size <= LIMIT, 'More than 4,096 surface voxels. Lower the resolution.')
      }
  }
  return { voxels: [...cells.values()], triangles: triangles.length }
}
