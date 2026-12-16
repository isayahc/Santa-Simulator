import type { ViewportFrame } from 'open-industries/renderer';
import type { GameState } from './game.ts';
import type { World } from './world.ts';
import { frame } from './world.ts';
import { MISSION, READY, ELVES } from './scenario.ts';
import { planCarry, carryFrame } from './carry.ts';
import { smooth,walkParts } from './motion.ts';
import { anchorPoint,elfRoute } from './routes.ts';
import { routePoint,routeLength } from './navigation.ts';

/** Project Rust jobs from saved endpoints, including mid-route reloads. */
export function crewProjection(world:World,state:GameState,_previous?:GameState){
  const canonical=frame(world,state);
  const stations=ELVES.flatMap(worker=>{
    const job=state.jobs[worker.role];
    if(!job?.duration||job.transfer||job.remaining<=worker.duration)return [];
    const path=elfRoute(anchorPoint(worker.role,state.anchors?.[worker.role]),worker.work);
    return [{worker,job,path,duration:job.duration-worker.duration}];
  });
  const tracks=Object.entries(state.jobs).flatMap(([role,job])=>{
    if(!job?.transfer)return [];
    const loading=job.transfer==='loading';
    const jobs={...state.jobs,[role]:null};
    const anchors={...state.anchors,[role]:(loading?'load:':'dispatch:')+job.id};
    const endpoint={...state,jobs,anchors,gifts:{...state.gifts,[job.id]:loading?MISSION.cargo:READY}};
    const plan=planCarry(world,state,endpoint,{type:loading?'load':'shift'},role)!;
    const duration=job.duration??MISSION.transport[job.transfer];
    return [{role,job,plan,duration}];
  });
  return {tracks,stations,at(fraction:number):ViewportFrame{
    const poses=new Map<string,ViewportFrame['instances'][number]['pose']>();
    const t=Math.max(0,Math.min(1,fraction));
    for(const {worker,job,path,duration} of stations){
      const q=smooth((job.duration!-job.remaining+t)/duration);
      const item=canonical.instances.find(i=>i.id==='elf-'+worker.role)!;
      const a=routePoint(path,q),b=routePoint(path,Math.min(1,q+.01));
      const yaw=q>=.99?180:Math.atan2(b[0]-a[0],b[2]-a[2])*180/Math.PI;
      poses.set(item.id,{...item.pose,position:a,rotation:[0,yaw,0],parts:walkParts(item,Math.sin(routeLength(path)*q*2*Math.PI/.7))});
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
