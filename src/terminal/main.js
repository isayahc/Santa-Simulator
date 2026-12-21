import { CUSTOM, valid, product } from '../../lib/blueprints.js';
import { researchLab } from './research.js';
import { compile } from '../../lib/assembly.js';
import { buildToy } from './custom.js';
import { catalog as originals, reply } from '../../lib/wishes.js';
import { createDispatch } from './dispatch.js';
import { phoneRig, listenForTexts } from './phone.js';
import { buildBay, buildSupports, buildLift, poseLift, updateShutter, intakePose } from './dock.js';
import * as T from 'three';
import loadMujoco from '@mujoco/mujoco';
import mujocoUrl from '@mujoco/mujoco/mujoco.wasm?url';
import polarUrl from './polar.wasm?url';
import dockXml from './dock.xml?raw';
import coastline from './coastline.png';
import corridors from './corridors.json';
import { elf, makeSuit, suitRed, suitDark, mittenSleeve, facets, weldSuit } from './figures.js';
const $ = (s) => document.getElementById(s),
  R = new T.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' }),
  S = new T.Scene(),
  C = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 300),
  Y = new T.Group(),
  G = new T.Group(),
  V = T.Vector3;
document.body.appendChild(R.domElement);
R.setPixelRatio(Math.min(devicePixelRatio, 1.6));
S.add(Y, G, new T.HemisphereLight(0xfffaff, 0x9ec9ff, 1.85));
let sun = new T.DirectionalLight(0xffeed3, 2.1);
sun.position.set(-20, 40, 15);
S.add(sun);
import {
  snow,
  red,
  blue,
  gold,
  green,
  ice,
  wood,
  colors,
  names,
  mats,
  cube,
  ball,
  cone,
  put,
  group,
  box,
} from './primitives.js';
function label(p, str, x, y, z, w = 4) {
  let a = document.createElement('canvas');
  a.width = 512;
  a.height = 104;
  let ctx = a.getContext('2d');
  ctx.fillStyle = '#08243be8';
  ctx.beginPath();
  ctx.roundRect(0, 0, 512, 104, 40);
  ctx.fill();
  ctx.font = 'bold 49px Arial';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'white';
  ctx.fillText(str, 256, 70, 466);
  let map = new T.CanvasTexture(a);
  map.colorSpace = T.SRGBColorSpace;
  let o = put(p, new T.Sprite(new T.SpriteMaterial({ map, depthTest: false })), x, y, z);
  o.scale.set(w, w * 0.203, 1);
  o.renderOrder = 4;
  return o;
}
function crate(p, x, y, z, i) {
  let o = group(p, x, y, z);
  box(o, colors[i % 3], 0, 0.47, 0, 1.24, 0.94, 1);
  for (let a of [-0.4, 0.4]) box(o, i < 3 ? wood : snow, a, 0.48, 0, 0.1, 0.98, 1.03);
  if (i < 3) box(o, wood, 0, 0.48, 0.51, 1.37, 0.09, 0.04).rotation.z = 0.54;
  return o;
}
let seed = 74;
function rand() {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}
box(Y, 0x174e67, 0, -1.65, 0, 260, 1, 260);
box(Y, ice, 0, -0.85, -4, 34, 1.45, 19);
box(Y, snow, 0, -0.15, -4, 34, 0.3, 19);
for (let i = 0; i < 210; i++) {
  let x = rand() * 94 - 47,
    z = rand() * 80 - 40;
  if (Math.abs(x) < 48 && z < 64 && z > -16) continue;
  box(
    Y,
    i % 6 ? 0x30657b : snow,
    x,
    -1.14,
    z,
    rand() * 2 + 0.4,
    i % 6 ? 0.02 : 0.36,
    i % 6 ? 0.09 : 1.3,
  );
}
function pine(x, z, h) {
  box(Y, wood, x, 0.5, z, 0.35, 1, 0.35);
  for (let j = 0; j < 3; j++) {
    let r = h * (0.31 - j * 0.055);
    box(Y, green, x, h * (0.37 + 0.21 * j), z, r, h * 0.53, r, cone);
    box(Y, snow, x, h * (0.43 + 0.21 * j), z, r * 0.9, h * 0.46, r * 0.9, cone);
  }
}

for (let x of [-25.6, 25.6]) for (let z of [-8, -4, 0, 4]) pine(x, z, 2 + rand() * 2);
const routes = [
  ['Québec', 48, -71, 'Pip'],
  ['Patagonia', -46, -70, 'Nell'],
  ['Zambia', -13, 28, 'Otto'],
  ['Finland', 64, 26, 'Liv'],
  ['Mongolia', 47, 104, 'Bo'],
  ['Japan', 36, 139, 'Yuki'],
].map(([place, lat, lon, elf], i) => ({
  place,
  lat,
  lon,
  elf,
  i,
  enabled: true,
  t: [0.98, 0.58, 0.25, 0.4, 0.97, 0.8][i],
  duration: 24 + (90 - lat) * 0.16,
  status: 'Inbound',
}));
const yardLights = group(Y);
for (let xx of [-5, 5])
  for (let zz of [0, 3]) {
    box(yardLights, blue, xx, 1.25, zz, 0.14, 2.5, 0.14);
    box(yardLights, gold, xx, 2.55, zz, 0.44, 0.62, 0.44);
    box(yardLights, blue, xx, 2.97, zz, 0.48, 0.31, 0.48, cone);
  }
let stock = [0, 0, 0, 0, 0, 0],
  jobs = [0, 0, 0],
  made = 0,
  received = 0,
  assembly = 0,
  lanes = [],
  ships = [],
  slices = [],
  outputs = [];
for (let j = 0; j < 3; j++) {
  let x = (j - 1) * 16,
    k = [red, green, blue][j],
    h = group(Y, x, 0, -7);
  const shutter = buildBay(h, k);
  let tri = new T.Shape();
  tri.moveTo(-3.9, 0);
  tri.lineTo(0, 2.75);
  tri.lineTo(3.9, 0);
  tri.closePath();
  box(h, k, 0, 3.35, -2.5, 1, 1, 1, new T.ExtrudeGeometry(tri, { depth: 5, bevelEnabled: false }));
  for (let s of [-1, 1]) {
    box(h, snow, s * 2.1, 4.68, 0, 5.35, 0.33, 5.8).rotation.z = -s * 0.615;
    box(h, snow, s * 3.73, 1.7, 2.52, 0.24, 3.5, 0.22);
    box(h, blue, s * 2.57, 1.72, 2.53, 1.52, 1.52, 0.14);
    for (let a of [-1, 1])
      for (let b of [-1, 1])
        box(h, 0xffcd68, s * 2.57 + a * 0.34, 1.72 + b * 0.34, 2.62, 0.59, 0.61, 0.1);
  }

  box(h, red, 2.8, 4.65, -1, 0.8, 2.5, 0.9);
  box(h, snow, 2.8, 5.9, -1, 1, 0.2, 1.1);
  for (let m = -6; m <= 6; m++) {
    let lamp = box(
      h,
      [gold, red, green][(m + 6) % 3],
      m * 0.59,
      5.79 - Math.abs(m) * 0.41,
      2.91,
      0.12,
      0.12,
      0.12,
      ball,
    );
  }
  label(h, ['01   WOOD', '02   TEXTILE', '03   METAL'][j], 0, 6.9, 0, 5.6);
  box(Y, 0x819fb3, x, 0.016, 0.5, 4, 0.025, 9.8);
  box(Y, 0x526779, x, 0.012, 8.95, 4, 0.035, 8.1);
  for (let s of [-1, 1])
    for (let z = -3; z < 13; z += 1.2) box(Y, snow, x + s * 1.78, 0.048, z, 0.09, 0.024, 0.66);
  let e = elf(Y, x, 0, 8, k, 'lift'),
    cargo = group(Y);
  lanes.push({ e, h, shutter, cargo, x, r: null, time: 0 });
  let b = group(Y, x, -1, 14);
  ships.push(b);
  for (let n = 0; n < 6; n++) {
    let o = crate(Y, x + 2.9 + (n % 2) * 1.4, 0, -2 + Math.floor(n / 2) * 1.3, j + 3);
    slices.push(o);
  }
}

function point(lat, lon, r = 10) {
  let a = (lat * Math.PI) / 180,
    b = (lon * Math.PI) / 180;
  return new V(r * Math.cos(a) * Math.sin(b), r * Math.sin(a), r * Math.cos(a) * Math.cos(b));
}
let map = new T.TextureLoader().load(coastline);
map.colorSpace = T.SRGBColorSpace;
const earth = new T.Mesh(new T.SphereGeometry(10, 180, 120), new T.MeshBasicMaterial({ map }));
earth.rotation.y = -Math.PI / 2;
G.add(earth);
function line(points, c, opacity) {
  G.add(
    new T.Line(
      new T.BufferGeometry().setFromPoints(points),
      new T.LineBasicMaterial({ color: c, transparent: true, opacity }),
    ),
  );
}
for (let a = -75; a <= 75; a += 15)
  line(
    Array.from({ length: 181 }, (_, i) => point(a, i * 2, 10.01)),
    0xddeeff,
    0.2,
  );
for (let a = 0; a < 360; a += 15)
  line(
    Array.from({ length: 91 }, (_, i) => point(i * 2 - 90, a, 10.01)),
    0xddeeff,
    0.19,
  );
label(G, 'NORTH POLE  /  01', 0, 11.35, 0, 4.3);
box(G, gold, 0, 10, 0, 0.34, 0.34, 0.34, ball);

function segmentPath(nodes) {
  const vectors = nodes.map(([lat, lon]) => point(lat, lon, 1)),
    dist = [0],
    points = [vectors[0].clone().multiplyScalar(10.05)];
  for (let i = 1; i < nodes.length; i++) {
    const a = vectors[i - 1],
      b = vectors[i],
      angle = a.angleTo(b);
    dist.push(dist.at(-1) + angle);
    const count = Math.ceil((angle * 180) / Math.PI);
    for (let j = 1; j <= count; j++)
      points.push(
        a
          .clone()
          .lerp(b, j / count)
          .normalize()
          .multiplyScalar(10.05),
      );
  }
  return {
    points,
    nm: dist.at(-1) * 3440.065,
    at(t) {
      let s = t * dist.at(-1),
        i = 1;
      while (i < dist.length - 1 && dist[i] < s) i++;
      const arc = dist[i] - dist[i - 1],
        u = s - dist[i - 1];
      return vectors[i - 1]
        .clone()
        .multiplyScalar(Math.sin(arc - u))
        .addScaledVector(vectors[i], Math.sin(u))
        .normalize()
        .multiplyScalar(10.08);
    },
  };
}
for (let r of routes) {
  const [port, via, inland, sea] = corridors[r.i];
  r.port = port;
  r.via = via;
  const land = segmentPath([[r.lat, r.lon], ...inland, sea[0]]);
  const gate = sea.findIndex(([a]) => a >= 73);
  const open = segmentPath(sea.slice(0, gate + 1)),
    ice = segmentPath(sea.slice(gate));
  r.nm = Math.round(open.nm + ice.nm);
  const haul = land.nm / 30,
    water = open.nm / 16,
    escort = ice.nm / 6,
    hours = haul + water + escort;
  r.duration = hours * 0.22;
  r.board = haul / hours;
  r.arctic = (haul + water) / hours;
  r.path = (t) =>
    t < r.board
      ? land.at(t / r.board)
      : t < r.arctic
        ? open.at((t - r.board) / (r.arctic - r.board))
        : ice.at((t - r.arctic) / (1 - r.arctic));
  const road = new T.Line(
    new T.BufferGeometry().setFromPoints(land.points),
    new T.LineDashedMaterial({ color: 0xffbd57, dashSize: 0.085, gapSize: 0.046 }),
  );
  road.computeLineDistances();
  G.add(road);
  line(open.points, 0x91f4ff, 0.98);
  line(ice.points, 0xf0fbff, 0.97);
  const path = new T.CurvePath();
  const pts = [...open.points, ...ice.points.slice(1)];
  for (let i = 1; i < pts.length; i++) path.add(new T.LineCurve3(pts[i - 1], pts[i]));
  const highlight = new T.Mesh(
    new T.TubeGeometry(path, Math.max(300, Math.ceil(r.nm / 4)), 0.032, 5, false),
    new T.MeshBasicMaterial({ color: 0xffcf69 }),
  );
  G.add(highlight);
  r.highlight = highlight;
  highlight.visible = false;
  r.harbor = box(G, 0xffffff, ...open.at(0).toArray(), 0.104, 0.104, 0.104, ball);
  let v = r.path(0);
  r.origin = box(G, 0xffa642, ...v.toArray(), 0.145, 0.145, 0.145, ball);
  r.pin = label(
    G,
    r.place,
    ...v
      .clone()
      .multiplyScalar(1.09)
      .add(new V(0, r.i === 1 ? -0.48 : 0.55, 0))
      .toArray(),
    3.2,
  );
  r.dot = box(G, gold, 0, 0, 0, 0.13, 0.13, 0.13, ball);
}
let workshop = false;
let focus = null;
let globe = false,
  yaw = 0.49,
  pitch = 0.67,
  zoom = 1,
  rate = 2,
  paused = false,
  elapsed = 0;
function followedLift() {
  return focus?.job === 'Lift' || focus?.type === 'lift' ? focus.l : null;
}
function camera() {
  // Keep the projection clear of the full scene. Hide only whole occluders.
  const lift = followedLift();
  let ratio = innerWidth / innerHeight,
    size = (globe ? 28 : workshop ? 43 : 91) / zoom;
  size = Math.max(size, (globe ? 26 : workshop ? 56 : 93) / ratio / zoom);
  C.left = (-size * ratio) / 2;
  C.right = -C.left;
  C.top = size / 2;
  C.bottom = -C.top;
  const invite = $('santaInvite');
  const showInvite = focus?.type === 'santa' && invite.hasAttribute('href') &&
    $('wishCard').hidden && $('orderCard').hidden && $('panel').hidden;
  if (invite.hidden === showInvite) invite.hidden = !showInvite;
  if (showInvite) {
    // Project the tip of Santa's hat in the centered orthographic view.
    const hat = (1.74 * focus.obj.scale.y - 2.08) * Math.cos(pitch);
    const top = innerWidth <= 520 ? 198 : innerWidth <= 780 ? 174 : innerWidth <= 1250 ? 132 : 84;
    const anchor = Math.max(top + 78, innerHeight * (0.5 - hat / size));
    C.top = hat + size * anchor / innerHeight;
    C.bottom = C.top - size;
    invite.style.top = Math.round(anchor - 12) + 'px';
  }
  // Leave room below Santa for the wish desk on portrait phones.
  if (focus?.type === 'santa' && innerWidth <= 600 && innerHeight > innerWidth && !$('wishCard').hidden) {
    C.top -= size * 0.13;
    C.bottom -= size * 0.13;
  }
  C.updateProjectionMatrix();
  let target =
    focus && !globe
      ? focus.obj
          .getWorldPosition(new V())
          .add(
            new V(
              0,
              focus.type === 'santa'
                ? 2.08
                : focus.type === 'elf'
                  ? 1.14
                  : focus.type === 'site'
                    ? 2
                    : focus.type === 'ship'
                      ? 2.3
                      : focus.obj === toyBench
                        ? 1.85
                        : 0.65,
              0,
            ),
          )
      : new V(0, globe ? 0 : 1, globe ? 0 : workshop ? -23 : 21);
  let offset = 0;
  if (lift) {
    target.set(lift.axis + 0.36, 1.28, lift.car.position.z);
    offset = -0.64 * T.MathUtils.smoothstep(target.z, 5.5, 11);
  }
  if (focus?.type === 'site' && focus.l) target.set(focus.l.x, 1.6, -4.2);
  // Put the lab camera inside the workshop, clear of foreground warehouses.
  const distance = focus?.type === 'lab' ? 5.9 : 85;
  C.position.copy(point((pitch * 180) / Math.PI, ((yaw - offset) * 180) / Math.PI, distance)).add(target);
  C.lookAt(target);
  for (let r of routes) {
    r.highlight.visible = focus?.route === r;
    r.pin.visible = r.pin.position.dot(C.position) > 0;
  }
}
function highlightView() {
  const active = focus?.type === 'lab' ? 'labView' : focus?.type === 'santa' ? 'santa' : globe ? 'world' : workshop ? 'shop' : 'yard';
  for (const id of ['yard', 'shop', 'world', 'santa', 'labView']) {
    $(id).classList.toggle('on', id === active);
    $(id).setAttribute('aria-pressed', String(id === active));
  }
}
function reset() {
  focus = null;
  highlightView();
  $('detail').hidden = true;
  $('pick').value = '';
  yaw = globe ? -0.32 : workshop ? 0.13 : 0.37;
  pitch = globe ? 0.56 : workshop ? 0.84 : 0.76;
  zoom = 1;
  camera();
}
function view(g) {
  $('keySea').hidden = !g;
  $('orderCard').hidden = true;
  $('orderButton').setAttribute('aria-expanded', 'false');
  workshop = false;
  globe = g;
  Y.visible = !g;
  G.visible = g;
  S.background = new T.Color(g ? 0x061c32 : 0x174e67);
  reset();
}
window.onresize = () => {
  R.setSize(innerWidth, innerHeight);
  camera();
};
window.onresize();
view(false);
$('yard').onclick = () => view(false);
$('world').onclick = () => view(true);
$('home').onclick = reset;
function scale(f) {
  zoom = Math.max(0.55, Math.min(16, zoom * f));
  camera();
}
$('plus').onclick = () => scale(1.2);
$('minus').onclick = () => scale(1 / 1.2);
let pointers = new Map(),
  canvas = R.domElement;
canvas.onwheel = (e) => scale(Math.exp(-e.deltaY * 0.001));
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, e);
  $('hint').hidden = true;
};
canvas.onpointerup = canvas.onpointercancel = (e) => pointers.delete(e.pointerId);
canvas.onpointermove = (e) => {
  let old = pointers.get(e.pointerId);
  if (!old) return;
  let other = [...pointers.values()].find((v) => v.pointerId !== e.pointerId);
  if (other) {
    let d = (a) => Math.hypot(a.clientX - other.clientX, a.clientY - other.clientY);
    scale(d(e) / Math.max(1, d(old)));
  } else {
    yaw -= (e.clientX - old.clientX) * 0.008;
    pitch = Math.max(
      globe ? -1.45 : 0.15,
      Math.min(1.48, pitch + (e.clientY - old.clientY) * 0.007),
    );
    camera();
  }
  pointers.set(e.pointerId, e);
};
setTimeout(() => ($('hint').hidden = true), 3500);
$('pause').onclick = () => {
  $('pause').textContent = (paused = !paused) ? '▶' : 'Ⅱ';
};
const steps = [
  'Docking',
  'Approach',
  'Lifting',
  'Hauling',
  'Set down',
  'Returning',
  'Departing',
  'Fault',
];
let M,
  F,
  xml,
  hinges,
  acc = 0,
  all = [],
  evidence = [];
const pickList = $('pick');
function tag(obj, title, l = null, type = 'site') {
  let item = { obj, title, l, type };
  obj.userData.item = item;
  all.push(item);
  return item;
}
function updateList() {
  let available = all.filter(
    (a) => (a.obj.visible || a.route) && (globe ? a.type === 'route' : a.type !== 'route'),
  );
  let str =
    '<option value="">Focus entity</option>' +
    available
      .map((a) => '<option value="' + all.indexOf(a) + '">' + a.title + '</option>')
      .join('');
  if (pickList.innerHTML !== str) {
    pickList.innerHTML = str;
    pickList.value = focus ? all.indexOf(focus) : '';
  }
}
function follow(item) {
  if (item?.type === 'monitor') {
    toggleOrder(true);
    pickList.value = focus ? all.indexOf(focus) : '';
    return;
  }

  if (item?.type === 'sleigh') openGifts();
  if (item?.type === 'elf' || item?.type === 'santa') {
    if (item.inside && !workshop) setShop();
    if (!item.inside && workshop) view(false);
    $('panel').hidden = true;
    toggleOrder(false);
  }
  if (item && ['bench', 'sleigh', 'store', 'gift', 'lab'].includes(item.type) && !workshop) setShop();

  focus = item || null;
  highlightView();
  pickList.value = focus ? all.indexOf(focus) : '';
  $('hint').hidden = true;
  if (!focus) {
    reset();
    $('detail').hidden = true;
    return;
  }
  if (globe) {
    let v = focus.obj.position.clone().normalize();
    yaw = Math.atan2(v.x, v.z);
    pitch = Math.asin(v.y);
    zoom = 1.15;
  } else if (focus.type === 'lab') {
    yaw = 0.035;
    pitch = 0.22;
    zoom = innerWidth < 620 ? 6.15 : 4.35;
  } else if (focus.type === 'santa') {
    yaw = 0.18;
    pitch = 0.28;
    zoom = innerWidth < 620 ? 10 : 7.65;
  } else if (followedLift()) {
    yaw = 1.0;
    pitch = 0.49;
    zoom = Math.min(93 / 5.8, 91 / ((4.6 * innerWidth) / innerHeight));
  } else if (focus.type === 'site' && focus.l) {
    yaw = 0.32;
    pitch = 0.42;
    zoom = 8;
  } else if (focus.type === 'elf') {
    yaw =
      focus.job === 'Stores'
        ? 2.84
        : focus.job === 'Wrapping'
          ? -0.96
          : focus.inside
            ? 0.22
            : focus.job === 'Door'
              ? (focus.station ? 1 : -1) * 1.74
              : -1.05;
    pitch = focus.job === 'Stores' ? 0.55 : focus.inside ? 0.34 : 0.46;
    zoom = (workshop ? 56 : 93) / (innerWidth < 620 ? 4.75 : 6.85);
  } else if (focus.obj === toyBench) {
    pitch = 0.39;
    yaw = 0.16;
    zoom = innerWidth < 650 ? 7.1 : 5.65;
  } else if (focus.type === 'doors') {
    yaw = Math.PI + 0.34;
    pitch = 0.175;
    zoom = innerWidth < 600 ? 14.4 : 15.5;
  } else {
    yaw = workshop ? 0.22 : -2.68;
    pitch = 0.65;
    zoom =
      {
        bench: 3.4,
        sleigh: 3.3,
        store: 3.5,
        gift: 5.1,
        site: 3.6,
        ship: 1.22,
        box: 3.6,
        crane: 2.6,
        tractor: 3.1,
      }[focus.type] || 7.5;
    if (focus.c) selected = focus.c.id;
  }
  camera();
  inspect();
}
$('detail').onclick = () => follow(null);
pickList.onchange = () => follow(pickList.value === '' ? null : all[+pickList.value]);
let start = null;
canvas.addEventListener('pointerdown', (e) => {
  start = pointers.size === 1 ? [e.clientX, e.clientY] : null;
});
canvas.addEventListener('pointerup', (e) => {
  if (!start || Math.hypot(start[0] - e.clientX, start[1] - e.clientY) > 6) return;
  let ray = new T.Raycaster();
  ray.layers.enable(1);
  ray.setFromCamera(
    new T.Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2),
    C,
  );
  const hits = ray.intersectObjects((globe ? G : Y).children, true);
  if (!globe) {
    // Give small visible workers a touch-sized target, retaining precise direct hits.
    let nearest = null,
      best = e.pointerType === 'touch' ? 20 : 10;
    for (const a of all)
      if (a.type === 'elf' && a.obj.visible) {
        const v = a.obj.localToWorld(new V(0, 0.9, 0)).project(C);
        const d = Math.hypot(
          ((v.x + 1) * innerWidth) / 2 - e.clientX,
          ((1 - v.y) * innerHeight) / 2 - e.clientY,
        );
        if (v.z >= -1 && v.z <= 1 && d < best) {
          best = d;
          nearest = a;
        }
      }
    if (nearest) {
      follow(nearest);
      return;
    }
  }
  for (let hit of hits) {
    let obj = hit.object,
      item = null,
      ok = true;
    while (obj) {
      if (!obj.visible) ok = false;
      item ??= obj.userData.item;
      obj = obj.parent;
    }
    if (ok && item) {
      follow(item);
      return;
    }
  }
});
const steel = 0x374e5b,
  iron = 0x22343e,
  cream = 0xe1ded0,
  rust = 0xa04c32,
  brass = 0xf8a331;
const round = new T.CylinderGeometry(1, 1, 1, 16),
  ring = new T.TorusGeometry(1, 0.17, 6, 20);
function tube(p, c, x, y, z, r, h, axis = 'y') {
  let o = box(p, c, x, y, z, r, h, r, round);
  if (axis === 'x') o.rotation.z = Math.PI / 2;
  if (axis === 'z') o.rotation.x = Math.PI / 2;
  return o;
}
function decal(p, str, x, y, z, w, h, angle = 0, bg = '#172f3d', fg = '#fff6d9') {
  let a = document.createElement('canvas');
  a.width = 512;
  a.height = 128;
  let c = a.getContext('2d');
  c.fillStyle = bg;
  c.fillRect(0, 0, 512, 128);
  c.font = '900 84px Arial';
  c.textAlign = 'center';
  c.fillStyle = fg;
  c.fillText(str, 256, 95, 472);
  let map = new T.CanvasTexture(a);
  map.colorSpace = T.SRGBColorSpace;
  let o = put(p, new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map })), x, y, z);
  o.rotation.y = angle;
  o.userData.decalHeight = h;
}
const templates = [];
function pallet(i) {
  if (templates[i]) return templates[i].clone();
  let p = group(new T.Group());
  for (let z of [-0.52, 0, 0.52]) box(p, 0x875335, 0, -0.44, z, 1.55, 0.12, 0.18);
  for (let n = -3; n <= 3; n++) box(p, 0xc5935a, n * 0.224, -0.35, 0, 0.208, 0.072, 1.3);
  let top = 0.5;
  if (i === 0 || i === 3) {
    for (let k = 0; k < 7; k++)
      for (let n = -2; n <= 2; n++)
        box(
          p,
          (n + k) % 2 ? 0xe5b77d : 0xc68c53,
          n * 0.292,
          -0.26 + k * 0.116,
          0,
          0.28,
          0.105,
          1.24,
        );
  } else if (i === 1) {
    for (let x of [-0.37, 0.37])
      for (let z of [-0.3, 0.3]) {
        box(p, 0xe1d5b8, x, 0.075, z, 0.714, 0.78, 0.575);
        for (let s of [-1, 1]) box(p, 0x4b6a61, x + s * 0.2, 0.08, z, 0.03, 0.8, 0.58);
      }
  } else if (i === 2) {
    for (let n = 0; n < 10; n++)
      box(p, n % 2 ? 0xb25d3c : 0xd08055, 0, -0.279 + n * 0.079, 0, 1.37, 0.07, 1.17);
    for (let x of [-0.46, 0.46]) box(p, ink, x, 0.08, 0, 0.043, 0.81, 1.2);
  } else if (i === 4) {
    for (let x of [-0.48, 0, 0.48])
      for (let y of [-0.109, 0.296]) {
        tube(p, 0x8a9b99, x, y, 0, 0.201, 1.23, 'z');
        for (let a of [-1, 1]) tube(p, iron, x, y, a * 0.62, 0.06, 0.02, 'z');
      }
  } else {
    for (let x of [-0.37, 0.37]) {
      tube(p, 0xab5327, x, 0.07, 0, 0.307, 0.97, 'z');
      for (let n = -4; n <= 4; n++) tube(p, 0xe88b49, x, 0.07, n * 0.104, 0.315, 0.058, 'z');
      for (let a of [-1, 1]) {
        tube(p, 0xbb8b54, x, 0.07, a * 0.54, 0.369, 0.09, 'z');
        tube(p, iron, x, 0.07, a * 0.59, 0.116, 0.018, 'z');
      }
    }
    top = 0.45;
  }
  if (i === 0 || i === 3 || i === 4)
    for (let z of [-0.39, 0.39]) {
      for (let a of [-1, 1]) box(p, iron, a * 0.735, 0.09, z, 0.025, 0.83, 0.052);
      box(p, iron, 0, top, z, 1.5, 0.024, 0.052);
    }
  decal(
    p,
    ['LBR', 'WOL', 'CAT', 'BRD', 'FLT', 'CU'][i] + '  ' + F.mass(i),
    0,
    -0.43,
    -0.654,
    0.6,
    0.13,
    Math.PI,
    '#fff5cc',
    '#242424',
  );
  templates[i] = p;
  return p.clone();
}

for (let r of routes) {
  const a = tag(r.pin, r.place + ' · ' + names[r.i], null, 'route');
  a.route = r;
  for (let o of [r.origin, r.dot, r.harbor]) o.userData.item = a;
}
for (let [j, l] of lanes.entries()) {
  let b = ships[j],
    car = group(Y, l.x, 0, 7),
    fork = group(Y, l.x, 0, 7);
  l.j = j;
  l.loads = [l.cargo, group(Y), group(Y)];
  l.loads.slice(1).forEach((o, k) => {
    o.visible = false;
    tag(o, 'Pallet ' + (k + 2), l, 'cargo');
  });
  l.car = car;
  l.fork = fork;
  l.phase = 0;
  l.axis = l.x - 0.36;
  car.position.x = fork.position.x = l.axis;
  l.rams = buildLift(car, fork);
  buildSupports(Y, l.axis, false);
  box(Y, blue, l.x + 0.82, 0.11, 4.44, 0.64, 0.22, 16.88);
  for (const side of [-1, 1])
    box(Y, steel, l.x + 0.82 + side * 0.21, 0.218, 4.44, 0.06, 0.006, 16.88);
  for (let z of [-3.3, 14.4]) {
    let p = z < 0 ? Y : b;
    box(p, gold, z < 0 ? l.axis : 0, z < 0 ? 0.04 : 1.2, z < 0 ? -2.38 : -1.98, 1.6, 0.06, 0.12);
  }
  tag(l.e, ['Mika', 'Jun', 'Tess'][j] + ' · Lift ' + (j + 1), l, 'elf').job = 'Lift';
  tag(car, 'Lift ' + (j + 1), l, 'lift');
  fork.userData.item = car.userData.item;
  tag(l.cargo, 'Load ' + (j + 1), l, 'cargo');
  tag(l.h, ['Wood shop', 'Textile shop', 'Metal shop'][j], l);
  l.e.position.set(l.x + 0.82, 0.56, 7);
  l.cargo.visible = false;
  b.visible = false;
  poseLift(l, 7, 0.395, 0);
}
const models = new Map();
function begin(l, j, r) {
  let key = r.i * 3 + l.slot;
  if (!models.has(key))
    models.set(
      key,
      M.MjModel.from_xml_string(
        xml
          .replace('mass="24"', 'mass="' + F.mass(r.i) + '"')
          .replace('1.154 14.4', '1.154 ' + (14.4 + l.slot * 2.1)),
      ),
    );
  l.model = models.get(key);
  l.cargo = l.loads[l.slot];
  l.id = F.arrive(l.current.id, l.slot);
  if (!l.id) throw Error('Invalid unpack');
  l.phase = 1;
  l.time = 0;
  l.d = new M.MjData(l.model);
  l.d.qpos.set([7, 0.395]);
  l.peak = 0;
}
function moveLift(l, j, r) {
  let d = l.d;
  d.ctrl.set([F.target(j, 0), F.target(j, 1)]);
  M.mj_step(l.model, d);
  let q = d.qpos,
    u = d.qvel,
    [f, s] = d.sensordata;
  l.f = f;
  l.s = s;
  l.phase = F.observe(j, q[0], q[1], q[3], q[4], q[5], Math.hypot(u[3], u[4], u[5]), f, s);
  if (l.phase === 3) l.peak = Math.max(l.peak, f);
  r.status = steps[l.phase];
  poseLift(l, q[0], q[1], q[2]);
  l.cargo.position.set(l.axis + q[3], q[4], q[5]);
  l.cargo.quaternion.set(q[7], q[8], q[9], q[6]);
  if (l.phase === 6) {
    evidence.push({
      container: l.current.id,
      load: l.id,
      slot: l.slot,
      kg: F.mass(r.i),
      route: r.place,
      peak: l.peak,
      stand: s,
      released: f,
      at: elapsed,
    });
    if (focus?.obj === l.cargo) follow(l.h.userData.item);
    l.cargo.visible = false;
    l.time = 0;
    d.delete();
    l.d = null;
    l.f = l.s = 0;
    record(l.current, 'Pallet ' + (l.slot + 1) + ' received');
    if (++l.slot < 3) begin(l, j, r);
  }
}
// Keep original meshes for picking. Submit visible solid primitives by shape.
const solids = new Map(),
  clip = new T.Frustum(),
  vp = new T.Matrix4(),
  localInstance = new T.Matrix4(),
  worldInstance = new T.Matrix4();
// Fixed sun and hemisphere lighting in world space. Shade the vertices once per primitive.
const paint = new T.ShaderMaterial({
  vertexShader: `varying vec3 tint;
 void main(){
  mat3 basis=mat3(instanceMatrix);
  vec3 n=normalize(basis*(normal/vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]))));
  vec3 ambient=mix(vec3(.20,.33,.58),vec3(.59,.56,.59),n.y*.5+.5);
  float sun=max(dot(n,normalize(vec3(-20.,40.,15.))),0.);
  tint=pow(instanceColor*(ambient+sun*vec3(.67,.57,.44))+.012*sun,vec3(.454545));
  gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);
 }`,
  fragmentShader: `varying vec3 tint;void main(){gl_FragColor=vec4(tint,1.);}`,
});
function makeDraw(geo, capacity) {
  const draw = new T.InstancedMesh(geo, paint, capacity);
  draw.frustumCulled = false;
  draw.instanceMatrix.setUsage(T.DynamicDrawUsage);
  draw.setColorAt(0, new T.Color());
  draw.instanceColor.setUsage(T.DynamicDrawUsage);
  draw.count = 0;
  S.add(draw);
  return draw;
}
function submit(geo, o, matrix) {
  let d = solids.get(geo);
  if (d.count === d.instanceMatrix.count) {
    const next = makeDraw(geo, d.count * 2);
    next.instanceMatrix.array.set(d.instanceMatrix.array);
    next.instanceColor.array.set(d.instanceColor.array);
    next.count = d.count;
    S.remove(d);
    d.dispose();
    solids.set(geo, next);
    d = next;
  }
  d.setMatrixAt(d.count, matrix);
  d.setColorAt(d.count++, o.material.color);
}
const smallBall = new T.SphereGeometry(1, 6, 4),
  smallRound = new T.CylinderGeometry(1, 1, 1, 6);
let pxPerUnit = 1;
function collect(o) {
  if (o.userData.decalHeight) {
    o.layers.set(pxPerUnit * o.userData.decalHeight < 5 ? 1 : 0);
    return;
  }
  if (!o.isMesh || !solids.has(o.geometry) || !o.material.flatShading || o.material.map) return;
  o.layers.set(1);
  if (!clip.intersectsObject(o)) return;
  if (!o.isInstancedMesh) {
    let geo = o.geometry;
    const pixels = pxPerUnit * o.matrixWorld.getMaxScaleOnAxis();
    if (pixels < 0.55) return;
    if (pixels < 6 && geo === ball) geo = smallBall;
    else if (geo === round && o.scale.x * pxPerUnit < 4) geo = smallRound;
    submit(geo, o, o.matrixWorld);
  } else
    for (let j = 0; j < o.count; j++) {
      o.getMatrixAt(j, localInstance);
      submit(o.geometry, o, worldInstance.multiplyMatrices(o.matrixWorld, localInstance));
    }
}
function prepareDraws() {
  if (!solids.size) {
    for (let geo of [cube, round, ball, cone, ring, smallBall, smallRound])
      solids.set(geo, makeDraw(geo, geo === cube ? 4096 : 512));
    S.updateMatrixWorld(true);
    S.matrixWorldAutoUpdate = false;
  }
  pxPerUnit = canvas.height / (C.top - C.bottom);
  C.updateMatrixWorld();
  clip.setFromProjectionMatrix(vp.multiplyMatrices(C.projectionMatrix, C.matrixWorldInverse));
  for (let d of solids.values()) d.count = 0;
  const root = globe ? G : Y;
  root.updateMatrixWorld();
  if (!globe) Y.traverseVisible(collect);
  for (let d of solids.values()) {
    d.visible = d.count > 0;
    if (!d.visible) continue;
    d.instanceMatrix.needsUpdate = d.instanceColor.needsUpdate = true;
  }
}
const halo = new T.Mesh(
  new T.ConeGeometry(0.145, 0.26, 6),
  new T.MeshBasicMaterial({
    color: 0xffdb63,
    side: T.DoubleSide,
    depthTest: false,
    transparent: true,
    opacity: 0.85,
  }),
);
halo.rotation.x = Math.PI;
halo.renderOrder = 3;
S.add(halo);
const meter = $('fps'),
  ceiling = Math.min(devicePixelRatio, 1.6);
let sampleAt = 0,
  frames = 0,
  good = 0,
  slow = 0;
function sampleFrame(now) {
  if (!sampleAt) {
    sampleAt = now;
    return;
  }
  frames++;
  const span = now - sampleAt;
  if (span < 750) return;
  const hz = (frames * 1000) / span;
  frames = 0;
  sampleAt = now;
  meter.textContent = Math.round(hz) + ' FPS';
  meter.dataset.level = hz >= 57 ? 'good' : hz >= 42 ? 'fair' : 'low';
  const ratio = R.getPixelRatio();
  meter.title =
    'Rendered frames per second · 60 target · ' +
    Math.round((ratio / ceiling) * 100) +
    '% resolution';
  if (fastForward || chase) {
    good = slow = 0;
    return;
  }
  good = hz >= 59 ? good + 1 : 0;
  slow = hz < 54 ? slow + 1 : 0;
  if (slow >= 2 || good >= 6) {
    const next = slow
      ? Math.max(Math.min(0.65, ceiling), ratio * 0.8)
      : Math.min(ceiling, ratio + 0.1);
    if (Math.abs(next - ratio) > 0.001) R.setPixelRatio(next);
    good = slow = 0;
  }
}
document.addEventListener('visibilitychange', () => {
  last = sampleAt = frames = good = slow = 0;
  meter.textContent = '– FPS';
});

function render() {
  for (let l of lanes)
    for (let o of l.h.children)
      if (o.isSprite) o.visible = focus?.obj !== toyBench && focus?.type !== 'elf' && focus?.type !== 'lab';
  if (globe)
    for (let r of routes) {
      r.dot.visible = r.enabled && (mode === 'Consolidating' || mode === 'Returning empties');
      r.dot.position.copy(
        r.path(
          mode === 'Consolidating'
            ? r.t
            : mode === 'Returning empties'
              ? 1 - Math.min(1, Math.abs(ship.position.x) / 115)
              : 1,
        ),
      );
    }
  else {
    slices.forEach((o) => (o.visible = false));
    paintShop();
  }
  if (focus) camera();
  const lift = followedLift();
  const closeView = lift || focus?.type === 'site';
  yardLights.visible = !closeView;
  for (const l of lanes) {
    l.warehouse.visible = lift !== l;
    l.yard.root.visible = l.yard.t.visible = !closeView;
  }
  for (const c of boxes) {
    const cutaway = lift?.r && lift.current === c;
    c.shell.visible = !cutaway;
    // Leave the far door in view as a reference for the load position.
    for (const { leaf, wall, s } of c.leaves) {
      const farSide = C.position.x > c.o.position.x ? 1 : -1;
      leaf.visible = wall.visible = !cutaway || s === farSide;
    }
  }

  halo.visible = focus?.type === 'elf';
  if (halo.visible) {
    halo.position.copy(focus.obj.localToWorld(new V(0, 1.96, 0)));
    halo.updateMatrixWorld();
  }
  prepareDraws();
  R.render(S, C);
}
function sync() {
  for (let l of lanes)
    if (l.r && l.phase > 0 && l.phase < 6) l.r.status = steps[l.phase] + ' ' + (l.slot + 1) + '/3';
  stock = stock.map((_, i) => F.read(i));
  made = F.read(6);
  received = F.read(7);
  assembly = F.read(9);
  loaded = F.read(17);
  shopTime = F.read(18);
  while (gifts.length < made) {
    const gift = giftRecord(gifts.length + 1);
    gifts.push(gift);
    dispatch.log(elapsed, 'Workshop', gift.id + ' · Built ' + gift.toy);
  }
  for (let i = dispatch.loaded; i < loaded; i++)
    dispatch.log(elapsed, 'Sleigh', gifts[i].id + ' · Loaded for delivery');
  dispatch.loaded = loaded;

  jobs = jobs.map((_, j) => (stock[j] ? (1400 - F.read(10 + j)) / 200 : 0));
  ui();
  updateList();
  inspect();
}
let last = 0,
  refresh = 0,
  fastForward = false;
$('jump').onclick = () => {
  fastForward = !fastForward;
  if (fastForward) {
    paused = false;
    $('pause').textContent = 'Ⅱ';
  }
  $('jump').textContent = fastForward ? 'Stop fast run' : 'Run to bench';
};
let animatePhone,
  santaItem,
  phoneStart = null,
  previousView;
const message = $('message');
$('santa').onclick = message.onclick = () => {
  if (!santaItem) return;
  $('wishSanta').hidden = true;
  previousView = null;
  follow(santaItem);
};
function receiveText(kind, receipt, blueprint, title) {
  phoneStart = performance.now();
  message.hidden = false;
  // Only cut away from an unattended overview. Leave inspections and panels open.
  if (
    !focus &&
    !globe &&
    !pointers.size &&
    $('panel').hidden &&
    $('orderCard').hidden &&
    !fastForward
  ) {
    previousView = { workshop, yaw, pitch, zoom, hint: $('hint').hidden };
    follow(santaItem);
  }
  $('wishSanta').hidden = focus === santaItem;
  acceptWish(kind === CUSTOM ? register(blueprint, title) : kind, receipt);
}
function updatePhone(now) {
  if (phoneStart === null) return;
  const seconds = Math.max(0, (now - phoneStart) / 1000);
  animatePhone(seconds);
  if (seconds < 7) return;
  phoneStart = null;
  message.hidden = true;
  $('wishSanta').hidden = true;
  if (previousView && focus === santaItem) {
    if (previousView.workshop) setShop();
    else view(false);
    ({ yaw, pitch, zoom } = previousView);
    $('hint').hidden = previousView.hint;
    camera();
  }
  previousView = null;
}
for (const event of ['pointerdown', 'wheel', 'keydown'])
  window.addEventListener(
    event,
    () => {
      previousView = null;
    },
    { capture: true, passive: true },
  );

function frame(now) {
  updatePhone(now);
  if (lab && !globe && !paused && last) lab.update(Math.min(0.2, (now - last) / 1000));
  const deadline = performance.now() + 8;
  advanceToWish(deadline);
  if (fastForward) {
    if (
      !workshop ||
      paused ||
      bench ||
      benchFault ||
      F.read(6) ||
      boxes.some((c) => F.status(c.id, 1)) ||
      lanes.some((l) => l.phase === 7)
    ) {
      fastForward = false;
      $('jump').textContent = 'Run to bench';
    } else {
      for (let n = 0; n < 500; n++) {
        if (n % 16 === 15 && performance.now() > deadline) break;
        tick();
        if (bench) {
          follow(toyBench.userData.item);
          sync();
          break;
        }
        if (F.read(6)) break;
      }
      last = now;
      acc = 0;
    }
  }
  if (!paused && last) acc += Math.min(0.2, (now - last) / 1000) * rate;
  last = now;
  // Preserve fixed dt. Reduce achieved time acceleration if the device saturates.
  acc = paused ? 0 : Math.min(acc, 0.2 * rate);
  let stepsThisFrame = 0;
  while (acc >= 0.005) {
    tick();
    acc -= 0.005;
    if (++stepsThisFrame % 8 === 0 && performance.now() >= deadline) break;
  }
  if (now >= refresh) {
    sync();
    refresh = now + 180;
  }
  render();
  sampleFrame(now);
  requestAnimationFrame(frame);
}
// North Pole transshipment terminal. Metres, kilograms, seconds.
const boxes = [],
  port = group(Y),
  ship = group(Y, 0, 0, 50),
  finish = group(Y);
let voyage = 1,
  returned = 0,
  selected = 0,
  mode = 'Alongside',
  active = true,
  panels = 'freight';
const ink = 0x1e3441,
  deck = 0x728594,
  safety = 0xf4b344,
  white = 0xeaf2ec;
const idOf = (n) => 'PF' + (1001 + n);
const dispatch = createDispatch(routes);
const record = (c, note) => {
  c.log.push([Math.round(elapsed), note]);
  const type = /inspection|weight|recheck/i.test(note) ? 'Inspection'
    : /pallet/i.test(note) ? 'Pallet' : 'Freight';
  dispatch.log(elapsed, type, idOf(c.id) + ' · ' + note, routes[c.k].elf);
  c.note = note;
};
function transfer(c, n, note) {
  if (!F.move_box(c.id, n)) throw Error('Rejected transfer ' + c.id + ' / ' + n);
  record(c, note);
}
function mark(o, name, type, l) {
  tag(o, name, l, type);
  return o;
}
function beam(p, c, a, b, w) {
  const v = new V(...b).sub(new V(...a)),
    m = new V(...a).addScaledVector(v, 0.5);
  let o = box(p, c, ...m.toArray(), w, v.length(), w);
  o.quaternion.setFromUnitVectors(new V(0, 1, 0), v.normalize());
  return o;
}
function buildPort() {
  box(port, ice, 0, -0.92, 14, 57, 1.42, 57);
  box(port, deck, 0, -0.13, 14, 56.8, 0.24, 56.6);
  box(port, snow, 0, -0.02, -6, 56.9, 0.05, 16);
  box(port, steel, 0, -0.52, 42.3, 56.9, 1, 0.3);
  for (let x = -27; x <= 27; x += 1.5) {
    box(port, x % 3 ? ink : safety, x, 0.04, 42, 1.5, 0.08, 0.48);
    if (!(x % 3)) box(port, iron, x, -0.48, 42.53, 0.45, 1.25, 0.42);
  }
  for (let x of [-25, -8, 8, 25]) {
    box(port, ink, x, 0.05, 22, 0.19, 0.08, 39);
    for (let z = 3; z < 42; z += 2) box(port, cream, x + 0.36, 0.06, z, 0.12, 0.025, 1);
    for (let z of [5, 26, 37]) {
      tube(yardLights, ink, x, 3.4, z, 0.09, 6.8);
      box(yardLights, steel, x, 6.83, z, 1.55, 0.17, 0.54);
      box(yardLights, 0xffdb87, x, 6.73, z, 1.38, 0.07, 0.46);
    }
  }
  for (let j = 0; j < 3; j++) {
    const x = lanes[j].x;
    for (let z of [28, 33, 39])
      for (let s of [-1, 1]) box(port, cream, x, 0.041, z + s * 1.56, 13, 0.026, 0.1);
    box(port, steel, x, 0.09, 19, 6, 0.18, 12.5);
    buildSupports(port, lanes[j].axis, true);
    const shell = (lanes[j].warehouse = group(port));
    for (let a of [-1, 1]) {
      box(shell, ink, x + 3 * a, 2, 18, 0.22, 4, 10.5);
      box(shell, white, x + 3 * a, 4, 18, 0.38, 0.18, 10.65);
      box(shell, 0x72a9b6, x + 3.13 * a, 2.75, 18, 0.045, 0.9, 9);
      for (let z of [13, 15, 17, 19, 21, 23]) box(shell, steel, x + 3.16 * a, 2, z, 0.12, 4, 0.12);
    }
    box(shell, 0x24465b, x, 4.03, 12.78, 6.4, 0.84, 0.32);
    decal(shell, 'CFS   0' + (j + 1), x, 4.03, 12.6, 3.35, 0.66, Math.PI);
    for (let n = 0; n < 5; n++) box(port, white, x + 4.35, 0.07, 14 + n * 1.81, 1.19, 0.13, 1.35);
  }
  mark(ship, 'MV Borealis', 'ship');
  let plan = new T.Shape();
  plan.moveTo(-30, -6.7);
  plan.lineTo(24, -6.7);
  plan.quadraticCurveTo(32, -6.6, 36, 0);
  plan.quadraticCurveTo(32, 6.6, 24, 6.7);
  plan.lineTo(-30, 6.7);
  plan.closePath();
  for (let [c, y, h] of [
    [0x923e2e, -1.45, 0.99],
    [0x173448, -0.46, 1.95],
    [steel, 1.49, 0.21],
  ]) {
    let o = put(
      ship,
      new T.Mesh(
        new T.ExtrudeGeometry(plan, { depth: h, bevelEnabled: false }),
        new T.MeshStandardMaterial({ color: c }),
      ),
      0,
      y,
      0,
    );
    o.rotation.x = -Math.PI / 2;
  }
  for (let s of [-1, 1]) {
    box(ship, cream, 0, 1.35, 6.71 * s, 48, 0.13, 0.05);
    decal(ship, 'BOREALIS', s * 18, 0.54, s * 6.72, 5, 0.98, s === 1 ? 0 : Math.PI);
    for (let x = -28; x <= 24; x += 2.4) {
      box(ship, white, x, 2.02, s * 6.52, 0.062, 0.7, 0.062);
    }
    box(ship, white, -2, 2.35, s * 6.52, 52, 0.07, 0.07);
    for (let m = 0; m < 3; m++)
      box(ship, cream, -26, 3 + m * 1.6, 0, 5 - m * 0.5, 2, 9.6 - m * 0.7);
    for (let a = -2; a <= 2; a++)
      for (let m = 0; m < 3; m++)
        box(ship, ink, -26 + a * 0.72, 3.36 + m * 1.6, s * (4.82 - m * 0.35), 0.44, 0.6, 0.09);
    box(ship, rust, -28, 6, s * 2.84, 1.35, 6, 1.58);
    box(ship, iron, -28, 8.76, s * 2.84, 1.44, 0.62, 1.65);
    for (let x of [26, 29]) tube(ship, ink, x, 2.17, s * 2, 0.54, 1);
  }
  box(ship, white, -25.61, 7.6, 0, 4, 0.37, 11.8);
  box(ship, ink, -25.61, 7.14, 0, 3.94, 0.78, 11.3);
  box(ship, white, -25.61, 6.68, 0, 4, 0.27, 11.6);
  tube(ship, white, -25, 9.64, 0, 0.107, 4.12);
  box(ship, white, -25, 10.1, 0, 0.1, 0.11, 3.7);
  box(ship, brass, -25, 11.78, 0, 0.24, 0.36, 0.24);
  box(ship, white, 29, 2, 0, 4, 0.6, 2);
  for (let l of lanes) {
    l.quay = crane(l, 37, 56, 14.4, 0xf4ab3d, 'Quay');
    l.yard = crane(l, 12, 35, 11, 0x188c8f, 'Stack');
    l.truck = tractor(l);
  }
}
function crane(l, z0, z1, h, col, name) {
  let root = group(Y, l.x, 0, 0),
    isQ = name === 'Quay';
  let t = mark(group(Y, l.x, h, z0 + 3), name + ' crane ' + (l.j + 1), 'crane', l);
  for (let a of [-1, 1]) {
    let x = a * 6.93;
    box(root, col, x, h, (z0 + z1) / 2, 0.48, 0.57, z1 - z0 + 3);
    for (let z of isQ ? [36.5, 41.3] : [13, 34]) {
      box(root, col, x, h / 2, z, 0.5, h, 0.56);
      box(root, iron, x, 0.47, z, 0.8, 0.94, 2.15);
      beam(root, col, [x, h * 0.63, z], [x, h, z + (z < 30 ? 3 : -3)], 0.24);
    }
    if (isQ) {
      box(root, col, x, h + 2.1, 41, 0.38, 4.4, 0.5);
      for (let z of [36, 49, 56]) beam(root, ink, [x, h + 4.22, 41], [x, h + 0.3, z], 0.092);
    }
    box(t, ink, x, 0.25, 0, 0.9, 0.86, 1.5);
  }
  box(t, col, 0, 0.22, 0, 14, 0.48, 1.08);
  box(t, 0xbfe6ed, -5, 0.96, 0, 1.6, 1.2, 1.37);
  box(t, white, -5, 1.64, 0, 1.75, 0.17, 1.56);
  let head = group(t);
  let bar = box(head, safety, 0, 0.15, 0, 1, 0.32, 1.5);
  let wires = [-1, 1].map((a) => box(t, ink, a * 2, -1, 0, 0.055, 2, 0.055));
  const rig = { root, t, h, head, bar, y: h - 1, z: t.position.z, angle: 0, span: 6, wires };
  return rig;
}
function tractor(l) {
  let o = mark(group(Y, l.x, 0, 39), 'Terminal tractor ' + (l.j + 1), 'tractor', l);
  box(o, ink, 0, 0.77, 0, 12.6, 0.4, 2.55);
  box(o, safety, 0, 1.035, 0, 12.65, 0.13, 2.57);
  for (let s of [-1, 1])
    for (let x of [-5.3, -4.1, 4.1, 5.3]) {
      tube(o, iron, x, 0.49, s * 1.18, 0.49, 0.39, 'z');
      tube(o, deck, x, 0.49, s * 1.4, 0.22, 0.08, 'z');
    }
  for (let a = -5; a < 6; a += 2) box(o, cream, a, 0.83, 1.29, 0.63, 0.16, 0.06);
  box(o, green, 0, 0.6, -1.62, 2, 0.91, 0.84);
  box(o, 0xb8f2ee, 0, 0.92, -1.66, 1.91, 0.15, 0.82);
  return o;
}
function makeContainer(id) {
  const j = Math.floor(id / 8),
    row = Math.floor((id % 8) / 2),
    tier = id % 2,
    k = j + 3 * (row % 2),
    size = j === 2 ? 6.06 : 12.19;
  let o = group(Y),
    shell = group(o),
    col = [0xbb4931, 0x007f84, 0xd09938, 0x205890, 0x6a699d, 0x22664d][k];

  box(shell, cream, -size * 0.28, 2.6, 0, 1.09, 0.028, 0.52);
  let c = {
    id,
    j,
    k,
    row,
    tier,
    size,
    o,
    shell,
    log: [],
    note: 'At origin',
    tare: j === 2 ? 2250 : 3800,
  };
  fitDoors(c, col);
  c.kg = c.tare + 3 * F.mass(k);
  c.z = 45.5 + 3 * row;
  c.y = 1.7 + tier * 2.64;
  c.o.position.set(lanes[j].x, c.y, c.z);
  tag(o, idOf(id) + ' · ' + names[k], null, 'box').c = c;
  return c;
}
function loadShip() {
  for (let c of boxes) {
    c.seal = F.load_box(c.id, c.k);
    if (!c.seal) throw Error('Invalid repack');
    c.tag.visible = true;
    c.observed = c.seal;
    c.o.rotation.y = 0;
    c.o.position.set(lanes[c.j].x, c.y, c.z);
    record(c, 'Sealed at ' + routes[c.k].port);
    record(c, 'Aboard Borealis');
  }
}
function pose(r) {
  r.t.position.z = r.z;
  r.head.position.y = r.y - r.h;
  r.head.rotation.y = r.angle;
  r.bar.scale.x = r.span;
  for (let i = 0; i < 2; i++) {
    let w = r.wires[i],
      a = (i ? 1 : -1) * r.span * 0.34;
    w.position.set(a * Math.cos(r.angle), (r.y - r.h) / 2, -a * Math.sin(r.angle));
    w.scale.y = Math.max(0.03, r.h - r.y);
  }
}
function* over(sec, fn) {
  let n = Math.ceil(sec * 40);
  for (let i = 1; i <= n; i++) {
    let f = i / n;
    fn(f * f * (3 - 2 * f));
    yield;
  }
}
function* waitFor(sec) {
  yield* over(sec, () => {});
}
function* glide(r, z, y, angle, c = null) {
  let a = r.z,
    b = r.y,
    d = r.angle;
  yield* over(
    Math.max(0.25, Math.abs(a - z) / 3.8, Math.abs(b - y) / 2.75, Math.abs(d - angle) * 1.55),
    (u) => {
      r.z = a + (z - a) * u;
      r.y = b + (y - b) * u;
      r.angle = d + (angle - d) * u;
      pose(r);
      if (c) {
        c.o.position.set(lanes[c.j].x, r.y - 2.6, r.z);
        c.o.rotation.y = r.angle;
      }
    },
  );
}
function* handle(r, c, z, y, angle = 0) {
  let p = c.o.position,
    theta = c.o.rotation.y,
    top = r.h - 1;
  r.span = c.size - 0.3;
  yield* glide(r, p.z, top, theta);
  yield* glide(r, p.z, p.y + 2.6, theta);
  yield* waitFor(0.4);
  yield* glide(r, p.z, top, theta, c);
  yield* glide(r, z, top, angle, c);
  yield* glide(r, z, y + 2.6, angle, c);
  yield* waitFor(0.35);
  yield* glide(r, z, top, angle);
}
function* drive(l, z, c) {
  let start = l.truck.position.z;
  yield* over(3, (u) => {
    l.truck.position.z = start + (z - start) * u;
    if (c) c.o.position.z = l.truck.position.z;
  });
}
function* work(l) {
  for (let row = 0; row < 4; row++) {
    let pair = boxes.slice(l.j * 8 + row * 2, l.j * 8 + row * 2 + 2);
    for (let c of [...pair].reverse()) {
      l.current = c;
      l.task = 'Discharging';
      record(c, 'Quay crane');
      yield* handle(l.quay, c, 39, 1.1);
      transfer(c, 2, 'On terminal tractor');
      yield* drive(l, 33, c);
      l.task = 'Stacking';
      yield* handle(l.yard, c, 28, (1 - c.tier) * 2.64 + 0.04);
      transfer(c, 3, 'Stack ' + (l.j + 1) + ' · sealed');
      yield* drive(l, 39);
    }
    for (let c of pair) {
      l.current = c;
      l.task = 'Awaiting request';
      while (!F.read(14 + l.j)) yield;
      record(c, 'Requested by workshop ' + (l.j + 1));
      l.task = 'Inspection';
      yield* waitFor(2);
      while (!F.verify(c.id, c.observed, c.k, c.kg)) {
        if (l.task !== 'Inspection hold') record(c, 'Inspection pending');
        l.task = 'Inspection hold';
        yield;
      }
      record(c, 'Weight and seal verified');
      l.task = 'To warehouse';
      yield* handle(l.yard, c, c.size > 7 ? 19 : 16.5, 0.18, -Math.PI / 2);
      transfer(c, 4, 'At warehouse · sealed');
      l.doorView.position.z = c.o.position.z - c.size / 2 - 0.5;
      stageLoads(l, c);
      yield* cycleDoors(l, c, true);
      if (!F.open_container(c.id, c.seal, ...l.doorData.qpos)) throw Error('Door clearance failed');
      record(c, 'Both doors clear');
      l.task = 'Unpacking';
      l.r = routes[c.k];
      l.slot = 0;
      begin(l, l.j, l.r);
      while (l.slot < 3) yield;
      l.r = null;
      l.phase = 0;
      record(c, 'Empty · three pallets delivered');
      yield* cycleDoors(l, c, false);
      record(c, 'Doors secured');
      l.task = 'Returning empty';
      yield* drive(l, 33);
      yield* handle(l.yard, c, 33, 1.1);
      transfer(c, 6, 'Empty · outbound tractor');
      yield* drive(l, 39, c);
      yield* handle(l.quay, c, c.z, c.y);
      transfer(c, 7, 'Empty · aboard Borealis');
      returned++;
    }
  }
  l.current = null;
  l.task = 'Ready to sail';
}
function* sail() {
  while (true) {
    mode = 'Alongside';
    if (voyage === 1) loadShip();
    let runs = lanes.map((l, i) =>
      (function* () {
        yield* waitFor(i * 2.3);
        yield* work(l);
      })(),
    );
    while (runs.length) {
      runs = runs.filter((g) => !g.next().done);
      yield;
    }
    mode = 'Returning empties';
    function shift(x) {
      ship.position.x = x;
      for (let c of boxes) c.o.position.x = lanes[c.j].x + x;
    }
    yield* over(17, (u) => shift(115 * u));
    for (let c of boxes) {
      transfer(c, 8, 'Returned to origin');
      c.o.visible = false;
    }
    ship.visible = false;
    if (focus?.type === 'ship' || focus?.type === 'box') follow(null);
    mode = 'Consolidating';
    for (let r of routes) {
      r.t = 0;
      r.status = r.enabled ? 'Inbound' : 'Held';
    }
    while (routes.some((r) => r.t < 1)) {
      for (let r of routes)
        if (r.enabled) {
          r.t = Math.min(1, r.t + 0.025 / r.duration);
          r.status = r.t === 1 ? 'Ready' : 'Inbound';
        }
      yield;
    }
    voyage++;
    mode = 'Inbound';
    ship.visible = true;
    for (let c of boxes) c.o.visible = true;
    loadShip();
    yield* over(17, (u) => shift(-115 * (1 - u)));
  }
}
// Batch fixed primitives by material to reduce mobile draw calls.
function batch(root) {
  let sets = new Map();
  for (let o of root.children)
    if (o.geometry === cube && !o.userData.item) {
      let list = sets.get(o.material) || [];
      list.push(o);
      sets.set(o.material, list);
    }
  for (let [mat, list] of sets)
    if (list.length >= 4) {
      let mesh = new T.InstancedMesh(cube, mat, list.length);
      list.forEach((o, i) => {
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
        root.remove(o);
      });
      root.add(mesh);
    }
}
let run,
  sub = 0;
// The hinge coordinate is positive outwards on both leaves. The two rotating
// lock rods move together on each leaf. Their handles are linked visually.
function doorPlant() {
  const xml =
    '<mujoco><compiler angle="radian"/><option gravity="0 -9.81 0" timestep=".005" integrator="implicitfast"/><worldbody>' +
    [1, -1]
      .map(
        (s, i) => `
 <body pos="0 0 ${s * 1.19}">
 <joint name="hinge${i}" axis="0 ${s} 0" damping="190" range="0 2.1"/>
 <geom type="box" size=".045 1.245 .59" pos="0 1.3 ${-s * 0.59}" mass="86"/>
 <body pos="-.11 .76 ${-s * 0.91}">
 <joint name="lock${i}" axis="0 ${s} 0" damping="1.1" range="0 1.5"/>
 <geom type="cylinder" size=".026 1.16" euler="1.5708 0 0" mass="5" pos="0 .52 0"/>
 <geom type="box" size=".022 .026 .16" mass=".8" pos="0 0 ${-s * 0.16}" contype="0" conaffinity="0"/>
 </body></body>`,
      )
      .join('') +
    '</worldbody><actuator>' +
    [0, 1]
      .map(
        (i) =>
          `<position joint="hinge${i}" kp="1600" kv="315" forcerange="-300 300"/><position joint="lock${i}" kp="65" kv="3" forcerange="-14 14"/>`,
      )
      .join('') +
    '</actuator></mujoco>';
  return M.MjModel.from_xml_string(xml);
}
function fitDoors(c, col) {
  const { shell, size } = c;
  box(c.o, steel, 0, 0.026, 0, size, 0.052, 2.4);
  box(shell, col, 0, 2.55, 0, size, 0.08, 2.4);
  box(shell, col, size / 2 - 0.04, 1.29, 0, 0.08, 2.54, 2.4);
  c.leaves = [1, -1].map((s, i) => {
    const wall = group(c.o);
    for (let n = 0.21; n < size; n += 0.46)
      box(wall, col, n - size / 2, 1.3, s * 1.225, 0.09, 2.4, 0.062);
    for (let y of [0.1, 2.5]) box(wall, ink, 0, y, s * 1.237, size, 0.11, 0.09);
    decal(wall, idOf(c.id), 0, 1.55, s * 1.27, 3.25, 0.82, s === 1 ? 0 : Math.PI);
    box(wall, col, 0, 1.29, 1.17 * s, size, 2.52, 0.075);
    batch(wall);
    let leaf = group(c.o, -size / 2, 0, s * 1.19);
    box(leaf, col, 0, 1.29, -s * 0.59, 0.087, 2.49, 1.17);
    for (let y of [0.13, 2.44]) box(leaf, iron, -0.055, y, -s * 0.59, 0.055, 0.083, 1.16);
    for (let y of [0.31, 1.23, 2.23]) {
      tube(leaf, ink, -0.064, y, 0, 0.052, 0.22);
      box(leaf, steel, -0.078, y, -s * 0.12, 0.05, 0.096, 0.27);
    }
    let handles = [];
    for (let z of [0.28, 0.91]) {
      let rod = group(leaf, -0.118, 0.74, -s * z);
      tube(rod, cream, 0, 0.55, 0, 0.027, 2.36);
      for (let y of [0.24, 1.51, 2.27]) box(leaf, steel, -0.112, y, -s * z, 0.085, 0.073, 0.115);
      for (let y of [-0.62, 1.69]) box(rod, brass, 0, y, 0, 0.08, 0.09, 0.18);
      box(rod, safety, -0.03, 0, -s * 0.117, 0.054, 0.066, 0.254);
      let grip = box(rod, ink, -0.032, 0, -s * 0.188, 0.074, 0.078, 0.126);
      handles.push({ rod, grip });
    }
    if (i === 0) decal(leaf, idOf(c.id), -0.06, 1.91, -s * 0.6, 0.54, 0.165, -Math.PI / 2);
    else
      decal(leaf, 'CAUTION', -0.06, 0.42, -s * 0.6, 0.54, 0.18, -Math.PI / 2, '#ffc545', '#152030');
    return { s, leaf, wall, handles };
  });
  c.tag = box(c.leaves[0].leaf, red, -0.19, 0.64, -1.1, 0.068, 0.22, 0.09);
}
function attendants(l) {
  l.crew = [1, -1].map((s, i) => {
    let body = elf(Y, l.x - s * 2.32, 0.04, 11.25, i ? 0x1f815f : 0x12659a, 'doors');
    Object.assign(
      tag(
        body,
        ['Fern', 'Bram', 'Holly', 'Rune', 'Cleo', 'Ash'][l.j * 2 + i] +
          ' · Bay ' +
          (l.j + 1) +
          ' doors',
        l,
        'elf',
      ),
      { job: 'Door', station: i },
    );
    const boots = body.feet;
    const arms = [-1, 1].map((a) => {
      const shoulder = new V(a * 0.303, 0.76, 0),
        sleeve = mittenSleeve(body, i ? 0x1f815f : 0x12659a, ...shoulder.toArray());
      sleeve.rotation.x = 1.32;
      return { shoulder, sleeve };
    });
    return { body, boots, arms, s };
  });
}
function workerPose(l, c, i, reach) {
  const { body, arms, s, boots } = l.crew[i],
    leaf = c.leaves[i];
  const front = c.o.position.z - c.size * 0.5,
    angle = s * leaf.leaf.rotation.y;
  let targets = leaf.handles.map((h) => h.grip.getWorldPosition(new V()));
  let aim = targets[0].clone().lerp(targets[1], 0.5);
  let tx = aim.x - s * 0.43 * Math.sin(angle),
    tz = aim.z - 0.43 * Math.cos(angle);
  let x = l.x - s * 2.32 + (tx - l.x + s * 2.32) * reach,
    z = 11.25 + (tz - 11.25) * reach;
  let stride = Math.hypot(x - body.position.x, z - body.position.z);
  body.position.set(x, 0.04, z);
  body.rotation.y = Math.atan2(aim.x - x, aim.z - z);
  boots.forEach((b, k) => {
    let step = (k ? 1 : -1) * Math.sin((reach * 2.5 + angle) * 10) * Math.min(1, stride * 80);
    b.position.z = 0.115 * step;
    b.position.y = 0.12 + 0.077 * Math.max(0, step);
  });
  targets = targets.map((v) => body.worldToLocal(v)).sort((a, b) => a.x - b.x);
  arms.forEach(({ shoulder, sleeve }, k) => {
    let dest = new V(shoulder.x, 0.235, 0.16).lerp(targets[k], Math.max(0, (reach - 0.89) / 0.11));
    let axis = dest.clone().sub(shoulder);
    sleeve.scale.z = axis.length() / 0.57;
    sleeve.quaternion.setFromUnitVectors(new V(0, 0, 1), axis.normalize());
  });
}
function* cycleDoors(l, c, opening) {
  const d = l.doorData;
  const pose = (reach) => {
    for (let i = 0; i < 2; i++) {
      let { s, leaf, handles } = c.leaves[i];
      leaf.rotation.y = s * d.qpos[i * 2];
      for (let { rod } of handles) rod.rotation.y = s * d.qpos[i * 2 + 1];
      workerPose(l, c, i, reach);
    }
  };
  function* move(seconds, fn) {
    yield* over(seconds, (u) => {
      let reach = fn(u);
      for (let k = 0; k < 5; k++) M.mj_step(hinges, d);
      pose(reach);
    });
  }
  function* turn(idx, to, seconds) {
    l.doorStep = {
      index: Math.floor(idx / 2),
      action:
        idx % 2
          ? opening
            ? 'Unlocking bars'
            : 'Locking bars'
          : opening
            ? 'Opening door'
            : 'Closing door',
    };
    let from = d.ctrl[idx];
    yield* move(seconds, (u) => {
      d.ctrl[idx] = from + (to - from) * u;
      return 1;
    });
    while (Math.abs(d.qpos[idx] - to) > 0.008 || Math.abs(d.qvel[idx]) > 0.04)
      yield* move(0.05, () => 1);
  }
  l.doorStep = { action: opening ? 'Checking seal' : 'Approaching doors' };
  l.task = opening ? 'Checking seal' : 'Closing doors';
  record(c, l.task);
  yield* move(1.75, (u) => u);
  if (opening) {
    c.tag.visible = false;
    l.task = 'Releasing locking bars';
    record(c, l.task);
    yield* turn(1, 1.35, 0.72);
    yield* turn(3, 1.35, 0.72);
    for (let i of [0, 1]) {
      l.task = 'Swinging door ' + (i + 1);
      record(c, l.task);
      yield* turn(i * 2, 1.93, 2.05);
    }
  } else {
    for (let i of [1, 0]) yield* turn(i * 2, 0, 2.05);
    l.task = 'Securing locking bars';
    record(c, l.task);
    yield* turn(3, 0, 0.72);
    yield* turn(1, 0, 0.72);
  }
  l.doorStep = { action: 'Stepping clear' };
  l.task = 'Clearing the lane';
  yield* move(1.65, (u) => 1 - u);
  l.doorStep = null;
}
function doorCamera(j) {
  if (globe) view(false);
  $('panel').hidden = true;
  let l = lanes[j],
    cam = l.doorView;
  follow(cam.userData.item);
  yaw = Math.PI + 0.34;
  pitch = 0.175;
  zoom = innerWidth < 600 ? 14.4 : 15.5;
  camera();
}
$('watch').onclick = () => doorCamera(focus?.c?.j ?? focus?.l?.j ?? 0);

function stageLoads(l, c) {
  l.loads.forEach((o, n) => {
    o.clear();
    o.visible = true;
    o.userData.item.title = idOf(c.id) + ' · Pallet ' + (n + 1);
    o.add(pallet(c.k));
    o.quaternion.identity();
    o.position.set(l.axis, 1.154, 14.4 + n * 2.1);
  });
}
function showBox(c) {
  selected = c.id;
  panels = 'freight';
  $('panel').hidden = false;
  updatePanel();
}
function selectCargo(n) {
  let c = boxes[n];
  if (globe || workshop) view(false);
  if (c.o.visible) follow(c.o.userData.item);
  showBox(c);
}
function changeHold() {
  let c = boxes[selected],
    held = F.status(selected, 1);
  if (held) c.observed = c.seal;
  if (F.hold(selected, !held)) record(c, held ? 'Recheck requested' : 'Manual inspection hold');
  updatePanel();
}
const panelActions = {
  showCargo,
  showSupply() {
    panels = 'routes';
    updatePanel();
  },
  closePanel() {
    $('panel').hidden = true;
  },
  selectCargo,
  changeHold,
  toggleRoute,
  openGifts,
  exportList,
  prevPage() {
    giftPage = Math.max(0, giftPage - 1);
    giftPanel();
  },
  nextPage() {
    giftPage++;
    giftPanel();
  },
};
for (const section of [$('panel'), $('stats')])
  section.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]');
    if (button) panelActions[button.dataset.action](Number(button.dataset.id));
  });
function updatePanel() {
  if ($('panel').hidden) return;
  if (panels === 'gifts') {
    giftPanel();
    return;
  }
  let c = boxes[selected],
    stage = F.status(c.id, 0),
    held = F.status(c.id, 1),
    done = F.status(c.id, 3),
    seal =
      stage >= 5
        ? 'Empty'
        : F.status(c.id, 7)
          ? 'Opened'
          : !c.tag.visible
            ? 'Unlatched'
            : 'S' + c.seal;
  let html =
    '<div id=rev>FormaRust · Rev ' +
    F.read(8) +
    ' / MuJoCo 4.2</div><button data-action="showCargo" class="' +
    (panels === 'freight' ? 'on' : '') +
    '">Cargo</button><button data-action="showSupply" class="' +
    (panels === 'routes' ? 'on' : '') +
    '">Supply</button><button data-action="closePanel">✕</button>';
  if (panels === 'freight') {
    html +=
      '<p>MV Borealis · Voyage ' +
      voyage +
      ' · ' +
      mode +
      '</p><div class=tiles>' +
      boxes
        .map(
          (o) =>
            '<button data-action="selectCargo" data-id="' +
            o.id +
            '" class="' +
            (o === c
              ? 'on'
              : F.status(o.id, 1)
                ? 'blocked'
                : F.status(o.id, 0) >= 5
                  ? 'empty'
                  : '') +
            '">' +
            String(o.id + 1).padStart(2, '0') +
            '</button>',
        )
        .join('') +
      '</div>';
    html +=
      '<p>Doors open after clearance. Green marks empties and red marks holds.</p><strong>' +
      idOf(c.id) +
      ' · ' +
      (c.size > 7 ? 40 : 20) +
      ' ft</strong><p>' +
      routes[c.k].place +
      ' via ' +
      routes[c.k].port +
      ' → North Pole<br>' +
      names[c.k] +
      ' · ' +
      (3 - done) +
      ' of 3 pallets left<br>' +
      ((3 - done) * F.mass(c.k) + c.tare).toLocaleString() +
      ' kg gross · ' +
      seal +
      '<br>Destination · ' +
      ['Wood shop', 'Textile shop', 'Metal shop'][c.j] +
      '</p>';
    html += '<em>' + (held ? 'INSPECTION HOLD' : c.note) + '</em><br>';
    if (stage > 0 && stage < 4 && !F.status(c.id, 2))
      html +=
        '<button class=on data-action="changeHold">' +
        (held ? 'Reinspect & release' : 'Place inspection hold') +
        '</button>';
    html +=
      '<p>Custody history · simulation time</p>' +
      c.log
        .slice()
        .reverse()
        .map(([t, str]) => '<div class=row><small>' + t + 's</small><b>' + str + '</b></div>')
        .join('');
  } else {
    html +=
      '<p>Dashed lines show inland legs. Sea routes use simulated ice escorts near the pole. Holds delay the next sailing.</p>';
    for (let r of routes)
      html +=
        '<div class=row><div><b>' +
        r.place +
        ' · ' +
        r.elf +
        '</b><br>' +
        names[r.i] +
        ' via ' +
        r.port +
        ' · ' +
        r.nm +
        ' nmi<br><em>' +
        (!r.enabled
          ? 'Held'
          : mode === 'Consolidating'
            ? Math.ceil((1 - r.t) * r.duration) + 's to hub'
            : '4 containers') +
        '</em></div><button data-action="toggleRoute" data-id="' +
        r.i +
        '">' +
        (r.enabled ? 'Hold' : 'Resume') +
        '</button></div>';
    html +=
      '<p>Open orders · ' +
      F.read(13) +
      ' batches<br>Requested lots · ' +
      [14, 15, 16].map((i) => F.read(i)).join(' / ') +
      '</p><p>Each pallet supplies four lots. A production batch uses one lot each of boards, felt and wire.</p>' +
      jobs
        .map(
          (t, i) =>
            '<div class=row>' +
            names[i] +
            ' ' +
            stock[i] +
            ' → ' +
            names[i + 3] +
            ' ' +
            stock[i + 3] +
            ' <em>' +
            (t ? Math.ceil(t) + 's' : 'Idle') +
            '</em></div>',
        )
        .join('');
  }
  let panel = $('panel'),
    scroll = panel.scrollTop;
  if (panel.dataset.html !== html) {
    panel.innerHTML = html;
    panel.dataset.html = html;
    panel.scrollTop = scroll;
  }
}
function toggleRoute(i) {
  let r = routes[i];
  r.enabled = !r.enabled;
  updatePanel();
}
$('menu').onclick = () => {
  openWishes(false);
  toggleOrder(false);
  $('panel').hidden = !$('panel').hidden;
  panels = globe ? 'routes' : workshop ? 'gifts' : 'freight';
  updatePanel();
};
function ui() {
  $('benchView').hidden = $('orderButton').hidden = !workshop;
  updateTicket();
  updateWish();
  let footer;
  const holds = boxes.filter((c) => F.status(c.id, 1));
  const count = holds.length;
  dispatch.update({
    made, loaded, benchFault, assembly, mode, paused,
    hold: count ? idOf(holds[0].id) : '',
    fault: lanes.find(l => l.phase === 7),
    missing: stock.slice(3).flatMap((n, i) => n ? [] : [names[i + 3]]),
  });
  $('jump').hidden = !workshop || !!bench || !!made || !!chase;
  $('workInfo').hidden = !workshop;
  $('watch').hidden = workshop || globe;
  $('menu').textContent = workshop ? 'Gifts ☰' : 'Manifest';
  if (workshop) {
    $('hint').hidden = true;
    let missing = stock
      .slice(3)
      .map((n, i) => (n ? '' : names[i + 3]))
      .filter(Boolean);
    $('workInfo').textContent = chase
      ? 'Fast run to ' + toyName(chase) + ' · ' + received + ' pallets received'
      : bench
        ? liveStep()
        : assembly
          ? (assembly < 1200 ? 'Moving materials' : 'Building') + ' · ' + toyName(made + 1)
          : missing.length
            ? 'Waiting for ' + missing.join(', ') + ' · Try 8× or 16×'
            : 'Ready for the next order';
    footer =
      '<div><small>BOARDS</small>' +
      stock[3] +
      '</div><div><small>FELT</small>' +
      stock[4] +
      '</div><div><small>WIRE</small>' +
      stock[5] +
      '</div><button id=giftButton data-action="openGifts">Sleigh ' +
      loaded +
      ' / ∞</button>';
  } else
    footer =
      '<div><small>VOYAGE ' +
      voyage +
      '</small>' +
      mode +
      '</div><div><small>PALLETS</small>' +
      received +
      '</div><div><small>EMPTIES</small>' +
      returned +
      '</div><div><small>HOLDS</small><em>' +
      count +
      '</em></div>';
  if ($('readings').dataset.html !== footer) {
    $('readings').innerHTML = footer;
    $('readings').dataset.html = footer;
  }
  updatePanel();
}
function crewTask(a) {
  const l = a.l,
    j = a.station,
    c = l?.current;
  const freight = c ? idOf(c.id) + ' · ' + names[c.k] : 'Bay ' + ((l?.j ?? 0) + 1);
  if (a.job === 'Lift') {
    if (!l.r) return ['Waiting for pallets', l.task || 'Awaiting vessel', freight];
    return [
      steps[l.phase] + ' · pallet ' + (l.slot + 1) + '/3',
      freight,
      'Fork ' + Math.round(l.f || 0) + ' N · Pad ' + Math.round(l.s || 0) + ' N',
    ];
  }
  if (a.job === 'Door') {
    const moving = l.doorStep;
    return [
      moving
        ? moving.index == null || moving.index === j
          ? moving.action
          : 'Standing clear of door ' + (2 - j)
        : 'On standby',
      moving ? freight : l.task || 'Waiting for freight',
      'Bay ' +
        (l.j + 1) +
        ' · Door ' +
        (j + 1) +
        ' · ' +
        Math.round((Math.abs(l.doorData.qpos[j * 2]) * 180) / Math.PI) +
        '°',
    ];
  }
  if (a.job === 'Stores') {
    const progress = F.read(10 + j),
      arrival = F.read(19 + j);
    return [
      progress
        ? ['Sawing boards', 'Making felt', 'Drawing wire'][j] +
          ' · ' +
          Math.floor(progress / 14) +
          '%'
        : arrival
          ? 'Receiving ' + names[F.read(22 + j)]
          : assembly && assembly < 1200
            ? 'Feeding the workshop'
            : 'Waiting for material',
      names[j] + ' · ' + stock[j] + ' lots',
      names[j + 3] + ' · ' + stock[j + 3] + ' ready',
    ];
  }
  if (a.job === 'Wrapping') {
    let g = gifts.at(-1),
      age = g ? (shopTime - g.born) / 200 : Infinity;
    return age < 10
      ? [
          age < 3 ? 'Receiving toy' : age < 4 ? 'Wrapping gift' : 'Sending to sleigh',
          g.id + ' · ' + g.toy,
          g.name,
        ]
      : ['Waiting for a toy', loaded + ' aboard the sleigh'];
  }
  const aPart = bench?.list[bench.i],
    scale = a.job === 'Scale';
  if (!aPart)
    return [
      assembly && assembly < 1200 ? 'Materials arriving' : 'Waiting for parts',
      ticket?.toy || 'Next order',
    ];
  const active = scale ? bench.step <= 2 : bench.step >= 3;
  return [
    benchFault || (active ? liveStep() : scale ? 'Waiting for the jig' : 'Waiting for the scale'),
    ticket.id + ' · ' + ticket.toy,
    scale
      ? 'Target ' + aPart.g + ' g · ' + F.read(26) + ' weighed'
      : F.read(25) + ' / ' + bench.list.length + ' attached',
  ];
}
function routeInfo(r) {
  let progress =
    mode === 'Consolidating'
      ? r.t
      : mode === 'Returning empties'
        ? 1 - Math.min(1, Math.abs(ship.position.x) / 115)
        : 1;
  return [
    r.elf + ' · ' + names[r.i] + ' via ' + r.port,
    r.via,
    r.nm.toLocaleString('en-US') + ' nmi by sea',
    !r.enabled
      ? 'Supply held'
      : mode === 'Returning empties'
        ? 'Returning empties'
        : progress === 1
          ? 'At the hub'
          : progress < r.board
            ? 'Inland transfer'
            : progress < r.arctic
              ? 'At sea'
              : 'Ice escort',
  ];
}
function inspect() {
  if (!focus) return;
  let l = focus.l,
    d = $('detail'),
    c = focus.c || l?.current;
  d.hidden = false;
  if (focus.type === 'elf' || focus.route) {
    const lines = focus.route ? routeInfo(focus.route) : crewTask(focus);
    const html =
      '<b>' + focus.title + ' ×</b><br><em>' + lines[0] + '</em><br>' + lines.slice(1).join('<br>');
    if (d.innerHTML !== html) d.innerHTML = html;
    return;
  }
  if (focus.type === 'gift' && made) {
    let g = gifts[made - 1];
    d.innerHTML = '<b>' + g.id + ' · ' + g.toy + ' ×</b><br>' + g.name + '<br>' + g.address;
    return;
  }
  if (focus.type === 'lab') {
    d.innerHTML = '<b>Elf R&D Lab ×</b><br><em>' + lab.status() + '</em>';
    return;
  }
  if (focus.type === 'santa') {
    d.innerHTML =
      '<b>Santa Claus ×</b><br><em>' +
      (phoneStart !== null
        ? 'Checking his phone'
        : made > loaded
          ? 'Receiving ' + gifts.at(-1).id
          : 'Watching the gift line') +
      '</em><br>' +
      loaded +
      ' gifts aboard · ∞ capacity';
    return;
  }
  if (focus.type === 'sleigh') {
    d.innerHTML = '<b>Santa’s sleigh ×</b><br>' + loaded + ' gifts aboard · ∞ capacity';
    return;
  }
  d.innerHTML =
    '<b>' +
    focus.title +
    ' ×</b>' +
    (c
      ? '<br>' +
        idOf(c.id) +
        ' · ' +
        names[c.k] +
        '<br>' +
        (F.status(c.id, 1)
          ? 'Inspection hold'
          : l?.r
            ? steps[l.phase] + ' ' + (l.slot + 1) + '/3'
            : l?.task || c.note) +
        (l?.r ? '<br>Fork ' + Math.round(l.f || 0) + ' N · Pad ' + Math.round(l.s || 0) + ' N' : '')
      : '');
}
function tick() {
  elapsed += 0.005;
  F.advance();
  stepAssembly();
  if (++sub === 5) {
    sub = 0;
    run.next();
  }
  for (let l of lanes) if (l.d && l.phase !== 7) moveLift(l, l.j, l.r);
}
// Warehouse and toy line. All visible work is driven by Rust ticks and ledger receipts.
let loaded = 0,
  shopTime = 0,
  gifts = [],
  query = '',
  giftPage = 0;
const workshopFloor = group(Y),
  stores = [],
  colorsWrap = [0xb62040, 0x237868, 0x3264ae, 0xcd5931],
  ribbon = [gold, cream, 0xfac2be, 0x8ae7cb];
const toyNames = ['Wooden locomotive', 'Stunt plane', 'Little rover', 'Clockwork robot'];
const catalog = [...originals];
const registered = new Map();
function register(plan, heading) {
  if (!valid(plan)) return -2;
  const title = plan.type === 'assembly' && typeof heading === 'string' &&
    /^[A-Za-z][A-Za-z0-9]{1,19}( [A-Za-z0-9]{1,20}){0,3}$/.test(heading) ? heading : '';
  const key = JSON.stringify([plan,title]);
  if (registered.has(key)) return registered.get(key);
  const model = buildToy(plan);
  const pieces = model.children.map(node => node.userData);
  const k = F.blueprint(...pieces.map(({stock,cc}) =>
    ['pine','felt','wire'].indexOf(stock)*1000 + Math.min(999,Math.max(1,Math.round(cc)))));
  if (!k) return -2;
  registered.set(key,k);
  catalog[k] = product(plan);
  if (title) catalog[k].name = title;
  if (plan.type === 'assembly') catalog[k].assembly = compile(plan);
  recipes[k] = pieces.map(({name},i) => [name,F.spec(k,i,0),F.spec(k,i,1)]);
  photograph(k,model);
  parts[k] = model.clone();
  parts[k].position.y = 1.26;
  toyBench.add(parts[k]);
  toyKinds[k] = model;
  movingToy.add(model);
  parcels[k] = wrapped(movingToy,0,0,0,k);
  parts[k].visible = model.visible = parcels[k].visible = false;
  return k;
}
const wishOrders = new Map();
function toyName(n) {
  const k = F.toy_kind(n);
  return wishOrders.has(n) ? catalog[k].name : toyNames[k];
}
let activeWish = 0,
  chase = 0;
const wishCard = $('wishCard');
function openWishes(open) {
  wishCard.hidden = !open;
  $('wishButton').setAttribute('aria-expanded', String(open));
  if (open) {
    $('panel').hidden = true;
    toggleOrder(false);
    updateWish();
  }
}
function wishId(n) {
  return 'G-' + String(n).padStart(6, '0');
}
function showBlueprint(assembly,n,k) {
  const details = $('blueprint');
  details.hidden = !assembly;
  details.open = false;
  $('partList').replaceChildren();
  $('exportPlan').removeAttribute('href');
  if (!assembly) return;
  const mm = values => values.map(v => Math.round(v*600)/10);
  const parts = assembly.map(({role,stock,at,size,parent,face,shape,color},i) => {
    const id = i+1;
    const grams = recipes[k][i][2];
    const row = document.createElement('li');
    const mount = parent === undefined ? 'main part' : face + ' of ' + assembly[parent].role;
    row.textContent = role + ' · ' + stock + ' · ' + grams + ' g · ' + mount;
    $('partList').append(row);
    return { id, role, stock, grams, shape, color, centerMm:mm(at), sizeMm:mm(size),
      ...(parent !== undefined && {mount:{parent:parent+1,face}}) };
  });
  const file = { schema:'polar-toy/1', order:wishId(n), parts,
    assumptions:['Toy preview only', 'Y up', 'Connections use bounding boxes'] };
  $('exportPlan').download = wishId(n) + '.json';
  $('exportPlan').href = 'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(file,null,2));
}
function showWish(n, kind) {
  $('inference').hidden = true;
  activeWish = n;
  $('wishTickets').hidden = !wishOrders.size || (n && wishOrders.size < 2);
  $('wishTickets').value = n ? String(n) : '';
  const item = catalog[kind];
  $('wishResult').hidden = !n;
  $('wishAnswer').textContent =
    n || !item ? (item?.answer || reply(kind)) : 'The bench queue is full. Try again after a gift ships.';
  if (n) {
    $('wishProduct').textContent = item.name;
    showBlueprint(item.assembly,n,kind);
    $('planStats').hidden = kind < CUSTOM;
    if (kind >= CUSTOM) {
      const grams = recipes[kind].reduce((sum,[,q,g]) => sum + q*g,0);
      $('planStats').textContent = recipes[kind].length + ' parts · ' + grams + ' g';
    }
    const code = wishOrders.get(n).code;
    $('wishLabel').textContent = (code ? 'Wish ' + code : item.request) + '  /  ' + wishId(n);
    $('wishImage').getContext('2d').drawImage(photos[kind], 0, 0, 164, 140);
  }
  openWishes(true);
}
function acceptWish(kind, receipt) {
  if (!Number.isInteger(kind) || !catalog[kind]) return showWish(0, kind === -1 ? -1 : -2);
  const n = F.request_toy(kind);
  if (n) {
    const code = /^[0-9a-f]{64}$/.test(receipt) ? receipt.slice(0, 6).toUpperCase() : null;
    wishOrders.set(n, { kind, code });
    researchWish(n);
    $('wishTickets').add(new Option(wishId(n) + ' · ' + catalog[kind].name, String(n)));
  }
  showWish(n, kind);
}
function updateWish() {
  const n = activeWish;
  if (!n) {
    $('wishButton').textContent = 'Try online';
    return;
  }
  const label =
    n <= loaded
      ? 'Aboard the sleigh'
      : n <= made
        ? F.gift(n, 4)
          ? 'On the conveyor'
          : 'Wrapping'
        : bench?.n === n
          ? liveStep()
          : n === made + 1
            ? assembly
              ? 'Materials en route'
              : 'Waiting for materials'
            : 'Queued · ' + (n - made - 1) + ' ahead';
  $('wishStatus').textContent = label;
  $('wishWatch').textContent =
    n <= loaded
      ? 'Find in manifest'
      : chase === n
        ? 'Stop fast run'
        : n <= made
          ? 'Follow gift'
          : bench?.n === n
            ? 'View bench'
            : 'Run to my build';
  $('wishButton').textContent = n <= loaded ? '✓ Aboard' : '✦ Wish ' + n;
}
$('wishButton').onclick = () => openWishes(wishCard.hidden);
$('wishSanta').onclick = () => {
  message.click();
  $('wishSanta').hidden = true;
};
$('wishClose').onclick = () => openWishes(false);
$('wishTickets').onchange = (e) => {
  const n = Number(e.target.value);
  if (n) showWish(n, wishOrders.get(n).kind);
};
function researchWish(n) {
  const { kind } = wishOrders.get(n);
  const rows = recipes[kind];
  lab.start({
    rows, id: wishId(n), name: catalog[kind].name, model: toyKinds[kind], photo: photos[kind],
    count: rows.reduce((total, [,qty]) => total + qty, 0),
    grams: rows.reduce((total, [,qty,g]) => total + qty*g, 0),
  });
}
$('labView').onclick = $('wishLab').onclick = () => {
  if (!lab) return;
  $('panel').hidden = true;
  toggleOrder(false);
  previousView = null;
  message.hidden = true;
  chase = 0;
  fastForward = false;
  $('jump').textContent = 'Run to bench';
  openWishes(false);
  if (activeWish) researchWish(activeWish);
  follow(lab.root.userData.item);
};
$('wishWatch').onclick = () => {
  previousView = null;
  if (chase === activeWish) {
    chase = 0;
    updateWish();
    return;
  }
  chase = 0;
  fastForward = false;
  $('jump').textContent = 'Run to bench';
  setShop();
  openWishes(false);
  if (activeWish <= loaded) {
    query = wishId(activeWish);
    giftPage = 0;
    openGifts();
    $('giftSearch').value = query;
    giftPanel();
    return;
  }
  if (activeWish <= made) follow(movingToy.userData.item);
  else {
    follow(toyBench.userData.item);
    zoom = innerWidth < 620 ? 7.3 : 6.5;
    if (bench?.n !== activeWish) chase = activeWish;
  }
  if (paused) $('pause').click();
};
function advanceToWish(deadline) {
  if (!chase) return;
  if (
    paused ||
    focus?.obj !== toyBench ||
    !workshop ||
    benchFault ||
    boxes.some((c) => F.status(c.id, 1)) ||
    lanes.some((l) => l.phase === 7)
  ) {
    chase = 0;
    return;
  }
  for (let i = 0; i < 500; i++) {
    if (bench?.n === chase || F.read(6) >= chase || benchFault) {
      chase = 0;
      sync();
      break;
    }
    if (i % 16 === 15 && performance.now() > deadline) break;
    tick();
  }
}

const recipients = [
  'Mira',
  'Theo',
  'Noor',
  'Pia',
  'Jasper',
  'Sora',
  'Kian',
  'Lucy',
  'Amara',
  'Beau',
  'Cleo',
  'Leo',
  'Ivy',
  'Enzo',
  'Ari',
  'Nia',
  'Rowan',
  'Eli',
  'Aya',
  'Robin',
  'Ada',
  'Kai',
  'Fern',
  'Ida',
  'Ravi',
  'Owen',
  'Skye',
  'Jules',
  'Luna',
  'Arlo',
  'Oona',
  'Tali',
];
const families = [
  'Starling',
  'Snowfern',
  'Bellbrook',
  'Silverpine',
  'Everfrost',
  'Foxglove',
  'Winterbee',
  'Hollywind',
  'Brightwood',
  'Cloudberry',
  'Icicle',
  'Lantern',
  'Thistle',
  'Daylark',
  'Pebble',
  'Emberfield',
  'Brookvale',
  'Moonlight',
  'Bramble',
  'Redleaf',
  'Orchard',
  'Mistbell',
  'Wrenley',
  'Mosslight',
  'Roseglow',
  'Gingerbrook',
  'Dovehill',
  'Frostwick',
  'Duskvale',
  'Birchfall',
  'Oakwhistle',
  'Northwind',
];
const streets = [
  'Peppermint Way',
  'Larkspur Row',
  'Candlewick Lane',
  'Starlight Crescent',
  'Honeycomb Hill',
  'Cocoa Walk',
  'Mittens Court',
  'Sugarplum Terrace',
  'Marshmallow Mews',
  'Silver Bell Road',
  'Reindeer Rise',
  'Firefly Path',
];
const towns = [
  'Snowmallow',
  'Glimmerwick',
  'Whisperfjord',
  'Pinebell',
  'Sugarvale',
  'Everglow',
  'Moonberry',
  'Cloudhaven',
];
function giftRecord(n) {
  const k = F.toy_kind(n);
  const code = (n * 613 + 157) % 1024;
  const loads = [0, 1, 2].map((j) => F.gift(n, j));
  return {
    n,
    id: wishId(n),
    k,
    toy: toyName(n),
    name: wishOrders.has(n)
      ? wishOrders.get(n).code
        ? 'Wish ' + wishOrders.get(n).code
        : 'Your wish'
      : recipients[code % 32] + ' ' + families[code >> 5],
    address: wishOrders.has(n)
      ? 'North Pole pickup'
      : ((n * 73) % 997) +
        1 +
        ' ' +
        streets[(n * 7) % 12] +
        ', ' +
        towns[(n * 3) % 8] +
        ', Winter Isles WI-' +
        String(10000 + n),
    loads,
    containers: loads.map((k) => idOf(Math.floor((k - 1) / 3) % 24)),
    born: F.gift(n, 3),
  };
}
function wrapped(p, x, y, z, n) {
  let o = group(p, x, y, z),
    c = colorsWrap[n % 4],
    r = ribbon[n % 4];
  box(o, c, 0, 0.49, 0, 1.18, 0.98, 1.04);
  box(o, c, 0, 0.95, 0, 1.24, 0.18, 1.1);
  box(o, r, 0, 0.53, 0, 0.18, 1.06, 1.12);
  box(o, r, 0, 0.53, 0, 1.25, 1.06, 0.16);
  for (let s of [-1, 1])
    box(o, r, s * 0.17, 1.15, 0, 0.18, 0.102, 0.116, ring).rotation.z = s * 0.34;
  box(o, white, 0.33, 0.77, 0.535, 0.33, 0.21, 0.03).rotation.z = 0.22;
  return o;
}
// One assembly group per physical piece, in bill-of-materials order.
function toy(p, k) {
  const model = group(p),
    w = 0xe4ad65,
    c = colorsWrap[k % 4];
  const piece = (x, y, z) => group(model, x, y, z);
  function block(color, x, y, z, a, b, d) {
    return box(piece(x, y, z), color, 0, 0, 0, a, b, d);
  }
  function cylinder(color, x, y, z, r, h, axis) {
    return tube(piece(x, y, z), color, 0, 0, 0, r, h, axis);
  }
  if (k === 0 || k === 2) {
    block(w, 0, 0.32, 0, 1.64, 0.18, 0.72);
    if (k === 0) {
      cylinder(red, 0.26, 0.685, 0, 0.284, 1.04, 'x');
      block(green, -0.54, 0.75, 0, 0.56, 0.74, 0.72);
      block(gold, -0.54, 1.16, 0, 0.73, 0.09, 0.88);
    } else {
      block(c, 0, 0.55, 0, 1.54, 0.32, 0.76);
      block(ice, -0.1, 0.89, 0, 0.85, 0.4, 0.72);
      block(c, -0.1, 1.13, 0, 0.95, 0.1, 0.81);
    }
    for (let a of [-1, 1])
      for (let b of [-1, 1]) {
        let wheel = piece(a * 0.51, 0.24, b * 0.44);
        tube(wheel, ink, 0, 0, 0, 0.24, 0.15, 'z');
        tube(wheel, gold, 0, 0, b * 0.082, 0.104, 0.024, 'z');
      }
    for (let s of [-1, 1]) cylinder(steel, s * 0.51, 0.24, 0, 0.04, 0.93, 'z');
    if (!k) {
      let stack = piece(0.51, 1.11, 0);
      tube(stack, ink, 0, 0, 0, 0.115, 0.34);
      tube(stack, gold, 0, 0.17, 0, 0.16, 0.1);
      for (let s of [-1, 1]) block(red, s * 0.52, 0.2, 0, 0.22, 0.06, 0.38);
    } else {
      block(gold, 0.8, 0.58, 0, 0.08, 0.2, 0.55);
      for (let s of [-1, 1]) block(blue, -0.13, 0.91, 0.372 * s, 0.33, 0.24, 0.036);
    }
  } else if (k === 1) {
    cylinder(w, 0, 0.56, 0, 0.26, 1.83, 'x');
    for (let s of [-1, 1]) block(red, 0, 0.56, s * 0.665, 0.57, 0.115, 0.91);
    block(c, -0.72, 0.85, 0, 0.4, 0.52, 0.08);
    block(gold, -0.74, 0.59, 0, 0.32, 0.09, 0.83);
    piece(0.96, 0.57, 0).add(new T.Mesh(cube, mats[ink]));
    let prop = model.children.at(-1).children[0];
    prop.scale.set(0.08, 1.05, 0.095);
    prop.rotation.x = 0.46;
    cylinder(red, 0.97, 0.57, 0, 0.089, 0.2, 'x');
    for (let s of [-1, 1]) block(blue, 0.02, 0.473, s * 0.84, 0.26, 0.06, 0.28);
  } else if (k === 4) {
    // A pine phone lying face up. Screen artwork belongs to the painted insert.
    block(w, 0, 0.09, 0, 1.04, 0.18, 1.84);
    const face = block(ink, 0, 0.2, 0, 0.97, 0.04, 1.74).parent;
    box(face, 0x20b3ad, 0, 0.025, 0.02, 0.87, 0.012, 1.38);
    for (let i = 0; i < 6; i++)
      box(
        face,
        [gold, cream, red, ice, green, white][i],
        ((i % 3) - 1) * 0.26,
        0.036,
        0.12 + Math.floor(i / 3) * 0.3,
        0.18,
        0.012,
        0.18,
      );
    for (let i = 0; i < 4; i++)
      box(face, white, 0.18 + i * 0.055, 0.036, -0.49 - i * 0.025, 0.035, 0.012, 0.06 + i * 0.05);
    block(steel, 0, 0.235, -0.76, 0.5, 0.03, 0.14);
    for (const x of [-0.15, 0, 0.15]) cylinder(ice, x, 0.265, -0.76, 0.05, 0.035, 'y');
    block(gold, 0, 0.235, 0.8, 0.24, 0.03, 0.055);
  } else if (k === 5) {
    block(ink, 0, 0.13, 0, 1.34, 0.26, 1.05);
    const glass = block(0x2196a5, 0, 0.28, 0, 1.2, 0.04, 0.88).parent;
    for (const x of [-0.11, 0.11]) box(glass, white, x, 0.025, 0, 0.12, 0.016, 0.35);
    for (const s of [-1, 1])
      block(s < 0 ? 0x25cbd4 : 0xe74d50, s * 0.83, 0.13, 0, 0.32, 0.26, 1.05);
    const pad = block(ink, -0.83, 0.295, 0, 0.25, 0.07, 0.08).parent;
    box(pad, ink, 0, 0, 0, 0.08, 0.07, 0.25);
    for (const [x, z] of [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ])
      cylinder(gold, 0.83 + x * 0.1, 0.29, z * 0.13, 0.048, 0.06, 'y');
  } else if (k === 6) {
    for (const s of [-1, 1]) block(cream, 0, 0.085, s * 0.39, 1.56, 0.17, 0.62);
    for (const s of [-1, 1]) block(red, 0, 0.32, s * 0.39, 1.48, 0.3, 0.58);
    for (const s of [-1, 1]) block(ink, -0.43, 0.61, s * 0.39, 0.61, 0.28, 0.56);
    for (const s of [-1, 1]) block(gold, -0.43, 0.78, s * 0.39, 0.62, 0.06, 0.57);
    for (const s of [-1, 1])
      for (const x of [0.05, 0.32]) block(white, x, 0.49, s * 0.39, 0.092, 0.04, 0.6);
  } else if (k === 7) {
    // The headband lies flat, with both cushions facing upward.
    block(w, 0, 0.085, -0.69, 1.7, 0.17, 0.21);
    for (const s of [-1, 1]) block(steel, s * 0.74, 0.085, -0.145, 0.22, 0.17, 0.88);
    for (const s of [-1, 1]) cylinder(0x15766e, s * 0.54, 0.12, 0.61, 0.38, 0.24, 'y');
    for (const s of [-1, 1]) {
      const ear = piece(s * 0.54, 0.32, 0.61);
      tube(ear, ink, 0, 0, 0, 0.35, 0.16);
      tube(ear, gold, 0, 0.08, 0, 0.18, 0.015);
    }
  } else if (k === 8) {
    block(green, 0, 0.065, 0, 1.86, 0.13, 1.53);
    block(w, 0, 0.55, 0, 1.45, 0.84, 1.05);
    for (const s of [-1, 1])
      block(red, s * 0.43, 1.13, 0, 0.986, 0.12, 1.32).rotation.z = -s * 0.48;
    block(blue, 0, 0.435, 0.55, 0.32, 0.61, 0.05);
    for (const s of [-1, 1]) block(ice, s * 0.45, 0.71, 0.55, 0.297, 0.27, 0.05);
    block(ink, 0.52, 1.379, -0.27, 0.19, 0.36, 0.19);
  } else if (k === 9) {
    block(steel, 0, 0.075, 0, 1.69, 0.15, 1.15);
    cylinder(gold, 0, 0.18, -0.5, 0.065, 1.49, 'x');
    block(w, 0, 0.778, -0.51, 1.69, 1.09, 0.11);
    const display = block(blue, 0, 0.78, -0.44, 1.54, 0.94, 0.03).parent;
    box(display, ice, 0, 0, 0.02, 0.72, 0.05, 0.016);
    box(display, gold, -0.26, 0, 0.03, 0.2, 0.05, 0.016);
    const keys = block(ink, 0, 0.173, -0.112, 1.48, 0.046, 0.56).parent;
    for (let i = 0; i < 24; i++)
      box(
        keys,
        cream,
        ((i % 8) - 3.5) * 0.174,
        0.031,
        (Math.floor(i / 8) - 1) * 0.17,
        0.139,
        0.018,
        0.127,
      );
    block(ice, 0, 0.16, 0.363, 0.55, 0.02, 0.306);
  } else if (k === 10) {
    cylinder(gold, 0, 0.13, 0, 0.46, 0.26, 'y');
    cylinder(cream, 0, 0.285, 0, 0.392, 0.05, 'y');
    for (const s of [-1, 1]) block(0x754834, 0, 0.075, s * 0.715, 0.47, 0.15, 0.57);
    block(ink, 0.109, 0.322, 0, 0.235, 0.024, 0.041);
    block(ink, 0, 0.346, -0.14, 0.038, 0.024, 0.311);
    cylinder(gold, 0.49, 0.13, 0, 0.065, 0.13, 'x');
  } else {
    block(c, 0, 0.6, 0, 0.72, 0.64, 0.5);
    block(steel, 0, 1.21, 0, 0.92, 0.58, 0.62);
    for (let s of [-1, 1]) block(w, s * 0.45, 0.6, 0, 0.2, 0.55, 0.35);
    for (let s of [-1, 1]) block(ink, s * 0.2, 0.145, 0, 0.31, 0.29, 0.46);
    for (let s of [-1, 1]) block(ice, s * 0.21, 1.24, 0.33, 0.12, 0.12, 0.06);
    let aerial = piece(0, 1.65, 0);
    tube(aerial, ink, 0, 0, 0, 0.04, 0.3);
    box(aerial, gold, 0, 0.14, 0, 0.115, 0.115, 0.115, ball);
    tube(piece(0, 0.59, -0.32), cream, 0, 0, 0, 0.13, 0.17, 'z');
    let key = piece(0, 0.6, -0.5);
    tube(key, gold, 0, 0, 0, 0.055, 0.23, 'z');
    box(key, gold, 0, 0, -0.12, 0.45, 0.11, 0.08);
  }
  return model;
}
const labels = [
  ['Chassis', 'Boiler', 'Cab', 'Roof', 'Wheels', 'Axles', 'Chimney', 'Felt pads'],
  ['Fuselage', 'Wing panels', 'Tail fin', 'Tailplane', 'Propeller', 'Shaft', 'Felt pads'],
  ['Chassis', 'Body', 'Cabin', 'Roof', 'Wheels', 'Axles', 'Light bar', 'Felt seats'],
  ['Torso', 'Head', 'Arms', 'Feet', 'Felt eyes', 'Antenna', 'Spring', 'Wind-up key'],
  ['Pine case', 'Painted screen', 'Lens mount', 'Wood lenses', 'Home key'],
  ['Shell', 'Pause screen', 'Grips', 'D-pad', 'Buttons'],
  ['Soles', 'Uppers', 'Ankle cuffs', 'Trims', 'Laces'],
  ['Headband', 'Sliders', 'Cups', 'Felt pads'],
  ['Lawn', 'Walls', 'Roof panels', 'Door', 'Windows', 'Chimney'],
  ['Base', 'Hinge', 'Lid', 'Display', 'Keyboard', 'Trackpad'],
  ['Case', 'Dial', 'Straps', 'Hands', 'Crown'],
];
let recipes,
  bench = null,
  toolHead,
  readout,
  scaleDisplay,
  benchFault = '',
  benchLog = [],
  modelsBench = [];
const phases = ['Feed', 'Lower', 'Weigh', 'Lift', 'Transfer', 'Align', 'Seat', 'Release'];
const scaleX = -1.38,
  jigX = 1.2,
  units = 8,
  panY = 0.31;
function setupBench() {
  const p = toyBench;
  box(p, steel, scaleX, 1.4, 0, 2.46, 0.29, 2.64);
  box(p, cream, scaleX, 1.535, 0, 2.36, 0.07, 2.54);
  box(p, green, jigX, 1.302, 0, 2.44, 0.08, 2.6);
  box(p, brass, jigX, 1.345, 0, 2.31, 0.018, 2.45);
  for (let x of [-2.78, 2.78]) {
    box(p, steel, x, 2.89, -1.49, 0.135, 3.3, 0.15);
    box(p, safety, x, 4.55, -0.65, 0.16, 0.14, 1.85);
  }
  box(p, iron, 0, 4.53, -0.51, 5.75, 0.17, 0.23);
  const carriage = group(p);
  toolHead = group(carriage);
  box(toolHead, safety, 0, 0, 0, 0.43, 0.29, 0.43);
  box(toolHead, iron, 0, -0.195, 0, 0.25, 0.105, 0.24);
  toolHead.rod = box(carriage, steel, 0, 3, 0, 0.09, 1, 0.09);
  toolHead.slide = box(carriage, safety, 0, 4.6, 0, 0.19, 0.17, 2);
  toolHead.visible = toolHead.rod.visible = toolHead.slide.visible = false;
  for (let x of [-2, 1]) {
    box(p, ink, x, 1.45, -1.57, 0.98, 0.42, 0.38);
    for (let a of [-1, 1])
      box(p, a === 1 ? green : red, x + a * 0.25, 1.71, -1.57, 0.16, 0.14, 0.16);
  }
  scaleDisplay = document.createElement('canvas');
  scaleDisplay.width = 768;
  scaleDisplay.height = 164;
  readout = new T.CanvasTexture(scaleDisplay);
  readout.colorSpace = T.SRGBColorSpace;
  readout.generateMipmaps = false;
  readout.minFilter = T.LinearFilter;
  put(
    p,
    new T.Mesh(new T.PlaneGeometry(2.78, 0.595), new T.MeshBasicMaterial({ map: readout })),
    scaleX,
    1.05,
    1.845,
  );
}
function buildAssemblyModel(k) {
  const list = recipes[k].flatMap(([name, q, g], row) =>
    Array.from({ length: q }, (_, i) => ({ row, name, ordinal: i + 1, q, g })),
  );
  let bodies = '',
    locks = '';
  const pieces = parts[k].children;
  if (list.length !== pieces.length) throw Error('Recipe count');
  for (let [i, a] of list.entries()) {
    const node = pieces[i];
    node.updateWorldMatrix(true, true);
    const bounds = new T.Box3().setFromObject(node),
      size = bounds.getSize(new V()),
      mid = bounds.getCenter(new V());
    a.offset = mid.sub(node.getWorldPosition(new V()));
    a.h = size.y / 2;
    a.target = node.position
      .clone()
      .add(a.offset)
      .add(new V(jigX, 0.1, 0));
    a.mass = (a.g * (1 + (((i * 31 + k * 17 + 7) % 19) - 9) * 0.002)) / 1000;
    const xyz = a.target
      .toArray()
      .map((z) => z / units)
      .join(' ');
    const axes = ['1 0 0', '0 1 0', '0 0 1'];
    bodies += '<body name="unit' + i + '" pos="' + xyz + '">';
    for (let [axis, direction] of axes.entries()) {
      let joint = 'j' + i + 'a' + axis;
      bodies += '<joint name="' + joint + '" type="slide" axis="' + direction + '"/>';
      locks +=
        '<joint joint1="' +
        joint +
        '" ' +
        (i ? 'joint2="j0a' + axis + '"' : '') +
        ' active="false" solref=".012 1" solimp=".999 .999 .001"/>';
    }
    bodies +=
      '<geom name="part' +
      i +
      '" type="box" size="' +
      size
        .toArray()
        .map((v) => Math.max(v / 16, 0.001))
        .join(' ') +
      '" mass="' +
      a.mass +
      '" contype="1" conaffinity="0" solref=".012 1"/></body>';
  }
  const xml =
    '<mujoco><option timestep=".005" gravity="0 -9.81 0" integrator="implicitfast"/><worldbody><geom name="pan" type="box" pos="-.1725 .02875 0" size=".1475 .01 .15875" contype="0" conaffinity="1" solref=".012 1"/><site name="surface" type="box" pos="-.1725 .03875 0" size=".148 .003 .16"/>' +
    bodies +
    '</worldbody><equality>' +
    locks +
    '</equality><sensor><touch name="loadcell" site="surface"/></sensor></mujoco>';
  return { m: M.MjModel.from_xml_string(xml), list };
}
function startAssembly(n) {
  const k = F.toy_kind(n),
    { m, list } = (modelsBench[k] ??= buildAssemblyModel(k));
  const d = new M.MjData(m);
  // Only initialize poses here. All subsequent translations are MuJoCo results.
  for (let [i, a] of list.entries()) {
    d.qpos.set(
      [
        (scaleX - a.target.x) / units,
        (1.36 - a.target.y) / units,
        (-1.95 - i * 2.6 - a.target.z) / units,
      ],
      i * 3,
    );
  }
  bench = { n, k, d, m, list, i: 0, step: 0, age: 0, reading: 0 };
}
function stepAssembly() {
  if (benchFault) return;
  if (F.read(9) !== 1200) {
    if (bench) {
      bench.d.delete();
      bench = null;
    }
    return;
  }
  if (!bench) startAssembly(F.read(6) + 1);
  const b = bench,
    { i, d, m, list, step } = b;
  if (i === list.length) return;
  let a = list[i],
    q = d.qpos,
    u = d.qvel,
    forces = d.qfrc_applied,
    eq = d.eq_active;
  const duration = [145, 95, 0, 110, 165, 126, 0, 0][step];
  let f = duration ? Math.min(1, b.age / duration) : 1;
  let w = f * f * (3 - 2 * f);
  const high = 2.19,
    rest = panY + a.h,
    plane = rest + 0.055;
  const fromZ = -1.95 - i * 2.6;
  let x = scaleX,
    y = high,
    z = 0;
  if (step === 0) {
    y = 1.36;
    z = -1.95 * (1 - w);
  }
  if (step === 1) y = 1.36 + (plane - 1.36) * w;
  if (step === 2) y = rest;
  if (step === 3) y = rest + (high - rest) * w;
  if (step >= 4) {
    let t = step === 4 ? w : 1;
    x += (a.target.x - x) * t;
    z = a.target.z * t;
  }
  if (step >= 5) y = high + (a.target.y - high) * (step === 5 ? w : 1);
  const released = step === 2 || step === 7;
  forces.fill(0);
  // Gravity-balanced feed queue behind the pan.
  for (let j = i + 1; j < list.length; j++) {
    const future = list[j],
      idx = j * 3;
    forces[idx + 1] = future.mass * 9.81;
    let zGoal = (-1.95 - (j - i) * 2.6 + (step >= 3 ? 2.6 : 0) - future.target.z) / units;
    forces[idx + 2] =
      future.mass * Math.max(-25, Math.min(25, (zGoal - q[idx + 2]) * 680 - u[idx + 2] * 48));
  }
  const goal = [(x - a.target.x) / units, (y - a.target.y) / units, (z - a.target.z) / units];
  if (!released)
    for (let j = 0; j < 3; j++) {
      let idx = i * 3 + j;
      forces[idx] =
        a.mass *
        Math.max(-50, Math.min(50, (goal[j] - q[idx]) * 2250 - u[idx] * 89 + (j === 1 ? 9.81 : 0)));
    }
  M.mj_step(m, d);
  const pos = i * 3;
  const speed = Math.hypot(u[pos], u[pos + 1], u[pos + 2]);
  let error = Math.hypot(q[pos] - goal[0], q[pos + 1] - goal[1], q[pos + 2] - goal[2]);
  const force = d.sensordata[0];
  b.reading = (force * 1000) / 9.81;
  b.age++;
  let next = false;
  if (step === 2 || step === 7) {
    let fixed = true;
    if (step === 7)
      for (let j = 0; j < pos + 3; j++) {
        error = Math.max(error, Math.abs(q[j]));
        if (!eq[j]) fixed = false;
      }
    next = F.bench_sample(i, step === 7, force, speed, error, released, step === 7 && fixed);
    if (next && step === 7) {
      benchLog.push({
        gift: b.n,
        part: a.name,
        index: a.ordinal,
        nominal: a.g,
        measured: F.weigh_in(b.n, i),
        errorMm: error * 1000,
      });
      b.i++;
      b.step = 0;
      b.age = 0;
      return;
    }
  } else if (step === 6) {
    if (error < 0.0006 && speed < 0.002 && b.age >= 12) {
      for (let j = 0; j < 3; j++) eq[pos + j] = 1;
      next = true;
    }
  } else next = b.age >= duration && error < 0.001 && speed < 0.017;
  if (next) {
    b.step++;
    b.age = 0;
  } else if (b.age > duration + 310) {
    benchFault = phases[step] + ' failed · ' + a.name + ' ' + a.ordinal;
    console.warn(benchFault, error, speed, b.reading);
  }
}
function liveStep() {
  if (!bench) return '';
  let a = bench.list[bench.i];
  if (!a) return 'Verified';
  return (
    benchFault ||
    phases[bench.step] +
      ' · ' +
      a.name +
      (a.q > 1 ? ' ' + a.ordinal + '/' + a.q : '') +
      (bench.step === 2 ? ' · ' + bench.reading.toFixed(2) + ' g' : '')
  );
}
function drawAssembly() {
  for (let [k, o] of parts.entries()) {
    o.visible = !!bench && k === bench.k;
    if (!o.visible) continue;
    const { d, list, i, step } = bench;
    let q = d.qpos;
    o.children.forEach((node, j) => {
      let a = list[j];
      node.visible = j <= i && !(j === i && step === 0 && bench.age < 2);
      if (!node.visible) return;
      node.position
        .copy(a.target)
        .sub(a.offset)
        .add(new V(q[j * 3], q[j * 3 + 1], q[j * 3 + 2]).multiplyScalar(units));
    });
  }
  const active = bench && bench.i < bench.list.length;
  toolHead.visible = toolHead.rod.visible = toolHead.slide.visible = !!active;
  if (!active) return;
  let { d, i, list, step } = bench,
    a = list[i],
    q = d.qpos;
  let t = a.target.clone().add(new V(q[i * 3], q[i * 3 + 1], q[i * 3 + 2]).multiplyScalar(units));
  let lift = step === 2 || step === 7 ? 0.23 * Math.min(1, bench.age / 12) : 0;
  let top = t.y + 1.26 + a.h + 0.25 + lift;
  toolHead.position.set(t.x, top, t.z);
  let length = Math.max(0.01, 4.55 - top);
  toolHead.rod.position.set(t.x, top + length / 2, t.z);
  toolHead.rod.scale.y = length;
  toolHead.slide.position.set(t.x, 4.55, (t.z - 0.51) / 2);
  toolHead.slide.scale.z = Math.abs(t.z + 0.51) + 0.4;
}
function conveyor(x, z, X, Z, y = 0.85, Yend = y) {
  let a = new V(x, y, z),
    b = new V(X, Yend, Z),
    v = b.clone().sub(a);
  let o = group(workshopFloor, ...a.clone().lerp(b, 0.5).toArray());
  o.rotation.order = 'YXZ';
  o.rotation.y = Math.atan2(v.x, v.z);
  o.rotation.x = -Math.atan2(v.y, Math.hypot(v.x, v.z));
  box(o, steel, 0, -0.17, 0, 1.98, 0.34, v.length());
  for (let s of [-1, 1]) box(o, brass, s * 0.97, 0.015, 0, 0.09, 0.14, v.length());
  for (let i = 0.1; i < v.length(); i += 0.53)
    box(o, deck, 0, 0, i - v.length() / 2, 1.82, 0.05, 0.13);
  batch(o);
  for (let i = 0; i < 1; i += 0.25) {
    let pt = a.clone().lerp(b, i);
    box(workshopFloor, ink, pt.x, pt.y / 2 - 0.1, pt.z, 0.7, pt.y - 0.2, 0.48);
  }
}
const shopHands = [],
  toyBench = group(Y, -6, 0, -30),
  packer = group(Y, 1, 0, -30),
  sleigh = group(Y, 14, 0, -30);
const movingToy = group(Y),
  toyKinds = [],
  parcels = [],
  pile = [],
  parts = [];
let lab;
function buildShop() {
  const p = workshopFloor;
  box(p, ice, 0, -0.91, -27, 57, 1.5, 27.8);
  box(p, snow, 0, -0.09, -27, 57, 0.19, 27.8);
  box(p, 0x8da6aa, 0, 0.033, -17, 48, 0.06, 7);
  box(p, 0xb27a4e, -5, 0.065, -30, 18, 0.125, 14);
  for (let k = -13; k <= 3; k++) box(p, 0x936542, k, 0.132, -30, 0.027, 0.01, 13.9);
  for (let n = 0; n < 5; n++) pine(-24 + (n % 2) * 3, -24 - n * 2.9, 3.5 + rand() * 3);
  for (let x of [-12, -9, -6, -3, 0, 3]) {
    box(p, green, x, 0.95, -36, 2.9, 1.67, 1.35);
    box(p, wood, x, 1.84, -36, 3, 0.18, 1.45);
    for (let s of [-1, 1]) {
      box(p, white, x + s * 0.66, 0.96, -35.3, 1.19, 1.45, 0.1);
      box(p, brass, x + s * 0.28, 1.06, -35.2, 0.11, 0.27, 0.08);
    }
    tube(p, ribbon[Math.abs(x) % 4], x, 2.4, -36, 0.46, 0.96);
    for (let y of [2, 2.87]) tube(p, ink, x, y, -36, 0.56, 0.09);
  }
  for (let x = -26; x <= 26; x += 4) pine(x, -39, 3 + rand() * 4);
  for (let x of [-26, 26]) for (let z of [-17, -23, -29, -34]) pine(x, z, 4 + rand() * 3);
  for (let j = 0; j < 3; j++) {
    let x = (j - 1) * 16,
      end = -6 + (j - 1) * 1.65,
      store = mark(
        group(Y, x, 0, -16),
        ['Timber store', 'Textile store', 'Copper store'][j],
        'store',
      );
    conveyor(lanes[j].axis, -4.13, x, -16, 0.625, 0.825);
    conveyor(x, -18, end, -29);
    for (let side of [-1, 1]) {
      let rx = 3.38 * side;
      for (let dx of [-1.98, 1.98])
        for (let dz of [-1, 1]) box(store, ink, rx + dx, 1.77, dz, 0.15, 3.51, 0.15);
      for (let level = 0; level < 3; level++)
        box(store, brass, rx, 0.29 + level * 1.27, 0, 4.2, 0.155, 2.28);
    }
    box(store, steel, 0, 0.46, 0, 2.64, 0.81, 3.84);
    label(
      store,
      ['LUMBER   /   BOARDS', 'WOOL   /   FELT', 'COPPER   /   WIRE'][j],
      0,
      4.3,
      -2,
      7.2,
    );
    let racks = [];
    for (let k = 0; k < 12; k++) {
      let o = pallet(j + (k >= 6 ? 3 : 0));
      o.scale.setScalar(0.94);
      store.add(o);
      o.position.set(
        (k < 6 ? -3.38 : 3.38) + (k % 2 ? 1 : -1),
        0.85 + Math.floor((k % 6) / 2) * 1.27,
        0,
      );
      racks.push(o);
    }
    let intake = [pallet(j), pallet(j + 3)],
      feed = pallet(j + 3);
    for (let o of [...intake, feed]) Y.add(o);
    feed.scale.setScalar(0.87);
    stores.push({ racks, intake, feed, x, end });
    Object.assign(
      tag(
        elf(p, x - 1.62, 0.08, -18.6, green),
        ['Orla · Timber', 'Kit · Textiles', 'Lumi · Copper'][j],
        null,
        'elf',
      ),
      { job: 'Stores', station: j, inside: true },
    ).obj.rotation.y = 2.33;
  }
  mark(toyBench, 'Toy assembly', 'bench');
  mark(packer, 'Wrapping station', 'bench');
  mark(sleigh, 'Santa’s sleigh', 'sleigh');
  box(toyBench, green, 0, 0.59, 0, 5.7, 0.9, 3.45);
  box(toyBench, 0xedc689, 0, 1.13, 0, 5.94, 0.24, 3.64);
  box(packer, red, 0, 0.58, 0, 3.9, 0.91, 3.5);
  box(packer, cream, 0, 1.145, 0, 4.08, 0.21, 3.62);
  for (let a of [-1, 1]) {
    box(packer, green, 0, 2.12, a * 1.38, 0.32, 1.95, 0.24);
    box(packer, brass, 0, 2.6, a * 1.38, 0.47, 0.14, 0.43);
  }
  tube(packer, red, 0, 3.11, 0, 0.33, 3.1, 'z');
  conveyor(-3, -30, -1, -30, 1.23);
  conveyor(3, -30, 12, -30, 1.24, 3.75);
  lab = researchLab(p, tube, label);
  mark(lab.root, 'Elf R&D Lab', 'lab');
  setupBench();
  installMonitor();
  label(packer, 'GIFT WRAP', 0, 5, -3.6, 4.9);
  label(sleigh, 'SANTA’S SLEIGH', 0, 6, -3, 7);
  for (let x of [-8, -5, 1]) {
    if (x !== 1) box(p, steel, x, 0.27, -32.42, 1.34, 0.54, 1.12);
    let e = elf(
      p,
      x,
      x === 1 ? 0.14 : 0.54,
      -32.3,
      x === 1 ? red : x === -5 ? 0x13596c : green,
      'bench',
    );
    e.scale.setScalar(1.37);
    Object.assign(
      tag(
        e,
        x === -8 ? 'Pia · Scale' : x === -5 ? 'Finn · Assembly' : 'Wren · Wrapping',
        null,
        'elf',
      ),
      { inside: true, job: x === -8 ? 'Scale' : x === -5 ? 'Assembly' : 'Wrapping' },
    );
    shopHands.push(...e.hands);
  }
  for (let k = 0; k < labels.length; k++) {
    toyKinds.push(toy(movingToy, k));
    let partial = toy(toyBench, k);
    partial.position.y = 1.26;
    parts.push(partial);
    parcels.push(wrapped(movingToy, 0, 0, 0, k));
  }
  mark(movingToy, 'Current gift', 'gift');
  box(sleigh, red, 0, 1.36, 0, 7.8, 0.6, 3.8);
  box(sleigh, 0x7e182d, -0.28, 1.75, 0, 6.85, 0.48, 3.56);
  for (let s of [-1, 1]) {
    let z = s * 1.88;
    box(sleigh, red, -0.18, 2.05, z, 7.2, 1.38, 0.29);
    box(sleigh, brass, -0.18, 2.78, z, 7.35, 0.16, 0.34);
    box(sleigh, red, -3.47, 2.56, z, 0.98, 2.14, 0.35).rotation.z = 0.2;
    box(sleigh, brass, -3.65, 3.65, z, 1.23, 0.16, 0.41).rotation.z = 0.2;
    for (let dx of [-2.5, 2.6])
      box(sleigh, brass, dx, 0.74, z, 0.23, 1.07, 0.22).rotation.z = -0.32;
    const curve = new T.CatmullRomCurve3(
      [
        [-4.35, 0.56],
        [-3.52, 0.25],
        [3.82, 0.25],
        [5.1, 0.79],
        [5.45, 1.68],
        [5.08, 2.05],
        [4.75, 1.77],
      ].map(([a, b]) => new V(a, b, z)),
    );
    put(sleigh, new T.Mesh(new T.TubeGeometry(curve, 38, 0.139, 8, false), mats[brass]), 0, 0, 0);
    for (let x of [-2, -0.9, 0.2, 1.3])
      box(sleigh, gold, x, 2, z * 1.09, 0.4, 0.4, 0.09).rotation.z = 0.785;
  }
  box(sleigh, red, 3.74, 2.06, 0, 0.37, 1.93, 3.9).rotation.z = -0.34;
  box(sleigh, brass, 4.05, 3, 0, 0.3, 0.16, 4);
  const santa = group(sleigh, 2.32, 1.99, 0);
  santa.rotation.y = -0.23;
  santa.scale.setScalar(2.22);
  Object.assign(tag(santa, 'Santa Claus', null, 'santa'), { inside: true });
  const head = makeSuit(santa, suitRed, true);
  const arms = [];
  for (let s of [-1, 1]) {
    const sleeve = mittenSleeve(santa, suitRed, s * 0.363, 0.76, 0);
    arms.push(sleeve);
    sleeve.rotation.x = 1.06;
    sleeve.rotation.y = -s * 0.08;
    const { lathe, finish } = facets();
    lathe(suitDark, [
      [0, 0.138, 0.205, 0, 0.054],
      [0.134, 0.142, 0.218, 0, 0.056],
      [0.24, 0.106, 0.131],
      [0.415, 0.1, 0.109],
    ]);
    lathe(0x432e29, [
      [0.158, 0.134, 0.189, 0, 0.048],
      [0.194, 0.129, 0.18, 0, 0.044],
    ]);
    finish(santa, 0.152 * s, 0, 0);
  }
  weldSuit(
    santa,
    santa.children.filter((part) => part !== head && !arms.includes(part)),
  );
  animatePhone = phoneRig(head, arms);
  santaItem = santa.userData.item;
  for (let i = 0; i < 8; i++)
    pile.push(
      wrapped(
        sleigh,
        -2.45 + 1.47 * (i % 3),
        1.99 + 1.1 * Math.floor(i / 6),
        i % 6 < 3 ? -0.75 : 0.75,
        i,
      ),
    );
  for (let o of [p, sleigh, toyBench, packer, ...templates]) if (o) batch(o);
}
function paintShop() {
  lab.sign.visible = !focus && workshop;
  let run = assembly / 1200;
  for (let [j, s] of stores.entries()) {
    let t = F.read(19 + j),
      type = F.read(22 + j);
    updateShutter(lanes[j], t);
    s.intake.forEach((o, k) => {
      o.visible = t > 0 && k === (type >= 3 ? 1 : 0);
      if (o.visible) o.position.set(...intakePose(t, lanes[j].axis));
    });
    s.racks.forEach((o, k) => (o.visible = stock[j + (k >= 6 ? 3 : 0)] > k % 6));
    s.feed.visible = run > 0 && run < 1;
    if (s.feed.visible) s.feed.position.set(s.x + (s.end - s.x) * run, 1.29, -18 - 11 * run);
  }
  drawAssembly();
  for (let o of [
    toyBench,
    packer,
    sleigh,
    ...all.filter((a) => a.type === 'store').map((a) => a.obj),
  ])
    for (let node of o.children) if (node.isSprite) node.visible = !focus;
  let age = made ? (shopTime - gifts[made - 1].born) / 200 : -1;
  let showing = age >= 0 && age < 10;
  movingToy.visible = showing;
  if (showing) {
    let k = gifts[made - 1].k;
    toyKinds.forEach((o, i) => (o.visible = i === k && age < 4));
    parcels.forEach((o, i) => {
      o.visible = i === k && age >= 3;
      o.scale.setScalar(1.15);
      o.children.forEach((ch, j) => {
        ch.visible = age >= 3 + j * 0.14;
      });
    });
    let f = Math.max(0, (age - 4) / 6);
    movingToy.position.set(
      age < 4 ? -4.8 + 5.8 * Math.min(1, age / 3) : 1 + 12 * f,
      1.26 + 0.1 * Math.max(0, 1 - age) + Math.max(0, (f - 0.15) * 3.04),
      -30,
    );
    movingToy.userData.item.title = gifts[made - 1].id + ' · ' + gifts[made - 1].toy;
  }
  if (!showing && focus?.obj === movingToy) follow(sleigh.userData.item);
  pile.forEach((o, i) => (o.visible = i < loaded));
  shopHands.forEach((o, i) => {
    let operator = i < 2 ? bench && bench.step <= 2 : bench && bench.step >= 3;
    o.rotation.x =
      i < 4
        ? operator
          ? -0.012 + 0.09 * Math.sin(shopTime * 0.042 + i)
          : 0.36
        : showing && age < 4
          ? -0.19 + 0.48 * Math.sin(shopTime * 0.03 + i)
          : 0.45;
  });
}
function setShop() {
  view(false);
  workshop = true;
  reset();
  sync();
}
$('shop').onclick = setShop;
function giftPanel() {
  if (!$('giftSearch')) {
    $('panel').innerHTML =
      '<button class="on" data-action="showCargo">Cargo</button><button data-action="showSupply">Supply</button><button data-action="closePanel">✕</button><h3>Santa’s manifest</h3><input id=giftSearch placeholder="Search name, address, toy or ID" aria-label="Search gifts"><div id=giftRows></div>';
    $('panel').dataset.html = '';
    $('giftSearch').value = query;
    $('giftSearch').oninput = (e) => {
      query = e.target.value;
      giftPage = 0;
      giftPanel();
    };
  }
  let list = gifts
    .filter((g) =>
      [g.name, g.address, g.toy, g.id].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
    )
    .reverse();
  const max = Math.max(0, Math.ceil(list.length / 8) - 1);
  giftPage = Math.min(giftPage, max);
  let html =
    '<p>' +
    loaded +
    ' aboard · Unlimited capacity<br>All recipients and addresses are fictional.</p><button data-action="exportList">Save CSV</button><button data-action="prevPage">‹</button>' +
    (giftPage + 1) +
    ' / ' +
    (max + 1) +
    '<button data-action="nextPage">›</button>';
  if (!list.length)
    html +=
      '<p>' +
      (gifts.length
        ? 'No matching gifts.'
        : 'Waiting for boards, felt and wire from the terminal.') +
      '</p>';
  for (let g of list.slice(giftPage * 8, giftPage * 8 + 8)) {
    html +=
      '<div class="parcel"><small>' +
      g.id +
      ' · ' +
      ['Wrapping', 'On belt', 'Aboard'][F.gift(g.n, 4)] +
      '</small><b>' +
      g.toy +
      '</b><br>' +
      g.name +
      '<br>' +
      g.address +
      '<p>' +
      g.containers.join(' / ') +
      '</p></div>';
  }
  if ($('giftRows').dataset.value !== html) {
    $('giftRows').innerHTML = html;
    $('giftRows').dataset.value = html;
  }
}
function showCargo() {
  panels = 'freight';
  updatePanel();
}
function openGifts() {
  toggleOrder(false);
  panels = 'gifts';
  $('panel').hidden = false;
  giftPanel();
}
function exportList() {
  let rows = [
    [
      'Gift ID',
      'Toy',
      'Fictional recipient',
      'Fictional address',
      'Status',
      'Wood pallet',
      'Textile pallet',
      'Metal pallet',
      'Containers',
    ],
  ];
  for (let g of gifts)
    rows.push([
      g.id,
      g.toy,
      g.name,
      g.address,
      ['Wrapping', 'On belt', 'Aboard'][F.gift(g.n, 4)],
      ...g.loads,
      g.containers.join(' / '),
    ]);
  let url = URL.createObjectURL(
    new Blob([rows.map((r) => r.map((v) => '"' + v + '"').join(',')).join('\r\n')], {
      type: 'text/csv',
    }),
  );
  let a = document.createElement('a');
  a.href = url;
  a.download = 'Santa-Gift-Manifest.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

const screenFace = document.createElement('canvas'),
  photos = [];
screenFace.width = 900;
screenFace.height = 508;
screenFace.getContext('2d').scale(900 / 1440, 508 / 812);
const screenMap = new T.CanvasTexture(screenFace);
screenMap.colorSpace = T.SRGBColorSpace;
screenMap.anisotropy = 1;
let ticket = null,
  screenKey = '',
  monitor;
function photograph(first, custom) {
  // Reuse the actual toy meshes and the existing WebGL context for the order pictures.
  const scene = new T.Scene(),
    cam = new T.OrthographicCamera(-1.64, 1.64, 1.4, -1.4, 0.1, 50);
  const key = new T.DirectionalLight(0xfff0df, 2.2);
  key.position.set(4, 7, 4);
  scene.add(key, new T.HemisphereLight(0xffffff, 0xa7cded, 1.9));
  scene.background = new T.Color(0x143953);
  cam.position.set(3.4, 2.9, 6);
  cam.lookAt(0, 0, 0);
  const old = R.getSize(new T.Vector2()),
    ratio = R.getPixelRatio();
  R.setPixelRatio(1);
  R.setSize(492, 420, false);
  for (let k = first; k < (custom ? first + 1 : labels.length); k++) {
    const mesh = custom ? custom.clone() : toy(scene, k);
    if (custom) scene.add(mesh);
    mesh.position.sub(new T.Box3().setFromObject(mesh).getCenter(new V()));
    R.render(scene, cam);
    const photo = document.createElement('canvas');
    photo.width = 492;
    photo.height = 420;
    photo.getContext('2d').drawImage(canvas, 0, 0);
    photos.push(photo);
    scene.remove(mesh);
  }
  R.setPixelRatio(ratio);
  R.setSize(old.x, old.y);
}
function installMonitor() {
  photograph(0);
  monitor = mark(group(Y, -6.3, 6.35, -34.6), 'Order screen', 'monitor');
  for (let s of [-1, 1]) {
    box(monitor, ink, 4.42 * s, -3.14, 0, 0.25, 6.3, 0.36);
    box(monitor, brass, 4.42 * s, -5.94, 0, 0.53, 0.55, 0.68);
  }
  const frame = group(monitor);
  frame.rotation.x = -0.29;
  box(frame, ink, 0, 0, 0, 11.64, 6.73, 0.45);
  box(frame, brass, 0, 0, 0.235, 11.37, 6.45, 0.055);
  put(
    frame,
    new T.Mesh(new T.PlaneGeometry(11.2, 6.316), new T.MeshBasicMaterial({ map: screenMap })),
    0,
    0,
    0.27,
  );
}
function currentTicket() {
  const onBench = assembly >= 1200;
  const finishing = made > 0 && shopTime - gifts[made - 1].born < 800 && !onBench;
  const n = finishing ? made : made + 1;
  const gift = finishing ? gifts[n - 1] : giftRecord(n);
  const stage = finishing
    ? 'Wrapping'
    : onBench
      ? 'Assembling'
      : assembly
        ? 'Materials en route'
        : F.read(13)
          ? 'Awaiting materials'
          : 'Next order';
  const k = F.toy_kind(n),
    rows = recipes[k];
  return { ...gift, k, stage, rows, total: rows.reduce((sum, [, qty, g]) => sum + qty * g, 0) };
}
function updateTicket() {
  const data = currentTicket(),
    live = bench && data.n === bench.n ? bench : null;
  const part = live?.list[live.i],
    measured = live?.step === 2 ? live.reading : 0;
  const masses = recipes[data.k]
    .flatMap((row) => Array(row[1]).fill(0))
    .map((_, i) => F.weigh_in(data.n, i));
  const total = masses.reduce((a, b) => a + b, 0),
    count = masses.filter(Boolean).length;
  const msg = live
    ? liveStep() + '  ·  ' + count + '/' + masses.length + ' weighed'
    : count
      ? 'Verified · ' + count + ' pieces'
      : 'Waiting for components';
  const key = data.id + data.toy + data.stage + msg;
  if (key === screenKey) return;
  screenKey = key;
  ticket = { ...data, masses };
  let ix = 0;
  const totals = data.rows.map(([, q, w]) => {
    let sub = masses.slice(ix, ix + q);
    ix += q;
    return sub.every(Boolean) ? sub.reduce((a, b) => a + b, 0).toFixed(2) : null;
  });
  const display = scaleDisplay.getContext('2d');
  display.fillStyle = '#072633';
  display.fillRect(0, 0, 768, 164);
  display.fillStyle = '#88ffba';
  display.font = 'bold 59px monospace';
  display.textAlign = 'center';
  display.fillText(
    benchFault
      ? 'HOLD'
      : live?.step === 2
        ? measured.toFixed(2) + ' g'
        : live && masses[live.i]
          ? masses[live.i].toFixed(2) + ' g'
          : '0.00 g',
    384,
    76,
    730,
  );
  display.fillStyle = '#ffda81';
  display.font = 'bold 40px Arial';
  display.fillText(
    part ? part.name.toUpperCase() + '  ' + part.ordinal + '/' + part.q : 'SCALE READY',
    384,
    135,
    730,
  );
  readout.needsUpdate = true;
  const ctx = screenFace.getContext('2d'),
    light = '#f5fafc',
    muted = '#a7cddd',
    accent = '#ffdb8b';
  function rect(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  function text(str, x, y, size, color = light, align = 'left', max = 740) {
    ctx.textAlign = align;
    ctx.font = 'bold ' + size + 'px Arial';
    ctx.fillStyle = color;
    ctx.fillText(str, x, y, max);
  }
  rect(0, 0, 1440, 812, '#091e30');
  rect(0, 0, 1440, 95, '#0c524e');
  text('✳   TOY WORKSHOP', 38, 63, 42);
  text(data.id, 585, 62, 39, accent, 'center');
  text(data.stage.toUpperCase(), 1397, 62, 37, light, 'right');
  rect(32, 125, 558, 647, '#143953');
  ctx.drawImage(photos[data.k], 65, 262, 492, 420);
  text('MADE FOR', 65, 188, 30, muted);
  text(data.name, 65, 251, 54, light, 'left', 490);
  text(data.toy, 311, 731, 46, accent, 'center', 512);
  const columns = [634, 1022, 1200, 1397];
  ['COMPONENT', 'QTY', 'EACH', 'TOTAL'].forEach((s, j) =>
    text(s, columns[j], 166, 30, muted, j ? 'right' : 'left'),
  );
  data.rows.forEach(([name, q, w], i) => {
    let y = 225 + 57 * i;
    if (part?.row === i) rect(619, y - 41, 793, 56, '#645330');
    else if (i % 2 === 0) rect(619, y - 41, 793, 56, '#102f46');
    text(name, 634, y, 36);
    text(q, 1022, y, 35, light, 'right');
    text(w + ' g', 1200, y, 35, light, 'right');
    text((totals[i] ?? q * w) + ' g', 1397, y, 32, totals[i] ? '#87e5ce' : light, 'right');
  });
  rect(624, 655, 774, 3, '#477180');
  text('Weighed / target', 634, 716, 40, light);
  text(total.toFixed(2) + ' / ' + data.total + ' g', 1397, 717, 43, accent, 'right');
  text(msg, 634, 772, 32, muted, 'left', 767);
  screenMap.needsUpdate = true;
  $('orderName').textContent = data.name;
  $('orderToy').textContent = data.toy;
  $('orderStage').textContent = data.id + '  ·  ' + data.stage;
  $('orderPhoto').replaceChildren(photos[data.k]);
  $('orderRows').innerHTML = data.rows
    .map(
      ([name, q, w], i) =>
        '<tr class="' +
        (part?.row === i ? 'currentPart ' : '') +
        (totals[i] ? 'verified' : '') +
        '"><td>' +
        name +
        '</td><td>' +
        q +
        '</td><td>' +
        w +
        ' g</td><td>' +
        (totals[i] ?? q * w) +
        ' g</td></tr>',
    )
    .join('');
  $('orderWeight').textContent = (count === masses.length ? total.toFixed(2) : data.total) + ' g';
  $('scaleLine').textContent = msg;
}
function toggleOrder(open) {
  if (open) openWishes(false);
  if (open && !workshop) setShop();
  $('orderCard').hidden = !open;
  $('orderButton').setAttribute('aria-expanded', String(open));
  if (open) {
    $('panel').hidden = true;
    updateTicket();
  }
}
$('orderButton').onclick = () => toggleOrder($('orderCard').hidden);
$('orderClose').onclick = () => toggleOrder(false);
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    toggleOrder(false);
    openWishes(false);
  }
});

// Circular speed picker with pointer, keyboard and scroll controls.
const rates = [0.25, 0.5, 1, 2, 4, 8, 16, 32];
let rateIdx = rates.indexOf(rate),
  gesture = null;
function carousel(delta = 0) {
  rateIdx = (rateIdx + delta + rates.length) % rates.length;
  rate = rates[rateIdx];
  const reel = $('reel');
  reel.innerHTML = [-1, 0, 1]
    .map((d) => '<span>' + rates[(rateIdx + d + rates.length) % rates.length] + '×</span>')
    .join('');
  reel.animate(
    [{ transform: 'translateX(' + Math.sign(delta) * 28 + 'px)' }, { transform: 'translateX(0)' }],
    { duration: 160 },
  );
  $('speed').setAttribute('aria-valuenow', rateIdx + 1);
  $('speed').setAttribute('aria-valuetext', rate + ' times normal speed');
}
$('slower').onclick = () => carousel(-1);
$('faster').onclick = () => carousel(1);
$('speed').onpointerdown = (e) => {
  gesture = e.clientX;
  $('speed').setPointerCapture(e.pointerId);
};
$('speed').onpointerup = (e) => {
  if (gesture === null) return;
  let dx = e.clientX - gesture;
  gesture = null;
  if (Math.abs(dx) > 10) carousel(dx < 0 ? 1 : -1);
  else carousel(e.clientX < $('speed').getBoundingClientRect().left + 28 ? -1 : 1);
};
$('speed').onpointercancel = () => (gesture = null);
$('speed').onkeydown = (e) => {
  if (['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
    e.preventDefault();
    carousel(['ArrowLeft', 'ArrowDown'].includes(e.key) ? -1 : 1);
  }
};
$('speed').onwheel = (e) => {
  e.preventDefault();
  carousel((e.deltaY || e.deltaX) > 0 ? -1 : 1);
};
carousel();
function fullState() {
  const on = !!(
    document.fullscreenElement ||
    document.webkitFullscreenElement ||
    document.body.classList.contains('wide')
  );
  $('full').setAttribute('aria-pressed', String(on));
  $('full').title = on ? 'Exit fullscreen' : 'Fullscreen';
  $('full').setAttribute('aria-label', $('full').title);
  $('full').textContent = on ? '⤡' : '⛶';
  requestAnimationFrame(() => window.onresize());
}
async function toggleFull() {
  const root = document.documentElement;
  if (document.body.classList.contains('wide')) document.body.classList.remove('wide');
  else if (document.fullscreenElement || document.webkitFullscreenElement)
    await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
  else
    try {
      await (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
    } catch {
      document.body.classList.add('wide');
    }
  fullState();
}
$('full').onclick = toggleFull;
document.addEventListener('fullscreenchange', fullState);
document.addEventListener('webkitfullscreenchange', fullState);
window.addEventListener('keydown', (e) => {
  if (e.target.matches('input,textarea') || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
  if (e.key === 'Escape' && document.body.classList.contains('wide')) toggleFull();
  if (e.key.toLowerCase() === 'f') toggleFull();
});
$('benchView').onclick = () => follow(toyBench.userData.item);

async function init() {
  const [bridge, physics] = await Promise.all([
    fetch(polarUrl)
      .then((response) => response.arrayBuffer())
      .then((bytes) => WebAssembly.instantiate(bytes)),
    loadMujoco({ locateFile: () => mujocoUrl }),
  ]);
  F = bridge.instance.exports;
  M = physics;
  recipes = labels.map((row, k) => row.map((name, j) => [name, F.spec(k, j, 0), F.spec(k, j, 1)]));
  xml = dockXml;
  hinges = doorPlant();
  buildPort();
  buildShop();
  for (let l of lanes) {
    attendants(l);
    l.doorData = new M.MjData(hinges);
    l.doorView = mark(
      group(Y, l.x, 0.72, l.j === 2 ? 12.97 : 12.405),
      'Door cam ' + (l.j + 1),
      'doors',
      l,
    );
  }
  for (let n = 0; n < 24; n++) boxes.push(makeContainer(n));
  for (let root of [port, Y, ship, ...boxes.map((c) => c.shell), ...lanes.map((l) => l.h)])
    batch(root);
  run = sail();
  for (let i = 0; i < 2200; i++) tick();
  sync();
  render();
  document.addEventListener('browser-wish', ({ detail }) => {
    receiveText(detail.kind, null, detail.blueprint, detail.title);
    if (!catalog[detail.kind] || activeWish) $('wishAnswer').textContent = detail.reply;
  });
  $('loading').remove();
  listenForTexts(receiveText);
  requestAnimationFrame(frame);
}
init().catch((e) => {
  $('loading').textContent = String(e);
  console.error(e);
});
