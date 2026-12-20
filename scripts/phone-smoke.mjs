import { chromium } from 'playwright';
import { createServer } from 'vite';
import { randomBytes, randomUUID } from 'node:crypto';
import { Webhook } from 'standardwebhooks';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

process.env.LINQ_WEBHOOK_SECRET = 'whsec_' + randomBytes(32).toString('base64');
process.env.LINQ_PHONE_NUMBER = '+12025550123';
delete process.env.LINQ_AUTO_REPLY;
delete process.env.LINQ_API_KEY;
const { GET, POST } = await import('../api/linq.js');
// Read the actual rig immediately after a frame, before WebGL discards the buffer.
const server = await createServer({
  server: {host: '127.0.0.1', port: 4207, hmr: false},
  plugins: [{
    name: 'observe-santa',
    transform(source, id) {
      if (!id.endsWith('/src/terminal/main.js')) return;
      return source.replace('  sampleFrame(now);', `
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
        sampleFrame(now);`);
    },
  }],
});
await server.listen();
const home = server.resolvedUrls.local[0];
const bundled = process.env.SANTA_BUNDLED_CHROMIUM === '1' ? (await import('@sparticuz/chromium')).default : null;
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || await bundled?.executablePath(),
    args: [...(bundled?.args ?? []), '--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 900, height: 640 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await mkdir('test-results', { recursive: true });
  await page.route('**/api/linq', async route => {
    const response = await GET();
    await route.fulfill({json: await response.json()});
  });
  await page.goto(home);
  await page.locator('#loading').waitFor({state:'detached'});
  const event = randomUUID();
  const body = JSON.stringify({ event_type: 'message.received', event_id: event,
    data: { direction: 'inbound', chat: {owner_handle: {handle: process.env.LINQ_PHONE_NUMBER}},
      parts: [{type: 'text', value: 'Private test'}] } });
  const date = new Date();
  const signature = new Webhook(process.env.LINQ_WEBHOOK_SECRET).sign(event, date, body);
  const request = new Request(home + 'api/linq', {method:'POST',body,headers:{
    'webhook-id':event,'webhook-timestamp':String(Math.floor(date.getTime()/1000)),'webhook-signature':signature,
  }});
  assert.equal((await POST(request.clone())).status, 200);
  await page.getByText('Checking his phone').waitFor({timeout:15000});

  assert.equal((await POST(request)).status, 204);
  assert.ok(!(await page.locator('body').innerText()).includes('Private test'));
  await page.locator('#message').waitFor({state:'hidden',timeout:14000});
  assert.equal(await page.locator('#pick').inputValue(), '');
  assert.ok(await page.locator('#yard.on').count());
  const observed = await page.evaluate(() => window.observation);
  assert.ok(observed.end > observed.start);
  assert.equal(observed.focus, 'santa');
  assert.equal(observed.raised, true);
  await writeFile('test-results/phone.png', Buffer.from(observed.image.split(',')[1], 'base64'));
  assert.deepEqual(errors,[]);
  console.log('Signed text → Santa → restored overview. Workshop clock advanced.');
} finally {
  await browser?.close();
  await server.close();
}
