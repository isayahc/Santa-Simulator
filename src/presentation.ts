import type { ViewportFrame } from 'open-industries/renderer';
import { carryFrame } from './carry.ts';
import type { CarryPlan } from './carry.ts';
import { hidePlayer, motionFrame } from './motion.ts';
import type { MotionPlan } from './motion.ts';

export type PresentationPlan=CarryPlan|MotionPlan;
export type Sample={plan:PresentationPlan;sample:number};
export function ownsSanta(plan?:PresentationPlan):boolean{
  return plan?.kind==='fly'||plan?.kind==='demo-board'||plan?.kind==='deliver';
}
type Instance=ViewportFrame['instances'][number];

/** Apply only the instances a given action moves. Other actions may have committed
 * newer inventory, cargo slots or player coordinates after this clip started. */
function overlay(poses:Map<string,Instance>,{plan,sample}:Sample):void{
  const current='moves' in plan?carryFrame(plan,sample):motionFrame(plan,sample);
  const before=new Map(plan.before.instances.map(i=>[i.id,i.pose]));
  const after=new Map(plan.after.instances.map(i=>[i.id,i.pose]));
  const carried=new Set('moves' in plan?plan.moves.map(m=>'elf-'+m.role):[]);
  for(const item of current.instances){
    const old=before.get(item.id);
    if(!old)continue;
    // Compare with the planned endpoint, including gifts that start at their old pose.
    const end=after.get(item.id)!;
    if(!old.visible&&!end.visible)continue;
    if(carried.has(item.id)||old.visible!==end.visible||
      old.position.some((v,k)=>v!==end.position[k])||old.rotation.some((v,k)=>v!==end.rotation[k])){
      poses.set(item.id,item);
    }
  }
}

/** Both tracks project into the latest canonical revision. Neither owns the scene. */
export function composePresentation(canonical:ViewportFrame,work?:Sample,santa?:Sample,hide=false):ViewportFrame{
  const poses=new Map<string,Instance>();
  if(work)overlay(poses,work);
  if(santa)overlay(poses,santa);
  const composed=poses.size?{...canonical,instances:canonical.instances.map(i=>poses.get(i.id)??i)}:canonical;
  return hidePlayer(composed,hide);
}
