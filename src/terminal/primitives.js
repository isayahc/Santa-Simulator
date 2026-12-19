import * as T from 'three';
const snow = 0xeaf7ff,
  red = 0xc53039,
  blue = 0x173656,
  gold = 0xffb537,
  green = 0x097469,
  ice = 0x91cde2,
  wood = 0xa46341,
  colors = [0xca7539, 0xb95d9f, 0x218cc9],
  names = ['Lumber', 'Wool', 'Cathodes', 'Boards', 'Felt', 'Wire'],
  mats = {},
  cube = new T.BoxGeometry(),
  ball = new T.SphereGeometry(1, 12, 8),
  cone = new T.ConeGeometry(1, 1, 9);
function put(p, o, x, y, z) {
  o.position.set(x, y, z);
  p.add(o);
  return o;
}
function group(p, x = 0, y = 0, z = 0) {
  return put(p, new T.Group(), x, y, z);
}
function box(p, c, x, y, z, w, h, d, geo = cube) {
  let o = put(
    p,
    new T.Mesh(geo, (mats[c] ??= new T.MeshStandardMaterial({ color: c, flatShading: true }))),
    x,
    y,
    z,
  );
  o.scale.set(w, h, d);
  return o;
}

export {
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
};
