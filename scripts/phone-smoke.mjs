import { planAssembly, parseLayout } from '../lib/assembly.js';
import { product, CUSTOM } from '../lib/blueprints.js';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { randomBytes, randomUUID } from 'node:crypto';
import { Webhook } from 'standardwebhooks';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

process.env.LINQ_WEBHOOK_SECRET = 'whsec_' + randomBytes(32).toString('base64');
process.env.LINQ_PHONE_NUMBER = '+12025550123';
delete process.env.MS_INGEST_KEY;
delete process.env.MS_PROJECT_ID;
delete process.env.LINQ_AUTO_REPLY;
delete process.env.LINQ_API_KEY;
delete process.env.SANTA_LUXOR;
delete process.env.BLOB_READ_WRITE_TOKEN;
const { GET: turns } = await import('../api/turns.js');
const { POST: brain } = await import('../api/brain.js');
const { GET, POST } = await import('../api/linq.js');
// Read the actual rig immediately after a frame, before WebGL discards the buffer.
const server = await createServer({
  server: { host: '127.0.0.1', port: 4207, hmr: false },
  plugins: [
    {
      name: 'observe-santa',
      transform(source, id) {
        if (!id.endsWith('/src/terminal/main.js')) return;
        return (
          source.replace(
            '  sampleFrame(now);',
            `
        const test = window.observation ??= {};
        if (phoneStart !== null) {
          test.start ??= elapsed;
          test.end = elapsed;
          if (!test.image && now - phoneStart >= 1100 && now - phoneStart <= 5900) {
            test.image = canvas.toDataURL();
            test.focus = focus?.type;
            test.raised = santaItem.obj.children.some(child =>
              child.children.some(part => part.name === 'phone' && part.visible));
          }
        }
        sampleFrame(now);`,
          ) +
          `
        // Exercise real receipt, MuJoCo and wrapping checks without waiting on wall time.
        import { classify } from '../../lib/wishes.js';
        window.inspectLab = (dt) => {
          lab.update(dt);
          inspect();
          return { stage: lab.status(), orders: [...wishOrders.keys()], made: F.read(6), loaded: F.read(17) };
        };
        window.verifyWishes = (custom = false) => {
          paused = true;
          function until(done) {
            for (let step = 0; step < 500000 && !done(); step++) {
              tick();
              if (benchFault || lanes.some(l => l.phase === 7)) throw Error(benchFault || 'Lift fault');
            }
            if (!done()) throw Error('Wish production stalled');
            sync();
          }
          if(custom) {
            const last = Math.max(...wishOrders.keys());
            until(() => F.read(17) >= last);
            return gifts.filter(g => g.k >= 11).map(g => [g.toy,F.gift(g.n,4),
              recipes[g.k].every(([,q,grams],i)=>q===1 && Math.abs(F.weigh_in(g.n,i)-grams)<grams*.05)]);
          }
          until(() => bench?.n === 1);
          for (const text of ['PS5','Jordans','AirPods','a mansion','MacBook','Rolex','train','private jet','Lamborghini','robot']) {
            acceptWish(classify(text));
          }
          until(() => F.read(17) >= 11);
          return gifts.slice(0,11).map(gift => ({
            kind: gift.k, toy: gift.toy, name: gift.name, stage: F.gift(gift.n,4),
            weighed: recipes[gift.k].flatMap(([,q]) => Array(q).fill(0))
              .every((_,i) => F.weigh_in(gift.n,i) > 0),
          }));
        };`
        );
      },
    },
  ],
});
await server.listen();
const home = server.resolvedUrls.local[0];
const bundled =
  process.env.SANTA_BUNDLED_CHROMIUM === '1' ? (await import('@sparticuz/chromium')).default : null;
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || (await bundled?.executablePath()),
    args: [
      ...(bundled?.args ?? []),
      '--no-sandbox',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
    ],
  });
  const page = await browser.newPage({ viewport: { width: 900, height: 640 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await mkdir('test-results', { recursive: true });
  await page.route('**/api/linq', async (route) => {
    const response = await GET();
    await route.fulfill({ json: await response.json() });
  });
  const trials = [];
  await page.route('**/api/turns', async (route) => {
    await route.fulfill({ json: await (await turns()).json() });
  });
  await page.route('**/api/brain', async (route) => {
    const body = route.request().postData();
    trials.push(JSON.parse(body).message);
    if (trials.at(-1)==='a silver vacuum pump') {
      const plan = parseLayout(`Vacuum Pump
base box 6 2 6 black pine 0 top 0 0
tank drum 4 8 4 silver wire 1 top 0 0
handle box 8 1 1 teal wire 2 front 0 0
pipe drum 2 6 2 silver wire 2 front 0 0
dial disc 2 2 1 white wire 2 front 2 0`, trials.at(-1));
      return route.fulfill({json:{...plan,kind:CUSTOM,reply:product(plan.blueprint).answer}});
    }
    // Recorded decomposition from local Qwen. The normal planner and workshop run in CI.
    if (trials.at(-1)==='vaccum pump') {
      const plan = planAssembly('Vacuum Pump\nhandle, hose, motor, suction, bag',trials.at(-1));
      return route.fulfill({json:{...plan,kind:CUSTOM,reply:product(plan.blueprint).answer}});
    }
    const response = await brain(new Request(home + 'api/brain', { method: 'POST', body }));
    await route.fulfill({ json: await response.json() });
  });
  // Exercise the desk without starting another 3D simulation for each platform.
  await page.addInitScript(() => {
    const platform = new URLSearchParams(location.search).get('platform') || 'MacIntel';
    Object.defineProperties(navigator, {
      userAgentData: { value: platform === 'Android' ? { platform, mobile: true } : undefined },
      platform: { value: platform },
      maxTouchPoints: { value: location.search.includes('ipad') ? 5 : 0 },
    });
  });
  await page.route('**/src/terminal/main.js*', route =>
    route.fulfill({ contentType: 'text/javascript', body: '' }));
  for (const query of ['platform=Win32', 'platform=Linux', 'platform=Android', 'platform=iPhone', 'platform=MacIntel&ipad']) {
    await page.goto(home + '?' + query + '#invite=AB1234CD56');
    const start = page.getByRole('button', { name: 'Text START · Mac only' });
    await start.waitFor();
    assert.ok(await start.isDisabled());
    await page.locator('#wishText').fill('a train');
    assert.equal(await page.locator('#manualWish').innerText(), 'a train #AB1234CD56');
    assert.ok(await page.locator('#copyWish').isEnabled());
    assert.equal(await page.locator('#textStart[href], #santaInvite[href], #textWish[href]').count(), 0);
  }
  await page.goto(home + '?platform=Win32');
  await page.locator('#wishButton').click();
  assert.match(await page.innerText('#wishAnswer'), /Ask Santa.*No phone/);
  assert.ok(await page.locator('#wishText').isVisible());
  await page.unroute('**/src/terminal/main.js*');
  await page.goto(home);
  assert.equal(await page.locator('#textStart').getAttribute('href'), 'sms:+12025550123&body=START');
  await page.locator('#loading').waitFor({ state: 'detached' });
  for (const width of [320, 390, 521, 561, 811, 1366]) {
    await page.setViewportSize({ width, height: 844 });
    const nav = await page.locator('nav').boundingBox();
    assert.ok(nav.x >= 0 && nav.x + nav.width <= width, 'Navigation fits ' + width);
    const controls = await page.locator('nav > :visible').evaluateAll(items =>
      items.map(item => item.getBoundingClientRect().toJSON()));
    assert.ok(controls.every(r => r.left >= 0 && r.right <= width), 'Controls fit ' + width);
    if (width <= 450) {
      assert.equal(controls[0].top, controls[3].top, 'Santa stays with the camera controls');
      assert.ok(controls[4].top === controls[3].top, 'Lab stays with the camera controls');
      assert.ok(controls[5].top >= controls[4].bottom, 'Wish actions sit below the cameras');
      assert.ok(nav.y + nav.height <= (await page.locator('#pick').boundingBox()).y);
    }
    await page.click('#world');
    await page.click('#labView');
    assert.equal(await page.locator('nav .on').innerText(), 'R&D Lab');
    assert.equal(await page.locator('#pick option:checked').innerText(), 'Elf R&D Lab');
    await page.click('#santa');
    assert.equal(await page.locator('nav .on').innerText(), 'Santa');
    const bubble = page.locator('#santaInvite');
    await bubble.waitFor();
    assert.equal(await bubble.getAttribute('href'), 'sms:+12025550123&body=START');
    assert.match(await bubble.innerText(), /202\) 555-0123/);
    const box = await bubble.boundingBox();
    assert.ok(box.y >= nav.y + nav.height && box.x >= 0 && box.x + box.width <= width);
    if (width === 390 || width === 1366) await page.screenshot({path:'test-results/santa-'+width+'.png'});
    assert.equal(await page.locator('#pick option:checked').innerText(), 'Santa Claus');
    await page.click('#shop');
    assert.ok(await bubble.isHidden());
    assert.equal(await page.locator('nav .on').innerText(), 'Workshop');
    await page.click('#yard');
  }
  await page.setViewportSize({ width: 900, height: 640 });
  const event = randomUUID();
  const body = JSON.stringify({
    event_type: 'message.received',
    event_id: event,
    data: {
      direction: 'inbound',
      chat: { owner_handle: { handle: process.env.LINQ_PHONE_NUMBER } },
      parts: [{ type: 'text', value: 'Private test. I want an iPhone' }],
    },
  });
  const date = new Date();
  const signature = new Webhook(process.env.LINQ_WEBHOOK_SECRET).sign(event, date, body);
  const request = new Request(home + 'api/linq', {
    method: 'POST',
    body,
    headers: {
      'webhook-id': event,
      'webhook-timestamp': String(Math.floor(date.getTime() / 1000)),
      'webhook-signature': signature,
    },
  });
  assert.equal((await POST(request.clone())).status, 200);
  const code = (await (await GET()).json()).pulse.id.slice(0, 6).toUpperCase();
  await page.getByText('Checking his phone').waitFor({ timeout: 15000 });

  assert.equal((await POST(request)).status, 204);
  assert.ok(!(await page.locator('body').innerText()).includes('Private test'));
  await page.waitForFunction(() => document.getElementById('message').hidden, null, {
    timeout: 20000,
  });
  assert.equal(await page.locator('#pick').inputValue(), '');
  assert.ok(await page.locator('#yard.on').count());
  assert.equal(await page.locator('#wishProduct').innerText(), 'iPine Pro Max');
  assert.match(await page.locator('#wishAnswer').innerText(), /Three cameras/);
  assert.equal(await page.locator('#wishTickets option').count(), 2);
  const observed = await page.evaluate(() => window.observation);
  assert.ok(observed.end > observed.start);
  assert.equal(observed.focus, 'santa');
  assert.equal(observed.raised, true);
  await writeFile('test-results/phone.png', Buffer.from(observed.image.split(',')[1], 'base64'));
  const gifts = await page.evaluate(() => window.verifyWishes());
  assert.deepEqual(
    gifts.map((g) => g.kind),
    [4, 5, 6, 7, 8, 9, 10, 0, 1, 2, 3],
  );
  assert.ok(gifts.every((g) => g.weighed && g.stage === 2));
  assert.equal(gifts[0].toy, 'iPine Pro Max');
  assert.equal(gifts[0].name, 'Wish ' + code);
  assert.equal(gifts[1].toy, 'PlayStationary 5');
  await page.locator('#wishTickets').selectOption('1');
  await page.locator('#wishWatch').click();
  assert.match(await page.locator('#giftRows').innerText(), /iPine Pro Max/);
  await page.locator('#wishButton').click();
  await page.locator('#tryStart').click();
  await page.locator('#wishAnswer').filter({ hasText: 'What do you want' }).waitFor();
  await page.locator('#wishText').fill('PS5');
  await page.locator('#wishText').press('Enter');
  await page.locator('#wishAnswer').filter({ hasText: 'PlayStationary 5' }).waitFor();
  assert.deepEqual(trials, ['START', 'PS5']);
  await page.fill('#wishText','purple dragon');
  await page.press('#wishText','Enter');
  await page.locator('#wishProduct').filter({hasText:'Purple Dragon'}).waitFor();
  assert.match(await page.innerText('#planStats'), /6 parts .* g/);
  await page.screenshot({path:'test-results/dragon.png'});
  // The simulator is paused after verifyWishes. Advance only the preview clock.
  const initial = await page.evaluate(() => window.inspectLab(0));
  await page.click('#wishLab');
  assert.equal(await page.locator('#pick option:checked').innerText(), 'Elf R&D Lab');
  for (const [seconds, stage] of [[0,'Reading the wish'], [3,'Sketching the parts'],
    [3,'Testing the fit'], [4,'Blueprint ready']]) {
    const snapshot = await page.evaluate(dt => window.inspectLab(dt), seconds);
    assert.deepEqual(snapshot, { ...initial, stage });
  }
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  await page.screenshot({path:'test-results/research.png'});
  await page.click('#wishButton');
  await page.click('#labView');
  assert.equal(await page.locator('#labView').getAttribute('aria-pressed'), 'true');
  assert.ok(await page.locator('#wishCard').isHidden());
  assert.deepEqual(await page.evaluate(() => window.inspectLab(0)), initial);
  assert.equal(trials.at(-1), 'purple dragon');
  const next = randomUUID(), now = new Date();
  const incoming = body.replace(event,next).replace('Private test. I want an iPhone','Maya: golden castle');
  const signed = new Webhook(process.env.LINQ_WEBHOOK_SECRET).sign(next,now,incoming);
  assert.equal((await POST(new Request(home+'api/linq',{method:'POST',body:incoming,headers:{
    'webhook-id':next,'webhook-timestamp':String(Math.floor(now.getTime()/1000)),'webhook-signature':signed,
  }}))).status,200);
  await page.locator('#wishProduct').filter({hasText:'Gold Castle'}).waitFor();
  await page.click('#wishLab');
  const castle = await page.evaluate(() => window.inspectLab(10));
  assert.equal(castle.orders.length, initial.orders.length+1);
  assert.equal(castle.stage, 'Blueprint ready');
  await page.click('#wishButton');
  await page.fill('#wishText','vaccum pump');
  await page.press('#wishText','Enter');
  await page.locator('#wishProduct').filter({hasText:'Vacuum Pump'}).waitFor();
  await page.click('#blueprint summary');
  const file = await page.getAttribute('#exportPlan','href');
  const plan = JSON.parse(decodeURIComponent(file.split(',')[1]));
  assert.equal(plan.parts.length,6);
  assert.equal(plan.parts[2].mount.parent,1);
  assert.equal(plan.parts[4].mount.parent,3);
  assert.ok(plan.parts.every(p=>p.grams>0 && p.sizeMm.every(d=>d>0)));
  await page.click('#wishLab');
  await page.evaluate(() => window.inspectLab(10));
  await page.click('#wishButton');
  await page.fill('#wishText','a silver vacuum pump');
  await page.press('#wishText','Enter');
  await page.locator('#planStats').filter({hasText:'5 parts'}).waitFor();
  await page.click('#blueprint summary');
  const layout = JSON.parse(decodeURIComponent((await page.getAttribute('#exportPlan','href')).split(',')[1]));
  assert.equal(layout.parts[4].mount.parent,2);
  assert.equal(layout.parts[1].shape,'drum');
  await page.click('#wishLab');
  await page.evaluate(() => window.inspectLab(10));
  await page.click('#wishButton');
  assert.deepEqual(await page.evaluate(()=>window.verifyWishes(true)),
    [['Purple Dragon',2,true],['Gold Castle',2,true],['Vacuum Pump',2,true],['Vacuum Pump',2,true]]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(home + '#invite=AB1234CD56');
  await page.locator('#invitation').waitFor();
  assert.equal(await page.getAttribute('#textStart', 'href'), 'sms:+12025550123&body=START%20%23AB1234CD56');
  await page.locator('#nickname').fill('Maya');
  await page.locator('#wishText').fill('a train');
  assert.equal(decodeURIComponent(await page.locator('#textWish').getAttribute('href')),
    'sms:+12025550123&body=Maya: a train #AB1234CD56');
  await page.screenshot({ path: 'test-results/invitation.png' });
  await page.locator('#wishText').press('Enter');
  await page.locator('#wishAnswer').filter({ hasText: 'Maya!' }).waitFor();
  assert.equal(trials.at(-1), 'a train');
  assert.equal(await page.locator('#manualWish').innerText(), 'Maya: a train #AB1234CD56');
  await page.route('**/api/badges?*', route => route.fulfill({ json: { count: 3 } }));
  await page.goto(home + '#elves=' + 'a'.repeat(24));
  await page.locator('.elfGrid').waitFor();
  assert.equal(await page.locator('.elfGrid button:enabled').count(), 3);
  await page.getByRole('button', { name: 'Peppermint Scout' }).click();
  assert.equal(await page.locator('#elfAlbum strong').innerText(), 'Peppermint Scout');
  await page.screenshot({ path: 'test-results/album.png' });
  await page.locator('#turns li').filter({ hasText: 'smartphone' }).waitFor();
  await page.locator('#turns li').filter({ hasText: 'Gold Castle' }).waitFor();
  assert.equal(await page.locator('#turns li').count(), 2);
  await page.locator('#classics button').filter({hasText:'PS5'}).click();
  await page.locator('#wishProduct').filter({hasText:'PlayStationary 5'}).waitFor();
  assert.match(await page.innerText('#wishAnswer'), /pause screen/i);
  assert.equal(await page.getAttribute('#santaInvite','href'), 'sms:+12025550123&body=START');
  assert.deepEqual(errors, []);
  console.log('Signed wish reached the manifest. 11 standard and 4 custom recipes weighed and loaded.');
} finally {
  await browser?.close();
  await server.close();
}
