// Original, indexed six-sided crystal for testing the converter.
export function crystal() {
  const verts = [
      [0, 1.5, 0],
      [0, -1, 0],
    ],
    indices = []
  for (let i = 0; i < 6; i++) {
    const t = (i * Math.PI) / 3
    verts.push([Math.cos(t), 0, Math.sin(t)])
    indices.push(0, 2 + ((i + 1) % 6), 2 + i)
  }
  for (let i = 0; i < 6; i++) indices.push(1, 2 + i, 2 + ((i + 1) % 6))
  const bin = Buffer.alloc(96 + indices.length)
  verts.flat().forEach((n, i) => bin.writeFloatLE(n, i * 4))
  bin.set(indices, 96)
  const data = {
    asset: { version: '2.0', generator: 'Nak Voxel Studio' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [
      { primitives: [0, 1].map((i) => ({ attributes: { POSITION: 0 }, indices: i + 1, material: i })) },
    ],
    materials: [
      [0.04, 0.84, 0.55, 1],
      [0.02, 0.38, 0.68, 1],
    ].map((baseColorFactor) => ({ pbrMetallicRoughness: { baseColorFactor } })),
    buffers: [{ byteLength: bin.length }],
    bufferViews: [
      { buffer: 0, byteLength: 96 },
      { buffer: 0, byteOffset: 96, byteLength: 36 },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: 8,
        type: 'VEC3',
        min: [-1, -1, -0.8660254],
        max: [1, 1.5, 0.8660254],
      },
      ...[0, 1].map((i) => ({
        bufferView: 1,
        byteOffset: i * 18,
        componentType: 5121,
        count: 18,
        type: 'SCALAR',
      })),
    ],
  }
  const text = JSON.stringify(data),
    body = Buffer.from(text.padEnd(Math.ceil(text.length / 4) * 4, ' '))
  const header = Buffer.alloc(20),
    tail = Buffer.alloc(8)
  ;[0x46546c67, 2, 28 + body.length + bin.length, body.length, 0x4e4f534a].forEach((n, i) =>
    header.writeUInt32LE(n, i * 4),
  )
  tail.writeUInt32LE(bin.length)
  tail.writeUInt32LE(0x004e4942, 4)
  return Buffer.concat([header, body, tail, bin])
}
