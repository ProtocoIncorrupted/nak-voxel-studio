// The local MCP client spawns this process. stdout is JSON-RPC ONLY.
import http from 'node:http'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { tools, matches } from '../src/mcp-schema.js'

const port = process.env.NAK_MCP_PORT === undefined ? 46461 : Number(process.env.NAK_MCP_PORT)
if (!Number.isInteger(port) || port < 0 || port > 65535) throw Error('Invalid NAK_MCP_PORT')
const page = new URL('../build/Nak Voxel Studio.html', import.meta.url)
let origin,
  token = '',
  seen = 0,
  context = null,
  queued = null,
  reviewing = false,
  phase = 0,
  editorServer
let version
const uid = () => randomBytes(24).toString('base64url')
const live = () => token && context && Date.now() - seen < 15000
const clear = () => {
  token = ''
  seen = 0
  context = queued = null
  reviewing = false
}
function json(res, code, value) {
  res.writeHead(code, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(value))
}
async function start() {
  const html = await readFile(page)
  editorServer = http.createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Content-Security-Policy', "frame-ancestors 'none'")
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if (!origin || req.headers.host !== new URL(origin).host)
      return json(res, 403, { error: 'Host denied' })
    if (req.method === 'GET' && req.url === '/studio') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(html)
      return
    }
    if (req.method !== 'POST' || !['/ui/connect', '/ui/sync', '/ui/disconnect'].includes(req.url))
      return json(res, 404, { error: 'Not found' })
    if (
      req.headers.origin !== origin ||
      req.headers['x-nak-ui'] !== '1' ||
      req.headers['content-type'] !== 'application/json'
    )
      return json(res, 403, { error: 'Same-origin editor request required' })
    try {
      let bytes = 0,
        chunks = []
      for await (const chunk of req) {
        bytes += chunk.length
        if (bytes > 32768) {
          json(res, 413, { error: 'Message too large' })
          return
        }
        chunks.push(chunk)
      }
      const body = JSON.parse(Buffer.concat(chunks).toString())
      if (req.url === '/ui/connect') {
        if (phase !== 2) return json(res, 409, { error: 'Waiting for the MCP client handshake' })
        if (token && Date.now() - seen < 90000)
          return json(res, 409, { error: 'Another tab is sharing. Disconnect it first.' })
        clear()
        token = uid()
        seen = Date.now()
        return json(res, 200, { token })
      }
      if (!token || Date.now() - seen >= 90000 || req.headers.authorization !== 'Bearer ' + token)
        return json(res, 403, { error: 'Session expired. Reconnect in AI Agent.' })
      if (req.url === '/ui/disconnect') {
        clear()
        return json(res, 200, { disconnected: true })
      }
      if (
        !body.context ||
        typeof body.context.revision !== 'string' ||
        typeof body.reviewing !== 'boolean'
      )
        return json(res, 400, { error: 'Invalid editor snapshot' })
      context = body.context
      seen = Date.now()
      reviewing = body.reviewing
      const proposal = queued
      if (proposal) {
        queued = null
        reviewing = true
      }
      return json(res, 200, { connected: phase === 2, proposal })
    } catch {
      return json(res, 400, { error: 'Invalid editor message' })
    }
  })
  editorServer.requestTimeout = 6000
  editorServer.headersTimeout = 6000
  await new Promise((ok, fail) => {
    editorServer.once('error', fail)
    editorServer.listen(port, '127.0.0.1', ok)
  })
  origin = 'http://127.0.0.1:' + editorServer.address().port
}
const content = (value, error = false) => ({
  content: [{ type: 'text', text: JSON.stringify(value) }],
  ...(error ? { isError: true } : {}),
})
const fault = (code, message) => ({ code, message })
async function dispatch(m) {
  if (
    !m ||
    m.jsonrpc !== '2.0' ||
    typeof m.method !== 'string' ||
    ('id' in m && typeof m.id !== 'string' && !Number.isSafeInteger(m.id))
  )
    throw fault(-32600, 'Invalid Request')
  if (m.method.startsWith('notifications/') && !('id' in m)) {
    if (m.method === 'notifications/initialized' && phase === 1) phase = 2
    return
  }
  if (!('id' in m)) return
  if (m.method === 'ping') return {}
  if (m.method === 'initialize') {
    if (phase !== 0) throw fault(-32600, 'Already initialized')
    if (
      typeof m.params?.protocolVersion !== 'string' ||
      !m.params?.clientInfo ||
      !m.params?.capabilities
    )
      throw fault(-32602, 'Invalid initialize parameters')
    try {
      await start()
    } catch {
      throw fault(
        -32603,
        'Cannot serve Studio. Check the build and close another bridge on this port.',
      )
    }
    const supported = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
    version = supported.includes(m.params.protocolVersion) ? m.params.protocolVersion : '2025-06-18'
    phase = 1
    return {
      protocolVersion: version,
      capabilities: { tools: {} },
      serverInfo: { name: 'nak-voxel-studio', version: '1.1.0' },
      instructions:
        'Ask the user to open ' +
        origin +
        '/studio and enable AI Agent → MCP sharing. Tools can only propose edits.',
    }
  }
  if (phase !== 2) throw fault(-32600, 'Initialize this MCP session first')
  if (m.method === 'tools/list') return { tools }
  if (m.method !== 'tools/call') throw fault(-32601, 'Method not found')
  const tool = tools.find((t) => t.name === m.params?.name)
  if (!tool) throw fault(-32602, 'Unknown tool')
  const args = m.params.arguments ?? {}
  if (!matches(tool.inputSchema, args))
    return content({ error: 'Arguments do not match the tool schema.' }, true)
  if (!live())
    return content(
      {
        error:
          'No live editor is sharing. Open ' +
          origin +
          '/studio, choose AI Agent, then enable sharing.',
      },
      true,
    )
  if (tool.name === 'nak_get_context') return content(context)
  if (args.revision !== context.revision)
    return content({ error: 'Stale revision. Read the current context first.' }, true)
  if (queued || reviewing)
    return content({ error: 'Another proposal is waiting for review.' }, true)
  queued = args
  return content({ status: 'queued_for_review', applied: false })
}
const send = (v) => process.stdout.write(JSON.stringify(v) + '\n')
let buf = Buffer.alloc(0),
  skip = false
try {
  for await (const chunk of process.stdin) {
    let start = 0
    while (start < chunk.length) {
      const end = chunk.indexOf(10, start),
        segment = chunk.subarray(start, end < 0 ? undefined : end)
      if (!skip && buf.length + segment.length <= 65536) buf = Buffer.concat([buf, segment])
      else {
        skip = true
        buf = Buffer.alloc(0)
      }
      if (end < 0) break
      let m
      try {
        if (skip) throw fault(-32600, 'Message too large')
        try {
          m = JSON.parse(buf.toString('utf8'))
        } catch {
          throw fault(-32700, 'Parse error')
        }
        const result = await dispatch(m)
        if (result !== undefined) send({ jsonrpc: '2.0', id: m.id, result })
      } catch (e) {
        if (!m || typeof m.method !== 'string' || 'id' in m)
          send({
            jsonrpc: '2.0',
            id: m?.id ?? null,
            error: e?.code < 0 ? e : fault(-32603, 'Internal error'),
          })
      }
      buf = Buffer.alloc(0)
      skip = false
      start = end + 1
    }
  }
} finally {
  clear()
  editorServer?.closeAllConnections()
  editorServer?.close()
}
