import { available, count, nearSleigh, phase } from './game.ts';
import type { Action, GameState } from './game.ts';
import { nextDemoTask } from './demo.ts';
import { CAPACITY, getStop, ORDERS, WORKSHOP } from './scenario.ts';

export type IdleSpeed=1|2|4;
export type IdleStep={action:Action;title:string;detail:string;delayMs:number}|{action:null;title:string;detail:string;delayMs:0};
export function preparedCount(state:GameState):number{
  return count(state,'warehouse')+count(state,'sleigh')+count(state,'delivered');
}
/** One autonomous, validated mission command at a time. No clock, inventory or save exists here. */
export function nextIdleStep(state:GameState,exploring=false):IdleStep{
  const status=phase(state);
  if(status==='won')return {action:null,title:'Christmas is saved!',detail:'All ten gifts reached their fictional recipients.',delayMs:0};
  const stopped:IdleStep={action:null,title:'Ready for another mission?',detail:'Midnight is too close to finish the next operation. Start a new mission to try again.',delayMs:0};
  if(status==='lost')return stopped;
  const cargo=count(state,'sleigh'),stock=count(state,'warehouse'),pending=ORDERS.length-preparedCount(state);
  let action:Action|undefined;
  if(exploring){
    // Free exploration holds Santa's delivery commands, not the workshop's production.
    if(state.location===WORKSHOP.id&&nearSleigh(state)&&cargo<CAPACITY&&stock>=CAPACITY-cargo)action={type:'load'};
    else if(pending>0&&available(state,{type:'shift'}))action={type:'shift'};
    else if(state.location===WORKSHOP.id&&nearSleigh(state)&&cargo<CAPACITY&&stock>0)action={type:'load'};
    else return {action:null,title:'Explore Snowbell Village',detail:'The workshop is ready. Resume deliveries whenever you want Santa to travel again.',delayMs:0};
  }else if(cargo>0)action=nextDemoTask(state).actions[0];
  // Dispatch a full load as soon as possible; the reducer continues workshop jobs during flight.
  else if(stock>=CAPACITY||(pending===0&&stock>0)){
    action=!nearSleigh(state)?{type:'demo-board'}:state.location!==WORKSHOP.id?{type:'fly',destination:WORKSHOP.id}:{type:'load'};
  }else if(pending>0)action={type:'shift'};
  if(!action||!available(state,action))return stopped;
  switch(action.type){
    case 'shift':return {action,title:'Elves are making gifts',detail:'Materials arrive, toys are assembled and gifts are wrapped automatically.',delayMs:2800};
    case 'load':return {action,title:'Loading the sleigh',detail:'The elves collect ready gifts and fill the sleigh automatically.',delayMs:1800};
    case 'fly':return {action,title:action.destination===WORKSHOP.id?'Returning to the supply hub':`Flying to ${getStop(action.destination).name}`,detail:'Santa flies to the next stop automatically.',delayMs:2200};
    case 'deliver':return {action,title:`Delivering to ${getStop(state.location).name}`,detail:'Santa hands off the addressed gifts and selects the next destination.',delayMs:1800};
    case 'demo-board':return {action,title:'Returning to the sleigh',detail:'Santa boards automatically for the next operation.',delayMs:1100};
    default:return stopped;
  }
}
/** Speed changes real-time presentation pacing, never recipe duration or simulated mission time. */
export function idleDelay(step:IdleStep,speed:IdleSpeed):number{return step.action?Math.round(step.delayMs/speed):0;}
