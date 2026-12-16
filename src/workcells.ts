import {Vector3} from 'three';
import type {Camera} from 'three';
import {MATERIALS,SHIPMENTS,STATION_DEFS} from './scenario.ts';
import type {Vec3} from './scenario.ts';

function centre(items:{position:Vec3}[]):Vec3{
  return [0,1,2].map(k=>items.reduce((sum,i)=>sum+i.position[k],0)/items.length) as Vec3;
}

/** Use one marker per area. Station vectors are updated in place by the layout importer. */
export const workcells=[
  ...(SHIPMENTS.length?[{name:'Receiving',position:centre(SHIPMENTS),color:'#8bd4ca'}]:[]),
  ...(MATERIALS.length?[{name:'Materials',position:centre(MATERIALS),color:'#c3cf94'}]:[]),
  ...STATION_DEFS.map(s=>({name:s.mapLabel??s.name,position:s.position,color:s.color}))
];

const ns='http://www.w3.org/2000/svg';
/** Project labels through the live orbit camera. The overlay never intercepts game input. */
export function workcellOverlay(host:HTMLElement){
  const layer=document.createElementNS(ns,'svg');
  layer.classList.add('workcell-labels');
  layer.setAttribute('role','img');
  layer.setAttribute('aria-label',workcells.map(w=>w.name).join(', '));
  host.after(layer);
  const markers=workcells.map((cell,i)=>{
    const g=document.createElementNS(ns,'g');
    const path=document.createElementNS(ns,'path');
    const dot=document.createElementNS(ns,'circle');
    const box=document.createElementNS(ns,'rect');
    const text=document.createElementNS(ns,'text');
    dot.setAttribute('r','3.4');dot.setAttribute('fill',cell.color);
    box.setAttribute('rx','7');
    text.textContent=(i+1)+'\u2002'+cell.name;
    g.append(path,dot,box,text);layer.append(g);
    return {cell,g,path,dot,box,text};
  });
  const map=host.parentElement?.querySelector<HTMLElement>('.mini-map');
  let last='';
  return {
    update(camera:Camera){
      if(host.parentElement?.dataset.mode!=='overview'){last='';return;}
      const w=host.clientWidth,h=host.clientHeight;
      const mapLeft=map?.offsetLeft??w;
      const mapBottom=map?map.offsetTop+map.offsetHeight:0;
      const key=[w,h,mapLeft,mapBottom,...camera.matrixWorldInverse.elements,...camera.projectionMatrix.elements].join();
      if(key===last)return;
      last=key;
      const compact=w<600||h<420;
      const width=compact?97:125,height=compact?22:28,step=height+5;
      const projected=markers.flatMap(marker=>{
        const p=new Vector3(...marker.cell.position);
        p.y+=.55;p.project(camera);
        const visible=Math.abs(p.x)<=1&&Math.abs(p.y)<=1&&Math.abs(p.z)<=1;
        marker.g.style.display=visible?'':'none';
        return visible?[{...marker,x:(p.x+1)*w/2,y:(1-p.y)*h/2}]:[];
      }).sort((a,b)=>a.x-b.x);
      const half=Math.ceil(projected.length/2);
      for(const [side,group] of [projected.slice(0,half),projected.slice(half)].entries()){
        if(!group.length)continue;
        group.sort((a,b)=>a.y-b.y);
        const mid=group.reduce((s,m)=>s+m.y,0)/group.length;
        const margin=compact?20:48;
        const edge=side?Math.max(...group.map(m=>m.x))+margin:Math.min(...group.map(m=>m.x))-margin-width;
        const left=side?Math.min(w-width-6,Math.max(w/2+3,edge))
                       :Math.max(6,Math.min(w/2-width-3,edge));
        const clearance=left+width>mapLeft?mapBottom+6:6;
        const top=Math.min(h-group.length*step-6,Math.max(clearance,mid-group.length*step/2));
        group.forEach(({path,dot,box,text,x,y},i)=>{
          const row=top+i*step,cy=row+height/2;
          path.setAttribute('d',`M${x},${y} L${side?left:left+width},${cy}`);
          dot.setAttribute('cx',String(x));dot.setAttribute('cy',String(y));
          box.setAttribute('width',String(width));box.setAttribute('height',String(height));
          box.setAttribute('x',String(left));box.setAttribute('y',String(row));
          text.setAttribute('x',String(left+7));text.setAttribute('y',String(cy+4));
          text.setAttribute('font-size',compact?'10':'13');
        });
      }
    },
    dispose(){layer.remove();}
  };
}
