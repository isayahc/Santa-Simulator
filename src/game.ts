import { MISSION, MOVEMENT, STEPS, PRODUCTS, production, getStop, HOUSES, ORDERS, SCENARIO_VERSION, START_MINUTES, STOPS, WORKSHOP, MATERIALS, ELVES, SHIPMENTS, dismount, porch, distance, walkable, WALK_STEP } from './scenario.ts';
import { directionFromAngles, normalizeHeading } from './camera.ts';
import { canTraverse } from './navigation.ts';
import type { MaterialCounts, Material, ElfRole, Vec3 } from './scenario.ts';

import type { Command, ProductionState } from './runtime.ts';
export type GiftStatus=string;
type Job={id:string;remaining:number};
export type GameState={
  schema:2;scenario:string;revision:number;location:string;minutes:number;player:Vec3;heading:number;
  gifts:Record<string,GiftStatus>;received:string[];jobs:Record<ElfRole,Job|null>;
  priorities:Record<ElfRole,string>;
};
export type Direction='north'|'south'|'west'|'east';
export type Action={type:'shift'}|{type:'load';by?:'elves'}|{type:'fly';destination:string}|{type:'deliver'}|{type:'walk';direction:Direction;viewHeading?:number}|{type:'priority';role:ElfRole;priority:string;via?:'nearby'}|{type:'demo-board'};
export type Outcome={state:GameState;message:string;events:string[]};
export function priorityOptions(role:ElfRole):{id:string;label:string}[]{
  const worker=ELVES.find(e=>e.role===role);
  if(!worker)return [];
  if(worker.process==='receive')return [{id:'first',label:'First arrival'},
    ...SHIPMENTS.filter((q,i)=>SHIPMENTS.findIndex(r=>r.family===q.family)===i).map(q=>({id:q.family,label:q.name}))];
  return [{id:'first',label:'First order'},...[...PRODUCTS,...HOUSES]
    .filter(x=>ORDERS.some(o=>o.product===x.id||o.houseId===x.id)).map(x=>({id:x.id,label:x.name}))];
}
/** Keep the v2 save format at the boundary. The plan has no Santa-specific identifiers. */
function fields({stages,...rest}:ProductionState){
  return {...rest,gifts:stages as GameState['gifts']};
}
function move({minutes,jobs,gifts,priorities,received}:GameState,command:Command){
  return production.execute({minutes,jobs,stages:gifts,priorities,received},command);
}
export function initialState():GameState {
  return {schema:2,scenario:SCENARIO_VERSION,revision:0,location:WORKSHOP.id,player:dismount(WORKSHOP),
    heading:MOVEMENT.initialHeading,...fields(production.initial())};
}
export function count(s:GameState,status:GiftStatus):number{return ORDERS.filter(o=>s.gifts[o.id]===status).length;}
export function forHouse(s:GameState,id:string,status:GiftStatus):number{return ORDERS.filter(o=>o.houseId===id&&s.gifts[o.id]===status).length;}
export function phase(s:GameState):'playing'|'won'|'lost'{return count(s,MISSION.goal)===ORDERS.length?'won':s.minutes===0?'lost':'playing';}
export function completedHouses(s:GameState):number{return HOUSES.filter(h=>forHouse(s,h.id,MISSION.goal)===ORDERS.filter(o=>o.houseId===h.id).length).length;}
export function travelCost(from:string,to:string):number{return Math.ceil(distance(getStop(from).parking,getStop(to).parking)/MOVEMENT.metersPerMinute)+MOVEMENT.flightBase;}
export function elapsed(s:GameState):number{return START_MINUTES-s.minutes;}
export function shipmentStatus(s:GameState,id:string):'transit'|'dock'|'receiving'|'stored' {
  const shipment=SHIPMENTS.find(q=>q.id===id);if(!shipment)throw new Error('Unknown shipment.');
  return s.received.includes(id)?'stored':Object.values(s.jobs).some(j=>j?.id===id)?'receiving':elapsed(s)>=shipment.arrival?'dock':'transit';
}
export function inventory(s:GameState):MaterialCounts{return move(s,{kind:'inspect'}).stock;}
export function materialLedger(s:GameState):{id:Material;transit:number;dock:number;receiving:number;stock:number;allocated:number;total:number}[]{
  const stock=inventory(s);
  return MATERIALS.map(m=>{
    const q={id:m.id,transit:0,dock:0,receiving:0,stock:stock[m.id],allocated:0,total:0};
    for(const shipment of SHIPMENTS){
      const n=shipment.contents[m.id]??0;q.total+=n;
      const status=shipmentStatus(s,shipment.id);
      if(status!=='stored')q[status]+=n;
    }
    q.allocated=q.total-q.transit-q.dock-q.receiving-q.stock;
    return q;
  });
}
/** Rust validates production, receipts, reservations and capacity. Check player fields here. */
export function validateState(value:unknown):GameState{
  if(!value||typeof value!=='object')throw new Error('Invalid save.');
  const s=value as GameState;
  if(s.schema!==2||s.scenario!==SCENARIO_VERSION||!Number.isSafeInteger(s.revision)||s.revision<0||
     !STOPS.some(x=>x.id===s.location)||!Array.isArray(s.player)||!walkable(s.player,s.location)||!Number.isFinite(s.heading)||s.heading<0||s.heading>=360)
    throw new Error('Save does not match the supply-chain scenario.');
  return {schema:2,scenario:SCENARIO_VERSION,revision:s.revision,location:s.location,player:[...s.player],heading:s.heading,
    ...fields(move(s,{kind:'inspect'}).state)};
}
function describe(event:{worker:string;id:string;started:boolean}):string{
  const w=ELVES.find(e=>e.role===event.worker)!;
  const order=ORDERS.find(o=>o.id===event.id);
  if(!order)return w.name+(event.started?' started receiving ':' stocked ')+event.id+'.';
  const verb=event.started?'started':STEPS.find(step=>step.id===w.process)!.completed;
  return w.name+' '+verb+' '+order.recipient+"'s "+order.name.toLowerCase()+'.';
}
export function nearSleigh(s:GameState):boolean{return distance(s.player,getStop(s.location).parking)<=MOVEMENT.boardRange;}
export function nearPorch(s:GameState):boolean{return s.location!==WORKSHOP.id&&distance(s.player,porch(getStop(s.location)))<=MOVEMENT.porchRange;}
export const ELF_TALK_RANGE=MOVEMENT.talkRange;
/** The idle/work pose is shared by the game interaction and OI projection. */
export function elfPosition(s:GameState,role:ElfRole):Vec3{
  const elf=ELVES.find(e=>e.role===role);if(!elf)throw new Error('Unknown elf.');
  return s.jobs[role]?elf.work:elf.idle;
}
export function canTalkToElf(s:GameState,role:ElfRole):boolean{
  return phase(s)==='playing'&&ELVES.some(e=>e.role===role)&&distance(s.player,elfPosition(s,role))<=ELF_TALK_RANGE;
}
export function nearbyElf(s:GameState):ElfRole|undefined{
  return ELVES.filter(e=>canTalkToElf(s,e.role)).sort((a,b)=>distance(s.player,elfPosition(s,a.role))-distance(s.player,elfPosition(s,b.role)))[0]?.role;
}
export function applyAction(before:GameState,action:Action):Outcome{
  const s=validateState(before);
  if(phase(s)!=='playing'&&action.type!=='walk')throw new Error('This mission has ended.');
  const atBase=s.location===WORKSHOP.id;
  const events:string[]=[];let message='';
  function commit(command:Command){
    const result=move(s,command);
    Object.assign(s,fields(result.state));
    events.push(...result.events.map(describe));
    return result.batch;
  }
  switch(action.type){
    case 'shift':commit({kind:'shift'});message=`Advanced the workshop by ${before.minutes-s.minutes} minutes.`;break;
    case 'priority':{
      const option=priorityOptions(action.role).find(o=>o.id===action.priority);
      if(!option||!ELVES.some(e=>e.role===action.role))throw new Error('Unknown elf priority.');
      if(action.via!==undefined&&(action.via!=='nearby'||!canTalkToElf(s,action.role)))throw new Error('Walk closer to the elf before assigning a priority.');
      commit({kind:'priority',worker:action.role,priority:option.id});
      message=`${ELVES.find(e=>e.role===action.role)!.name} will prioritize ${option.label.toLowerCase()} on the next available job.`;break;
    }
    case 'walk':{
      const dirs={north:[0,-1,180],south:[0,1,0],west:[-1,0,270],east:[1,0,90]} as const;
      const d=dirs[action.direction];if(!d)throw new Error('Unknown walking direction.');
      let dx:number=d[0],dz:number=d[1],heading:number=d[2];
      // In character views, the same four inputs mean forward/back/strafe relative to the camera.
      if(action.viewHeading!==undefined){
        if(!Number.isFinite(action.viewHeading))throw new Error('Invalid view heading.');
        heading=normalizeHeading(action.viewHeading);
        const offset={north:0,south:180,west:90,east:-90}[action.direction];
        const vector=directionFromAngles(heading+offset);dx=vector[0];dz=vector[2];
      }
      const target:Vec3=[Math.round((s.player[0]+dx*WALK_STEP)*100)/100,0,Math.round((s.player[2]+dz*WALK_STEP)*100)/100];
      // The complete swept step must stay outside the same obstacles used by route planning.
      if(!canTraverse(s.player,target,s.location))throw new Error('Path blocked. Walk around the obstacle.');
      s.player=target;s.heading=heading;message='Santa walked through the village.';break;
    }
    case 'demo-board':{
      // Explicit demo-only shortcut: skip the walk back to the fixed, validated dismount point.
      // No cargo, time, production, or delivery state is created or modified here.
      const stop=getStop(s.location);s.player=dismount(stop);
      const facing=stop.id===WORKSHOP.id?WORKSHOP.position:porch(stop);
      s.heading=normalizeHeading(Math.atan2(facing[0]-s.player[0],facing[2]-s.player[2])*180/Math.PI);
      message='Demo shortcut: returned to the parked sleigh.';break;
    }
    case 'load':{
      if(!atBase||(action.by!=='elves'&&!nearSleigh(s)))throw new Error('Return to the parked sleigh at the hub to load.');
      const batch=commit({kind:'load'});
      message=`Dispatched ${batch.length} addressed presents to the sleigh.`;break;
    }
    case 'fly':{
      const stop=getStop(action.destination);
      if(stop.id===s.location)throw new Error('Already at that destination.');
      if(!nearSleigh(s))throw new Error('Walk back to the parked sleigh first.');
      if(atBase&&!count(s,MISSION.cargo))throw new Error('Load some presents before departing.');
      const cost=travelCost(s.location,stop.id);commit({kind:'travel',cost});s.location=stop.id;s.player=dismount(stop);const facing=stop.id===WORKSHOP.id?WORKSHOP.position:porch(stop);s.heading=normalizeHeading(Math.atan2(facing[0]-s.player[0],facing[2]-s.player[2])*180/Math.PI);
      message=`Arrived at ${stop.name} after ${cost} minutes of flight.`;break;
    }
    case 'deliver':{
      if(!nearPorch(s))throw new Error('Walk near the porch at the sleigh’s current destination.');
      const ids=commit({kind:'deliver',destination:s.location});
      const batch=ORDERS.filter(o=>ids.includes(o.id));
      message=`Delivered to ${batch.map(o=>o.recipient).join(' & ')} at ${getStop(s.location).address}.`;break;
    }
    default:throw new Error('Unknown action.');
  }
  s.revision++;return {state:validateState(s),message,events};
}
export function available(s:GameState,a:Action):boolean{try{applyAction(s,a);return true;}catch{return false;}}
