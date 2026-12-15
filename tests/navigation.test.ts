import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, count, initialState } from '../src/game.ts';
import { canTraverse, ELF_CLEARANCE, findRoute, routeLength, routePoint } from '../src/navigation.ts';
import { distance, dismount, STATIONS, walkable, WORKSHOP } from '../src/scenario.ts';
import { motionFrame, planMotion, WALK_SPEED } from '../src/motion.ts';
import { planCarry,carryFrame } from '../src/carry.ts';
import { createWorldDefinition,frame } from '../src/world.ts';
import { composePresentation,ownsSanta } from '../src/presentation.ts';
import { nextIdleStep } from '../src/idle.ts';
import type { Vec3 } from '../src/scenario.ts';

test('visibility graph routes around actual workstations; every segment has usable clearance',()=>{
  const a:Vec3=[STATIONS.dispatch[0],0,1.8],b:Vec3=[STATIONS.dispatch[0],0,4.2];
  assert.equal(canTraverse(a,b,WORKSHOP.id),false);
  const route=findRoute(a,b,WORKSHOP.id);
  assert.ok(route.length>2);assert.deepEqual(route[0],a);assert.deepEqual(route.at(-1),b);
  for(let i=1;i<route.length;i++)assert.ok(canTraverse(route[i-1],route[i],WORKSHOP.id));
  assert.ok(routeLength(route)>distance(a,b));
  for(let i=0;i<=100;i++)assert.ok(walkable(routePoint(route,i/100),WORKSHOP.id));
});
test('all workshop carry legs and returning Santa use clear, scene-derived walkways',async()=>{
  const world=await createWorldDefinition();let s=initialState();
  const check=(clip:NonNullable<ReturnType<typeof planCarry>>)=>{
    for(const m of clip.moves)for(const route of [m.approach,m.route,m.returnRoute]){
      for(let i=1;i<route.length;i++)assert.ok(canTraverse(route[i-1],route[i],WORKSHOP.id,ELF_CLEARANCE),m.giftId);
    }
  };
  while(count(s,'warehouse')<10){
    const before=s;s=applyAction(s,{type:'shift'}).state;
    const clip=planCarry(world,before,s,{type:'shift'});if(clip)check(clip);
  }
  const loaded=applyAction(s,{type:'load'}).state;check(planCarry(world,s,loaded,{type:'load'})!);
  // Direct line to parked sleigh crosses the dispatch pallet.
  const start={...s,player:[-12,0,1.8] as Vec3};
  const end=applyAction(start,{type:'demo-board'}).state;
  const board=planMotion(world,start,end,{type:'demo-board'})!;
  assert.ok(board.playerRoute);assert.deepEqual(board.playerRoute.at(-1),dismount(WORKSHOP));
  for(let t=0;t<=board.duration;t+=100){
    const pose=motionFrame(board,t).instances.find(i=>i.id==='santa-player')!.pose.position;
    assert.ok(walkable(pose,WORKSHOP.id));
  }
  assert.deepEqual(motionFrame(board,board.duration),frame(world,end));
});
test('concurrent Santa walk and elf carry preserve independent poses, revision and canonical state',async()=>{
  const world=await createWorldDefinition();let s=initialState(),clip:ReturnType<typeof planCarry>;
  do{const before=s;s=applyAction(s,{type:'shift'}).state;clip=planCarry(world,before,s,{type:'shift'});}while(!clip);
  const gift=clip.moves[0].giftId;
  const before=s;s=applyAction(s,{type:'walk',direction:'south'}).state;
  const walking=planMotion(world,before,s,{type:'walk',direction:'south'})!;
  const canonical=frame(world,s),elapsed=clip.duration*.55,walkTime=walking.duration*.55;
  const combined=composePresentation(canonical,{plan:clip,sample:elapsed},{plan:walking,sample:walkTime});
  const pose=(f:ReturnType<typeof frame>,id:string)=>f.instances.find(i=>i.id===id)!.pose;
  assert.deepEqual(pose(combined,gift),pose(carryFrame(clip,elapsed),gift));
  assert.deepEqual(pose(combined,'elf-packer'),pose(carryFrame(clip,elapsed),'elf-packer'));
  assert.deepEqual(pose(combined,'santa-player'),pose(motionFrame(walking,walkTime),'santa-player'));
  assert.notDeepEqual(pose(combined,'santa-player').position,before.player);
  assert.equal(combined.revision,String(s.revision));
  assert.deepEqual(s.gifts,before.gifts);assert.equal(s.minutes,before.minutes);
  // Finishing either track independently never snaps Santa backwards or loses the remaining clip.
  const afterWalk=composePresentation(canonical,{plan:clip,sample:elapsed});
  assert.deepEqual(pose(afterWalk,'santa-player').position,s.player);
  assert.deepEqual(pose(afterWalk,gift),pose(combined,gift));
  const afterWork=composePresentation(canonical,undefined,{plan:walking,sample:walkTime});
  assert.deepEqual(pose(afterWork,'santa-player'),pose(combined,'santa-player'));
  assert.deepEqual(composePresentation(canonical),canonical);
  assert.equal(ownsSanta(clip),false);
  const auto=applyAction(s,{type:'demo-board'}).state;
  assert.equal(ownsSanta(planMotion(world,s,auto,{type:'demo-board'})),true);
  assert.ok(WALK_SPEED===1);
});
test('exploration keeps production running but never automatically repositions Santa',()=>{
  let s=initialState();s=applyAction(s,{type:'walk',direction:'south'}).state;
  const origin=s.player;
  for(let i=0;i<40;i++){
    const step=nextIdleStep(s,true);if(!step.action)break;
    assert.ok(['shift','load'].includes(step.action.type));
    s=applyAction(s,step.action).state;assert.deepEqual(s.player,origin);
  }
  assert.equal(count(s,'warehouse')+count(s,'sleigh'),10);
  assert.equal(nextIdleStep(s,true).action,null);
  assert.ok(nextIdleStep(s).action);
});
