import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';

// Inject a fixed-step driver only in this test server. The shipped app has no
// test clock, sensor overrides or special-case handling for the wool pallet.
const server = await createServer({
  server: { host: '127.0.0.1', port: 5197, hmr: false },
  plugins: [
    {
      name: 'terminal-test-driver',
      transform(source, id) {
        if (!id.endsWith('/src/terminal/main.js')) return;
        return (
          source +
          `
      window.dockTest = {
        lanes,C,stores,evidence,
        toggleHold() {
          selected = boxes.find(c => F.status(c.id, 1))?.id ?? boxes.at(-1).id;
          changeHold();
          sync();
        },
        advance(until,max=40000) {
          paused=true;
          for(let i=0;i<max&&!until(lanes[1],F);i++) {
            tick();
            if(lanes.some(l=>l.phase===7)) throw Error('Lift fault at '+elapsed);
          }
          if(!until(lanes[1],F)) throw Error('Timed out at '+elapsed);
          sync();render();
        },
        complete() {
          this.advance(()=>voyage===2,500000);
          return {received,returned,made,loaded};
        }
      }`
        );
      },
    },
  ],
});
let browser;
try {
  await server.listen();
  const bundled =
    process.env.SANTA_BUNDLED_CHROMIUM === '1'
      ? (await import('@sparticuz/chromium')).default
      : undefined;
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || (await bundled?.executablePath()),
    args: [
      ...(bundled?.args ?? []),
      '--no-sandbox',
      '--enable-webgl',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
    ],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
  const errors = [];
  await page.route('**/api/linq', route => route.fulfill({ json: { ready: false } }));
  page.on('pageerror', (error) => errors.push(error.message));
  await mkdir('test-results', { recursive: true });
  const home = server.resolvedUrls.local[0];
  await page.addInitScript(() => {
    if (!localStorage.getItem('polar.toys.v4')) localStorage.setItem('polar.toys.v4', '2024');
  });
  await page.goto(home);
  assert.equal(await page.locator('nav a:not(#textStart)').count(), 0);
  await page.locator('#loading').waitFor({ state: 'detached' });
  await page.locator('#pick').selectOption({ label: 'Jun · Lift 2' });
  const pickup = await page.evaluate(() => {
    const { advance, lanes } = window.dockTest;
    advance((l) => l.phase === 3);
    const l = lanes[1];
    return [
      l.shutter.visible,
      l.shutter.scale.y,
      l.current.shell.visible,
      l.current.leaves.filter((d) => d.wall.visible).length,
    ];
  });
  assert.deepEqual(pickup, [true, 1, false, 1]);
  await page.locator('#dispatch').click();
  assert.match(await page.locator('#delivery').innerText(), /Paused|hold/);
  await page.evaluate(() => window.dockTest.toggleHold());
  assert.match(await page.locator('#delivery').innerText(), /PF\d+ on hold/);
  await page.selectOption('#eventType', 'Inspection');
  assert.match(await page.locator('#events').innerText(), /Manual inspection hold/);
  await page.evaluate(() => window.dockTest.toggleHold());
  assert.doesNotMatch(await page.locator('#delivery').innerText(), /on hold/);
  await page.selectOption('#eventType', 'Freight');
  await page.selectOption('#routeElf', 'Pip');
  const freight = await page.locator('#events li').allTextContents();
  assert.ok(freight.length && freight.every(row => row.includes('Pip ·')));
  await page.selectOption('#eventType', 'Workshop');
  assert.match(await page.locator('#events').innerText(), /No matching/);
  await page.selectOption('#routeElf', '');
  await page.keyboard.press('Escape');
  await page.locator('#shift').waitFor({ state: 'hidden' });
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 820 });
    assert.ok(await page.locator('#stats').evaluate(el =>
      el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().left >= 0
    ), 'Footer overflow at ' + width);
  }
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.screenshot({ path: 'test-results/polar-pickup.png' });
  const haul = await page.evaluate(() => {
    const { advance, lanes, C } = window.dockTest;
    advance((l) => l.phase === 3 && l.slot === 1 && l.car.position.z < -3.15);
    const l = lanes[1];
    const forward = l.e.getWorldDirection(l.e.position.clone());
    return {
      near: C.near,
      z: forward.z,
      sideClearance: l.e.position.x - l.cargo.position.x,
      ramTop: l.rams.position.y + l.rams.scale.y,
      forkBottom: l.fork.position.y - 0.08,
      shutter: l.shutter.visible,
      force: Math.round(l.f),
      pad: Math.round(l.s),
    };
  });
  assert.ok(haul.near < 1 && haul.z < -0.99 && haul.sideClearance > 1);
  assert.ok(Math.abs(haul.ramTop - haul.forkBottom) < 1e-6);
  assert.equal(haul.shutter, false);
  assert.deepEqual([haul.force, haul.pad], [1815, 0]);
  assert.match(await page.locator('#detail').innerText(), /Hauling · pallet 2\/3/);
  await page.screenshot({ path: 'test-results/polar-haul.png' });
  const drop = await page.evaluate(() => {
    const { advance, lanes } = window.dockTest;
    advance((l) => l.phase === 4 && l.fork.position.y < 0.43);
    const l = lanes[1];
    return [Math.round(l.f), Math.round(l.s), l.shutter.visible];
  });
  assert.deepEqual(drop, [0, 1815, false]);
  await page.screenshot({ path: 'test-results/polar-set-down.png' });
  await page.locator('#pick').selectOption({ label: 'Textile shop' });
  assert.deepEqual(
    await page.evaluate(() => {
      const { advance, lanes, stores } = window.dockTest;
      const l = lanes[1],
        intake = stores[1].intake[0];
      advance((_, F) => F.read(20) === 1);
      const handoff = intake.visible && Math.abs(intake.position.z + 3.3) < 0.001;
      advance((_, F) => F.read(20) === 75);
      return [
        handoff,
        !l.shutter.visible,
        intake.position.z < -4.35 && intake.position.z > -4.6,
        l.current.shell.visible,
      ];
    }),
    [true, true, true, true],
  );
  await page.screenshot({ path: 'test-results/polar-intake.png' });
  const result = await page.evaluate((full) => {
    const test = window.dockTest;
    test.advance((l, F) => F.read(20) === 270);
    const closed = test.lanes[1].shutter.scale.y === 1;
    test.advance((l, F) => F.read(7) >= 9);
    const voyage = full ? test.complete() : null;
    return { closed, voyage, receipts: test.evidence };
  }, process.env.FULL_VOYAGE === '1');
  assert.ok(result.closed);
  assert.equal(result.receipts.length, result.voyage ? 72 : 9);
  assert.equal(new Set(result.receipts.map((r) => r.load)).size, result.receipts.length);
  assert.ok(result.receipts.every((r) => Math.abs(r.stand - r.kg * 9.81) < 1 && r.released < 3));
  if (result.voyage) assert.ok(result.voyage.returned === 24 && result.voyage.loaded > 0);
  await page.evaluate(() => window.dockTest.advance((_, F) => F.read(6) > 0, 150000));
  assert.equal(await page.locator('#toyGoal').evaluate(el => el.value), 2025);
  assert.match(await page.locator('#goalCount').innerText(), /Goal met/);
  if (!result.voyage) assert.ok(await page.locator('#victory').isVisible());
  await page.locator('#dispatch').click();
  assert.match(await page.locator('#events').innerText(), /Built/);
  await page.locator('#shift button').click();
  await page.locator('#world').click();
  await page.locator('#shop').click();
  await page.locator('#menu').click();
  await page.locator('#giftSearch').waitFor();
  await page.goto(home + 'terminal.html?from=bookmark#terminal');
  await page.waitForURL(home + '?from=bookmark#terminal');
  await page.locator('#yard').waitFor();
  assert.deepEqual(errors, []);
  console.log('Terminal passed', haul, drop, result.receipts.length, result.voyage);
} finally {
  await browser?.close();
  await server.close();
}
