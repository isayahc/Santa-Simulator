import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceWalk,applyAction,initialState,validateState} from '../src/game.ts';
import {distance,MOVEMENT,walkable} from '../src/scenario.ts';

test('held input travels at the configured speed across refresh rates without changing production',()=>{
  for(const fps of [30,60,90,120]){
    const start=initialState();
    let s=start;
    for(let i=0;i<fps;i++){
      const next=advanceWalk(s,['south'],1000/fps);
      assert.ok(Math.abs(distance(next.player,s.player)-MOVEMENT.walkSpeed/fps)<1e-8);
      s=next;
    }
    assert.ok(Math.abs(distance(start.player,s.player)-MOVEMENT.walkSpeed)<1e-7);
    assert.equal(s.minutes,start.minutes);
    assert.equal(s.gifts,start.gifts);
    assert.deepEqual(validateState(s),s);
  }
});

test('reverse, release, diagonal and live camera changes take effect on the next frame',()=>{
  const start=initialState(),s=advanceWalk(start,['south'],16);
  assert.equal(advanceWalk(s,[],16),s);
  assert.equal(advanceWalk(s,['north','south'],16),s);
  assert.deepEqual(advanceWalk(s,['north'],16).player,start.player);
  const diagonal=advanceWalk(s,['south','east'],16);
  assert.ok(Math.abs(distance(s.player,diagonal.player)-.016*MOVEMENT.walkSpeed)<1e-8);
  const forward=advanceWalk(s,['north'],16,0);
  const turned=advanceWalk(forward,['north'],16,270);
  assert.equal(turned.player[2],forward.player[2]);
  assert.ok(turned.player[0]<forward.player[0]);
  assert.equal(turned.heading,270);
});

test('stalls cannot teleport Santa and sustained input cannot cross the parked sleigh',()=>{
  const start=initialState();
  let s=advanceWalk(start,['east'],8000);
  assert.ok(distance(s.player,start.player)<=.100001);
  for(let i=0;i<120;i++){
    s=advanceWalk(s,['east'],16);
    assert.ok(walkable(s.player,s.location));
  }
  assert.equal(advanceWalk(s,['east'],16),s);
  const shift=applyAction(s,{type:'shift'}).state;
  const away=advanceWalk(shift,['west'],16);
  assert.ok(away.player[0]<s.player[0]);
  assert.equal(away.jobs,shift.jobs);
  assert.equal(away.minutes,shift.minutes);
});
