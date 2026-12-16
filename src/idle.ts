import { READY, SCHEDULE, MISSION, ORDERS } from './scenario.ts';
import { count, phase } from './game.ts';
import type { Action, GameState } from './game.ts';

export type IdleSpeed=1|2|4;
type Task={action:Extract<Action,{type:'tick'}>;title:string;detail:string;delayMs:number};
export type IdleStep=Task|{action:null;title:string;detail:string;delayMs:0};
export function preparedCount(state:GameState):number{
  return count(state,READY)+count(state,MISSION.cargo);
}

/** Crew actions depend on the queue, available materials, and the physical sleigh at the hub. */
export function workshopStep(state:GameState):Task|undefined{
  if(phase(state)!=='playing')return;
  return {action:{type:'tick'},title:'Elves at work',
    detail:'Elves receive, assemble, wrap and load gifts as inputs become available.',delayMs:SCHEDULE.minute};
}

export function nextIdleStep(state:GameState):IdleStep{
  if(phase(state)==='won')return {action:null,title:'Sleigh loaded!',detail:'All gifts are aboard. Santa can keep exploring the workshop.',delayMs:0};
  const crew=workshopStep(state);
  if(crew)return crew;
  return {action:null,title:'Ready for another mission?',detail:'Midnight is too close to finish the next operation. Start a new mission to try again.',delayMs:0};
}
export function idleDelay(step:IdleStep,speed:IdleSpeed):number{return step.action?Math.round(step.delayMs/speed):0;}
