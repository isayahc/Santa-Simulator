import * as T from 'three';
import { group, put, red, green } from './primitives.js';
// One vertex-colored surface per rigid section, with separate limb pivots.
const suitIvory = 0xfff3dc,
  suitGold = 0xf0a639,
  suitDark = 0x211c35,
  suitRed = 0xc51d3d;
const suitMaterial = new T.ShaderMaterial({
  vertexColors: true,
  side: T.DoubleSide,
  vertexShader: `varying vec3 shade;
 void main(){
 vec3 n=normalize(normalMatrix*normal);
 float light=max(0.,dot(n,normalize(vec3(-.46,.74,.6))));
 vec3 illumination=mix(vec3(.31,.32,.48),vec3(.69,.68,.74),n.y*.5+.5)+light*vec3(.76,.66,.53);
 shade=pow(color*illumination,vec3(.45455));
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`,
  fragmentShader: `varying vec3 shade;void main(){gl_FragColor=vec4(shade,1.);}`,
});
function facets() {
  const points = [],
    rgb = [];
  function triangle(c, a, b, d) {
    let tint = Array.isArray(c) ? c : new T.Color(c).toArray();
    points.push(...a, ...b, ...d);
    rgb.push(...tint, ...tint, ...tint);
  }
  function strip(c, a, b) {
    for (let k = 0; k < a.length; k++) {
      const j = (k + 1) % a.length;
      triangle(c, a[k], a[j], b[j]);
      triangle(c, a[k], b[j], b[k]);
    }
  }
  // Horizontal octagonal sections from sole to crown, or along a sleeve.
  function lathe(c, rows, n = 8, axis = 'y') {
    let prev;
    for (let [h, w, d = w, x = 0, z = 0] of rows) {
      const ring = Array.from({ length: n }, (_, i) => {
        const t = ((i + 0.5) * 2 * Math.PI) / n,
          u = x + w * Math.sin(t),
          v = z + d * Math.cos(t);
        return axis === 'y' ? [u, h, v] : [u, -v, h];
      });
      if (prev) strip(c, prev, ring);
      prev = ring;
    }
  }
  function gem(c, x, y, z, w, h, d) {
    lathe(
      c,
      [
        [y - h, 0, 0, x, z],
        [y - h * 0.4, w, d, x, z],
        [y + h * 0.42, w, d, x, z],
        [y + h, 0, 0, x, z],
      ],
      6,
    );
  }
  function plate(c, arr) {
    for (let i = 1; i < arr.length - 1; i++) triangle(c, arr[0], arr[i], arr[i + 1]);
  }
  function finish(root, x = 0, y = 0, z = 0) {
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(points, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
    geo.computeVertexNormals();
    return put(root, new T.Mesh(geo, suitMaterial), x, y, z);
  }
  return { lathe, gem, plate, strip, finish };
}
// The face, hair and tunic use the same local coordinates on every worker.
const looks = [
  [0xffc296, 0x993f22, 0xf48c73],
  [0xb77049, 0x3e251f, 0xac503d],
  [0xffd1a3, 0xe59938, 0xf19a7c],
  [0x8b4e33, 0x2a1c1e, 0x8c3930],
  [0xe99f68, 0x50291d, 0xd27154],
  [0xffc69b, 0x653827, 0xf28470],
];
let nextLook = 0;
function makeSuit(root, c, santa = false) {
  let { lathe, gem, plate, strip, finish } = facets();
  const I = suitIvory,
    D = 0x392429,
    B = 0xffbd3c,
    R = 0xd62335;
  const [skin, hair, blush] = santa ? [0xffc395, 0xfff7e5, 0xee8069] : looks[nextLook++ % looks.length];
  const trim = santa ? I : c === red ? 0x17774c : R;
  const w = santa ? 1.29 : 1,
    d = santa ? 1.49 : 1;
  function band(color, y, h, a, b, z = 0) {
    lathe(
      color,
      [
        [y - h * 0.5, a * 0.96, b * 0.96, 0, z],
        [y - h * 0.32, a, b, 0, z],
        [y + h * 0.33, a, b, 0, z],
        [y + h * 0.5, a * 0.965, b * 0.965, 0, z],
      ],
      10,
    );
  }
  function patch(col, x, y, z, w, h) {
    plate(col, [
      [x - w, y - h, z],
      [x + w, y - h, z],
      [x + w, y + h, z],
      [x - w, y + h, z],
    ]);
  }
  // Bell-shaped wool coat, leather belt and brass buckle.
  lathe(D, [
    [0.27, 0.204, 0.13],
    [0.48, 0.214, 0.156],
  ]);
  lathe(
    c,
    [
      [0.303, 0, 0],
      [0.316, 0.277 * w, 0.204 * d],
      [0.43, 0.249 * w, 0.194 * d],
      [0.525, 0.231 * w, 0.186 * d],
      [0.655, 0.246 * w, 0.196 * d],
      [0.797, 0.254 * w, 0.174 * d],
      [0.877, 0.148, 0.134],
      [0.89, 0, 0],
    ],
    10,
  );
  band(santa ? I : trim, 0.346, 0.067, 0.281 * w, 0.211 * d);
  if (santa) patch(I, 0, 0.538, 0.282, 0.046, 0.185);
  band(D, 0.507, 0.102, 0.253 * w, 0.198 * d);
  patch(B, 0, 0.507, 0.201 * d, 0.081, 0.06);
  patch(D, 0, 0.507, 0.201 * d + 0.004, 0.051, 0.035);
  patch(B, 0.038, 0.507, 0.201 * d + 0.008, 0.033, 0.008);
  for (let s of [-1, 1]) gem(c, s * 0.247 * w, 0.777, 0, 0.13, 0.092, 0.128);
  if (!santa) {
    for (let y of [0.61, 0.69]) gem(B, 0, y, 0.189, 0.024, 0.025, 0.017);
    for (let s of [-1, 1])
      plate(trim, [
        [0, 0.826, 0.183],
        [s * 0.141, 0.73, 0.18],
        [s * 0.248, 0.83, 0.065],
        [s * 0.139, 0.882, 0.116],
      ]);
  }
  band(trim, 0.867, 0.092, 0.19, 0.16);
  lathe(skin, [
    [0.845, 0.11, 0.11],
    [1.036, 0.123, 0.11],
  ]);
  // Santa can look down at his phone. Keep his coat fixed at the neck.
  let head;
  if (santa) {
    finish(root);
    ({ lathe, gem, plate, strip, finish } = facets());
    head = group(root, 0, 0.95, 0);
  }
  // Cheeks and chin.
  lathe(
    skin,
    [
      [0.929, 0.096, 0.098, 0, 0.062],
      [0.975, 0.186, 0.17, 0, 0.048],
      [1.073, 0.263, 0.232, 0, 0.023],
      [1.153, 0.275, 0.256, 0, 0.009],
      [1.283, 0.268, 0.256],
      [1.386, 0.226, 0.221],
      [1.45, 0, 0],
    ],
    10,
  );
  lathe(
    hair,
    [
      [0.965, 0.14, 0.116, 0, -0.085],
      [1.065, 0.249, 0.17, 0, -0.094],
      [1.262, 0.28, 0.211, 0, -0.076],
      [1.395, 0.214, 0.181, 0, -0.04],
      [1.416, 0, 0],
    ],
    10,
  );
  for (let s of [-1, 1]) {
    if (!santa) {
      let a = [s * 0.218, 1.189, 0.057],
        b = [s * 0.43, 1.29, -0.02],
        f = [s * 0.324, 1.098, 0.039],
        g = [s * 0.24, 1.071, 0.06],
        m = [s * 0.308, 1.163, 0.094];
      for (let [u, v] of [
        [a, b],
        [b, f],
        [f, g],
        [g, a],
      ])
        plate(skin, [u, v, m]);
      plate(blush, [
        [s * 0.267, 1.161, 0.095],
        [s * 0.384, 1.25, 0.036],
        [s * 0.313, 1.129, 0.092],
      ]);
      plate(skin, [a, g, f, b]);
    } else gem(skin, s * 0.264, 1.132, 0, 0.059, 0.082, 0.044);
    gem(hair, s * 0.235, 1.244, 0.125, 0.056, 0.127, 0.074);
    gem(hair, s * 0.226, 1.097, -0.118, 0.078, 0.108, 0.092);
    // Oval eyes with catchlights and arched brows.
    const x = s * 0.103;
    gem(0x302125, x, 1.168, 0.242, 0.032, 0.046, 0.019);
    gem(0xfff9ee, x - 0.007, 1.181, 0.26, 0.009, 0.012, 0.005);
    const brow = santa ? I : hair;
    plate(brow, [
      [s * 0.057, 1.238, 0.255],
      [s * 0.102, 1.261, 0.252],
      [s * 0.156, 1.232, 0.227],
      [s * 0.115, 1.235, 0.252],
      [s * 0.066, 1.221, 0.255],
    ]);
    gem(blush, s * 0.168, 1.101, 0.203, 0.048, 0.028, 0.024);
  }
  if (!santa) {
    for (const [x, y, k] of [
      [-0.181, 1.307, 0.066],
      [-0.081, 1.325, 0.083],
      [0.016, 1.342, 0.086],
      [0.123, 1.336, 0.076],
      [0.194, 1.287, 0.043],
    ])
      gem(hair, x, y, 0.236 - 0.2 * Math.abs(x), k, 0.06, 0.045);
    plate(0x7d342c, [
      [-0.081, 1.061, 0.239],
      [-0.021, 1.046, 0.24],
      [0.028, 1.046, 0.24],
      [0.081, 1.061, 0.239],
      [0.043, 1.023, 0.235],
      [0, 1.012, 0.232],
      [-0.044, 1.023, 0.235],
    ]);
    gem(skin, 0, 1.121, 0.26, 0.04, 0.038, 0.036);
  } else {
    // Full wintry beard, curled moustache and a rosy nose.
    lathe(
      I,
      [
        [0.68, 0.052, 0.068, 0, 0.242],
        [0.765, 0.178, 0.135, 0, 0.187],
        [0.919, 0.267, 0.201, 0, 0.109],
        [1.038, 0.279, 0.188, 0, 0.062],
        [1.108, 0.227, 0.109, 0, 0.064],
      ],
      10,
    );
    for (let i = -2; i <= 2; i++) {
      const a = Math.abs(i),
        x = i * 0.085;
      lathe(
        i % 2 ? 0xf6ebdc : I,
        [
          [0.651 + 0.065 * a, 0, 0, x, 0.247],
          [0.816 + 0.048 * a, 0.105, 0.081, x, 0.257 - 0.017 * a],
          [0.98, 0.099, 0.079, x, 0.24 - 0.02 * a],
          [1.052, 0.073, 0.046, x, 0.219],
        ],
        7,
      );
    }
    for (let s of [-1, 1]) {
      gem(I, s * 0.229, 1.034, 0.132, 0.074, 0.122, 0.114);
      gem(I, s * 0.109, 1.043, 0.308, 0.121, 0.062, 0.069);
      gem(I, s * 0.197, 1.021, 0.264, 0.062, 0.044, 0.047);
    }
    plate(0x8d3e32, [
      [-0.061, 1.01, 0.335],
      [0, 0.99, 0.339],
      [0.061, 1.01, 0.335],
      [0.029, 0.971, 0.338],
      [0, 0.964, 0.34],
      [-0.029, 0.971, 0.338],
    ]);
    gem(0xf28b73, 0, 1.099, 0.289, 0.079, 0.062, 0.075);
  }
  // Folded cap following a curved centreline, with a soft bobble.
  const stations = santa
    ? [
        [0, 1.338, 0.297],
        [0.024, 1.485, 0.229],
        [0.133, 1.591, 0.155],
        [0.267, 1.593, 0.1],
        [0.335, 1.49, 0.052],
        [0.353, 1.382, 0.014],
      ]
    : [
        [0, 1.34, 0.295],
        [0.014, 1.472, 0.224],
        [0.091, 1.6, 0.152],
        [0.207, 1.675, 0.084],
        [0.319, 1.655, 0.029],
        [0.354, 1.607, 0.01],
      ];
  let lastRing;
  stations.forEach(([x, y, r], j) => {
    const a = stations[Math.max(j - 1, 0)],
      b = stations[Math.min(j + 1, stations.length - 1)];
    const angle = j ? Math.atan2(b[0] - a[0], b[1] - a[1]) : 0;
    const ring = Array.from({ length: 10 }, (_, k) => {
      const t = ((k + 0.5) * Math.PI) / 5,
        u = r * Math.sin(t);
      return [x + u * Math.cos(angle), y - u * Math.sin(angle), r * 0.99 * Math.cos(t) - 0.012 * j];
    });
    if (lastRing) strip(c, lastRing, ring);
    lastRing = ring;
  });
  band(trim, 1.365, santa ? 0.135 : 0.088, 0.313, 0.313);
  const [hx, hy] = stations.at(-1);
  gem(santa ? I : B, hx, hy, -0.057, santa ? 0.1 : 0.055, santa ? 0.1 : 0.059, santa ? 0.1 : 0.054);
  if (head) finish(head, 0, -0.95, 0);
  else finish(root);
  return head;
}
function mittenSleeve(root, c, x, y, z) {
  const { lathe, gem, finish } = facets();
  const cuff = c === suitRed ? suitIvory : c === red ? green : 0xd12232;
  lathe(
    c,
    [
      [-0.096, 0],
      [-0.062, 0.082],
      [0, 0.105],
      [0.115, 0.104],
      [0.232, 0.084],
      [0.334, 0.095],
      [0.44, 0.082],
    ],
    8,
    'z',
  );
  lathe(
    cuff,
    [
      [0.392, 0.089],
      [0.402, 0.096],
      [0.465, 0.096],
      [0.476, 0.076],
    ],
    8,
    'z',
  );
  const wool = c === suitRed ? 0x452328 : 0x752837;
  gem(wool, 0, 0, 0.533, 0.084, 0.083, 0.102);
  gem(wool, Math.sign(x) * -0.067, 0.017, 0.512, 0.042, 0.044, 0.058);
  return finish(root, x, y, z);
}
function elf(p, x, y, z, c, role = 'stores') {
  const e = group(p, x, y, z);
  e.feet = [];
  e.hands = [];
  for (let s of [-1, 1]) {
    const { lathe, finish } = facets();
    lathe(0x4a2a22, [
      [-0.119, 0.106, 0.178, 0, 0.056],
      [-0.037, 0.11, 0.178, 0, 0.056],
      [0.019, 0.096, 0.104],
      [0.038, 0.107, 0.106],
    ]);
    for (let k = 0; k < 5; k++)
      lathe(k % 2 ? suitIvory : 0xd22936, [
        [0.032 + k * 0.046, 0.08, 0.08],
        [0.079 + k * 0.046, 0.082, 0.082],
      ]);
    lathe(0x663427, [
      [0.012, 0.102, 0.116],
      [0.058, 0.112, 0.123],
    ]);
    e.feet.push(finish(e, s * 0.128, 0.12, 0));
    if (role !== 'doors') {
      const arm = mittenSleeve(e, c, 0.301 * s, 0.765, 0);
      arm.rotation.x = role === 'lift' ? 0.86 : role === 'stores' ? 1.32 : 0.2;
      e.hands.push(arm);
    }
  }
  makeSuit(e, c);
  if (role !== 'doors')
    weldSuit(
      e,
      e.children.filter((o) => role !== 'bench' || !e.hands.includes(o)),
    );
  return e;
}
// Consolidate fixed plates without merging door boots or moving sleeves.
function weldSuit(root, rigid) {
  const combined = new T.BufferGeometry();
  for (let key of ['position', 'normal', 'color']) {
    const vertices = [];
    for (const part of rigid) {
      part.updateMatrix();
      const attr = part.geometry.attributes[key].clone();
      if (key === 'position') attr.applyMatrix4(part.matrix);
      if (key === 'normal') attr.applyNormalMatrix(new T.Matrix3().getNormalMatrix(part.matrix));
      vertices.push(...attr.array);
    }
    combined.setAttribute(key, new T.Float32BufferAttribute(vertices, 3));
  }
  for (const part of rigid) {
    root.remove(part);
    part.geometry.dispose();
  }
  root.add(new T.Mesh(combined, suitMaterial));
}

export { elf, makeSuit, suitRed, suitDark, mittenSleeve, facets, weldSuit };
