import test from 'node:test';
import assert from 'node:assert/strict';
import { parseScene,loadScene } from 'open-industries/scene';
import { createWorldDefinition,exportScene,frame,nearbyGift } from '../src/world.ts';
import { initialState,applyAction,inventory,shipmentStatus } from '../src/game.ts';
import { ORDERS,getStop,MATERIALS,SHIPMENTS } from '../src/scenario.ts';

test('OI validates scene, ledger projection, avatar, and one visible representation per gift', async ()=>{
  const w=await createWorldDefinition();let s=initialState();
  const doc=parseScene(exportScene(w,s));await loadScene(doc);
  assert.equal(frame(w,s,true).instances.find(i=>i.id==='santa-player')!.pose.visible,false);
  assert.equal(frame(w,s).instances.find(i=>i.id==='santa-player')!.pose.visible,true);
  assert.equal(doc.instances.find(i=>i.id==='santa-player')!.visible,true);
  assert.equal(nearbyGift(w,s),undefined);
  assert.equal(doc.units,'m');assert.equal(doc.upAxis,'Y');
  assert.equal(doc.instances.filter(i=>i.id.startsWith('gift-')).length,ORDERS.length);
  for(let n=0;n<=10;n++){
    const f=frame(w,s);
    assert.deepEqual(f.instances.find(i=>i.id==='santa-player')!.pose.position,s.player);
    for(const m of MATERIALS)assert.equal(f.instances.filter(i=>i.id.startsWith(`raw-${m.id}-`)&&i.pose.visible).length,inventory(s)[m.id]);
    for(const q of SHIPMENTS)assert.equal(f.instances.find(i=>i.id===`lot-${q.id}`)!.pose.visible,['dock','receiving'].includes(shipmentStatus(s,q.id)));
    for(const o of ORDERS)assert.equal(f.instances.filter(i=>[o.id,`wip-${o.id}`].includes(i.id)&&i.pose.visible).length,s.gifts[o.id]==='unmade'?0:1);
    if(n<10)s=applyAction(s,{type:'shift'}).state;
  }
  const inspected=nearbyGift(w,applyAction(s,{type:'walk',direction:'north'}).state);
  assert.ok(inspected?.recipient&&inspected.address.includes('(fictional)'));
  const walked=applyAction(s,{type:'walk',direction:'south'}).state;
  assert.deepEqual(frame(w,walked).instances.find(i=>i.id==='santa-player')!.pose.position,walked.player);
  s=applyAction(s,{type:'load'}).state;s=applyAction(s,{type:'fly',destination:'pine'}).state;s=applyAction(s,{type:'deliver'}).state;
  const f=frame(w,s);assert.equal(f.instances.filter(i=>i.id.startsWith('gift-')&&i.pose.visible).length,10);
  assert.deepEqual(f.instances.find(i=>i.id==='santa-sleigh')!.pose.position,getStop('pine').parking);
  assert.equal(f.revision,String(s.revision));assert.equal(frame(w,initialState()).instances.filter(i=>i.id.startsWith('gift-')&&i.pose.visible).length,0);
});
