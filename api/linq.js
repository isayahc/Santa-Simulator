import { answerWish } from '../lib/santa.js';
import { getCache, waitUntil } from '@vercel/functions';
import { createHash, createHmac } from 'node:crypto';
import { projectId } from '../lib/shipmas.js';
import { recordTurn } from '../lib/turns.js';
import { number, verifier, getReplyKey } from '../lib/linq-config.js';
import { parseWish } from '../lib/wish-text.js';
import { invitation, privateStore, playerCode, registerWish, rewards, rewardsReady, share } from '../lib/rewards.js';

const replyKey = getReplyKey();
const signal = 'polar-wishes-v2';
const status = (code) => new Response(null, { status: code });

export async function GET() {
  const recent = verifier ? await getCache().get(signal) : null;
  const events = (recent ?? []).filter((event) => Date.now() - event.at < 60000);
  return Response.json(
    { ready: !!verifier, events, pulse: events.at(-1) ?? null },
    {
      headers: { 'Cache-Control': 'no-store', 'Vercel-CDN-Cache-Control': 'max-age=1' },
    },
  );
}

async function countSender(handle) {
  const project = projectId();
  const key = process.env.MS_INGEST_KEY?.trim();
  if (!project || !key || typeof handle !== 'string' || !handle.trim()) return;
  const digest = createHmac('sha256', key)
    .update(project + ':linq:' + handle.trim().toLowerCase())
    .digest('hex')
    .slice(0, 24);
  try {
    const result = await fetch('https://app.merryshipmas.com/api/v1/public/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-MS-Ingest-Key': key },
      body: JSON.stringify({
        project_id: project,
        hashed_person_id: 'u_' + digest,
        channel: 'linq',
      }),
      signal: AbortSignal.timeout(3000),
      redirect: 'error',
    });
    if (!result.ok) console.warn('Shipmas sender counter HTTP', result.status);
  } catch {
    console.warn('Shipmas sender counter unavailable');
  }
}

async function acknowledge(chat, id, answer) {
  const response = await fetch(
    'https://api.linqapp.com/api/partner/v3/chats/' + chat + '/messages',
    {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + replyKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: {
          parts: [
            {
              type: 'text',
              value: answer,
            },
          ],
          idempotency_key: 'polar-' + id,
        },
      }),
      signal: AbortSignal.timeout(3500),
      redirect: 'error',
    },
  );
  return response.ok;
}

export function POST(request) {
  return handleMessage(request, rewardsReady() ? privateStore : null);
}

export async function handleMessage(request, store) {
  if (!verifier) return status(503);
  const limit = 1024 * 1024;
  if (Number(request.headers.get('content-length')) > limit) return status(413);
  const raw = new Uint8Array(await request.arrayBuffer());
  if (raw.length > limit) return status(413);
  let event;
  try {
    event = verifier.verify(raw, Object.fromEntries(request.headers));
  } catch (error) {
    return status(error instanceof SyntaxError ? 400 : 401);
  }
  const data = event?.data;
  if (
    event?.event_type !== 'message.received' ||
    data?.direction !== 'inbound' ||
    data.chat?.owner_handle?.handle !== number
  )
    return status(204);

  const parts = Array.isArray(data.parts)
    ? data.parts.filter((p) => p?.type === 'text' && typeof p.value === 'string')
    : [];
  if (
    !parts.length ||
    !parts.some((p) => p.value.trim()) ||
    data.chat.is_group ||
    parts.some((p) =>
      /^\s*(stop|stopall|unsubscribe|cancel|end|quit|revoke|opt out|help)\b/i.test(p.value),
    )
  )
    return status(204);
  const text = parts
    .map((p) => p.value)
    .join(' ')
    .slice(0, 512);
  const eventId = event.event_id || request.headers.get('webhook-id');
  if (typeof eventId !== 'string') return status(400);
  const id = createHash('sha256').update(eventId).digest('hex');
  const cache = getCache();
  const seenKey = 'polar-seen-' + id;
  const previous = await cache.get(seenKey);
  if (previous?.done) return status(204);
  const parsed = parseWish(text);
  if (/^(stop|stopall|unsubscribe|cancel|end|quit|revoke|opt out|help)\b/i.test(parsed.wish))
    return status(204);
  const direct = replyKey && data.chat.is_group === false && /^[0-9a-f-]{36}$/i.test(data.chat.id);
  const handle = data.sender_handle?.handle;
  const code = direct && store && typeof handle === 'string' ? playerCode(handle) : '';
  const command = /^(rewards|unwrap|share)$/i.test(parsed.wish);
  const pending = 'polar-invite-' + code;
  let answer = previous?.answer;
  if (!answer) {
    try {
      if (code && /^share$/i.test(parsed.wish)) {
        answer = await invitation(store, code, number);
      } else if (command) {
        answer = code ? await rewards(store, code, id, /^unwrap$/i.test(parsed.wish), number)
          : { kind: -1, reply: 'Rewards are unavailable right now. Try again later.' };
      } else {
        answer = await answerWish(parsed.wish);
        if (code && answer.kind >= 0) {
          const invite = parsed.invite || await cache.get(pending) || '';
          const credit = await registerWish(store, code, invite, id);
          answer.extra = [credit, share(code, number)].filter(Boolean).join('\n');
        } else if (code) {
          if (parsed.invite) await cache.set(pending, parsed.invite, { ttl: 1800 });
          answer.extra = 'Use a nickname and a wish, like Maya: PS5. Add a friend’s #code to your first wish. Text REWARDS to check gifts.';
        }
      }
    } catch {
      // Allow Linq to retry a partial write. Never acknowledge an unrecorded reward.
      return status(503);
    }
  }
  const { kind, blueprint } = answer;
  const signalData = { kind, ...(blueprint && { blueprint }) };

  // Never store the message, sender or chat. Retries share one anonymous gesture.
  const at = previous?.at ?? Date.now();
  const announce = !command || kind >= 0;
  if (!previous && announce) {
    const recent = ((await cache.get(signal)) ?? []).filter(
      (item) => at - item.at < 60000 && item.id !== id,
    );
    await cache.set(signal, [...recent.slice(-31), { id, at, ...signalData }], { ttl: 60 });
    if (data.chat.is_group === false) waitUntil(countSender(data.sender_handle?.handle));
  }
  if (!previous) await cache.set(seenKey, { at, done: false, answer }, { ttl: 3900 });
  const turn = { id, at, ...signalData, start: /^start$/i.test(parsed.wish), sent: false };
  if (direct) {
    try {
      const hello = parsed.name && !command ? 'Ho ho ho, ' + parsed.name + '! ' : '';
      const receipt = kind >= 0 ? ' Wish ' + id.slice(0, 6).toUpperCase() + '.' : '';
      turn.sent = await acknowledge(data.chat.id, id, hello + (answer.title ? answer.title + '! ' : '') + answer.reply + receipt +
        (answer.extra ? '\n\n' + answer.extra : ''));
    } catch {
      turn.sent = false;
    }
    if (!turn.sent) {
      if (announce) await recordTurn(turn);
      return status(502);
    }
  }
  if (announce) await recordTurn(turn);
  await cache.set(seenKey, { at, done: true }, { ttl: 3900 });
  return status(200);
}
