import { distance, walkable, walkObstacles } from './scenario.ts';
import type { Footprint, Vec3 } from './scenario.ts';

export const SANTA_CLEARANCE=.32;
export const ELF_CLEARANCE=.20;
type Rect={minX:number;maxX:number;minZ:number;maxZ:number};
function bounds(o:Footprint,clearance:number):Rect{
  return {minX:o.center[0]-o.width/2-clearance,maxX:o.center[0]+o.width/2+clearance,minZ:o.center[2]-o.depth/2-clearance,maxZ:o.center[2]+o.depth/2+clearance};
}
/** Swept XZ segment against expanded obstacle rectangles, rather than sampling only the midpoint. */
function crosses(a:Vec3,b:Vec3,r:Rect):boolean{
  let lo=0,hi=1;
  for(const [k,min,max] of [[0,r.minX,r.maxX],[2,r.minZ,r.maxZ]] as const){
    const d=b[k]-a[k];
    if(Math.abs(d)<1e-9){if(a[k]<=min||a[k]>=max)return false;continue;}
    const u=(min-a[k])/d,v=(max-a[k])/d;
    lo=Math.max(lo,Math.min(u,v));hi=Math.min(hi,Math.max(u,v));
    if(lo>=hi-1e-9)return false;
  }
  return lo<hi-1e-9;
}
export function canTraverse(a:Vec3,b:Vec3,location:string,clearance=SANTA_CLEARANCE):boolean{
  return walkable(a,location,clearance)&&walkable(b,location,clearance)&&!walkObstacles(location).some(o=>crosses(a,b,bounds(o,clearance)));
}
/** Deterministic visibility graph: route from the current endpoints around the shared scene footprints.
 * Corners are padded; any invalid segment is rejected. Does not claim physics/crowd collision handling.
 */
export function findRoute(from:Vec3,to:Vec3,location:string,clearance=SANTA_CLEARANCE):Vec3[]{
  if(canTraverse(from,to,location,clearance))return [from,to];
  if(!walkable(from,location,clearance)||!walkable(to,location,clearance))throw new Error('Navigation endpoint is blocked.');
  const nodes:Vec3[]=[from,to];
  for(const o of walkObstacles(location)){
    const r=bounds(o,clearance+.04);
    for(const p of [[r.minX,0,r.minZ],[r.maxX,0,r.minZ],[r.minX,0,r.maxZ],[r.maxX,0,r.maxZ]] as Vec3[]){
      if(walkable(p,location,clearance))nodes.push(p);
    }
  }
  const best=nodes.map(()=>Infinity),prev=nodes.map(()=>-1),seen=new Set<number>();
  best[0]=0;
  while(true){
    let u=-1;
    for(let i=0;i<nodes.length;i++)if(!seen.has(i)&&(u<0||best[i]<best[u]))u=i;
    if(u<0||!Number.isFinite(best[u]))throw new Error('No clear walking route.');
    if(u===1)break;
    seen.add(u);
    for(let v=0;v<nodes.length;v++){
      if(seen.has(v)||v===u)continue;
      const d=best[u]+distance(nodes[u],nodes[v]);
      if(d<best[v]&&canTraverse(nodes[u],nodes[v],location,clearance)){best[v]=d;prev[v]=u;}
    }
  }
  const route:Vec3[]=[];
  for(let v=1;v>=0;v=prev[v])route.push(nodes[v]);
  return route.reverse();
}
export function routeLength(route:readonly Vec3[]):number{
  return route.slice(1).reduce((sum,p,i)=>sum+distance(route[i],p),0);
}
/** Sample arc length so the movement speed is independent of waypoint spacing. */
export function routePoint(route:readonly Vec3[],progress:number):Vec3{
  let remaining=Math.max(0,Math.min(1,progress))*routeLength(route);
  for(let i=1;i<route.length;i++){
    const a=route[i-1],b=route[i],length=distance(a,b);
    if(length>0&&remaining<=length)return [a[0]+(b[0]-a[0])*remaining/length,0,a[2]+(b[2]-a[2])*remaining/length];
    remaining-=length;
  }
  return [...route[route.length-1]];
}
