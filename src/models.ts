import { BoxGeometry, CylinderGeometry, ConeGeometry, SphereGeometry, Color, Box3, Vector3, Euler, Matrix4 } from 'three';
import type { BufferGeometry } from 'three';
import { parseAsset } from 'open-industries/assets';
import type { Asset, Part } from 'open-industries/assets';
import templates from '../scenarios/models.json' with {type:'json'};
import { HOUSE_SIZE, ROOM } from './scenario.ts';
import type {Vec3} from './scenario.ts';

const white = '#e9f4ff', wood = '#74503e';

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
function cabin(id: string, color: string, width = HOUSE_SIZE[0], depth = HOUSE_SIZE[2], height = HOUSE_SIZE[1]): Model {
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
function terrain():Model {
  const m=new Model('snow-field');
  m.box('Snow platform',[ROOM[0]-1,.24,ROOM[1]-1],[0,-.115,0],'#d3e7f3');
  m.box('Main sleigh trail',[32,.027,3.1],[-2,.003,0],'#9ab9cf');
  m.box('Village north route',[3.4,.028,29],[6,.005,0],'#9ab9cf');
  for (const y of [-8,8])m.box('Cross trail',[24,.03,2.1],[5,.004,y],'#a5c3d6');
  for(const x of [-22,22])for(const z of [-17,17])m.box('Snow bank',[3.2,.23,2.2],[x,.08,z],'#e7f4ff');
  return m;
}
function bench(id:string,color:string,w:number,d:number):Model{
  const m=new Model(id);
  m.box('Work zone',[w+.4,.035,d+.55],[0,.11,0],color);
  m.box('Work surface',[w,.14,d],[0,.95,0],color);
  for(const x of [-w*.4,w*.4])for(const z of [-d*.32,d*.32])m.box('Bench leg',[.14,.86,.14],[x,.47,z],wood);
  return m;
}
function pallet(id:string,w:number,d:number,color?:string):Model{
  const m=new Model(id);
  if(color)m.box('Work zone',[w,.035,d],[0,.11,0],color);
  for(const z of [-d*.36,0,d*.36])m.box('Pallet slat',[w,.11,d*.29],[0,.15,z],wood);
  return m;
}
function crate(id:string,color:string,size=.28):Model{
  const m=new Model(id);
  m.box('Material container',[size,size,size],[0,size/2,0],color);
  m.box('Container band',[size+.012,.055,size+.012],[0,size*.66,0],'#d9c6a3');
  return m;
}
type Primitive={name:string;center:number[];color:string;rotation?:number[];box?:number[];sphere?:number;cone?:number[];cylinder?:number[]};
const models:Record<string,Primitive[]>=templates;
/** Compile named primitive assemblies through the OI asset contract at export time. */
function model(id:string,key:string,tint?:string):Model{
  if(!Object.hasOwn(models,key))throw new Error('Unknown model: '+key);
  const m=new Model(id);
  for(const part of models[key]){
    const color=part.color==='$tint'?tint:part.color;
    if(!color)throw new Error('Missing tint for '+id);
    const center=part.center as Vec3;
    if(part.box)m.box(part.name,part.box as Vec3,center,color,part.rotation as Vec3|undefined);
    else if(part.sphere)m.sphere(part.name,part.sphere,center,color);
    else if(part.cone)m.cone(part.name,part.cone[0],part.cone[1],center,color,part.cone[2]);
    else if(part.cylinder)m.cylinder(part.name,part.cylinder[0],part.cylinder[1],center,color);
    else throw new Error('Unsupported primitive: '+part.name);
  }
  return m;
}

export {model,terrain,cabin,pallet,bench,crate};
