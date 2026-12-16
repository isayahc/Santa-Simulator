import test from 'node:test';
import assert from 'node:assert/strict';
import {applyAction,initialState,count,phase} from '../src/game.ts';
import {ORDERS,MISSION} from '../src/scenario.ts';
import {nextDemoTask} from '../src/demo.ts';

test('guided tasks only prepare and load, even after Santa walks away',()=>{
  let s=initialState();
  for(const kind of ['prepare','load']){
    for(let i=0;i<3;i++)s=applyAction(s,{type:'walk',direction:'south'}).state;
    const task=nextDemoTask(s);
    assert.equal(task.kind,kind);
    const {player,heading}=s;
    for(const action of task.actions){
      assert.equal(action.type,kind==='prepare'?'shift':'load');
      s=applyAction(s,action).state;
      assert.deepEqual(s.player,player);assert.equal(s.heading,heading);
    }
  }
  assert.equal(nextDemoTask(s).kind,'complete');
  assert.equal(count(s,MISSION.cargo),ORDERS.length);
  assert.equal(phase(s),'won');
});
