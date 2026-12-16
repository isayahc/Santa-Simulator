import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction,validateState,phase,count} from '../src/game.ts';
import {createWorldDefinition} from '../src/world.ts';
import {crewProjection} from '../src/crew.ts';
import {MISSION,ELVES,READY,distance,CAPACITY,SCHEDULE} from '../src/scenario.ts';
import {routeLength,ELF_CLEARANCE} from '../src/navigation.ts';
import {mapBounds} from '../src/minimap.ts';

test('direct transfers use saved stops, route-derived time and continuous worker paths',async()=>{
  const world=await createWorldDefinition();
  let state=initialState(),metres=0,loads=0;
  const last=ELVES.map(e=>e.idle);
  while(phase(state)==='playing'){
    const scene=crewProjection(world,state);
    for(const {job,plan,duration} of scene.tracks){
      const move=plan.moves[0];
      assert.equal(routeLength(move.returnRoute),0);
      assert.equal(duration,Math.ceil(plan.duration/SCHEDULE.minute));
      if(job.transfer==='loading'&&job.remaining===duration)loads++;
    }
    for(let k=0;k<12;k++){
      const view=scene.at(k/12);
      const now=ELVES.map(e=>view.instances.find(i=>i.id==='elf-'+e.role)!.pose.position);
      for(const [i,p] of now.entries()){
        const d=distance(last[i],p);
        assert.ok(d<=SCHEDULE.minute/12000+.001,'movement jumped at '+state.minutes);
        metres+=d;
        last[i]=p;
        for(const q of now.slice(i+1))assert.ok(distance(p,q)>=2*ELF_CLEARANCE);
      }
    }
    const restored=validateState(JSON.parse(JSON.stringify(state)));
    assert.deepEqual(restored,state);
    state=applyAction(restored,{type:'tick'}).state;
  }
  assert.equal(loads,CAPACITY);
  assert.equal(phase(state),'won');
  assert.ok(metres<210);
  assert.ok(MISSION.minutes-state.minutes<115);
});

test('a backlog uses distinct pickup bays and rejects forged positions or job lengths',async()=>{
  let state=initialState();
  while(count(state,READY)<CAPACITY)state=applyAction(state,{type:'shift'}).state;
  const s=applyAction(state,{type:'tick'}).state;
  const {tracks}=crewProjection(await createWorldDefinition(),s);
  assert.equal(tracks.length,3);
  assert.equal(new Set(tracks.map(t=>t.plan.moves[0].route[0].join(','))).size,3);
  assert.throws(()=>validateState({...s,anchors:{maker:'load:unknown'}}));
  const bad=structuredClone(s);
  bad.jobs.maker!.duration!++;
  assert.throws(()=>validateState(bad),/duration/);
});

test('minimap keeps Santa in bounds at all four room corners',()=>{
  for(const x of [-25,25])for(const z of [-20,20]){
    const m=mapBounds([x,0,z]);
    assert.ok(m.x(x)>=10&&m.x(x)<=246&&m.y(z)>=10&&m.y(z)<=150);
  }
});
