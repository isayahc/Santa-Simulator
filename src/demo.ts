import { MISSION, READY, ORDERS } from './scenario.ts';
import { applyAction, count, phase } from './game.ts';
import type { Action, GameState } from './game.ts';

export type DemoTask={
  kind:'prepare'|'load'|'complete'|'restart';
  title:string; detail:string; button:string; actions:Action[];
};
/** The presentation layer plans shortcuts by running the existing reducer on temporary states.
 * It never saves a second simulation, changes inventory directly, or bypasses capacity/time checks.
 */
export function nextDemoTask(before:GameState):DemoTask{
  const done=phase(before);
  if(done==='won')return {kind:'complete',title:'Sleigh loaded!',detail:'All gifts are aboard. Santa can keep exploring the workshop.',button:'Play again',actions:[]};
  const restart=(detail:string):DemoTask=>({kind:'restart',title:'Ready for another mission?',detail,button:'Start again',actions:[]});
  if(done==='lost')return restart('Midnight arrived before all presents were loaded.');
  let state=before;const actions:Action[]=[];
  function add(action:Action):void{
    state=applyAction(state,action).state;actions.push(action);
  }
  try{
    const outstanding=()=>ORDERS.length-count(state,READY)-count(state,MISSION.cargo);
    if(outstanding()>0){
      const amount=outstanding();
      // Simulate every recipe, shipment, and job completion; only elapsed wall-clock time is compressed.
      while(outstanding()>0&&phase(state)==='playing')add({type:'shift'});
      if(outstanding()>0||phase(state)!=='playing')return restart('There is not enough time to complete workshop production. Start a fresh demo.');
      return {kind:'prepare',title:'Ask the elves to prepare the gifts',detail:`The crew will receive materials, assemble and wrap the remaining ${amount} gift${amount===1?'':'s'} in a fast-forwarded shift.`,button:'Prepare gifts',actions};
    }
    // A mission opened from automatic play may already have reserved cargo.
    while(Object.values(state.jobs).some(j=>j?.transfer)&&phase(state)==='playing')add({type:'shift'});
    if(phase(state)==='lost')return restart('There is not enough time for the remaining loads.');
    if(phase(state)!=='won')add({type:'load'});
    return {kind:'load',title:'Load the sleigh',detail:'The elves carry wrapped gifts to the sleigh while you explore.',button:'Load sleigh',actions};
  }catch{
    return restart('The next shortcut cannot be completed within the remaining mission time. Start again or use detailed mode.');
  }
}
