import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, count, initialState, materialLedger, phase } from '../src/game.ts';
import { deliveryStep, workshopStep } from '../src/idle.ts';
import { createWorldDefinition, frame } from '../src/world.ts';
import { composePresentation } from '../src/presentation.ts';
import { planCarry, carryFrame } from '../src/carry.ts';
import { planMotion,motionFrame } from '../src/motion.ts';
import { CAPACITY, ORDERS } from '../src/scenario.ts';

function batchReady(){
  let s=initialState();
  while(count(s,'warehouse')<CAPACITY)s=applyAction(s,{type:'shift'}).state;
  return s;
}
test('crew loads the parked sleigh independently, respects capacity and waits for it to return',()=>{
  let away=batchReady();
  for(let i=0;i<6;i++)away=applyAction(away,{type:'walk',direction:'south'}).state;
  assert.throws(()=>applyAction(away,{type:'load'}),/parked sleigh/);
  assert.equal(workshopStep(away,true)?.action.type,'shift');
  const loaded=applyAction(away,workshopStep(away)!.action).state;
  assert.deepEqual(loaded.player,away.player);
  assert.equal(count(loaded,'sleigh'),CAPACITY);
  assert.deepEqual(loaded.jobs,away.jobs);
  const boarded=applyAction(loaded,deliveryStep(loaded)!.action).state;
  const arrived=applyAction(boarded,deliveryStep(boarded)!.action).state;
  assert.throws(()=>applyAction(arrived,{type:'load',by:'elves'}),/parked sleigh/);
  assert.equal(workshopStep(arrived)?.action.type,'shift');
  assert.equal(deliveryStep(arrived)?.action.type,'deliver');
  const delivered=applyAction(arrived,{type:'deliver'}).state;
  assert.deepEqual(delivered.jobs,loaded.jobs);
  assert.deepEqual(delivered.received,loaded.received);
  const worked=applyAction(delivered,workshopStep(delivered)!.action).state;
  assert.ok(count(worked,'warehouse')>0);
  assert.deepEqual(worked.player,delivered.player);
  assert.equal(count(worked,'delivered'),2);
});
test('concurrent flight and dispatch render independently in either commit order',async()=>{
  const world=await createWorldDefinition();
  const loaded=applyAction(batchReady(),{type:'load',by:'elves'}).state;
  const fly={type:'fly',destination:'pine'} as const,shift={type:'shift'} as const;
  const shifted=applyAction(loaded,shift).state,flown=applyAction(loaded,fly).state;
  const a=applyAction(shifted,fly).state,b=applyAction(flown,shift).state;
  assert.deepEqual(a,b);
  const canonical=frame(world,a);
  const pose=(f:typeof canonical,id:string)=>f.instances.find(i=>i.id===id)!.pose;
  for(const flightFirst of [false,true]){
    const work=flightFirst?planCarry(world,flown,b,shift)!:planCarry(world,loaded,shifted,shift)!;
    const flight=flightFirst?planMotion(world,loaded,flown,fly)!:planMotion(world,shifted,a,fly)!;
    assert.ok(work.moves.length>0);
    const crew={plan:work,sample:work.moves[0].duration*.5},santa={plan:flight,sample:flight.duration*.5};
    const combined=composePresentation(canonical,crew,santa);
    const w=carryFrame(work,crew.sample),f=motionFrame(flight,santa.sample);
    for(const id of ['santa-player','santa-sleigh',...ORDERS.filter(o=>loaded.gifts[o.id]==='sleigh').map(o=>o.id)]){
      assert.deepEqual(pose(combined,id),pose(f,id));
      assert.deepEqual(pose(composePresentation(canonical,crew),id),pose(canonical,id));
    }
    for(const id of ['elf-packer',work.moves[0].giftId]){
      assert.deepEqual(pose(combined,id),pose(w,id));
      assert.deepEqual(pose(composePresentation(canonical,undefined,santa),id),pose(canonical,id));
    }
    assert.equal(combined.revision,String(a.revision));
    assert.equal(pose(composePresentation(canonical,crew,santa,true),'santa-player').visible,false);
  }
});
test('both schedules complete all deliveries when Santa or the crew gets a head start',()=>{
  for(const santaFirst of [false,true]){
    let state=initialState();
    for(let n=0;n<80&&phase(state)==='playing';n++){
      const work=workshopStep(state),trip=deliveryStep(state);
      const next=santaFirst?(trip??work):(work??trip);
      assert.ok(next);
      state=applyAction(state,next.action).state;
      for(const m of materialLedger(state))assert.equal(m.transit+m.dock+m.receiving+m.stock+m.allocated,m.total);
    }
    assert.equal(phase(state),'won');
  }
});
