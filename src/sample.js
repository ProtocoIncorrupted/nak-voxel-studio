import { blankProject, cellBox, coord, putKey, validate } from './model.js'

// Original voxel sculptures. Each call places a block of individually editable cells.
export function sampleProject() {
  const p = blankProject()
  Object.assign(p, { title: 'Ember Grove', namespace: 'nak_grove' })
  const a = p.entity,
    i = p.item
  Object.assign(a, { name: 'Ember Fox', id: 'ember_fox' })
  Object.assign(i, { name: 'Sunberry Pop', id: 'sunberry_pop', enabled: true })
  const bone = (id, pivot, parent = 'body') => a.bones.push({ id, parent, pivot })
  bone('body', [0, 6, 1], 'root')
  bone('head', [0, 9, -3])
  bone('ear_l', [-4, 15, -4], 'head')
  bone('ear_r', [4, 15, -4], 'head')
  bone('scarf', [0, 8, -3])
  for (const [id, x, z] of [
    ['paw_fl', -2.5, -1.5],
    ['paw_fr', 2.5, -1.5],
    ['paw_bl', -2.5, 5.5],
    ['paw_br', 2.5, 5.5],
  ])
    bone(id, [x, 5, z])
  bone('tail', [0, 6, 7])
  const fur = '#ff8139',
    warm = '#f56328',
    light = '#ffac52',
    dusk = '#c34329',
    brown = '#6d3034',
    ink = '#241e30',
    cream = '#fff1ce',
    white = '#fffbec',
    amber = '#ffc442',
    peach = '#ff9476',
    sea = '#18c2af',
    deep = '#167787'
  let group = 'body'
  // Sparse construction avoids quadratic map rebuilding when applying detail.
  const cells = new Map()
  function box(x, y, z, w, h, d, c) {
    for (let X = x; X < x + w; X++)
      for (let Y = y; Y < y + h; Y++)
        for (let Z = z; Z < z + d; Z++) {
          const p = [X, Y, Z]
          cells.set(coord(p), { p, b: group, c })
        }
  }
  box(-4, 4, -3, 8, 6, 10, fur)
  box(-3, 3, -3, 6, 2, 10, cream)
  box(-3, 9, -2, 6, 1, 8, warm)
  box(-3, 4, -4, 6, 3, 1, cream)
  box(-2, 3, -4, 4, 3, 1, white)
  box(3, 6, 4, 1, 2, 2, light)
  box(3, 6, 2, 1, 1, 1, light)
  for (const side of [-1, 1]) {
    for (const front of [true, false]) {
      group = 'paw_' + (front ? 'f' : 'b') + (side === 1 ? 'r' : 'l')
      let x = side < 0 ? -4 : 1,
        z = front ? -3 : 4
      box(x, 0, z, 3, 5, 3, warm)
      box(x, 1, z, 3, 2, 3, brown)
      box(x, 0, z - 1, 3, 2, 4, '#472735')
      box(x, 1, z - 1, 2, 1, 1, '#62313b')
    }
  }
  group = 'tail'
  box(-2, 4, 7, 5, 4, 3, dusk)
  box(-1, 5, 9, 6, 5, 3, warm)
  box(2, 6, 10, 6, 6, 4, fur)
  box(4, 8, 9, 5, 5, 5, fur)
  box(5, 9, 9, 4, 2, 1, light)
  box(6, 11, 9, 4, 4, 5, cream)
  box(7, 14, 10, 3, 2, 4, white)
  box(8, 16, 11, 2, 1, 3, white)
  group = 'scarf'
  box(-5, 7, -5, 10, 2, 6, deep)
  box(-5, 8, -6, 10, 1, 7, sea)
  box(-4, 7, -6, 8, 1, 1, '#169e9c')
  box(-1, 6, -7, 2, 2, 1, amber)
  box(-1, 7, -7, 1, 1, 1, white)
  box(4, 7, 0, 2, 2, 2, sea)
  box(4, 6, 2, 2, 2, 2, '#169e9c')
  box(4, 5, 4, 2, 2, 1, sea)
  group = 'head'
  box(-6, 9, -9, 12, 7, 8, fur)
  box(-5, 16, -8, 10, 1, 7, light)
  box(-5, 15, -9, 10, 1, 1, light)
  box(-6, 9, -9, 12, 2, 7, cream)
  box(-7, 10, -8, 14, 2, 6, cream)
  box(-7, 12, -7, 14, 1, 4, fur)
  box(-6, 12, -9, 12, 1, 6, fur)
  box(-3, 9, -10, 6, 2, 2, white)
  box(-2, 10, -11, 4, 2, 2, white)
  box(-1, 11, -12, 2, 1, 2, ink)
  box(-1, 10, -11, 2, 1, 1, '#d48065')
  for (const side of [-1, 1]) {
    group = 'head'
    const m = (x, w = 1) => (side < 0 ? -x - w : x)
    box(m(4, 2), 11, -9, 2, 1, 1, cream)
    box(m(5), 12, -9, 1, 1, 1, light)
    box(m(4, 2), 10, -9, 2, 1, 1, peach)
    box(m(2, 2), 11, -9, 2, 3, 1, ink)
    box(m(2), 11, -9, 1, 1, 1, '#80423b')
    box(m(2), 13, -9, 1, 1, 1, white)
    box(m(3, 2), 14, -9, 2, 1, 1, cream)
    box(m(5), 13, -9, 1, 1, 1, warm)
    box(m(5), 13, -4, 1, 2, 2, warm)
    group = side < 0 ? 'ear_l' : 'ear_r'
    box(m(2, 4), 16, -7, 4, 3, 4, warm)
    box(m(3, 3), 19, -7, 3, 2, 3, brown)
    box(m(4, 2), 21, -7, 2, 1, 3, ink)
    box(m(3, 2), 16, -7, 2, 3, 1, peach)
    box(m(4), 19, -7, 1, 1, 1, peach)
    box(m(3, 2), 16, -7, 2, 1, 1, cream)
  }
  a.voxels = [...cells.values()]
  function wave(clip, id, ch, frames) {
    const c = a.clips[clip]
    frames.forEach((v, k) => putKey(c, id, ch, (c.length * k) / (frames.length - 1), v))
  }
  a.clips.idle.interpolation = 'smooth'
  wave('idle', 'body', 'position', [
    [0, 0, 0],
    [0, 0.38, 0],
    [0, 0, 0],
  ])
  wave('idle', 'head', 'rotation', [
    [0, 0, 0],
    [4, -10, -5],
    [0, 0, 0],
    [-3, 10, 5],
    [0, 0, 0],
  ])
  wave('idle', 'head', 'position', [
    [0, 0, 0],
    [0, 0.35, 0],
    [0, 0, 0],
  ])
  wave('idle', 'head', 'scale', [
    [1, 1, 1],
    [1.018, 1.02, 1.018],
    [1, 1, 1],
  ])
  wave('idle', 'tail', 'rotation', [
    [0, -12, 0],
    [0, 17, 0],
    [0, -12, 0],
  ])
  wave('idle', 'ear_r', 'rotation', [
    [0, 0, 0],
    [0, 0, 0],
    [10, 0, -14],
    [0, 0, 0],
    [0, 0, 0],
  ])
  a.clips.walk.length = 0.8
  for (const [j, id] of ['paw_fl', 'paw_fr', 'paw_br', 'paw_bl'].entries()) {
    let r = j % 2 ? 31 : -31
    wave('walk', id, 'rotation', [
      [r, 0, 0],
      [-r, 0, 0],
      [r, 0, 0],
    ])
  }
  wave('walk', 'body', 'position', [
    [0, 0, 0],
    [0, 0.5, 0],
    [0, 0, 0],
    [0, 0.5, 0],
    [0, 0, 0],
  ])
  wave('walk', 'head', 'rotation', [
    [4, 0, 0],
    [-4, 0, 0],
    [4, 0, 0],
  ])
  wave('walk', 'tail', 'rotation', [
    [0, 14, 0],
    [0, -14, 0],
    [0, 14, 0],
  ])
  wave('air', 'body', 'rotation', [
    [-9, 0, 0],
    [6, 0, 0],
    [-9, 0, 0],
  ])
  wave('air', 'paw_fr', 'rotation', [
    [-30, 0, 0],
    [-16, 0, 0],
    [-30, 0, 0],
  ])
  wave('air', 'paw_fl', 'rotation', [
    [-30, 0, 0],
    [-16, 0, 0],
    [-30, 0, 0],
  ])
  i.bones.push({ id: 'berry', parent: 'root', pivot: [0, 7, 0] })
  cellBox(i, [-1, 0, -1], [2, 8, 2], cream, 'root')
  const rows = [
    '...gg..',
    '..gGgg.',
    '..rg...',
    '.roooy.',
    'rwooooy',
    'rwooooy',
    'rooooor',
    '.rrorr.',
    '..rrr..',
  ]
  const colors = { g: deep, G: sea, r: '#c72d54', o: '#fa5841', y: amber, w: white }
  rows.forEach((row, y) =>
    [...row].forEach((c, x) => {
      if (c !== '.') cellBox(i, [x - 3, 15 - y, -2], [1, 1, 4], colors[c], 'berry', true)
    }),
  )
  for (const [id, values] of Object.entries({
    idle: [0, 5, 0],
    walk: [-13, 13, -13],
    use: [0, -42, -28, -42, 0],
  })) {
    const c = i.clips[id]
    values.forEach((x, k) =>
      putKey(c, 'root', 'rotation', (c.length * k) / (values.length - 1), [
        x,
        0,
        id === 'idle' ? x : 0,
      ]),
    )
  }
  putKey(i.clips.use, 'berry', 'scale', 0, [1, 1, 1])
  putKey(i.clips.use, 'berry', 'scale', 0.5, [0.78, 0.8, 0.8])
  putKey(i.clips.use, 'berry', 'scale', 1, [1, 1, 1])
  return validate(p)
}
