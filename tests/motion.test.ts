import test from 'node:test';
import assert from 'node:assert/strict';
import { initialState,applyAction,count } from '../src/game.ts';
import { planMotion,motionFrame,dist,WALK_SPEED } from '../src/motion.ts';
import { planCarry,carryFrame } from '../src/carry.ts';
import { createWorldDefinition,frame } from '../src/world.ts';
import { MOVEMENT, ORDERS, WALK_STEP } from '../src/scenario.ts';

const pose=(f:ReturnType<typeof frame>,id:string)=>f.instances.find(i=>i.id===id)!.pose;
test('normal walking and workshop carries have bounded consecutive displacements, including phase boundaries',async()=>{
  const world=await createWorldDefinition();let state=initialState();
  const walked=applyAction(state,{type:'walk',direction:'south'}).state;
  const walk=planMotion(world,state,walked,{type:'walk',direction:'south'})!;
  assert.ok(Math.abs(walk.duration-1500*WALK_STEP/WALK_SPEED)<.001);assert.deepEqual(motionFrame(walk,walk.duration),frame(world,walked));
  for(let t=0;t<walk.duration;t+=50){
    assert.ok(dist(pose(motionFrame(walk,t),'santa-player').position,pose(motionFrame(walk,t+50),'santa-player').position)<=WALK_SPEED*.05+.0001);
  }
  const clips=[];
  while(count(state,'warehouse')<ORDERS.length){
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
        assert.ok(dist(pose(previous,id).position,pose(current,id).position)<=MOVEMENT.elfWalkSpeed*.05+.001,id+' at '+t);
      }
      previous=current;
    }
    assert.deepEqual(previous,clip.after);
  }
});
