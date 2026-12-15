import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, initialState, count, phase, completedHouses, travelCost, validateState } from '../src/game.ts';
import type { Action,GameState } from '../src/game.ts';
import { CAPACITY, ORDERS, START_MINUTES } from '../src/scenario.ts';
import { restore, save, STORAGE_KEY } from '../src/persistence.ts';

function sequence(state:GameState, actions:Action[]):GameState {
  return actions.reduce((s,a)=>applyAction(s,a).state,state);
}
const make:Action={type:'make'},load:Action={type:'load'},deliver:Action={type:'deliver'};
const fly=(destination:string):Action=>({type:'fly',destination});
test('full workshop to delivery gameplay with two sorties conserves all ten gift identities',()=>{
  let s=sequence(initialState(),[make,make,make,make,make,load]);
  assert.equal(count(s,'sleigh'),CAPACITY);assert.equal(count(s,'warehouse'),4);
  s=sequence(s,[fly('pine'),deliver,fly('frost'),deliver,fly('star'),deliver,fly('workshop'),load,fly('holly'),deliver,fly('moon'),deliver]);
  assert.equal(count(s,'delivered'),ORDERS.length);assert.equal(completedHouses(s),5);
  assert.equal(phase(s),'won');assert.ok(s.minutes>0);
  assert.throws(()=>applyAction(s,deliver),/ended/);
});
test('production and loading are gated, finite, atomic and capacity limited',()=>{
  const s=initialState();assert.throws(()=>applyAction(s,load));assert.throws(()=>applyAction(s,fly('pine')));
  assert.deepEqual(s,initialState());
  const full=sequence(s,[make,make,make,make,make,load]);
  const json=JSON.stringify(full);
  assert.throws(()=>applyAction(full,make));assert.throws(()=>applyAction(full,load));
  assert.equal(JSON.stringify(full),json);
  assert.equal(count(full,'warehouse')+count(full,'sleigh'),ORDERS.length);
});
test('arrival alone does not deliver; invalid destination and duplicate delivery fail',()=>{
  const start=sequence(initialState(),[make,load]); const cost=travelCost('workshop','pine');
  const arrived=sequence(start,[fly('pine')]);assert.equal(arrived.minutes,start.minutes-cost);assert.equal(count(arrived,'delivered'),0);
  assert.throws(()=>applyAction(arrived,make));assert.throws(()=>applyAction(arrived,load));
  assert.throws(()=>applyAction(start,fly('missing')));
  const delivered=sequence(arrived,[deliver]);assert.equal(count(delivered,'delivered'),2);
  assert.throws(()=>applyAction(delivered,deliver));assert.equal(count(delivered,'delivered'),2);
  const other=sequence(start,[fly('frost')]);assert.throws(()=>applyAction(other,deliver));
});
test('insufficient time ends mission; no negative time or partial mutation',()=>{
  const s={...initialState(),minutes:1};assert.equal(phase(s),'lost');assert.throws(()=>applyAction(s,make));
  assert.equal(s.minutes,1);assert.equal(count(s,'unmade'),10);
  assert.equal(initialState().minutes,START_MINUTES);
});
test('save roundtrip maintains state; incompatible, overcapacity and incomplete saves rejected',()=>{
  const map=new Map<string,string>();const storage={getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v);}};
  const s=sequence(initialState(),[make,load,fly('pine'),deliver]);save(storage,s);assert.deepEqual(restore(storage),s);
  map.set(STORAGE_KEY,'{"schema":2}');assert.throws(()=>restore(storage));
  assert.throws(()=>validateState({...s,gifts:{}}));
  assert.throws(()=>validateState({...s,gifts:Object.fromEntries(ORDERS.map(o=>[o.id,'sleigh']))}));
  assert.throws(()=>validateState({...s,minutes:-1}));
  assert.throws(()=>validateState({...s,location:'nowhere'}));
});
