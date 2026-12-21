import { getCache } from '@vercel/functions';
import { product, valid } from './blueprints.js';
import { catalog, reply } from './wishes.js';

const key = 'polar-turns-v1';

export async function recordTurn(turn) {
  const cache = getCache();
  const previous = (await cache.get(key)) ?? [];
  const turns = [...previous.filter((item) => item.id !== turn.id), turn]
    .sort((a, b) => a.at - b.at)
    .slice(-5);
  await cache.set(key, turns, { ttl: 7 * 86400 });
}

export async function publicTurns() {
  const recent = (await getCache().get(key)) ?? [];
  // Allow only catalog labels and server-authored replies. No identifiers, even hashed ones.
  return recent.slice(-5).map(({ kind, blueprint, start, sent }) => ({
    user: start
      ? 'START'
      : valid(blueprint) ? 'Wish for a ' + product(blueprint).name : catalog[kind]
        ? 'Wish for a ' + catalog[kind].request
        : kind === -1
          ? 'Greeting'
          : 'Other request',
    reply: sent ? (valid(blueprint) ? product(blueprint).answer : reply(kind)) : null,
  }));
}
