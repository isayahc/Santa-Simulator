import {walkMs} from './routes.ts';
import { MOVEMENT } from './scenario.ts';
import type { ViewportFrame } from 'open-industries/renderer';
import type { Action, GameState } from './game.ts';
import type { Vec3 } from './scenario.ts';
import type { World } from './world.ts';
import { frame } from './world.ts';

/** Presentation speeds in metres/second. Never change the logistics clock. */
export const WALK_SPEED=MOVEMENT.walkSpeed;
export const smooth=(q:number)=>{const t=Math.max(0,Math.min(1,q));return t*t*(3-2*t);};
export const mix=(a:Vec3,b:Vec3,q:number):Vec3=>a.map((v,i)=>v+(b[i]-v)*q) as Vec3;
export const dist=(a:Vec3,b:Vec3)=>Math.hypot(...a.map((v,i)=>v-b[i]));
export const turn=(a:number,b:number,q:number)=>a+(((b-a+540)%360)-180)*q;
export const walkTime=(distance:number,speed=WALK_SPEED)=>walkMs(distance,speed);
const speedFor=(id:string)=>id==='santa-player'?WALK_SPEED:MOVEMENT.elfWalkSpeed;
type Instance=ViewportFrame['instances'][number];
export type MotionPlan={before:ViewportFrame;after:ViewportFrame;duration:number;kind:Action['type']};
export const hidePlayer=(f:ViewportFrame,hide:boolean):ViewportFrame=>hide?{...f,instances:f.instances.map(i=>i.id==='santa-player'?{...i,pose:{...i.pose,visible:false}}:i)}:f;

/** Shared view-only interpolation for unchanged visible instance identities. */
export function interpolate(before:ViewportFrame,after:ViewportFrame,elapsed:number):ViewportFrame{
  const old=new Map(before.instances.map(i=>[i.id,i]));
  return {...after,instances:after.instances.map(i=>{
    const a=old.get(i.id);
    if(!a?.pose.visible||!i.pose.visible)return i;
    const duration=Math.max(walkTime(dist(a.pose.position,i.pose.position),speedFor(i.id)),a.pose.rotation[1]!==i.pose.rotation[1]?650:0);
    const q=smooth(elapsed/duration);
    const position=mix(a.pose.position,i.pose.position,q);
    const rotation=i.pose.rotation.map((v,k)=>turn(a.pose.rotation[k],v,q)) as Vec3;
    const stride=i.id.startsWith('elf-')||i.id==='santa-player'?Math.sin(dist(a.pose.position,position)*2*Math.PI/.7)*Math.min(1,q*10,(1-q)*10):0;
    return {...i,pose:{...i.pose,position,rotation,parts:walkParts(i,stride)}};
  })};
}
/** Boots move with distance rather than an accelerated animation clock. */
export function walkParts(i:Instance,stride:number):Instance['pose']['parts']{
  const parts:Instance['pose']['parts']={};
  if(!stride)return parts;
  for(const part of i.asset.parts){
    if(part.name==='Left boot'||part.name==='Right boot'){
      const s=stride*(part.name==='Left boot'?1:-1);
      parts[part.id]={position:[0,Math.max(0,s)*.06,s*.1],rotation:[s*12,0,0]};
    }
  }
  return parts;
}
export function planMotion(world:World,before:GameState,after:GameState,action:Action):MotionPlan|undefined{
  const a=frame(world,before),b=frame(world,after);
  let duration=0;
  const old=new Map(a.instances.map(i=>[i.id,i]));
  for(const i of b.instances){
    const p=old.get(i.id);
    if(p?.pose.visible&&i.pose.visible){
      const d=dist(p.pose.position,i.pose.position);
      if(d>.001)duration=Math.max(duration,walkTime(d,speedFor(i.id)));
      if(p.pose.rotation[1]!==i.pose.rotation[1])duration=Math.max(duration,650);
    }
  }
  return duration?{before:a,after:b,duration,kind:action.type}:undefined;
}
export function motionFrame(plan:MotionPlan,elapsed:number,hide=false):ViewportFrame{
  if(elapsed>=plan.duration)return hidePlayer(plan.after,hide);
  const t=Math.max(0,elapsed);
  return hidePlayer(interpolate(plan.before,plan.after,t),hide);
}
