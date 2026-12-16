import {ELVES,ORDERS,FINAL_STEP,WORKSHOP,MISSION,MOVEMENT,SCHEDULE,STATIONS,STEPS,SLOTS,DISPATCH,PACKING,READY,offset,productionPlan} from './scenario.ts';
import type {Vec3} from './scenario.ts';
import {ELF_CLEARANCE,findRoute,routeLength} from './navigation.ts';
import {compilePlan} from './runtime.ts';

/** The viewport and the route cost table use identical slot centres. */
export function slotPosition(id:string,status:string):Vec3{
  const slot=SLOTS[status];
  const anchor=slot.anchor??STEPS.find(step=>step.active===status)!.station;
  const base=anchor==='vehicle'?WORKSHOP.parking:STATIONS[anchor];
  const n=ORDERS.findIndex(o=>o.id===id);
  const {columns=1,rows=1,spacing=[0,0,0]}=slot;
  const column=slot.columnFirst?Math.floor(n/rows)%columns:n%columns;
  const row=slot.columnFirst?n%rows:Math.floor(n/columns)%rows;
  return offset(offset(base,slot.origin),[column*spacing[0],Math.floor(n/(rows*columns))*spacing[1],row*spacing[2]]);
}

export function handles(from:Vec3,to:Vec3,loading:boolean,lane:number){
  const pickNear=!loading||from[2]>=DISPATCH[2],dropNear=loading||to[2]>=DISPATCH[2];
  const pick:Vec3=[from[0],0,loading?DISPATCH[2]+(pickNear?1:-1):PACKING[2]+.95];
  const drop:Vec3=[to[0],0,loading?WORKSHOP.parking[2]+1.18+lane*(2*ELF_CLEARANCE+.25):DISPATCH[2]+(dropNear?1:-1)];
  return {pick,drop,pickYaw:pickNear?180:0,dropYaw:dropNear?180:0};
}
function stops(id:string,loading:boolean,lane:number){
  return handles(slotPosition(id,loading?READY:FINAL_STEP.active),slotPosition(id,loading?MISSION.cargo:READY),loading,lane);
}
export function anchorPoint(role:string,key?:string):Vec3{
  const lane=ELVES.findIndex(e=>e.role===role);
  if(!key)return ELVES[lane].idle;
  if(key==='work')return ELVES[lane].work;
  return stops(key.slice(key.indexOf(':')+1),key.startsWith('load:'),lane).drop;
}
export const elfRoute=(a:Vec3,b:Vec3)=>findRoute(a,b,WORKSHOP.id,ELF_CLEARANCE);
export const walkMs=(metres:number,speed:number)=>Math.max(400,1500*metres/speed);
export const pickupMs=1100,dropMs=1500;

/** Only geometry is compiled here. Rust selects feasible assignments and counts down jobs. */
function routeCosts(){
  const cache=new Map<string,number>();
  function travel(a:Vec3,b:Vec3){
    const key=a+'>'+b;
    if(!cache.has(key))cache.set(key,Math.ceil(walkMs(routeLength(elfRoute(a,b)),MOVEMENT.elfWalkSpeed)));
    return cache.get(key)!;
  }
  return Object.fromEntries(ELVES.map((worker,lane)=>{
    const origins:Record<string,Vec3>={idle:worker.idle,work:worker.work};
    const dispatch:Record<string,number>={};
    for(const {id} of ORDERS){
      origins['load:'+id]=stops(id,true,lane).drop;
      if(worker.process===FINAL_STEP.id){
        const {pick,drop}=stops(id,false,lane);
        origins['dispatch:'+id]=drop;
        dispatch[id]=travel(worker.work,pick)+travel(pick,drop)+pickupMs+dropMs;
      }
    }
    const bays=Object.fromEntries(ORDERS.map(({id})=>[id,stops(id,true,lane).pick.join(',')]));
    return [worker.role,{minute:SCHEDULE.minute,dispatch,bays,origins:Object.fromEntries(Object.entries(origins).map(([key,p])=>{
      const loads=Object.fromEntries(ORDERS.map(({id})=>{
        const {pick,drop}=stops(id,true,lane),empty=travel(p,pick);
        return [id,[empty,empty+travel(pick,drop)+pickupMs+dropMs]];
      }));
      return [key,{station:key==='work'?0:travel(p,worker.work),loads}];
    }))}];
  }));
}
let compiled:ReturnType<typeof compilePlan>|undefined;
let layout='';
export function production(){
  const next=JSON.stringify(STATIONS);
  if(!compiled||next!==layout){
    compiled=compilePlan({...productionPlan,routes:routeCosts()});
    layout=next;
  }
  return compiled;
}
