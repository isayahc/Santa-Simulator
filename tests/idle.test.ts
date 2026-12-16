import test from 'node:test';
import assert from 'node:assert/strict';
import { nextIdleStep, idleDelay, preparedCount } from '../src/idle.ts';
import { initialState,applyAction,count,materialLedger,phase } from '../src/game.ts';
import { CAPACITY,ORDERS,WORKSHOP } from '../src/scenario.ts';

test('idle planner completes the mission without input and dispatches before the workshop has finished',()=>{
  let state=initialState(),firstLoad=false,actions=0;
  while(phase(state)==='playing'&&actions++<80){
    const snapshot=JSON.stringify(state),step=nextIdleStep(state);
    assert.equal(JSON.stringify(state),snapshot);assert.ok(step.action,step.title);
    if(step.action.type==='load'&&!firstLoad){
      assert.ok(count(state,'warehouse')>=CAPACITY);assert.ok(preparedCount(state)<ORDERS.length);firstLoad=true;
    }
    const before=state;state=applyAction(state,step.action).state;
    assert.ok(state.minutes<=before.minutes);assert.ok(count(state,'sleigh')<=CAPACITY);
    for(const m of materialLedger(state))assert.equal(m.transit+m.dock+m.receiving+m.stock+m.allocated,m.total);
  }
  assert.equal(firstLoad,true);assert.equal(phase(state),'won');assert.equal(count(state,'delivered'),ORDERS.length);
  assert.equal(nextIdleStep(state).action,null);
});
test('idle pacing only changes wall-clock delays, can resume a moved player or manual save, and never retries an impossible delivery',()=>{
  let state=initialState();
  const step=nextIdleStep(state);
  assert.equal(step.action?.type,'shift');assert.equal(idleDelay(step,2),Math.round(idleDelay(step,1)/2));assert.equal(idleDelay(step,4),Math.round(idleDelay(step,1)/4));
  while(count(state,'warehouse')<CAPACITY)state=applyAction(state,{type:'shift'}).state;
  for(let i=0;i<4;i++)state=applyAction(state,{type:'walk',direction:'south'}).state;
  const away=state.player;
  assert.deepEqual(nextIdleStep(state).action,{type:'load',by:'elves'});
  state=applyAction(state,nextIdleStep(state).action!).state;
  assert.deepEqual(state.player,away);assert.equal(count(state,'sleigh'),CAPACITY);
  assert.equal(nextIdleStep(state).action?.type,'demo-board');
  state=applyAction(state,nextIdleStep(state).action!).state;assert.equal(state.location,WORKSHOP.id);
  assert.equal(nextIdleStep(state).action?.type,'fly');
  assert.equal(nextIdleStep({...state,minutes:1}).action,null);
});
