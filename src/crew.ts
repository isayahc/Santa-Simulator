import type { ViewportFrame } from 'open-industries/renderer';
import type { GameState } from './game.ts';
import type { World } from './world.ts';
import { frame } from './world.ts';
import { MISSION, READY, ELVES, SCHEDULE } from './scenario.ts';
import { planCarry, carryFrame } from './carry.ts';
import { interpolate } from './motion.ts';

/** Project the assignments in one Rust snapshot. Preview endpoints are never saved. */
export function crewProjection(world:World,state:GameState,previous?:GameState){
  const canonical=frame(world,state);
  const start=previous?frame(world,previous):canonical;
  // Completed routes return to the idle pose before a new station assignment.
  if(previous)for(const i of start.instances){
    const worker=ELVES.find(e=>'elf-'+e.role===i.id);
    if(worker&&previous.jobs[worker.role]?.transfer){
      i.pose={...i.pose,position:worker.idle,rotation:[0,0,0]};
    }
  }
  const tracks=Object.entries(state.jobs).flatMap(([role,job])=>{
    if(!job?.transfer)return [];
    const loading=job.transfer==='loading';
    const jobs={...state.jobs,[role]:null};
    const endpoint={...state,jobs,gifts:{...state.gifts,[job.id]:loading?MISSION.cargo:READY}};
    // A loader leaves its idle pose. A dispatcher leaves its wrapping station.
    const source=loading?{...state,jobs}:state;
    const plan=planCarry(world,source,endpoint,{type:loading?'load':'shift'},role)!;
    const duration=MISSION.transport[job.transfer];
    return [{role,job,plan,duration}];
  });
  return {tracks,at(fraction:number):ViewportFrame{
    const poses=new Map<string,ViewportFrame['instances'][number]['pose']>();
    const t=Math.max(0,Math.min(1,fraction));
    // Station transitions are independent of transport, and never overlay the player.
    if(previous&&t<1){
      for(const item of interpolate(start,canonical,t*SCHEDULE.minute).instances){
        if(item.id.startsWith('elf-'))poses.set(item.id,item.pose);
      }
    }
    for(const {role,job,plan,duration} of tracks){
      const progress=(duration-job.remaining+t)/duration;
      for(const item of carryFrame(plan,progress*plan.duration).instances){
        if(item.id==='elf-'+role||item.id===job.id||item.id==='wip-'+job.id)poses.set(item.id,item.pose);
      }
    }
    return {...canonical,instances:canonical.instances.map(i=>poses.has(i.id)?{...i,pose:poses.get(i.id)!}:i)};
  }};
}
