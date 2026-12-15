import { CAPACITY, getStop, HOUSES, ORDERS, SCENARIO_VERSION, START_MINUTES, STOPS, WORKSHOP, MATERIALS, ELVES, SHIPMENTS, RECIPES, PACK_RECIPE, emptyMaterials, dismount, porch, distance, walkable, WALK_STEP } from './scenario.ts';
import { directionFromAngles, normalizeHeading } from './camera.ts';
import { canTraverse } from './navigation.ts';
import type { MaterialCounts, Material, ElfRole, Vec3 } from './scenario.ts';

export type GiftStatus='unmade'|'making'|'made'|'packing'|'warehouse'|'sleigh'|'delivered';
type Job={id:string;remaining:number};
export type GameState={
  schema:2;scenario:string;revision:number;location:string;minutes:number;player:Vec3;heading:number;
  gifts:Record<string,GiftStatus>;received:string[];jobs:Record<ElfRole,Job|null>;
  priorities:Record<ElfRole,string>;
};
export type Direction='north'|'south'|'west'|'east';
export type Action={type:'shift'}|{type:'load';by?:'elves'}|{type:'fly';destination:string}|{type:'deliver'}|{type:'walk';direction:Direction;viewHeading?:number}|{type:'priority';role:ElfRole;priority:string;via?:'nearby'}|{type:'demo-board'};
export type Outcome={state:GameState;message:string;events:string[]};
const statuses:GiftStatus[]=['unmade','making','made','packing','warehouse','sleigh','delivered'];
export const priorityOptions=(role:ElfRole):{id:string;label:string}[]=>role==='receiver'
  ?[{id:'first',label:'First arrival'},{id:'wood',label:'Timber & paint'},{id:'soft',label:'Fabric & stuffing'},{id:'pack',label:'Packing supplies'}]
  :[{id:'first',label:'First order'},{id:'toy',label:'Wooden toys'},{id:'teddy',label:'Teddy bears'},...HOUSES.map(h=>({id:h.id,label:h.name}))];
export function initialState():GameState {
  return {schema:2,scenario:SCENARIO_VERSION,revision:0,location:WORKSHOP.id,minutes:START_MINUTES,player:dismount(WORKSHOP),heading:270,
    gifts:Object.fromEntries(ORDERS.map(o=>[o.id,'unmade'])),received:[],jobs:{receiver:null,maker:null,packer:null},priorities:{receiver:'first',maker:'first',packer:'first'}};
}
export function count(s:GameState,status:GiftStatus):number{return ORDERS.filter(o=>s.gifts[o.id]===status).length;}
export function forHouse(s:GameState,id:string,status:GiftStatus):number{return ORDERS.filter(o=>o.houseId===id&&s.gifts[o.id]===status).length;}
export function phase(s:GameState):'playing'|'won'|'lost'{return count(s,'delivered')===ORDERS.length?'won':s.minutes===0?'lost':'playing';}
export function completedHouses(s:GameState):number{return HOUSES.filter(h=>forHouse(s,h.id,'delivered')===ORDERS.filter(o=>o.houseId===h.id).length).length;}
export function travelCost(from:string,to:string):number{return Math.ceil(distance(getStop(from).parking,getStop(to).parking)/3)+2;}
export function elapsed(s:GameState):number{return START_MINUTES-s.minutes;}
export function shipmentStatus(s:GameState,id:string):'transit'|'dock'|'receiving'|'stored' {
  const shipment=SHIPMENTS.find(q=>q.id===id);if(!shipment)throw new Error('Unknown shipment.');
  return s.received.includes(id)?'stored':s.jobs.receiver?.id===id?'receiving':elapsed(s)>=shipment.arrival?'dock':'transit';
}
function add(into:MaterialCounts,delta:Partial<MaterialCounts>,sign=1):void {
  for(const m of MATERIALS)into[m.id]+=sign*(delta[m.id]??0);
}
/** Material ledger is derived from unique, finite shipments and stage reservations.
 * No redundant stock counter can drift away from the production/packing ledger.
 */
export function inventory(s:GameState):MaterialCounts {
  const stock=emptyMaterials();
  for(const shipment of SHIPMENTS)if(s.received.includes(shipment.id))add(stock,shipment.contents);
  for(const o of ORDERS){
    const status=s.gifts[o.id];
    if(status!=='unmade')add(stock,RECIPES[o.product],-1);
    if(status==='packing'||status==='warehouse'||status==='sleigh'||status==='delivered')add(stock,PACK_RECIPE,-1);
  }
  return stock;
}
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
function enough(s:GameState,recipe:Partial<MaterialCounts>):boolean {
  const stock=inventory(s);return MATERIALS.every(m=>stock[m.id]>=(recipe[m.id]??0));
}
/** Deterministic and stable fallback when no order of the preferred category is currently feasible. */
function chooseOrder(s:GameState,role:'maker'|'packer'){
  const ready=ORDERS.filter(o=>s.gifts[o.id]===(role==='maker'?'unmade':'made')&&enough(s,role==='maker'?RECIPES[o.product]:PACK_RECIPE));
  const priority=s.priorities[role];return ready.find(o=>o.product===priority||o.houseId===priority)??ready[0];
}
/** Only workshop shifts advance jobs. Travel and loading spend their own mission budget. */
function workshopMinute(s:GameState,events:string[]):void{
  s.minutes--;
  // A job's inputs are allocated on start; output becomes available only on completion.
  for(const elf of ELVES){
    const job=s.jobs[elf.role];
    if(!job)continue;
    job.remaining--;
    if(job.remaining===0){
      if(elf.role==='receiver'){s.received.push(job.id);events.push(`${elf.name} stocked ${job.id}.`);}
      else{
        s.gifts[job.id]=elf.role==='maker'?'made':'warehouse';
        const o=ORDERS.find(o=>o.id===job.id)!;
        events.push(`${elf.name} ${elf.role==='maker'?'assembled':'wrapped and labelled'} ${o.recipient}'s ${o.name.toLowerCase()}.`);
      }
      s.jobs[elf.role]=null;
    }
  }
  if(s.minutes===0)return;
  for(const elf of ELVES){
    if(s.jobs[elf.role])continue;
    if(elf.role==='receiver'){
      const dock=SHIPMENTS.filter(q=>shipmentStatus(s,q.id)==='dock');
      const selected=dock.find(q=>q.family===s.priorities.receiver)??dock[0];
      if(selected){s.jobs.receiver={id:selected.id,remaining:elf.duration};events.push(`${elf.name} started receiving ${selected.id}.`);}
    }else{
      const role=elf.role, order=chooseOrder(s,role);
      if(order){
        s.gifts[order.id]=role==='maker'?'making':'packing';
        s.jobs[role]={id:order.id,remaining:elf.duration};
        events.push(`${elf.name} started ${order.recipient}'s ${role==='maker'?order.name.toLowerCase():'gift label & wrapping'}.`);
      }
    }
  }
}
/** Validate one save: unique shipment receipts, bounded live jobs and nonnegative material ledger. */
export function validateState(value:unknown):GameState{
  if(!value||typeof value!=='object')throw new Error('Invalid save.');
  const s=value as GameState;
  if(s.schema!==2||s.scenario!==SCENARIO_VERSION||!Number.isSafeInteger(s.revision)||s.revision<0||!Number.isInteger(s.minutes)||s.minutes<0||s.minutes>START_MINUTES||
     !STOPS.some(x=>x.id===s.location)||!Array.isArray(s.player)||!walkable(s.player,s.location)||!Number.isFinite(s.heading)||s.heading<0||s.heading>=360||
     !s.gifts||typeof s.gifts!=='object'||Object.keys(s.gifts).length!==ORDERS.length||!ORDERS.every(o=>statuses.includes(s.gifts[o.id]))||
     !Array.isArray(s.received)||new Set(s.received).size!==s.received.length||!s.received.every(id=>SHIPMENTS.some(q=>q.id===id&&q.arrival<=elapsed(s)))||
     !s.jobs||!s.priorities||Object.keys(s.jobs).length!==ELVES.length||Object.keys(s.priorities).length!==ELVES.length||
     count(s,'sleigh')>CAPACITY)throw new Error('Save does not match the supply-chain scenario.');
  for(const elf of ELVES){
    if(!priorityOptions(elf.role).some(o=>o.id===s.priorities[elf.role]))throw new Error('Invalid elf priority.');
    const job=s.jobs[elf.role];
    if(job!==null&&(!job||typeof job.id!=='string'||!Number.isInteger(job.remaining)||job.remaining<1||job.remaining>elf.duration))throw new Error('Invalid elf job.');
    if(elf.role==='receiver'&&job&&(!SHIPMENTS.some(q=>q.id===job.id&&q.arrival<=elapsed(s))||s.received.includes(job.id)))throw new Error('Invalid receipt job.');
    if(elf.role!=='receiver'){
      const stage=elf.role==='maker'?'making':'packing';
      if(count(s,stage)!==(job?1:0)||job&&s.gifts[job.id]!==stage)throw new Error('Gift work-in-process and job disagree.');
    }
  }
  if(MATERIALS.some(m=>inventory(s)[m.id]<0))throw new Error('Save spends unreceived raw materials.');
  return {schema:2,scenario:SCENARIO_VERSION,revision:s.revision,location:s.location,minutes:s.minutes,player:[...s.player],heading:s.heading,
    gifts:{...s.gifts},received:[...s.received],jobs:{receiver:s.jobs.receiver?{...s.jobs.receiver}:null,maker:s.jobs.maker?{...s.jobs.maker}:null,packer:s.jobs.packer?{...s.jobs.packer}:null},priorities:{...s.priorities}};
}
export function nearSleigh(s:GameState):boolean{return distance(s.player,getStop(s.location).parking)<=3.4;}
export function nearPorch(s:GameState):boolean{return s.location!==WORKSHOP.id&&distance(s.player,porch(getStop(s.location)))<=5.0;}
export const ELF_TALK_RANGE=2.1;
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
  const events:string[]=[];let cost=0,message='';
  switch(action.type){
    case 'shift':cost=Math.min(5,s.minutes);message=`Advanced the workshop by ${cost} minutes.`;break;
    case 'priority':{
      const option=priorityOptions(action.role).find(o=>o.id===action.priority);
      if(!option||!ELVES.some(e=>e.role===action.role))throw new Error('Unknown elf priority.');
      if(action.via!==undefined&&(action.via!=='nearby'||!canTalkToElf(s,action.role)))throw new Error('Walk closer to the elf before assigning a priority.');
      s.priorities[action.role]=option.id;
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
      const batch=ORDERS.filter(o=>s.gifts[o.id]==='warehouse').slice(0,CAPACITY-count(s,'sleigh'));
      if(!batch.length)throw new Error('No wrapped presents available or no cargo space.');
      batch.forEach(o=>s.gifts[o.id]='sleigh');cost=2;message=`Dispatched ${batch.length} addressed presents to the sleigh.`;break;
    }
    case 'fly':{
      const stop=getStop(action.destination);
      if(stop.id===s.location)throw new Error('Already at that destination.');
      if(!nearSleigh(s))throw new Error('Walk back to the parked sleigh first.');
      if(atBase&&!count(s,'sleigh'))throw new Error('Load some presents before departing.');
      cost=travelCost(s.location,stop.id);s.location=stop.id;s.player=dismount(stop);const facing=stop.id===WORKSHOP.id?WORKSHOP.position:porch(stop);s.heading=normalizeHeading(Math.atan2(facing[0]-s.player[0],facing[2]-s.player[2])*180/Math.PI);
      message=`Arrived at ${stop.name} after ${cost} minutes of flight.`;break;
    }
    case 'deliver':{
      if(!nearPorch(s))throw new Error('Walk near the porch at the sleigh’s current destination.');
      const batch=ORDERS.filter(o=>o.houseId===s.location&&s.gifts[o.id]==='sleigh');
      if(!batch.length)throw new Error('No undelivered presents for this address are on board.');
      batch.forEach(o=>s.gifts[o.id]='delivered');cost=3;
      message=`Delivered to ${batch.map(o=>o.recipient).join(' & ')} at ${getStop(s.location).address}.`;break;
    }
    default:throw new Error('Unknown action.');
  }
  if(cost>before.minutes)throw new Error('Not enough time before midnight.');
  if(action.type==='shift'){
    for(let i=0;i<cost;i++)workshopMinute(s,events);
  }else s.minutes-=cost;
  s.revision++;return {state:validateState(s),message,events};
}
export function available(s:GameState,a:Action):boolean{try{applyAction(s,a);return true;}catch{return false;}}
