/** Same compiled Rust module in Node tests, Vite export and the browser. */
const url=new URL('./workshop.wasm',import.meta.url);
async function binary():Promise<Uint8Array<ArrayBuffer>>{
  if(url.protocol==='file:'){
    const fs='node:fs/promises';
    return new Uint8Array(await (await import(/* @vite-ignore */ fs)).readFile(url));
  }
  const response=await fetch(url);
  if(!response.ok)throw new Error('Could not load workshop runtime.');
  return new Uint8Array(await response.arrayBuffer());
}
// Node tools and the dedicated worker are the only runtime hosts.
const module=typeof window==='undefined'?await WebAssembly.compile(await binary()):undefined;
type Abi={
  memory:WebAssembly.Memory;alloc:(n:number)=>number;free:(p:number,n:number)=>void;
  run:(op:number,p:number,n:number)=>bigint;
};
const encoder=new TextEncoder(),decoder=new TextDecoder();
function client(){
  if(!module)throw new Error('Use the workshop worker for Rust commands.');
  const api=new WebAssembly.Instance(module).exports as unknown as Abi;
  return function request<T>(op:number,input:string):T{
    const bytes=encoder.encode(input),p=api.alloc(bytes.length);
    try{
      new Uint8Array(api.memory.buffer,p,bytes.length).set(bytes);
      const result=api.run(op,p,bytes.length);
      const start=Number(result&0xffffffffn),length=Number(result>>32n);
      try{
        const data=JSON.parse(decoder.decode(new Uint8Array(api.memory.buffer,start,length)));
        if('Err' in data)throw new Error(data.Err);
        return data.Ok;
      }finally{api.free(start,length);}
    }finally{api.free(p,bytes.length);}
  };
}
export type ProductionState={
  anchors?:Record<string,string>;
  stages:Record<string,string>;received:string[];minutes:number;
  jobs:Record<string,{id:string;remaining:number;duration?:number;transfer?:'dispatch'|'loading'}|null>;priorities:Record<string,string>;
};
export type Command={kind:'inspect'|'load'|'shift'|'tick'}|{kind:'travel';cost:number}|
  {kind:'deliver';destination:string}|{kind:'priority';worker:string;priority:string};
type Result={state:ProductionState;stock:Record<string,number>;batch:string[];
  events:{id:string;worker:string;started:boolean;transfer?:string|null}[]};
/** Each plan is isolated. Rust keeps the declaration, never a second mutable save. */
export function compilePlan(plan:unknown){
  const run=client();
  const initial=run<ProductionState>(0,JSON.stringify(plan));
  return {
    initial:()=>structuredClone(initial),
    execute:(state:ProductionState,command:Command)=>run<Result>(1,JSON.stringify({state,...command})),
  };
}
const scene=module?client():undefined;
type Placement={id:string;revision:number;instances:{id:string;asset_id:string;visible:boolean;
  transform:{translation_m:[number,number,number];rotation_xyz_deg:[number,number,number]}}[]};
export const importOI=(id:string,document:string)=>scene!<Placement>(2,id+'\n'+document);
export const validateNative=(snapshot:unknown)=>scene!<Placement>(3,JSON.stringify(snapshot));
