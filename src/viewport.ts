import {workcellOverlay} from './workcells.ts';
import {PerspectiveCamera,WebGLRenderer} from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import type {Viewport,ViewportFrame} from 'open-industries/renderer';
import {createWorld,applyWorldPoses} from '../node_modules/open-industries/src/lib/world.ts';
import {updateCameraDepth} from '../node_modules/open-industries/src/lib/camera-depth.ts';

export type WorkshopViewport=Pick<Viewport,'setFrame'|'setCamera'|'dispose'>;

/** OI 0.2.0's public setFrame replaces the entire world. This fixed layout uses
 * the same installed OI world and pose functions for the lifetime of the scene. */
export function createViewport(host:HTMLElement,initial:ViewportFrame):WorkshopViewport{
  const world=createWorld(initial.instances.map(i=>i.asset),initial.room,-1,-1,initial.instances.map(i=>i.pose));
  const renderer=new WebGLRenderer({antialias:true});
  const camera=new PerspectiveCamera(45,1,.01,1000);
  camera.position.set(6,5,6);
  const canvas=renderer.domElement;
  canvas.style.display='block';
  host.appendChild(canvas);
  const labels=workcellOverlay(host);
  const controls=new OrbitControls(camera,canvas);
  let disposed=false,dirty=false;
  // Coalesce camera, orbit and pose changes into one draw before paint.
  function draw(){
    if(dirty||disposed)return;
    dirty=true;
    queueMicrotask(()=>{
      dirty=false;
      if(disposed||renderer.getContext().isContextLost())return;
      updateCameraDepth(camera,world.scene,controls.target);
      renderer.render(world.scene,camera);
      labels.update(camera);
    });
  }
  function resize(){
    const w=Math.max(1,Math.min(4096,host.clientWidth)),h=Math.max(1,Math.min(4096,host.clientHeight));
    renderer.setSize(w,h);
    camera.aspect=w/h;
    camera.updateProjectionMatrix();
    draw();
  }
  const observer=new ResizeObserver(resize);
  observer.observe(host);
  controls.addEventListener('change',draw);
  resize();
  let previous=initial;
  return {
    setFrame(next){
      if(next.sceneId!==initial.sceneId||next.instances.length!==initial.instances.length)throw new Error('Workshop layout changed.');
      next.instances.forEach(({id,asset,pose},index)=>{
        const old=previous.instances[index];
        if(id!==old.id||asset!==old.asset)throw new Error('Unexpected workshop instance.');
        if(pose!==old.pose)applyWorldPoses([world.groups[index]],[pose]);
      });
      previous=next;
      draw();
    },
    setCamera(position,target){
      camera.position.fromArray(position);
      controls.target.fromArray(target);
      controls.update();
      draw();
    },
    dispose(){
      disposed=true;
      observer.disconnect();labels.dispose();controls.dispose();world.dispose();
      renderer.dispose();renderer.forceContextLoss();canvas.remove();
    }
  };
}
