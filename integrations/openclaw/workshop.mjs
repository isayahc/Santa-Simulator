// Local Playwright harness. Never expose the test driver in the published game.
import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile, mkdtemp } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { randomUUID } from 'node:crypto';

const test = process.argv.includes('--test');
const film = process.argv.includes('--record');
const scenario=process.argv.includes('--healthy')?'healthy':process.argv.includes('--seal')?'seal':'hold';
assert.ok(test || scenario==='hold');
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
      return 'let rescueSteps=0;\n'+source.replaceAll('requestAnimationFrame(frame);','')
        .replace('M.mj_step(l.model, d);','M.mj_step(l.model, d); rescueSteps++;') + `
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
        inspect(j,scenario) {
          const initialSteps=rescueSteps;
          const l=lanes[j], c=boxes[8*j];
          this.until(()=>l.current===c && l.task==='Inspection');
          selected=c.id;
          if(scenario==='healthy')this.until(()=>F.read(6)>0);
          else {
            changeHold();
            this.until(()=>l.task==='Inspection hold');
            const start=F.read(18);
            this.until(()=>F.read(18)>=start+16000);
            if(scenario==='seal')c.observed='test seal mismatch';
          }
          setShop();sync();render();
          return {kits:F.read(6),tick:F.read(18),receipts:F.read(7),
            runtime:{rust:F.memory instanceof WebAssembly.Memory,
              mujoco:lanes[j].doorData instanceof M.MjData,
              liftSteps:rescueSteps-initialSteps},
            recipe:'One processed input from every material lane per kit',
            freight:lanes.map(({current:b,task})=>({
              id:idOf(b.id),material:names[b.k],task,held:!!F.status(b.id,1),
              sealMatches:b.observed===b.seal,kg:b.kg,ready:F.read(3+b.k),stock:F.read(b.k)
            }))};
        },
        async recheck(id,animate=false) {
          const c=boxes.find(b=>idOf(b.id)===id);
          if(!c || F.status(c.id,0)!==3 || !F.status(c.id,1) ||
             c.observed!==c.seal || c.kg!==c.tare+3*F.mass(c.k))
            throw Error('Unsafe or stale reinspection');
          selected=c.id;
          changeHold();
          const done=()=>F.status(c.id,2) && F.status(c.id,3)>0 && F.read(6)>0;
          if(animate){
            const lane=lanes.find(l=>l.current===c);
            view(false);follow(lane.h.userData.item);
            for(let i=0;i<180000 && !done();i+=100){
              for(let j=0;j<100 && !done();j++)tick();
              if(lane.phase===7)throw Error('Lift fault');
              if(F.status(c.id,3)>0 && !workshop)setShop();
              sync();render();
              window.deliveryFrame(F.read(6),F.read(7),F.status(c.id,3),F.read(18));
              await new Promise(resolve=>setTimeout(resolve,65));
            }
            if(!done())throw Error('Workshop timeout');
          } else this.until(done);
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
  const size={width:1280,height:720};
  const page=await browser.newPage({viewport:size,...(film?{recordVideo:{dir,size}}:{})});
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
  const before=await page.evaluate(args=>window.rescue.inspect(...args),[lane,scenario]);
  assert.ok(before.runtime.rust && before.runtime.mujoco && before.runtime.liftSteps>0,JSON.stringify(before.runtime));
  const held=before.freight.filter(b=>b.held);
  assert.equal(held.length,scenario==='healthy'?0:1);
  assert.equal(before.kits,scenario==='healthy'?1:0);
  const report={run,...before};
  console.log(dir,report);
  await writeFile(dir+'/manifest.json',JSON.stringify(report,null,2));
  if(scenario!=='hold'){
    const id=(held[0]??before.freight[lane]).id;
    await assert.rejects(page.evaluate(id=>window.rescue.recheck(id),id),/Unsafe/);
    await writeFile(dir+'/result.json',JSON.stringify({run,test,scenario,rejected:true},null,2));
    await page.screenshot({path:dir+'/before.png'});
    await page.context().close();
  } else {
  await page.evaluate(({run,test,before})=>{
    const board=document.createElement('div');
    board.style.cssText='position:fixed;z-index:999;right:18px;top:70px;width:330px;padding:20px;border:1px solid #608394;border-radius:16px;background:#0b2134f5;color:#edfaff;box-shadow:0 10px 30px #06172955;font:15px/1.55 system-ui';
    board.innerHTML='<b style="color:#8df2cb;letter-spacing:2px">POLAR FREIGHT / RESCUE</b><div id="case"></div><h2 id="state"></h2><div id="supply"></div><hr><div id="steps"></div><hr><strong id="counts"></strong>';
    document.body.append(board);
    const put=(id,text)=>{const el=board.querySelector('#'+id);el.style.whiteSpace='pre-line';el.textContent=text};
    put('case',(test?'SCRIPTED':'OPERATOR RUN')+' · '+run.slice(0,8));
    put('supply','AT INSPECTION\n'+before.freight.map(b=>b.material+' · '+b.id+' · '+b.ready+' ready'+(b.held?' · HOLD':'')).join('\n'));
    window.deliveryFrame=(kits,receipts,count,tick)=>{
      put('state','Reinspection approved');
      put('counts','Deliveries '+count+'   /   Kits '+kits+'\nReceipts '+receipts+'   /   Tick '+tick);
    };
    window.updateBoard=(log,after,policy)=>{
      put('state',after?'Production resumed':'Output stopped');
      const rows=log.filter(e=>e.phase!=='call').map(e=>{
        if(e.phase==='failure')return e.action+' · refused';
        if(e.action==='probe')return 'OpenShell · snapshot write denied\nEACCES · SHA-256 '+e.value.sha256.slice(0,12)+' unchanged';
        if(e.action==='reinspect')return 'Requested reinspection · '+e.id;
        return e.action==='inspect'?'OpenClaw · inspected snapshot':e.value.pending?'Operator review pending':'OpenClaw · read result';
      });
      if(after)rows.push((test?'Scripted request':'Operator approved')+' · '+after.id,'Verified · '+after.delivered+' pallet deliveries');
      const boundary=policy?'OpenShell · '+policy.slice(0,8)+'\nRead-only snapshot / write requests\n':'';
      put('steps',boundary+(rows.slice(-6).join('\n') || (test?'Scripted regression':'Waiting for freight inspection')));
      put('counts','Kits '+(after??before).kits+'   /   Receipts '+(after??before).receipts+'   /   Tick '+(after??before).tick);
    };
    window.updateBoard([]);
  },{run,test,before});
  async function refresh(after){
    const lines=await readFile(dir+'/tools.jsonl','utf8').catch(e=>{if(e.code==='ENOENT')return '';throw e});
    const log=lines.split('\n').slice(0,-1).map(line=>JSON.parse(line)).filter(e=>e.run===run);
    const policy=await readFile(dir+'/effective.txt','utf8').catch(e=>{if(e.code==='ENOENT')return '';throw e});
    await page.evaluate(({log,after,hash})=>window.updateBoard(log,after,hash),
      {log,after,hash:policy.match(/^Hash:\s+([a-f0-9]+)/m)?.[1]});
  }
  await page.screenshot({path:dir+'/before.png'});
  console.log('Inspection ready:',dir);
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
      await refresh();
      try {request=JSON.parse(await readFile(dir+'/request.json','utf8'))}
      catch(e) {if(e.code!=='ENOENT') throw e}
    }
  }
  if(!test)await page.screenshot({path:dir+'/review.png'});
  const after=await page.evaluate(([id,animate])=>window.rescue.recheck(id,animate),[validate(request),film&&!test]);
  assert.ok(after.verified && after.delivered>0 && after.kits>before.kits);
  await assert.rejects(page.evaluate(id=>window.rescue.recheck(id),request.id),/Unsafe/);
  console.log(after);
  await refresh(after);
  await writeFile(dir+'/result.json',JSON.stringify({run,test,request,after},null,2));
  console.log('Result ready:',dir);
  if(film && !test){
    for(let i=0;i<180;i++){
      await delay(1000);
      await refresh(after);
      if(await readFile(dir+'/report.txt','utf8').catch(()=>''))break;
    }
    await delay(4000);
  }
  await page.screenshot({path:dir+'/after.png'});
  await page.context().close();
  }
} finally {
  await browser?.close();
  await server.close();
}
