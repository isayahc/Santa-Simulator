import { BoxGeometry, CylinderGeometry, ConeGeometry, SphereGeometry, Color, Box3, Vector3, Euler, Matrix4 } from 'three';
import type { BufferGeometry } from 'three';
import { parseAsset } from 'open-industries/assets';
import type { Asset, Part } from 'open-industries/assets';
import { loadScene, serializeScene } from 'open-industries/scene';
import type { Workspace, SceneItem } from 'open-industries/scene';
import type { ViewportFrame } from 'open-industries/renderer';
import { HOUSES, ORDERS, ROOM, SCENE_ID, WORKSHOP, getStop } from './scenario.ts';
import type { Vec3 } from './scenario.ts';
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
  m.sphere('Santa coat',.39,[.65,1.38,0],'#c92f3e');
  m.sphere('Santa face',.25,[.65,1.89,0],'#eac19b');
  m.sphere('Santa beard',.24,[.85,1.82,0],white);
  m.cone('Santa hat',.27,.48,[.64,2.18,0],'#c92f3e');
  m.sphere('Hat pompom',.1,[.64,2.44,0],white);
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
function plaza():Model {
  const m=new Model('workshop-plaza');
  m.box('Warehouse pad',[8,.12,8],[0,.05,0],'#9fb9c9');
  m.box('Gold loading stripe',[6,.02,.12],[0,.12,1.9],gold);
  for(const x of [-3.5,3.5]) {
    m.box('Lamp post',[.12,2,.12],[x,1,3.1],'#394653');
    m.sphere('Lantern',.25,[x,2.1,3.1],'#ffd16b');
  }
  return m;
}
export type World = { readonly workspace: Workspace };
const item = (id:string,name:string,asset:Asset,position:Vec3,rotation:Vec3=[0,0,0],visible=true):SceneItem =>
  ({id,name,asset,position,rotation,visible});

/** Construct original procedural assets once; all bounds and manifest validation use OI's SDK. */
export async function createWorldDefinition():Promise<World> {
  const [ground,workshop,treeAsset,festive,sleighAsset,plazaAsset,...houses] = await Promise.all([
    terrain().compile('Snow field'),cabin('workshop-building',WORKSHOP.color,7.6,5.5,3.3).compile('North Pole Workshop'),
    tree('fir').compile('Snowy fir'),tree('festive-fir',true).compile('Christmas tree'),sleigh().compile('Santa and reindeer'),plaza().compile('Loading yard'),
    ...HOUSES.map(h=>cabin(`house-${h.id}`,h.color).compile(h.name)),
  ]);
  const gifts=await Promise.all(ORDERS.map(o=>gift(o.id,o.color).compile(o.name)));
  const items:SceneItem[]=[
    item('terrain','Snow field',ground,[0,0,0]),
    item('workshop',WORKSHOP.name,workshop,WORKSHOP.position),
    item('yard','Loading yard',plazaAsset,[-16,0,6]),
    ...HOUSES.map((h,i)=>item(h.id,h.name,houses[i],h.position)),
    item('christmas-tree','Christmas tree',festive,[-4,0,2]),
    ...([[-23,-14],[-20,-15],[-22,13],[-19,15],[-10,-16],[-7,-17],[3,-17],[20,-16],[22,-11],[22,7],[20,16],[6,17],[-7,17],[-11,12],[-13,-9],[-1,-3]] as [number,number][]).map(([x,z],i)=>item(`fir-${i}`,'Snowy fir',treeAsset,[x,0,z],[0,i*41,0])),
    item('santa-sleigh','Santa and reindeer',sleighAsset,WORKSHOP.parking),
    ...ORDERS.map((g,i)=>item(g.id,`${getStop(g.houseId).name}: ${g.name}`,gifts[i],WORKSHOP.parking,[0,0,0],false)),
  ];
  // No live transform state is stored in the workspace. It is immutable source geometry/layout.
  const workspace:Workspace={room:ROOM,items,animation:{duration:1,loop:false,tracks:[]}};
  return {workspace:await loadScene(serializeScene(workspace))};
}

/** Pure read-only projection; game saves contain no mesh transforms, counters or duplicate scene state. */
export function project(world:World, state:GameState):Workspace {
  const parking=getStop(state.location).parking;
  const warehouse=ORDERS.filter(g=>state.gifts[g.id]==='warehouse');
  const cargo=ORDERS.filter(g=>state.gifts[g.id]==='sleigh');
  const items=world.workspace.items.map(i=>{
    if(i.id==='santa-sleigh')return {...i, position:[...parking] as Vec3};
    const order=ORDERS.find(g=>g.id===i.id);
    if(!order)return i;
    const status=state.gifts[order.id];
    let position:Vec3=[...parking];
    if(status==='warehouse'){
      const index=warehouse.findIndex(g=>g.id===i.id);
      position=[-18.5+(index%5)*.75,.12,5+Math.floor(index/5)*.8];
    }else if(status==='sleigh'){
      const index=cargo.findIndex(g=>g.id===i.id);
      position=[parking[0]-1.0+Math.floor(index/2)*.52,parking[1]+.81,parking[2]+(index%2-.5)*.56];
    }else if(status==='delivered'){
      const dest=getStop(order.houseId).position;
      const index=ORDERS.filter(g=>g.houseId===order.houseId).findIndex(g=>g.id===i.id);
      position=[dest[0]-1.1+index*.7,.08,dest[2]+2.9];
    }
    return {...i,position,visible:status!=='unmade'};
  });
  return {...world.workspace,items};
}
export function frame(world:World,state:GameState):ViewportFrame {
  const w=project(world,state);
  return {sceneId:SCENE_ID,revision:String(state.revision),room:w.room,
    instances:w.items.map(i=>({id:i.id,asset:i.asset,pose:{position:i.position,rotation:i.rotation,visible:i.visible,parts:{}}}))};
}
/** A portable scene export is an observation of the current game revision, not a save or editable authority. */
export function exportScene(world:World,state:GameState):string {
  return serializeScene(project(world,state));
}
