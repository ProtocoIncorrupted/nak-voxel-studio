// Model coordinates are in Bedrock pixels. Voxel positions are minimum corners.
export const PROJECT_BYTES = 16 * 1024 * 1024
export const LIMIT = 4096,
  FPS = 20,
  FACES = ['east', 'west', 'up', 'down', 'south', 'north']
export const CHANNELS = ['position', 'rotation', 'scale']
export const palette = [
  '#ff8841',
  '#f85a33',
  '#bd3929',
  '#882c36',
  '#ffcf66',
  '#fff1ce',
  '#fffafa',
  '#eca6b1',
  '#ec548d',
  '#b36aed',
  '#7956db',
  '#48459e',
  '#30314b',
  '#211d30',
  '#82eec6',
  '#24c3aa',
  '#167787',
  '#62bdff',
  '#4586e8',
  '#808aa3',
  '#41475d',
]
export const check = (ok, message = 'Invalid project data') => {
  if (!ok) throw Error(message)
}
export const xyz = (a, b, op) => a.map((x, i) => op(x, b[i]))
export const add = (a, b) => xyz(a, b, (x, y) => x + y)
export const sub = (a, b) => xyz(a, b, (x, y) => x - y)
export const mix = (a, b, t) => xyz(a, b, (x, y) => x + (y - x) * t)
export const round = (n) => Math.round(n * 1000) / 1000
export const clamp = (x, min, max) => Math.min(max, Math.max(min, x))
export const snap = (t) => Math.round(t * FPS) / FPS
export const isColor = (c) => typeof c === 'string' && /^#[a-f0-9]{6}$/i.test(c)
export const validID = (s) =>
  typeof s === 'string' &&
  /^[a-z][a-z0-9_]{0,31}$/.test(s) &&
  !(s in Object.prototype) &&
  s !== 'minecraft'
export const coord = (p) => p.join()
export const vector = (v, l = -128, h = 128, integer = false) =>
  Array.isArray(v) &&
  v.length === 3 &&
  v.every((n) => Number.isFinite(n) && n >= l && n <= h && (!integer || Number.isInteger(n)))
export const blankPose = () => ({ position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] })
export function newAsset(kind) {
  const entity = kind === 'entity'
  return {
    name: entity ? 'New Creature' : 'New Item',
    id: entity ? 'creature' : 'item',
    enabled: true,
    bones: [{ id: 'root', parent: null, pivot: [0, 0, 0] }],
    voxels: [],
    settings: entity
      ? {
          health: 20,
          speed: 0.22,
          wander: true,
          look: true,
          gravity: true,
          width: 0.8,
          height: 1.2,
          base: '#ff8841',
          spot: '#fff1ce',
        }
      : { food: true, nutrition: 4, duration: 1.6, stack: 16, grip: [0, 3, 0], angle: 120 },
    clips: Object.fromEntries(
      ['idle', 'walk', entity ? 'air' : 'use'].map((id, i) => [
        id,
        { length: i ? 1 : 2, loop: true, interpolation: 'linear', tracks: {} },
      ]),
    ),
  }
}
export const blankProject = () => ({
  format: 'nak/1',
  title: 'Untitled pack',
  namespace: 'nak',
  entity: newAsset('entity'),
  item: { ...newAsset('item'), enabled: false },
})
export const keyRange = { position: [-128, 128], rotation: [-720, 720], scale: [0.01, 10] }
export function putKey(clip, bone, channel, time, value) {
  check(
    CHANNELS.includes(channel) && validID(bone) && vector(value, ...keyRange[channel]),
    'Invalid transform',
  )
  check(Number.isFinite(time) && time >= 0 && time <= clip.length, 'Time outside clip')
  const track = (clip.tracks[bone] ??= {})
  let keys = (track[channel] ??= [])
  const t = snap(time)
  const key = keys.find((k) => k.t === t)
  if (key) key.v = [...value]
  else {
    keys.push({ t, v: [...value] })
    keys.sort((a, b) => a.t - b.t)
  }
}
export function sampleKeys(keys, time, mode) {
  if (!keys?.length) return null
  let i = keys.findIndex((k) => k.t >= time)
  if (i < 0) return keys.at(-1).v
  if (!i || time === keys[i].t) return keys[i].v
  const a = keys[i - 1],
    b = keys[i]
  let f = (time - a.t) / (b.t - a.t)
  if (mode === 'step') f = 0
  if (mode === 'smooth') f = f * f * (3 - 2 * f)
  return mix(a.v, b.v, f)
}
export function pose(clip, bone, time) {
  const result = blankPose()
  if (clip)
    for (const c of CHANNELS)
      result[c] = sampleKeys(clip.tracks[bone]?.[c], time, clip.interpolation) || result[c]
  return result
}
export function descendants(asset, bone) {
  const set = new Set([bone])
  for (let pass = 0; pass < asset.bones.length; pass++)
    for (const b of asset.bones) if (set.has(b.parent)) set.add(b.id)
  return set
}
export function renameBone(a, id, next) {
  check(validID(next) && !a.bones.some((b) => b.id === next), 'Choose a unique lowercase bone ID')
  check(id !== 'root', 'Root cannot be renamed')
  for (const b of a.bones) {
    if (b.parent === id) b.parent = next
    if (b.id === id) b.id = next
  }
  for (const v of a.voxels) if (v.b === id) v.b = next
  for (const { tracks } of Object.values(a.clips))
    if (tracks[id]) {
      tracks[next] = tracks[id]
      delete tracks[id]
    }
}
export function validate(p) {
  const title = (s) =>
    typeof s === 'string' && s.trim() && s.length <= 48 && !/[\u0000-\u001f\u007f=§]/.test(s)
  check(
    p?.format === 'nak/1' && title(p.title) && validID(p.namespace),
    'Use a title and lowercase namespace',
  )
  const range = (n, l, h, integer = false) =>
    Number.isFinite(n) && n >= l && n <= h && (!integer || Number.isInteger(n))
  const bool = (x) => typeof x === 'boolean'
  check(p.entity.id !== p.item.id, 'Item and entity IDs must be distinct')
  for (const kind of ['entity', 'item']) {
    const a = p[kind],
      s = a.settings
    check(
      title(a.name) && validID(a.id) && bool(a.enabled),
      'Use a name and a lowercase ID (up to 32 characters)',
    )
    if (kind === 'entity')
      check(
        range(s.health, 1, 1024, true) &&
          range(s.speed, 0, 1) &&
          [s.wander, s.look, s.gravity].every(bool) &&
          range(s.height, 0.1, 16) &&
          range(s.width, 0.1, 16) &&
          isColor(s.base) &&
          isColor(s.spot),
        'Invalid creature properties',
      )
    else
      check(
        bool(s.food) &&
          range(s.nutrition, 1, 20, true) &&
          range(s.duration, 0.1, 60) &&
          range(s.stack, 1, 64, true) &&
          vector(s.grip) &&
          range(s.angle, -360, 360),
        'Invalid item properties',
      )
    check(
      Array.isArray(a.bones) &&
        range(a.bones.length, 1, 64, true) &&
        a.bones[0].id === 'root' &&
        a.bones[0].parent === null,
      'Rig needs a root and at most 64 bones',
    )
    const ids = new Set(a.bones.map((b) => b.id))
    check(
      ids.size === a.bones.length &&
        a.bones.every(
          (b) => validID(b.id) && vector(b.pivot) && (b.id === 'root' || ids.has(b.parent)),
        ) &&
        descendants(a, 'root').size === ids.size,
      'Invalid bone name, parent or pivot',
    )
    check(Array.isArray(a.voxels) && a.voxels.length <= LIMIT, 'Maximum 4,096 voxels per asset')
    const cells = new Set()
    for (const v of a.voxels) {
      check(
        vector(v.p, -128, 127, true) && ids.has(v.b) && isColor(v.c),
        'Invalid voxel or coordinate outside −128…127',
      )
      check(!cells.has(coord(v.p)), 'Voxels would overlap')
      cells.add(coord(v.p))
      if (v.f)
        for (const [face, pixels] of Object.entries(v.f))
          check(
            FACES.includes(face) &&
              Array.isArray(pixels) &&
              pixels.length === 16 &&
              pixels.every(isColor),
            'Invalid texture',
          )
    }
    check(Object.keys(a.clips).length === 3)
    let total = 0
    for (const name of ['idle', 'walk', kind === 'entity' ? 'air' : 'use']) {
      const clip = a.clips[name]
      check(
        range(clip.length, 0.1, 20) &&
          snap(clip.length) === clip.length &&
          bool(clip.loop) &&
          ['smooth', 'step', 'linear'].includes(clip.interpolation),
        'Invalid clip length or interpolation',
      )
      check(clip.tracks && typeof clip.tracks === 'object' && !Array.isArray(clip.tracks))
      for (const [id, track] of Object.entries(clip.tracks)) {
        check(ids.has(id) && track && typeof track === 'object' && !Array.isArray(track))
        for (const [channel, keys] of Object.entries(track)) {
          check(CHANNELS.includes(channel) && Array.isArray(keys))
          let previous = -1
          for (const k of keys) {
            check(
              ++total <= 1600 &&
                range(k.t, 0, clip.length) &&
                snap(k.t) === k.t &&
                k.t > previous &&
                vector(k.v, ...keyRange[channel]),
              'Invalid key or more than 1,600 keys',
            )
            previous = k.t
          }
        }
      }
    }
  }
  return p
}
export function cellBox(asset, origin, size, color, bone, replace = false) {
  check(
    vector(size, 1, 64, true) &&
      size.reduce((a, b) => a * b, 1) <= LIMIT &&
      vector(origin, -128, 127, true) &&
      isColor(color),
    'Check box size, coordinates and color',
  )
  const occupied = new Map(asset.voxels.map((v) => [coord(v.p), v]))
  let count = 0
  for (let x = 0; x < size[0]; x++)
    for (let y = 0; y < size[1]; y++)
      for (let z = 0; z < size[2]; z++) {
        let p = add(origin, [x, y, z]),
          v = occupied.get(coord(p))
        if (v) {
          if (replace) {
            v.c = color
            v.b = bone
            delete v.f
          }
          continue
        }
        check(asset.voxels.length < LIMIT, 'Too many voxels')
        asset.voxels.push({ p, c: color, b: bone })
        count++
      }
  return count
}
export function bounds(voxels) {
  let min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity]
  if (!voxels.length) return { min: [-1, 0, -1], max: [1, 2, 1], center: [0, 1, 0], size: [2, 2, 2] }
  for (const { p } of voxels)
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], p[i])
      max[i] = Math.max(max[i], p[i] + 1)
    }
  return { min, max, center: mix(min, max, 0.5), size: sub(max, min) }
}
export function parseProject(raw) {
  check(typeof raw === 'string' && raw.length <= PROJECT_BYTES &&
    new TextEncoder().encode(raw).byteLength <= PROJECT_BYTES, 'Project exceeds 16 MiB')
  const p = JSON.parse(raw, (k, v) => {
    check(!['__proto__', 'prototype', 'constructor'].includes(k), 'Unsafe property')
    return v
  })
  return validate(p)
}
export function setPixel(v, face, index, color) {
  const pixels = ((v.f ??= {})[face] ??= Array(16).fill(v.c))
  pixels[index] = color
  if (pixels.every((c) => c === v.c)) delete v.f[face]
}
