import test from 'node:test';
import assert from 'node:assert/strict';
import {applyAction,initialState,count,phase} from '../src/game.ts';
import {ORDERS,MISSION,READY} from '../src/scenario.ts';
import {createWorldDefinition,frame} from '../src/world.ts';
import {nextDemoTask} from '../src/demo.ts';

test('partially loaded gifts keep their slots as other orders finish',async()=>{
  const world=await createWorldDefinition();
  let s=applyAction(initialState(),{type:'priority',role:'maker',priority:'teddy'}).state;
  while(!count(s,READY))s=applyAction(s,{type:'shift'}).state;
  s=applyAction(s,{type:'load'}).state;
  const partial=frame(world,s).instances.filter(i=>s.gifts[i.id]===MISSION.cargo);
  assert.ok(partial.length>0&&partial.length<ORDERS.length);
  for(const kind of ['prepare','load']){
    const task=nextDemoTask(s);
    assert.equal(task.kind,kind);
    for(const action of task.actions)s=applyAction(s,action).state;
  }
  assert.equal(phase(s),'won');
  const gifts=frame(world,s).instances.filter(i=>s.gifts[i.id]===MISSION.cargo);
  assert.equal(new Set(gifts.map(i=>i.pose.position.join(','))).size,ORDERS.length);
  for(const gift of partial)assert.deepEqual(gifts.find(i=>i.id===gift.id)!.pose.position,gift.pose.position);
});
