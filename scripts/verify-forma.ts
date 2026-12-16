import { spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { SCENE_ID, STATIONS, ELVES, walkable } from '../src/scenario.ts';
import { initialState, applyAction } from '../src/game.ts';
import { createWorldDefinition, exportScene } from '../src/world.ts';
import { fromFormaInitial } from '../src/forma.ts';
import { parseScene } from 'open-industries/scene';
import assert from 'node:assert/strict';

const bin=process.env.FORMA_SERVICE_BIN;
if(!bin)throw new Error('Set FORMA_SERVICE_BIN to the actual FormaRust forma-service executable.');
function invoke(args:string[],input:string):string{
  const r=spawnSync(bin!,args,{input,encoding:'utf8',maxBuffer:32*1024*1024});
  if(r.status!==0||r.error)throw new Error(`FormaRust ${args.join(' ')} failed: ${r.error??r.stderr}`);
  return r.stdout;
}
const world=await createWorldDefinition();
const initial=initialState();
const baseline=exportScene(world,initial);
const native=invoke(['import-oi',SCENE_ID],baseline);
const validated=invoke(['validate'],native);
const loaded=await fromFormaInitial(JSON.parse(validated),world);
assert.deepEqual(parseScene(exportScene(loaded,initial)).instances,parseScene(baseline).instances);
// A real native revision can translate a station without editing source_oi.
const edited=JSON.parse(validated);
edited.revision++;
const packing=edited.instances.find((i:{id:string})=>i.id==='packing');
const x=packing.transform.translation_m[0]+1;
packing.transform.translation_m[0]=x;
const moved=await fromFormaInitial(JSON.parse(invoke(['validate'],JSON.stringify(edited))),world);
assert.equal(moved.workspace.items.find(i=>i.id==='packing')!.position[0],x);
assert.equal(ELVES.find(e=>e.role==='packer')!.work[0],x);
assert.equal(walkable([x+1,0,STATIONS.packing[2]],initial.location),false);
await fromFormaInitial(JSON.parse(validated),world);
await mkdir('public',{recursive:true});
await writeFile('public/forma-world.json',validated);
await mkdir('.contract',{recursive:true});
await writeFile('.contract/santa.oi.json',baseline);
let game=initial;
for(let n=0;n<10;n++)game=applyAction(game,{type:'shift'}).state;
for(const action of [{type:'load'},{type:'fly',destination:'pine'},{type:'deliver'}] as const) game=applyAction(game,action).state;
const observation=exportScene(world,game);
const active=JSON.parse(invoke(['validate'],invoke(['import-oi',SCENE_ID],observation)));
for(const instance of parseScene(observation).instances){
  const actual=active.instances.find((i:{id:string})=>i.id===instance.id);
  assert.deepEqual(actual.transform.translation_m,instance.position);
  assert.deepEqual(actual.transform.rotation_xyz_deg,instance.rotation);
  assert.equal(actual.visible,instance.visible);
}
assert.throws(()=>invoke(['import-oi',SCENE_ID],JSON.stringify({...parseScene(baseline),upAxis:'Z'})));
console.log('Actual FormaRust import and validation passed: initial layout, completed delivery observation, rejected invalid coordinate frame. Prepared public/forma-world.json.');
