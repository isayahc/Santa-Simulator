import test from 'node:test';
import assert from 'node:assert/strict';
import { initialState,applyAction,count } from '../src/game.ts';
import { planMotion,motionFrame,dist,WALK_SPEED } from '../src/motion.ts';
import { planCarry,carryFrame } from '../src/carry.ts';
import { createWorldDefinition,frame } from '../src/world.ts';
import { ORDERS } from '../src/scenario.ts';

const pose=(f:ReturnType<typeof frame>,id:string)=>f.instances.find(i=>i.id===id)!.pose;
test('normal walking and workshop carries have bounded consecutive displacements, including phase boundaries',async()=>{
  const world=await createWorldDefinition();let state=initialState();
  const walked=applyAction(state,{type:'walk',direction:'south'}).state;
  const walk=planMotion(world,state,walked,{type:'walk',direction:'south'})!;
  assert.ok(walk.duration>=800);assert.deepEqual(motionFrame(walk,walk.duration),frame(world,walked));
  for(let t=0;t<walk.duration;t+=50){
    assert.ok(dist(pose(motionFrame(walk,t),'santa-player').position,pose(motionFrame(walk,t+50),'santa-player').position)<=WALK_SPEED*.05+.0001);
  }
  const clips=[];
  while(count(state,'warehouse')<6){
    const before=state;state=applyAction(state,{type:'shift'}).state;
    const carry=planCarry(world,before,state,{type:'shift'});if(carry)clips.push(carry);
  }
  const loaded=applyAction(state,{type:'load'}).state;
  clips.push(planCarry(world,state,loaded,{type:'load'})!);
  for(const clip of clips){
    assert.ok(clip.duration>5000);
    let previous=carryFrame(clip,0);
    for(let t=50;t<clip.duration+50;t+=50){
      const current=carryFrame(clip,t);
      for(const id of ['elf-receiver','elf-maker','elf-packer']){
        assert.ok(dist(pose(previous,id).position,pose(current,id).position)<=WALK_SPEED*.05+.001,id+' at '+t);
      }
      previous=current;
    }
    assert.deepEqual(previous,clip.after);
  }
});
test('flight has continuous boarding and landing; the exact loaded gifts travel with the sleigh',async()=>{
  const world=await createWorldDefinition();let state=initialState();
  while(count(state,'warehouse')<6)state=applyAction(state,{type:'shift'}).state;
  state=applyAction(state,{type:'load'}).state;
  const after=applyAction(state,{type:'fly',destination:'pine'}).state;
  const flight=planMotion(world,state,after,{type:'fly',destination:'pine'})!;
  assert.ok(flight.flight);assert.ok(flight.duration>5000);
  const initial=flight.before;
  const cargo=ORDERS.filter(o=>state.gifts[o.id]==='sleigh');
  let previous=motionFrame(flight,0);
  for(let t=100;t<flight.duration+100;t+=100){
    const current=motionFrame(flight,t),sleigh=pose(current,'santa-sleigh').position;
    assert.ok(dist(pose(previous,'santa-player').position,pose(current,'santa-player').position)<.7);
    assert.ok(dist(pose(previous,'santa-sleigh').position,sleigh)<.7);
    for(const gift of cargo){
      const p=pose(current,gift.id).position,old=pose(initial,gift.id).position,from=pose(initial,'santa-sleigh').position;
      assert.ok(p.every((v,k)=>Math.abs(v-sleigh[k]-(old[k]-from[k]))<1e-8));
    }
    previous=current;
  }
  assert.deepEqual(previous,flight.after);
});
