import {applyAction,available,initialState,inventory,phase,validateState} from './game.ts';
import type {Action,GameState,Outcome} from './game.ts';
import {nextDemoTask} from './demo.ts';
import {bindStations,SCENE_ID} from './scenario.ts';
import {importOI,validateNative} from './runtime.ts';

export type Command =
  | {type:'restore';raw:string|null}
  | {type:'oi';document:string}
  | {type:'native';value:unknown}
  | {type:'action';action:Exclude<Action,{type:'tick'|'walk'}>}
  | {type:'clock';period:number;progress:number};

function observe(state:GameState){
  return {state,stock:inventory(state),demo:nextDemoTask(state),
    shift:available(state,{type:'shift'}),load:available(state,{type:'load'})};
}
export type Observation=ReturnType<typeof observe>;
export type Update=Observation & Pick<Outcome,'events'|'message'>;
export type Placement=ReturnType<typeof importOI>;

let current:GameState;
let timer:ReturnType<typeof setTimeout>|undefined;
function stop(){clearTimeout(timer);timer=undefined;}

function advance(action:Action):Update{
  const {state,events,message}=applyAction(current,action);
  const result={...observe(state),events,message};
  current=state;
  return result;
}

// The clock supplies elapsed simulation minutes. Rust owns each job's independent
// remaining time, route, reservations and reassignment, even during other transfers.
function start(period:number,progress:number){
  stop();
  if(!period||phase(current)!=='playing')return;
  let due=performance.now()+period*(1-progress);
  function wake(){
    try{
      const update=advance({type:'tick'});
      postMessage({tick:update});
      if(phase(current)==='playing'){
        due+=period;
        timer=setTimeout(wake,Math.max(0,due-performance.now()));
      }
    }catch(error){stop();postMessage({error:String(error)});}
  }
  timer=setTimeout(wake,period*(1-progress));
}

function handle(command:Command){
  switch(command.type){
    case 'oi':case 'native':{
      const scene=command.type==='oi'?importOI(SCENE_ID,command.document):validateNative(command.value);
      bindStations(new Map(scene.instances.map(i=>[i.id,i.transform.translation_m])));
      return scene;
    }
    case 'restore':{
      stop();
      const next=command.raw===null?initialState():validateState(JSON.parse(command.raw));
      const snapshot=observe(next);
      current=next;
      return snapshot;
    }
    case 'action':return advance(command.action);
    case 'clock':start(command.period,command.progress);return;
  }
}
self.onmessage=({data}:{data:{id:number;command:Command}})=>{
  const {id,command}=data;
  try{postMessage({id,result:handle(command)});}
  catch(error){postMessage({id,error:error instanceof Error?error.message:String(error)});}
};
postMessage({ready:true});
