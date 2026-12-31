import {
  blankProject,
  check,
  coord,
  FACES,
  CHANNELS,
  sub,
  bounds,
  sampleKeys,
  round,
  validate,
  FPS,
} from './model.js'
import { strToU8 } from 'fflate'
import { png, zip, json } from './archive.js'

function pixel(data, index, color) {
  const n = parseInt(color.slice(1), 16)
  data.set([n >> 16, (n >> 8) & 255, n & 255, 255], index * 4)
}
export function icon(a, project, size = 128) {
  const {
    size: [w, h],
    min,
  } = bounds(a.voxels)
  const unit = (size - 2) / Math.max(w, h)
  const rgba = new Uint8Array(size * size * 4)
  for (const v of a.voxels.slice().sort((a, b) => b.p[2] - a.p[2])) {
    const x = (v.p[0] - min[0] - w / 2) * unit + size / 2,
      y = (min[1] - v.p[1] - 1 + h / 2) * unit + size / 2
    for (let j = Math.floor(y); j < y + unit; j++)
      for (let i = Math.floor(x); i < x + unit; i++) {
        const px = Math.max(0, Math.floor(((i - x) * 4) / unit)),
          py = Math.max(0, Math.floor(((j - y) * 4) / unit))
        pixel(rgba, j * size + i, v.f?.north?.[py * 4 + px] || v.c)
      }
  }
  return png(size, size, rgba, project)
}
// Merge only solid, same-color cells belonging to the same bone. Painted
// faces stay on unit cubes. Each distinct 4x4 pattern gets a padded tile.
export function cuboids(a) {
  const remaining = new Map(a.voxels.map((v) => [coord(v.p), v])),
    out = []
  const painted = (v) => v.f && Object.keys(v.f).length
  for (const v of a.voxels) {
    if (!remaining.has(coord(v.p))) continue
    const [x, y, z] = v.p
    function same(i, j, k) {
      const w = remaining.get([x + i, y + j, z + k].join())
      return w && v.b === w.b && v.c === w.c && !painted(w)
    }
    let w = 1,
      h = 1,
      d = 1
    if (!painted(v)) {
      while (same(w, 0, 0)) w++
      height: while (true) {
        for (let i = 0; i < w; i++) if (!same(i, h, 0)) break height
        h++
      }
      depth: while (true) {
        for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) if (!same(i, j, d)) break depth
        d++
      }
    }
    for (let i = 0; i < w; i++)
      for (let j = 0; j < h; j++)
        for (let k = 0; k < d; k++) remaining.delete([x + i, y + j, z + k].join())
    out.push({ v, size: [w, h, d] })
  }
  return out
}
// Bound all poses, not only the rest mesh, so off-center limbs remain visible.
// Each cuboid travels in a sphere. Translation keys expand its interval;
// a rotating or scaling bone can sweep it about its pivot (including between
// keys). The parent then inherits that sphere. All Studio interpolators stay
// within their endpoint value ranges, and neutral poses are included.
function animatedVisibility(a, boxes, offset, held) {
  const rig = new Map(a.bones.map((b) => {
    const lo = [0, 0, 0], hi = [0, 0, 0]
    let scale = 1, sweeps = false
    for (const clip of Object.values(a.clips)) {
      const t = clip.tracks[b.id]
      if (!t) continue
      for (const { v } of t.position || [])
        v.forEach((n, i) => { lo[i] = Math.min(lo[i], n); hi[i] = Math.max(hi[i], n) })
      for (const { v } of t.scale || []) {
        if (v.some((n) => n !== 1)) sweeps = true
        scale = Math.max(scale, ...v)
      }
      if (t.rotation?.some(({v}) => v.some((n) => n !== 0))) sweeps = true
    }
    return [b.id, { ...b, sweeps, scale, midpoint: lo.map((n,i) => (n + hi[i]) / 2),
      spread: Math.hypot(...sub(hi, lo)) / 2 }]
  }))
  let extent = 0
  for (const { v, size } of boxes) {
    let center = v.p.map((n, i) => n + size[i] / 2)
    let radius = Math.hypot(...size) / 2
    for (let b = rig.get(v.b); b; b = rig.get(b.parent)) {
      if (b.sweeps) {
        radius = b.scale * (radius + Math.hypot(...sub(center, b.pivot)))
        center = b.pivot
      }
      center = center.map((n, i) => n + b.midpoint[i])
      radius += b.spread
    }
    const relative = sub(center, offset)
    // The mount can rotate relative to the grip and the first-person hold
    // animation adds one pixel of translation.
    const reach = held ? Math.hypot(...relative) + 1 : Math.max(...relative.map(Math.abs))
    extent = Math.max(extent, reach + radius)
  }
  // Geometry is in pixels, visibility width/height are full spans in blocks.
  const span = Math.max(4, Math.ceil(extent / 8))
  check(span <= 3.4e38, 'Animated geometry exceeds Bedrock bounds; reduce nested bone scales')
  return span
}
export function geometry(a, name, held = false) {
  const tiles = new Map(),
    patterns = []
  function tile(colors) {
    const key = colors.join('')
    if (!tiles.has(key)) {
      tiles.set(key, patterns.length)
      patterns.push(colors)
    }
    return tiles.get(key)
  }
  const boxes = cuboids(a).map(({ v, size }) => ({
    v,
    size,
    tiles: FACES.map((f) => tile(v.f?.[f] || Array(16).fill(v.c))),
  }))
  const dim = Math.max(32, 2 ** Math.ceil(Math.log2(Math.ceil(Math.sqrt(patterns.length)) * 6)))
  const data = new Uint8Array(dim * dim * 4)
  const location = (n) => [
    1 + (n % Math.floor(dim / 6)) * 6,
    1 + Math.floor(n / Math.floor(dim / 6)) * 6,
  ]
  patterns.forEach((colors, n) => {
    let [u, v] = location(n)
    for (let x = -1; x <= 4; x++)
      for (let y = -1; y <= 4; y++)
        pixel(
          data,
          (v + y) * dim + u + x,
          colors[Math.min(3, Math.max(0, y)) * 4 + Math.min(3, Math.max(0, x))],
        )
  })
  const offset = held ? a.settings.grip : [0, 0, 0]
  let mount = 'nak_mount'
  while (a.bones.some((b) => b.id === mount)) mount += '_'
  const bones = a.bones.map((b) => {
    const parent = b.parent || (held ? mount : null)
    const cubes = boxes
      .filter((box) => box.v.b === b.id)
      .map(({ v, size, tiles }) => {
        const uv = Object.fromEntries(
          FACES.map((face, i) => [face, { uv: location(tiles[i]), uv_size: [4, 4] }]),
        )
        return { origin: sub(v.p, offset), size, uv }
      })
    return {
      name: b.id,
      ...(parent ? { parent } : {}),
      pivot: sub(b.pivot, offset),
      ...(cubes.length ? { cubes } : {}),
    }
  })
  if (held)
    bones.unshift({
      name: mount,
      pivot: [0, 0, 0],
      rotation: [a.settings.angle, 0, 0],
      binding: 'q.item_slot_to_bone_name(context.item_slot)',
    })
  const radius = animatedVisibility(a, boxes, offset, held)
  const description = {
    identifier: 'geometry.' + name,
    texture_width: dim,
    texture_height: dim,
    visible_bounds_width: radius,
    visible_bounds_height: radius,
    visible_bounds_offset: [0, 0, 0],
  }
  return {
    geo: { format_version: '1.16.0', 'minecraft:geometry': [{ description, bones }] },
    texture: png(dim, dim, data),
    mount,
  }
}
function channelKeys(keys, mode) {
  const result = {}
  // Bedrock pre/post values give a true discontinuity at step keys. For
  // cubic easing sample each game tick so preview and export agree there.
  for (const [i, k] of keys.entries()) {
    if (i && mode === 'smooth' && keys[i - 1].v.some((v, j) => v !== k.v[j])) {
      for (let n = Math.round(keys[i - 1].t * FPS) + 1; n < Math.round(k.t * FPS); n++) {
        result[(n / FPS).toFixed(2)] = sampleKeys(keys, n / FPS, mode).map(round)
      }
    }
    result[k.t.toFixed(2)] = mode === 'step' && i ? { pre: keys[i - 1].v, post: k.v } : k.v
  }
  return result
}
export function animations(a, name, held, mount) {
  const animations = {},
    refs = {},
    states = {}
  const condition = held ? 'query.is_using_item' : '!query.is_on_ground',
    special = held ? 'use' : 'air'
  const movement = 'query.modified_move_speed > 0.01'
  for (const [id, clip] of Object.entries(a.clips)) {
    const bones = {}
    for (const [bone, track] of Object.entries(clip.tracks)) {
      const channels = {}
      for (const c of CHANNELS)
        if (track[c]?.length) channels[c] = channelKeys(track[c], clip.interpolation)
      if (Object.keys(channels).length) bones[bone] = channels
    }
    if (!Object.keys(bones).length) bones.root = { rotation: [0, 0, 0] }
    refs[id] = 'animation.' + name + '.' + id
    animations[refs[id]] = {
      loop: clip.loop || 'hold_on_last_frame',
      animation_length: clip.length,
      bones,
    }
    const transitions = []
    if (id !== special) transitions.push({ [special]: condition })
    if (id !== 'walk')
      transitions.push({ walk: (id === special ? '!(' + condition + ') && ' : '') + movement })
    if (id !== 'idle')
      transitions.push({ idle: id === special ? '!(' + condition + ')' : '!(' + movement + ')' })
    states[id] = { animations: [id], transitions, blend_transition: 0.08 }
  }
  if (held) {
    for (const view of ['first', 'third']) {
      refs[view] = 'animation.' + name + '.hold_' + view
      animations[refs[view]] = {
        loop: true,
        bones: {
          [mount]: {
            rotation: [view === 'first' ? -12 : 0, 0, 0],
            position: view === 'first' ? [0, 1, 0] : [0, 0, 0],
          },
        },
      }
    }
  }
  refs.motion = 'controller.animation.' + name + '.motion'
  return {
    animations: { format_version: '1.10.0', animations },
    refs,
    controllers: {
      format_version: '1.10.0',
      animation_controllers: { [refs.motion]: { initial_state: 'idle', states } },
    },
  }
}
function behavior(a, identifier) {
  const s = a.settings
  const components = {
    'minecraft:type_family': { family: [a.id, 'mob'] },
    'minecraft:health': { value: s.health, max: s.health },
    'minecraft:collision_box': { width: s.width, height: s.height },
    'minecraft:physics': { has_gravity: s.gravity, has_collision: true },
    'minecraft:pushable': { is_pushable: true, is_pushable_by_piston: true },
    'minecraft:nameable': {},
    'minecraft:movement': { value: s.speed },
    'minecraft:movement.basic': {},
    'minecraft:navigation.walk': { can_path_over_water: true },
    'minecraft:jump.static': {},
    'minecraft:behavior.float': { priority: 0 },
    ...(s.wander ? { 'minecraft:behavior.random_stroll': { priority: 6, speed_multiplier: 1 } } : {}),
    ...(s.look
      ? {
          'minecraft:behavior.look_at_player': { priority: 7, look_distance: 6, probability: 0.03 },
          'minecraft:behavior.random_look_around': { priority: 8 },
        }
      : {}),
  }
  return {
    format_version: '1.26.0',
    'minecraft:entity': {
      description: { identifier, is_spawnable: true, is_summonable: true, is_experimental: false },
      components,
    },
  }
}
function heldItem(a, identifier, key) {
  const s = a.settings
  const components = {
    'minecraft:display_name': { value: 'item.' + identifier + '.name' },
    'minecraft:icon': { textures: { default: key } },
    'minecraft:max_stack_size': s.stack,
    'minecraft:hand_equipped': true,
  }
  if (s.food)
    Object.assign(components, {
      'minecraft:food': { nutrition: s.nutrition, saturation_modifier: 0.6, can_always_eat: true },
      'minecraft:use_modifiers': { use_duration: s.duration, movement_modifier: 0.35 },
      'minecraft:use_animation': 'eat',
    })
  return {
    format_version: '1.26.0',
    'minecraft:item': { description: { identifier, menu_category: { category: 'items' } }, components },
  }
}
function newUUID() {
  if (crypto.randomUUID) return crypto.randomUUID()
  const data = crypto.getRandomValues(new Uint8Array(16))
  data[6] = (data[6] & 15) | 64
  data[8] = (data[8] & 63) | 128
  return Array.from(
    data,
    (x, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + x.toString(16).padStart(2, '0'),
  ).join('')
}
export function exportAddon(project, uuid = newUUID) {
  const p = validate(project)
  const included = ['entity', 'item'].filter((kind) => p[kind].enabled)
  check(included.length, 'Enable at least one asset')
  for (const kind of included)
    check(p[kind].voxels.length, 'Add voxels to ' + p[kind].name + ' or exclude it')
  const version = [1, 0, 0],
    ids = Array.from({ length: 4 }, uuid)
  check(new Set(ids).size === 4, 'Duplicate pack IDs')
  function manifest(resource) {
    return json({
      format_version: 2,
      header: {
        name: p.title + (resource ? ' • Resources' : ' • Behavior'),
        description: 'Made with Nak Voxel Studio',
        uuid: ids[resource ? 0 : 2],
        version,
        min_engine_version: [1, 26, 0],
        ...(resource ? { pack_scope: 'world' } : {}),
      },
      modules: [{ type: resource ? 'resources' : 'data', uuid: ids[resource ? 1 : 3], version }],
      dependencies: [{ uuid: ids[resource ? 2 : 0], version }],
    })
  }
  // Export only known project fields. Excluded models are omitted from the snapshot.
  const snapshot = blankProject()
  snapshot.title = p.title
  snapshot.namespace = p.namespace
  for (const kind of ['entity', 'item']) {
    if (p[kind].enabled) snapshot[kind] = p[kind]
    else {
      snapshot[kind].enabled = false
      snapshot[kind].id = p[kind].id
    }
  }
  const rp = { 'manifest.json': manifest(true), 'pack_icon.png': icon(p[included[0]], snapshot) }
  const bp = { 'manifest.json': manifest(false), 'pack_icon.png': icon(p[included[0]]) }
  const lang = []
  for (const kind of included) {
    const a = p[kind],
      held = kind === 'item',
      ns = p.namespace,
      id = a.id,
      name = ns + '.' + id,
      key = ns + '_' + id,
      identifier = ns + ':' + id
    const { geo, texture, mount } = geometry(a, name, held)
    const anim = animations(a, name, held, mount)
    const render = 'controller.render.' + name,
      tex = 'textures/' + ns + '/models/entity/' + key
    rp['models/entity/' + key + '.geo.json'] = json(geo)
    rp[tex + '.png'] = texture
    rp['animations/' + key + '.animation.json'] = json(anim.animations)
    rp['animation_controllers/' + key + '.json'] = json(anim.controllers)
    rp['render_controllers/' + key + '.json'] = json({
      format_version: '1.10.0',
      render_controllers: {
        [render]: {
          geometry: 'Geometry.default',
          materials: [{ '*': 'Material.default' }],
          textures: ['Texture.default'],
        },
      },
    })
    const description = {
      identifier,
      materials: { default: 'entity_alphatest' },
      textures: { default: tex },
      geometry: { default: 'geometry.' + name },
      animations: anim.refs,
      scripts: { animate: ['motion'] },
      render_controllers: [render],
    }
    if (held) {
      description.item = { [identifier]: "query.is_owner_identifier_any('minecraft:player')" }
      description.scripts.animate.push(
        { first: 'context.is_first_person == 1.0' },
        { third: 'context.is_first_person == 0.0' },
      )
      rp['attachables/' + key + '.json'] = json({
        format_version: '1.20.30',
        'minecraft:attachable': { description },
      })
      rp['textures/' + ns + '/models/items/' + key + '.png'] = icon(a, undefined, 64)
      rp['textures/item_texture.json'] = json({
        resource_pack_name: ns,
        texture_name: 'atlas.items',
        texture_data: { [key]: { textures: ['textures/' + ns + '/models/items/' + key] } },
      })
      bp['items/' + key + '.json'] = json(heldItem(a, identifier, key))
      lang.push('item.' + identifier + '.name=' + a.name)
    } else {
      description.spawn_egg = { base_color: a.settings.base, overlay_color: a.settings.spot }
      rp['entity/' + key + '.entity.json'] = json({
        format_version: '1.26.0',
        'minecraft:client_entity': { description },
      })
      bp['entities/' + key + '.json'] = json(behavior(a, identifier))
      lang.push(
        'entity.' + identifier + '.name=' + a.name,
        'item.spawn_egg.entity.' + identifier + '.name=Spawn ' + a.name,
      )
    }
  }
  rp['texts/languages.json'] = json(['en_US'])
  rp['texts/en_US.lang'] = strToU8(lang.join('\n') + '\n')
  return zip({ [p.namespace + '_rp.mcpack']: zip(rp), [p.namespace + '_bp.mcpack']: zip(bp) })
}
