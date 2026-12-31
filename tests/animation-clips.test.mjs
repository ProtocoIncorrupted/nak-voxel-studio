import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blankProject, pose, putKey, renameBone, validate } from '../src/model.js'
import { animations } from '../src/bedrock.js'
import { point, transforms } from '../src/space.js'

test('a nested rig preserves the pivot, interpolated pose and tracks when renamed', () => {
  const p = blankProject(), a = p.entity
  a.bones.push({id:'leg',parent:'root',pivot:[4,1,0]}, {id:'foot',parent:'leg',pivot:[4,0,0]})
  a.voxels.push({p:[4,0,0],b:'foot',c:'#ff0000'})
  const c = a.clips.walk
  for (const [t, degrees] of [[0,0],[1,180]]) putKey(c,'leg','rotation',t,[0,0,degrees])
  putKey(c,'root','position',0,[1,0,0])
  renameBone(a,'leg','shin')
  validate(p)
  assert.equal(a.bones[2].parent,'shin')
  const world = transforms(a,c,0.5)
  assert.deepEqual(point(world.get('shin'),[4,1,0]).map(Math.round),[5,1,0])
  assert.deepEqual(point(world.get('foot'),[4,0,0]).map(Math.round),[6,1,0])
})
test('item use and entity air map separately; all three clip interpolations match exported ticks', () => {
  const p = blankProject()
  for (const kind of ['entity','item']) {
    const a = p[kind], held = kind === 'item', special = held ? 'use' : 'air'
    for (const [i, id] of ['idle','walk',special].entries()) {
      const c = a.clips[id]
      c.interpolation = ['step','smooth','linear'][i]
      c.loop = i !== 2
      for (const [t,x] of [[0,0],[0.5,8],[1,-4]]) putKey(c,'root','position',t,[x,0,0])
    }
    const {refs,controllers,animations: bank} = animations(a,'fixture.'+kind,held,'attach')
    const controller = controllers.animation_controllers[refs.motion]
    assert.equal(controller.initial_state,'idle')
    for (const id of ['idle','walk',special]) {
      const entry = bank.animations[refs[id]], states = controller.states
      assert.deepEqual(states[id].animations,[id])
      assert.equal(entry.loop,id === special ? 'hold_on_last_frame' : true)
      if (id !== special) assert.deepEqual(states[id].transitions[0],{[special]: held ? 'query.is_using_item' : '!query.is_on_ground'})
      const keys = entry.bones.root.position
      if (id === 'idle') {
        assert.deepEqual(keys['0.50'].pre,pose(a.clips[id],'root',0.45).position)
        assert.deepEqual(keys['0.50'].post,pose(a.clips[id],'root',0.5).position)
      } else if (id === 'walk') {
        for (let n=0;n<=20;n++) assert.ok(Math.abs(keys[(n/20).toFixed(2)][0]-pose(a.clips[id],'root',n/20).position[0]) < 0.00051)
      } else {
        assert.equal((keys['0.00'][0]+keys['0.50'][0])/2,pose(a.clips[id],'root',0.25).position[0])
      }
    }
  }
})
