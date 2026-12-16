import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, initialState, count, phase, validateState, inventory, materialLedger, shipmentStatus } from '../src/game.ts';
import type { Action,GameState } from '../src/game.ts';
import { CAPACITY, ORDERS, START_MINUTES, MATERIALS, SHIPMENTS, walkable } from '../src/scenario.ts';
import { restore, save, STORAGE_KEY } from '../src/persistence.ts';

const sequence=(s:GameState,actions:Action[])=>actions.reduce((state,a)=>applyAction(state,a).state,s);
const shift:Action={type:'shift'},load:Action={type:'load'};
const full=()=>sequence(initialState(),Array<Action>(10).fill(shift));
test('finite shipments and recipes conserve materials during every production step',()=>{
  let s=initialState();
  assert.equal(shipmentStatus(s,'W-02'),'transit');assert.equal(shipmentStatus(s,'W-01'),'dock');
  for(let i=0;i<10;i++){
    s=applyAction(s,shift).state;
    for(const m of materialLedger(s)){assert.ok(m.stock>=0);assert.ok(m.allocated>=0);assert.equal(m.transit+m.dock+m.receiving+m.stock+m.allocated,m.total);}
  }
  assert.equal(count(s,'warehouse'),ORDERS.length);assert.equal(s.received.length,SHIPMENTS.length);
  assert.ok(MATERIALS.every(m=>inventory(s)[m.id]===0));
  assert.equal(new Set(ORDERS.map(o=>o.recipient)).size,ORDERS.length);
});
test('receiving and production priorities select feasible next jobs; active jobs stay assigned',()=>{
  let s=sequence(initialState(),[{type:'priority',role:'receiver',priority:'soft'},{type:'priority',role:'maker',priority:'teddy'},shift]);
  assert.ok(s.received.includes('F-01'));assert.equal(s.gifts['gift-pine-2'],'making');
  const job=s.jobs.maker;assert.ok(job);
  s=applyAction(s,{type:'priority',role:'maker',priority:'toy'}).state;
  assert.deepEqual(s.jobs.maker,job);
  s=applyAction(s,shift).state;
  assert.notEqual(s.gifts['gift-pine-1'],'unmade');
  assert.throws(()=>applyAction(s,{type:'priority',role:'receiver',priority:'invalid'}));
});
test('packer prioritizes a product among already assembled, feasible orders',()=>{
  const s=full();s.gifts['gift-pine-1']='made';s.gifts['gift-holly-2']='made';
  const result=applyAction(applyAction(s,{type:'priority',role:'packer',priority:'teddy'}).state,shift),next=result.state;
  assert.match(result.events[0],/Merry started Jasper/);assert.equal(next.gifts['gift-holly-2'],'warehouse');assert.equal(next.gifts['gift-pine-1'],'warehouse');
  assert.ok(materialLedger(next).every(m=>m.stock>=0));
});
test('loading the last gift wins, and walking remains available',()=>{
  const loaded=sequence(full(),[load]);
  assert.equal(count(loaded,'sleigh'),ORDERS.length);
  assert.equal(CAPACITY,ORDERS.length);
  assert.equal(phase(loaded),'won');
  assert.throws(()=>applyAction(loaded,load),/ended/);
  assert.notDeepEqual(applyAction(loaded,{type:'walk',direction:'south'}).state.player,loaded.player);
});
test('walking is bounded, persistent, and permits remote loading actions',()=>{
  let s=full();const start=s.player;
  s=sequence(s,Array<Action>(4).fill({type:'walk',direction:'south'}));
  assert.notDeepEqual(s.player,start);assert.equal(s.minutes,full().minutes);assert.deepEqual(applyAction(s,load).state.player,s.player);
  s=sequence(s,Array<Action>(4).fill({type:'walk',direction:'north'}));assert.deepEqual(s.player,start);
  assert.equal(walkable([26,0,0],'workshop'),false);
});
test('empty loads, old travel actions and out-of-budget loads are rejected',()=>{
  const start=full();
  assert.throws(()=>applyAction(initialState(),load));
  for(const type of ['fly','deliver','demo-board'])assert.throws(()=>applyAction(start,{type} as Action),/Unknown action/);
  const nearEnd={...start,minutes:1};
  assert.throws(()=>applyAction(nearEnd,load));assert.equal(nearEnd.minutes,1);
  assert.throws(()=>validateState({...start,gifts:{...start.gifts,'gift-pine-1':'unloaded'}}));
  assert.equal(phase(applyAction({...initialState(),minutes:1},shift).state),'lost');assert.equal(initialState().minutes,START_MINUTES);
});
test('save roundtrip preserves jobs, priorities and walking; invalid inventory rejected',()=>{
  const map=new Map<string,string>();const storage={getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v);}};
  const s=sequence(initialState(),[{type:'priority',role:'receiver',priority:'soft'},shift,{type:'walk',direction:'south'}]);save(storage,s);assert.deepEqual(restore(storage),s);
  map.set(STORAGE_KEY,'{"schema":1}');assert.throws(()=>restore(storage));
  assert.throws(()=>validateState({...s,gifts:{}}));assert.throws(()=>validateState({...s,gifts:Object.fromEntries(ORDERS.map(o=>[o.id,'sleigh']))}));
  assert.throws(()=>validateState({...s,minutes:-1}));assert.throws(()=>validateState({...s,location:'nowhere'}));
  assert.throws(()=>validateState({...s,received:[]}));assert.throws(()=>validateState({...s,received:[...s.received,...s.received]}));
  assert.throws(()=>validateState({...s,player:[999,0,0]}));
});
