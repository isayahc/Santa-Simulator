import data from '../scenarios/christmas.json' with {type:'json'};
import {compilePlan} from './runtime.ts';

export type Vec3=[number,number,number];
export type Stop={id:string;name:string;address:string;position:Vec3;parking:Vec3;color:string};
export type Material=string;
export type MaterialCounts=Record<string,number>;
export type ElfRole=string;
export type Footprint={center:Vec3;width:number;depth:number};
export type Slot={anchor?:string;origin:number[];columns?:number;rows?:number;spacing?:number[];columnFirst?:boolean;view:string};
function vector(v:number[]):Vec3{
  if(v.length!==3||!v.every(Number.isFinite))throw new Error('Expected a metric XYZ vector.');
  return [v[0],v[1],v[2]];
}
export function offset(p:Vec3,v:number[]):Vec3{return vector(p.map((x,i)=>x+v[i]));}
function index<T extends {id:string}>(rows:T[]){
  const map=new Map(rows.map(r=>[r.id,r]));
  if(map.size!==rows.length)throw new Error('Duplicate scenario ID.');
  return (id:string)=>{const row=map.get(id);if(!row)throw new Error('Unknown declaration: '+id);return row;};
}
export const SCENE_ID=data.sceneId, SCENARIO_VERSION=data.version;
export const ROOM=vector(data.room),HOUSE_SIZE=vector(data.houseSize);
export const MISSION=data.mission,MOVEMENT=data.movement;
export const CAPACITY=MISSION.capacity, START_MINUTES=MISSION.minutes,WALK_STEP=MOVEMENT.step;
export const WORKSHOP:Stop={...data.workshop,position:vector(data.workshop.position),parking:vector(data.workshop.parking)};
export const HOUSES:Stop[]=data.houses.map(h=>({...h,position:vector(h.position),parking:offset(vector(h.position),data.parkingOffset)}));
export const STOPS=[WORKSHOP,...HOUSES];
const destination=index(HOUSES);
export const PRODUCTS=data.products;
const product=index(PRODUCTS);
export const ORDERS=data.orders.map(o=>({...o,name:product(o.product).name,address:destination(o.houseId).address}));
export const MATERIALS=data.materials.map(m=>({...m,position:vector(m.position)}));
export const SHIPMENTS=data.shipments.map(q=>({...q,contents:q.contents as Partial<MaterialCounts>,position:vector(q.position)}));
export const STEPS=data.steps;
export const STATION_DEFS=data.stations.map(s=>({...s,position:vector(s.position)}));
const station=index(STATION_DEFS);
export const STATIONS:Record<string,Vec3>=Object.fromEntries(STATION_DEFS.map(s=>[s.id,s.position]));
export const SLOTS:Record<string,Slot>=data.slots;
if(!STEPS.length)throw new Error('A scenario needs at least one production step.');
export const FINAL_STEP=STEPS.at(-1)!;
export const READY=FINAL_STEP.output;
export const SCHEDULE=data.schedule;
export const WORKSHOP_CAMERA={eye:vector(MOVEMENT.workshopCamera.eye),target:vector(MOVEMENT.workshopCamera.target)};
export const STAGES:Record<string,{label:string;detail:string;color:string}>=data.stages;
export const PIPELINE=[MISSION.initial,...STEPS.flatMap(s=>[s.active,s.output]),MISSION.cargo,MISSION.goal];
for(const id of PIPELINE)if(!Object.hasOwn(STAGES,id))throw new Error('Missing stage label: '+id);
export const DISPATCH=STATIONS[SLOTS[FINAL_STEP.output]?.anchor!];
export const PACKING=STATIONS[FINAL_STEP.station];
export const ELVES=data.workers.map(w=>{
  const id=STEPS.find(step=>step.id===w.process)?.station??w.anchor;
  const anchor=id===WORKSHOP.id?WORKSHOP:station(id!);
  return {...w,get idle(){return offset(anchor.position,w.idleOffset);},get work(){return offset(anchor.position,w.workOffset);}};
});
export const TREE_LOCATIONS=data.trees,HOLIDAY_TREE=vector(data.holidayTree);
export const HUB_OBSTACLES:Footprint[]=[
  ...STATION_DEFS.map(s=>({center:s.position,width:s.width,depth:s.depth})),
  ...data.obstacles.map(o=>({...o,center:vector(o.center)})),
];
for(const step of STEPS){
  station(step.station);
  if(!SLOTS[step.active]||!SLOTS[step.output])throw new Error('Missing display slot for '+step.id);
}
for(const slot of Object.values(SLOTS)){
  if(slot.anchor&&!['vehicle','destination'].includes(slot.anchor))station(slot.anchor);
  vector(slot.origin);if(slot.spacing)vector(slot.spacing);
  for(const size of [slot.columns??1,slot.rows??1]){
    if(!Number.isSafeInteger(size)||size<1)throw new Error('Invalid slot grid.');
  }
  if(!['product','package'].includes(slot.view))throw new Error('Invalid slot view.');
}
if(!DISPATCH||!SLOTS[MISSION.cargo]||!SLOTS[MISSION.goal])throw new Error('Missing dispatch or destination slots.');
for(const v of [ROOM,HOUSE_SIZE,...STATION_DEFS.map(s=>[s.width,s.depth]),[WALK_STEP,MOVEMENT.walkSpeed,MOVEMENT.flightSpeed,MOVEMENT.metersPerMinute]]){
  if(!v.every(x=>Number.isFinite(x)&&x>0))throw new Error('Invalid dimensions or speed.');
}
for(const q of SHIPMENTS){
  if(!MATERIALS.some(m=>m.family===q.family))throw new Error('Missing material family: '+q.family);
}
if(!HOUSES.length||ORDERS.some(o=>!o.recipient.trim()||!o.address.trim())||new Set(ORDERS.map(o=>o.recipient)).size!==ORDERS.length)
  throw new Error('Every order requires a unique recipient and destination.');
export const production=compilePlan({
  ...MISSION,materials:MATERIALS.map(m=>m.id),shipments:SHIPMENTS,steps:STEPS,
  workers:ELVES.map(w=>({id:w.role,process:w.process,duration:w.duration})),
  orders:ORDERS.map(o=>({id:o.id,destination:o.houseId,product:o.product})),
});
/** Bind the one active village to validated native station vectors at startup.
 * Footprints and work poses share those vectors. A rejected edit rolls back as a unit.
 */
export function bindStations(positions:Map<string,Vec3>):void{
  const changes=STATION_DEFS.map(s=>{
    const p=positions.get(s.id);
    if(!p)throw new Error('Missing station: '+s.id);
    return {target:s.position,old:vector(s.position),next:vector(p)};
  });
  try{
    for(const {target,next} of changes){
      if(next[1]!==0)throw new Error('Station must be on the floor.');
      Object.assign(target,next);
    }
    for(const s of STATION_DEFS){
      if(Math.abs(s.position[0])+s.width/2>ROOM[0]/2||Math.abs(s.position[2])+s.depth/2>ROOM[1]/2||
        fixed.some(o=>o.center!==s.position&&Math.abs(s.position[0]-o.center[0])<(s.width+o.width)/2&&Math.abs(s.position[2]-o.center[2])<(s.depth+o.depth)/2))
        throw new Error('Invalid station footprint: '+s.id);
    }
    for(const w of ELVES)if(!walkable(w.idle,WORKSHOP.id,.2)||!walkable(w.work,WORKSHOP.id,.2))throw new Error('Blocked worker: '+w.role);
    for(const stop of STOPS)if(!walkable(dismount(stop),stop.id))throw new Error('Blocked dismount: '+stop.id);
  }catch(error){for(const {target,old} of changes)Object.assign(target,old);throw error;}
}
export function getStop(id:string):Stop{
  const s=STOPS.find(p=>p.id===id);if(!s)throw new Error('Unknown destination.');return s;
}
export function dismount(stop:Stop):Vec3{return offset(stop.parking,MOVEMENT.dismountOffset);}
export function porch(stop:Stop):Vec3{return offset(stop.position,MOVEMENT.porchOffset);}
export function distance(a:Vec3,b:Vec3):number{return Math.hypot(a[0]-b[0],a[2]-b[2]);}
const fixed:Footprint[]=[
  ...HOUSES.map(h=>({center:h.position,width:HOUSE_SIZE[0]+.35,depth:HOUSE_SIZE[2]+.32})),
  ...TREE_LOCATIONS.map(([x,z])=>({center:[x,0,z] as Vec3,width:1.9,depth:1.9})),
  {center:HOLIDAY_TREE,width:2.1,depth:2.1},...HUB_OBSTACLES,
];
/** Fixed geometry and the currently parked sleigh, shared by navigation and reducer validation. */
export function walkObstacles(location:string):Footprint[]{
  const park=getStop(location).parking;
  return [...fixed,{center:[park[0]+1.1,0,park[2]],width:5.3,depth:1.55}];
}
/** Discrete XZ navigation with conservative clearances, not a physical collision engine. */
export function walkable(p:Vec3,location:string,clearance=.32):boolean{
  if(p.length!==3||p.some(x=>!Number.isFinite(x))||p[1]!==0||Math.abs(p[0])>ROOM[0]/2-1||Math.abs(p[2])>ROOM[1]/2-1)return false;
  return !walkObstacles(location).some(o=>Math.abs(p[0]-o.center[0])<(o.width/2+clearance)&&Math.abs(p[2]-o.center[2])<(o.depth/2+clearance));
}
