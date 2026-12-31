import {
  $,
  $$,
  icon,
  esc,
  button as btn,
  pick,
  cap,
  pretty,
  labels,
  symbols,
  axisFields,
  line,
  toggle,
  input,
  markup,
} from './ui.js'
import {
  blankProject,
  newAsset,
  check,
  clamp,
  snap,
  round,
  pose,
  putKey,
  validate,
  parseProject,
  FACES,
  CHANNELS,
  FPS,
  palette,
  keyRange,
  isColor,
  validID,
  cellBox,
  coord,
  add,
  sub,
  bounds,
  renameBone,
  descendants,
  setPixel,
} from './model.js'
import { Renderer, surface, hiddenBones, faces, camera, DEFAULT_FOV, axisDrag } from './space.js'
import { sampleProject } from './sample.js'
import { exportAddon, geometry } from './bedrock.js'
import { importAddon } from './archive.js'
import { voxelize } from './glb.js'
import { localRequest, plan, recipe } from './agent.js'
import { editorBridge } from './mcp-ui.js'

document.body.innerHTML = markup()
const scene = $('#scene'),
  renderer = new Renderer(scene),
  modal = $('dialog'),
  popup = $('#popup')
let project = blankProject(),
  kind = 'entity',
  mode = 'Model',
  tool = 'add',
  bone = 'root',
  clip = 'idle',
  time = 0,
  playing = false
let selected = new Set(),
  hidden = new Set(),
  collapsed = new Set(),
  pixelFace = null,
  hover = null,
  outline = false,
  grid = true,
  color = palette[0]
let cam = camera(project.entity),
  mesh,
  stack = [],
  redo = [],
  documentState = { saved: JSON.stringify(project) },
  dirty = false,
  raf = 0,
  drag = null,
  selectionGroup = '',
  lastPlayed = 0,
  portrait = null,
  portraitKey = null
const asset = () => project[kind],
  boneData = () => asset().bones.find((b) => b.id === bone)
const activeClip = () => asset().clips[clip],
  displayedClip = () => drag?.preview || activeClip(),
  current = () => pose(displayedClip(), bone, time)
const affected = () => asset().voxels.filter((v, i) => (selected.size ? selected.has(i) : v.b === bone))
const atKey = (channel) => displayedClip().tracks[bone]?.[channel]?.find((k) => k.t === snap(time))
const title = (text, items = '', symbol = '') =>
  `<div class="panelTitle">${icon(symbol, 17)}<h2>${esc(text)}</h2>${items}</div>`
const section = (text, content, items = '') =>
  `<section class="section">${title(text, items)}${content}</section>`
let mcpRevision = 0
const bridge = editorBridge(() => ({
  revision: [mcpRevision, kind, bone, clip].join(':'),
  project: { title: project.title, namespace: project.namespace },
  asset: { kind, name: asset().name, id: asset().id, voxelCount: asset().voxels.length,
    bones: asset().bones.map(({id,parent,pivot}) => ({id,parent,pivot})),
    clips: Object.fromEntries(Object.entries(asset().clips).map(([id,c]) => [id,c.length])) },
  selectedBone: bone, selectedClip: clip,
}), toast)
const toolsets = {
  Model: [
    ['select', 'MousePointer2', 'Select · V'],
    ['boxSelect', 'SquareDashed', 'Box select · B'],
    ['add', 'SquarePlus', 'Add voxel · A'],
    ['erase', 'Eraser', 'Erase voxel · E'],
    ['position', 'Move', 'Move · G'],
    ['pivot', 'Target', 'Move pivot · P'],
    ['pan', 'Hand', 'Pan · H'],
  ],
  Paint: [
    ['pixel', 'Pencil', 'Pixel brush · D'],
    ['voxel', 'Box', 'Paint voxel · V'],
    ['fill', 'PaintBucket', 'Fill connected color · F'],
    ['pipette', 'Pipette', 'Pick color · I'],
    ['reset', 'Eraser', 'Erase pixel · E'],
    ['pan', 'Hand', 'Pan · H'],
  ],
  Animate: [
    ['select', 'MousePointer2', 'Select bone · V'],
    ['position', 'Move', 'Move · G'],
    ['rotation', 'Rotate3d', 'Rotate · R'],
    ['scale', 'Scaling', 'Scale · S'],
    ['pivot', 'Target', 'Move pivot · P'],
    ['pan', 'Hand', 'Pan · H'],
  ],
  Behavior: [
    ['select', 'MousePointer2', 'Select bone · V'],
    ['pan', 'Hand', 'Pan · H'],
  ],
}
let toastTimer
function toast(message, error = false) {
  const el = $('#toast')
  el.textContent = String(message)
  el.classList.toggle('error', error)
  el.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (el.hidden = true), error ? 5200 : 2600)
}
function problem(err) {
  const message = err instanceof Error ? err.message : String(err)
  if (modal.open && $('#dialogError')) $('#dialogError').textContent = message
  else toast(message, true)
}
function saveState() {
  return {
    raw: JSON.stringify(project),
    documentState,
    kind,
    bone,
    clip,
    time,
    mode,
    tool,
    outline,
    selected: [...selected],
    hidden: [...hidden],
    collapsed: [...collapsed],
    pixelFace: pixelFace && { ...pixelFace },
  }
}
function historyPush(state) {
  stack.push(state)
  let size = stack.reduce((sum, e) => sum + e.raw.length, 0)
  while (stack.length > 60 || (size > 20000000 && stack.length > 1)) size -= stack.shift().raw.length
  redo = []
}
function commit(before, redraw = true) {
  try {
    validate(project)
    const raw = JSON.stringify(project)
    if (raw !== before.raw) {
      mcpRevision++
      historyPush(before)
    }
    dirty = documentState.saved !== raw
    mesh = null
    if (redraw) render()
  } catch (err) {
    restore(before)
    throw err
  }
}
function change(fn, redraw = true) {
  stop()
  const prior = saveState()
  try {
    fn()
  } catch (e) {
    restore(prior)
    throw e
  }
  commit(prior, redraw)
}
function restore(s) {
  const refit =
    s.kind !== kind ||
    s.mode !== mode ||
    s.raw.length < JSON.stringify(project).length / 2 ||
    s.raw.length > JSON.stringify(project).length * 2
  mcpRevision++
  project = JSON.parse(s.raw)
  if (documentState !== s.documentState) selectionGroup = ''
  documentState = s.documentState
  dirty = documentState.saved !== s.raw
  kind = s.kind
  mode = s.mode
  bone = s.bone
  clip = s.clip
  time = s.time
  resetView(refit)
  selected = new Set(s.selected)
  hidden = new Set(s.hidden)
  collapsed = new Set(s.collapsed)
  pixelFace = s.pixelFace && { ...s.pixelFace }
  tool = s.tool
  outline = s.outline
  render()
}
function resetView(refit = true) {
  stop()
  selected.clear()
  hidden.clear()
  collapsed.clear()
  outline = false
  hover = null
  pixelFace = null
  mesh = null
  tool = toolsets[mode][0][0]
  if (refit) cam = camera(asset())
}
function setMode(next) {
  stop()
  mode = next
  tool = toolsets[mode][0][0]
  hover = null
  if (next !== 'Model') selected.clear()
  render()
}
function switchAsset(next) {
  kind = next
  bone = 'root'
  clip = 'idle'
  time = 0
  resetView()
  render()
}
function load(p, unchanged, preferredKind) {
  validate(p)
  historyPush(saveState())
  mcpRevision++
  project = p
  kind = preferredKind || (p.entity.enabled ? 'entity' : 'item')
  bone = asset().bones.some((b) => b.id === 'head') ? 'head' : 'root'
  clip = 'idle'
  mode = asset().voxels.length ? 'Animate' : 'Model'
  time = 0
  documentState = { saved: unchanged ? JSON.stringify(p) : null }
  selectionGroup = unchanged ? 'Project opened' : ''
  dirty = JSON.stringify(p) !== documentState.saved
  resetView()
  if (!asset().voxels.length) tool = 'add'
  render()
}
function chooseBone(id, highlight = true) {
  if (!asset().bones.some((b) => b.id === id)) return
  bone = id
  outline = highlight
  selected.clear()
  let b = boneData()
  while (b.parent) {
    collapsed.delete(b.parent)
    b = asset().bones.find((x) => x.id === b.parent)
  }
}
function draw() {
  if (!mesh) mesh = surface(asset(), hidden)
  const gizmo = ['position', 'rotation', 'scale', 'pivot'].includes(tool)
  renderer.draw(asset(), mesh, cam, {
    clip: mode === 'Animate' ? displayedClip() : null,
    time,
    grid,
    playing,
    selected,
    hover,
    face: mode === 'Paint' ? activeFace() : null,
    outline: !playing && outline && !selected.size && mode !== 'Paint' ? bone : null,
    gizmo: gizmo ? bone : null,
    center:
      tool === 'position' && mode === 'Model' && affected().length ? bounds(affected()).center : null,
  })
}
function requestDraw() {
  if (!raf)
    raf = requestAnimationFrame(() => {
      raf = 0
      draw()
    })
}
function thumbnail(canvas, a) {
  const key = JSON.stringify(a.voxels)
  if (key !== portraitKey) {
    portrait = document.createElement('canvas')
    new Renderer(portrait).draw(a, surface(a), camera(a), { width: 96, height: 96, thumbnail: true })
    portraitKey = key
  }
  canvas.width = canvas.height = 96
  canvas.getContext('2d').drawImage(portrait, 0, 0)
}
// Panel controls are recreated after edits. Match by action within the same
// panel so duplicate tools in other panels never receive keyboard focus.
function updatePanel(panel, html) {
  const focused = document.activeElement
  const action = panel.contains(focused) && focused.dataset.do
  const marker = panel.contains(focused) && focused.dataset.marker
  panel.innerHTML = html
  if (!action && !marker) return
  const next = [...panel.querySelectorAll('button:enabled')].find((b) =>
    action ? b.dataset.do === action : b.dataset.marker === marker,
  )
  if (next?.getClientRects().length) next.focus({ preventScroll: true })
}

function render() {
  if (!modal.open) closeMenu()
  if (!boneData()) bone = 'root'
  if (!activeClip()) clip = 'idle'
  time = clamp(time, 0, activeClip().length)
  document.body.dataset.mode = mode
  document.title = project.title + ' · Nak Voxel Studio'
  $('#title').textContent = project.title
  $$('nav button').forEach((el) => el.classList.toggle('active', el.dataset.do === 'mode:' + mode))
  renderLeft()
  renderRight()
  renderTimeline()
  renderTools()
  renderStatus()
  requestDraw()
}
function renderStatus() {
  $('#stats').innerHTML =
    `<b><i></i>Bedrock Edition</b><span>${icon('Box', 13)} ${asset().voxels.length.toLocaleString('en-US')} ${asset().voxels.length === 1 ? 'voxel' : 'voxels'}</span><span>${icon('Bone', 13)} ${asset().bones.length} bones</span>`
  $('#status').innerHTML = dirty
    ? btn('save', 'Save', 'Save changes', 'Download project · Ctrl+S')
    : `<span>${icon('CircleDot', 12)} ${selectionGroup || 'Local project'}</span>`
  $('#history').innerHTML =
    btn('undo', 'Undo2', '', 'Undo · Ctrl+Z', '', stack.length ? '' : 'disabled') +
    btn('redo', 'Redo2', '', 'Redo · Ctrl+Shift+Z', '', redo.length ? '' : 'disabled')
}
function renderLeft() {
  const a = asset(),
    container = $('#left'),
    old = $('.tree')?.scrollTop || 0
  const assetButton = `<button class="asset" data-do="assets" aria-label="Switch asset"><canvas id="thumb"></canvas><div><b>${esc(a.name)}</b><small>${labels[kind]}${a.enabled ? '' : ' · Excluded'}</small></div>${icon('ChevronsUpDown')}</button>`
  function row(b, depth = 0) {
    let kids = a.bones.filter((x) => x.parent === b.id),
      fold = collapsed.has(b.id),
      visible = !hidden.has(b.id)
    return (
      `<div class="treeRow ${bone === b.id ? 'selected' : ''} ${visible ? '' : 'dim'}" style="--indent:${Math.min(depth, 5)}" data-bone="${b.id}">
   ${kids.length ? btn('fold:' + b.id, fold ? 'ChevronRight' : 'ChevronDown', '', 'Toggle ' + b.id, 'twist') : '<i class="twist"></i>'}
   <button data-do="bone:${b.id}" title="Select ${b.id}">${icon(depth ? 'Bone' : 'Boxes', 15)}<span>${esc(pretty(b.id))}</span></button>
   ${btn('eye:' + b.id, visible ? 'Eye' : 'EyeOff', '', (visible ? 'Hide ' : 'Show ') + b.id, 'eye')}</div>` +
      (fold ? '' : kids.map((k) => row(k, depth + 1)).join(''))
    )
  }
  let controls = title('Outliner', btn('newBone', 'Plus', '', 'Add bone'), 'Layers')
  let clips = `<div class="clipList">${title('Clips', '<small>3</small>', 'Film')}
 ${Object.entries(a.clips)
   .map(
     ([name, c]) =>
       `<button data-do="clip:${name}" class="${name === clip ? 'selected' : ''}">${icon(symbols[name])}${labels[name]}<small>${c.length.toFixed(2)} s</small></button>`,
   )
   .join('')}</div>`
  const paletteBox = `<div class="palette">${title('Palette', btn('tool:pipette', 'Pipette', '', 'Pick a color'), 'SwatchBook')}
 <div class="swatches">${palette.map((c) => `<button style="background:${c}" data-do="swatch:${c}" aria-label="${c}" class="${c === color ? 'chosen' : ''}"></button>`).join('')}</div>
 <div class="customColor">${input('color', color, 'color', 'aria-label="Custom color"')}${input('hex', color.toUpperCase(), 'text', 'maxlength="7" aria-label="Color hex"')}</div></div>`
  updatePanel(
    container,
    controls +
      assetButton +
      `<div class="rigHeader">Rig <small>${a.bones.length}</small>${btn('allEyes', 'Eye', '', 'Show all bones')}</div><div class="tree">${row(a.bones[0])}</div>` +
      (['Model', 'Paint'].includes(mode) ? paletteBox : clips),
  )
  $('.tree').scrollTop = old
  thumbnail($('#thumb'), a)
}
function renderTools() {
  updatePanel(
    $('#tools'),
    toolsets[mode]
      .map(([id, symbol, label]) => btn('tool:' + id, symbol, '', label, tool === id ? 'chosen' : ''))
      .join(''),
  )
  updatePanel(
    $('#viewMode'),
    `<button data-do="camera" aria-label="Camera view and field of view: ${viewName()}" title="Camera view and field of view">${icon('Box', 15)} ${viewName()} ${icon('ChevronDown', 13)}</button>`,
  )
  $('#tips').innerHTML =
    `<span>${icon('Mouse', 14)} Orbit</span><span><kbd>Shift</kbd> Pan</span><span>Scroll to zoom</span>`
  updatePanel(
    $('#zoom'),
    btn('grid', 'Grid3x3', '', 'Toggle grid', grid ? 'enabled' : '') +
      '<i></i>' +
      btn('zoomOut', 'Minus', '', 'Zoom out') +
      btn('resetZoom', '', Math.round(cam.zoom * 100) + '%', 'Reset zoom') +
      btn('zoomIn', 'Plus', '', 'Zoom in') +
      '<i></i>' +
      btn('fit', 'Scan', '', 'Frame model · Home'),
  )
  $('#empty').innerHTML = asset().voxels.length
    ? ''
    : `<b>Start your model</b><p>Place your first voxel at the origin.</p><div>${btn('firstVoxel', 'Box', 'Add first voxel', '', 'primary')}${btn('examples', 'Boxes', 'Examples')}</div>`
  const text = {
    add: 'Click a face or the ground to add',
    erase: 'Drag across voxels to erase',
    boxSelect: 'Drag to select through the model · Shift adds',
    pivot: 'Drag an axis to move the pivot',
    position: 'Drag an axis to move',
    scale: 'Drag an axis to scale',
    rotation: 'Drag an axis to rotate',
    pixel: 'Draw directly on a voxel face',
    reset: 'Restore the base color',
    voxel: 'Paint a whole voxel',
    fill: 'Fill matching neighbors',
    pipette: 'Pick a pixel from the model',
  }[tool]
  $('#actionHint').textContent = text || ''
  $('#actionHint').hidden = !text
  scene.style.cursor = ['pan', 'select'].includes(tool) ? 'grab' : 'crosshair'
  axes()
}
function viewName() {
  if (cam.lens === 'perspective') return 'Perspective · ' + cam.fov + '°'
  if (cam.pitch === 90) return 'Top'
  if (cam.pitch === -90) return 'Bottom'
  if (cam.pitch === 0)
    return (
      { 0: 'Front', 90: 'Right', 180: 'Back', 270: 'Left' }[((cam.yaw % 360) + 360) % 360] ||
      'Orthographic'
    )
  return 'Orthographic'
}
function axes() {
  const y = (cam.yaw * Math.PI) / 180,
    p = (cam.pitch * Math.PI) / 180
  const points = [
    [Math.cos(y), Math.sin(y) * Math.sin(p), Math.sin(y) * Math.cos(p)],
    [0, -Math.cos(p), Math.sin(p)],
    [Math.sin(y), -Math.cos(y) * Math.sin(p), -Math.cos(y) * Math.cos(p)],
  ]
  $('#axes').innerHTML =
    `<svg viewBox="0 0 90 90">${points.map(([x, y], i) => `<line x1="${45 - x * 29}" x2="${45 + x * 29}" y1="${45 - y * 29}" y2="${45 + y * 29}" stroke="currentColor" opacity=".64" stroke-width="1.7" class="ax${i}"/>`).join('')}</svg>` +
    points
      .flatMap(([x, y, z], i) =>
        [1, -1].map(
          (sign) =>
            `<button class="ax${i} ${sign > 0 ? 'positive' : 'negative'}" data-do="view:${(sign > 0 ? ['right', 'top', 'back'] : ['left', 'bottom', 'front'])[i]}" title="View ${sign > 0 ? '+' : '−'}${'XYZ'[i]}" style="left:${45 + sign * 29 * x}px;top:${45 + sign * 29 * y}px;z-index:${10 + Math.round(8 * z * sign)}">${sign > 0 ? 'XYZ'[i] : ''}</button>`,
        ),
      )
      .join('')
}

function renderRight() {
  const a = asset(),
    b = boneData(),
    c = activeClip(),
    s = a.settings,
    r = $('#right'),
    scroll = r.scrollTop
  const settings = title(
    'Inspector',
    btn('properties', 'Settings2', '', 'Project settings'),
    'SlidersHorizontal',
  )
  const excluded = descendants(a, bone)
  const parents = Object.fromEntries(
    a.bones.filter((x) => !excluded.has(x.id)).map((x) => [x.id, pretty(x.id)]),
  )
  const rig = `<section class="section boneProps"><div class="boneTitle">${icon('Bone', 17)}<b>${esc(pretty(bone))}</b>${btn('boneMenu', 'Ellipsis', '', 'Bone options')}</div>
 ${line('Parent', b.parent ? pick('parent', b.parent, parents, 'Parent bone') : '<small>Root bone</small>')}
 <div class="sub">Pivot ${btn('centerPivot', 'LocateFixed', '', 'Center pivot on voxels')}</div>${axisFields('pivot', b.pivot, 0.5)}</section>`
  let content = ''
  if (mode === 'Animate') {
    content =
      rig +
      section(
        'Transform',
        CHANNELS.map(
          (ch) =>
            `<div class="channel"><div class="sub">${labels[ch]}${btn('key:' + ch, 'Diamond', '', 'Toggle ' + ch + ' key', 'key ' + (atKey(ch) ? 'keyed' : ''))}</div>${axisFields(ch, current()[ch], ch === 'rotation' ? 1 : 0.1)}</div>`,
        ).join(''),
        btn('resetPose', 'RotateCcw', '', 'Reset pose at this frame'),
      ) +
      section(
        'Clip settings',
        line(
          'Duration',
          input(
            'length',
            c.length,
            'number',
            'min="0.1" max="20" step="0.05" title="Duration in seconds"',
          ),
        ) +
          line(
            'Interpolation',
            pick('interpolation', c.interpolation, {
              linear: 'Linear',
              smooth: 'Smooth',
              step: 'Step',
            }),
          ) +
          toggle('loop', c.loop, 'Loop playback') +
          (CHANNELS.some((ch) => c.tracks[bone]?.[ch]?.length)
            ? btn(
                'keyTiming',
                'Diamond',
                'Edit key timing',
                'Edit key timing by channel and frame number',
                'soft',
              )
            : '') +
          `<p class="note">${clipHint()}</p>`,
      )
  } else if (mode === 'Model') {
    const vox = affected(),
      bb = bounds(vox)
    content =
      rig +
      section(
        selected.size ? 'Selection' : 'Bone voxels',
        `<div class="miniStats"><strong>${vox.length}</strong> voxels <small>${vox.length ? bb.size.join(' × ') : '—'}</small></div>
  ${
    vox.length
      ? `<div class="sub">Position <small>Min corner</small></div>${axisFields('corner', bb.min, 1)}
   <div class="sub">Rotate 90°</div><div class="row">${['X', 'Y', 'Z'].map((x, i) => btn('turn:' + i, 'RotateCw', x, 'Rotate about ' + x, 'ax' + i)).join('')}</div>`
      : ''
  }
  ${
    selected.size
      ? `<div class="sub">Assign to bone</div><div class="row">${pick('assign', '', { '': 'Choose bone…', ...Object.fromEntries(a.bones.map((b) => [b.id, pretty(b.id)])) })}${btn('newBone', 'Plus', '', 'Create bone from selection')}</div>
  <div class="row">${btn('clearSelection', 'X', 'Clear')}${btn('deleteCells', 'Trash2', 'Delete', '', 'danger')}</div>`
      : btn('selectAll', 'SquareDashed', 'Select bone voxels', '', 'wide')
  }
  `,
      ) +
      section(
        'Build',
        `<div class="row">${btn('box', 'Box', 'Add box', '', 'primary')}${btn('glb', 'Import', 'GLB')}</div><p class="note">Click to select a voxel. Shift-click to add more, then assign the group to a bone.</p>`,
      )
  } else if (mode === 'Paint') {
    const face = activeFace()
    const v = face && a.voxels[face.index],
      id = face && FACES[face.face]
    const colors = v?.f?.[id] || Array(16).fill(v?.c || '#333544')
    content =
      section(
        'Pixel brush',
        `<div class="activePaint"><i style="background:${color}"></i><div>${color.toUpperCase()}<small>${toolsets.Paint.find((x) => x[0] === tool)?.[2].split(' ·')[0]}</small></div></div>
  <p class="note">Paint on the model or edit a single face below. Hold Alt to sample a color.</p>`,
      ) +
      section(
        'Face editor',
        `<div class="line">${face ? pick('face', id, Object.fromEntries(FACES.map((f) => [f, cap(f)]))) : '<span>Click a voxel first</span>'}<small>4 × 4</small></div>
   ${v ? `<div class="faceTarget">${esc(pretty(v.b))} · (${v.p.join(', ')})</div>` : ''}
   <div id="pixels">${colors.map((c, k) => `<button data-do="pixel:${k}" style="background:${c}" aria-label="Pixel ${k + 1}" ${face ? '' : 'disabled'}></button>`).join('')}</div>
   ${face ? `<div class="row">${btn('paintFace', 'PaintBucket', 'Fill face')}${btn('clearFace', 'Eraser', 'Reset')}</div>` : ''}`,
      ) +
      section('Texture atlas', btn('texture', 'ImageDown', 'Save PNG', '', 'wide'))
  } else {
    content =
      section(
        labels[kind],
        line('Name', input('name', a.name, 'text', 'maxlength="48"')) +
          line('ID', input('id', a.id, 'text', 'maxlength="32"')) +
          toggle('enabled', a.enabled, 'Include in add-on'),
      ) +
      (kind === 'entity'
        ? section(
            'Behavior',
            line('Health', input('health', s.health, 'number', 'min="1" max="1024"')) +
              line('Move speed', input('speed', s.speed, 'number', 'step="0.01" min="0" max="1"')) +
              toggle('wander', s.wander, 'Wander') +
              toggle('look', s.look, 'Look at players') +
              toggle('gravity', s.gravity, 'Gravity'),
          ) +
          section(
            'Collision box',
            line('Width', input('width', s.width, 'number', 'step="0.1"')) +
              line('Height', input('height', s.height, 'number', 'step="0.1"')),
          ) +
          section(
            'Spawn egg',
            line('Base', input('base', s.base, 'color')) + line('Spots', input('spot', s.spot, 'color')),
          )
        : section(
            'Item properties',
            line('Stack size', input('stack', s.stack, 'number', 'min="1" max="64"')) +
              toggle('food', s.food, 'Edible') +
              (s.food
                ? line('Nutrition', input('nutrition', s.nutrition, 'number')) +
                  line('Use seconds', input('duration', s.duration, 'number', 'step="0.1"'))
                : '') +
              '<p class="note">Use is triggered by eating. Decorative items have no use action.</p>',
          ) +
          section(
            'Attachable',
            '<div class="sub">Hand grip</div>' +
              axisFields('grip', s.grip, 0.5) +
              line('Angle X (°)', input('angle', s.angle, 'number')) +
              '<p class="note">Player hand offset and rotation apply on export. Verify both camera views in Bedrock.</p>',
          ))
  }
  updatePanel(r, settings + content)
  r.scrollTop = scroll
}
function clipHint() {
  if (clip === 'idle') return 'Plays at rest.'
  if (clip === 'walk') return 'Plays while moving.'
  if (clip === 'air') return 'Takes priority off the ground.'
  return asset().settings.food
    ? 'Takes priority while the item is in use.'
    : 'Enable Edible in Behavior for a use action.'
}
function renderTimeline() {
  const tl = $('#timeline')
  if (mode !== 'Animate') {
    tl.innerHTML = ''
    return
  }
  const c = activeClip()
  const opts = Object.fromEntries(Object.keys(asset().clips).map((id) => [id, labels[id]]))
  const transport =
    btn('start', 'SkipBack', '', 'Jump to start') +
    btn('prev', 'ChevronRight', '', 'Previous key', 'prev') +
    btn('play', playing ? 'Pause' : 'Play', '', playing ? 'Pause' : 'Play', 'play') +
    btn('next', 'ChevronRight', '', 'Next key') +
    btn('end', 'SkipForward', '', 'Jump to end')
  const count =
    c.length <= 0.5
      ? Math.round(c.length * 20)
      : c.length <= 1
        ? Math.round(c.length * 10)
        : c.length <= 2
          ? Math.round(c.length * 5)
          : 10
  const ticks = Array.from(
    { length: count + 1 },
    (_, i) =>
      `<em style="left:${(i * 100) / count}%">${Number(((c.length * i) / count).toFixed(3))}<small>s</small></em>`,
  ).join('')
  updatePanel(
    tl,
    `<div class="transport"><div class="clipSelect">${icon('Clapperboard', 17)}${pick('clip', clip, opts, 'Animation clip')}</div>
 <div class="transportControls">${transport}${btn('loop', 'Repeat', '', 'Loop playback', c.loop ? 'enabled' : '')}</div><output id="clock"></output>
 <div class="timeActions">${btn('deleteKeys', 'Trash2', '', 'Delete keys at playhead')}${btn('addKeys', 'DiamondPlus', 'Add key', 'Add transform keys · K', 'soft')}</div></div>
 <div class="timelineContent"><div class="trackLabels"><div>${icon('Bone', 15)}<b>${esc(pretty(bone))}</b><small>20 fps</small></div>
 ${CHANNELS.map((ch) => `<div>${icon(symbols[ch], 14)}${labels[ch]}${btn('key:' + ch, 'DiamondPlus', '', 'Insert or remove ' + ch)}</div>`).join('')}</div>
 <div id="tracks" style="--count:${count}"><div class="ruler">${ticks}</div>
 ${CHANNELS.map((ch) => `<div class="track" data-channel="${ch}">${(c.tracks[bone]?.[ch] || []).map((k) => `<button data-marker="${ch},${k.t}" class="marker" aria-label="${ch} at ${k.t}s" style="left:${(k.t / c.length) * 100}%" title="${k.t}s · Drag or use left/right arrows to retime"></button>`).join('')}</div>`).join('')}
 <div id="head"></div></div></div>`,
  )
  displayTime()
}
function displayTime() {
  if (mode !== 'Animate' || !$('#head')) return
  $('#head').style.left = (time / activeClip().length) * 100 + '%'
  $('#clock').innerHTML = time.toFixed(2) + ' <small>/ ' + activeClip().length.toFixed(2) + ' s</small>'
  const sample = current()
  for (const ch of CHANNELS) {
    sample[ch].forEach((v, i) => {
      const el = $('[data-field="' + ch + '-' + i + '"]')
      if (el && el !== document.activeElement) el.value = round(v)
    })
    $('[data-do="key:' + ch + '"]')?.classList.toggle('keyed', !!atKey(ch))
  }
  $$('.marker').forEach((el) =>
    el.classList.toggle(
      'here',
      el === drag?.marker || Number(el.dataset.marker.split(',')[1]) === snap(time),
    ),
  )
  requestDraw()
}
function stop() {
  if (playing) {
    playing = false
    time = snap(time)
    cancelAnimationFrame(lastPlayed)
    renderTimeline()
    requestDraw()
  }
}
function play() {
  if (mode !== 'Animate') setMode('Animate')
  if (playing) {
    stop()
    return
  }
  if (time >= activeClip().length) time = 0
  playing = true
  hover = null
  renderTimeline()
  let last = performance.now()
  function tick(now) {
    if (!playing) return
    time += Math.max(0, now - last) / 1000
    last = now
    if (time >= activeClip().length) {
      if (activeClip().loop) time %= activeClip().length
      else {
        time = activeClip().length
        stop()
        return
      }
    }
    displayTime()
    lastPlayed = requestAnimationFrame(tick)
  }
  lastPlayed = requestAnimationFrame(tick)
}
function keyAt(ch, value = current()[ch]) {
  putKey(activeClip(), bone, ch, snap(time), value)
}
function deleteKey(ch, t = snap(time)) {
  const track = activeClip().tracks[bone]
  if (!track?.[ch]) return
  track[ch] = track[ch].filter((k) => k.t !== t)
  if (!track[ch].length) delete track[ch]
  if (!Object.keys(track).length) delete activeClip().tracks[bone]
}

function download(name, data, type = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob([data], { type })),
    a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
const baseName = () => project.title.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 48) || 'Nak'
function save() {
  download(baseName() + '.nak', JSON.stringify(project), 'application/json')
  documentState.saved = JSON.stringify(project)
  dirty = false
  selectionGroup = 'Project downloaded'
  renderStatus()
  toast('Project download requested')
}
let menuAnchor
function closeMenu(restore = false) {
  if (popup.hidden) return
  popup.hidden = true
  menuAnchor?.setAttribute('aria-expanded', 'false')
  if (restore) menuAnchor?.focus({ preventScroll: true })
  menuAnchor = null
}
function positionMenu() {
  if (!menuAnchor) return
  const rect = menuAnchor.getBoundingClientRect()
  popup.style.left = clamp(rect.left, 6, innerWidth - popup.offsetWidth - 8) + 'px'
  popup.style.top = clamp(rect.bottom + 5, 6, innerHeight - popup.offsetHeight - 8) + 'px'
}
window.addEventListener('resize', positionMenu)
function menu(anchor, items) {
  menuAnchor = anchor
  anchor.setAttribute('aria-expanded', 'true')
  anchor.setAttribute('aria-controls', 'popup')
  popup.innerHTML = items.map((x) => (x ? btn(...x) : '<hr>')).join('')
  popup.hidden = false
  popup.scrollTop = 0
  positionMenu()
  popup.querySelector('button:enabled')?.focus({ preventScroll: true })
}
let accept = null
let dialogOrigin = null
function dialog(heading, body, confirm, action, extra = '') {
  if (!modal.open) {
    const opener = document.activeElement
    dialogOrigin = {
      opener,
      // A successful edit can redraw the entire inspector or timeline before
      // the dialog closes. Resolve only its equivalent in the original panel.
      panel: opener.closest('#left,#right,#stageTop,#stageBottom,#timeline,header,footer'),
      action: opener.dataset.do,
    }
  }
  stop()
  modal.innerHTML = `<div class="dialogTop"><h2 tabindex="-1" id="dialogTitle">${esc(heading)}</h2>${btn('close', 'X', '', 'Close')}</div>
 <div class="dialogBody">${body}<div id="dialogError" role="alert"></div></div>
 <div class="dialogFoot">${extra}${btn('close', '', confirm ? 'Cancel' : 'Done')}${confirm ? btn('confirm', '', confirm, '', 'primary') : ''}</div>`
  accept = action
  modal.setAttribute('aria-labelledby', 'dialogTitle')
  if (!modal.open) modal.showModal()
  const first = [...modal.querySelectorAll('.dialogBody :is(input, select, textarea):enabled')].find(
    (el) => el.type !== 'hidden' && el.getClientRects().length,
  )
  ;(first || $('#dialogTitle')).focus({ preventScroll: true })
  $('.dialogBody').scrollTop = 0
}
modal.addEventListener('close', () => {
  if (modal.open) return
  const origin = dialogOrigin
  dialogOrigin = null
  // Respect native restoration, or focus that has since moved elsewhere.
  if (!origin || (document.activeElement !== document.body && !modal.contains(document.activeElement))) return
  const trigger = origin.opener.isConnected
    ? origin.opener
    : [...(origin.panel?.querySelectorAll('button:enabled') || [])].find(
        (el) => origin.action && el.dataset.do === origin.action,
      )
  trigger?.focus({ preventScroll: true })
})
function done() {
  modal.close()
  accept = null
}
const field = (label, id, value, attrs = '') =>
  line(label, `<input id="${id}" value="${esc(value)}" ${attrs}>`)
function exportDialog() {
  const row = (k) => {
    const a = project[k],
      id = project.namespace + ':' + a.id
    return `<label class="exportAsset">${icon(symbols[k], 21)}<div><b>${esc(a.name)}</b><small>${labels[k]} · ${a.voxels.length} voxels</small><code>${k === 'entity' ? '/summon ' : '/give @s '}${id}</code></div><input id="inc-${k}" class="switch" type="checkbox" ${a.enabled ? 'checked' : ''}></label>`
  }
  dialog(
    'Export to Minecraft',
    `<div class="badge">Bedrock Edition · 26.0 target</div><p>Choose assets for the resource and behavior packs. The file includes an editable Studio copy of the selected assets. Java Edition is unsupported.</p>
 ${row('entity')}${row('item')}
 <p>Open the downloaded <b>.mcaddon</b> with Minecraft. Activate both packs in a test world. Use the spawn egg or the commands above with cheats enabled.</p>
 <p class="note">In-game rendering and item placement need verification. Each export uses new pack IDs. Disable earlier versions before testing.</p>`,
    'Download .mcaddon',
    () => {
      const p = structuredClone(project)
      for (const k of ['entity', 'item']) p[k].enabled = $('#inc-' + k).checked
      const bytes = exportAddon(p)
      download(baseName() + '.mcaddon', bytes)
      done()
      toast('Open the downloaded .mcaddon with Minecraft Bedrock')
    },
  )
}
const replacementNote = () =>
  dirty
    ? '<p role="note"><b>You have unsaved changes.</b> Cancel and save a .nak copy to keep them. Undo can restore this project during the session.</p>'
    : ''
function examplesDialog() {
  dialog(
    'Examples',
    line(
      'Start with',
      '<select id="example"><option value="entity">Ember Fox · animated entity</option><option value="item">Sunberry Pop · held item</option></select>',
    ) +
      '<p>Open the Ember Grove sample pack with the selected model active.</p>' +
      replacementNote(),
    dirty ? 'Replace with example' : 'Open example',
    () => {
      const kind = $('#example').value
      load(sampleProject(), true, kind)
      done()
    },
  )
}
function projectDialog(create) {
  dialog(
    create ? 'New model' : 'Project settings',
    field('Pack name', 'packName', create ? 'My Add-on' : project.title, 'maxlength="48"') +
      field('Namespace', 'namespace', create ? 'nak_pack' : project.namespace, 'maxlength="32"') +
      (create
        ? line(
            'Start with',
            '<select id="initial"><option value="entity">Blank entity</option><option value="item">Blank held item</option><option value="both">Both assets</option></select>',
          )
        : '') +
      '<p>Use a lowercase namespace with letters, digits or underscores. Start with a letter.</p>' +
      (create ? replacementNote() : ''),
    create ? (dirty ? 'Replace with new model' : 'Create model') : 'Apply',
    () => {
      const p = create ? blankProject() : structuredClone(project)
      p.title = $('#packName').value.trim()
      p.namespace = $('#namespace').value.trim()
      if (create) {
        p.entity.enabled = $('#initial').value !== 'item'
        p.item.enabled = $('#initial').value !== 'entity'
        load(p, false)
      } else {
        validate(p)
        change(() => (project = p))
      }
      done()
    },
  )
}
function boneDialog(rename) {
  const a = asset()
  let id = 'bone',
    n = 1
  while (a.bones.some((b) => b.id === id)) id = 'bone_' + n++
  dialog(
    rename ? 'Rename bone' : 'Add bone',
    field('Bone ID', 'boneName', rename ? bone : id, 'maxlength="32"') +
      `<p>${rename ? 'All keyframes and children will follow the new name.' : 'Parent is ' + pretty(bone) + '. ' + selected.size + ' selected voxels will move to this bone.'}</p>`,
    rename ? 'Rename' : 'Add bone',
    () => {
      const next = $('#boneName').value.trim()
      check(
        validID(next) && !a.bones.some((b) => b.id === next),
        'Use a unique lowercase ID, starting with a letter',
      )
      check(rename || a.bones.length < 64, 'Maximum 64 bones')
      change(() => {
        if (rename) {
          renameBone(a, bone, next)
          if (hidden.delete(bone)) hidden.add(next)
        } else {
          const pivot = selected.size ? bounds(affected()).center : [...boneData().pivot]
          a.bones.push({ id: next, parent: bone, pivot })
          for (const index of selected) a.voxels[index].b = next
        }
        chooseBone(next)
      })
      done()
    },
  )
  $('#boneName').select()
}
function boxDialog() {
  const box = bounds(affected())
  const origin = asset().voxels.length
    ? [Math.floor(box.center[0]) - 1, box.max[1], Math.floor(box.center[2]) - 1]
    : [-1, 0, -1]
  dialog(
    'Add box',
    `<p>Fill empty cells on <b>${pretty(bone)}</b> with the active color. Existing voxels are preserved.</p><div class="sub">Origin</div>${axisFields('origin', origin, 1)}<div class="sub">Size</div>${axisFields('size', [2, 2, 2], 1)}${field('Color', 'boxColor', color, 'type="color"')}`,
    'Add box',
    () => {
      const get = (id) => [0, 1, 2].map((j) => $('[data-field="' + id + '-' + j + '"]').valueAsNumber)
      const count = asset().voxels.length
      change(() => {
        const added = cellBox(asset(), get('origin'), get('size'), $('#boxColor').value, bone)
        check(added, 'This box overlaps existing voxels completely')
        selected = new Set(Array.from({ length: added }, (_, j) => count + j))
        hidden.clear()
        cam = camera(asset())
      })
      done()
    },
  )
}
function filePicker(glb) {
  const el = $('#upload')
  el.accept = glb ? '.glb' : '.nak,.json,.mcaddon'
  el.value = ''
  el.click()
}
$('#upload').addEventListener('change', async (e) => {
  const file = e.target.files[0]
  if (!file) return
  try {
    check(file.size <= 16 * 1024 * 1024, 'File exceeds 16 MiB')
    if (/\.glb$/i.test(file.name)) glbDialog(new Uint8Array(await file.arrayBuffer()))
    else {
      const p = /\.mcaddon$/i.test(file.name)
        ? importAddon(new Uint8Array(await file.arrayBuffer()))
        : parseProject(await file.text())
      const open = () => {
        load(p, true)
        toast('Opened ' + p.title)
      }
      if (dirty)
        dialog('Open ' + p.title + '?', replacementNote(), 'Replace project', () => {
          done()
          open()
        })
      else open()
    }
  } catch (err) {
    problem(err)
  }
})
function glbDialog(bytes) {
  let result
  dialog(
    'Convert GLB to voxels',
    `<p>Sample a static GLB 2.0 mesh as a hollow surface with material colors. Image textures, skins and animations are skipped or unsupported.</p>
 ${field('Longest side', 'resolution', 16, 'type="number" min="4" max="32"')}<div class="preview"><canvas id="converted"></canvas><div id="result"></div></div>
 <p>Replaces the rig, voxels and clips of <b>${esc(asset().name)}</b>. Undo restores the previous model.</p>`,
    'Replace model',
    () => {
      check(result, 'Lower the resolution and try again')
      change(() => {
        const a = asset(),
          blank = newAsset(kind)
        Object.assign(a, {
          voxels: result.voxels,
          bones: blank.bones,
          clips: blank.clips,
          enabled: true,
        })
        mode = 'Model'
        bone = 'root'
        time = 0
        clip = 'idle'
        resetView()
      })
      done()
    },
  )
  function sample() {
    result = null
    $('#dialogError').textContent = ''
    $('#result').textContent = ''
    try {
      result = voxelize(bytes, $('#resolution').valueAsNumber)
      const a = { ...newAsset(kind), voxels: result.voxels }
      new Renderer($('#converted')).draw(a, surface(a), camera(a), {
        width: 600,
        height: 300,
        thumbnail: true,
      })
      $('#result').textContent =
        result.triangles.toLocaleString() +
        ' triangles → ' +
        result.voxels.length.toLocaleString() +
        ' voxels'
    } catch (err) {
      $('#converted').width = 1
      problem(err)
    }
  }
  $('#resolution').oninput = sample
  sample()
}
function agentDialog() {
  let pending
  const cancelPending = () => pending?.abort()
  dialog(
    'AI Agent',
    `<div class="badge">Preview before applying</div>
 <p>Connect a real MCP agent, try an offline recipe, or use a local model server. Every proposal is validated and can be undone in one step.</p>
 ${line('Source', '<select id="provider"><option value="mcp">Connect an agent via MCP</option><option value="demo">Offline recipes (not AI)</option><option value="local">Local AI server</option></select>')}
 <div id="demo">${line('Edit', '<select id="recipe"><option value="tilt">Add a head tilt</option><option value="bounce">Add a bounce</option><option value="paint">Apply active color</option><option value="box">Add a starter cube</option></select>')}
 <p class="note">Deterministic example, no AI request. Targeting ${pretty(bone)} in ${labels[clip]}.</p></div>
 <div id="local" hidden><p>Use an OpenAI-compatible server on 127.0.0.1 with CORS enabled. Use a local model only. No credentials, cookies or saved settings.</p>
 ${field('Port', 'port', 1234, 'type="number" min="1024" max="65535"')}${field('Model ID', 'model', 'local-model', 'maxlength="100" autocomplete="off"')}
 <textarea id="prompt" maxlength="1000" placeholder="Give the selected bone a gentle nod in the idle clip"></textarea>
 <label class="consent"><input type="checkbox" id="consent">Send my prompt, bone list and pivots, clip names and durations, selection and voxel count to this local server once.</label></div>
 ${bridge.markup()}`,
    'Preview edits',
    async () => {
      if ($('#provider').value === 'mcp') return
      const local = $('#provider').value === 'local'
      const session = accept,
        confirm = modal.querySelector('[data-do="confirm"]')
      confirm.disabled = true
      const consent = $('#consent').checked
      $('#consent').checked = false
      const controller = new AbortController()
      pending = controller
      modal.addEventListener('cancel', cancelPending)
      modal.addEventListener('close', cancelPending)
      let commands
      try {
        commands = local
          ? await localRequest({
              port: $('#port').valueAsNumber,
              model: $('#model').value,
              prompt: $('#prompt').value,
              consent,
              signal: controller.signal,
              a: asset(),
              bone,
              clip,
            })
          : recipe(asset(), clip, bone, $('#recipe').value, color)
      } catch (err) {
        if (controller.signal.aborted || accept !== session || !modal.open) return
        throw err
      } finally {
        modal.removeEventListener('cancel', cancelPending)
        modal.removeEventListener('close', cancelPending)
        pending = null
        confirm.disabled = false
      }
      if (controller.signal.aborted || accept !== session || !modal.open) return
      reviewAgentEdits(commands)
    },
  )
  bridge.mount(reviewAgentEdits)
  const provider = $('#provider')
  provider.onchange = () => {
    cancelPending()
    $('#local').hidden = provider.value !== 'local'
    $('#demo').hidden = provider.value !== 'demo'
    $('#mcpPane').hidden = provider.value !== 'mcp'
    modal.querySelector('[data-do="confirm"]').hidden = provider.value === 'mcp'
    $('#consent').checked = false
  }
  provider.onchange()
}
function reviewAgentEdits(commands, stillCurrent = () => true, finished = null) {
  const { next, summary } = plan(project, kind, commands)
  const key = commands.find((x) => x.op === 'key')
  const previewKey =
    key &&
    commands
      .filter((x) => x.op === 'key' && x.clip === key.clip)
      .sort(
        (a, b) =>
          Math.abs(b.value[0]) +
          Math.abs(b.value[1]) +
          Math.abs(b.value[2]) -
          Math.abs(a.value[0]) -
          Math.abs(a.value[1]) -
          Math.abs(a.value[2]),
      )[0]
  dialog(
    'Review edits',
    `<div class="preview"><canvas id="agentPreview"></canvas></div><ol>${summary.map((s) => '<li>' + esc(s) + '</li>').join('')}</ol><p class="note">The project stays unchanged until you apply these edits.</p>`,
    'Apply edits',
    () => {
      check(stillCurrent(), 'Editor changed or disconnected. Close this review and request a fresh proposal.')
      change(() => {
        project = next
        selected.clear()
        hidden.clear()
        if (key) {
          mode = 'Animate'
          clip = key.clip
          time = previewKey.time
          bone = previewKey.bone
          tool = 'select'
        } else if (commands.some((x) => x.op === 'box')) cam = camera(asset())
      })
      onFinish('Applied by user')
      done()
      toast('Edits applied · Ctrl+Z to undo')
    },
  )
  const a = next[kind]
  new Renderer($('#agentPreview')).draw(a, surface(a), camera(a), {
    width: 640,
    height: 320,
    thumbnail: true,
    clip: key ? a.clips[key.clip] : null,
    time: previewKey?.time || 0,
  })

  const onClose = () => onFinish('Dismissed by user')
  function onFinish(result) { modal.removeEventListener('close', onClose); finished?.(result) }
  if (finished) modal.addEventListener('close', onClose, {once:true})
}

function help() {
  dialog(
    'Studio shortcuts',
    `<p>Drag empty space or right-drag to orbit. Shift-drag or middle-drag to pan. Scroll to zoom. Home frames the model.</p>
 <p>In Model, Shift-click or box-select voxels, then press + in the Outliner to make a bone. Set its pivot in the Inspector. Paint directly on the model or edit the active 4 × 4 face.</p>
 <p>In Animate, select a bone and scrub the timeline. Drag a colored axis or change a value to set a key. Drag diamonds to retime them. Right-click a diamond to remove it.</p>
 ${[
   ['V / H', 'Select / Pan'],
   ['A / E / B', 'Add / Erase / Box select'],
   ['G / R / S', 'Move / Rotate / Scale'],
   ['P', 'Pivot'],
   ['Space / K', 'Play or pause / Key pose'],
   ['Ctrl+Z / Ctrl+Shift+Z', 'Undo / Redo'],
   ['Ctrl+S / Ctrl+O', 'Save project / Open'],
   ['Home', 'Frame model'],
 ]
   .map(([key, label]) => line(label, '<kbd>' + key + '</kbd>'))
   .join('')}
 <p class="note">Nak Voxel Studio 1.1.0 · Independent MIT-licensed editor. Not affiliated with Mojang or Microsoft. Project edits stay in memory until downloaded.</p>`,
  )
}

function visibleVoxel(index) {
  const a = asset()
  let id = a.voxels[index]?.b
  if (!id) return false
  while (id) {
    if (hidden.has(id)) return false
    id = a.bones.find((b) => b.id === id)?.parent
  }
  return true
}
function activeFace() {
  if (pixelFace && !visibleVoxel(pixelFace.index)) pixelFace = null
  return pixelFace
}
function paint(index, face, pixel, action = tool) {
  if (!visibleVoxel(index)) return
  const a = asset(),
    v = a.voxels[index],
    f = FACES[face]
  pixelFace = { index, face }
  bone = v.b
  if (action === 'pipette') {
    color = v.f?.[f]?.[pixel] || v.c
    return
  }
  if (action === 'voxel') {
    v.c = color
    delete v.f
    return
  }
  if (action === 'fill') {
    // A hidden part is also a barrier: never paint it or flood through it.
    const skip = hiddenBones(a, hidden)
    const map = new Map()
    for (const cell of a.voxels) if (!skip.has(cell.b)) map.set(coord(cell.p), cell)
    const queue = [v],
      original = v.c
    while (queue.length) {
      const cell = queue.pop()
      if (!cell || cell.c !== original || !map.delete(coord(cell.p))) continue
      cell.c = color
      delete cell.f
      for (const [n] of faces) queue.push(map.get(coord(add(cell.p, n))))
    }
    return
  }
  setPixel(v, f, pixel, action === 'reset' ? v.c : color)
}
function changeColor(value) {
  check(isColor(value), 'Use a hex color such as #FF8841')
  color = value.toLowerCase()
  if (mode === 'Paint' && tool === 'pipette') tool = 'pixel'
  render()
}
function switchClip(next) {
  stop()
  time = 0
  clip = next
  mode = 'Animate'
  tool = 'select'
  selected.clear()
  render()
}
function handleField(el) {
  const field = el.dataset.field
  if (!field || modal.open) return
  const value =
    el.type === 'checkbox' ? el.checked : el.type === 'number' ? el.valueAsNumber : el.value.trim()
  const [key, idx] = field.split('-'),
    j = Number(idx)
  if (key === 'clip') return switchClip(value)
  if (key === 'color' || key === 'hex') return changeColor(value)
  if (key === 'face') {
    if (!activeFace()) return
    pixelFace.face = FACES.indexOf(value)
    const hadFocus = document.activeElement === el
    requestDraw()
    renderRight()
    if (hadFocus && document.activeElement === document.body) {
      const next = $('#right [data-field="face"]')
      if (next?.getClientRects().length && !next.disabled) next.focus({ preventScroll: true })
    }
    return
  }
  change(() => {
    const b = boneData(),
      c = activeClip(),
      a = asset()
    if (key === 'parent') b.parent = value
    else if (key === 'pivot') b.pivot[j] = value
    else if (key === 'grip') a.settings.grip[j] = value
    else if (key === 'corner') {
      const vox = affected(),
        delta = value - bounds(vox).min[j]
      for (const v of vox) v.p[j] += delta
      if (!selected.size) b.pivot[j] += delta
    } else if (key === 'assign') {
      if (!value) return
      for (const v of affected()) v.b = value
      chooseBone(value)
    } else if (CHANNELS.includes(key)) {
      const values = [...current()[key]]
      values[j] = value
      keyAt(key, values)
    } else if (key === 'length') {
      const length = snap(value)
      check(length >= 0.1 && length <= 20, 'Use a duration between 0.1 and 20 seconds')
      for (const track of Object.values(c.tracks))
        for (const keys of Object.values(track)) {
          for (const k of keys) k.t = snap((k.t * length) / c.length)
        }
      time = snap((time * length) / c.length)
      c.length = length
    } else if (['interpolation', 'loop'].includes(key)) c[key] = value
    else if (['id', 'name', 'enabled'].includes(key)) a[key] = value
    else if (Object.hasOwn(a.settings, key)) a.settings[key] = value
  })
}
document.addEventListener('change', (e) => {
  try {
    handleField(e.target)
  } catch (err) {
    problem(err)
    render()
  }
})
function deleteSelected() {
  if (!selected.size) return
  change(() => {
    asset().voxels = asset().voxels.filter((v, i) => !selected.has(i))
    selected.clear()
    hover = null
    pixelFace = null
  })
}
function zoom(factor) {
  cam.zoom = clamp(cam.zoom * factor, 0.12, 10)
  renderTools()
  requestDraw()
}
function setView(id) {
  if (id === 'home') cam = camera(asset(), cam.fov)
  else if (id === 'ortho') cam.lens = 'ortho'
  else {
    const [y, p] = {
      front: [0, 0],
      right: [90, 0],
      left: [-90, 0],
      top: [0, 90],
      back: [180, 0],
      bottom: [0, -90],
    }[id]
    cam.lens = 'ortho'
    cam.yaw = y
    cam.pitch = p
    cam.pan = [0, 0]
    delete cam.fit
  }
  renderTools()
  requestDraw()
}
function jump(action) {
  stop()
  const c = activeClip(),
    keys = Object.values(c.tracks[bone] || {})
      .flat()
      .map((k) => k.t)
  if (action === 'start') time = 0
  if (action === 'end') time = c.length
  if (action === 'prev') time = Math.max(0, ...keys.filter((t) => t < time))
  if (action === 'next') time = Math.min(c.length, ...keys.filter((t) => t > time))
  displayTime()
}
async function perform(code, el) {
  const [action, arg] = code.split(':')
  const c = activeClip(),
    a = asset(),
    b = boneData()
  switch (action) {
    case 'left':
    case 'right':
      document.body.classList.toggle('show' + action)
      document.body.classList.remove(action === 'left' ? 'showright' : 'showleft')
      break
    case 'file':
      menu(el, [
        ['new', 'FilePlus2', 'New model'],
        ['open', 'FolderOpen', 'Open project or .mcaddon'],
        ['save', 'Save', 'Save project'],
        ['properties', 'Settings2', 'Project settings'],
        null,
        ['glb', 'Import', 'Convert GLB'],
        ['sample', 'Boxes', 'Browse examples'],
        ['help', 'HelpCircle', 'Help & shortcuts'],
      ])
      break
    case 'assets':
      menu(el, [
        ['asset:entity', 'Box', project.entity.name + ' · Entity'],
        ['asset:item', 'Cuboid', project.item.name + ' · Held item'],
        null,
        ['mode:Behavior', 'Settings2', 'Edit behavior'],
      ])
      break
    case 'asset':
      switchAsset(arg)
      break
    case 'camera':
      menu(el, [
        ['lens', 'Settings2', 'Perspective field of view…'],
        ['view:ortho', 'Box', 'Orthographic'],
        null,
        ...['home', 'front', 'back', 'left', 'right', 'top', 'bottom'].map((id) => [
          'view:' + id,
          'View',
          id === 'home' ? 'Three-quarter perspective' : cap(id),
        ]),
      ])
      break
    case 'lens':
      menu($('#viewMode button'), [
        ...[25, 35, 45, 60, 75].map((deg) => [
          'fov:' + deg,
          cam.lens === 'perspective' && cam.fov === deg ? 'CircleDot' : 'View',
          deg + '° ' + { 25: 'telephoto', 35: 'narrow', 45: 'normal', 60: 'wide', 75: 'ultrawide' }[deg],
        ]),
        null,
        ['fov:reset', 'RotateCcw', 'Reset field of view (' + DEFAULT_FOV + '°)'],
      ])
      break
    case 'fov':
      cam.fov = arg === 'reset' ? DEFAULT_FOV : Number(arg)
      cam.lens = 'perspective'
      renderTools()
      $('#viewMode button').focus({ preventScroll: true })
      requestDraw()
      break
    case 'view':
      setView(arg)
      break
    case 'newModel':
    case 'new':
      projectDialog(true)
      break
    case 'properties':
      projectDialog(false)
      break
    case 'save':
      save()
      break
    case 'open':
      filePicker(false)
      break
    case 'examples':
    case 'sample':
      examplesDialog()
      break
    case 'glb':
      filePicker(true)
      break
    case 'agent':
      agentDialog()
      break
    case 'export':
      exportDialog()
      break
    case 'help':
      help()
      break
    case 'close':
      done()
      break
    case 'confirm':
      $('#dialogError').textContent = ''
      await accept?.()
      break
    case 'undo':
      if (stack.length) {
        stop()
        redo.push(saveState())
        restore(stack.pop())
      }
      break
    case 'redo':
      if (redo.length) {
        stop()
        stack.push(saveState())
        restore(redo.pop())
      }
      break
    case 'mode':
      document.body.classList.remove('showleft', 'showright')
      setMode(arg)
      break
    case 'clip':
      switchClip(arg)
      break
    case 'newBone':
      boneDialog(false)
      break
    case 'bone':
      chooseBone(arg)
      render()
      break
    case 'fold':
      if (collapsed.has(arg)) collapsed.delete(arg)
      else collapsed.add(arg)
      renderLeft()
      break
    case 'eye':
      if (hidden.has(arg)) hidden.delete(arg)
      else hidden.add(arg)
      hover = null
      activeFace()
      if (mode === 'Paint') renderRight()
      mesh = null
      renderLeft()
      requestDraw()
      break
    case 'allEyes':
      hidden.clear()
      mesh = null
      renderLeft()
      requestDraw()
      break
    case 'boneMenu':
      menu(el, [
        ['newBone', 'Plus', 'Add child bone'],
        ['selectAll', 'SquareDashed', 'Select bone voxels'],
        ...(bone === 'root'
          ? []
          : [
              ['rename', 'Pencil', 'Rename bone'],
              ['removeBone', 'Trash2', 'Merge into parent'],
            ]),
      ])
      break
    case 'rename':
      boneDialog(true)
      break
    case 'removeBone':
      if (b.parent)
        dialog(
          'Merge into parent',
          '<p>Move the voxels and children of ' +
            pretty(bone) +
            ' to ' +
            pretty(b.parent) +
            ' and remove its animation tracks. You can undo this.</p>',
          'Merge',
          () => {
            change(() => {
              for (const v of a.voxels) if (v.b === bone) v.b = b.parent
              for (const child of a.bones) if (child.parent === bone) child.parent = b.parent
              for (const c of Object.values(a.clips)) delete c.tracks[bone]
              a.bones = a.bones.filter((x) => x.id !== bone)
              hidden.delete(bone)
              chooseBone(b.parent)
            })
            done()
          },
        )
      break
    case 'centerPivot':
      change(() => {
        check(affected().length, 'Select a bone with voxels')
        b.pivot = bounds(affected()).center
      })
      break
    case 'selectAll':
      mode = 'Model'
      tool = 'select'
      stop()
      selected = new Set(a.voxels.flatMap((v, i) => (v.b === bone ? [i] : [])))
      render()
      break
    case 'clearSelection':
      selected.clear()
      outline = false
      render()
      break
    case 'deleteCells':
      deleteSelected()
      break
    case 'turn':
      change(() => {
        const x = (+arg + 1) % 3,
          y = (+arg + 2) % 3,
          vox = affected()
        const box = selected.size ? bounds(vox) : null
        const pivot = box ? box.center : b.pivot
        // For mixed odd/even dimensions the exact rotated minimum is on a half-cell.
        // Round the *change* symmetrically so swapping width/height reverses the shift.
        const shift = box ? Math.trunc((box.size[x] - box.size[y]) / 2) : 0
        for (const v of vox) {
          const p = v.p.slice()
          if (box) {
            v.p[x] = box.min[x] + shift + box.max[y] - 1 - p[y]
            v.p[y] = box.min[y] - shift + p[x] - box.min[x]
          } else {
            v.p[x] = Math.round(pivot[x] + pivot[y] - p[y] - 1)
            v.p[y] = Math.round(pivot[y] - pivot[x] + p[x])
          }
          if (v.f) {
            const rotate = (n) => {
              const r = n.slice()
              r[x] = -n[y]
              r[y] = n[x]
              return r
            }
            const result = {}
            for (const [id, pixels] of Object.entries(v.f)) {
              const [n, u, d] = faces[FACES.indexOf(id)].map(rotate)
              const next = faces.findIndex(([m]) => coord(m) === coord(n)),
                [, U, D] = faces[next]
              const dot = (s, t) => s.reduce((v, n, j) => v + n * t[j], 0),
                p = []
              pixels.forEach((c, k) => {
                const s = (k % 4) - 1.5,
                  t = (k >> 2) - 1.5
                const index =
                  1.5 + s * dot(u, U) + t * dot(d, U) + 4 * (1.5 + s * dot(u, D) + t * dot(d, D))
                p[index] = c
              })
              result[FACES[next]] = p
            }
            v.f = result
          }
        }
      })
      break
    case 'firstVoxel':
      if (!a.voxels.length)
        change(() => {
          mode = 'Model'
          tool = 'add'
          a.voxels.push({ p: [0, 0, 0], b: bone, c: color })
          hidden.clear()
          cam = camera(a)
        })
      break
    case 'box':
      boxDialog()
      break
    case 'tool':
      if (mode === 'Model' && arg === 'pipette') {
        mode = 'Paint'
        selected.clear()
      }
      tool = arg
      hover = null
      render()
      break
    case 'grid':
      grid = !grid
      renderTools()
      requestDraw()
      break
    case 'zoomIn':
      zoom(1.18)
      break
    case 'zoomOut':
      zoom(1 / 1.18)
      break
    case 'resetZoom':
      cam.zoom = 1
      zoom(1)
      break
    case 'fit':
      setView('home')
      break
    case 'swatch':
      changeColor(arg)
      break
    case 'pixel':
      if (activeFace())
        change(() =>
          paint(
            pixelFace.index,
            pixelFace.face,
            +arg,
            tool === 'reset' || tool === 'pipette' ? tool : 'pixel',
          ),
        )
      break
    case 'paintFace':
    case 'clearFace':
      if (activeFace())
        change(() => {
          const v = a.voxels[pixelFace.index],
            id = FACES[pixelFace.face]
          if (action === 'clearFace') {
            if (v.f) delete v.f[id]
          } else (v.f ??= {})[id] = Array(16).fill(color)
        })
      break
    case 'texture':
      download(a.id + '.png', geometry(a, a.id).texture, 'image/png')
      break
    case 'keyTiming':
      keyTimingDialog()
      break
    case 'play':
      play()
      break
    case 'start':
    case 'end':
    case 'prev':
    case 'next':
      jump(action)
      break
    case 'loop':
      change(() => (c.loop = !c.loop))
      break
    case 'key':
      change(() => (atKey(arg) ? deleteKey(arg) : keyAt(arg)))
      break
    case 'addKeys':
      change(() => CHANNELS.forEach((ch) => keyAt(ch)))
      break
    case 'deleteKeys':
      change(() => CHANNELS.forEach((ch) => deleteKey(ch)))
      break
    case 'resetPose':
      change(() => CHANNELS.forEach((ch) => keyAt(ch, ch === 'scale' ? [1, 1, 1] : [0, 0, 0])))
      break
  }
}
const run = (action, el) => perform(action, el).catch(problem)
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-do]')
  const inMenu = popup.contains(e.target)
  // A disclosure button is a toggle; don't close then reopen it on the same click.
  if (!popup.hidden && el === menuAnchor) {
    closeMenu(true)
    return
  }
  if (!inMenu || el) closeMenu(inMenu)
  const marker = e.target.closest('[data-marker]')
  if (marker && e.detail === 0) {
    stop()
    time = Number(marker.dataset.marker.split(',')[1])
    displayTime()
  }
  if (el && !el.disabled) run(el.dataset.do, el)
  if (el && /^(clip|asset|bone|swatch):/.test(el.dataset.do)) document.body.classList.remove('showleft')
})
document.addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase()
  if (modal.open) {
    if (
      key === 'enter' &&
      e.target.matches('input') &&
      ['text', 'number'].includes(e.target.type) &&
      !e.isComposing &&
      accept &&
      !modal.querySelector('[data-do="confirm"]').disabled
    ) {
      e.preventDefault()
      run('confirm')
    }
    return
  }
  if (!popup.hidden) {
    const items = [...popup.querySelectorAll('button:enabled')]
    const i = items.indexOf(e.target)
    if (key === 'escape') {
      e.preventDefault()
      closeMenu(true)
    } else if (key === 'tab') {
      if ((e.shiftKey && i === 0) || (!e.shiftKey && i === items.length - 1)) closeMenu(true)
    } else if (['arrowdown', 'arrowup', 'home', 'end'].includes(key)) {
      e.preventDefault()
      const next =
        key === 'home'
          ? 0
          : key === 'end'
            ? items.length - 1
            : (i + (key === 'arrowdown' ? 1 : -1) + items.length) % items.length
      items[next].focus()
    }
    return
  }
  if (e.target.matches('input,select,textarea,[contenteditable]')) {
    if (key === 'enter') e.target.blur()
    return
  }
  if (drag) return
  if (e.target.dataset.marker && ['arrowleft', 'arrowright'].includes(key)) {
    e.preventDefault()
    const [channel, from] = e.target.dataset.marker.split(',')
    const to = snap(+from + (key === 'arrowright' ? 1 : -1) / FPS)
    if (to < 0 || to > activeClip().length) return
    stop()
    try {
      retime(channel, +from, to)
      $('[data-marker="' + channel + ',' + to + '"]').focus()
    } catch (err) {
      problem(err)
    }
    return
  }
  let action
  if (e.ctrlKey || e.metaKey)
    action = { s: 'save', o: 'open', z: e.shiftKey ? 'redo' : 'undo', y: 'redo' }[key]
  else if (key === 'escape') {
    selected.clear()
    outline = false
    tool = toolsets[mode][0][0]
    render()
  } else if (key === 'home') action = 'fit'
  else if (key === ' ' && mode === 'Animate' && !e.target.closest('button,a')) action = 'play'
  else if (key === 'k' && mode === 'Animate') action = 'addKeys'
  else if (key === 'delete' || key === 'backspace')
    action = mode === 'Model' ? 'deleteCells' : mode === 'Animate' ? 'deleteKeys' : null
  else {
    const found = toolsets[mode].find((x) => x[2].endsWith('· ' + key.toUpperCase()))
    if (found) action = 'tool:' + found[0]
  }
  if (action) {
    e.preventDefault()
    run(action)
  }
})

// Pointer gestures are transactions. A brush stroke, a key drag or a gizmo
// movement is committed once, including when it crosses multiple cells.
function coords(e) {
  const rect = scene.getBoundingClientRect()
  return [e.clientX - rect.left, e.clientY - rect.top]
}
function brush(e) {
  const [x, y] = coords(e),
    hit = renderer.pick(x, y)
  const a = asset()
  if (mode === 'Paint') {
    if (!hit) return
    paint(hit.index, hit.face, hit.pixel, e.altKey ? 'pipette' : tool)
    if (tool === 'pipette' || e.altKey) drag.action = 'picked'
  } else if (tool === 'erase' && hit) {
    drag.erase.add(hit.index)
    selected = new Set(drag.erase)
  } else if (tool === 'add') {
    const p = hit ? add(a.voxels[hit.index].p, faces[hit.face][0]) : renderer.view.floor(x, y)
    if (!p) return
    if (drag.placed.has(coord(p))) {
      toast('This cell is occupied')
      return
    }
    if (a.voxels.length >= 4096) {
      toast('4,096 voxel limit', true)
      return
    }
    if (p.some((v) => v < -128 || v > 127)) {
      toast('Outside the model grid', true)
      return
    }
    a.voxels.push({ p, b: bone, c: color })
    drag.placed.add(coord(p))
    mesh = null
    drag.action = 'placed'
    hidden.clear()
  }
  requestDraw()
}
scene.addEventListener('contextmenu', (e) => e.preventDefault())
scene.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault()
    if (!drag) zoom(Math.exp(-clamp(e.deltaY, -200, 200) * 0.0014))
  },
  { passive: false },
)
scene.addEventListener('pointerdown', (e) => {
  if (drag || !renderer.view) return
  if (document.body.classList.contains('showleft') || document.body.classList.contains('showright')) {
    document.body.classList.remove('showleft', 'showright')
    return
  }
  e.preventDefault()
  closeMenu()
  document.activeElement.blur()
  const [x, y] = coords(e),
    hit = renderer.pick(x, y)
  const handle = renderer.handles?.find((h) => Math.hypot(h.x - x, h.y - y) < 14)
  const action =
    e.button === 1 ||
    tool === 'pan' ||
    (e.shiftKey && (e.button === 2 || mode !== 'Model' || (!hit && tool !== 'boxSelect')))
      ? 'pan'
      : e.button === 2 || (mode === 'Paint' ? !hit : e.altKey)
        ? 'orbit'
        : handle
          ? 'gizmo'
          : mode === 'Paint' || ['add', 'erase'].includes(tool)
            ? 'brush'
            : tool === 'boxSelect'
              ? 'box'
              : 'select'
  scene.setPointerCapture(e.pointerId)
  if (action !== 'pan' && action !== 'orbit') stop()
  drag = {
    action,
    x,
    y,
    hit,
    handle,
    pointer: e.pointerId,
    cam: structuredClone(cam),
    moved: false,
    shift: e.shiftKey,
  }
  hover = null
  if (action === 'brush') {
    drag.before = saveState()
    drag.placed = new Set(asset().voxels.map((v) => coord(v.p)))
    drag.erase = new Set()
    selected.clear()
    brush(e)
  }
  if (action === 'gizmo') {
    drag.before = saveState()
    drag.initial = structuredClone(current())
    drag.pivot = [...boneData().pivot]
    drag.vox = affected().map((v) => ({ v, p: v.p.slice() }))
  }
})
scene.addEventListener('pointermove', (e) => {
  const [x, y] = coords(e),
    d = drag
  if (!d) {
    const next = renderer.pick(x, y)?.index ?? null
    if (!playing && next !== hover && tool !== 'pan') {
      hover = next
      requestDraw()
    }
    return
  }
  if (d.pointer !== e.pointerId) return
  const dx = x - d.x,
    dy = y - d.y
  if (!d.moved && Math.hypot(dx, dy) < 3) return
  d.moved = true
  if (d.action === 'select') d.action = 'orbit'
  if (d.action === 'pan') {
    cam.pan = [d.cam.pan[0] + dx / scene.clientWidth, d.cam.pan[1] + dy / scene.clientHeight]
  } else if (d.action === 'orbit') {
    cam.yaw = (d.cam.yaw - dx * 0.36) % 360
    cam.pitch = clamp(d.cam.pitch + dy * 0.32, -89.95, 89.95)
    axes()
  } else if (d.action === 'brush') brush(e)
  else if (d.action === 'box') {
    $('#marquee').hidden = false
    Object.assign($('#marquee').style, {
      left: Math.min(x, d.x) + 'px',
      top: Math.min(y, d.y) + 'px',
      width: Math.abs(dx) + 'px',
      height: Math.abs(dy) + 'px',
    })
  } else if (d.action === 'gizmo') {
    const { axis } = d.handle,
      { amount, delta } = axisDrag(d.handle, dx, dy)
    if (tool === 'pivot')
      boneData().pivot[axis] = clamp(Math.round((d.pivot[axis] + delta) * 2) / 2, -128, 128)
    else if (mode === 'Model') {
      for (const { v, p } of d.vox) v.p[axis] = p[axis] + Math.round(delta)
      if (!selected.size) boneData().pivot[axis] = d.pivot[axis] + Math.round(delta)
      mesh = null
    } else {
      const values = [...d.initial[tool]]
      values[axis] = round(
        clamp(
          values[axis] + (tool === 'rotation' ? amount : tool === 'scale' ? amount * 0.01 : delta),
          ...keyRange[tool],
        ),
      )
      keyAt(tool, values)
      displayTime()
    }
  }
  requestDraw()
})
scene.addEventListener('pointerleave', () => {
  hover = null
  requestDraw()
})
function endPointer(e) {
  const d = drag
  if (!d || d.pointer !== e.pointerId) return
  drag = null
  $('#marquee').hidden = true
  if (e.type === 'pointercancel') {
    if (d.before) restore(d.before)
    return
  }
  try {
    if (d.action === 'select') {
      if (d.hit) {
        const i = d.hit.index,
          id = asset().voxels[i].b
        if (mode === 'Model') {
          if (!d.shift) {
            selected.clear()
            bone = id
          }
          selected.has(i) ? selected.delete(i) : selected.add(i)
          outline = false
        } else chooseBone(id)
      } else {
        selected.clear()
        outline = false
      }
    } else if (d.action === 'box') {
      const [x, y] = coords(e),
        P = renderer.view.transform
      if (!d.shift) selected.clear()
      const omit = new Set()
      for (const id of hidden) for (const child of descendants(asset(), id)) omit.add(child)
      asset().voxels.forEach((v, i) => {
        const [sx, sy] = P(add(v.p, [0.5, 0.5, 0.5]))
        if (
          !omit.has(v.b) &&
          sx >= Math.min(d.x, x) &&
          sx <= Math.max(d.x, x) &&
          sy >= Math.min(d.y, y) &&
          sy <= Math.max(d.y, y)
        )
          selected.add(i)
      })
    } else if (d.action === 'picked') {
      if (!e.altKey) tool = 'pixel'
    }
    if (d.erase?.size) {
      asset().voxels = asset().voxels.filter((v, i) => !d.erase.has(i))
      selected.clear()
      pixelFace = null
    }
    if (d.before) commit(d.before)
    else if (d.action === 'orbit' || d.action === 'pan') {
      renderTools()
      requestDraw()
    } else render()
  } catch (err) {
    problem(err)
  }
}
scene.addEventListener('pointerup', endPointer)
scene.addEventListener('pointercancel', endPointer)
// Replace only the dragged channel. Both the viewport and inspector sample
// this temporary clip while the saved project stays untouched.
function movedClip(channel, from, to) {
  const c = activeClip(),
    track = c.tracks[bone]
  const keys = track[channel].map((k) => (k.t === from ? { ...k, t: to } : k)).sort((a, b) => a.t - b.t)
  return { ...c, tracks: { ...c.tracks, [bone]: { ...track, [channel]: keys } } }
}
function retime(channel, from, to) {
  check(!activeClip().tracks[bone][channel].some((k) => k.t === to), 'A key already exists at this time')
  change(() => {
    asset().clips[clip] = movedClip(channel, from, to)
    time = to
  })
}
// A numeric alternative to grabbing overlapping diamonds on a long clip.
function keyTimingDialog() {
  const c = activeClip()
  const frames = Math.round(c.length * FPS)
  const choices = CHANNELS.flatMap((ch) =>
    (c.tracks[bone]?.[ch] || []).map((k) => ({ ch, t: k.t, frame: Math.round(k.t * FPS) })),
  ).sort((a, b) => a.frame - b.frame)
  if (!choices.length) return
  const nearest = choices.reduce((best, k) => (Math.abs(k.t - time) < Math.abs(best.t - time) ? k : best))
  const options = choices
    .map(
      (k, i) =>
        `<option value="${i}" ${k === nearest ? 'selected' : ''}>${labels[k.ch]} · ${k.t.toFixed(2)} s · frame ${k.frame}</option>`,
    )
    .join('')
  dialog(
    'Edit key timing',
    `<p>${esc(pretty(bone))} · ${esc(labels[clip])} · ${FPS} fps</p>` +
      line('Keyframe', `<select id="timingKey">${options}</select>`) +
      field(
        'Destination frame',
        'timingFrame',
        nearest.frame,
        `type="number" min="0" max="${frames}" step="1"`,
      ) +
      `<p class="note">Frames 0–${frames}. Keep the frame unchanged to jump without editing. Moving a key never replaces another key.</p>`,
    'Apply',
    () => {
      const k = choices[Number($('#timingKey').value)]
      const frame = $('#timingFrame').valueAsNumber
      check(
        Number.isInteger(frame) && frame >= 0 && frame <= frames,
        `Enter a whole frame from 0 to ${frames}.`,
      )
      const to = frame / FPS
      if (frame !== k.frame) retime(k.ch, k.t, to)
      else {
        time = k.t
        displayTime()
      }
      done()
      $(`[data-marker="${k.ch},${to}"]`)?.focus({ preventScroll: true })
    },
  )
  $('#timingKey').onchange = (e) => {
    $('#timingFrame').value = choices[Number(e.target.value)].frame
    $('#dialogError').textContent = ''
  }
}
function trackTime(x, rect) {
  return snap(clamp((x - rect.left) / rect.width, 0, 1) * activeClip().length)
}
$('#timeline').addEventListener('pointerdown', (e) => {
  const tracks = e.target.closest('#tracks')
  if (!tracks || e.button !== 0 || drag) return
  const marker = e.target.closest('[data-marker]'),
    rect = tracks.getBoundingClientRect()
  const [channel, t] = marker?.dataset.marker.split(',') || []
  e.preventDefault()
  document.activeElement.blur()
  stop()
  time = marker ? +t : trackTime(e.clientX, rect)
  drag = { action: 'scrub', channel, t: +t, rect, start: e.clientX, pointer: e.pointerId }
  $('#timeline').setPointerCapture(e.pointerId)
  displayTime()
})
$('#timeline').addEventListener('pointermove', (e) => {
  if (drag?.action !== 'scrub' || drag.pointer !== e.pointerId) return
  if (Math.abs(e.clientX - drag.start) > 2) drag.moved = true
  if (!drag.moved) return
  time = trackTime(e.clientX, drag.rect)
  if (drag.channel) {
    const marker = $('[data-marker="' + drag.channel + ',' + drag.t + '"]')
    drag.marker = marker
    drag.preview = activeClip().tracks[bone][drag.channel].some((k) => k.t === time)
      ? null
      : movedClip(drag.channel, drag.t, time)
    if (marker) marker.style.left = (time / activeClip().length) * 100 + '%'
  }
  displayTime()
})
function endScrub(e) {
  const d = drag
  if (d?.action !== 'scrub' || d.pointer !== e.pointerId) return
  drag = null
  if (d.moved && d.channel && d.t !== time) {
    const target = time
    time = d.t
    if (e.type === 'pointerup') {
      try {
        return retime(d.channel, d.t, target)
      } catch (err) {
        problem(err)
      }
    }
  }
  renderTimeline()
  renderRight()
}
$('#timeline').addEventListener('pointerup', endScrub)
$('#timeline').addEventListener('pointercancel', endScrub)
$('#timeline').addEventListener('contextmenu', (e) => {
  const marker = e.target.closest('[data-marker]')
  if (!marker) return
  e.preventDefault()
  const [ch, t] = marker.dataset.marker.split(',')
  change(() => deleteKey(ch, +t))
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stop()
})
window.addEventListener('beforeunload', (e) => {
  if (dirty) {
    e.preventDefault()
    e.returnValue = true
  }
})
new ResizeObserver(requestDraw).observe(scene)
render()
