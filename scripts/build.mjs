import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { build } from 'esbuild'
const read = (path) => readFile(path, 'utf8')
const { outputFiles } = await build({
  entryPoints: ['src/app.js'],
  bundle: true,
  write: false,
  minify: true,
  legalComments: 'inline',
  target: 'es2022',
})
const licenses = await Promise.all(
  ['fflate', 'lucide', '@fontsource-variable/inter'].map(
    async (name) => name + '\n' + (await read('node_modules/' + name + '/LICENSE')),
  ),
)
const license = (await read('LICENSE')) + '\n\n' + licenses.join('\n\n')
const font = (
  await readFile('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2')
).toString('base64')
const css = (await read('src/style.css')).replace('FONT_DATA', font)
const page = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; font-src data:; script-src 'unsafe-inline'; connect-src http://127.0.0.1:*; base-uri 'none'; form-action 'none'; object-src 'none'">
<title>Nak Voxel Studio</title>
<style>${css}</style></head>
<body><noscript>Nak Voxel Studio needs JavaScript enabled.</noscript>
<script>${outputFiles[0].text.replace(/<\/script/gi, '<\\/script')}</script>
<!--\n${license.replaceAll('--', '- -')}\n-->
</body></html>`
await mkdir('build', { recursive: true })
await writeFile('build/Nak Voxel Studio.html', page)
await writeFile('THIRD_PARTY.txt', licenses.join('\n\n'))
console.log('Built ' + Buffer.byteLength(page) + ' bytes, all dependencies embedded.')
