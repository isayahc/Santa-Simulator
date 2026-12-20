import { MathUtils } from 'three';
import { box, group, gold, blue, snow, wood } from './primitives.js';

const steel = 0x51667a;
const padZ = -3.3;
const opening = 2.5;

// The receiving stands are outside the doorway. The full bay is hollow along
// the conveyor axis, including the rear exit towards the workshop stores.
export function buildBay(h, color) {
  for (const side of [-1, 1]) {
    box(h, color, side * 2.6, 1.7, 0, 2.6, 3.4, 5);
    box(h, blue, side * 1.32, 1.3, 2.53, 0.14, 2.6, 0.21);
    box(h, gold, side * 1.32, 0.44, 2.65, 0.105, 0.85, 0.04);
  }
  box(h, color, 0, 2.95, 0, 2.6, 0.9, 5);
  box(h, blue, 0, 2.62, 2.54, 2.92, 0.24, 0.3);
  box(h, snow, 0, 2.8, 2.78, 3.25, 0.21, 0.78);
  const shutter = group(h, 0, opening, 2.53);
  for (let i = 0; i < 10; i++) {
    box(shutter, wood, 0, -0.125 - i * 0.25, 0, 2.5, 0.25, 0.11);
    box(shutter, 0x7b4631, 0, -0.235 - i * 0.25, 0.06, 2.5, 0.024, 0.02);
  }
  box(shutter, blue, 0, -2.45, 0.02, 2.5, 0.1, 0.15);
  return shutter;
}

// The drive beam passes under the right support. Anchor the cantilever at
// its far end so the lift can travel in and out with the forks lowered.
export function buildSupports(parent, axis, pickup) {
  const end = pickup ? 19.4 : -4.13;
  const start = pickup ? 13.64 : -2.54;
  for (const side of [-1, 1]) {
    const x = axis + 0.61 * side;
    box(parent, blue, x, 0.55, (start + end) / 2, 0.24, 0.2, Math.abs(end - start));
    const floor = pickup ? 0.18 : 0;
    box(parent, steel, x, (0.45 + floor) / 2, end + (pickup ? -0.08 : 0.08), 0.24, 0.45 - floor, 0.16);
  }
}

export function buildLift(car, fork) {
  box(car, gold, 1.18, 0.36, 0, 0.63, 0.28, 1.3);
  box(car, blue, 1.18, 0.53, 0, 0.65, 0.06, 1.32);
  const rams = group(car, 0, 0.292, 0);
  for (const side of [-1, 1]) {
    box(car, blue, 1.18, 0.75, side * 0.59, 0.63, 0.38, 0.1);
    box(car, gold, 0.9, 0.85, side * 0.54, 0.085, 0.62, 0.085);
    box(car, steel, 1.18, 1.07, side * 0.54, 0.59, 0.065, 0.065);
    box(car, blue, 0.42, 0.265, side * 0.42, 1.64, 0.054, 0.2);
    for (const sign of [-1, 1]) {
      box(rams, steel, sign * 0.27, 0.5, side * 0.42, 0.135, 1, 0.145);
    }
    // Same contact surface as the corresponding box in dock.xml.
    box(fork, gold, side * 0.27, 0, 0, 0.24, 0.16, 1.36);
  }
  return rams;
}

// The operator stands in the side aisle and turns during vertical travel.
// MuJoCo's balance hinge remains in the carrier frame.
export function poseLift(lane, z, height, lean) {
  lane.car.position.z = z;
  lane.fork.position.set(lane.axis, height, z);
  lane.rams.scale.y = height - 0.08 - lane.rams.position.y;
  lane.e.position.z = z;
  lane.e.rotation.set(lean, -Math.PI * MathUtils.smoothstep(height, 0.42, 0.91), 0, 'XYZ');
}

// The Rust adapter exposes 1..800 while the received lot travels to stores.
// Use its clock also at high playback rates, with no separate animation timer.
export function intakePose(tick, axis) {
  const progress = (tick - 1) / 800;
  const z = MathUtils.lerp(padZ, -16, progress);
  const ramp = MathUtils.clamp((-z - 4.13) / (16 - 4.13), 0, 1);
  return [MathUtils.lerp(axis, axis + 0.36, ramp), 1.15 + 0.2 * ramp, z];
}

export function shutterClearance(phase, z, tick) {
  if (tick) return opening * (1 - MathUtils.smoothstep(tick, 140, 260));
  if (phase === 3) return opening * (1 - MathUtils.smoothstep(z, -2, 3));
  return phase === 4 || phase === 5 || (phase === 7 && z <= -2) ? opening : 0;
}

export function updateShutter(lane, tick) {
  const gap = shutterClearance(lane.phase, lane.car.position.z, tick);
  lane.shutter.visible = gap < opening;
  lane.shutter.scale.y = Math.max(0.001, 1 - gap / opening);
}
