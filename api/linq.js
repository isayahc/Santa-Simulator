import { answerWish } from '../lib/santa.js';
import { getCache, waitUntil } from '@vercel/functions';
import { createHash, createHmac } from 'node:crypto';
import { projectId } from '../lib/shipmas.js';
import { recordTurn } from '../lib/turns.js';
import { number, verifier, getReplyKey } from '../lib/linq-config.js';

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

async function acknowledge(chat, id, kind, answer) {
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
              value: answer + (kind >= 0 ? ' Wish ' + id.slice(0, 6).toUpperCase() + '.' : ''),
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

export async function POST(request) {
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
  const answer = previous?.answer ?? await answerWish(text);
  const { kind } = answer;

  // Never store the message, sender or chat. Retries share one anonymous gesture.
  const at = previous?.at ?? Date.now();
  if (!previous) {
    const recent = ((await cache.get(signal)) ?? []).filter(
      (item) => at - item.at < 60000 && item.id !== id,
    );
    await cache.set(signal, [...recent.slice(-31), { id, at, kind }], { ttl: 60 });
    await cache.set(seenKey, { at, done: false, answer }, { ttl: 3900 });
    if (data.chat.is_group === false) waitUntil(countSender(data.sender_handle?.handle));
  }
  const turn = { id, at, kind, start: /^\s*start\s*$/i.test(text), sent: false };
  if (replyKey && data.chat.is_group === false && /^[0-9a-f-]{36}$/i.test(data.chat.id)) {
    try {
      turn.sent = await acknowledge(data.chat.id, id, kind, answer.reply);
    } catch {
      turn.sent = false;
    }
    if (!turn.sent) {
      await recordTurn(turn);
      return status(502);
    }
  }
  await recordTurn(turn);
  await cache.set(seenKey, { at, done: true }, { ttl: 3900 });
  return status(200);
}
