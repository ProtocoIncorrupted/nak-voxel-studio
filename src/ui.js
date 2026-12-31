import {
  Box,
  Boxes,
  Bone,
  Brush,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  Diamond,
  DiamondPlus,
  Download,
  Ellipsis,
  Eye,
  EyeOff,
  FilePlus2,
  FolderOpen,
  Grid3x3,
  Hand,
  HelpCircle,
  Import,
  Keyboard,
  Layers,
  Minus,
  Mouse,
  MousePointer2,
  Move,
  PaintBucket,
  Pause,
  Pencil,
  Play,
  Plus,
  Redo2,
  Repeat,
  Rotate3d,
  RotateCcw,
  RotateCw,
  Save,
  Scaling,
  Scan,
  Settings2,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Undo2,
  X,
  SquareDashed,
  SquarePlus,
  Eraser,
  Pipette,
  Target,
  Clapperboard,
  PanelLeft,
  PanelRight,
  Footprints,
  Feather,
  Cuboid,
  SwatchBook,
  ImageDown,
  LocateFixed,
  Film,
  Activity,
  View,
  CircleDot,
  Workflow,
} from 'lucide'
const icons = {
  Box,
  Boxes,
  Bone,
  Brush,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  Diamond,
  DiamondPlus,
  Download,
  Ellipsis,
  Eye,
  EyeOff,
  FilePlus2,
  FolderOpen,
  Grid3x3,
  Hand,
  HelpCircle,
  Import,
  Keyboard,
  Layers,
  Minus,
  Mouse,
  MousePointer2,
  Move,
  PaintBucket,
  Pause,
  Pencil,
  Play,
  Plus,
  Redo2,
  Repeat,
  Rotate3d,
  RotateCcw,
  RotateCw,
  Save,
  Scaling,
  Scan,
  Settings2,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Undo2,
  X,
  SquareDashed,
  SquarePlus,
  Eraser,
  Pipette,
  Target,
  Clapperboard,
  PanelLeft,
  PanelRight,
  Footprints,
  Feather,
  Cuboid,
  SwatchBook,
  ImageDown,
  LocateFixed,
  Film,
  Activity,
  View,
  CircleDot,
  Workflow,
}
export const $ = (s) => document.querySelector(s)
export const $$ = (s) => [...document.querySelectorAll(s)]
export const esc = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
export const icon = (name, size = 16) =>
  name
    ? '<svg aria-hidden="true" width="' +
      size +
      '" height="' +
      size +
      '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      icons[name]
        .map(
          ([tag, attrs]) =>
            '<' +
            tag +
            ' ' +
            Object.entries(attrs)
              .map(([k, v]) => k + '="' + v + '"')
              .join(' ') +
            '/>',
        )
        .join('') +
      '</svg>'
    : ''
export const button = (action, symbol, label = '', tip = '', cls = '', extra = '') =>
  '<button data-do="' +
  esc(action) +
  '" class="' +
  cls +
  '" ' +
  (tip ? 'aria-label="' + esc(tip) + '" title="' + esc(tip) + '"' : '') +
  ' ' +
  extra +
  '>' +
  icon(symbol) +
  (label ? '<span>' + esc(label) + '</span>' : '') +
  '</button>'
export const pick = (name, value, options, label = name) =>
  '<select aria-label="' +
  esc(label) +
  '" data-field="' +
  name +
  '">' +
  Object.entries(options)
    .map(
      ([id, text]) =>
        '<option value="' +
        esc(id) +
        '" ' +
        (value === id ? 'selected' : '') +
        '>' +
        esc(text) +
        '</option>',
    )
    .join('') +
  '</select>'
export const cap = (s) => s[0].toUpperCase() + s.slice(1)
export const pretty = (s) => s.split('_').filter(Boolean).map(cap).join(' ')
export const labels = {
  idle: 'Idle',
  walk: 'Walk',
  air: 'Airborne',
  use: 'Use',
  entity: 'Entity',
  item: 'Held item',
  position: 'Position',
  scale: 'Scale',
  rotation: 'Rotation',
  pivot: 'Pivot',
  origin: 'Origin',
  size: 'Size',
  grip: 'Hand grip',
  corner: 'Position',
}
export const symbols = {
  position: 'Move',
  rotation: 'RotateCw',
  scale: 'Scaling',
  idle: 'Activity',
  walk: 'Footprints',
  air: 'Feather',
  use: 'Hand',
  entity: 'Box',
  item: 'Cuboid',
  Model: 'Box',
  Paint: 'Brush',
  Animate: 'Clapperboard',
  Behavior: 'Workflow',
}
export const axisFields = (field, value, step = 0.1) =>
  '<div class="vector">' +
  value
    .map(
      (v, j) =>
        '<label class="axis ax' +
        j +
        '"><i>' +
        'XYZ'[j] +
        '</i><input data-field="' +
        field +
        '-' +
        j +
        '" aria-label="' +
        labels[field] +
        ' ' +
        'XYZ'[j] +
        '" type="number" step="' +
        step +
        '" value="' +
        Math.round(v * 1000) / 1000 +
        '"></label>',
    )
    .join('') +
  '</div>'
export const line = (label, control) =>
  '<label class="line"><span>' + esc(label) + '</span>' + control + '</label>'
export const toggle = (field, enabled, label) =>
  line(
    label,
    '<input type="checkbox" class="switch" data-field="' +
      field +
      '" ' +
      (enabled ? 'checked' : '') +
      '>',
  )
export const input = (field, value, type = 'text', attrs = '') =>
  '<input data-field="' + field + '" type="' + type + '" value="' + esc(value) + '" ' + attrs + '>'
export const logo =
  '<svg width="31" height="34" viewBox="0 0 32 34" fill="none"><path d="M16 0 31 8 16 16 1 8z" fill="#cfbaff"/><path d="M1 10 7 13.2 11 23v-7.7l4 2.2V34L9 30.8 5 21v7.6l-4-2.2z" fill="#af87ff"/><path d="M17 17.5 31 10v16.4L17 34z" fill="#8558f4"/><path d="m21 20 6-3.3v6.9l-6 3.2z" fill="#c0a6ff"/></svg>'
export function markup() {
  return `<header><div class="brand">${logo}<b>Nak <span>Voxel Studio</span></b></div><div class="fileButton">${button('newModel', 'Plus', 'New model', '', 'newModel')}<button data-do="file" id="file" aria-label="Project menu" title="Project menu">${icon('FolderOpen')}<span id="title"></span>${icon('ChevronDown', 14)}</button></div>
 <nav>${['Model', 'Paint', 'Animate', 'Behavior'].map((m) => button('mode:' + m, symbols[m], m, m + ' workspace')).join('')}</nav>
 <div class="headActions">${button('agent', 'Sparkles', 'AI Agent', '', 'agent')}${button('export', 'Download', 'Export', '', 'primary')}</div></header>
 <main><aside id="left"></aside><section id="stage"><canvas id="scene" aria-label="3D voxel editor"></canvas>
 <div id="stageTop"><div id="history" class="glass"></div><div id="viewMode"></div></div>
 <div id="axes"></div><div id="tools" class="glass"></div><div id="stageBottom"><div id="tips"></div><div id="zoom" class="glass"></div></div>
 <div id="marquee" hidden></div><div id="empty"></div><div id="actionHint" hidden></div>
 <div id="sideButtons">${button('left', 'PanelLeft', '', 'Outliner')}${button('right', 'PanelRight', '', 'Inspector')}</div>
 </section><aside id="right"></aside><section id="timeline"></section></main>
 <footer><div id="stats"></div><div id="status"></div>${button('help', 'Keyboard', 'Shortcuts', 'Help and shortcuts')}</footer>
 <div id="popup" hidden></div><dialog></dialog><input type="file" id="upload" hidden><div id="toast" role="status" hidden></div>`
}
