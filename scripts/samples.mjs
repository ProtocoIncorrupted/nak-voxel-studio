import { mkdir, writeFile } from 'node:fs/promises'
import { sampleProject } from '../src/sample.js'
import { exportAddon } from '../src/bedrock.js'
import { crystal } from './crystal.mjs'

// Stable v4 fixture IDs for reproducibility. Browser exports use new random IDs.
const sampleIds = [
  '190a8692-b1d9-46e6-96ee-1df924c1eff5',
  '0017e566-5b59-445b-93dd-a9b38e24954b',
  'e2cc0c6a-6f82-4e58-8113-931d37b9c660',
  'd7ed3aa6-a2b9-4327-83f9-c36f6ce27742',
]
const p = sampleProject()
await mkdir('samples', { recursive: true })
await writeFile('samples/Ember Grove.nak', JSON.stringify(p))
await writeFile(
  'samples/Ember Grove.mcaddon',
  exportAddon(p, () => sampleIds.shift()),
)
await writeFile('samples/Mint Crystal.glb', crystal())
console.log('Wrote editable sample, Bedrock add-on, and static GLB fixture.')
