// Shared by the stdio server and editor. No free-form code, paths or shell tools.
const text = { type: 'string', minLength: 1, maxLength: 32, pattern: '^[a-z][a-z0-9_]*$' }
const color = { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' }
const vec = (integer, min, max) => ({
  type: 'array',
  minItems: 3,
  maxItems: 3,
  items: { type: integer ? 'integer' : 'number', minimum: min, maximum: max },
})
const obj = (properties) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
})
const op = (name, more) => obj({ op: { type: 'string', const: name }, bone: text, ...more })
const branches = [
  op('recolor', { color }),
  op('box', { origin: vec(true, -128, 127), size: vec(true, 1, 64), color }),
  op('pivot', { value: vec(false, -128, 128) }),
  op('key', {
    clip: text,
    channel: { type: 'string', enum: ['position', 'rotation', 'scale'] },
    time: { type: 'number', minimum: 0, maximum: 20 },
    value: vec(false, -720, 720),
  }),
]
export const proposalSchema = obj({
  revision: { type: 'string', minLength: 1, maxLength: 80 },
  commands: { type: 'array', minItems: 1, maxItems: 24, items: { oneOf: branches } },
})
export const tools = [
  {
    name: 'nak_get_context',
    description:
      'Read the project title, namespace, selected asset, bone IDs and pivots, clip lengths and voxel count from the consenting live editor. No files, textures or raw voxel data.',
    inputSchema: obj({}),
  },
  {
    name: 'nak_propose_edits',
    description:
      'Queue one edit proposal against the revision from nak_get_context. The user must review and apply it in Studio. Never writes a project directly.',
    inputSchema: proposalSchema,
  },
]
// Validate exactly the small JSON Schema subset above; model-specific bounds are
// checked again by plan() in the editor before preview and apply.
export function matches(s, v) {
  if (s.oneOf) return s.oneOf.filter((x) => matches(x, v)).length === 1
  if (s.type === 'object')
    return (
      v !== null &&
      typeof v === 'object' &&
      !Array.isArray(v) &&
      Object.keys(v).length === s.required.length &&
      s.required.every((k) => Object.hasOwn(v, k) && matches(s.properties[k], v[k]))
    )
  if (s.type === 'array')
    return (
      Array.isArray(v) &&
      v.length >= s.minItems &&
      v.length <= s.maxItems &&
      v.every((x) => matches(s.items, x))
    )
  if (s.type === 'string')
    return (
      typeof v === 'string' &&
      v.length >= (s.minLength ?? 0) &&
      v.length <= (s.maxLength ?? Infinity) &&
      (!s.pattern || new RegExp(s.pattern).test(v)) &&
      (!s.enum || s.enum.includes(v)) &&
      (s.const === undefined || s.const === v)
    )
  return (
    Number.isFinite(v) &&
    (s.type !== 'integer' || Number.isInteger(v)) &&
    v >= s.minimum &&
    v <= s.maximum
  )
}
