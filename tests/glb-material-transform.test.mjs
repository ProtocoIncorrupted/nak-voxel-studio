import { strict as assert } from 'node:assert'
import test from 'node:test'
import { voxelize } from '../src/glb.js'

// Three original vertices, interleaved padding, one unindexed right triangle.
function fixture(change = () => {}) {
  const bin = Buffer.alloc(48)
  ;[[0,0,0],[2,0,0],[0,1,0]].flatMap((p,i) => p.map((v,j) => bin.writeFloatLE(v, i*16+j*4)))
  const d = { asset: {version:'2.0'}, scene:0, scenes:[{nodes:[0]}], nodes:[{mesh:0}],
    meshes:[{primitives:[{attributes:{POSITION:0}}]}], buffers:[{byteLength:48}],
    bufferViews:[{buffer:0,byteLength:48,byteStride:16}],
    accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[0,0,0],max:[2,1,0]}] }
  change(d)
  const str=JSON.stringify(d), js=Buffer.from(str.padEnd(Math.ceil(str.length/4)*4)), a=Buffer.alloc(20), b=Buffer.alloc(8)
  ;[0x46546c67,2,28+js.length+bin.length,js.length,0x4e4f534a].forEach((v,i)=>a.writeUInt32LE(v,4*i))
  b.writeUInt32LE(bin.length); b.writeUInt32LE(0x004e4942,4)
  return voxelize(Buffer.concat([a,js,b,bin]),8)
}
function fact(d,c) { d.materials=[{pbrMetallicRoughness:{baseColorFactor:c}}]; d.meshes[0].primitives[0].material=0 }
test('material omission and unconfigured PBR use glTF white, not editor purple',()=>{
  for (const change of [()=>{}, d=>{d.materials=[{}]; d.meshes[0].primitives[0].material=0}]) {
    assert.deepEqual([...new Set(fixture(change).voxels.map(v=>v.c))],['#ffffff'])
  }
})
test('linear PBR factors use the sRGB curve including dark colors',()=>{
  assert.deepEqual([...new Set(fixture(d=>fact(d,[0.001,0.5,1,1])).voxels.map(v=>v.c))],['#03bcff'])
})
test('invalid PBR values and invalid material references produce actionable errors',()=>{
  for (const color of [{}, [0.2,0.3,0.4], [1,1,1,-1]]) assert.throws(()=>fixture(d=>fact(d,color)), /Invalid material color/)
  assert.throws(()=>fixture(d=>{d.meshes[0].primitives[0].material=2}),/Invalid material index/)
})
test('one strided triangle becomes a bounded shell, not its entire box',()=>{
  const {voxels,triangles}=fixture()
  assert.equal(triangles,1)
  const xs=voxels.map(v=>v.p[0]),ys=voxels.map(v=>v.p[1])
  assert.equal(Math.max(...xs)-Math.min(...xs)+1,8); assert.equal(Math.max(...ys)-Math.min(...ys)+1,4)
  assert.ok(voxels.every(v=>v.p[2]===0)); assert.ok(!voxels.some(v=>v.p[0]===Math.max(...xs)&&v.p[1]===Math.max(...ys)))
})
test('nested rotated/scaled node matches equivalent column-major matrix transform',()=>{
  const shape=(d)=>fixture(d).voxels.map(v=>v.p.join(',')).sort()
  const nested=shape(d=>{d.nodes=[{translation:[5,-3,4],children:[1]},{mesh:0,scale:[1,3,1],rotation:[0,0,Math.SQRT1_2,Math.SQRT1_2]}]})
  const matrix=shape(d=>{d.nodes=[{mesh:0,matrix:[0,1,0,0,-3,0,0,0,0,0,1,0,5,-3,4,1]}]})
  assert.deepEqual(nested,matrix)
})
