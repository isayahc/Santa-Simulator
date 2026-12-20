import { createHmac } from 'node:crypto';
import { get, list, put } from '@vercel/blob';
import { badges } from './wish-text.js';
import { catalog } from './wishes.js';

const root = 'santa-v6/';
const options = () => ({ access: 'private', abortSignal: AbortSignal.timeout(2200) });
export const privateStore = {
  async read(path) {
    const file = await get(root + path, { ...options(), useCache: false });
    return file ? new Response(file.stream).json() : null;
  },
  async create(path, value) {
    // First writer wins, including when two webhooks for the same player race.
    try {
      await put(root + path, JSON.stringify(value), {
        ...options(), addRandomSuffix: false, allowOverwrite: false, contentType: 'application/json',
      });
      return value;
    } catch (error) {
      const existing = await this.read(path);
      if (existing) return existing;
      throw error;
    }
  },
  async count(prefix) {
    const data = await list({ prefix: root + prefix, limit: badges.length, abortSignal: options().abortSignal });
    return data.blobs.length;
  },
};

export function rewardsReady() {
  return !!(process.env.SANTA_REFERRAL_KEY && (process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID));
}

export function playerCode(handle, secret = process.env.SANTA_REFERRAL_KEY) {
  if (!handle?.trim() || !secret) return '';
  const normalized = handle.trim().toLowerCase().replace(/^tel:/, '');
  const identity = normalized.includes('@') ? normalized : normalized.replace(/[\s()+.-]/g, '');
  if (!identity) return '';
  return createHmac('sha256', secret).update('santa-v6/' + identity).digest('hex').slice(0, 10).toUpperCase();
}

const player = code => 'players/' + code + '.json';
const site = 'https://santa-simulator.vercel.app/';
export function badgeToken(n) {
  return createHmac('sha256', process.env.SANTA_REFERRAL_KEY).update('elf-badge/' + n).digest('hex').slice(0, 24);
}
const collection = n => site + '#elves=' + badgeToken(n);
export function share(code, number) {
  return 'Share ' + number + ' and code #' + code + ' or forward ' + site + '#invite=' + code +
    '\nEarn a mystery toy + elf badge per new friend. Text SHARE for a clean invite or REWARDS to check.';
}

export async function invitation(store, code, number) {
  if (!await store.read(player(code))) return { kind: -1, reply: 'Make a wish first. Try Maya: PS5' };
  return { kind: -1, reply: '🎄 Join Santa’s workshop! Text ' + number +
    ' your nickname and Christmas wish, like Ren: a train #' + code +
    '\nUse my code on your first wish to unlock my mystery toy, then get your own code!\n' +
    site + '#invite=' + code };
}

export async function registerWish(store, code, invite, id) {
  let first = await store.read(player(code));
  if (!first) {
    const valid = invite && invite !== code && await store.read(player(invite));
    first = await store.create(player(code), { id, from: valid ? invite : '' });
  }
  // A retry repairs a missing reward without creating a second one.
  if (first.from && first.id === id) {
    await store.create('earned/' + first.from + '/' + code + '.json', { earned: true });
    return 'Your friend earned a surprise!';
  }
  if (!invite) return '';
  if (first.id !== id) return 'Only a first wish can count for a friend.';
  return invite === code ? 'You can’t use your own code.' : 'Invite code not found.';
}

export async function rewards(store, code, id, unwrap, number) {
  const earned = await store.count('earned/' + code + '/');
  const info = reply => ({ kind: -1, reply });
  if (!earned) {
    if (!await store.read(player(code))) return info('Make your first wish to get an invite code. Try Maya: PS5');
    return info('No surprises yet. ' + share(code, number));
  }
  const prefix = 'opened/' + code + '/';
  const opened = await store.count(prefix);
  if (unwrap) {
    // Recover an already issued prize on a retried webhook, even if another gift opened since.
    for (let i = 0; i < earned; i++) {
      const path = prefix + i + '.json';
      const claim = i < opened ? await store.read(path) : await store.create(path, { id });
      if (claim?.id !== id) continue;
      const kind = (parseInt(code, 16) + i * 7) % catalog.length;
      return { kind, reply: '🎁 Mystery toy: ' + catalog[kind].name + '! ' + catalog[kind].joke +
        '\n🏅 Elf badge ' + (i + 1) + '/' + badges.length + ' · ' + badges[i] +
        '\nView your collection: ' + collection(i + 1) };
    }
  }
  const remaining = Math.max(0, earned - opened);
  const progress = opened ? '🏅 ' + badges[opened - 1] + ' · ' + opened + '/' + badges.length +
    ' badges\n' + collection(opened) + '\n' : '';
  if (opened === badges.length) return info(progress + 'Your elf collection is complete!');
  return info(progress + (remaining ? '🎁 ' + remaining + ' ready! Text UNWRAP for a toy and badge.'
    : 'No unopened gifts. ' + share(code, number)));
}
