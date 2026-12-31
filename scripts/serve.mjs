import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export async function serve(path = 'build/Nak Voxel Studio.html') {
  const html = await readFile(path)
  const server = createServer((req, res) => {
    if (req.method !== 'GET' || req.url !== '/') {
      res.writeHead(404)
      res.end()
      return
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(html)
  })
  await new Promise((ok, fail) => {
    server.once('error', fail)
    server.listen(0, '127.0.0.1', ok)
  })
  return server
}
if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = await serve()
  console.log(
    'Open http://127.0.0.1:' + server.address().port + '/ in your browser. Press Ctrl+C to stop.',
  )
}
