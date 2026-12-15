import { MISSION, MOVEMENT } from './scenario.ts';
import type { ViewportFrame } from 'open-industries/renderer';
import type { Action, GameState } from './game.ts';
import type { Vec3 } from './scenario.ts';
import type { World } from './world.ts';
import { frame } from './world.ts';
import { findRoute, routeLength, routePoint } from './navigation.ts';

/** Presentation speeds in metres/second. Never change the logistics clock. */
export const WALK_SPEED=MOVEMENT.walkSpeed;
export const FLIGHT_SPEED=MOVEMENT.flightSpeed;
export const smooth=(q:number)=>{const t=Math.max(0,Math.min(1,q));return t*t*(3-2*t);};
export const mix=(a:Vec3,b:Vec3,q:number):Vec3=>a.map((v,i)=>v+(b[i]-v)*q) as Vec3;
export const dist=(a:Vec3,b:Vec3)=>Math.hypot(...a.map((v,i)=>v-b[i]));
export const turn=(a:number,b:number,q:number)=>a+(((b-a+540)%360)-180)*q;
export const walkTime=(distance:number)=>Math.max(400,1500*distance/WALK_SPEED);
type Instance=ViewportFrame['instances'][number];
export type MotionPlan={before:ViewportFrame;after:ViewportFrame;duration:number;kind:Action['type'];loading?:boolean;playerRoute?:Vec3[];flight?:{depart:number;travel:number;arrive:number;from:Vec3;to:Vec3;seatFrom:Vec3;seatTo:Vec3;cargoIds:string[]}};
const find=(f:ViewportFrame,id:string)=>f.instances.find(i=>i.id===id)!;
export const hidePlayer=(f:ViewportFrame,hide:boolean):ViewportFrame=>hide?{...f,instances:f.instances.map(i=>i.id==='santa-player'?{...i,pose:{...i.pose,visible:false}}:i)}:f;

/** Shared view-only interpolation for unchanged visible instance identities. */
export function interpolate(before:ViewportFrame,after:ViewportFrame,elapsed:number):ViewportFrame{
  const old=new Map(before.instances.map(i=>[i.id,i]));
  return {...after,instances:after.instances.map(i=>{
    const a=old.get(i.id);
    if(!a?.pose.visible||!i.pose.visible)return i;
    const duration=Math.max(walkTime(dist(a.pose.position,i.pose.position)),a.pose.rotation[1]!==i.pose.rotation[1]?650:0);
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
      if(d>.001)duration=Math.max(duration,walkTime(d));
      if(p.pose.rotation[1]!==i.pose.rotation[1])duration=Math.max(duration,650);
    }
  }
  if(action.type==='fly'){
    const from=find(a,'santa-sleigh').pose.position,to=find(b,'santa-sleigh').pose.position;
    const seatFrom:Vec3=[from[0]-.65,from[1]+.85,from[2]],seatTo:Vec3=[to[0]-.65,to[1]+.85,to[2]];
    const depart=walkTime(dist(find(a,'santa-player').pose.position,seatFrom));
    const arrive=walkTime(dist(seatTo,find(b,'santa-player').pose.position));
    const travel=Math.max(2000,1500*dist(from,to)/FLIGHT_SPEED);
    return {before:a,after:b,duration:depart+travel+arrive,kind:'fly',flight:{depart,travel,arrive,from,to,seatFrom,seatTo,cargoIds:Object.keys(before.gifts).filter(id=>before.gifts[id]===MISSION.cargo&&after.gifts[id]===MISSION.cargo)}};
  }
  const playerRoute=action.type==='demo-board'?findRoute(before.player,after.player,before.location):undefined;
  if(playerRoute)duration=Math.max(duration,walkTime(routeLength(playerRoute)));
  return duration?{before:a,after:b,duration,kind:action.type,playerRoute}:undefined;
}
/** Smooth boarding, flight, landing, and dismount; cargo remains attached to the same sleigh. */
export function motionFrame(plan:MotionPlan,elapsed:number,hide=false):ViewportFrame{
  if(elapsed>=plan.duration)return hidePlayer(plan.after,hide);
  const t=Math.max(0,elapsed);
  let f=interpolate(plan.before,plan.after,t);
  if(plan.playerRoute){
    const q=smooth(t/plan.duration),position=routePoint(plan.playerRoute,q),length=routeLength(plan.playerRoute);
    f={...f,instances:f.instances.map(i=>i.id==='santa-player'?{...i,pose:{...i.pose,position,parts:walkParts(i,Math.sin(length*q*2*Math.PI/.7)*Math.min(1,q*10,(1-q)*10))}}:i)};
  }
  if(plan.flight){
    const {depart,travel,arrive,from,to,seatFrom,seatTo}=plan.flight;
    const q=smooth((t-depart)/travel),lift=3.3*Math.sin(Math.PI*q)**2;
    const p=mix(from,to,q);p[1]+=lift;
    const playerFrom=find(plan.before,'santa-player').pose.position,playerTo=find(plan.after,'santa-player').pose.position;
    const seat=mix(seatFrom,seatTo,q);seat[1]+=lift;
    const player=t<depart?mix(playerFrom,seatFrom,smooth(t/depart)):t>depart+travel?mix(seatTo,playerTo,smooth((t-depart-travel)/arrive)):seat;
    const old=new Map(plan.before.instances.map(i=>[i.id,i]));
    f={...f,instances:f.instances.map(i=>{
      if(i.id==='santa-player')return {...i,pose:{...i.pose,position:player,parts:{}}};
      if(i.id==='santa-sleigh')return {...i,pose:{...i.pose,position:p}};
      const a=old.get(i.id);
      if(plan.flight!.cargoIds.includes(i.id)&&a?.pose.visible&&i.pose.visible){
        return {...i,pose:{...i.pose,position:a.pose.position.map((v,k)=>v+p[k]-from[k]) as Vec3}};
      }
      return i;
    })};
  }
  return hidePlayer(f,hide);
}
