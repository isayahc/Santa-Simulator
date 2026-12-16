/** Replay the unmodified default mission and measure actual displayed XZ travel. */
import { applyAction,initialState,phase,count } from '../src/game.ts';
import { crewProjection } from '../src/crew.ts';
import { createWorldDefinition } from '../src/world.ts';
import { ELVES, MISSION, STATION_DEFS, WORKSHOP, distance } from '../src/scenario.ts';
import { routeLength } from '../src/navigation.ts';
import type { Vec3 } from '../src/scenario.ts';
const world=await createWorldDefinition();
const actors=ELVES.map(e=>({name:e.name,role:e.role,colour:e.color,metres:0,loaded:0,loads:0,loops:0,largestStep:0,last:e.idle}));
let s=initialState(),prior=s;
const samples=[];
const fps=12; // samples per simulated minute
for(let t=0;t<=MISSION.minutes;t++){
  const previous=s;
  const crew=crewProjection(world,s,t===0?undefined:prior);
  for(const {role,plan,job,duration} of crew.tracks){
    if(job.remaining!==duration)continue;
    const a=actors.find(v=>v.role===role)!;
    const move=plan.moves[0];
    a.loaded+=routeLength(move.route);
    if(plan.loading)a.loads++;
    if(distance(move.homeFrom,move.homeTo)<.001)a.loops++;
  }
  const done=phase(s)!=='playing';
  if(!done)s=applyAction(s,{type:'tick'}).state;

  for(let k=0;k<(done?1:fps);k++){
    const f=crew.at(k/fps);
    const positions=actors.map(a=>{
      const p=f.instances.find(i=>i.id==='elf-'+a.role)!.pose.position as Vec3;
      const d=distance(a.last,p);
      a.metres+=d;a.largestStep=Math.max(a.largestStep,d);a.last=p;
      return [Number(p[0].toFixed(3)),Number(p[2].toFixed(3))];
    });
    samples.push({positions,aboard:count(previous,MISSION.cargo),jobs:actors.map(a=>{
      const j=previous.jobs[a.role];return j?.transfer??(j?'station':'idle');
    })});
  }
  if(done)break;
  prior=previous;
}
if(phase(s)!=='won')throw new Error('Mission failed');
console.log(JSON.stringify({minutes:MISSION.minutes-s.minutes,actors,stations:STATION_DEFS,sleigh:WORKSHOP.parking,fps,samples}));
