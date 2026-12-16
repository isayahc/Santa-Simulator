import test from 'node:test';
import assert from 'node:assert/strict';
import { playerCamera, directionFromAngles, SANTA_EYE_HEIGHT, normalizeHeading, clampPitch } from '../src/camera.ts';
import { initialState, applyAction, nearbyElf, canTalkToElf, elfPosition } from '../src/game.ts';
import { ELVES } from '../src/scenario.ts';

test('first person eyes and look target follow the canonical player, third person looks from behind',()=>{
  const s=initialState(),[x,y,z]=s.player;
  const first=playerCamera(s.player,'first',270,0);
  assert.deepEqual(first.position,[x,y+SANTA_EYE_HEIGHT,z]);
  assert.ok(first.target[0]<x);
  assert.ok(Math.abs(first.target[2]-z)<1e-8);
  const third=playerCamera(s.player,'third',270,0);
  assert.ok(third.position[0]>x);assert.ok(third.position[1]>first.position[1]);
  assert.equal(third.target[0],x);assert.equal(third.target[2],z);
  assert.equal(normalizeHeading(-90),270);assert.equal(clampPitch(120),70);
  assert.ok(directionFromAngles(0,30)[1]>.49);
});
test('relative keyboard movement uses camera bearing without adding a new controller to the scene',()=>{
  const s=initialState();
  const step=applyAction(s,{type:'walk',direction:'east',viewHeading:270}).state;
  assert.deepEqual(step.player,[s.player[0],0,Number((s.player[2]-.8).toFixed(2))]);assert.equal(step.heading,270);
  const back=applyAction(step,{type:'walk',direction:'west',viewHeading:270}).state;
  assert.deepEqual(back.player,s.player);assert.equal(back.minutes,s.minutes);
  assert.throws(()=>applyAction(s,{type:'walk',direction:'north',viewHeading:90}),/blocked/);
  assert.throws(()=>applyAction(s,{type:'walk',direction:'north',viewHeading:NaN}),/heading/);
});
test('proximity command is rejected remotely, succeeds beside Merry, and uses active work pose',()=>{
  let s=initialState();
  assert.equal(nearbyElf(s),undefined);
  assert.throws(()=>applyAction(s,{type:'priority',role:'packer',priority:'teddy',via:'nearby'}),/closer/);
  assert.equal(applyAction(s,{type:'priority',role:'packer',priority:'teddy'}).state.priorities.packer,'teddy');
  for(const direction of ['east','east','east','east','east','north','north','north'] as const)
    s=applyAction(s,{type:'walk',direction,viewHeading:270}).state;
  assert.equal(nearbyElf(s),'packer');assert.ok(canTalkToElf(s,'packer'));
  s=applyAction(s,{type:'priority',role:'packer',priority:'teddy',via:'nearby'}).state;
  assert.equal(s.priorities.packer,'teddy');
  const packer=ELVES.find(e=>e.role==='packer')!;
  assert.deepEqual(elfPosition(s,'packer'),packer.idle);
  for(let i=0;i<3&&!s.jobs.packer;i++)s=applyAction(s,{type:'shift'}).state;
  // At five-minute boundaries jobs can be idle depending on priority; a busy role must use its work pose.
  for(const elf of ELVES)assert.deepEqual(elfPosition(s,elf.role),s.jobs[elf.role]||s.anchors?.[elf.role]==='work'?elf.work:elf.idle);
  for(const direction of ['south','south','south','west','west','west','west','west'] as const)
    s=applyAction(s,{type:'walk',direction,viewHeading:270}).state;
  assert.equal(nearbyElf(s),undefined);
  assert.throws(()=>applyAction(s,{type:'priority',role:'packer',priority:'first',via:'nearby'}),/closer/);
});
