import {production,anchorPoint} from './routes.ts';
import { MISSION, PIPELINE, MOVEMENT, STEPS, PRODUCTS, ORDERS, SCENARIO_VERSION, START_MINUTES, WORKSHOP, MATERIALS, ELVES, SHIPMENTS, playerStart, distance, walkable, WALK_STEP } from './scenario.ts';
import { directionFromAngles, normalizeHeading } from './camera.ts';
import { canTraverse } from './navigation.ts';
import type { MaterialCounts, Material, ElfRole, Vec3 } from './scenario.ts';

import type { Command, ProductionState } from './runtime.ts';
export type GiftStatus=string;
type Job=ProductionState['jobs'][string];
// Carried through pose-only copies and transfer previews, omitted from JSON saves.
export const observedStock=Symbol('Rust stock observation');
export type GameState={
  [observedStock]?:MaterialCounts;
  anchors?:Record<string,string>;
  schema:2;scenario:string;revision:number;location:string;minutes:number;player:Vec3;heading:number;
  gifts:Record<string,GiftStatus>;received:string[];jobs:Record<ElfRole,Job>;
  priorities:Record<ElfRole,string>;
};
export type Direction='north'|'south'|'west'|'east';
export type Action={type:'tick'}|{type:'shift'}|{type:'load'}|{type:'walk';direction:Direction;viewHeading?:number}|{type:'priority';role:ElfRole;priority:string;via?:'nearby'};
export type Outcome={state:GameState;message:string;events:string[]};
export function priorityOptions(role:ElfRole):{id:string;label:string}[]{
  const worker=ELVES.find(e=>e.role===role);
  if(!worker)return [];
  if(worker.process==='receive')return [{id:'first',label:'First arrival'},
    ...SHIPMENTS.filter((q,i)=>SHIPMENTS.findIndex(r=>r.family===q.family)===i).map(q=>({id:q.family,label:q.name}))];
  return [{id:'first',label:'First order'},...PRODUCTS
    .filter(x=>ORDERS.some(o=>o.product===x.id)).map(x=>({id:x.id,label:x.name}))];
}
/** Keep the v2 save format at the boundary. The plan has no Santa-specific identifiers. */
function fields({stages,...rest}:ProductionState){
  return {...rest,gifts:stages as GameState['gifts']};
}
function move({anchors,minutes,jobs,gifts,priorities,received}:GameState,command:Command){
  return production().execute({anchors,minutes,jobs,stages:gifts,priorities,received},command);
}
export function initialState():GameState {
  return {schema:2,scenario:SCENARIO_VERSION,revision:0,location:WORKSHOP.id,player:playerStart(),
    heading:MOVEMENT.initialHeading,...fields(production().initial())};
}
export function count(s:GameState,status:GiftStatus):number{return ORDERS.filter(o=>s.gifts[o.id]===status).length;}
export function phase(s:GameState):'playing'|'won'|'lost'{return count(s,MISSION.cargo)===ORDERS.length?'won':s.minutes===0?'lost':'playing';}
export function elapsed(s:GameState):number{return START_MINUTES-s.minutes;}
export function shipmentStatus(s:GameState,id:string):'transit'|'dock'|'receiving'|'stored' {
  const shipment=SHIPMENTS.find(q=>q.id===id);if(!shipment)throw new Error('Unknown shipment.');
  return s.received.includes(id)?'stored':Object.values(s.jobs).some(j=>j?.id===id)?'receiving':elapsed(s)>=shipment.arrival?'dock':'transit';
}
export function inventory(s:GameState):MaterialCounts{return s[observedStock]??move(s,{kind:'inspect'}).stock;}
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
  if(!s.gifts||Object.values(s.gifts).some(stage=>!PIPELINE.includes(stage))||s.schema!==2||s.scenario!==SCENARIO_VERSION||!Number.isSafeInteger(s.revision)||s.revision<0||
     s.location!==WORKSHOP.id||!Array.isArray(s.player)||!walkable(s.player,s.location)||!Number.isFinite(s.heading)||s.heading<0||s.heading>=360)
    throw new Error('Save does not match the supply-chain scenario.');
  return {schema:2,scenario:SCENARIO_VERSION,revision:s.revision,location:s.location,player:[...s.player],heading:s.heading,
    ...fields(move(s,{kind:'inspect'}).state)};
}
function describe(event:{worker:string;id:string;started:boolean;transfer?:string|null}):string{
  const w=ELVES.find(e=>e.role===event.worker)!;
  const order=ORDERS.find(o=>o.id===event.id);
  if(!order)return w.name+(event.started?' started receiving ':' stocked ')+event.id+'.';
  if(event.transfer==='loading')return w.name+(event.started?' is loading ':' loaded ')+order.recipient+"'s gift.";
  const verb=event.started?'started':STEPS.find(step=>step.id===w.process)!.completed;
  return w.name+' '+verb+' '+order.recipient+"'s "+order.name.toLowerCase()+'.';
}
export function nearSleigh(s:GameState):boolean{return distance(s.player,WORKSHOP.parking)<=MOVEMENT.sleighRange;}
export const ELF_TALK_RANGE=MOVEMENT.talkRange;
/** The idle/work pose is shared by the game interaction and OI projection. */
export function elfPosition(s:GameState,role:ElfRole):Vec3{
  const elf=ELVES.find(e=>e.role===role);if(!elf)throw new Error('Unknown elf.');
  const job=s.jobs[role];
  if(job&&!job.transfer)return elf.work;
  return anchorPoint(role,s.anchors?.[role]);
}
type LocateElf=(state:GameState,role:ElfRole)=>Vec3;
export function canTalkToElf(s:GameState,role:ElfRole,locate:LocateElf=elfPosition):boolean{
  return phase(s)==='playing'&&ELVES.some(e=>e.role===role)&&distance(s.player,locate(s,role))<=ELF_TALK_RANGE;
}
export function nearbyElf(s:GameState,locate:LocateElf=elfPosition):ElfRole|undefined{
  return ELVES.filter(e=>canTalkToElf(s,e.role,locate)).sort((a,b)=>distance(s.player,locate(s,a.role))-distance(s.player,locate(s,b.role)))[0]?.role;
}
// The player owns only their pose. Walking never schedules production or spends mission time.
function walkDistance(s:GameState,directions:Iterable<Direction>,meters:number,viewHeading?:number):GameState{
  const keys=new Set(directions);
  const right=Number(keys.has('east'))-Number(keys.has('west'));
  const forward=Number(keys.has('north'))-Number(keys.has('south'));
  if(!meters||(!right&&!forward))return s;
  if(viewHeading!==undefined&&!Number.isFinite(viewHeading))throw new Error('Invalid view heading.');
  const bearing=(viewHeading??180)-Math.atan2(right,forward)*180/Math.PI;
  const [dx,,dz]=directionFromAngles(bearing);
  const coordinate=(n:number)=>Math.round(n*1e10)/1e10;
  const target:Vec3=[coordinate(s.player[0]+dx*meters),0,coordinate(s.player[2]+dz*meters)];
  if(!canTraverse(s.player,target,s.location))return s;
  return {...s,player:target,heading:normalizeHeading(viewHeading??bearing),revision:s.revision+1};
}

/** Integrate held input once per display frame. Discard long stalls rather than jumping ahead. */
export function advanceWalk(s:GameState,directions:Iterable<Direction>,elapsedMs:number,viewHeading?:number):GameState{
  if(!Number.isFinite(elapsedMs)||elapsedMs<=0)return s;
  return walkDistance(s,directions,Math.min(.1,MOVEMENT.walkSpeed*elapsedMs/1000),viewHeading);
}

/** Discrete keyboard or assistive step, using the same collision checks as held input. */
export function stepPlayer(s:GameState,action:Extract<Action,{type:'walk'}>):Outcome{
  const next=walkDistance(s,[action.direction],WALK_STEP,action.viewHeading);
  if(next===s)throw new Error('Path blocked. Walk around the obstacle.');
  return {state:next,events:[],message:'Santa walked through the workshop.'};
}

export function applyAction(before:GameState,action:Action,locate:LocateElf=elfPosition):Outcome{
  const s=validateState(before);
  if(phase(s)!=='playing'&&action.type!=='walk')throw new Error('This mission has ended.');
  const events:string[]=[];let message='';
  function commit(command:Command){
    const result=move(s,command);
    Object.assign(s,fields(result.state));
    events.push(...result.events.map(describe));
    return result.batch;
  }
  switch(action.type){
    case 'tick':commit({kind:'tick'});message='Workshop advanced one minute.';break;
    case 'shift':commit({kind:'shift'});message=`Advanced the workshop by ${before.minutes-s.minutes} minutes.`;break;
    case 'priority':{
      const option=priorityOptions(action.role).find(o=>o.id===action.priority);
      if(!option||!ELVES.some(e=>e.role===action.role))throw new Error('Unknown elf priority.');
      if(action.via!==undefined&&(action.via!=='nearby'||!canTalkToElf(s,action.role,locate)))throw new Error('Walk closer to the elf before assigning a priority.');
      commit({kind:'priority',worker:action.role,priority:option.id});
      message=`${ELVES.find(e=>e.role===action.role)!.name} will prioritize ${option.label.toLowerCase()} on the next available job.`;break;
    }
    case 'walk':return stepPlayer(s,action);
    case 'load':{
      const batch=commit({kind:'load'});
      message=`Loaded ${batch.length} presents onto the sleigh.`;break;
    }
    default:throw new Error('Unknown action.');
  }
  s.revision++;return {state:validateState(s),message,events};
}
export function available(s:GameState,a:Action):boolean{try{applyAction(s,a);return true;}catch{return false;}}
