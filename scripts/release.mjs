import { readFile, readdir, writeFile, copyFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { zip } from '../src/archive.js'

// Release from the current source, not a stale copy left in build/ or samples/.
await import('./build.mjs')
await import('./samples.mjs')

const files = {}
const add = async (path) => (files['Nak Voxel Studio/' + path] = new Uint8Array(await readFile(path)))
async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true })
  for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const path = dir + '/' + entry.name
    if (entry.isDirectory()) await walk(path)
    if (entry.isFile()) await add(path)
  }
}
for (const dir of ['src', 'scripts', 'tests', 'samples']) await walk(dir)
for (const name of [
  'build/Nak Voxel Studio.html',
  'Launch Nak Voxel Studio.cmd',
  '.gitignore',
  'package.json',
  'package-lock.json',
  'README.md', 'CHANGELOG.md', 'CONTRIBUTING.md', 'CODE_OF_CONDUCT.md', 'docs/ember-fox.png',
  'TEST-REPORT.md',
  'LICENSE',
  'THIRD_PARTY.txt',
])
  await add(name)
await mkdir('release', { recursive: true })
await writeFile('release/Nak Voxel Studio - Source.zip', zip(files))
for (const [src, name] of [
  ['build/Nak Voxel Studio.html', 'Nak Voxel Studio.html'],
  ['samples/Ember Grove.mcaddon', 'Ember Grove.mcaddon'],
  ['TEST-REPORT.md', 'Nak Voxel Studio - Test Report.md'],
])
  await copyFile(src, join('release', name))
console.log(
  'Packaged ' + Object.keys(files).length + ' source, build, documentation and fixture files.',
)
