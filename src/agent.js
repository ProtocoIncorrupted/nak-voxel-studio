import { cellBox, check, isColor, putKey, validate, vector } from './model.js'

export function recipe(a, clip, bone, choice, color) {
  if (choice === 'paint') return [{ op: 'recolor', bone, color }]
  if (choice === 'bounce')
    return [0, 1, 2].map((k) => ({
      op: 'key',
      bone,
      clip,
      channel: 'position',
      time: Math.round(a.clips[clip].length * 10 * k) / 20,
      value: [0, k === 1 ? 1.5 : 0, 0],
    }))
  if (choice === 'tilt')
    return [0, 1, 2].map((k) => ({
      op: 'key',
      bone,
      clip,
      channel: 'rotation',
      time: Math.round(a.clips[clip].length * 10 * k) / 20,
      value: [0, k === 1 ? 22 : 0, k === 1 ? -8 : 0],
    }))
  return [{ op: 'box', bone, origin: [-2, 0, -2], size: [4, 4, 4], color }]
}
export function plan(p, kind, commands) {
  check(
    Array.isArray(commands) && commands.length >= 1 && commands.length <= 24,
    'Expected 1–24 edit commands',
  )
  const next = structuredClone(p),
    a = next[kind],
    summary = []
  for (const cmd of commands) {
    const b = a.bones.find((b) => b.id === cmd?.bone)
    check(b, 'Choose an existing bone')
    const { op, bone, color, origin, size, clip, channel, time, value } = cmd
    if (op === 'recolor') {
      check(isColor(color), 'Invalid color')
      let count = 0
      for (const v of a.voxels)
        if (v.b === bone) {
          v.c = color
          delete v.f
          count++
        }
      check(count, 'No voxels in that bone')
      summary.push(
        'Paint ' + count + ' voxels on ' + bone + ' ' + color + ' and reset their face pixels',
      )
    } else if (op === 'box') {
      const count = cellBox(a, origin, size, color, bone)
      check(count, 'Box would add no new voxels')
      summary.push('Add ' + count + ' ' + color + ' voxels on ' + bone + ' at ' + origin.join(', '))
    } else if (op === 'pivot') {
      check(vector(value), 'Invalid pivot')
      b.pivot = [...value]
      summary.push('Set ' + bone + ' pivot to ' + value.join(', '))
    } else if (op === 'key') {
      check(
        typeof clip === 'string' &&
          Object.hasOwn(a.clips, clip) &&
          Number.isFinite(time) &&
          Math.round(time * 20) / 20 === time,
        'Invalid clip or key time',
      )
      putKey(a.clips[clip], bone, channel, time, value)
      summary.push(clip + ' · ' + time + 's · ' + bone + ' ' + channel + ' → ' + value.join(', '))
    } else throw Error('Unsupported agent command')
  }
  check(JSON.stringify(p) !== JSON.stringify(next), 'These edits would make no changes')
  return { next: validate(next), summary }
}
// No API keys. Only a numeric loopback address, a fixed path, and an explicit
// user gesture can reach this transport. No ambient cookies or redirects.
export async function localRequest({ port, model, prompt, a, bone, clip, consent, signal }, transport = fetch) {
  check(consent === true, 'Approve this local request first')
  check(Number.isInteger(port) && port >= 1024 && port <= 65535, 'Choose a local port 1024–65535')
  check(
    typeof model === 'string' &&
      /^[\w./:-]{1,100}$/.test(model) &&
      typeof prompt === 'string' &&
      prompt.trim() &&
      prompt.length <= 1000,
    'Check model name and request',
  )
  const rules =
    'Respond with ONLY a JSON array of 1 to 24 edits. Each requires bone (an existing ID). Formats: {op:"recolor",bone,color:"#rrggbb"} resets face paint, {op:"box",bone,origin:[x,y,z],size:[w,h,d],color:"#rrggbb"} adds empty voxels, {op:"pivot",bone,value:[x,y,z]}, {op:"key",bone,clip,channel:"position"|"rotation"|"scale",time:number,value:[x,y,z]}. Use integer box coordinates within -128 to 127, sides 1–64, maximum 4096 voxels, time in seconds on 0.05 grid within clip, angles in degrees. No markdown.'
  const context = {
    bones: a.bones.map(({ id, parent, pivot }) => ({ id, parent, pivot })),
    selected: bone,
    clip,
    seconds: Object.fromEntries(Object.entries(a.clips).map(([id, c]) => [id, c.length])),
    count: a.voxels.length,
  }
  const response = await transport('http://127.0.0.1:' + port + '/v1/chat/completions', {
    method: 'POST',
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(30000)]) : AbortSignal.timeout(30000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      temperature: 0,
      max_tokens: 900,
      messages: [
        { role: 'system', content: rules },
        { role: 'user', content: JSON.stringify({ context, prompt }) },
      ],
    }),
  })
  check(response.ok, 'Local server returned ' + response.status)
  const reader = response.body.getReader(),
    decoder = new TextDecoder()
  let raw = '',
    size = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    if ((size += value.length) > 65536) {
      await reader.cancel()
      throw Error('Reply exceeds 64 KiB')
    }
    raw += decoder.decode(value, { stream: true })
  }
  try {
    return JSON.parse(JSON.parse(raw + decoder.decode()).choices[0].message.content)
  } catch {
    throw Error('Local model did not return a JSON edit array')
  }
}
