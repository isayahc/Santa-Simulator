import { MISSION, READY, HOUSES, ORDERS, WORKSHOP } from './scenario.ts';
import { applyAction, count, forHouse, nearPorch, nearSleigh, phase } from './game.ts';
import type { Action, GameState } from './game.ts';

export type DemoTask={
  kind:'prepare'|'load'|'deliver'|'complete'|'restart';
  title:string; detail:string; button:string; actions:Action[]; destination?:string;
};
/** The presentation layer plans shortcuts by running the existing reducer on temporary states.
 * It never saves a second simulation, changes inventory directly, or bypasses capacity/address/time checks.
 */
export function nextDemoTask(before:GameState):DemoTask{
  const done=phase(before);
  if(done==='won')return {kind:'complete',title:'Christmas is saved!',detail:'All gifts reached their fictional recipients.',button:'Play again',actions:[]};
  const restart=(detail:string):DemoTask=>({kind:'restart',title:'Ready for another mission?',detail,button:'Start again',actions:[]});
  if(done==='lost')return restart('Midnight arrived before all presents were delivered.');
  let state=before;const actions:Action[]=[];
  function add(action:Action):void{
    state=applyAction(state,action).state;actions.push(action);
  }
  function board():void{if(!nearSleigh(state))add({type:'demo-board'});}
  function travel(destination:string):void{if(state.location!==destination){board();add({type:'fly',destination});}}
  try{
    const cargo=count(state,MISSION.cargo);
    if(cargo){
      // Existing priority choices may produce a mixed set of cargo. Always target an actually loaded address.
      const here=HOUSES.find(h=>h.id===state.location&&forHouse(state,h.id,MISSION.cargo)>0);
      const house=here??HOUSES.find(h=>forHouse(state,h.id,MISSION.cargo)>0);
      if(!house)throw new Error('No loaded destination.');
      const amount=forHouse(state,house.id,MISSION.cargo);
      travel(house.id);
      if(!nearPorch(state))add({type:'demo-board'});
      add({type:'deliver'});
      return {kind:'deliver',title:`Deliver to ${house.name}`,detail:`${amount} addressed gift${amount===1?'':'s'} · ${house.address}. Travel and doorstep handoff are scripted.`,button:`Deliver ${amount} gift${amount===1?'':'s'}`,actions,destination:house.id};
    }
    const outstanding=()=>ORDERS.length-count(state,MISSION.goal)-count(state,READY)-count(state,MISSION.cargo);
    if(outstanding()>0){
      const amount=outstanding();
      // Simulate every recipe, shipment, and job completion; only elapsed wall-clock time is compressed.
      while(outstanding()>0&&phase(state)==='playing')add({type:'shift'});
      if(outstanding()>0||phase(state)!=='playing')return restart('There is not enough time to complete workshop production. Start a fresh demo.');
      return {kind:'prepare',title:'Ask the elves to prepare the gifts',detail:`The crew will receive materials, assemble and wrap the remaining ${amount} gift${amount===1?'':'s'} in a fast-forwarded shift.`,button:'Prepare gifts',actions};
    }
    const atHub=state.location===WORKSHOP.id;
    travel(WORKSHOP.id);add({type:'load',by:'elves'});
    return {kind:'load',title:atHub?'Load the sleigh':'Return for the remaining gifts',detail:atHub?'The crew will transfer ready, addressed gifts into the sleigh.':'Santa takes a scripted return flight, then the crew reloads the sleigh.',button:atHub?'Load sleigh':'Return & reload',actions};
  }catch{
    return restart('The next shortcut cannot be completed within the remaining mission time. Start again or use detailed mode.');
  }
}
