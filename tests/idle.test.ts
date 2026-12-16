import test from 'node:test';
import assert from 'node:assert/strict';
import {applyAction,initialState,count,phase} from '../src/game.ts';
import {ORDERS,MISSION,READY} from '../src/scenario.ts';
import {idleDelay,nextIdleStep,preparedCount} from '../src/idle.ts';

test('idle pacing shortens waits and stops once every order is aboard',()=>{
  let s=initialState();
  for(let i=0;i<180;i++){
    const step=nextIdleStep(s);
    if(!step.action)break;
    assert.equal(idleDelay(step,4),Math.round(idleDelay(step,1)/4));
    s=applyAction(s,step.action).state;
    assert.equal(preparedCount(s),count(s,READY)+count(s,MISSION.cargo));
    assert.deepEqual(s.player,initialState().player);
    assert.equal(s.heading,initialState().heading);
  }
  assert.equal(phase(s),'won');
  assert.equal(count(s,MISSION.cargo),ORDERS.length);
  assert.equal(nextIdleStep(s).action,null);
  assert.equal(nextIdleStep({...initialState(),minutes:0}).action,null);
});
