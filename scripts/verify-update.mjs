// Build first with npm run build. Uses a local Chromium; no inference or paid services.
import { spawnSync } from 'node:child_process'
const suites = ['ux', 'qa-agent-dialog', 'ux-dialog-continuity', 'qa-camera-lens', 'key-timing', 'paint-visibility', 'mcp-browser']
for (const name of suites) {
  const r = spawnSync(process.execPath, ['tests/' + name + '.mjs'], { stdio: 'inherit' })
  if (r.error) throw r.error
  if (r.status !== 0) process.exit(r.status || 1)
}
