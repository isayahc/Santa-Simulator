import test from 'node:test';
import assert from 'node:assert/strict';
import { planCarry,carryFrame } from '../src/carry.ts';
import { createWorldDefinition,frame,exportScene } from '../src/world.ts';
import { initialState,applyAction } from '../src/game.ts';
import { ORDERS } from '../src/scenario.ts';

const instance=(f:ReturnType<typeof frame>,id:string)=>f.instances.find(i=>i.id===id)!;
test('wrapped gift animation carries the actual gift identity with posed elf mittens and finishes at canonical dispatch',async()=>{
  const world=await createWorldDefinition();let state=initialState(),clip:ReturnType<typeof planCarry>;
  for(let i=0;i<12;i++){
    const before=state;state=applyAction(before,{type:'shift'}).state;
    clip=planCarry(world,before,state,{type:'shift'});if(clip)break;
  }
  assert.ok(clip);assert.ok(clip.moves.length);const snapshot=JSON.stringify(state),canonical=exportScene(world,state);
  const move=clip.moves[0],start=carryFrame(clip,move.start),mid=carryFrame(clip,move.start+move.duration*.55),end=carryFrame(clip,clip.duration);
  assert.deepEqual(instance(start,move.giftId).pose.position,move.from);
  assert.notDeepEqual(instance(mid,move.giftId).pose.position,move.from);
  assert.notDeepEqual(instance(mid,move.giftId).pose.position,move.to);
  const elf=instance(mid,'elf-packer');assert.ok(Object.keys(elf.pose.parts).length>=4);
  assert.notDeepEqual(elf.pose.position,instance(end,'elf-packer').pose.position);
  assert.equal(instance(mid,move.giftId).pose.visible,true);
  assert.equal(instance(mid,'wip-'+move.giftId).pose.visible,false);
  assert.deepEqual(end,frame(world,state));assert.equal(JSON.stringify(state),snapshot);assert.equal(exportScene(world,state),canonical);
});
test('loading animates exactly the reserved sleigh cargo, with unique visible gift identities and stable endpoints',async()=>{
  const world=await createWorldDefinition();let state=initialState();
  while(ORDERS.some(o=>state.gifts[o.id]!=='warehouse'))state=applyAction(state,{type:'shift'}).state;
  const before=state;state=applyAction(before,{type:'load'}).state;
  const clip=planCarry(world,before,state,{type:'load'});assert.ok(clip);
  assert.equal(clip.moves.length,6);
  assert.equal(new Set(clip.moves.map(m=>m.role)).size,3);
  assert.deepEqual(clip.moves.map(m=>m.giftId),ORDERS.filter(o=>state.gifts[o.id]==='sleigh').map(o=>o.id));
  for(let t=0;t<=clip.duration;t+=100){
    const f=carryFrame(clip,t,true);assert.equal(instance(f,'santa-player').pose.visible,false);
    assert.equal(f.instances.filter(i=>i.id.startsWith('gift-')&&i.pose.visible).length,10);
    for(const m of clip.moves)assert.ok(instance(f,m.giftId).pose.position.every(Number.isFinite));
  }
  for(const m of clip.moves){
    assert.deepEqual(instance(carryFrame(clip,m.start),m.giftId).pose.position,m.from);
    assert.deepEqual(instance(carryFrame(clip,m.start+m.duration),m.giftId).pose.position,m.to);
  }
  assert.deepEqual(carryFrame(clip,clip.duration),frame(world,state));
  assert.equal(planCarry(world,state,applyAction(state,{type:'fly',destination:'pine'}).state,{type:'fly',destination:'pine'}),undefined);
});
