import { zlibSync, unzlibSync, inflateSync, strToU8, strFromU8, zipSync } from 'fflate'
import { check, parseProject, PROJECT_BYTES } from './model.js'
export const json = (value) => strToU8(JSON.stringify(value, null, 2) + '\n')
export const zip = (files) => zipSync(files, { level: 6, mtime: new Date(2025, 0, 1) })
const table = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0)
  return n
})
function crc(data) {
  let n = -1
  for (const b of data) n = (n >>> 8) ^ table[(n ^ b) & 255]
  return (n ^ -1) >>> 0
}
function join(...parts) {
  const result = new Uint8Array(parts.reduce((n, x) => n + x.length, 0))
  let i = 0
  for (const p of parts) {
    result.set(p, i)
    i += p.length
  }
  return result
}
function uint(n) {
  return new Uint8Array([n >>> 24, n >>> 16, n >>> 8, n])
}
function chunk(id, data) {
  const bytes = join(strToU8(id), data)
  return join(uint(data.length), bytes, uint(crc(bytes)))
}
const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
export function png(width, height, rgba, project) {
  const scans = new Uint8Array(height * (width * 4 + 1))
  for (let y = 0; y < height; y++)
    scans.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1)
  const header = join(uint(width), uint(height), new Uint8Array([8, 6, 0, 0, 0]))
  const extra = []
  // Private ancillary PNG chunk. Keeps the .mcaddon root limited to actual packs.
  if (project) {
    const raw = strToU8(JSON.stringify(project))
    check(raw.length <= PROJECT_BYTES, 'Project exceeds 16 MiB')
    extra.push(chunk('naKs', join(uint(raw.length), zlibSync(raw))))
  }
  return join(
    signature,
    chunk('IHDR', header),
    ...extra,
    chunk('IDAT', zlibSync(scans)),
    chunk('IEND', new Uint8Array()),
  )
}
const view = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
function projectFromIcon(bytes) {
  const v = view(bytes)
  check(
    signature.every((b, i) => bytes[i] === b),
    'Invalid pack icon',
  )
  for (let p = 8; p + 12 <= bytes.length;) {
    const length = v.getUint32(p),
      end = p + 8 + length
    check(
      end + 4 <= bytes.length && crc(bytes.subarray(p + 4, end)) === v.getUint32(end),
      'Damaged PNG chunk',
    )
    if (strFromU8(bytes.subarray(p + 4, p + 8)) === 'naKs') {
      const size = v.getUint32(p + 8)
      check(size > 0 && size <= PROJECT_BYTES, 'Snapshot is too large')
      const data = unzlibSync(bytes.subarray(p + 12, end), { out: new Uint8Array(size + 1) })
      check(data.length === size, 'Truncated Studio project')
      return parseProject(strFromU8(data))
    }
    p = end + 4
  }
}
// Read only a specific file in our own nested archives. Never extract paths to disk.
function member(bytes, match, cap) {
  const v = view(bytes),
    end = bytes.length - 22
  check(end >= 0 && v.getUint32(end, true) === 0x06054b50, 'Expected a Nak Studio ZIP archive')
  const count = v.getUint16(end + 10, true)
  check(count <= 128, 'Too many archive entries')
  let p = v.getUint32(end + 16, true)
  for (let i = 0; i < count; i++) {
    check(v.getUint32(p, true) === 0x02014b50, 'Invalid ZIP directory')
    const n = v.getUint16(p + 28, true),
      name = strFromU8(bytes.subarray(p + 46, p + 46 + n))
    if (match.test(name)) {
      const size = v.getUint32(p + 24, true),
        offset = v.getUint32(p + 42, true),
        compressed = v.getUint32(p + 20, true),
        method = v.getUint16(p + 10, true)
      check(
        size <= cap && [0, 8].includes(method) && v.getUint32(offset, true) === 0x04034b50,
        'Unsupported or oversized archive member',
      )
      const start = offset + 30 + v.getUint16(offset + 26, true) + v.getUint16(offset + 28, true)
      check(start + compressed <= bytes.length, 'Truncated archive')
      const stream = bytes.subarray(start, start + compressed)
      const data = method === 0 ? stream : inflateSync(stream, { out: new Uint8Array(size + 1) })
      check(data.length === size && crc(data) === v.getUint32(p + 16, true), 'Damaged archive member')
      return data
    }
    p += 46 + n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true)
  }
  throw Error('Only .mcaddon files exported by Nak Voxel Studio can be reopened')
}
export function importAddon(bytes) {
  check(bytes.length <= 16 * 1024 * 1024, 'Pack exceeds 16 MiB')
  const rp = member(bytes, /^[a-z0-9_]+_rp\.mcpack$/i, 12 * 1024 * 1024)
  const p = projectFromIcon(member(rp, /^pack_icon\.png$/, 9 * 1024 * 1024))
  check(p, 'Missing Studio snapshot')
  return p
}
