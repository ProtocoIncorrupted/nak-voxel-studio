import test from 'node:test'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { appendFile, cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { unzipSync } from 'fflate'

test('release rebuilds the HTML and samples before creating the source ZIP', async () => {
  const root = fileURLToPath(new URL('../', import.meta.url))
  const dir = await mkdtemp(join(tmpdir(), 'nak-package-'))
  try {
    for (const name of ['src', 'scripts', 'Launch Nak Voxel Studio.cmd', '.gitignore',
      'package.json', 'package-lock.json', 'README.md', 'CHANGELOG.md', 'CONTRIBUTING.md', 'CODE_OF_CONDUCT.md', 'docs/ember-fox.png', 'TEST-REPORT.md', 'LICENSE'])
      await cp(join(root, name), join(dir, name), { recursive: true })
    await symlink(join(root, 'node_modules'), join(dir, 'node_modules'), 'junction')
    await mkdir(join(dir, 'tests'))
    await mkdir(join(dir, 'build'))
    const name = 'Nak Voxel Studio.html'
    await writeFile(join(dir, 'build', name), 'stale build')
    const marker = 'regression-check-release-bundle'
    await appendFile(join(dir, 'src/app.js'), '\nconsole.info(' + JSON.stringify(marker) + ')\n')
    execFileSync(process.execPath, ['scripts/release.mjs'], { cwd: dir })
    const html = await readFile(join(dir, 'release', name))
    assert.ok(html.includes(marker))
    const zip = unzipSync(await readFile(join(dir, 'release/Nak Voxel Studio - Source.zip')))
    assert.deepEqual(Buffer.from(zip['Nak Voxel Studio/build/' + name]), html)
    assert.deepEqual(Buffer.from(zip['Nak Voxel Studio/samples/Ember Grove.mcaddon']),
      await readFile(join(dir, 'release/Ember Grove.mcaddon')))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
