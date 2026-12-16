import {workcells} from './workcells.ts';
import type {ViewportFrame} from 'open-industries/renderer';
import {ELVES,STATION_DEFS,WORKSHOP,walkObstacles} from './scenario.ts';
import type {Vec3} from './scenario.ts';
import type {crewProjection} from './crew.ts';

/** North is -Z. Expand the workshop view when Santa explores beyond its perimeter. */
export function mapBounds(player:Vec3){
  const points=[...ELVES.map(e=>e.idle),...workcells.map(s=>s.position),WORKSHOP.parking,player];
  const xs=points.map(p=>p[0]),zs=points.map(p=>p[2]);
  const left=Math.min(...xs)-1.8,right=Math.max(...xs)+2.8;
  const low=Math.min(...zs)-2.3,high=Math.max(...zs)+2.8;
  const scale=Math.min(248/(right-left),148/(high-low));
  return {scale,x:(v:number)=>128+(v-(left+right)/2)*scale,y:(v:number)=>80+(v-(high+low)/2)*scale};
}

/** Read the same sampled poses as WebGL, including the hidden POV avatar. */
export function drawMap(canvas:HTMLCanvasElement,view:ViewportFrame,heading:number,crew?:ReturnType<typeof crewProjection>){
  if(canvas.hidden)return;
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  const poses=new Map(view.instances.map(i=>[i.id,i.pose.position]));
  const santa=poses.get('santa-player')!;
  const {scale,x,y}=mapBounds(santa);
  ctx.setTransform(2,0,0,2,0,0);
  ctx.clearRect(0,0,256,160);
  ctx.lineWidth=1;
  ctx.strokeStyle='#ffffff0d';
  ctx.beginPath();
  for(let i=-30;i<=30;i+=2){
    ctx.moveTo(x(i),0);ctx.lineTo(x(i),160);ctx.moveTo(0,y(i));ctx.lineTo(256,y(i));
  }
  ctx.stroke();
  const small=canvas.clientWidth<180;
  ctx.font=small?'bold 15px system-ui':'bold 12px system-ui';ctx.textAlign='center';
  const obstacles=walkObstacles(WORKSHOP.id);
  for(const o of obstacles){
    const station=STATION_DEFS.find(s=>s.position===o.center);
    const a=x(o.center[0]),b=y(o.center[2]);
    const sled=o===obstacles.at(-1);
    ctx.fillStyle=sled?'#ab3945':station?station.color:'#335557';
    ctx.beginPath();ctx.roundRect(a-o.width*scale/2,b-o.depth*scale/2,o.width*scale,o.depth*scale,3);ctx.fill();
    if(sled){ctx.fillStyle='#fff2c9';ctx.fillText('Sleigh',a,b+4);}
  }
  const route=(points:Vec3[],color:string)=>{
    ctx.strokeStyle=color;ctx.lineWidth=1.8;ctx.setLineDash([4,3]);ctx.beginPath();
    for(const p of points)ctx.lineTo(x(p[0]),y(p[2]));
    ctx.stroke();ctx.setLineDash([]);
  }
  for(const {role,plan} of crew?.tracks??[]){
    const m=plan.moves[0];route([...m.approach,...m.route],ELVES.find(e=>e.role===role)!.color);
  }
  for(const {worker,path} of crew?.stations??[])route(path,worker.color);
  ctx.save();
  ctx.font=small?'bold 16px system-ui':'bold 13px system-ui';
  ctx.textBaseline='middle';
  workcells.forEach(({position:[a,,b],color},i)=>{
    ctx.beginPath();ctx.arc(x(a),y(b),small?10:8,0,Math.PI*2);
    ctx.fillStyle='#0a1c2a';ctx.fill();ctx.strokeStyle=color;ctx.lineWidth=2;ctx.stroke();
    ctx.fillStyle='#fff';ctx.fillText(String(i+1),x(a),y(b)+.5);
  });
  ctx.restore();
  ctx.lineWidth=1.7;ctx.strokeStyle='#e7fff9';
  for(const e of ELVES){
    const [a,,b]=poses.get('elf-'+e.role)!;
    ctx.fillStyle=e.color;ctx.beginPath();ctx.arc(x(a),y(b),5,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.fillStyle='#fff';ctx.lineWidth=3;ctx.strokeStyle='#102337';
    const label=small?e.name[0]:e.name;
    ctx.strokeText(label,x(a),y(b)-9);ctx.fillText(label,x(a),y(b)-9);
    ctx.lineWidth=1.7;ctx.strokeStyle='#e7fff9';
  }
  ctx.save();ctx.translate(x(santa[0]),y(santa[2]));ctx.rotate(-heading*Math.PI/180);
  ctx.beginPath();ctx.moveTo(0,10);ctx.lineTo(7,-7);ctx.lineTo(0,-4);ctx.lineTo(-7,-7);ctx.closePath();
  ctx.fillStyle='#ff4248';ctx.fill();ctx.strokeStyle='white';ctx.lineWidth=2;ctx.stroke();ctx.restore();
}
