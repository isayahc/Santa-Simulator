import test from 'node:test';
import assert from 'node:assert/strict';
import { parseScene,loadScene } from 'open-industries/scene';
import { createWorldDefinition,exportScene,frame } from '../src/world.ts';
import { initialState,applyAction } from '../src/game.ts';
import { ORDERS,getStop } from '../src/scenario.ts';

test('installed OI SDK validates complete scene and state-derived placement/visibility', async ()=>{
  const w=await createWorldDefinition(), s=initialState();
  const doc=parseScene(exportScene(w,s));await loadScene(doc);
  assert.equal(doc.units,'m');assert.equal(doc.upAxis,'Y');
  assert.equal(doc.instances.filter(i=>i.id.startsWith('gift-')).length,ORDERS.length);
  assert.equal(frame(w,s).instances.filter(i=>i.id.startsWith('gift-')&&i.pose.visible).length,0);
  const made=applyAction(s,{type:'make'}).state;
  const loaded=applyAction(made,{type:'load'}).state;
  const arrived=applyAction(loaded,{type:'fly',destination:'pine'}).state;
  const delivered=applyAction(arrived,{type:'deliver'}).state;
  const f=frame(w,delivered);
  assert.equal(f.instances.filter(i=>i.id.startsWith('gift-')&&i.pose.visible).length,2);
  assert.deepEqual(f.instances.find(i=>i.id==='santa-sleigh')!.pose.position,getStop('pine').parking);
  assert.equal(f.revision,String(delivered.revision));
  assert.equal(frame(w,s).instances.filter(i=>i.id.startsWith('gift-')&&i.pose.visible).length,0);
});
