import {model,terrain,cabin,pallet,bench,crate} from './models.ts';
import type {Asset} from 'open-industries/assets';
import { loadScene, serializeScene } from 'open-industries/scene';
import type { Workspace, SceneItem } from 'open-industries/scene';
import type { ViewportFrame } from 'open-industries/renderer';
import { HOUSES, ORDERS, ROOM, SCENE_ID, WORKSHOP, MATERIALS, SHIPMENTS, ELVES, STATIONS, SLOTS, STEPS, MISSION, STATION_DEFS, HOLIDAY_TREE, PRODUCTS, offset, TREE_LOCATIONS, getStop, distance } from './scenario.ts';
import type { Vec3 } from './scenario.ts';
import { initialState, inventory, materialLedger, shipmentStatus, elfPosition } from './game.ts';
import type { GameState } from './game.ts';

export type World = { readonly workspace: Workspace };
const item = (id:string,name:string,asset:Asset,position:Vec3,rotation:Vec3=[0,0,0],visible=true):SceneItem =>
  ({id,name,asset,position,rotation,visible});

/** Construct original assets once; OI validates geometry and the portable scene contract. */
export async function createWorldDefinition():Promise<World> {
  const [ground,hubAsset,treeAsset,festive,sleighAsset,santa,stockPallet,lotPallet,...houses] = await Promise.all([
    terrain().compile('Snow field'),model('supply-hub','hub').compile(WORKSHOP.name),model('fir','fir').compile('Snowy fir'),model('festive-fir','festival').compile('Christmas tree'),
    model('sleigh','sleigh').compile('Sleigh and reindeer'),model('santa','santa').compile('Santa'),
    pallet('stock-pallet',1,.9).compile('Stock pallet'),pallet('lot-pallet',1.35,.95).compile('Inbound pallet'),
    ...HOUSES.map(h=>cabin(`house-${h.id}`,h.color).compile(h.name)),
  ]);
  const stations=await Promise.all(STATION_DEFS.map(s=>{
    const shape=s.kind==='bench'?bench(s.asset,s.color,s.width,s.depth):
      s.kind==='pallet'?pallet(s.asset,s.width,s.depth,s.color):undefined;
    if(!shape)throw new Error('Unknown station model: '+s.kind);
    return shape.compile(s.name);
  }));
  const products=await Promise.all(PRODUCTS.map(p=>model(p.id,p.model).compile(p.name)));
  const gifts=await Promise.all(ORDERS.map(o=>model(o.id,'gift',o.color).compile(o.name)));
  const elves=await Promise.all(ELVES.map(e=>model(`elf-${e.role}`,'elf',e.color).compile(e.name)));
  const materialAssets=await Promise.all(MATERIALS.map(m=>crate(`material-${m.id}`,m.color).compile(m.name)));
  const lotAssets=await Promise.all(SHIPMENTS.map(q=>crate(`lot-${q.id}`,MATERIALS.find(m=>m.family===q.family)!.color,.78).compile(q.name)));
  const initial=initialState(),ledger=materialLedger(initial);
  const items:SceneItem[]=[
    item('terrain','Snow field',ground,[0,0,0]),item(WORKSHOP.id,WORKSHOP.name,hubAsset,WORKSHOP.position),
    ...STATION_DEFS.map((s,i)=>item(s.id,s.name,stations[i],s.position)),
    ...HOUSES.map((h,i)=>item(h.id,h.name,houses[i],h.position)),
    item('christmas-tree','Christmas tree',festive,HOLIDAY_TREE),
    ...TREE_LOCATIONS.map(([x,z],i)=>item(`fir-${i}`,'Snowy fir',treeAsset,[x,0,z],[0,i*41,0])),
    item('santa-sleigh','Sleigh and reindeer',sleighAsset,WORKSHOP.parking),item('santa-player','Santa',santa,initial.player),
    ...ELVES.map((e,i)=>item(`elf-${e.role}`,e.name,elves[i],e.idle)),
    ...MATERIALS.flatMap((m,i)=>[
      item(`stock-${m.id}`,m.name+' stock pallet',stockPallet,m.position),
      ...Array.from({length:ledger.find(q=>q.id===m.id)!.total},(_,n)=>item(`raw-${m.id}-${n}`,m.name,materialAssets[i],[m.position[0]+(n%3-1)*.30,.21+Math.floor(n/6)*.29,m.position[2]+(Math.floor(n/3)%2-.5)*.32],[0,0,0],false)),
    ]),
    ...SHIPMENTS.flatMap((q,i)=>[item(`dock-${q.id}`,q.name+' pallet',lotPallet,q.position),item(`lot-${q.id}`,q.name,lotAssets[i],q.position)]),
    ...ORDERS.flatMap((g,i)=>[item(g.id,`${g.recipient} · ${g.address}`,gifts[i],WORKSHOP.parking,[0,0,0],false),
      item(`wip-${g.id}`,`${g.recipient}: ${g.name}`,products[PRODUCTS.findIndex(p=>p.id===g.product)],STATIONS[STEPS[0].station],[0,0,0],false)]),
  ];
  const workspace:Workspace={room:ROOM,items,animation:{duration:1,loop:false,tracks:[]}};
  return {workspace:await loadScene(serializeScene(project({workspace},initial)))};
}

/** All dynamic poses, visibility and counts are observations of the single game state. */
export function project(world:World, state:GameState):Workspace {
  const parking=getStop(state.location).parking,stock=inventory(state);
  const cargo=ORDERS.filter(g=>state.gifts[g.id]===MISSION.cargo);
  const items=world.workspace.items.map(i=>{
    if(i.id==='santa-sleigh')return {...i,position:[...parking] as Vec3};
    if(i.id==='santa-player')return {...i,position:[...state.player] as Vec3,rotation:[0,state.heading,0] as Vec3};
    const elf=ELVES.find(e=>i.id===`elf-${e.role}`);
    if(elf)return {...i,position:elfPosition(state,elf.role),rotation:[0,state.jobs[elf.role]?180:0,0] as Vec3};
    const material=i.id.startsWith('raw-')?MATERIALS.find(m=>m.id===i.id.slice(4,i.id.lastIndexOf('-'))):undefined;
    if(material)return {...i,visible:Number(i.id.split('-').at(-1))<stock[material.id]};
    const shipment=SHIPMENTS.find(q=>i.id===`lot-${q.id}`||i.id===`dock-${q.id}`);
    if(shipment){
      const status=shipmentStatus(state,shipment.id),p=shipment.position;
      return {...i,visible:status==='dock'||status==='receiving',position:[p[0],i.id.startsWith('lot-')?.21:0,p[2]] as Vec3};
    }
    const order=ORDERS.find(g=>g.id===i.id||`wip-${g.id}`===i.id);
    if(!order)return i;
    const status=state.gifts[order.id],wip=i.id.startsWith('wip-');
    const slot=SLOTS[status];
    if(!slot)return {...i,visible:false};
    const anchor=slot.anchor??STEPS.find(step=>step.active===status)!.station;
    const base=anchor==='vehicle'?parking:anchor==='destination'?getStop(order.houseId).position:STATIONS[anchor];
    const n=anchor==='vehicle'?cargo.indexOf(order):anchor==='destination'?
      ORDERS.filter(o=>o.houseId===order.houseId).indexOf(order):ORDERS.indexOf(order);
    const {columns=1,rows=1,spacing=[0,0,0]}=slot;
    const column=slot.columnFirst?Math.floor(n/rows)%columns:n%columns;
    const row=slot.columnFirst?n%rows:Math.floor(n/columns)%rows;
    const position=offset(offset(base,slot.origin),[column*spacing[0],Math.floor(n/(rows*columns))*spacing[1],row*spacing[2]]);
    return {...i,position,visible:wip===(slot.view==='product')};
  });
  return {...world.workspace,items};
}
/** First-person self-occlusion is a display-only override. Export remains unmodified. */
export function frame(world:World,state:GameState,hideSanta=false):ViewportFrame {
  const w=project(world,state);
  return {sceneId:SCENE_ID,revision:String(state.revision),room:w.room,
    instances:w.items.map(i=>({id:i.id,asset:i.asset,pose:{position:i.position,rotation:i.rotation,visible:i.visible&&!(hideSanta&&i.id==='santa-player'),parts:{}}}))};
}
/** Find the closest visible gift using the actual read-only scene projection. */
export function nearbyGift(world:World,state:GameState):typeof ORDERS[number]|undefined{
  const candidates=project(world,state).items.filter(i=>i.visible&&ORDERS.some(o=>o.id===i.id)&&distance(state.player,i.position)<=2.1);
  const gift=candidates.sort((a,b)=>distance(state.player,a.position)-distance(state.player,b.position))[0];
  return gift?ORDERS.find(o=>o.id===gift.id):undefined;
}
/** A portable scene export is an observation of the current game revision, not a save or editable authority. */
export function exportScene(world:World,state:GameState):string {
  return serializeScene(project(world,state));
}
