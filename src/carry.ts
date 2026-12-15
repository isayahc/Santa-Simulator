import type { ViewportFrame } from 'open-industries/renderer';
import type { Action, GameState } from './game.ts';
import { ELVES, ORDERS, STATIONS, WORKSHOP } from './scenario.ts';
import type { ElfRole, Vec3 } from './scenario.ts';
import { frame } from './world.ts';
import type { World } from './world.ts';

type Instance=ViewportFrame['instances'][number];
type Move={giftId:string;role:ElfRole;from:Vec3;to:Vec3;homeFrom:Vec3;homeTo:Vec3;start:number;duration:number;lane:number;loading:boolean};
export type CarryPlan={before:ViewportFrame;after:ViewportFrame;moves:Move[];duration:number;loading:boolean};
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t;
const mix=(a:Vec3,b:Vec3,t:number):Vec3=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t)];
const smooth=(v:number)=>{const t=Math.max(0,Math.min(1,v));return t*t*(3-2*t);};
const radians=(d:number)=>d*Math.PI/180;
const heading=(a:Vec3,b:Vec3)=>Math.atan2(b[0]-a[0],b[2]-a[2])*180/Math.PI;
const turn=(a:number,b:number,t:number)=>a+(((b-a+540)%360)-180)*t;
const position=(f:ViewportFrame,id:string)=>f.instances.find(i=>i.id===id)!.pose.position;

/** Plan presentation-only carries from the exact accepted before/after gift states.
 * No new gift IDs, stock mutations, jobs, or simulation clocks are introduced. */
export function planCarry(world:World,before:GameState,after:GameState,action:Action):CarryPlan|undefined{
  if(before.location!==WORKSHOP.id||after.location!==WORKSHOP.id||!['shift','load'].includes(action.type))return;
  const loading=action.type==='load';
  const selected=ORDERS.filter(o=>loading?before.gifts[o.id]==='warehouse'&&after.gifts[o.id]==='sleigh':
    before.gifts[o.id]!=='warehouse'&&after.gifts[o.id]==='warehouse');
  if(!selected.length)return;
  const start=frame(world,before),end=frame(world,after);
  const moves=selected.map((o,i):Move=>{
    const crew=loading?ELVES[i%ELVES.length].role:'packer';
    const wave=loading?Math.floor(i/ELVES.length):i;
    const duration=loading?2150:1450;
    const lane=loading?i%ELVES.length:0;
    return {giftId:o.id,role:crew,from:loading?position(start,o.id):[STATIONS.packing[0]+(i-(selected.length-1)/2)*.58,1.02,STATIONS.packing[2]+.12],
      to:position(end,o.id),homeFrom:wave===0?position(start,'elf-'+crew):position(end,'elf-'+crew),homeTo:position(end,'elf-'+crew),
      start:wave*(duration+80)+lane*150,duration,lane,loading};
  });
  return {before:start,after:end,moves,loading,duration:Math.max(...moves.map(m=>m.start+m.duration))};
}
function grip(p:Vec3,yaw:number):Vec3{return [p[0]+.56*Math.sin(radians(yaw)),p[1]+.46,p[2]+.56*Math.cos(radians(yaw))];}
function ground(x:number,z:number):Vec3{return [x,0,z];}
function carryPose(m:Move,t:number):{elf:Vec3;yaw:number;gift:Vec3;grasp:boolean;stride:number}{
  // Approach the pallet from its nearer edge rather than stepping onto the slats.
  const pickNear=!m.loading||m.from[2]>=STATIONS.dispatch[2],dropNear=m.loading||m.to[2]>=STATIONS.dispatch[2];
  const pickYaw=pickNear?180:0,dropYaw=dropNear?180:0;
  const pick=ground(m.from[0],m.loading?STATIONS.dispatch[2]+(pickNear?1:-1):STATIONS.packing[2]+.95);
  const drop=ground(m.to[0],m.loading?WORKSHOP.parking[2]+1.18+m.lane*.23:STATIONS.dispatch[2]+(dropNear?1:-1));
  const lane=m.loading?5.18+m.lane*.23:1.15;
  const bypass=STATIONS.dispatch[0]+1.33+m.lane*.15;
  const route=m.loading&&!pickNear?[pick,ground(bypass,pick[2]),ground(bypass,lane),ground(drop[0],lane),drop]:
    !m.loading&&dropNear?[pick,ground(bypass,lane),ground(bypass,drop[2]),drop]:
    [pick,ground(pick[0],lane),ground(drop[0],lane),drop];
  const total=route.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p[0]-route[i][0],p[2]-route[i][2]),0);
  const waypoint=(q:number):Vec3=>{
    let remaining=q*total;
    for(let i=1;i<route.length;i++){
      const a=route[i-1],b=route[i],length=Math.hypot(b[0]-a[0],b[2]-a[2]);
      if(length>0&&remaining<=length)return mix(a,b,Math.max(0,remaining/length));
      remaining-=length;
    }
    return drop;
  };
  const step=Math.sin(t*Math.PI*18);
  if(t<.23){
    const p=mix(m.homeFrom,pick,smooth(t/.23));
    return {elf:p,yaw:turn(heading(m.homeFrom,pick),pickYaw,smooth((t-.14)/.09)),gift:m.from,grasp:false,stride:step};
  }
  if(t<.36){
    return {elf:pick,yaw:pickYaw,gift:mix(m.from,grip(pick,pickYaw),smooth((t-.23)/.13)),grasp:true,stride:0};
  }
  if(t<.74){
    const q=smooth((t-.36)/.38),p=waypoint(q),a=waypoint(Math.max(0,q-.025)),b=waypoint(Math.min(1,q+.025)),direction=heading(a,b);
    const turnIn=smooth(q/.13),turnOut=smooth((1-q)/.13);
    const yaw=turn(turn(pickYaw,dropYaw,q),direction,Math.min(turnIn,turnOut));
    const lifted=grip(p,yaw);lifted[1]+=.035*Math.abs(step);
    return {elf:p,yaw,gift:lifted,grasp:true,stride:step};
  }
  if(t<.9){
    const q=smooth((t-.74)/.16),from=grip(drop,dropYaw),gift=mix(from,m.to,q);
    // A raised scripted arc clears the sleigh rail rather than sending the parcel through it.
    if(m.loading)gift[1]+=1.02*Math.sin(Math.PI*q);
    return {elf:drop,yaw:dropYaw,gift,grasp:true,stride:0};
  }
  const p=mix(drop,m.homeTo,smooth((t-.9)/.1));
  return {elf:p,yaw:turn(heading(drop,m.homeTo),0,smooth((t-.97)/.03)),gift:m.to,grasp:false,stride:step};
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
      parts[part.id]={position:grasp?[localX+side*.32-side*.39*.73,gift[1]+.245-.59*.73,localZ-.03*.73]:[0,0,-side*stride*.07],rotation:[0,0,0]};
    }
  }
  return {...instance,pose:{...instance.pose,position:elf,rotation:[0,yaw,0],parts}};
}
/** Evaluate a single display frame at wall-clock time. The last frame is exactly the canonical post-action scene. */
export function carryFrame(plan:CarryPlan,elapsedMs:number,hideSanta=false):ViewportFrame{
  const t=Math.max(0,elapsedMs);
  if(t>=plan.duration)return hideSanta?{...plan.after,instances:plan.after.instances.map(i=>i.id==='santa-player'?{...i,pose:{...i.pose,visible:false}}:i)}:plan.after;
  const gifts=new Map<string,Vec3>(),elves=new Map<ElfRole,ReturnType<typeof carryPose>>();
  for(const m of plan.moves){
    const q=(t-m.start)/m.duration;
    if(q<0){gifts.set(m.giftId,m.from);continue;}
    if(q>=1){gifts.set(m.giftId,m.to);continue;}
    const p=carryPose(m,q);gifts.set(m.giftId,p.gift);elves.set(m.role,p);
  }
  // Unloaded stock stays in its original slot during the load, so it cannot overlap a departing box.
  if(plan.loading)for(const i of plan.before.instances){
    if(i.id.startsWith('gift-')&&i.pose.visible&&!gifts.has(i.id)){
      const after=plan.after.instances.find(a=>a.id===i.id);
      if(after?.pose.visible)gifts.set(i.id,i.pose.position);
    }
  }
  return {...plan.after,instances:plan.after.instances.map(i=>{
    if(i.id==='santa-player'&&hideSanta)return {...i,pose:{...i.pose,visible:false}};
    const gift=gifts.get(i.id);if(gift)return {...i,pose:{...i.pose,position:gift}};
    const role=ELVES.find(e=>i.id==='elf-'+e.role)?.role;const elf=role&&elves.get(role);
    return elf?poseElf(i,elf):i;
  })};
}
