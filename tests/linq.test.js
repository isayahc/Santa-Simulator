import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';

const number = '+12025550123';
const key = randomBytes(32);
process.env.LINQ_PHONE_NUMBER = number;
process.env.LINQ_WEBHOOK_SECRET = 'whsec_' + key.toString('base64');
delete process.env.MS_INGEST_KEY;
delete process.env.MS_PROJECT_ID;
delete process.env.LINQ_AUTO_REPLY;
delete process.env.LINQ_API_KEY;
delete process.env.SANTA_LUXOR;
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
  sender = '+12025550190',
} = {}) {
  const stamp = Math.floor(Date.now() / 1000) - age;
  const body = JSON.stringify({
    event_type: type,
    event_id: id,
    data: {
      direction,
      sender_handle: { handle: sender },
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

test('signed START and a follow-up use the same replies as browser trials, with private telemetry', async (t) => {
  const { POST: brain } = await import('../api/brain.js');
  const { GET: feed } = await import('../api/turns.js');
  const { GET: health } = await import('../api/health.js');
  const sender = '+12025550190';
  const project = 'demo-project';
  const secret = 'test-only-ingest';
  process.env.VERCEL_ENV = 'production';
  process.env.MS_PROJECT_ID = project;
  process.env.MS_INGEST_KEY = secret;
  process.env.LINQ_AUTO_REPLY = 'true';
  process.env.LINQ_API_KEY = 'test-only';
  const api = await import('../api/linq.js?trial');
  const counters = [];
  const answers = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url === 'https://app.merryshipmas.com/api/v1/public/users') {
      counters.push([options.headers['X-MS-Ingest-Key'], JSON.parse(options.body)]);
      return new Response(null, { status: 200 });
    }
    assert.match(url, /^https:\/\/api\.linqapp\.com\//);
    answers.push(JSON.parse(options.body).message.parts[0].value);
    return new Response(null, { status: 200 });
  });
  const ask = (message) =>
    brain(
      new Request('http://localhost/api/brain', {
        method: 'POST',
        body: JSON.stringify({ message }),
      }),
    );
  const initial = await (await feed()).json();
  for (const invalid of [null, '', ' ', {}, 'a'.repeat(513)])
    assert.equal((await ask(invalid)).status, 400);
  const start = await (await ask('START')).json();
  const wish = await (await ask('PS5')).json();
  assert.match(start.reply, /What do you want/);
  assert.match(wish.reply, /PlayStationary/);
  assert.deepEqual(await (await feed()).json(), initial);
  for (const args of [
    { text: 'STOP' },
    { text: '' },
    { group: true },
    { corrupt: true },
    { direction: 'outbound' },
  ]) {
    await api.POST(deliver(args));
  }
  assert.equal(answers.length + counters.length, 0);
  const event = deliver({ text: ' START  ' });
  assert.equal((await api.POST(event.clone())).status, 200);
  assert.equal((await api.POST(event)).status, 204);
  const follow = 'Ada, user@example.org ' + sender + ' asks for a PS5';
  assert.equal((await api.POST(deliver({ text: follow }))).status, 200);
  assert.equal(answers[0], start.reply);
  assert.ok(answers[1].startsWith(wish.reply + ' Wish '));
  const digest = createHmac('sha256', secret)
    .update(project + ':linq:' + sender)
    .digest('hex')
    .slice(0, 24);
  const ping = [secret, { project_id: project, hashed_person_id: 'u_' + digest, channel: 'linq' }];
  assert.deepEqual(counters, [ping, ping]);
  const { turns } = await (await feed()).json();
  assert.equal(turns.length, 5);
  assert.deepEqual(turns.slice(-2), [
    { user: 'START', reply: start.reply },
    { user: 'Wish for a game console', reply: wish.reply },
  ]);
  const healthInfo = await health().json();
  assert.ok(healthInfo.senderCounterConfigured && healthInfo.repliesConfigured);
  for (const item of ['Ada', 'example.org', sender, secret, number, digest]) {
    assert.ok(!JSON.stringify({ turns, healthInfo, wish }).includes(item));
  }
  await api.POST(deliver({ sender: '+12025550191' }));
  assert.notEqual(counters[2][1].hashed_person_id, ping[1].hashed_person_id);
});

test('Luxor routes indirect wishes on both channels and survives retries and downtime', async t => {
  const { POST: brain } = await import('../api/brain.js');
  delete process.env.MS_INGEST_KEY;
  process.env.LINQ_AUTO_REPLY = 'true';
  process.env.LINQ_API_KEY = 'test-only';
  const api = await import('../api/linq.js?luxor');
  const config = { url: 'https://model.example', token: 'private-test-token', until: Date.now() + 60000 };
  process.env.SANTA_LUXOR = JSON.stringify(config);
  t.after(() => { delete process.env.SANTA_LUXOR; });
  const asks = [], sent = [];
  let offline = false;
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    if (new URL(url).hostname === 'api.linqapp.com') {
      sent.push(JSON.parse(opts.body).message.parts[0].value);
      return new Response(null, { status: sent.length === 1 ? 503 : 200 });
    }
    asks.push({ url: String(url), body: opts.body, key: opts.headers.Authorization });
    if (offline) throw Error('model timeout');
    const content = JSON.parse(opts.body).max_tokens === 9 ? 'headphones' : 'The elves are tuning up the workshop! Extra sentence. 🎄';
    return Response.json({ choices: [{ message: { content } }] });
  });
  const ask = async message => (await brain(new Request('http://localhost/api/brain', {
    method: 'POST', body: JSON.stringify({ message }),
  }))).json();
  const text = 'Wireless music for my ears, user@example.org +12025550191';
  assert.equal((await ask('START')).kind, -1);
  await api.POST(deliver({ text: 'STOP' }));
  await api.POST(deliver({ text, group: true }));
  await api.POST(deliver({ text, corrupt: true }));
  assert.equal(asks.length, 0);
  const web = await ask(text);
  assert.equal(web.kind, 7);
  assert.equal(web.inference.provider, 'Luxor');
  assert.match(web.reply, /elves.*AirPlanks Max/);
  assert.doesNotMatch(web.reply, /Extra sentence/);
  const event = deliver({ text });
  assert.equal((await api.POST(event.clone())).status, 502);
  assert.equal((await api.POST(event)).status, 200);
  assert.equal(sent[0], sent[1]);
  assert.ok(sent[0].startsWith(web.reply + ' Wish '));
  assert.equal(asks.length, 4);
  assert.ok(asks.every(a => a.url === config.url + '/v1/chat/completions' && a.key === 'Bearer ' + config.token));
  assert.doesNotMatch(JSON.stringify(asks), /example.org|1202555/);
  assert.doesNotMatch(JSON.stringify(web), /private-test-token|model.example/);
  offline = true;
  assert.equal((await ask('PS5')).kind, 5);
  assert.equal((await ask(text)).kind, -2);
  process.env.SANTA_LUXOR = JSON.stringify({ ...config, until: 1 });
  assert.equal((await ask('PS5')).inference, undefined);
  assert.equal(asks.length, 6);
});
