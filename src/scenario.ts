/** Immutable Christmas Eve scenario. Positions are in right-handed Y-up metres. */
export type Vec3 = [number, number, number];
export type Stop = { id: string; name: string; address: string; position: Vec3; parking: Vec3; color: string };
export const SCENE_ID = 'north-pole-village';
export const SCENARIO_VERSION = 'christmas-eve-1';
export const ROOM: Vec3 = [52, 42, 8]; // OI width, depth, height
export const WORKSHOP: Stop = { id: 'workshop', name: 'North Pole Workshop', address: 'Base camp', position: [-17, 0, 0], parking: [-10, 0, 0], color: '#a83339' };
export const HOUSES: readonly Stop[] = [
  { id: 'pine', name: 'Pine Cottage', address: '01 · Evergreen Lane', position: [-2, 0, -13], parking: [-2, 0, -8], color: '#a63d3f' },
  { id: 'frost', name: 'Frost House', address: '02 · Evergreen Lane', position: [11, 0, -12], parking: [11, 0, -7], color: '#317f82' },
  { id: 'star', name: 'Star Lodge', address: '03 · Holly Crescent', position: [15, 0, 1], parking: [10, 0, 1], color: '#9e603b' },
  { id: 'holly', name: 'Holly House', address: '04 · Holly Crescent', position: [13, 0, 14], parking: [13, 0, 9], color: '#326b53' },
  { id: 'moon', name: 'Moon Cabin', address: '05 · Snowbell Road', position: [-1, 0, 13], parking: [-1, 0, 8], color: '#6e5b91' },
];
export const STOPS = [WORKSHOP, ...HOUSES];
export const GIFT_COLORS = ['#bf3445', '#168b71', '#de9e41', '#4677ab', '#7857a6'] as const;
export const ORDERS = HOUSES.flatMap((house, index) => [0, 1].map(n => ({
  id: `gift-${house.id}-${n+1}`, houseId: house.id, color: GIFT_COLORS[index], name: n === 0 ? 'Toy' : 'Teddy',
})));
export const CAPACITY = 6;
export const START_MINUTES = 180;
export function getStop(id: string): Stop {
  const stop = STOPS.find(s => s.id === id);
  if (!stop) throw new Error('Unknown destination.');
  return stop;
}
