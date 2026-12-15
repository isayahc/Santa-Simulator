/** Christmas Eve 2: stable, fictional orders and metric Y-up spatial declarations. */
export type Vec3 = [number, number, number];
export type Stop = { id: string; name: string; address: string; position: Vec3; parking: Vec3; color: string };
export type Material = 'wood'|'paint'|'cloth'|'stuffing'|'paper'|'ribbon';
export type MaterialCounts = Record<Material,number>;
export type Product = 'toy'|'teddy';
export type ElfRole = 'receiver'|'maker'|'packer';
export const SCENE_ID = 'north-pole-village';
export const SCENARIO_VERSION = 'christmas-eve-2';
export const ROOM: Vec3 = [52,42,8]; // OI width, depth, height
export const HOUSE_SIZE:Vec3 = [5.2,2.8,4.3];
export const WORKSHOP: Stop = {id:'workshop',name:'North Pole Supply Hub',address:'1 North Star Depot, Snowbell Village (fictional)',position:[-16,0,0],parking:[-8.3,0,4.3],color:'#a83339'};
/** Parking lies alongside the front porch, clear of the house geometry. */
function house(id:string,name:string,address:string,x:number,z:number,color:string):Stop {
  return {id,name,address:`${address}, Snowbell Village (fictional)`,position:[x,0,z],parking:[x-1.5,0,z+4.7],color};
}
export const HOUSES:readonly Stop[] = [
  house('pine','Pine Cottage','12 Evergreen Lane',-2,-13,'#a63d3f'),
  house('frost','Frost House','27 Frostberry Lane',11,-12,'#317f82'),
  house('star','Star Lodge','8 Starfall Crescent',15,1,'#9e603b'),
  house('holly','Holly House','34 Holly Crescent',13,14,'#326b53'),
  house('moon','Moon Cabin','19 Snowbell Road',-1,13,'#6e5b91'),
];
export const STOPS=[WORKSHOP,...HOUSES];
export const GIFT_COLORS=['#bf3445','#168b71','#de9e41','#4677ab','#7857a6'] as const;
const recipients=[['Milo Winterberry','Juniper Snowfinch'],['Ivy Frostspark','Theo Icetwig'],['Poppy Starlight','Felix Moonbeam'],['Hazel Hollybloom','Jasper Pinewhistle'],['Nora Snowdrop','Otis Bellwhisk']];
export const ORDERS=HOUSES.flatMap((h,i)=>[0,1].map(n=>({
  id:`gift-${h.id}-${n+1}`,houseId:h.id,color:GIFT_COLORS[i],
  recipient:recipients[i][n],address:h.address,
  product:(n===0?'toy':'teddy') as Product,
  name:n===0?'Wooden toy':'Teddy bear',
})));
export const MATERIALS:readonly {id:Material;name:string;color:string;family:'wood'|'soft'|'pack';position:Vec3}[]=[
  {id:'wood',name:'Wood',color:'#ba8853',family:'wood',position:[-21.3,0,0.6]},
  {id:'paint',name:'Paint',color:'#c95654',family:'wood',position:[-20.2,0,0.6]},
  {id:'cloth',name:'Cloth',color:'#6498ba',family:'soft',position:[-21.3,0,2.0]},
  {id:'stuffing',name:'Stuffing',color:'#ecd4a9',family:'soft',position:[-20.2,0,2.0]},
  {id:'paper',name:'Wrapping paper',color:'#78b58a',family:'pack',position:[-21.3,0,3.4]},
  {id:'ribbon',name:'Ribbon',color:'#e3ab4e',family:'pack',position:[-20.2,0,3.4]},
];
export const emptyMaterials=():MaterialCounts=>({wood:0,paint:0,cloth:0,stuffing:0,paper:0,ribbon:0});
export const RECIPES:Record<Product,Partial<MaterialCounts>>={toy:{wood:2,paint:1},teddy:{cloth:2,stuffing:1}};
export const PACK_RECIPE:Partial<MaterialCounts>={paper:1,ribbon:1};
export type Shipment={id:string;name:string;arrival:number;family:'wood'|'soft'|'pack';contents:Partial<MaterialCounts>;position:Vec3};
export const SHIPMENTS:readonly Shipment[]=[
  {id:'W-01',name:'Timber & paint',arrival:0,family:'wood',contents:{wood:6,paint:3},position:[-22,0,-5.2]},
  {id:'F-01',name:'Fabric & stuffing',arrival:0,family:'soft',contents:{cloth:6,stuffing:3},position:[-20.3,0,-5.2]},
  {id:'P-01',name:'Paper & ribbon',arrival:0,family:'pack',contents:{paper:6,ribbon:6},position:[-18.6,0,-5.2]},
  {id:'W-02',name:'Timber refill',arrival:12,family:'wood',contents:{wood:4,paint:2},position:[-22,0,-3.6]},
  {id:'F-02',name:'Fabric refill',arrival:14,family:'soft',contents:{cloth:4,stuffing:2},position:[-20.3,0,-3.6]},
  {id:'P-02',name:'Packing refill',arrival:16,family:'pack',contents:{paper:4,ribbon:4},position:[-18.6,0,-3.6]},
];
export const ELVES:readonly {role:ElfRole;name:string;title:string;color:string;idle:Vec3;work:Vec3;duration:number}[]=[
  {role:'receiver',name:'Pip',title:'Receiving & stock',color:'#4ca68b',idle:[-22.2,0,-.9],work:[-20,0,-1.65],duration:2},
  {role:'maker',name:'Tinsel',title:'Toy assembly',color:'#ba5650',idle:[-16.7,0,-.8],work:[-16.7,0,-1.7],duration:3},
  {role:'packer',name:'Merry',title:'Wrapping & labels',color:'#648fca',idle:[-13.25,0,-.8],work:[-13.25,0,-1.7],duration:2},
];
export const STATIONS={
  assembly:[-16.7,0,-3.0] as Vec3, packing:[-13.25,0,-3.0] as Vec3,
  finished:[-16.2,0,3.1] as Vec3, dispatch:[-11.9,0,3.0] as Vec3,
};
export const TREE_LOCATIONS:readonly [number,number][]=[[-24,-14],[-20,-15],[-23,13],[-19,15],[-10,-16],[-7,-17],[3,-17],[20,-16],[22,-11],[22,7],[20,16],[6,19],[-7,19],[-11,12],[-13,-9],[-1,-3]];
export const CAPACITY=6;
export const START_MINUTES=180;
export const WALK_STEP=.8;
export type Footprint={center:Vec3;width:number;depth:number};
/** Fixed walk obstacles share the same dimensions/centres as the authored geometry. */
export const HUB_OBSTACLES:readonly Footprint[]=[
  {center:STATIONS.assembly,width:2.2,depth:1.15},{center:STATIONS.packing,width:2.2,depth:1.15},
  {center:[-20.75,0,2],width:2.3,depth:4.0},
  {center:[-20.4,0,-4.5],width:4.7,depth:2.9},
  {center:[-16,0,-6.0],width:14.1,depth:.2},
  {center:STATIONS.finished,width:3.5,depth:1.7},
  {center:STATIONS.dispatch,width:1.8,depth:1.3},
];
export function getStop(id:string):Stop{
  const s=STOPS.find(p=>p.id===id);if(!s)throw new Error('Unknown destination.');return s;
}
export function dismount(stop:Stop):Vec3{return [stop.parking[0]-2.1,0,stop.parking[2]];}
export function porch(stop:Stop):Vec3{return [stop.position[0],0,stop.position[2]+HOUSE_SIZE[2]/2+.85];}
export function distance(a:Vec3,b:Vec3):number{return Math.hypot(a[0]-b[0],a[2]-b[2]);}
const fixed:Footprint[]=[
  ...HOUSES.map(h=>({center:h.position,width:HOUSE_SIZE[0]+.35,depth:HOUSE_SIZE[2]+.32})),
  ...TREE_LOCATIONS.map(([x,z])=>({center:[x,0,z] as Vec3,width:1.9,depth:1.9})),
  {center:[-4,0,2],width:2.1,depth:2.1},...HUB_OBSTACLES,
];
/** Fixed geometry and the currently parked sleigh, shared by navigation and reducer validation. */
export function walkObstacles(location:string):Footprint[]{
  const park=getStop(location).parking;
  return [...fixed,{center:[park[0]+1.1,0,park[2]],width:5.3,depth:1.55}];
}
/** Discrete XZ navigation with conservative clearances, not a physical collision engine. */
export function walkable(p:Vec3,location:string,clearance=.32):boolean{
  if(p.length!==3||p.some(x=>!Number.isFinite(x))||p[1]!==0||Math.abs(p[0])>25||Math.abs(p[2])>20)return false;
  return !walkObstacles(location).some(o=>Math.abs(p[0]-o.center[0])<(o.width/2+clearance)&&Math.abs(p[2]-o.center[2])<(o.depth/2+clearance));
}
