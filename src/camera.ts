import type { Vec3 } from './scenario.ts';

/** View-only settings. Never saved as an independent scene or simulation state. */
export type CameraMode='first'|'third'|'overview';
export const SANTA_EYE_HEIGHT=1.22;
export const normalizeHeading=(degrees:number):number=>((degrees%360)+360)%360;
export const clampPitch=(degrees:number):number=>Math.max(-70,Math.min(70,degrees));
/** Y-up, heading zero along +Z, positive heading towards +X. */
export function directionFromAngles(heading:number,pitch=0):Vec3{
  const yaw=heading*Math.PI/180,angle=pitch*Math.PI/180;
  return [Math.sin(yaw)*Math.cos(angle),Math.sin(angle),Math.cos(yaw)*Math.cos(angle)];
}
/** Compute camera position/target only; OI continues to render the same evaluated frame. */
export function playerCamera(player:Vec3,mode:Exclude<CameraMode,'overview'>,heading:number,pitch:number):{position:Vec3;target:Vec3}{
  const [x,y,z]=player;
  const [dx,dy,dz]=directionFromAngles(heading,clampPitch(pitch));
  if(mode==='first'){
    const position:Vec3=[x,y+SANTA_EYE_HEIGHT,z];
    return {position,target:[x+dx*2,position[1]+dy*2,z+dz*2]};
  }
  const target:Vec3=[x,y+1.1,z];
  const [fx,fy,fz]=directionFromAngles(heading,Math.max(-65,Math.min(10,pitch-25)));
  return {position:[x-fx*4.8,Math.max(y+1.35,target[1]-fy*4.8),z-fz*4.8],target};
}
