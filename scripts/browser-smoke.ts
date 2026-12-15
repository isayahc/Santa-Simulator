import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

const proc=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4181','--strictPort'],{stdio:'inherit'});
const base='http://127.0.0.1:4181';
let browser:Awaited<ReturnType<typeof chromium.launch>>|undefined;
try{
  for(let i=0;i<60;i++){if(await fetch(base).then(r=>r.ok).catch(()=>false))break;await new Promise(r=>setTimeout(r,300));}
  // The npm-pinned Linux headless shell avoids Playwright CDN/apt failures in CI.
  // Other platforms retain the normal Playwright browser installation or explicit executable.
  const bundled=process.env.SANTA_BUNDLED_CHROMIUM==='1'?(await import('@sparticuz/chromium')).default:undefined;
  const executablePath=process.env.CHROMIUM_EXECUTABLE_PATH || (bundled?await bundled.executablePath():undefined);
  browser=await chromium.launch({headless:true,executablePath,args:[...(bundled?.args??[]),'--no-sandbox','--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1360,height:1050}});
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base+(process.env.SANTA_FORMA_MODE==='1'?'/?layout=forma':''));
  await page.locator('#viewport canvas').waitFor({state:'visible',timeout:30000});
  await page.locator('[data-command="shift"]:enabled').waitFor();
  await mkdir('test-results',{recursive:true});
  await page.screenshot({path:'test-results/santa-start.png',fullPage:true});
  const click=async(command:string)=>page.locator(`[data-command="${command}"]`).click();
  const visit=async(id:string)=>{await page.locator(`[data-target="${id}"]`).click();await click('fly');await click('deliver');};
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
  console.log('Browser smoke: WebGL viewport, elf priority, keyboard and button walking, addressed orders, full mission, reload, scene export, mobile layout passed.');
}finally{await browser?.close();proc.kill();}
