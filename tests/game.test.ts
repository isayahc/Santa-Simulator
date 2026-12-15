import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, initialState, count, phase, completedHouses, travelCost, validateState, inventory, materialLedger, shipmentStatus } from '../src/game.ts';
import type { Action,GameState } from '../src/game.ts';
import { CAPACITY, ORDERS, START_MINUTES, MATERIALS, SHIPMENTS, HOUSES, walkable, dismount } from '../src/scenario.ts';
import { restore, save, STORAGE_KEY } from '../src/persistence.ts';

const sequence=(s:GameState,actions:Action[])=>actions.reduce((state,a)=>applyAction(state,a).state,s);
const shift:Action={type:'shift'},load:Action={type:'load'},deliver:Action={type:'deliver'};
const fly=(destination:string):Action=>({type:'fly',destination});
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
  assert.ok(ORDERS.every(o=>o.address.includes('(fictional)')));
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
test('packer prioritizes a destination among already assembled, feasible orders',()=>{
  const s=full();s.gifts['gift-pine-1']='made';s.gifts['gift-holly-2']='made';
  const result=applyAction(applyAction(s,{type:'priority',role:'packer',priority:'holly'}).state,shift),next=result.state;
  assert.match(result.events[0],/Merry started Jasper/);assert.equal(next.gifts['gift-holly-2'],'warehouse');assert.equal(next.gifts['gift-pine-1'],'warehouse');
  assert.ok(materialLedger(next).every(m=>m.stock>=0));
});
test('two sorties deliver all ten matching gift identities',()=>{
  let s=sequence(full(),[load]);
  assert.equal(count(s,'sleigh'),CAPACITY);assert.equal(count(s,'warehouse'),4);
  s=sequence(s,[fly('pine'),deliver,fly('frost'),deliver,fly('star'),deliver,fly('workshop'),load,fly('holly'),deliver,fly('moon'),deliver]);
  assert.equal(count(s,'delivered'),ORDERS.length);assert.equal(completedHouses(s),5);
  assert.equal(phase(s),'won');assert.ok(s.minutes>0);assert.throws(()=>applyAction(s,deliver),/ended/);
});
test('walking is bounded, persistent, and blocks remote sleigh or porch actions',()=>{
  let s=full();const start=s.player;
  s=sequence(s,Array<Action>(4).fill({type:'walk',direction:'south'}));
  assert.notDeepEqual(s.player,start);assert.equal(s.minutes,full().minutes);assert.throws(()=>applyAction(s,load),/parked sleigh/);
  s=sequence(s,Array<Action>(4).fill({type:'walk',direction:'north'}));assert.deepEqual(s.player,start);
  s=sequence(s,[load,fly('pine')]);assert.throws(()=>applyAction(s,{type:'walk',direction:'east'}),/blocked/);
  s=sequence(s,Array<Action>(5).fill({type:'walk',direction:'south'}));assert.throws(()=>applyAction(s,deliver),/porch/);
  assert.ok(HOUSES.every(h=>walkable(dismount(h),h.id)));
  assert.equal(walkable([26,0,0],'workshop'),false);
});
test('capacity, address matching, duplicate delivery and time gates are atomic',()=>{
  const start=full();assert.throws(()=>applyAction(initialState(),load));assert.throws(()=>applyAction(initialState(),fly('pine')));
  const loaded=sequence(start,[load]);assert.throws(()=>applyAction(loaded,load));
  assert.throws(()=>applyAction(loaded,fly('missing')));
  const arrived=sequence(loaded,[fly('pine')]);assert.equal(arrived.minutes,loaded.minutes-travelCost('workshop','pine'));
  assert.equal(count(arrived,'delivered'),0);assert.throws(()=>applyAction(arrived,load));
  const delivered=sequence(arrived,[deliver]);assert.equal(count(delivered,'delivered'),2);assert.throws(()=>applyAction(delivered,deliver));
  assert.throws(()=>applyAction(sequence(loaded,[fly('holly')]),deliver));
  const nearEnd={...loaded,minutes:1};assert.throws(()=>applyAction(nearEnd,fly('pine')));assert.equal(nearEnd.minutes,1);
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
