import test from 'node:test';
import assert from 'node:assert/strict';
import { nextDemoTask } from '../src/demo.ts';
import { initialState, applyAction, count, materialLedger, phase } from '../src/game.ts';
import type { GameState } from '../src/game.ts';
import { CAPACITY, ORDERS, SHIPMENTS, WORKSHOP, dismount } from '../src/scenario.ts';

function execute(s:GameState):GameState{
  const task=nextDemoTask(s);assert.ok(task.actions.length,task.title);
  for(const action of task.actions){
    const old=s;s=applyAction(s,action).state;
    assert.ok(count(s,'sleigh')<=CAPACITY);assert.ok(s.minutes<=old.minutes);
    for(const m of materialLedger(s))assert.equal(m.transit+m.dock+m.receiving+m.stock+m.allocated,m.total);
  }
  return s;
}
test('first-time guided demo wins in eight user actions without minting inventory',()=>{
  let s=initialState();const steps:string[]=[];
  while(phase(s)==='playing'&&steps.length<10){
    const before=JSON.stringify(s),task=nextDemoTask(s);steps.push(task.kind);
    assert.equal(JSON.stringify(s),before,'planning cannot mutate saved state');
    s=execute(s);
  }
  assert.deepEqual(steps,['prepare','load','deliver','deliver','deliver','load','deliver','deliver']);
  assert.equal(phase(s),'won');assert.equal(count(s,'delivered'),ORDERS.length);
  assert.equal(new Set(s.received).size,SHIPMENTS.length);assert.ok(s.minutes>0);
  assert.equal(nextDemoTask(s).kind,'complete');assert.equal(nextDemoTask(s).actions.length,0);
});
test('demo can resume after walking away or after a manual partial delivery',()=>{
  let s=execute(initialState()); // prepared
  for(let i=0;i<4;i++)s=applyAction(s,{type:'walk',direction:'south'}).state;
  const next=nextDemoTask(s);assert.equal(next.kind,'load');assert.deepEqual(next.actions,[{type:'load',by:'elves'}]);
  const shortcut=applyAction(s,{type:'demo-board'}).state;
  assert.deepEqual(shortcut.player,dismount(WORKSHOP));assert.deepEqual(shortcut.gifts,s.gifts);assert.equal(shortcut.minutes,s.minutes);
  const away=s.player;
  s=execute(s);assert.equal(count(s,'sleigh'),CAPACITY);
  assert.deepEqual(s.player,away);assert.equal(nextDemoTask(s).actions[0].type,'demo-board');
  s=applyAction(s,{type:'demo-board'}).state;
  s=applyAction(s,{type:'fly',destination:'frost'}).state;
  s=applyAction(s,{type:'deliver'}).state;
  assert.equal(count(s,'delivered'),2);
  for(let i=0;i<8&&phase(s)==='playing';i++)s=execute(s);
  assert.equal(phase(s),'won');
});
test('demo selects actual loaded address and keeps manual priorities',()=>{
  let s=applyAction(initialState(),{type:'priority',role:'maker',priority:'teddy'}).state;
  s=execute(s);assert.equal(s.priorities.maker,'teddy');
  s=execute(s);
  const task=nextDemoTask(s);assert.equal(task.kind,'deliver');
  assert.ok(ORDERS.some(o=>o.houseId===task.destination&&s.gifts[o.id]==='sleigh'));
  assert.equal(nextDemoTask({...initialState(),minutes:1}).kind,'restart');
});
