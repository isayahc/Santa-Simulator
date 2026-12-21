import * as T from 'three';
import { elf } from './figures.js';
import { ball, box, cone, gold, green, group, put, red, snow } from './primitives.js';

const navy = 0x10334a, teal = 0x147476, oak = 0xda955a, mint = 0x79f3d4;
const stages = ['Reading the wish', 'Sketching the parts', 'Testing the fit', 'Blueprint ready'];
const ease = (t) => T.MathUtils.smoothstep(t, 0, 1);

// This station only receives display data. The real order never waits on a scene.
export function researchLab(parent, tube, label) {
  const root = group(parent, -16.6, 2.45, -30);
  const room = group(root, 0, -2.45, 0);
  const sign = label(room, 'ELF R&D LAB', 0, 6.7, -1.9, 6.1);
  box(room, oak, 0, 0.1, 0, 8.6, 0.18, 6.5);
  box(room, teal, 0, 0.2, 0, 8.3, 0.04, 6.2);
  box(room, gold, 0, 0.23, 0, 8.05, 0.02, 5.95);
  box(room, navy, 0, 0.25, 0, 7.93, 0.03, 5.83);
  box(room, green, 0, 0.91, 0.53, 7.3, 1.31, 1.8);
  box(room, oak, 0, 1.64, 0.53, 7.7, 0.18, 2.15);
  box(room, gold, 0, 1.48, 0.53, 7.46, 0.06, 1.91);
  box(room, navy, 0, 0.91, 1.45, 2.88, 0.91, 0.08);
  for (const s of [-1,1]) {
    box(room, oak, s*3.25, 2.65, -2.1, 0.23, 4.8, 0.25);
    for (let i=0; i<2; i++) {
      box(room, teal, s*2.52, 0.62+i*0.56, 1.45, 1.93, 0.49, 0.11);
      box(room, gold, s*2.52, 0.62+i*0.56, 1.55, 0.4, 0.09, 0.14);
    }
    // Reference books and brass reading lamps.
    for (let i=0; i<3; i++) {
      const book = group(room, s*3.24, 1.81+i*0.17, 0.86);
      book.rotation.y = s*(i-1)*0.18;
      box(book, [red,teal,navy][i], 0,0,0, 0.74,0.17,0.56);
      box(book, snow, 0,0,0.015, 0.69,0.105,0.56);
    }
    tube(room, gold, s*3.46, 2.27, -0.17, 0.055, 1.12);
    tube(room, gold, s*3.25, 2.82, -0.17, 0.047, 0.52, 'x');
    box(room, red, s*3.02, 2.71, -0.17, 0.36,0.39,0.36, cone);
    box(room, 0xffe491, s*3.02, 2.51, -0.17, 0.22,0.13,0.22, ball);
  }

  // Drafting board. Repaint only when a stage or order changes.
  const paper = document.createElement('canvas');
  paper.width = 1200;
  paper.height = 400;
  const ctx = paper.getContext('2d');
  const map = new T.CanvasTexture(paper);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  box(room, oak, 0, 4.54, -2, 7.98, 2.82, 0.27);
  box(room, gold, 0, 4.54, -1.85, 7.78, 2.62, 0.04);
  put(room, new T.Mesh(new T.PlaneGeometry(7.65, 2.55),
    new T.MeshBasicMaterial({ map })), 0, 4.54, -1.8);
  const lamps = stages.map((_,i) => box(room, mint, (i-1.5)*0.61, 0.92, 1.54, 0.16,0.16,0.1, ball));
  const crew = [-1,1].map((s,i) => {
    const x = s*2.02;
    box(room, navy, x, 0.44, -0.92, 1.56, 0.37, 1.21);
    const worker = elf(room, x, 0.63, -0.82, i ? red : teal, 'bench');
    worker.scale.setScalar(1.52);
    worker.rotation.y = -s*0.22;
    const pad = group(room, x, 1.755, 0.44);
    pad.rotation.y = -s*0.15;
    box(pad, i ? snow : 0x2369a2, 0,0,0, 1.23,0.035,1.43);
    for(let j=0;j<5;j++) box(pad, i ? teal : snow, 0,0.022,j*0.21-0.43,0.87,0.01,0.019);
    const pencil = group(worker.hands[1-i], 0,0,0.55);
    pencil.rotation.z = s*0.31;
    tube(pencil, gold, 0,0.08,0, 0.034,0.42);
    tube(pencil, red, 0,0.31,0, 0.038,0.08);
    return worker;
  });

  const letter = group(room);
  box(letter, 0xffecd3, 0,0,0, 1.26,0.8,0.06);
  for (const s of [-1,1]) box(letter, oak, s*0.3,0.14,0.04, 0.77,0.025,0.02).rotation.z = s*0.65;
  tube(letter, red, 0,-0.07,0.06, 0.135,0.064,'z');
  tube(letter, gold, 0,-0.07,0.098, 0.066,0.018,'z');
  tube(room, navy, 0,1.85,0.65, 1.08,0.24);
  tube(room, mint, 0,1.99,0.65, 1,0.05);
  tube(room, teal, 0,2.04,0.65, 0.92,0.06);
  const display = group(room,0,2.99,0.65);
  const outline = new T.MeshBasicMaterial({ color: mint, wireframe: true, transparent: true, opacity: 0.48 });
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let sketch;
  let ticket, stage = -1, time = 0, pieces = [], row = -1;

  function drawBoard() {
    ctx.fillStyle = '#0b385a';
    ctx.fillRect(0,0,1200,400);
    ctx.fillStyle = '#195071';
    for (let n=0;n<1200;n+=40) {
      ctx.fillRect(n,0,2,400);
      ctx.fillRect(0,n,1200,2);
    }
    function line(text,x,y,size,color,width) {
      ctx.fillStyle = color;
      ctx.font = 'bold '+size+'px system-ui';
      ctx.fillText(text,x,y,width);
    }
    line('ELF R&D   /   '+(ticket?.id || 'NORTH POLE'),48,77,40,'#ffd16d',760);
    line(ticket?.name || 'Wish research lab',46,179,78,'#fff7e3',755);
    line(ticket ? stages[stage] : 'Ask Santa for a toy',48,258,49,'#88f2dc',760);
    if (ticket) {
      const [part, qty, grams] = ticket.rows[Math.max(0,row)];
      const detail = row < 0 ? ticket.count+' pieces   /   '+ticket.grams+' g'
        : part+'   /   '+qty+' × '+grams+' g';
      line(detail,48,337,39,'#cce8ff',710);
      ctx.drawImage(ticket.photo,839,48,325,278);
      ctx.strokeStyle = '#78e2d9';
      ctx.lineWidth = 4;
      ctx.strokeRect(839,48,325,278);
    } else {
      line('01   Read',846,109,45,'#f6d38d',320);
      line('02   Sketch',846,194,45,'#f6d38d',320);
      line('03   Test',846,279,45,'#f6d38d',320);
    }
    lamps.forEach((lamp,i) => lamp.scale.setScalar(i<=stage ? 0.16 : 0.066));
    map.needsUpdate = true;
  }

  function start(order) {
    if (order.id !== ticket?.id) {
      display.clear();
      const model = order.model.clone();
      model.visible = true;
      model.traverse(node => node.layers.set(0));
      const bounds = new T.Box3().setFromObject(model);
      const size = bounds.getSize(new T.Vector3());
      model.position.sub(bounds.getCenter(new T.Vector3()));
      display.scale.setScalar(1.78 / Math.max(size.x,size.y,size.z));
      display.add(model);
      // Share geometry with the preview, leaving the production model untouched.
      sketch = model.clone();
      sketch.traverse(node => { if (node.isMesh) node.material = outline; });
      display.add(sketch);
      pieces = model.children.map(node => ({ node, home:node.position.clone() }));
    }
    ticket = order;
    time = 0;
    stage = -1;
    update(0);
  }

  function update(dt) {
    time += dt;
    const t = reduced.matches ? 12 : time;
    const next = !ticket ? -1 : t < 2 ? 0 : t < 5 ? 1 : t < 9 ? 2 : 3;
    const reading = next === 1 || next === 2 ? Math.floor((t-2)/7*ticket.rows.length) : -1;
    if (stage !== next || row !== reading) {
      row = reading;
      stage = next;
      drawBoard();
    }
    letter.visible = stage === 0;
    const land = ease(t/1.35);
    letter.position.set(-3.8*(1-land), 2.75+1.35*(1-land)+0.6*Math.sin(land*Math.PI), 0.74);
    letter.rotation.z = (1-land)*0.53;
    letter.scale.setScalar(1-ease((t-1.5)*2));
    crew.forEach((worker,i) => {
      const writing = stage === 1 || stage === 2;
      const wave = Math.sin(t*8+i);
      worker.rotation.x = 0.035 + (writing ? 0.072+0.021*wave : 0);
      worker.hands[1-i].rotation.x = writing ? -0.27+0.045*wave : -0.48;
      worker.hands[1-i].rotation.y = writing ? 0.26*Math.sin(t*5+i) : 0;
      worker.hands[i].rotation.x = -0.14 - (stage === 3 ? 0.85*Math.max(0,1-Math.abs(t-9.6)) : 0);
    });
    display.visible = stage >= 1;
    if (!display.visible) return;
    sketch.visible = stage === 1 || (stage === 2 && t < 8.7);
    outline.opacity = 0.46 * ease((t-2)/1.8) * (1-ease((t-5)/3.7));
    display.rotation.y = -0.48 + 0.5*Math.sin((t-9)*0.9);
    display.position.y = 3.02+0.06*Math.sin(t*2);
    for (const [i,{node,home}] of pieces.entries()) {
      const progress = ease((t-5-2.6*i/pieces.length)/1.35);
      node.position.copy(home);
      node.position.y += (1-progress)*0.85;
      node.position.x += (i%2 ? 1 : -1)*(1-progress)*0.74;
      node.visible = progress > 0;
      node.scale.setScalar(Math.max(0.001, progress));
    }
  }
  drawBoard();
  update(0);
  return {root, sign, start, update, status:()=>stages[stage] || 'Waiting for a wish'};
}
