import { BoxGeometry, CylinderGeometry, ConeGeometry, SphereGeometry, Color, Box3, Vector3, Euler, Matrix4 } from 'three';
import type { BufferGeometry } from 'three';
import { parseAsset } from 'open-industries/assets';
import type { Asset, Part } from 'open-industries/assets';
import { loadScene, serializeScene } from 'open-industries/scene';
import type { Workspace, SceneItem } from 'open-industries/scene';
import type { ViewportFrame } from 'open-industries/renderer';
import { HOUSES, ORDERS, ROOM, SCENE_ID, WORKSHOP, MATERIALS, SHIPMENTS, ELVES, STATIONS, TREE_LOCATIONS, getStop, distance } from './scenario.ts';
import type { Vec3 } from './scenario.ts';
import { initialState, inventory, materialLedger, shipmentStatus, elfPosition } from './game.ts';
import type { GameState } from './game.ts';

const white = '#e9f4ff', gold = '#d9a744', wood = '#74503e', pine = '#285c4c';

class Model {
  parts: Part[] = [];
  id: string;
  constructor(id: string) { this.id = id; }
  part(name: string, geometry: BufferGeometry, color: string, center: Vec3, rotation: Vec3 = [0,0,0]): void {
    geometry.applyMatrix4(new Matrix4().makeRotationFromEuler(new Euler(...rotation)));
    geometry.translate(...center);
    const vertices = Array.from(geometry.attributes.position.array);
    const indices = geometry.index ? Array.from(geometry.index.array) : Array.from({length:vertices.length/3},(_,i)=>i);
    const c = new Color(color);
    this.parts.push({ id:`${this.id}/${this.parts.length}`, name, vertices, indices, color:[c.r,c.g,c.b], metadata:{} });
    geometry.dispose();
  }
  box(name: string, size: Vec3, center: Vec3, color: string, rotation: Vec3 = [0,0,0]): void {
    this.part(name,new BoxGeometry(...size),color,center,rotation);
  }
  cone(name: string, radius: number, height: number, center: Vec3, color: string, segments=9): void {
    this.part(name,new ConeGeometry(radius,height,segments),color,center);
  }
  sphere(name: string, radius: number, center: Vec3, color: string): void {
    this.part(name,new SphereGeometry(radius,10,7),color,center);
  }
  cylinder(name: string, r: number, h: number, center: Vec3, color: string): void {
    this.part(name,new CylinderGeometry(r,r,h,10),color,center);
  }
  /** OI validates compiled geometry. Digest pins the actual generated part bytes. */
  async compile(name: string): Promise<Asset> {
    const bounds = new Box3();
    for (const p of this.parts) for (let i=0; i<p.vertices.length; i+=3) {
      bounds.expandByPoint(new Vector3(p.vertices[i],p.vertices[i+1],p.vertices[i+2]));
    }
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(this.parts)))), b=>b.toString(16).padStart(2,'0')).join('');
    return parseAsset({schemaVersion:1,id:this.id,name,source:{kind:'generated',generator:'oi-fixture',filename:`${this.id}.mesh.json`,digest},
      units:'m',upAxis:'Y',parts:this.parts,dimensions:bounds.getSize(new Vector3()).toArray(),originOffset:[0,0,0],
      hierarchy:{id:`${this.id}/root`,name,partIds:this.parts.map(p=>p.id),children:[]},warnings:[]});
  }
}
function cabin(id: string, color: string, width = 5.2, depth = 4.3, height = 2.8): Model {
  const m=new Model(id), w=width, d=depth, h=height;
  m.box('Foundation',[w+.35,.28,d+.32],[0,.14,0],'#a6bed0');
  m.box('Timber walls',[w,h,d],[0,h/2+.25,0],color);
  const slope=.47, roofW=w/2/Math.cos(slope)+.35;
  for(const side of [-1,1]) {
    const center:Vec3=[side*w/4,h+.25+w/4*Math.tan(slope),0];
    const angle=-side*slope;
    m.box('Gable roof',[roofW,.25,d+.7],center,'#273a49',[0,0,angle]);
    m.box('Roof snow',[roofW,.16,d+.73],[center[0],center[1]+.19,0],white,[0,0,angle]);
  }
  // Snowy gable ends, decorative facade and gold windows.
  m.box('Ridge',[.2,.23,d+.75],[0,h+.35+w/2*Math.tan(slope),0],white);
  m.box('Chimney',[.52,1.25,.57],[w*.28,h+.65,-d*.22],'#805547');
  m.box('Chimney cap',[.65,.16,.7],[w*.28,h+1.3,-d*.22],white);
  m.box('Front door',[.83,1.62,.12],[0,1.02,d/2+.06],wood);
  m.box('Door trim',[1.05,.12,.18],[0,1.91,d/2+.09],white);
  m.box('Step',[1.35,.18,.68],[0,.15,d/2+.35],'#c6daeb');
  for(const x of [-w*.3,w*.3]) {
    m.box('Window frame',[1.06,1.02,.11],[x,1.67,d/2+.05],white);
    m.box('Warm window',[.86,.82,.12],[x,1.67,d/2+.11],'#ffbf58');
    m.box('Window mullion',[.07,.89,.14],[x,1.67,d/2+.18],wood);
    m.box('Window rail',[.91,.07,.14],[x,1.67,d/2+.18],wood);
  }
  m.box('Front snow ledge',[w+.07,.12,.31],[0,h+.24,d/2+.12],white);
  for (let i=0;i<9;i++) m.sphere('Holiday light',.075,[-w*.44+i*w*.11,h+.06,d/2+.15],['#ffc65b','#f45051','#4ed6aa'][i%3]);
  return m;
}
function tree(id: string, decorated=false): Model {
  const m=new Model(id);
  m.cylinder('Trunk',.25,1,[0,.5,0],wood);
  for(let i=0;i<3;i++) {
    const r=1.08-i*.23, y=1.1+i*.72;
    m.cone('Pine bough',r,1.55,[0,y,0],pine);
    m.cone('Snow cap',r*.83,1.22,[0,y+.24,0],white);
  }
  if(decorated) {
    m.sphere('Gold star',.18,[0,3.55,0],gold);
    for(let i=0;i<12;i++) {
      const a=i*2.4, y=.9+(i%3)*.72, r=1.04-(i%3)*.22;
      m.sphere('Bauble',.12,[Math.cos(a)*r,y,Math.sin(a)*r],i%2?'#d43139':gold);
    }
  }
  return m;
}
function sleigh(): Model {
  const m=new Model('sleigh');
  m.box('Sleigh cargo bed',[2.4,.31,1.4],[-.25,.64,0],'#9f202c');
  for(const z of [-.7,.7]){
    m.box('Red sideboard',[2.4,.65,.14],[-.25,1,z],'#ba2b35');
    m.box('Gold edge',[2.45,.08,.18],[-.25,1.34,z],gold);
    m.box('Runner',[2.85,.13,.13],[-.05,.25,z],gold);
    m.box('Runner curve',[.63,.12,.13],[1.25,.43,z],gold,[0,0,.64]);
    for(const x of [-.85,.55])m.box('Runner support',[.12,.43,.12],[x,.46,z],gold);
  }
  m.box('Sleigh back',[.15,.9,1.5],[-1.42,1.05,0],'#a02a37');
  m.box('Seat',[.42,.18,1.05],[.65,1.03,0],'#e6ad41');
  for(const z of [-.65,.65]){
    m.box('Harness',[1.2,.055,.045],[1.83,.85,z],'#684836');
    m.box('Reindeer body',[1.13,.64,.47],[2.85,1.03,z],wood);
    m.sphere('Reindeer head',.34,[3.45,1.49,z],'#9e714b');
    m.sphere('Reindeer nose',.13,[3.74,1.44,z],'#c2373b');
    m.box('Reindeer neck',[.25,.57,.26],[3.25,1.25,z],wood,[0,0,-.32]);
    for(const x of [2.47,3.18]) for(const d of [-.15,.15])m.box('Leg',[.11,.72,.11],[x,.42,z+d],wood);
    for(const d of [-.12,.12]){
      m.box('Antler',[.07,.42,.07],[3.35,1.97,z+d],wood,[0,0,.27]);
      m.box('Antler branch',[.19,.06,.07],[3.37,2.02,z+d],wood,[0,0,.5]);
    }
  }
  return m;
}
function gift(id:string,color:string):Model {
  const m=new Model(id);
  m.box('Wrapped present',[.56,.47,.56],[0,.245,0],color);
  m.box('Ribbon length',[.11,.484,.57],[0,.245,0],gold);
  m.box('Ribbon cross',[.57,.486,.11],[0,.245,0],gold);
  m.sphere('Bow',.11,[0,.55,0],gold);
  return m;
}
function terrain():Model {
  const m=new Model('snow-field');
  m.box('Snow platform',[51,.24,41],[0,-.115,0],'#d3e7f3');
  m.box('Main sleigh trail',[32,.027,3.1],[-2,.003,0],'#9ab9cf');
  m.box('Village north route',[3.4,.028,29],[6,.005,0],'#9ab9cf');
  for (const y of [-8,8])m.box('Cross trail',[24,.03,2.1],[5,.004,y],'#a5c3d6');
  for(const x of [-22,22])for(const z of [-17,17])m.box('Snow bank',[3.2,.23,2.2],[x,.08,z],'#e7f4ff');
  return m;
}
function hub():Model {
  const m=new Model('supply-hub');
  m.box('Workshop floor',[14.1,.16,12.1],[0,.01,0],'#b9c0b8');
  m.box('Rear timber wall',[14.1,2.7,.2],[0,1.45,-6],'#903a40');
  m.box('Snow-capped beam',[14.2,.28,.36],[0,2.92,-6],white);
  for(const x of [-6.7,-3.3,0,3.3,6.7]){
    m.box('Rear pillar',[.18,2.7,.3],[x,1.45,-5.8],wood);
    m.box('Warm wall panel',[1.6,.85,.05],[x,1.8,-5.84],'#f7c779');
  }
  for(const [x,z,w,d,c] of [[-4.65,-4.5,4.7,2.9,'#548c93'],[-4.75,2,2.3,4,'#8eaa80'],[-.7,-3,2.6,1.7,'#c6a46a'],[2.75,-3,2.6,1.7,'#a879a4'],[-.2,3.1,3.5,1.7,'#598b78'],[4.1,3,1.8,1.3,'#bf9a57']] as [number,number,number,number,string][])
    m.box('Work zone',[w,.035,d],[x,.11,z],c);
  for(const x of [-6.8,6.8])for(const z of [-5.7,5.7]){
    m.box('Corner post',[.24,2.3,.24],[x,1.15,z],'#3d5f55');
    m.sphere('Lantern',.22,[x,2.4,z],'#ffd16b');
  }
  for(let i=0;i<24;i++)m.sphere('Holiday lights',.075,[-6.5+i*.56,2.65,-5.77],['#ffc65b','#f45051','#4ed6aa'][i%3]);
  m.box('Front loading stripe',[7,.025,.12],[1,.10,5],gold);
  return m;
}
function bench(id:string,color:string,w:number,d:number):Model{
  const m=new Model(id);
  m.box('Work surface',[w,.14,d],[0,.95,0],color);
  for(const x of [-w*.4,w*.4])for(const z of [-d*.32,d*.32])m.box('Bench leg',[.14,.86,.14],[x,.47,z],wood);
  return m;
}
function pallet(id:string,w:number,d:number):Model{
  const m=new Model(id);
  for(const z of [-d*.36,0,d*.36])m.box('Pallet slat',[w,.11,d*.29],[0,.15,z],wood);
  return m;
}
function crate(id:string,color:string,size=.28):Model{
  const m=new Model(id);
  m.box('Material container',[size,size,size],[0,size/2,0],color);
  m.box('Container band',[size+.012,.055,size+.012],[0,size*.66,0],'#d9c6a3');
  return m;
}
function person(id:string,color:string,santa=false):Model{
  const m=new Model(id),k=santa?1:.73;
  m.box('Left boot',[.23*k,.29*k,.36*k],[-.16*k,.15*k,.05*k],'#293640');
  m.box('Right boot',[.23*k,.29*k,.36*k],[.16*k,.15*k,.05*k],'#293640');
  m.sphere('Coat',.39*k,[0,.64*k,0],color);
  m.box('Belt',[.67*k,.1*k,.56*k],[0,.54*k,0],'#27343c');
  m.box('Buckle',[.14*k,.11*k,.07*k],[0,.54*k,.3*k],gold);
  for(const x of [-.39,.39])m.sphere('Mitten',.14*k,[x*k,.59*k,.03*k],color);
  m.sphere('Face',.24*k,[0,1.12*k,0],'#eac19b');
  if(santa)m.sphere('Beard',.21*k,[0,1.03*k,.14*k],white);
  for(const x of [-.08,.08])m.sphere('Eye',.028*k,[x*k,1.17*k,.218*k],'#293640');
  m.sphere('Nose',.055*k,[0,1.115*k,.24*k],'#d99b7d');
  if(!santa)m.box('Smile',[.11*k,.022*k,.02*k],[0,1.045*k,.224*k],'#754d43');
  m.cone('Pointed hat',.29*k,.48*k,[0,1.5*k,0],color);
  m.sphere('Pompom',.09*k,[0,1.77*k,0],white);
  return m;
}
function product(id:string,teddy:boolean):Model{
  const m=new Model(id);
  if(teddy){
    m.sphere('Body',.19,[0,.2,0],'#bb8960');m.sphere('Head',.16,[0,.46,0],'#c99b72');
    for(const x of [-.135,.135]){m.sphere('Ear',.075,[x,.58,0],'#c99b72');m.sphere('Arm',.09,[x*1.55,.27,0],'#bb8960');m.sphere('Foot',.1,[x,.1,.09],'#bb8960');m.sphere('Eye',.025,[x*.46,.49,.14],'#2e3037');}
  }else{
    m.box('Toy car',[.53,.18,.28],[0,.21,0],'#c84b4d');m.box('Cabin',[.25,.16,.25],[-.04,.36,0],'#e1ac56');
    for(const x of [-.18,.18])for(const z of [-.16,.16])m.sphere('Wheel',.095,[x,.1,z],'#344450');
  }
  return m;
}
export type World = { readonly workspace: Workspace };
const item = (id:string,name:string,asset:Asset,position:Vec3,rotation:Vec3=[0,0,0],visible=true):SceneItem =>
  ({id,name,asset,position,rotation,visible});

/** Construct original assets once; OI validates geometry and the portable scene contract. */
export async function createWorldDefinition():Promise<World> {
  const [ground,hubAsset,treeAsset,festive,sleighAsset,santa,assembly,packing,finish,dispatch,stockPallet,lotPallet,toy,teddy,...houses] = await Promise.all([
    terrain().compile('Snow field'),hub().compile('North Pole Supply Hub'),tree('fir').compile('Snowy fir'),tree('festive-fir',true).compile('Christmas tree'),
    sleigh().compile('Sleigh and reindeer'),person('santa','#ca303d',true).compile('Santa'),
    bench('assembly-bench','#d4a675',2.2,1.15).compile('Assembly bench'),bench('packing-bench','#a888b2',2.2,1.15).compile('Packing bench'),
    pallet('finished-rack',3.5,1.7).compile('Finished goods'),pallet('dispatch-rack',1.8,1.3).compile('Dispatch staging'),
    pallet('stock-pallet',1,.9).compile('Stock pallet'),pallet('lot-pallet',1.35,.95).compile('Inbound pallet'),
    product('toy',false).compile('Wooden toy'),product('teddy',true).compile('Teddy bear'),
    ...HOUSES.map(h=>cabin(`house-${h.id}`,h.color).compile(h.name)),
  ]);
  const gifts=await Promise.all(ORDERS.map(o=>gift(o.id,o.color).compile(o.name)));
  const elves=await Promise.all(ELVES.map(e=>person(`elf-${e.role}`,e.color).compile(e.name)));
  const materialAssets=await Promise.all(MATERIALS.map(m=>crate(`material-${m.id}`,m.color).compile(m.name)));
  const lotAssets=await Promise.all(SHIPMENTS.map(q=>crate(`lot-${q.id}`,MATERIALS.find(m=>m.family===q.family)!.color,.78).compile(q.name)));
  const items:SceneItem[]=[
    item('terrain','Snow field',ground,[0,0,0]),item('workshop',WORKSHOP.name,hubAsset,WORKSHOP.position),
    item('assembly','Assembly bench',assembly,STATIONS.assembly),item('packing','Packing bench',packing,STATIONS.packing),
    item('finished','Finished goods staging',finish,STATIONS.finished),item('dispatch','Dispatch staging',dispatch,STATIONS.dispatch),
    ...HOUSES.map((h,i)=>item(h.id,h.name,houses[i],h.position)),
    item('christmas-tree','Christmas tree',festive,[-4,0,2]),
    ...TREE_LOCATIONS.map(([x,z],i)=>item(`fir-${i}`,'Snowy fir',treeAsset,[x,0,z],[0,i*41,0])),
    item('santa-sleigh','Sleigh and reindeer',sleighAsset,WORKSHOP.parking),item('santa-player','Santa',santa,initialState().player),
    ...ELVES.map((e,i)=>item(`elf-${e.role}`,e.name,elves[i],e.idle)),
    ...MATERIALS.flatMap((m,i)=>[
      item(`stock-${m.id}`,m.name+' stock pallet',stockPallet,m.position),
      ...Array.from({length:materialLedger(initialState()).find(q=>q.id===m.id)!.total},(_,n)=>item(`raw-${m.id}-${n}`,m.name,materialAssets[i],[m.position[0]+(n%3-1)*.30,.21+Math.floor(n/6)*.29,m.position[2]+(Math.floor(n/3)%2-.5)*.32],[0,0,0],false)),
    ]),
    ...SHIPMENTS.flatMap((q,i)=>[item(`dock-${q.id}`,q.name+' pallet',lotPallet,q.position),item(`lot-${q.id}`,q.name,lotAssets[i],q.position)]),
    ...ORDERS.flatMap((g,i)=>[item(g.id,`${g.recipient} · ${g.address}`,gifts[i],WORKSHOP.parking,[0,0,0],false),
      item(`wip-${g.id}`,`${g.recipient}: ${g.name}`,g.product==='toy'?toy:teddy,STATIONS.assembly,[0,0,0],false)]),
  ];
  const workspace:Workspace={room:ROOM,items,animation:{duration:1,loop:false,tracks:[]}};
  return {workspace:await loadScene(serializeScene(project({workspace},initialState())))};
}

/** All dynamic poses, visibility and counts are observations of the single game state. */
export function project(world:World, state:GameState):Workspace {
  const parking=getStop(state.location).parking,stock=inventory(state);
  const warehouse=ORDERS.filter(g=>state.gifts[g.id]==='warehouse'),made=ORDERS.filter(g=>state.gifts[g.id]==='made');
  const cargo=ORDERS.filter(g=>state.gifts[g.id]==='sleigh');
  const items=world.workspace.items.map(i=>{
    if(i.id==='santa-sleigh')return {...i,position:[...parking] as Vec3};
    if(i.id==='santa-player')return {...i,position:[...state.player] as Vec3,rotation:[0,state.heading,0] as Vec3};
    const elf=ELVES.find(e=>i.id===`elf-${e.role}`);
    if(elf)return {...i,position:elfPosition(state,elf.role),rotation:[0,state.jobs[elf.role]?180:0,0] as Vec3};
    const material=MATERIALS.find(m=>i.id.startsWith(`raw-${m.id}-`));
    if(material)return {...i,visible:Number(i.id.split('-').at(-1))<stock[material.id]};
    const shipment=SHIPMENTS.find(q=>i.id===`lot-${q.id}`||i.id===`dock-${q.id}`);
    if(shipment){
      const status=shipmentStatus(state,shipment.id),p=shipment.position;
      return {...i,visible:status==='dock'||status==='receiving',position:[p[0],i.id.startsWith('lot-')?.21:0,p[2]] as Vec3};
    }
    const order=ORDERS.find(g=>g.id===i.id||`wip-${g.id}`===i.id);
    if(!order)return i;
    const status=state.gifts[order.id],wip=i.id.startsWith('wip-');
    let position:Vec3=[...parking];
    if(status==='making')position=[STATIONS.assembly[0],1.02,STATIONS.assembly[2]];
    else if(status==='packing')position=[STATIONS.packing[0],1.02,STATIONS.packing[2]];
    else if(status==='made'){
      const n=made.indexOf(order);position=[STATIONS.finished[0]-1.2+(n%4)*.8,.22,STATIONS.finished[2]-.4+Math.floor(n/4)*.42];
    }else if(status==='warehouse'){
      const n=warehouse.indexOf(order);position=[STATIONS.dispatch[0]-.57+(n%3)*.57,.22+Math.floor(n/6)*.57,STATIONS.dispatch[2]-.3+(Math.floor(n/3)%2)*.6];
    }else if(status==='sleigh'){
      const n=cargo.indexOf(order);position=[parking[0]-1.0+Math.floor(n/2)*.52,parking[1]+.81,parking[2]+(n%2-.5)*.56];
    }else if(status==='delivered'){
      const dest=getStop(order.houseId).position,n=ORDERS.filter(g=>g.houseId===order.houseId).indexOf(order);
      position=[dest[0]-1.1+n*.7,.08,dest[2]+2.9];
    }
    return {...i,position,visible:wip?['making','made','packing'].includes(status):['warehouse','sleigh','delivered'].includes(status)};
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
  const candidates=project(world,state).items.filter(i=>i.visible&&i.id.startsWith('gift-')&&distance(state.player,i.position)<=2.1);
  const gift=candidates.sort((a,b)=>distance(state.player,a.position)-distance(state.player,b.position))[0];
  return gift?ORDERS.find(o=>o.id===gift.id):undefined;
}
/** A portable scene export is an observation of the current game revision, not a save or editable authority. */
export function exportScene(world:World,state:GameState):string {
  return serializeScene(project(world,state));
}
