import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { initialState, applyAction, count } from '../src/game.ts';
import { STORAGE_KEY } from '../src/persistence.ts';
import { CAPACITY, MISSION } from '../src/scenario.ts';

const port=process.env.SANTA_TEST_PORT??'4181';
const proc=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',port,'--strictPort'],{stdio:'inherit'});
const base='http://127.0.0.1:'+port;
let browser:Awaited<ReturnType<typeof chromium.launch>>|undefined;
try{
  for(let i=0;i<60;i++){if(await fetch(base).then(r=>r.ok).catch(()=>false))break;await new Promise(r=>setTimeout(r,300));}
  // The npm-pinned Linux headless shell avoids Playwright CDN/apt failures in CI.
  // Other platforms retain the normal Playwright browser installation or explicit executable.
  const bundled=process.env.SANTA_BUNDLED_CHROMIUM==='1'?(await import('@sparticuz/chromium')).default:undefined;
  const executablePath=process.env.CHROMIUM_EXECUTABLE_PATH || (bundled?await bundled.executablePath():undefined);
  browser=await chromium.launch({headless:true,executablePath,args:[...(bundled?.args??[]),'--no-sandbox','--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  // Default idle mode: no mission-action clicks, then check the guided and detailed playthroughs.
  const demo=await browser.newPage({viewport:{width:1360,height:1050}});
  // Fail even on an accidental main-thread WASM fallback. Workers have their own globals.
  await demo.addInitScript(()=>{
    Object.defineProperty(window,'WebAssembly',{value:undefined});
  });
  const demoErrors:string[]=[];demo.on('pageerror',error=>demoErrors.push(error.message));
  const query=process.env.SANTA_FORMA_MODE==='1'?'?layout=forma':'';
  await demo.goto(base+'/'+query);await demo.locator('#viewport canvas').waitFor({state:'visible',timeout:30000});
  await demo.locator('#idle-pause:enabled').waitFor();
  assert.equal(await demo.locator('#app').getAttribute('data-play-mode'),'idle');
  const revision=()=>demo.evaluate(key=>JSON.parse(localStorage.getItem(key)??'{"revision":0}').revision as number,STORAGE_KEY);
  await demo.waitForFunction(key=>JSON.parse(localStorage.getItem(key)??'{"revision":0}').revision>0,STORAGE_KEY);
  assert.equal(demo.workers().length,1);
  await demo.locator('#idle-pause').click();
  const pausedRevision=await revision();await demo.waitForTimeout(2100);assert.equal(await revision(),pausedRevision);
  await demo.locator('[data-idle-speed="4"]').click();
  await demo.reload();await demo.locator('#idle-pause:enabled').waitFor();
  assert.equal(await demo.locator('#idle-pause').innerText(),'Resume');
  assert.equal(await demo.locator('[data-idle-speed="4"]').getAttribute('aria-pressed'),'true');
  assert.equal(await revision(),pausedRevision);
  await mkdir('test-results',{recursive:true});await demo.screenshot({path:'test-results/santa-idle-paused.png',fullPage:true});
  await demo.locator('#idle-pause').click();
  const readState=()=>demo.evaluate(key=>JSON.parse(localStorage.getItem(key)!),STORAGE_KEY);
  // Slow down before the first dispatch. Later dispatches can legitimately have an idle maker.
  await demo.waitForFunction(key=>{
    const {maker,packer}=JSON.parse(localStorage.getItem(key)!).jobs;
    return maker&&packer&&!packer.transfer;
  },STORAGE_KEY);
  await demo.locator('[data-idle-speed="1"]').click();
  await demo.waitForFunction(key=>{
    const {maker,packer}=JSON.parse(localStorage.getItem(key)!).jobs;
    return maker&&packer?.transfer==='dispatch'&&document.querySelector('#viewport[data-carrying="dispatch"]')!==null;
  },STORAGE_KEY);
  assert.equal(await demo.locator('#camera-label').innerText(),'Workshop');
  const map=demo.locator('#mini-canvas');
  const names=['Receiving','Materials','Assembly','Packing','Finished goods','Dispatch'];
  assert.deepEqual(await demo.locator('#map-key li').allTextContents(),names);
  const originalMap=await map.evaluate(el=>(el as HTMLCanvasElement).toDataURL());
  const dispatch=await readState();
  await demo.waitForFunction(({key,minutes})=>JSON.parse(localStorage.getItem(key)!).minutes<minutes,
    {key:STORAGE_KEY,minutes:dispatch.minutes});
  const advanced=await readState();
  assert.notEqual(await map.evaluate(el=>(el as HTMLCanvasElement).toDataURL()),originalMap);
  await demo.locator('#map-toggle').click();assert.equal(await map.isVisible(),false);
  assert.equal(await demo.locator('#map-key').isVisible(),false);
  await demo.locator('#map-toggle').click();assert.equal(await map.isVisible(),true);
  assert.equal(await demo.locator('#map-key').isVisible(),true);
  assert.ok(advanced.minutes<dispatch.minutes);
  assert.equal(advanced.jobs.packer.id,dispatch.jobs.packer.id);
  assert.ok(advanced.jobs.packer.remaining<dispatch.jobs.packer.remaining);
  assert.notDeepEqual(advanced.jobs.maker,dispatch.jobs.maker);
  assert.equal(await demo.locator('#viewport[data-carrying=dispatch]').count(),1);
  // Real-speed overlap: Santa moves with keyboard and touch/button controls while
  // other jobs advance independently during the same dispatch.
  const originState=await readState();
  assert.equal(await demo.locator('[data-walk="south"]').isEnabled(),true);
  await demo.keyboard.down('s');
  await demo.locator('#viewport[data-walking]').waitFor();
  await demo.waitForFunction(({key,z})=>JSON.parse(localStorage.getItem(key)!).player[2]>=z+1.59,{key:STORAGE_KEY,z:originState.player[2]},{timeout:15000});
  await demo.waitForFunction(({key,m})=>JSON.parse(localStorage.getItem(key)!).minutes<m,{key:STORAGE_KEY,m:originState.minutes});
  await demo.keyboard.up('s');
  await demo.locator('#viewport[data-walking]').waitFor({state:'detached',timeout:15000});
  assert.equal(await demo.locator('#viewport[data-carrying=dispatch]').count(),1);
  const moved=await readState();assert.ok(moved.minutes<originState.minutes);assert.equal(moved.jobs.packer.id,originState.jobs.packer.id);
  // The onscreen walk pad also works during the carry, including Santa POV.
  await demo.locator('[data-camera="first"]').click();
  const padBox=await demo.locator('[data-walk="south"]').boundingBox();assert.ok(padBox);
  await demo.mouse.move(padBox.x+10,padBox.y+10);
  await demo.mouse.down();
  await demo.locator('#viewport[data-walking]').waitFor();
  assert.equal(await demo.locator('#viewport[data-carrying=dispatch]').count(),1);
  await demo.waitForTimeout(250);
  await demo.mouse.up();
  await demo.locator('#viewport[data-walking]').waitFor({state:'detached',timeout:15000});
  assert.ok((await readState()).player[2]<moved.player[2]);
  await demo.locator('[data-camera="workshop"]').click();
  await demo.locator('#idle-pause').click();
  assert.equal(await demo.locator('#viewport[data-carrying=dispatch]').count(),1);
  await demo.waitForTimeout(400);
  assert.equal(await demo.locator('#camera-label').innerText(),'Workshop');
  await demo.screenshot({path:'test-results/santa-idle-running.png',fullPage:true});
  const frozen=await readState();
  await demo.reload();await demo.locator('#idle-pause:enabled').waitFor();
  assert.deepEqual(await readState(),frozen);
  await demo.locator('[data-idle-speed="4"]').click();
  await demo.emulateMedia({reducedMotion:'reduce'});
  await demo.locator('#idle-pause').click();
  await demo.locator('#fullscreen-button').click();
  await demo.locator('#game-scene.is-fullscreen').waitFor();
  assert.equal(await demo.locator('#game-scene #idle-controls').isVisible(),true);
  await demo.locator('#viewport[data-transfers="2"]').waitFor({timeout:45000});
  assert.ok(count(await readState(),'sleigh')<CAPACITY);
  // Record actual worker sends, not queued deliveries after the UI recovers.
  const worker=demo.workers()[0];
  await worker.evaluate(()=>{
    const context=globalThis as unknown as {sent:number[];postMessage:(data:{tick?:unknown})=>void};
    context.sent=[];
    const send=context.postMessage.bind(context);
    context.postMessage=data=>{
      if(data.tick)context.sent.push(performance.timeOrigin+performance.now());
      send(data);
    };
  });
  const stall=await demo.evaluate(()=>{
    const start=performance.now();
    while(performance.now()-start<1800){/* intentionally block only the renderer */}
    return [performance.timeOrigin+start,performance.timeOrigin+performance.now()];
  });
  const sent=await worker.evaluate(()=>(globalThis as unknown as {sent:number[]}).sent);
  const during=sent.filter(t=>t>=stall[0]&&t<=stall[1]);
  assert.ok(during.length>=2,'Worker must advance while rendering is blocked');
  console.log('Worker ticks during a 1.8 second UI stall at 4x:',during.length);
  await demo.waitForFunction(()=>document.querySelector('#loaded')?.textContent?.trim()==='10 / 10',{},{timeout:130000});
  assert.match(await demo.locator('#demo-title').innerText(),/Sleigh loaded!/);
  await demo.locator('#fullscreen-button').click();
  await demo.waitForFunction(()=>!document.querySelector('#game-scene')!.classList.contains('is-fullscreen'));
  await demo.setViewportSize({width:390,height:844});
  assert.equal(await demo.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  await demo.screenshot({path:'test-results/santa-idle-mobile.png',fullPage:true});
  await demo.evaluate(()=>localStorage.clear());await demo.setViewportSize({width:1360,height:1050});
  // Walk during the final load from a saved position away from the sleigh.
  await demo.emulateMedia({reducedMotion:'no-preference'});
  let batch=initialState();
  while(count(batch,'warehouse')<CAPACITY)batch=applyAction(batch,{type:'shift'}).state;
  let remote=batch;
  for(let i=0;i<5;i++)remote=applyAction(remote,{type:'walk',direction:'south'}).state;
  const seed=async(snapshot:typeof batch)=>{
    await demo.evaluate(({key,value})=>{localStorage.clear();localStorage.setItem(key,JSON.stringify(value));},{key:STORAGE_KEY,value:snapshot});
    await demo.reload();await demo.locator('#idle-pause:enabled').waitFor();
  };
  await seed(remote);
  await demo.locator('[data-idle-speed="4"]').click();
  await demo.locator('#viewport[data-carrying="loading"]').waitFor();
  await demo.locator('#viewport[data-transfers="3"]').waitFor();
  const concurrent:ReturnType<typeof initialState>=await readState();
  assert.equal(new Set(Object.values(concurrent.jobs).map(j=>j!.id)).size,3);
  assert.deepEqual((await readState()).player,remote.player);
  assert.equal(count(await readState(),'sleigh'),0);
  assert.equal(await demo.locator('#viewport[data-journey]').count(),0);
  await demo.keyboard.down('s');
  await demo.locator('#viewport[data-carrying="loading"][data-walking]').waitFor();
  await demo.waitForTimeout(150);
  await demo.keyboard.up('s');
  assert.notDeepEqual((await readState()).player,remote.player);
  await demo.screenshot({path:'test-results/santa-independent-workshop.png',fullPage:true});
  await demo.emulateMedia({reducedMotion:'reduce'});
  await demo.locator('#viewport[data-carrying]').waitFor({state:'detached',timeout:70000});
  const finished=await readState();
  await demo.keyboard.press('w');
  assert.notDeepEqual((await readState()).player,finished.player);
  assert.equal(count(await readState(),'sleigh'),CAPACITY);
  await demo.evaluate(()=>localStorage.clear());
  await demo.goto(base+'/?mode=guided'+(query?'&layout=forma':''));
  await demo.locator('#viewport canvas').waitFor();
  await demo.locator('#demo-next:enabled').waitFor();
  assert.equal(await demo.locator('.workshop.manual-only').isVisible(),false);
  await demo.locator('[data-play-mode="detailed"]').click();assert.equal(await demo.locator('.workshop.manual-only').isVisible(),true);
  await demo.locator('[data-play-mode="demo"]').click();assert.equal(await demo.locator('#guided-task').isVisible(),true);
  await mkdir('test-results',{recursive:true});await demo.screenshot({path:'test-results/santa-guided-start.png',fullPage:true});
  // Native fullscreen retains the existing objective and all camera/interaction controls.
  const fullscreen=demo.locator('#fullscreen-button');
  await fullscreen.click();
  await demo.locator('#game-scene.is-fullscreen').waitFor();
  assert.equal(await fullscreen.getAttribute('aria-pressed'),'true');
  assert.equal(await demo.locator('#game-scene #guided-task').count(),1);
  await demo.waitForFunction(()=>{const rect=document.querySelector('#game-scene')!.getBoundingClientRect();const canvas=document.querySelector('#viewport canvas')!;return Math.abs(rect.width-innerWidth)<2&&Math.abs(rect.height-innerHeight)<2&&Math.abs(canvas.clientHeight-innerHeight)<2&&Math.abs(canvas.clientWidth-innerWidth)<2;});
  await demo.locator('[data-camera="first"]').click();
  assert.equal(await demo.locator('#crosshair').isVisible(),true);
  await demo.screenshot({path:'test-results/santa-fullscreen.png'});
  await demo.locator('[data-camera="third"]').click();
  const expected=['Prepare gifts','Load sleigh'];
  for(const [i,label] of expected.entries()){
    await demo.locator('#demo-next:enabled').waitFor({timeout:30000});
    assert.equal(await demo.locator('#demo-next').innerText(),label);
    await demo.locator('#demo-next').click();
    await demo.locator('#demo-next:enabled').waitFor({timeout:60000});
    if(i===0){
      // Execute the first guided task while fullscreen and exit without losing progress.
      await fullscreen.click();
      await demo.waitForFunction(()=>!document.querySelector('#game-scene')!.classList.contains('is-fullscreen'));
      assert.equal(await fullscreen.getAttribute('aria-pressed'),'false');
      assert.equal(await demo.locator('#game-scene #guided-task').count(),0);
      assert.equal(await demo.locator('#demo-next').innerText(),'Load sleigh');
      await demo.screenshot({path:'test-results/santa-guided-ready.png',fullPage:true});
      // Walking away is optional; the guided load action must recover without a manual return.
      for(let n=0;n<4;n++)await demo.locator('[data-walk="west"]').click();
    }
  }
  assert.match(await demo.locator('#demo-title').innerText(),/Sleigh loaded!/);
  assert.match(await demo.locator('#loaded').innerText(),/^10\s*\/ 10$/);
  await demo.setViewportSize({width:390,height:844});await demo.screenshot({path:'test-results/santa-guided-mobile.png',fullPage:true});
  assert.equal(await demo.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  // Mobile/embedded browsers without native fullscreen still get a viewport-sized view.
  await demo.evaluate(()=>Object.defineProperty(document,'fullscreenEnabled',{value:false,configurable:true}));
  await demo.keyboard.press('m');
  await demo.locator('#game-scene.is-fullscreen').waitFor();
  assert.equal(await demo.evaluate(()=>document.fullscreenElement),null);
  assert.equal(await demo.locator('#demo-next').isVisible(),true);
  assert.equal(await demo.evaluate(()=>{const r=document.querySelector('#game-scene')!.getBoundingClientRect();return Math.abs(r.width-innerWidth)<2&&Math.abs(r.height-innerHeight)<2;}),true);
  await demo.waitForFunction(()=>{const r=document.querySelector('#viewport canvas')!.getBoundingClientRect();
    return r.x===0&&r.y===0&&Math.abs(r.width-innerWidth)<2&&Math.abs(r.height-innerHeight)<2;});
  assert.equal(await map.isVisible(),true);
  assert.equal(await demo.locator('#map-key').isVisible(),true);
  await demo.screenshot({path:'test-results/santa-fullscreen-mobile.png'});
  await demo.keyboard.press('Escape');
  await demo.waitForFunction(()=>!document.querySelector('#game-scene')!.classList.contains('is-fullscreen'));
  await demo.evaluate(()=>delete (document as unknown as Record<string,unknown>).fullscreenEnabled);
  assert.deepEqual(demoErrors,[]);
  // Detailed automation resumes the very same concurrent snapshot.
  await demo.evaluate(({key,value})=>localStorage.setItem(key,JSON.stringify(value)),{key:STORAGE_KEY,value:concurrent});
  await demo.goto(base+'/?mode=detailed'+(query?'&layout=forma':''));
  await demo.locator('[data-command="auto"]:enabled').click();
  await demo.waitForFunction(({key,minutes})=>JSON.parse(localStorage.getItem(key)!).minutes<minutes,
    {key:STORAGE_KEY,minutes:concurrent.minutes});
  await demo.locator('[data-command="auto"]').click();
  assert.ok((await readState()).minutes<concurrent.minutes);
  // Reuse the page for the single-process Linux headless shell; clear the completed save first.
  await demo.evaluate(()=>localStorage.clear());
  const page=demo;await page.setViewportSize({width:1360,height:1050});
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base+'/?mode=detailed'+(process.env.SANTA_FORMA_MODE==='1'?'&layout=forma':''));
  await page.locator('#viewport canvas').waitFor({state:'visible',timeout:30000});
  await page.locator('[data-command="shift"]:enabled').waitFor();
  await mkdir('test-results',{recursive:true});
  await page.screenshot({path:'test-results/santa-start.png',fullPage:true});
  const click=async(command:'assign-elf'|'shift'|'load'|'export')=>{
    // An earlier priority reply can increment revision while the shift is still queued.
    // Only a committed batch spends mission time in this manual scenario.
    const cost=command==='shift'||command==='load'?MISSION[command]:0;
    const expected=cost?(await readState()).minutes-cost:undefined;
    await page.locator(`[data-command="${command}"]`).click();
    if(expected!==undefined)await page.waitForFunction(({key,expected})=>
      JSON.parse(localStorage.getItem(key)!).minutes===expected,{key:STORAGE_KEY,expected});
  };
  // First-person mode hides only the display avatar; walk up to an elf and assign a local priority.
  await page.locator('[data-camera="first"]').click();
  assert.equal(await page.locator('#crosshair').isVisible(),true);
  assert.equal(await page.locator('[data-camera="first"]').getAttribute('aria-pressed'),'true');
  await page.keyboard.press('e');
  assert.equal(await page.locator('#interaction-panel').isVisible(),false);
  const origin=await page.locator('#player-position').innerText();
  for(let i=0;i<5;i++)await page.keyboard.press('d');
  for(let i=0;i<3;i++)await page.keyboard.press('w');
  await page.locator('[data-command="talk"]').waitFor({state:'visible'});
  assert.match(await page.locator('[data-command="talk"]').innerText(),/Merry/);
  await page.keyboard.press('e');
  assert.match(await page.locator('#interaction-title').innerText(),/Merry/);
  await page.locator('#local-priority').selectOption('teddy');
  await click('assign-elf');
  await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)!).priorities.packer==='teddy',STORAGE_KEY);
  assert.equal(await page.locator('#priority-packer').inputValue(),'teddy');
  assert.match(await page.locator('#interaction-result').innerText(),/Priority assigned/);
  await page.locator('#viewport').screenshot({path:'test-results/santa-pov.png'});
  await page.locator('.viewport-wrap').screenshot({path:'test-results/santa-elf-interaction.png'});
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#interaction-panel').isVisible(),false);
  await page.locator('[data-camera="overview"]').click();
  const labels=page.locator('.workcell-labels text');
  await labels.first().waitFor();
  assert.deepEqual((await labels.allTextContents()).map(t=>t.replace(/\s+/g,' ')),names.map((n,i)=>`${i+1} ${n}`));
  const boxes=await page.locator('.workcell-labels rect').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().toJSON()));
  for(const [i,a] of boxes.entries()){
    assert.ok(a.width>0&&a.height>0);
    for(const b of boxes.slice(i+1))assert.ok(a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top);
  }
  for(let i=0;i<3;i++)await page.keyboard.press('d');
  for(let i=0;i<5;i++)await page.keyboard.press('s');
  assert.equal(await page.locator('#player-position').innerText(),origin);
  await page.locator('[data-camera="first"]').click();
  assert.equal(await labels.first().isVisible(),false);
  const look=page.locator('#look-surface'),box=await look.boundingBox();
  assert.ok(box);
  const originalImage=await page.locator('#viewport canvas').screenshot();
  await page.mouse.move(box.x+box.width*.5,box.y+box.height*.5);
  await page.mouse.down();await page.mouse.move(box.x+box.width*.5+140,box.y+box.height*.5-25,{steps:6});await page.mouse.up();
  await page.waitForTimeout(100);
  const rotatedImage=await page.locator('#viewport canvas').screenshot();
  assert.notDeepEqual(rotatedImage,originalImage);
  await page.locator('[data-camera="third"]').click();
  assert.equal(await page.locator('#crosshair').isVisible(),false);
  await page.locator('[data-camera="overview"]').click();
  assert.equal(await page.locator('#look-surface').isVisible(),false);
  assert.equal(await page.locator('[data-camera="overview"]').getAttribute('aria-pressed'),'true');
  await page.locator('#priority-receiver').selectOption('soft');
  await page.locator('#priority-maker').selectOption('teddy');
  await click('shift');
  assert.match(await page.locator('#job-maker').innerText(),/Juniper/);
  const before=await page.locator('#player-position').innerText();
  await page.locator('[data-walk="south"]').click();
  assert.notEqual(await page.locator('#player-position').innerText(),before);
  await page.keyboard.press('ArrowUp');
  assert.equal(await page.locator('#player-position').innerText(),before);
  assert.equal(await page.locator('#order-list tr').count(),10);
  assert.match(await page.locator('#order-list').innerText(),/Milo Winterberry/s);
  for(let i=0;i<9;i++)await click('shift');
  await page.screenshot({path:'test-results/santa-hub.png',fullPage:true});
  await page.locator('[data-walk="north"]').click();
  await page.keyboard.press('f');
  assert.equal(await page.locator('#interaction-title').innerText(),'Gift label');
  assert.ok(await page.locator('#gift-recipient').innerText());
  await page.keyboard.press('Escape');
  await page.locator('[data-walk="south"]').click();
  await click('load');
  assert.match(await page.locator('#loaded').innerText(),/^10\s*\/ 10$/);
  await page.reload();
  await page.locator('#viewport canvas').waitFor({state:'visible'});
  assert.match(await page.locator('#loaded').innerText(),/^10\s*\/ 10$/);
  assert.match(await page.locator('#loaded').innerText(),/^10\s*\/ 10$/);
  assert.match(await page.locator('#message').innerText(),/Merry Christmas/);
  assert.equal(await page.locator('[data-command="load"]').isDisabled(),true);
  await page.screenshot({path:'test-results/santa-complete.png',fullPage:true});
  const downloadPromise=page.waitForEvent('download');
  await click('export');const download=await downloadPromise;assert.match(download.suggestedFilename(),/\.oi\.json$/);
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:'test-results/santa-mobile.png',fullPage:true});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  // Use Chromium touch input so a long press exercises native selection and pointer capture.
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true});
  await page.locator('[data-camera="workshop"]').click();
  const down=page.locator('[data-walk="south"]');
  await down.scrollIntoViewIfNeeded();
  const boxPad=await down.boundingBox();assert.ok(boxPad);
  const point={x:boxPad.x+boxPad.width/2,y:boxPad.y+boxPad.height/2};
  const touch=(type:'touchStart'|'touchEnd'|'touchCancel'|'touchMove')=>
    cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchStart'?[point]:type==='touchMove'?[{...point,x:point.x-110}]:[]});
  assert.equal(await down.evaluate(el=>getComputedStyle(el).userSelect),'none');
  assert.equal(await down.evaluate(el=>el.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}))),false);
  const startRevision=await revision();
  await touch('touchStart');await touch('touchEnd');
  assert.equal(await revision(),startRevision+1);
  await touch('touchStart');await touch('touchCancel');
  await page.waitForTimeout(1450);
  assert.equal(await revision(),startRevision+2);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await touch('touchStart');
  await page.waitForFunction(({key,rev})=>JSON.parse(localStorage.getItem(key)!).revision>=rev,
    {key:STORAGE_KEY,rev:startRevision+4},{timeout:15000});
  assert.equal(await page.evaluate(()=>window.getSelection()?.toString()),'');
  await touch('touchMove');await touch('touchEnd');
  const released=await revision();
  await page.locator('#viewport[data-walking]').waitFor({state:'detached'});
  await page.waitForTimeout(250);
  assert.equal(await revision(),released);
  assert.deepEqual(errors,[]);
  console.log('Browser smoke: independent loading away from Santa, walking during loading, simultaneous normal-speed walking and elf carrying, autonomous idle mission, pause/resume, speed, persistent settings, two-click guided demo, native and fallback fullscreen, detailed mode, WebGL viewport, four camera modes, drag look, proximity elf assignment and gift label, keyboard and button walking, gift orders, full mission, reload, scene export, mobile layout passed.');
}finally{await browser?.close();proc.kill();}
