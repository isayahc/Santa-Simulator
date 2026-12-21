import * as T from 'three';
import { compile } from '../../lib/assembly.js';
import { paint } from '../../lib/blueprints.js';
import { box, group, ball, cube, cone } from './primitives.js';

const shapes = { ball, block:cube, cone, barrel:new T.CylinderGeometry(1,1,1,20) };
const volume = { ball:Math.PI/6, block:1, cone:Math.PI/12, barrel:Math.PI/4 };

// Every group is one independently weighed assembly. Dimensions are in workshop units (6 cm).
export function buildToy(plan) {
  const model = new T.Group();
  const {toy,shape,sides,top,material,size} = plan;
  const main = paint[plan.color], trim = paint[plan.trim], dark = 0x192036, cream = 0xfff3cc;
  const w = size === 'wide' ? 1.12 : size === 'small' ? .82 : 1;
  const h = size === 'tall' ? 1.09 : size === 'small' ? .82 : 1;
  const both = [-1,1];
  let part;
  function piece(name, x,y,z, stock=material) {
    part = group(model,x*w,y*h,z*w);
    part.userData = {name, stock, cc:0};
  }
  function add(type, color, x,y,z, a,b,c, tilt=0) {
    const r = type === 'block' ? 1 : .5;
    const mesh = box(part,color,x*w,y*h,z*w,a*w*r,b*h*(type==='ball'?.5:1),c*w*r,shapes[type]);
    mesh.rotation.z = tilt;
    part.userData.cc += volume[type]*a*b*c*w*w*h*216;
    return mesh;
  }
  if (plan.type === 'assembly') {
    const parts = compile(plan);
    if (!parts) throw Error('Invalid assembly');
    for (const {role,at,size:[x,y,z],stock,color,shape} of parts) {
      piece(role[0].toUpperCase()+role.slice(1), ...at, stock);
      const tint = paint[color];
      if (shape === 'pair') {
        const radius = Math.min(y/2,x/4);
        for (const sign of both) {
          const cx = sign*(x/2-radius);
          for (const [c,factor,depth] of [[tint,2,.75],[paint.silver,1.5,.85],[dark,.45,1]])
            add('barrel',c,cx,0,0,radius*factor,z*depth,radius*factor).rotation.x = Math.PI/2;
        }
      } else if (shape === 'truss') {
        add('block',tint,0,y*.42,0,x,y*.16,z*.48);
        for (const sign of both) {
          add('block',tint,sign*x*.45,0,0,x*.1,y,z*.5);
          add('block',tint,sign*x*.21,0,0,x*.085,Math.hypot(x*.42,y*.8),z*.46,
            -sign*Math.atan2(x*.42,y*.8));
        }
        add('block',tint,0,-y*.39,0,x,y*.22,z);
      } else if (shape === 'tripod') {
        for (let i=0;i<3;i++) {
          const a = i*2*Math.PI/3;
          const leg = add('barrel',tint,Math.sin(a)*x*.19,0,Math.cos(a)*z*.19,
            x*.11,y*1.04,z*.11);
          leg.rotation.order = 'YXZ';
          leg.rotation.y = a;
          leg.rotation.x = -.37;
        }
      } else if (shape === 'bar') {
        add('block',tint,0,0,0,x*.52,y,z*.13);
        add('block',tint,0,y*.4,0,x,y*.2,z);
      } else if (shape === 'roller') {
        add('barrel',tint,0,0,0,y,x,z,Math.PI/2);
      } else if (shape === 'disc') {
        add('barrel',tint,0,0,0,x,z,y).rotation.x = Math.PI/2;
      } else if (role === 'handle' && !plan.layout) {
        for (const s of both) add('block',tint,s*x*.4,0,0,x*.2,y,z);
        add('block',tint,0,y*.35,0,x,y*.3,z);
      } else {
        add(({box:'block',drum:'barrel',ball:'ball',cone:'cone'})[shape],tint,0,0,0,x,y,z);
      }
      // The designer specifies each visible feature of a detailed layout.
      if (plan.layout) continue;
      // Construction detail stays with its parent when weighed and exploded.
      if (role === 'motor' || role === 'hose') {
        for(let i=-2;i<=2;i++) {
          const rib = i%2 ? dark : paint.silver;
          if (shape==='drum') add('barrel',rib,0,i*y*.18,0,x*1.04,y*.055,z*1.04);
          else if (shape==='disc') add('barrel',rib,0,0,i*z*.18,x*1.04,z*.055,y*1.04).rotation.x = Math.PI/2;
          else if (shape==='roller') add('barrel',rib,i*x*.18,0,0,y*1.04,x*.055,z*1.04,Math.PI/2);
        }
      }
      if (role === 'dial' || role === 'wheel' || role === 'gear')
        add('barrel',dark,0,0,z*.5,x*.45,z*.2,y*.45).rotation.x = Math.PI/2;
      if (role === 'lens' || role === 'eyepiece') {
        if (shape==='disc') add('barrel',dark,0,0,z*.5,x*.76,z*.1,y*.76).rotation.x=Math.PI/2;
        else add('barrel',dark,role==='lens'?x*.5:-x*.5,0,0,y*.76,x*.1,z*.76,Math.PI/2);
      }
      if (role === 'body') {
        add('block',dark,0,0,z*.48,x*.58,y*.28,z*.04);
        for (let i=-1;i<=1;i++) add('block',paint.silver,i*x*.15,0,z*.502,x*.065,y*.2,z*.01);
      }
      if (role === 'keys')
        for(let i=-3;i<=3;i++) for(let j=-1;j<=1;j++)
          add('block',dark,i*x*.14,y*.53,j*z*.3,x*.11,y*.15,z*.24);
      if (role === 'valve') add('block',dark,0,y*.45,0,x*1.35,y*.24,z*.33);
    }
    return model;
  }
  if (toy === 'pizza') {
    piece('Crust',0,.12,0);
    add('barrel',0xb35d27,0,0,0,1.85,.24,1.85);
    piece('Sauce',0,.24,0,'felt');
    add('barrel',0xad2022,0,0,0,1.69,.06,1.69);
    piece('Cheese',0,.29,0,'felt');
    add('barrel',main,0,0,0,1.59,.06,1.59);
    piece('Toppings',0,.345,0,'felt');
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3;
      add('barrel',trim,.52*Math.cos(a),0,.52*Math.sin(a),.31,.055,.31);
      add('block',0x38a54d,.35*Math.cos(a+.5),0,.35*Math.sin(a+.5),.09,.07,.16).rotation.y=a;
    }
    add('barrel',trim,0,0,0,.31,.055,.31);
  } else if (toy === 'castle') {
    piece('Gatehouse',0,.39,0);
    add('block',main,0,0,0,1.4,.78,.76);
    add('block',dark,0,-.13,.39,.36,.52,.05);
    add('ball',dark,0,.11,.39,.36,.36,.07);
    for(const s of both){
      piece(s<0?'West tower':'East tower',s*.65,.52,0);
      add('barrel',main,0,0,0,.48,1.04,.48);
      add('block',dark,0,.23,.24,.1,.23,.04);
      add('cone',trim,0,.74,0,.63,.55,.63);
    }
    piece('Keep',0,1,-.13);
    add('block',main,0,0,0,.62,.68,.5);
    add('cone',trim,0,.49,0,.84,.45,.76);
  } else if (['dragon','dinosaur','unicorn','bear','bird','rabbit','fish'].includes(toy)){
    piece('Body',0,.65,-.09);
    add(shape==='block'?'block':'ball',main,0,0,0,.93,.94,1.08);
    add('ball',cream,0,-.05,.3,.75,.79,.57);
    piece('Head',0,1.17,.29);
    add('ball',main,0,0,0,.95,.79,.79);
    for(const s of both){
      add('ball',dark,s*.215,.045,.338,.117,.166,.106);
      add('ball',cream,s*.215+.014,.08,.385,.037,.052,.028);
    }
    add('ball',toy==='bird'?trim:cream,0,-.12,.376,.52,.293,.36);
    for(const s of both) add('ball',dark,s*.106,-.105,.548,.045,.055,.025);
    piece('Tail',0,.5,-.64);
    add('cone',main,0,.05,0,.5,.77,.48).rotation.x=-.98;
    if(toy==='dinosaur') for(let i=0;i<4;i++) add('cone',trim,0,.41+i*.13,i*.21,.27,.36,.26);
    if(toy!=='fish'){
      piece('Paws',0,.18,.18);
      for(const s of both) add('ball',trim,s*.325,0,0,.41,.36,.58);
    }
  } else {
    piece('Base',0,.185,0);
    add('barrel',trim,0,0,0,.91,.29,.91);
    piece('Core',0,.77,0);
    add(toy==='rocket'?'barrel':shape,main,0,0,0,.84,1,.84);
    piece(toy==='rocket'?'Nose':'Cap',0,1.44,0);
    add(toy==='rocket'?'cone':'ball',trim,0,0,0,.9,toy==='rocket'?.62:.49,.9);
    piece('Lens',0,.83,.414,'wire');
    add('ball',cream,0,0,0,.46,.46,.13);
    add('ball',dark,0,0,.056,.363,.363,.09);
    add('ball',0x79eaff,.06,.06,.094,.12,.12,.04);
  }
  if(sides!=='none'){
    piece(sides,0,sides==='wheels'?.24:.75,0,sides==='wings'?'felt':'wire');
    for(const s of both){
      if(sides==='wheels'){
        for(const z of [-.29,.29]){
          add('barrel',dark,s*.47,0,z,.48,.2,.48,Math.PI/2);
          add('barrel',trim,s*.58,0,z,.26,.06,.26,Math.PI/2);
        }
      }else if(sides==='wings'||sides==='fins'){
        const up=sides==='wings'?1:-1;
        for(let i=0;i<3;i++) add('ball',i===1?main:trim,s*(.64-i*.049),up*(.31-i*.18),-.17,.31,.94-i*.11,.28,-s*.87*up);
      }else {
        add(sides==='pods'?'barrel':'ball',trim,s*.54,0,0,.34,.79,.36,s*.33);
      }
    }
  }
  if(top!=='none'){
    const y=toy==='castle'?1.67:toy==='rocket'?1.69:model.children[1].userData.name==='Head'?1.49:1.64;
    piece(top,0,y,y===1.49?.28:toy==='castle'?-.13:0,'wire');
    if(top==='flag'){
      add('barrel',dark,0,.11,0,.045,.56,.045);
      add('block',trim,.158,.27,0,.32,.2,.05);
    }else if(top==='star'){
      for(let i=0;i<5;i++) add('cone',trim,0,.13,0,.16,.49,.16,i*Math.PI*2/5);
    }else if(top==='dome') add('ball',main,0,0,0,.36,.35,.36);
    else if(toy==='unicorn') add('cone',trim,0,.11,.13,.22,.61,.22);
    else {
      for(const s of both) add(top==='ears'?'ball':'cone',trim,s*.242,.078,0,.24,toy==='rabbit'?.7:.39,.21,-s*.28);
      if(top==='crown'){
        add('barrel',trim,0,0,0,.61,.19,.61);
        add('cone',trim,0,.15,0,.28,.42,.28);
      }
    }
  }
  return model;
}
