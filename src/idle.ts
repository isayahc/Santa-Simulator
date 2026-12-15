import { READY, SCHEDULE, MISSION, CAPACITY, getStop, ORDERS, WORKSHOP } from './scenario.ts';
import { available, count, nearSleigh, phase } from './game.ts';
import type { Action, GameState } from './game.ts';
import { nextDemoTask } from './demo.ts';

export type IdleSpeed=1|2|4;
export type Lane='workshop'|'delivery';
type Task={action:Action;title:string;detail:string;delayMs:number};
export type IdleStep=Task|{action:null;title:string;detail:string;delayMs:0};
export function preparedCount(state:GameState):number{
  return count(state,READY)+count(state,MISSION.cargo)+count(state,MISSION.goal);
}

/** Crew actions depend on the queue, available materials, and the physical sleigh at the hub. */
export function workshopStep(state:GameState,sleighInTransit=false):Task|undefined{
  if(phase(state)!=='playing')return;
  const space=CAPACITY-count(state,MISSION.cargo),stock=count(state,READY);
  const pending=preparedCount(state)<ORDERS.length;
  if(!sleighInTransit&&state.location===WORKSHOP.id&&space>0&&stock>0&&(stock>=space||!pending)){
    const action={type:'load',by:'elves'} as const;
    if(available(state,action))return {action,title:'Elves are loading the sleigh',detail:'The crew takes wrapped gifts to the parked sleigh.',delayMs:SCHEDULE.load};
  }
  if(pending&&state.minutes>=MISSION.shift&&available(state,{type:'shift'})){
    return {action:{type:'shift'},title:'Elves are making gifts',detail:'The crew receives materials, assembles toys and wraps orders.',delayMs:SCHEDULE.shift};
  }
}

/** Flight and handoff decisions only. A loading crew retains the sleigh until the last box is placed. */
export function deliveryStep(state:GameState):Task|undefined{
  if(phase(state)!=='playing')return;
  let action:Action|undefined;
  if(count(state,MISSION.cargo))action=nextDemoTask(state).actions[0];
  else if(state.location!==WORKSHOP.id)action=nearSleigh(state)?{type:'fly',destination:WORKSHOP.id}:{type:'demo-board'};
  if(!action||!available(state,action))return;
  switch(action.type){
    case 'fly':return {action,title:action.destination===WORKSHOP.id?'Returning to the supply hub':`Flying to ${getStop(action.destination).name}`,detail:'Santa flies to the next stop automatically.',delayMs:SCHEDULE.fly};
    case 'deliver':return {action,title:`Delivering to ${getStop(state.location).name}`,detail:'Santa hands off the addressed gifts and selects the next destination.',delayMs:SCHEDULE.deliver};
    case 'demo-board':return {action,title:'Returning to the sleigh',detail:'Santa boards automatically for the next operation.',delayMs:SCHEDULE.board};
  }
}

/** Summary for the dashboard and sequential mission previews. Runtime scheduling uses both lanes. */
export function nextIdleStep(state:GameState,exploring=false):IdleStep{
  if(phase(state)==='won')return {action:null,title:'Christmas is saved!',detail:'All gifts reached their fictional recipients.',delayMs:0};
  const crew=workshopStep(state);
  const trip=deliveryStep(state);
  if(crew?.action.type==='load')return crew;
  if(!exploring&&trip)return trip;
  if(crew)return crew;
  if(exploring&&trip)return {action:null,title:'Explore Snowbell Village',detail:'Resume deliveries whenever you want Santa to travel again.',delayMs:0};
  return {action:null,title:'Ready for another mission?',detail:'Midnight is too close to finish the next operation. Start a new mission to try again.',delayMs:0};
}
export function idleDelay(step:IdleStep,speed:IdleSpeed):number{return step.action?Math.round(step.delayMs/speed):0;}
