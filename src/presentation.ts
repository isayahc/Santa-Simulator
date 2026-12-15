import type { ViewportFrame } from 'open-industries/renderer';
import { carryFrame } from './carry.ts';
import type { CarryPlan } from './carry.ts';
import { hidePlayer, motionFrame } from './motion.ts';
import type { MotionPlan } from './motion.ts';

export type PresentationPlan=CarryPlan|MotionPlan;
export type Sample={plan:PresentationPlan;sample:number};
/** Only operations that actually control Santa should reject player input. */
export function ownsSanta(plan?:PresentationPlan):boolean{
  return plan?.kind==='fly'||plan?.kind==='demo-board'||plan?.kind==='deliver';
}
/** Compose temporary poses by stable instance ID. The latest committed frame is the sole
 * revision and fallback; a workshop clip may never overwrite a later player move.
 */
export function composePresentation(canonical:ViewportFrame,work?:Sample,walk?:Sample,hide=false):ViewportFrame{
  const evaluate=(s:Sample)=>'moves' in s.plan?carryFrame(s.plan,s.sample):motionFrame(s.plan,s.sample);
  const workshop=work?evaluate(work):canonical;
  const walking=walk?evaluate(walk):canonical;
  const player=(ownsSanta(work?.plan)?workshop:walking).instances.find(i=>i.id==='santa-player');
  return hidePlayer({...canonical,instances:workshop.instances.map(i=>i.id==='santa-player'&&player?player:i)},hide);
}
