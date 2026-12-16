import type {Command,Observation,Placement,Update} from './workshop.worker.ts';

/** FIFO requests and unsolicited time advances share a single worker and mission. */
export function connectWorkshop(onTick:(update:Update)=>void,onFailure:(error:Error)=>void){
  const worker=new Worker(new URL('./workshop.worker.ts',import.meta.url),{type:'module',name:'workshop'});
  let serial=0,failure:Error|undefined;
  // Module evaluation awaits WASM. A request sent before onmessage is installed can be lost.
  const startup=setTimeout(()=>fail(new Error('Workshop startup timed out.')),30000);
  const queue:unknown[]=[];
  let ready=false;
  const pending=new Map<number,{resolve:(value:unknown)=>void;reject:(error:Error)=>void}>();
  function fail(error:Error){
    if(failure)return;
    clearTimeout(startup);failure=error;
    worker.terminate();
    for(const request of pending.values())request.reject(error);
    pending.clear();
    onFailure(error);
  }
  worker.onerror=e=>fail(new Error(e.message||'Workshop worker failed to start.'));
  worker.onmessageerror=()=>fail(new Error('Unreadable workshop update.'));
  worker.onmessage=({data})=>{
    if(data.ready){
      clearTimeout(startup);ready=true;
      for(const message of queue.splice(0))worker.postMessage(message);
      return;
    }
    if(data.tick){onTick(data.tick);return;}
    const request=pending.get(data.id);
    if(!request){if(data.error)fail(new Error(data.error));return;}
    pending.delete(data.id);
    if(data.error)request.reject(new Error(data.error));
    else request.resolve(data.result);
  };
  function request<T>(command:Command):Promise<T>{
    if(failure)return Promise.reject(failure);
    return new Promise<T>((resolve,reject)=>{
      const id=++serial;
      pending.set(id,{resolve:value=>resolve(value as T),reject});
      if(ready)worker.postMessage({id,command});
      else queue.push({id,command});
    });
  }
  return {
    restore:(raw:string|null)=>request<Observation>({type:'restore',raw}),
    oi:(document:string)=>request<Placement>({type:'oi',document}),
    native:(value:unknown)=>request<Placement>({type:'native',value}),
    action:(action:Extract<Command,{type:'action'}>['action'])=>request<Update>({type:'action',action}),
    clock:(period:number,progress=0)=>{if(!failure)worker.postMessage({id:0,command:{type:'clock',period,progress}});},
    dispose:()=>{clearTimeout(startup);worker.terminate();}
  };
}
