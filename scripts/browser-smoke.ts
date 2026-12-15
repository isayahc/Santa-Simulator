import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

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
  const demoErrors:string[]=[];demo.on('pageerror',error=>demoErrors.push(error.message));
  const query=process.env.SANTA_FORMA_MODE==='1'?'?layout=forma':'';
  await demo.goto(base+'/'+query);await demo.locator('#viewport canvas').waitFor({state:'visible',timeout:30000});
  await demo.locator('#idle-pause:enabled').waitFor();
  assert.equal(await demo.locator('#app').getAttribute('data-play-mode'),'idle');
  const revision=()=>demo.evaluate(()=>JSON.parse(localStorage.getItem('santa-simulator:christmas-eve-2')??'{"revision":0}').revision as number);
  await demo.waitForFunction(()=>JSON.parse(localStorage.getItem('santa-simulator:christmas-eve-2')??'{"revision":0}').revision>0);
  await demo.locator('#idle-pause').click();
  const pausedRevision=await revision();await demo.waitForTimeout(2100);assert.equal(await revision(),pausedRevision);
  await demo.locator('[data-idle-speed="4"]').click();
  await demo.reload();await demo.locator('#idle-pause:enabled').waitFor();
  assert.equal(await demo.locator('#idle-pause').innerText(),'Resume');
  assert.equal(await demo.locator('[data-idle-speed="4"]').getAttribute('aria-pressed'),'true');
  assert.equal(await revision(),pausedRevision);
  await mkdir('test-results',{recursive:true});await demo.screenshot({path:'test-results/santa-idle-paused.png',fullPage:true});
  await demo.locator('#idle-pause').click();
  await demo.locator('#viewport[data-carrying="dispatch"]').waitFor({timeout:30000});
  await demo.screenshot({path:'test-results/santa-idle-running.png',fullPage:true});
  await demo.locator('#fullscreen-button').click();
  await demo.locator('#game-scene.is-fullscreen').waitFor();
  assert.equal(await demo.locator('#game-scene #idle-controls').isVisible(),true);
  await demo.waitForFunction(()=>document.querySelector('#delivered')?.textContent?.trim()==='10 / 10',{},{timeout:90000});
  assert.match(await demo.locator('#demo-title').innerText(),/Christmas is saved!/);
  await demo.locator('#fullscreen-button').click();
  await demo.waitForFunction(()=>!document.querySelector('#game-scene')!.classList.contains('is-fullscreen'));
  await demo.setViewportSize({width:390,height:844});
  assert.equal(await demo.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  await demo.screenshot({path:'test-results/santa-idle-mobile.png',fullPage:true});
  await demo.evaluate(()=>localStorage.clear());await demo.setViewportSize({width:1360,height:1050});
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
  await demo.waitForFunction(()=>{const rect=document.querySelector('#game-scene')!.getBoundingClientRect();const canvas=document.querySelector('#viewport canvas')!;return Math.abs(rect.width-innerWidth)<2&&Math.abs(rect.height-innerHeight)<2&&canvas.clientHeight>innerHeight*.65;});
  await demo.locator('[data-camera="first"]').click();
  assert.equal(await demo.locator('#crosshair').isVisible(),true);
  await demo.screenshot({path:'test-results/santa-fullscreen.png'});
  await demo.locator('[data-camera="third"]').click();
  const expected=['Prepare gifts','Load sleigh','Deliver 2 gifts','Deliver 2 gifts','Deliver 2 gifts','Return & reload','Deliver 2 gifts','Deliver 2 gifts'];
  for(const [i,label] of expected.entries()){
    await demo.locator('#demo-next:enabled').waitFor({timeout:30000});
    assert.equal(await demo.locator('#demo-next').innerText(),label);
    await demo.locator('#demo-next').click();
    if(i===0||i===1){
      const kind=i===0?'dispatch':'loading';
      await demo.locator('#viewport[data-carrying="'+kind+'"]').waitFor({timeout:30000});
      assert.equal(await demo.locator('#demo-next').isDisabled(),true);
      await demo.waitForTimeout(650);
      await demo.locator('.viewport-wrap').screenshot({path:'test-results/santa-carry-'+kind+'.png'});
    }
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
    if(i===3){await demo.reload();await demo.locator('#demo-next:enabled').waitFor({timeout:30000});assert.match(await demo.locator('#delivered').innerText(),/^4\s*\/ 10$/);}
  }
  assert.match(await demo.locator('#demo-title').innerText(),/Christmas is saved!/);
  assert.match(await demo.locator('#delivered').innerText(),/^10\s*\/ 10$/);
  await demo.setViewportSize({width:390,height:844});await demo.screenshot({path:'test-results/santa-guided-mobile.png',fullPage:true});
  assert.equal(await demo.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  // Mobile/embedded browsers without native fullscreen still get a viewport-sized view.
  await demo.evaluate(()=>Object.defineProperty(document,'fullscreenEnabled',{value:false,configurable:true}));
  await demo.keyboard.press('m');
  await demo.locator('#game-scene.is-fullscreen').waitFor();
  assert.equal(await demo.evaluate(()=>document.fullscreenElement),null);
  assert.equal(await demo.locator('#demo-next').isVisible(),true);
  assert.equal(await demo.evaluate(()=>{const r=document.querySelector('#game-scene')!.getBoundingClientRect();return Math.abs(r.width-innerWidth)<2&&Math.abs(r.height-innerHeight)<2;}),true);
  await demo.screenshot({path:'test-results/santa-fullscreen-mobile.png'});
  await demo.keyboard.press('Escape');
  await demo.waitForFunction(()=>!document.querySelector('#game-scene')!.classList.contains('is-fullscreen'));
  await demo.evaluate(()=>delete (document as unknown as Record<string,unknown>).fullscreenEnabled);
  assert.deepEqual(demoErrors,[]);
  // Reuse the page for the single-process Linux headless shell; clear the completed save first.
  await demo.evaluate(()=>localStorage.clear());
  const page=demo;await page.setViewportSize({width:1360,height:1050});
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base+'/?mode=detailed'+(process.env.SANTA_FORMA_MODE==='1'?'&layout=forma':''));
  await page.locator('#viewport canvas').waitFor({state:'visible',timeout:30000});
  await page.locator('[data-command="shift"]:enabled').waitFor();
  await mkdir('test-results',{recursive:true});
  await page.screenshot({path:'test-results/santa-start.png',fullPage:true});
  const click=async(command:string)=>page.locator(`[data-command="${command}"]`).click();
  const visit=async(id:string)=>{await page.locator(`[data-target="${id}"]`).click();await click('fly');await click('deliver');};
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
  await page.locator('#local-priority').selectOption('pine');
  await click('assign-elf');
  assert.equal(await page.locator('#priority-packer').inputValue(),'pine');
  assert.match(await page.locator('#interaction-result').innerText(),/Priority assigned/);
  await page.locator('#viewport').screenshot({path:'test-results/santa-pov.png'});
  await page.locator('.viewport-wrap').screenshot({path:'test-results/santa-elf-interaction.png'});
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#interaction-panel').isVisible(),false);
  await page.locator('[data-camera="overview"]').click();
  for(let i=0;i<3;i++)await page.keyboard.press('d');
  for(let i=0;i<5;i++)await page.keyboard.press('s');
  assert.equal(await page.locator('#player-position').innerText(),origin);
  await page.locator('[data-camera="first"]').click();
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
  assert.match(await page.locator('#order-list').innerText(),/Milo Winterberry.*fictional/s);
  for(let i=0;i<9;i++)await click('shift');
  await page.screenshot({path:'test-results/santa-hub.png',fullPage:true});
  await page.locator('[data-walk="north"]').click();
  await page.keyboard.press('f');
  assert.equal(await page.locator('#interaction-title').innerText(),'Gift label');
  assert.match(await page.locator('#gift-address').innerText(),/fictional/);
  assert.ok(await page.locator('#gift-recipient').innerText());
  await page.keyboard.press('Escape');
  await page.locator('[data-walk="south"]').click();
  await click('load');await visit('pine');await visit('frost');await visit('star');
  assert.match(await page.locator('#delivered').innerText(),/^6\s*\/ 10$/);
  await page.reload();
  await page.locator('#viewport canvas').waitFor({state:'visible'});
  assert.match(await page.locator('#delivered').innerText(),/^6\s*\/ 10$/);
  await page.locator('[data-target="workshop"]').click(); await click('fly');await click('load');
  await visit('holly');await visit('moon');
  assert.match(await page.locator('#delivered').innerText(),/^10\s*\/ 10$/);
  assert.match(await page.locator('#message').innerText(),/Merry Christmas/);
  assert.equal(await page.locator('[data-command="deliver"]').isDisabled(),true);
  await page.screenshot({path:'test-results/santa-complete.png',fullPage:true});
  const downloadPromise=page.waitForEvent('download');
  await click('export');const download=await downloadPromise;assert.match(download.suggestedFilename(),/\.oi\.json$/);
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:'test-results/santa-mobile.png',fullPage:true});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  assert.deepEqual(errors,[]);
  console.log('Browser smoke: autonomous idle mission, pause/resume, speed, persistent settings, eight-click guided demo, native and fallback fullscreen, detailed mode, WebGL viewport, three camera modes, drag look, proximity elf assignment and gift label, keyboard and button walking, addressed orders, full mission, reload, scene export, mobile layout passed.');
}finally{await browser?.close();proc.kill();}
