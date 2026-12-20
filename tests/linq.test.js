import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';

const number = '+12025550123';
const key = randomBytes(32);
process.env.LINQ_PHONE_NUMBER = number;
process.env.LINQ_WEBHOOK_SECRET = 'whsec_' + key.toString('base64');
delete process.env.LINQ_AUTO_REPLY;
delete process.env.LINQ_API_KEY;
const { GET, POST } = await import('../api/linq.js');

function deliver({
  id = randomUUID(),
  direction = 'inbound',
  handle = number,
  age = 0,
  corrupt = false,
  type = 'message.received',
  group = false,
  text = 'private text',
} = {}) {
  const stamp = Math.floor(Date.now() / 1000) - age;
  const body = JSON.stringify({
    event_type: type,
    event_id: id,
    data: {
      direction,
      chat: { id: randomUUID(), is_group: group, owner_handle: { handle } },
      parts: [{ type: 'text', value: text }],
    },
  });
  const signature = createHmac('sha256', key)
    .update(id + '.' + stamp + '.' + body)
    .digest('base64');
  return new Request('http://localhost/api/linq', {
    method: 'POST',
    body: corrupt ? body + ' ' : body,
    headers: {
      'webhook-id': id,
      'webhook-timestamp': String(stamp),
      'webhook-signature': 'v1,' + signature,
    },
  });
}

test('accept only authentic inbound events on the configured line', async () => {
  assert.equal((await POST(new Request('http://localhost', { method: 'POST' }))).status, 401);
  for (const input of [{ corrupt: true }, { age: 310 }])
    assert.equal((await POST(deliver(input))).status, 401);
  for (const input of [
    { direction: 'outbound' },
    { handle: '+12025550124' },
    { type: 'message.sent' },
  ])
    assert.equal((await POST(deliver(input))).status, 204);
  assert.equal((await (await GET()).json()).pulse, null);
  const id = randomUUID();
  assert.equal((await POST(deliver({ id }))).status, 200);
  const first = await (await GET()).json();
  assert.deepEqual(Object.keys(first.pulse).sort(), ['at', 'id', 'kind']);
  assert.equal(first.ready, true);
  for (const sensitive of [id, number, 'private text'])
    assert.ok(!JSON.stringify(first).includes(sensitive));
  assert.equal((await POST(deliver({ id }))).status, 204);
  assert.deepEqual(await (await GET()).json(), first);
});

test('optional Santa reply retries with a stable key and skips groups and opt-outs', async (t) => {
  process.env.LINQ_AUTO_REPLY = 'true';
  process.env.LINQ_API_KEY = 'test-only';
  const send = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 200 }));
  const api = await import('../api/linq.js?test-replies');
  await api.POST(deliver({ group: true }));
  await api.POST(deliver({ text: 'STOP' }));
  assert.equal(send.mock.callCount(), 0);
  const event = deliver({ text: 'I want a PS5 please' });
  send.mock.mockImplementationOnce(async () => new Response(null, { status: 503 }));
  assert.equal((await api.POST(event.clone())).status, 502);
  assert.equal((await api.POST(event.clone())).status, 200);
  assert.equal((await api.POST(event)).status, 204);
  assert.equal(send.mock.callCount(), 2);
  assert.match(send.mock.calls[0].arguments[1].body, /PlayStationary 5/);
  assert.equal(send.mock.calls[0].arguments[1].body, send.mock.calls[1].arguments[1].body);
  assert.ok(!send.mock.calls[0].arguments[1].body.includes('private text'));
});

test('retain distinct requests without exposing wish text or sender information', async () => {
  for (const text of ['hello Santa', 'can I have an iPhone 17', 'random unknown text'])
    assert.equal((await POST(deliver({ text }))).status, 200);
  const data = await (await GET()).json();
  assert.deepEqual(
    data.events.slice(-3).map((e) => e.kind),
    [-1, 4, -2],
  );
  assert.ok(!JSON.stringify(data).includes('iPhone'));
});
