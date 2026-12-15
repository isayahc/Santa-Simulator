import {SCENARIO_VERSION} from './scenario.ts';
import { initialState, validateState } from './game.ts';
import type { GameState } from './game.ts';
export const STORAGE_KEY = 'santa-simulator:'+SCENARIO_VERSION;
export function restore(storage: Pick<Storage, 'getItem'>): GameState {
  const raw = storage.getItem(STORAGE_KEY);
  return raw === null ? initialState() : validateState(JSON.parse(raw));
}
/** Persist before publishing a new state; a failed write leaves the game unchanged. */
export function save(storage: Pick<Storage, 'setItem'>, state: GameState): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(validateState(state)));
}
