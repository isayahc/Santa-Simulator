import test from 'node:test';
import assert from 'node:assert/strict';
import { advanceWalk, applyAction, count, initialState, phase, validateState } from '../src/game.ts';
import type { GameState } from '../src/game.ts';
import { crewProjection } from '../src/crew.ts';
import { createWorldDefinition } from '../src/world.ts';
import { CAPACITY, MISSION, READY } from '../src/scenario.ts';
import { nextDemoTask } from '../src/demo.ts';

const tick=(s:GameState)=>applyAction(s,{type:'tick'}).state;
function advanceUntil(predicate:(s:GameState)=>boolean){
  let s=initialState();
  while(!predicate(s)&&phase(s)==='playing')s=tick(s);
  assert.ok(predicate(s));
  return s;
}

test('station jobs finish during dispatch with or without player input',()=>{
  const start=advanceUntil(s=>s.jobs.packer?.transfer==='dispatch');
  let moving=start,still=start;
  const steps=start.jobs.packer!.remaining-1;
  for(let i=0;i<steps;i++){
    moving=tick(advanceWalk(moving,['west'],30));
    still=tick(still);
    assert.deepEqual(moving.jobs,still.jobs);
    assert.deepEqual(moving.gifts,still.gifts);
    assert.deepEqual(moving.received,still.received);
  }
  assert.notDeepEqual(moving.player,still.player);
  assert.notEqual(still.jobs.maker?.id,start.jobs.maker?.id);
  assert.ok(still.received.length>start.received.length);
  assert.equal(still.jobs.packer?.id,start.jobs.packer?.id);
  assert.equal(still.jobs.packer?.remaining,1);
});

test('independent transport reservations survive reload and reject duplicate claims',()=>{
  let batch=initialState();
  while(count(batch,READY)<CAPACITY)batch=applyAction(batch,{type:'shift'}).state;
  const s=tick(batch);
  assert.equal(Object.values(s.jobs).filter(j=>j?.transfer==='loading').length,3);
  const restored=validateState(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(tick(restored),tick(s));
  const loaders=Object.keys(s.jobs).filter(k=>s.jobs[k]?.transfer==='loading');
  const bad=structuredClone(s);
  bad.jobs[loaders[0]]=bad.jobs[loaders[1]];
  assert.throws(()=>validateState(bad));
  assert.throws(()=>applyAction(s,{type:'load'}));
  const invalid=structuredClone(s);
  invalid.jobs[loaders[0]]!.remaining=MISSION.transport.loading+1;
  assert.throws(()=>validateState(invalid));
});

test('concurrent routes project only their assigned parcels and commit on completion',async()=>{
  const world=await createWorldDefinition();
  let state=initialState(),peak=0,early=false;
  while(phase(state)==='playing'){
    const prev=state;
    state=tick(state);
    const crew=crewProjection(world,state,prev);
    peak=Math.max(peak,crew.tracks.length);
    const ids=new Set(crew.tracks.map(t=>t.job.id));
    assert.equal(ids.size,crew.tracks.length);
    if(!ids.size)continue;
    const view=crew.at(.5);
    assert.equal(view.revision,String(state.revision));
    for(const {role,job,plan} of crew.tracks){
      assert.equal(plan.moves[0].role,role);
      assert.equal(plan.moves[0].giftId,job.id);
      assert.equal(view.instances.filter(i=>(i.id===job.id||i.id==='wip-'+job.id)&&i.pose.visible).length,1);
      if(job.transfer==='loading'){
        assert.equal(state.gifts[job.id],READY);
        if(count(state,READY)+count(state,MISSION.cargo)<CAPACITY)early=true;
        if(job.remaining===1)assert.equal(tick(state).gifts[job.id],MISSION.cargo);
      }
    }
  }
  assert.ok(early);
  assert.ok(peak>=2);
  assert.equal(phase(state),'won');
});

test('guided mode can finish an automatic save with reserved sleigh slots',()=>{
  let s=advanceUntil(s=>count(s,READY)+count(s,MISSION.cargo)===CAPACITY);
  const task=nextDemoTask(s);
  assert.equal(task.kind,'load');
  for(const action of task.actions)s=applyAction(s,action).state;
  assert.equal(phase(s),'won');
});
