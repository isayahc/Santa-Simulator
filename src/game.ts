import { CAPACITY, getStop, HOUSES, ORDERS, SCENARIO_VERSION, START_MINUTES, STOPS, WORKSHOP } from './scenario.ts';

export type GiftStatus = 'unmade' | 'warehouse' | 'sleigh' | 'delivered';
export type GameState = {
  schema: 1; scenario: string; revision: number; location: string; minutes: number;
  gifts: Record<string, GiftStatus>;
};
export type Action = { type: 'make' } | { type: 'load' } | { type: 'fly'; destination: string } | { type: 'deliver' };
export type Outcome = { state: GameState; message: string };
const statuses: GiftStatus[] = ['unmade', 'warehouse', 'sleigh', 'delivered'];

/** Create one authoritative game state. Render transforms and counts are projections only. */
export function initialState(): GameState {
  return {schema: 1, scenario: SCENARIO_VERSION, revision: 0, location: WORKSHOP.id, minutes: START_MINUTES,
    gifts: Object.fromEntries(ORDERS.map(o => [o.id, 'unmade']))};
}
export function count(state: GameState, status: GiftStatus): number {
  return ORDERS.filter(o => state.gifts[o.id] === status).length;
}
export function forHouse(state: GameState, houseId: string, status: GiftStatus): number {
  return ORDERS.filter(o => o.houseId === houseId && state.gifts[o.id] === status).length;
}
export function phase(state: GameState): 'playing' | 'won' | 'lost' {
  if (count(state, 'delivered') === ORDERS.length) return 'won';
  const atBase = state.location === WORKSHOP.id;
  const costs: number[] = [];
  if (atBase && count(state, 'unmade')) costs.push(4);
  if (atBase && count(state, 'warehouse') && count(state, 'sleigh') < CAPACITY) costs.push(2);
  if (!atBase && forHouse(state, state.location, 'sleigh')) costs.push(3);
  if (!atBase || count(state, 'sleigh')) {
    costs.push(...STOPS.filter(s => s.id !== state.location).map(s => travelCost(state.location, s.id)));
  }
  return costs.some(c => c <= state.minutes) ? 'playing' : 'lost';
}
export function travelCost(from: string, to: string): number {
  const a = getStop(from).parking, b = getStop(to).parking;
  return Math.ceil(Math.hypot(a[0]-b[0], a[2]-b[2])/3) + 2;
}
/** A persisted save is untrusted. Reject incompatible or malformed state instead of inventing inventory. */
export function validateState(value: unknown): GameState {
  if (!value || typeof value !== 'object') throw new Error('Invalid save.');
  const s = value as GameState;
  if (s.schema !== 1 || s.scenario !== SCENARIO_VERSION || !Number.isSafeInteger(s.revision) || s.revision < 0 ||
      !Number.isInteger(s.minutes) || s.minutes < 0 || s.minutes > START_MINUTES || !STOPS.some(p => p.id === s.location) ||
      !s.gifts || typeof s.gifts !== 'object' || Array.isArray(s.gifts) ||
      Object.keys(s.gifts).length !== ORDERS.length || !ORDERS.every(o => statuses.includes(s.gifts[o.id]))) {
    throw new Error('Save does not match the Christmas Eve scenario.');
  }
  if (count(s, 'sleigh') > CAPACITY) throw new Error('Save exceeds sleigh capacity.');
  return {schema: 1, scenario: SCENARIO_VERSION, revision: s.revision, location: s.location, minutes: s.minutes, gifts: {...s.gifts}};
}
/** Deterministic atomic transition. A rejected action never mutates the input. */
export function applyAction(before: GameState, action: Action): Outcome {
  if (phase(before) !== 'playing') throw new Error('This mission has ended.');
  const state = validateState(before);
  const atBase = before.location === WORKSHOP.id;
  const select = (status: GiftStatus) => ORDERS.filter(o => before.gifts[o.id] === status);
  let cost = 0, message = '';
  switch (action.type) {
    case 'make': {
      if (!atBase) throw new Error('Return to the workshop to make gifts.');
      const batch = select('unmade').slice(0, 2);
      if (!batch.length) throw new Error('All gifts have been made.');
      batch.forEach(g => {state.gifts[g.id] = 'warehouse';});
      cost = 4; message = `Wrapped ${batch.length} presents in the workshop.`; break;
    }
    case 'load': {
      if (!atBase) throw new Error('Load presents at the workshop.');
      const batch = select('warehouse').slice(0, CAPACITY-count(before,'sleigh'));
      if (!batch.length) throw new Error('No available cargo space or wrapped presents.');
      batch.forEach(g => {state.gifts[g.id] = 'sleigh';});
      cost = 2; message = `Loaded ${batch.length} presents onto the sleigh.`; break;
    }
    case 'fly': {
      const stop = getStop(action.destination);
      if (stop.id === before.location) throw new Error('Already at that destination.');
      if (atBase && !count(before,'sleigh')) throw new Error('Load some presents before departing.');
      cost = travelCost(before.location, stop.id);
      state.location = stop.id;
      message = `Arrived at ${stop.name} after ${cost} minutes of flight.`; break;
    }
    case 'deliver': {
      if (atBase) throw new Error('Fly to a house first.');
      const batch = select('sleigh').filter(g => g.houseId === before.location);
      if (!batch.length) throw new Error('No undelivered presents for this house are on board.');
      batch.forEach(g => {state.gifts[g.id] = 'delivered';});
      cost = 3; message = `Delivered ${batch.length} presents to ${getStop(before.location).name}!`; break;
    }
    default: throw new Error('Unknown action.');
  }
  if (cost > before.minutes) throw new Error('Not enough time before midnight.');
  state.minutes -= cost;
  state.revision += 1;
  return { state: validateState(state), message };
}
export function available(before: GameState, action: Action): boolean {
  try { applyAction(before, action); return true; } catch { return false; }
}
export function completedHouses(state: GameState): number {
  return HOUSES.filter(h => forHouse(state, h.id, 'delivered') === ORDERS.filter(o => o.houseId === h.id).length).length;
}
