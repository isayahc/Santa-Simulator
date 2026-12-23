// Local Playwright harness. Never expose the test driver in the published game.
import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile, mkdtemp } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { randomUUID } from 'node:crypto';

const test = process.argv.includes('--test');
const lane = Number(process.env.LANE ?? 1);
assert.ok([0,1,2].includes(lane));
await mkdir('test-results', {recursive:true});
const dir = await mkdtemp('test-results/rescue-');
const run = randomUUID();
const server = await createServer({
  configFile:false, server:{host:'127.0.0.1',hmr:false},
  plugins:[{
    name:'rescue-local',
    transform(source,id) {
      if (!id.endsWith('/src/terminal/main.js')) return;
      return source.replaceAll('requestAnimationFrame(frame);','') + `
      window.rescue = {
        until(done) {
          paused=true;
          for(let i=0;i<180000 && !done();i++) {
            tick();
            if(lanes.some(l=>l.phase===7)) throw Error('Lift fault');
          }
          if(!done()) throw Error('Workshop timeout');
          sync();render();
        },
        inspect(j) {
          const l=lanes[j], c=boxes[8*j];
          this.until(()=>l.current===c && l.task==='Inspection');
          selected=c.id;
          changeHold();
          this.until(()=>l.task==='Inspection hold');
          const start=F.read(18);
          this.until(()=>F.read(18)>=start+16000);
          return {kits:F.read(6),tick:F.read(18),receipts:F.read(7),
            freight:lanes.map(({current:b,task})=>({
              id:idOf(b.id),material:names[b.k],task,held:!!F.status(b.id,1),
              sealMatches:b.observed===b.seal,kg:b.kg
            }))};
        },
        recheck(id) {
          const c=boxes.find(b=>idOf(b.id)===id);
          if(!c || F.status(c.id,0)!==3 || !F.status(c.id,1) ||
             c.observed!==c.seal || c.kg!==c.tare+3*F.mass(c.k))
            throw Error('Unsafe or stale reinspection');
          selected=c.id;
          changeHold();
          this.until(()=>F.status(c.id,2) && F.status(c.id,3)>0 && F.read(6)>0);
          return {id,verified:!!F.status(c.id,2),delivered:F.status(c.id,3),
            kits:F.read(6),tick:F.read(18),receipts:F.read(7),events:F.read(8)};
        }
      };`;
    }
  }]
});
let browser;
try {
  await server.listen();
  const bundled = process.env.SANTA_BUNDLED_CHROMIUM==='1'
    ? (await import('@sparticuz/chromium')).default : undefined;
  browser=await chromium.launch({
    executablePath:process.env.CHROMIUM_EXECUTABLE_PATH || await bundled?.executablePath(),
    args:[...(bundled?.args??[]),'--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']
  });
  const page=await browser.newPage({viewport:{width:960,height:640}});
  page.on('pageerror',e=>console.error(e));
  page.on('console',m=>{if(m.type()==='error') console.error(m.text())});
  const home=server.resolvedUrls.local[0];
  await page.route('**/*',route=>{
    const url=route.request().url();
    if(url.startsWith(home+'api/')) return route.fulfill({json:{ready:false}});
    return url.startsWith(home)?route.continue():route.abort();
  });
  page.on('requestfailed',r=>console.error(r.url().slice(0,100))); await page.goto(home);
  await page.waitForFunction(()=>window.rescue && !document.querySelector('#loading'),null,{timeout:180000,polling:300});
  const before=await page.evaluate(j=>window.rescue.inspect(j),lane);
  assert.equal(before.kits,0);
  const held=before.freight.filter(b=>b.held);
  assert.equal(held.length,1);
  const report={run,...before};
  console.log(dir,report);
  await writeFile(dir+'/manifest.json',JSON.stringify(report,null,2));
  await page.screenshot({path:dir+'/before.png'});
  function validate(request) {
    assert.deepEqual(request,{run,action:'reinspect',id:held[0].id});
    return request.id;
  }
  let request;
  if(test) {
    request={run,action:'reinspect',id:held[0].id};
    for(const bad of [{run:'stale'},{action:'add-stock'},{id:'PF9999'},{kits:1}])
      assert.throws(()=>validate({...request,...bad}));
    await assert.rejects(page.evaluate(()=>window.rescue.recheck('PF9999')),/Unsafe/);
  } else {
    console.log('Waiting up to 15 minutes for '+dir+'/request.json');
    for(let i=0;i<900 && !request;i++) {
      await delay(1000);
      try {request=JSON.parse(await readFile(dir+'/request.json','utf8'))}
      catch(e) {if(e.code!=='ENOENT') throw e}
    }
  }
  const after=await page.evaluate(id=>window.rescue.recheck(id),validate(request));
  assert.ok(after.verified && after.delivered>0 && after.kits>before.kits);
  await assert.rejects(page.evaluate(id=>window.rescue.recheck(id),request.id),/Unsafe/);
  console.log(after);
  await page.screenshot({path:dir+'/after.png'});
  await writeFile(dir+'/result.json',JSON.stringify({run,test,request,after},null,2));
} finally {
  await browser?.close();
  await server.close();
}
