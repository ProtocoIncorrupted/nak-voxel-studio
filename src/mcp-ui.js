// No networking on offline launch; only an explicit click in the local companion pairs a tab.
import { matches, proposalSchema } from './mcp-schema.js'
export function editorBridge(readSnapshot, notify) {
  let sessionID = ''
  const snapshot = () => {
    const s = readSnapshot()
    return { ...s, revision: sessionID + ':' + s.revision }
  }
  const companion =
    location.protocol === 'http:' &&
    location.hostname === '127.0.0.1' &&
    location.pathname === '/studio'
  let token = '',
    timer,
    pending = null,
    inReview = false,
    status = 'Not connected',
    show = () => {},
    lastResult = '',
    epoch = 0
  const headers = () => ({
    'Content-Type': 'application/json',
    'X-Nak-UI': '1',
    ...(token ? { Authorization: 'Bearer ' + token } : {}),
  })
  async function post(path, body) {
    const r = await fetch('/ui/' + path, {
      method: 'POST',
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      headers: headers(),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    })
    const data = await r.json()
    if (!r.ok) throw Error(data.error || 'Bridge unavailable')
    return data
  }
  function reset(message) {
    epoch++
    clearTimeout(timer)
    token = ''
    pending = null
    inReview = false
    lastResult = ''
    status = message
    show()
  }
  async function poll(n) {
    if (!token || n !== epoch) return
    try {
      const data = await post('sync', {
        context: { ...snapshot(), lastProposal: lastResult || null },
        reviewing: !!pending || inReview,
      })
      if (n !== epoch) return
      if (data.proposal) {
        if (
          !matches(proposalSchema, data.proposal) ||
          data.proposal.revision !== snapshot().revision
        ) {
          lastResult = 'Rejected: stale or invalid proposal'
        } else {
          pending = data.proposal
          lastResult = 'Awaiting user review'
          notify('Agent proposal ready. Open AI Agent to review.')
        }
      }
      status = data.connected ? 'Connected to MCP client' : 'Client disconnected'
      show()
      timer = setTimeout(() => poll(n), 800)
    } catch {
      if (n === epoch) reset('Connection lost. Reconnect to share again.')
    }
  }
  function finish(result) {
    pending = null
    inReview = false
    lastResult = result
    show()
  }
  return {
    get connected() {
      return !!token
    },
    get pending() {
      return !!pending
    },
    async disconnect() {
      const request = token ? post('disconnect', {}).catch(() => {}) : null
      reset('Disconnected')
      await request
    },
    markup() {
      return (
        '<div id="mcpPane" hidden><p>Use your own local Codex or Claude Code agent. It can read this project’s title, namespace, asset summary, bone pivots and clip lengths, and propose edits. The agent provider may receive those details. Applying an edit is always your choice.</p><p><b id="mcpStatus" role="status"></b></p>' +
        (companion
          ? '<button id="mcpPair" type="button"></button>'
          : '<p>From the extracted source project folder, run a setup command below and restart your agent. Then open <b>http://127.0.0.1:46461/studio</b> on the same computer and enable sharing there. To keep this model, save its project and reopen it in that tab.</p>') +
        '<div id="mcpProposal" hidden><p>An agent proposal is waiting. Your model has not changed.</p><button type="button" id="mcpReview">Review proposal</button> <button type="button" id="mcpDismiss">Dismiss</button></div><details><summary>Connect your agent · copy setup command</summary><p>Run from the folder containing scripts/nak-mcp.mjs, then restart your local agent. Only one agent at a time.</p><label>Shell <select id="mcpShell"><option value="ps">PowerShell</option><option value="sh">macOS / Linux shell</option></select></label><label>Agent <select id="mcpClient"><option value="codex">Codex</option><option value="claude">Claude Code</option></select></label><textarea id="mcpCommand" readonly aria-label="MCP setup command"></textarea><button type="button" id="mcpCopy">Copy setup command</button> <button type="button" id="mcpHandoff">Copy instructions for my agent</button></details></div>'
      )
    },
    mount(review) {
      const el = (id) => document.getElementById(id),
        pane = el('mcpPane')
      const paint = () => {
        if (!pane?.isConnected) return
        el('mcpStatus').textContent = token
          ? status
          : 'Disconnected · ' + (status === 'Not connected' ? 'not sharing this editor' : status)
        if (el('mcpPair'))
          el('mcpPair').textContent = token
            ? 'Disconnect and stop sharing'
            : 'Enable sharing with local agent'
        el('mcpProposal').hidden = !pending
      }
      show = paint
      paint()
      if (el('mcpPair'))
        el('mcpPair').onclick = async (e) => {
          const b = e.currentTarget
          b.disabled = true
          try {
            if (token) {
              await this.disconnect()
              return
            }
            const n = ++epoch,
              result = await post('connect', {})
            if (n !== epoch) return
            sessionID = crypto.randomUUID().slice(0, 8)
            token = result.token
            status = 'Connecting'
            await poll(n)
          } catch (err) {
            reset(err.message)
          } finally {
            b.disabled = false
            paint()
          }
        }
      el('mcpDismiss').onclick = () => finish('Dismissed by user')
      el('mcpReview').onclick = () => {
        if (!pending) return
        const p = pending
        if (p.revision !== snapshot().revision) {
          finish('Rejected: editor changed')
          notify('Editor changed. Ask the agent for a fresh proposal.')
          return
        }
        inReview = true
        pending = null
        const n = epoch
        try {
          review(
            p.commands,
            () => !!token && n === epoch && p.revision === snapshot().revision,
            finish,
          )
        } catch (e) {
          finish('Invalid proposal')
          notify(e.message)
        }
      }
      const cmd = () => {
        const client =
          el('mcpClient').value === 'codex'
            ? 'codex mcp add nak-voxel -- node '
            : 'claude mcp add --scope local --transport stdio nak-voxel -- node '
        el('mcpCommand').value =
          client +
          (el('mcpShell').value === 'ps'
            ? '(Resolve-Path -LiteralPath ./scripts/nak-mcp.mjs).Path'
            : '"$PWD/scripts/nak-mcp.mjs"')
      }
      el('mcpShell').value = /Win/i.test(navigator.platform) ? 'ps' : 'sh'
      el('mcpShell').onchange = el('mcpClient').onchange = cmd
      cmd()
      const copy = async (id, value) => {
        try {
          await navigator.clipboard.writeText(value)
          el(id).textContent = 'Copied'
        } catch {
          const box = el('mcpCommand')
          box.value = value
          box.select()
          notify('Text selected. Press Ctrl+C or Command+C to copy.')
        }
      }
      el('mcpCopy').onclick = () => {
        cmd()
        return copy('mcpCopy', el('mcpCommand').value)
      }
      el('mcpHandoff').onclick = () => {
        cmd()
        return copy(
          'mcpHandoff',
          'In my extracted Nak Voxel Studio project, set up its local MCP server with this command: ' +
            el('mcpCommand').value +
            ' . After I restart the client and enable sharing at http://127.0.0.1:46461/studio, read my active project using nak_get_context. Use nak_propose_edits only when I request an edit; I will review and apply it myself.',
        )
      }
    },
    get companion() {
      return companion
    },
  }
}
