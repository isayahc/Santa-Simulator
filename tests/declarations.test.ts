import test from 'node:test';
import assert from 'node:assert/strict';
import {compilePlan} from '../src/runtime.ts';
import furniture from '../scenarios/furniture.json' with {type:'json'};
import {createWorldDefinition,exportScene,frame} from '../src/world.ts';
import {initialState,applyAction} from '../src/game.ts';
import {fromOI} from '../src/forma.ts';
import {STATIONS,walkable,ELVES} from '../src/scenario.ts';
import {planCarry} from '../src/carry.ts';

test('same WASM runs a three-step furniture line with a one-order truck',()=>{
  const line=compilePlan(furniture);
  let state=line.execute(line.initial(),{kind:'priority',worker:'sawyer',priority:'table'}).state;
  const tick=()=>{const result=line.execute(state,{kind:'shift'});state=result.state;return result;};
  tick();
  assert.equal(tick().stock.oak,2);
  assert.equal(state.stages.B,'sawing');
  assert.equal(state.stages.A,'planned');
  assert.equal(state.jobs.sawyer?.remaining,2);
  for(let i=0;i<10;i++)tick();
  assert.deepEqual(state.stages,{A:'ready',B:'ready'});
  assert.deepEqual(line.execute(state,{kind:'inspect'}).stock,{oak:0,dowel:0,wax:0});
  for(const order of furniture.orders){
    const loaded=line.execute(state,{kind:'load'});
    assert.deepEqual(loaded.batch,[order.id]);
    assert.throws(()=>line.execute(loaded.state,{kind:'deliver',destination:'elsewhere'}));
    assert.throws(()=>line.execute(loaded.state,{kind:'load'}));
    state=line.execute(loaded.state,{kind:'deliver',destination:order.destination}).state;
  }
  assert.deepEqual(state.stages,{A:'installed',B:'installed'});
  assert.equal(state.minutes,22);
  assert.equal(initialState().jobs.maker,null);
});

test('declarations control staffing, timing and reservations without a second scheduler',()=>{
  const plan=structuredClone(furniture);
  plan.workers.push({id:'second',process:'cut',duration:5});
  plan.shift=2;
  const line=compilePlan(plan);
  const started=line.execute(line.initial(),{kind:'shift'});
  assert.equal(started.state.jobs.second?.remaining,5);
  assert.equal(started.state.jobs.sawyer?.id,'A');
  assert.equal(started.state.jobs.second?.id,'B');
  assert.equal(started.stock.oak,0);
  const corrupted=structuredClone(started.state);
  corrupted.jobs.second!.id='A';
  assert.throws(()=>line.execute(corrupted,{kind:'inspect'}),/Invalid job/);
  assert.deepEqual(line.execute(line.initial(),{kind:'shift'}),started);
});

test('invalid recipe, missing capability, duplicate IDs and shortages fail on compile',()=>{
  for(const change of [
    (p:typeof furniture)=>p.materials.pop(),
    (p:typeof furniture)=>p.workers.pop(),
    (p:typeof furniture)=>p.orders.push(p.orders[0]),
    (p:typeof furniture)=>p.shipments[0].contents.oak=5,
    (p:typeof furniture)=>p.steps[1].output=p.initial,
    (p:typeof furniture)=>p.workers[0].duration=0,
  ]){
    const p=structuredClone(furniture);change(p);assert.throws(()=>compilePlan(p));
  }
});

test('FormaRust placement controls packing, visible work, carry pickup and navigation together',async()=>{
  const doc=JSON.parse(exportScene(await createWorldDefinition(),initialState()));
  const packing=doc.instances.find((i:{id:string})=>i.id==='packing');
  const old=packing.position[0],x=old+1;
  packing.position[0]=x;
  const moved=await fromOI(JSON.stringify(doc));
  assert.equal(STATIONS.packing[0],x);
  assert.equal(ELVES.find(e=>e.role==='packer')!.work[0],x);
  assert.equal(walkable([old-1,0,-3],'workshop'),true);
  assert.equal(walkable([x+1,0,-3],'workshop'),false);
  let state=initialState(),packed=false,carried=false;
  for(let i=0;i<9;i++){
    const before=state;state=applyAction(before,{type:'shift'}).state;
    const item=state.jobs.packer;
    if(item){
      const wip=frame(moved,state).instances.find(i=>i.id==='wip-'+item.id)!;
      assert.equal(wip.pose.position[0],x);packed=true;
    }
    const clip=planCarry(moved,before,state,{type:'shift'});
    if(clip){
      const mean=clip.moves.reduce((v,m)=>v+m.from[0],0)/clip.moves.length;
      assert.equal(mean,x);carried=true;
    }
  }
  assert.ok(packed&&carried);
  packing.position[0]=STATIONS.assembly[0];
  await assert.rejects(fromOI(JSON.stringify(doc)),/footprint/);
  assert.equal(STATIONS.packing[0],x);
  await assert.rejects(fromOI(JSON.stringify({...doc,upAxis:'Z'})));
  packing.position[0]=old;
  await fromOI(JSON.stringify(doc));
});
