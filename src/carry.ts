import { MOVEMENT, MISSION, READY, ELVES, ORDERS, PACKING, DISPATCH, FINAL_STEP, SLOTS, WORKSHOP } from './scenario.ts';
import type { ViewportFrame } from 'open-industries/renderer';
import type { Action, GameState } from './game.ts';
import type { ElfRole, Vec3 } from './scenario.ts';
import { frame } from './world.ts';
import type { World } from './world.ts';
import { dist, walkTime, interpolate } from './motion.ts';
import { findRoute, routeLength, routePoint, ELF_CLEARANCE } from './navigation.ts';

type Instance=ViewportFrame['instances'][number];
type Move={giftId:string;role:ElfRole;from:Vec3;to:Vec3;homeFrom:Vec3;homeTo:Vec3;start:number;duration:number;lane:number;loading:boolean;homeYaw:number;endYaw:number;phases:number[];approach:Vec3[];route:Vec3[];returnRoute:Vec3[];pickYaw:number;dropYaw:number};
export type CarryPlan={before:ViewportFrame;after:ViewportFrame;moves:Move[];duration:number;loading:boolean;kind:'shift'|'load'};
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t;
const mix=(a:Vec3,b:Vec3,t:number):Vec3=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t)];
const smooth=(v:number)=>{const t=Math.max(0,Math.min(1,v));return t*t*(3-2*t);};
const radians=(d:number)=>d*Math.PI/180;
const heading=(a:Vec3,b:Vec3)=>Math.atan2(b[0]-a[0],b[2]-a[2])*180/Math.PI;
const turn=(a:number,b:number,t:number)=>a+(((b-a+540)%360)-180)*t;
const position=(f:ViewportFrame,id:string)=>f.instances.find(i=>i.id===id)!.pose.position;

/** Plan presentation-only carries from the exact accepted before/after gift states.
 * No new gift IDs, stock mutations, jobs, or simulation clocks are introduced. */
export function planCarry(world:World,before:GameState,after:GameState,action:Action,assigned?:ElfRole):CarryPlan|undefined{
  if(action.type!=='shift'&&action.type!=='load')return;
  if(action.type==='load'&&(before.location!==WORKSHOP.id||after.location!==WORKSHOP.id))return;
  const loading=action.type==='load';
  const selected=ORDERS.filter(o=>loading?before.gifts[o.id]===READY&&after.gifts[o.id]===MISSION.cargo:
    before.gifts[o.id]!==READY&&after.gifts[o.id]===READY);
  if(!selected.length)return;
  const start=frame(world,before),end=frame(world,after);
  const ends=new Map<ElfRole,number>();
  const moves=selected.map((o,i):Move=>{
    const role=assigned??(loading?ELVES[i%ELVES.length].role:ELVES.find(e=>e.process===FINAL_STEP.id)!.role),lane=loading?ELVES.findIndex(e=>e.role===role):0;
    const previous=ends.get(role);
    const from=loading?position(start,o.id):[PACKING[0]+(i-(selected.length-1)/2)*.58,SLOTS[FINAL_STEP.active].origin[1],PACKING[2]+.12] as Vec3;
    const to=position(end,o.id),homeFrom=position(previous===undefined?start:end,'elf-'+role),homeTo=position(end,'elf-'+role);
    const homeYaw=(previous===undefined?start:end).instances.find(i=>i.id==='elf-'+role)!.pose.rotation[1],endYaw=end.instances.find(i=>i.id==='elf-'+role)!.pose.rotation[1];
    const pickNear=!loading||from[2]>=DISPATCH[2],dropNear=loading||to[2]>=DISPATCH[2];
    const pickYaw=pickNear?180:0,dropYaw=dropNear?180:0;
    const pick=ground(from[0],loading?DISPATCH[2]+(pickNear?1:-1):PACKING[2]+.95);
    const drop=ground(to[0],loading?WORKSHOP.parking[2]+1.18+lane*.23:DISPATCH[2]+(dropNear?1:-1));
    // Recompute each leg from the actual start/end positions and the current parked sleigh.
    const approach=findRoute(homeFrom,pick,WORKSHOP.id,ELF_CLEARANCE);
    const route=findRoute(pick,drop,WORKSHOP.id,ELF_CLEARANCE);
    const returnRoute=findRoute(drop,homeTo,WORKSHOP.id,ELF_CLEARANCE);
    const phases=[walkTime(routeLength(approach),MOVEMENT.elfWalkSpeed),1100,walkTime(routeLength(route),MOVEMENT.elfWalkSpeed),1500,walkTime(routeLength(returnRoute),MOVEMENT.elfWalkSpeed)];
    const duration=phases.reduce((sum,d)=>sum+d,0),offset=previous??(assigned?0:lane*350);
    ends.set(role,offset+duration);
    return {giftId:o.id,role,from,to,homeFrom,homeTo,start:offset,duration,lane,loading,homeYaw,endYaw,phases,approach,route,returnRoute,pickYaw,dropYaw};
  });
  return {before:start,after:end,moves,loading,kind:loading?'load':'shift',duration:Math.max(...moves.map(m=>m.start+m.duration))};
}
function grip(p:Vec3,yaw:number):Vec3{return [p[0]+.56*Math.sin(radians(yaw)),p[1]+.46,p[2]+.56*Math.cos(radians(yaw))];}
function ground(x:number,z:number):Vec3{return [x,0,z];}
function carryPose(m:Move,t:number):{elf:Vec3;yaw:number;gift:Vec3;grasp:number;stride:number}{
  const {route,pickYaw,dropYaw,phases}=m;
  const pick=route[0],drop=route[route.length-1];
  const total=routeLength(route);
  const waypoint=(q:number)=>routePoint(route,q);
  const step=(d:number,q:number)=>Math.sin(d*2*Math.PI/.7)*Math.min(1,q*10,(1-q)*10);
  const walking=(path:Vec3[],fromYaw:number,toYaw:number,q:number,gift:Vec3)=>{
    const x=smooth(q),p=routePoint(path,x),length=routeLength(path),look=Math.min(.1,.35/Math.max(length,.1));
    const d=heading(routePoint(path,Math.max(0,x-look)),routePoint(path,Math.min(1,x+look)));
    const yaw=turn(turn(fromYaw,d,smooth(q/.25)),toYaw,smooth((q-.75)/.25));
    return {elf:p,yaw,gift,grasp:0,stride:step(length*x,q)};
  };
  let time=t*m.duration;
  if(time<phases[0])return walking(m.approach,m.homeYaw,pickYaw,time/phases[0],m.from);
  time-=phases[0];
  if(time<phases[1]){
    const q=time/phases[1];
    return {elf:pick,yaw:pickYaw,gift:mix(m.from,grip(pick,pickYaw),smooth((q-.2)/.8)),grasp:smooth(q/.2),stride:0};
  }
  time-=phases[1];
  if(time<phases[2]){
    const q=smooth(time/phases[2]),p=waypoint(q),look=Math.min(.1,.35/Math.max(total,.1)),a=waypoint(Math.max(0,q-look)),b=waypoint(Math.min(1,q+look)),direction=heading(a,b);
    const yaw=turn(turn(pickYaw,dropYaw,q),direction,Math.min(smooth(q/.13),smooth((1-q)/.13)));
    return {elf:p,yaw,gift:grip(p,yaw),grasp:1,stride:step(q*total,q)};
  }
  time-=phases[2];
  if(time<phases[3]){
    const raw=time/phases[3],q=smooth(raw/.8),gift=mix(grip(drop,dropYaw),m.to,q);
    if(m.loading)gift[1]+=1.02*Math.sin(Math.PI*q);
    return {elf:drop,yaw:dropYaw,gift,grasp:1-smooth((raw-.8)/.2),stride:0};
  }
  time-=phases[3];
  return walking(m.returnRoute,dropYaw,m.endYaw,Math.min(1,time/phases[4]),m.to);
}
/** Pose only the pre-existing elf's mittens and boots through the public OI part-pose contract. */
function poseElf(instance:Instance,pose:ReturnType<typeof carryPose>):Instance{
  const {elf,yaw,gift,grasp,stride}=pose;
  const parts:Instance['pose']['parts']={};let mitten=0;
  for(const part of instance.asset.parts){
    if(part.name==='Left boot'||part.name==='Right boot'){
      const swing=stride*(part.name==='Left boot'?1:-1);
      parts[part.id]={position:[0,Math.max(0,swing)*.07,swing*.11],rotation:[swing*14,0,0]};
    }
    if(part.name==='Mitten'){
      const side=mitten++===0?-1:1,dx=gift[0]-elf[0],dz=gift[2]-elf[2],a=radians(yaw);
      const localX=dx*Math.cos(a)-dz*Math.sin(a),localZ=dx*Math.sin(a)+dz*Math.cos(a);
      parts[part.id]={position:mix([0,0,-side*stride*.07],[localX+side*.32-side*.39*.73,gift[1]+.245-.59*.73,localZ-.03*.73],grasp),rotation:[0,0,0]};
    }
  }
  return {...instance,pose:{...instance.pose,position:elf,rotation:[0,yaw,0],parts}};
}
/** Evaluate a single display frame at wall-clock time. The last frame is exactly the canonical post-action scene. */
export function carryFrame(plan:CarryPlan,elapsedMs:number,hideSanta=false):ViewportFrame{
  const t=Math.max(0,elapsedMs);
  if(t>=plan.duration)return hideSanta?{...plan.after,instances:plan.after.instances.map(i=>i.id==='santa-player'?{...i,pose:{...i.pose,visible:false}}:i)}:plan.after;
  const gifts=new Map<string,Vec3>(),elves=new Map<ElfRole,ReturnType<typeof carryPose>>();
  const base=interpolate(plan.before,plan.after,t);
  for(const m of plan.moves){
    const q=(t-m.start)/m.duration;
    if(q<0){gifts.set(m.giftId,m.from);if(!elves.has(m.role))elves.set(m.role,carryPose(m,0));continue;}
    if(q>=1){gifts.set(m.giftId,m.to);elves.set(m.role,carryPose(m,1));continue;}
    const p=carryPose(m,q);gifts.set(m.giftId,p.gift);elves.set(m.role,p);
  }
  // Unloaded stock stays in its original slot during the load, so it cannot overlap a departing box.
  if(plan.loading)for(const i of plan.before.instances){
    if(ORDERS.some(o=>o.id===i.id)&&i.pose.visible&&!gifts.has(i.id)){
      const after=plan.after.instances.find(a=>a.id===i.id);
      if(after?.pose.visible)gifts.set(i.id,i.pose.position);
    }
  }
  return {...base,instances:base.instances.map(i=>{
    if(i.id==='santa-player'&&hideSanta)return {...i,pose:{...i.pose,visible:false}};
    const gift=gifts.get(i.id);if(gift)return {...i,pose:{...i.pose,position:gift}};
    const role=ELVES.find(e=>i.id==='elf-'+e.role)?.role;const elf=role&&elves.get(role);
    return elf?poseElf(i,elf):i;
  })};
}
