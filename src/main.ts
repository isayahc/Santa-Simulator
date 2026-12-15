import './style.css';
import { createViewport } from 'open-industries/renderer';
import type { Viewport } from 'open-industries/renderer';
import { applyAction, available, completedHouses, count, forHouse, initialState, phase, travelCost, priorityOptions, materialLedger, shipmentStatus, nearSleigh, nearPorch, elapsed, nearbyElf, canTalkToElf, elfPosition } from './game.ts';
import type { Action, GameState, Direction } from './game.ts';
import { CAPACITY, getStop, HOUSES, ORDERS, START_MINUTES, STOPS, WORKSHOP, MATERIALS, SHIPMENTS, ELVES } from './scenario.ts';
import type { ElfRole } from './scenario.ts';
import { exportScene, frame, nearbyGift } from './world.ts';
import { loadScene } from 'open-industries/scene';
import type { World } from './world.ts';
import { restore, save, STORAGE_KEY } from './persistence.ts';
import { fromFormaInitial } from './forma.ts';
import { playerCamera, normalizeHeading, clampPitch, SANTA_EYE_HEIGHT } from './camera.ts';
import type { CameraMode } from './camera.ts';
import { nextDemoTask } from './demo.ts';
import type { DemoTask } from './demo.ts';
import { planCarry } from './carry.ts';
import { planMotion } from './motion.ts';
import { composePresentation, ownsSanta } from './presentation.ts';
import type { PresentationPlan } from './presentation.ts';
import type { ViewportFrame } from 'open-industries/renderer';
import { nextIdleStep, preparedCount, idleDelay, workshopStep, deliveryStep } from './idle.ts';
import type { IdleSpeed, Lane } from './idle.ts';

const root=document.querySelector<HTMLElement>('#app')!;
root.innerHTML=`
  <header class="topbar">
    <div class="brand"><span class="brand-icon">✦</span><div><h1>Santa Simulator</h1><p>Christmas Eve • Supply chain operations</p></div></div>
    <div class="header-right"><div class="play-mode" role="group" aria-label="Play mode"><button data-play-mode="idle" class="quiet" aria-pressed="true">Idle</button><button data-play-mode="demo" class="quiet" aria-pressed="false">Guided</button><button data-play-mode="detailed" class="quiet" aria-pressed="false">Detailed</button></div><button data-command="reset" class="quiet">New mission</button></div>
  </header>
  <section class="stats" aria-label="Mission status">
    <div><span>Presents delivered</span><strong id="delivered">0 <small>/ 10</small></strong><div class="meter"><i id="progress"></i></div></div>
    <div><span>Houses completed</span><strong id="houses">0 <small>/ 5</small></strong></div>
    <div><span>Sleigh cargo</span><strong id="cargo">0 <small>/ 6</small></strong></div>
    <div><span>Time until midnight</span><strong id="clock">3h 00m</strong></div>
  </section>
  <section class="card demo-task" id="guided-task" aria-label="Next objective">
    <div class="demo-progress" aria-label="Mission objectives"><span data-stage="prepare">1 · Prepare</span><span data-stage="load">2 · Load</span><span data-stage="deliver">3 · Deliver</span><span class="demo-tag">Guided demo</span></div>
    <div class="demo-task-body"><div><h2 id="demo-title">Ask the elves to prepare the gifts</h2><p id="demo-detail">Fast-forward the workshop; then deliver each household's gifts.</p></div><button class="primary" data-command="demo-next" id="demo-next" disabled>Prepare gifts</button><div id="idle-controls" hidden><div class="idle-speed" role="group" aria-label="Work speed" title="Shorten waits between jobs; walking speed stays natural"><button class="quiet" data-idle-speed="1" aria-pressed="true">1×</button><button class="quiet" data-idle-speed="2" aria-pressed="false">2×</button><button class="quiet" data-idle-speed="4" aria-pressed="false">4×</button></div><button class="secondary" data-command="idle-pause" id="idle-pause" disabled>Pause</button><button class="primary" data-command="resume-travel" id="resume-travel" hidden>Resume deliveries</button></div></div>
    <div id="idle-pipeline" hidden aria-label="Gift production progress"><div><span>Gifts prepared</span><strong id="idle-prepared">0 / 10</strong><div class="meter"><i id="idle-meter"></i></div></div><div><span>In production</span><strong id="idle-producing">0</strong></div><div><span>Ready to load</span><strong id="idle-ready">0</strong></div><div><span>Automation</span><strong id="idle-status">Running</strong></div></div><p id="crew-status" hidden></p>
    <p id="demo-feedback" role="status" aria-live="polite">Scripted shortcuts skip waiting, boarding and doorstep handling. You can still explore the town.</p>
  </section>
  <section class="card workshop manual-only">
      <div class="card-head"><div><h2>North Pole Supply Hub</h2><p id="workshop-subtitle">Receive, assemble, wrap, dispatch.</p></div><span class="tag" id="base-tag">AT HUB</span></div>
      <div class="inventory" id="inventory"></div>
      <div class="actions"><button class="primary" data-command="shift">Advance shift <span>5 min</span></button><button class="secondary" data-command="auto" aria-pressed="false">Run workshop</button><button class="secondary" data-command="load">Load sleigh <span>2 min</span></button><button class="secondary" data-command="deliver">Deliver gifts <span>3 min</span></button></div>
    </section>
  <div class="layout">
    <section class="scene card" id="game-scene">
      <div class="card-head"><div><h2>Snowbell Village</h2><p id="current-location">Santa is at the North Pole Supply Hub</p></div><div class="view-controls" role="group" aria-label="Camera mode"><button data-camera="first" class="quiet" aria-pressed="false">Santa POV</button><button data-camera="third" class="quiet" aria-pressed="true">Third person</button><button data-camera="workshop" class="quiet" aria-pressed="false">Workshop</button><button data-camera="overview" class="quiet" aria-pressed="false">Management</button><button id="fullscreen-button" class="quiet fullscreen-button" data-command="fullscreen" aria-pressed="false" title="Fullscreen (M)"><span aria-hidden="true" class="fullscreen-icon">⛶</span> <span id="fullscreen-text">Fullscreen</span></button></div></div>
      <div class="viewport-wrap" data-mode="third">
        <div id="viewport" aria-label="Interactive 3D Christmas village"></div><div id="look-surface" aria-label="Drag to look around Santa" role="presentation"></div>
        <div id="viewport-error" hidden></div>
        <div class="viewport-label"><span class="dot"></span><span id="map-location">North Pole Supply Hub</span><span id="camera-label">Third person</span></div>
        <div id="crosshair" hidden aria-hidden="true">+</div><div id="demo-toast" class="demo-toast" hidden role="status"></div>
        <div class="nearby-actions" id="nearby-actions"><button class="secondary" data-command="talk" hidden></button><button class="secondary" data-command="inspect" hidden></button><span id="nearby-hint">Approach an elf or wrapped gift.</span></div>
        <div id="interaction-panel" class="interaction-panel" role="region" aria-label="Nearby interaction" hidden>
          <div class="interaction-head"><div><h3 id="interaction-title"></h3><p id="interaction-detail"></p></div><button data-command="close-interaction" class="quiet" aria-label="Close interaction">×</button></div>
          <div id="elf-interaction" hidden><label for="local-priority">Next job priority</label><select id="local-priority"></select><button data-command="assign-elf" class="primary">Assign priority</button></div>
          <div id="gift-interaction" hidden><dl><dt>Recipient</dt><dd id="gift-recipient"></dd><dt>Delivery address</dt><dd id="gift-address"></dd><dt>Contents</dt><dd id="gift-contents"></dd></dl></div>
          <p id="interaction-result" role="status"></p>
        </div>
        <span class="hint" id="view-hint">WASD / arrows · Drag or Q/R to look · E talk · F inspect</span>
        <div class="walk-pad" aria-label="Walk Santa"><button data-walk="north" aria-label="Walk forward">↑</button><button data-walk="west" aria-label="Walk left">←</button><button data-walk="south" aria-label="Walk backward">↓</button><button data-walk="east" aria-label="Walk right">→</button></div>
      </div>
      <div class="scene-footer"><span>✦ December 24</span><span id="scene-status">Waiting for workshop orders</span><span id="player-position"></span><button class="quiet" data-command="export">Export OI scene</button></div>
    </section>
    <aside class="routes card">
      <div class="card-head"><div><h2 id="route-title">Delivery checklist</h2><p id="route-subtitle">Santa selects the next loaded address.</p></div><span id="route-count" class="route-count">0 / 5</span></div>
      <div id="route-list" class="route-list"></div>
      <div class="route-footer manual-only"><button class="primary" data-command="fly" id="fly-button">Fly to destination</button><p id="route-advice"></p></div>
    </aside>
  </div>
  <div class="operations manual-only">
    <section class="card"><div class="card-head"><div><h2>Elf crew</h2><p>Choose what each elf handles next. Active jobs finish first.</p></div></div><div class="elf-list" id="elf-list">${ELVES.map(e=>`<div class="elf-row"><div class="elf-avatar" style="--elf:${e.color}">✦</div><div class="elf-details"><b>${e.name} · ${e.title}</b><small id="job-${e.role}">Idle</small></div><label>Priority<select id="priority-${e.role}" data-role="${e.role}">${priorityOptions(e.role).map(o=>`<option value="${o.id}">${o.label}</option>`).join('')}</select></label></div>`).join('')}</div></section>
    <section class="card"><div class="card-head"><div><h2>Material ledger</h2><p>Finite units; allocated includes materials in finished gifts.</p></div></div><div class="table-scroll"><table><thead><tr><th>Material</th><th>Incoming</th><th>Dock</th><th>Stock</th><th>Allocated</th></tr></thead><tbody id="material-list"></tbody></table></div></section>
    <section class="card"><div class="card-head"><div><h2>Inbound shipments</h2><p>Arriving from suppliers throughout the shift</p></div></div><div class="shipments" id="shipments"></div></section>
  </div>
  <section class="card manifest manual-only"><div class="card-head"><div><h2>Gift order manifest</h2><p>Each order has a unique recipient and fictional delivery address.</p></div><span class="tag">10 ORDERS</span></div><div class="table-scroll"><table><thead><tr><th>Recipient</th><th>Fictional delivery address</th><th>Gift</th><th>Status</th></tr></thead><tbody id="order-list"></tbody></table></div></section>
  <div class="bottom-grid manual-only">
    <section class="card mission">
      <div class="card-head"><div><h2>Mission log</h2><p id="save-status">Local save ready</p></div></div>
      <div class="message" id="message" role="status" aria-live="polite">Welcome, Santa! Set your elves’ priorities and advance the workshop shift.</div>
      <ol id="log" aria-label="Recent activity"></ol>
    </section>
  </div>
  <footer><span class="engine"><i></i> OI 3D viewport</span> · Simulated holiday logistics · No external account required</footer>
`;
const $=<T extends HTMLElement=HTMLElement>(s:string):T=>root.querySelector<T>(s)!;
let state=initialState(), target=HOUSES[0].id, world:World|undefined, view:Viewport|undefined;
let blocked=false, renderError=false;
type PlayMode='idle'|'demo'|'detailed';
const requestedMode=new URLSearchParams(location.search).get('mode');
let playMode:PlayMode=requestedMode==='detailed'?'detailed':requestedMode==='guided'||requestedMode==='demo'?'demo':'idle';
const IDLE_PREFS_KEY='santa-simulator:calm-idle-preferences';
let idleSpeed:IdleSpeed=1,idlePaused=false;
const pendingTimers=new Map<Lane,{timer:ReturnType<typeof setTimeout>;key:string}>();
try{
  const saved=localStorage.getItem(IDLE_PREFS_KEY);
  // Reset legacy speed boosts to 1×, but respect a previously paused mission.
  const prefs=JSON.parse(saved??'{}');
  if(!saved)prefs.paused=JSON.parse(localStorage.getItem('santa-simulator:idle-preferences')??'{}')?.paused===true;
  if([1,2,4].includes(prefs?.speed))idleSpeed=prefs.speed;
  idlePaused=prefs?.paused===true;
}catch{/* UI preferences are optional; mission storage has its own validation. */}

let activeDemo:DemoTask|undefined;
type MotionTrack={plan:PresentationPlan;sample:number;painted:number;resolve:()=>void};
let carrying:MotionTrack|undefined,santa:MotionTrack|undefined,presentationRAF=0;
let exploring=false,queuedWalk:Direction|undefined;
const heldWalk=new Map<string,Direction>();
let displayed:ViewportFrame|undefined;
let guidedMotion:Promise<void>=Promise.resolve();
let demoGeneration=0;
root.dataset.playMode=playMode;
let cameraMode:CameraMode=playMode==='idle'?'workshop':'third', yaw=state.heading, pitch=0;
let interaction:{kind:'elf';role:ElfRole}|{kind:'gift';id:string}|undefined;
let nearestElf:ElfRole|undefined,nearestGift:ReturnType<typeof nearbyGift>;
let drag:{id:number;x:number;y:number}|undefined, cameraRAF=0;
let autoTimer:ReturnType<typeof setInterval>|undefined;
let lastWalk=0;
const history:string[]=[];
function report(text:string,error=false):void {
  $('#message').textContent=text; $('#message').classList.toggle('error',error);
  $('#demo-feedback').textContent=text;$('#demo-feedback').classList.toggle('error',error);
}
function ready():boolean {return !!world && !blocked;}
function controlsReady():boolean{return ready()&&!activeDemo&&!carrying&&!santa;}
function movementAllowed():boolean{return ready()&&!ownsSanta(santa?.plan)&&(!activeDemo||activeDemo.kind==='prepare'||!!carrying);}
function canInteract():boolean{return movementAllowed()&&!santa;}
function canOperate(action:Action):boolean{
  if(!ready())return false;
  if(action.type==='walk')return movementAllowed()&&!santa;
  if(action.type==='priority')return canInteract();
  if(action.type==='shift')return !carrying;
  if(action.type==='load')return !carrying&&santa?.plan.kind!=='fly';
  return !santa&&!(action.type==='fly'&&carrying?.plan.kind==='load');
}
function updateUI():void {
  const delivered=count(state,'delivered'), cargo=count(state,'sleigh'), atBase=state.location===WORKSHOP.id;
  const missionPhase=phase(state);
  $('#delivered').innerHTML=`${delivered} <small>/ ${ORDERS.length}</small>`;
  $('#progress').style.width=`${delivered/ORDERS.length*100}%`;
  $('#houses').innerHTML=`${completedHouses(state)} <small>/ ${HOUSES.length}</small>`;
  $('#cargo').innerHTML=`${cargo} <small>/ ${CAPACITY}</small>`;
  $('#clock').textContent=`${Math.floor(state.minutes/60)}h ${String(state.minutes%60).padStart(2,'0')}m`;
  $('#clock').classList.toggle('urgent',state.minutes<=20);
  const flying=santa?.plan.kind==='fly',destination=getStop(state.location).name;
  $('#current-location').textContent=flying?`Santa is travelling to ${destination}`:`Santa is at ${destination}`;
  $('#map-location').textContent=cameraMode==='workshop'?WORKSHOP.name:flying?'In transit':destination;
  $('#player-position').textContent=`Santa: ${state.player[0].toFixed(1)}, ${state.player[2].toFixed(1)} m · ${nearSleigh(state)?'Near sleigh':'Walking'}`;
  if(flying)$('#player-position').textContent=`En route to ${destination}`;
  $('#scene-status').textContent=renderError?'3D viewport unavailable':missionPhase==='won'?'Christmas is saved!':missionPhase==='lost'?'Mission ended — not enough time':`${START_MINUTES-state.minutes} simulated minutes elapsed`;
  $('#route-count').textContent=`${completedHouses(state)} / ${HOUSES.length}`;
  const guided=playMode!=='detailed',idle=playMode==='idle';
  $('#route-title').textContent=guided?'Delivery checklist':'Delivery route';
  $('#route-subtitle').textContent=guided?(idle?'Santa automatically visits the next loaded address.':'Santa selects the next loaded address.'):'Choose your next destination';
  $('#route-list').innerHTML=(guided?HOUSES:STOPS).map(s=>{
    const current=s.id===state.location, base=s.id===WORKSHOP.id, done=base?false:forHouse(state,s.id,'delivered')===2;
    const loaded=base?0:forHouse(state,s.id,'sleigh');
    const detail=guided?(done?'Delivered':loaded?`${loaded} gifts on sleigh`:'Waiting for gifts'):current?'Current location':base?'Restock and load':done?'Delivered':loaded?`${loaded} ready to deliver`:'Awaiting cargo';
    const time=current?'HERE':`${travelCost(state.location,s.id)}m`;
    if(guided)return `<div class="destination checklist ${done?'done':''}"><span class="house-icon" style="--house:${s.color}">${done?'✓':'⌂'}</span><span class="destination-text"><b>${s.name}</b><small>${s.address.split(',')[0]} · ${detail}</small></span></div>`;
    return `<button class="destination ${s.id===target?'selected':''}" data-target="${s.id}" aria-pressed="${s.id===target}" ${current||activeDemo||santa?'disabled':''}><span class="house-icon" style="--house:${s.color}">${base?'✦':done?'✓':'⌂'}</span><span class="destination-text"><b>${s.name}</b><small>${detail}</small></span><span class="destination-time">${time}</span></button>`;
  }).join('');
  const fly:Action={type:'fly',destination:target};
  const flyButton=$<HTMLButtonElement>('#fly-button');
  flyButton.textContent=target===state.location?'Choose another destination':`Fly to ${getStop(target).name}`;
  flyButton.disabled=!!activeDemo||!canOperate(fly)||!available(state,fly);
  $('#route-advice').textContent=!nearSleigh(state)?'Walk back to the parked sleigh.':atBase&&!cargo?'Load wrapped presents before flying.':missionPhase!=='playing'?'Start a new mission to play again.':'Flight consumes simulated time.';
  $('#workshop-subtitle').textContent=atBase?'Receive materials, make gifts, pack and dispatch.':`Elves continue working at the hub. ${nearPorch(state)?'Near delivery porch.':'Walk toward the porch.'}`;
  $('#base-tag').textContent=atBase?'AT HUB':'ON DELIVERY';
  $('#inventory').innerHTML=([
    ['Queued',count(state,'unmade'),'#aab9d0'],['Making',count(state,'making'),'#de9a6b'],['Made',count(state,'made'),'#65b5c1'],['Packing',count(state,'packing'),'#ad9cde'],['Ready',count(state,'warehouse'),'#e8b768'],['Sleigh',cargo,'#5ecbab'],['Delivered',delivered,'#77a6ed'],
  ] as const).map(([l,n,c])=>`<div><span class="inventory-mark" style="--mark:${c}"></span><span>${l}</span><strong>${n}</strong></div>`).join('');
  for(const actionType of ['shift','load','deliver'] as const) {
    $<HTMLButtonElement>(`[data-command="${actionType}"]`).disabled=!!activeDemo||!canOperate({type:actionType})||!available(state,{type:actionType});
  }
  const canWork=!activeDemo&&canOperate({type:'shift'})&&missionPhase==='playing'&&(['unmade','making','made','packing'] as const).some(status=>count(state,status)>0);
  if(!canWork&&autoTimer&&!carrying&&!activeDemo)stopAuto();
  const auto=$<HTMLButtonElement>('[data-command="auto"]');auto.disabled=!canWork;auto.textContent=autoTimer?'Pause workshop':'Run workshop';auto.setAttribute('aria-pressed',String(!!autoTimer));
  for(const e of ELVES){
    const select=$<HTMLSelectElement>(`#priority-${e.role}`);select.value=state.priorities[e.role];select.disabled=!canInteract()||missionPhase!=='playing';
    const job=state.jobs[e.role],order=ORDERS.find(o=>o.id===job?.id);
    $(`#job-${e.role}`).textContent=job?`${order?order.recipient:job.id} · ${job.remaining}m remaining`:'Idle / waiting for inputs';
  }
  $('#material-list').innerHTML=materialLedger(state).map(m=>`<tr><td><span class="swatch" style="background:${MATERIALS.find(x=>x.id===m.id)!.color}"></span>${MATERIALS.find(x=>x.id===m.id)!.name}</td><td>${m.transit}</td><td>${m.dock+m.receiving}</td><td class="stock-number">${m.stock}</td><td>${m.allocated} / ${m.total}</td></tr>`).join('');
  $('#shipments').innerHTML=SHIPMENTS.map(q=>{const status=shipmentStatus(state,q.id);return `<div><span><b>${q.id} · ${q.name}</b><small>${MATERIALS.filter(m=>q.contents[m.id]).map(m=>`${q.contents[m.id]} ${m.name.toLowerCase()}`).join(' · ')}</small></span><span class="order-status" data-status="${status}">${status==='transit'?`ETA ${q.arrival-elapsed(state)}m`:status}</span></div>`;}).join('');
  const labels={unmade:'Queued',making:'Assembling',made:'Awaiting wrap',packing:'Wrapping & labelling',warehouse:'Ready to dispatch',sleigh:'On sleigh',delivered:'Delivered'};
  $('#order-list').innerHTML=ORDERS.map(o=>`<tr><td><b>${o.recipient}</b></td><td>${o.address}</td><td>${o.name}</td><td><span class="order-status" data-status="${state.gifts[o.id]}">${labels[state.gifts[o.id]]}</span></td></tr>`).join('');
  root.querySelectorAll<HTMLButtonElement>('[data-walk]').forEach(b=>b.disabled=!movementAllowed());
  $<HTMLButtonElement>('[data-command="export"]').disabled=!world;
  root.querySelectorAll<HTMLButtonElement>('[data-camera]').forEach(b=>{b.disabled=!view;b.setAttribute('aria-pressed',String(b.dataset.camera===cameraMode));});
  root.querySelectorAll<HTMLButtonElement>('[data-play-mode]').forEach(b=>{b.disabled=!!activeDemo||!!carrying||!!santa;b.setAttribute('aria-pressed',String(b.dataset.playMode===playMode));});
  $<HTMLButtonElement>('[data-command="reset"]').disabled=!!activeDemo||!!carrying||!!santa;
  $('#idle-pipeline').hidden=!idle;
  $('#crew-status').hidden=!idle||!ownsSanta(santa?.plan);
  $('#idle-controls').hidden=!idle;
  const next=$<HTMLButtonElement>('#demo-next');
  if(idle){
    const step=nextIdleStep(state,exploring),prepared=preparedCount(state);
    const terminal=!nextIdleStep(state).action;
    const trip=ownsSanta(santa?.plan)?santa:undefined;
    $('#demo-title').textContent=trip?motionTitle(trip.plan):carrying?motionTitle(carrying.plan):terminal?step.title:idlePaused?'Automation paused':step.title;
    const crew=carrying?motionTitle(carrying.plan):workshopStep(state,trip?.plan.kind==='fly')?.title;
    $('#demo-detail').textContent=idlePaused?'Current movements will finish before the pause.':
      exploring?'You control Santa. Resume deliveries when you are ready.':
      trip?'The workshop keeps running during deliveries.':carrying?.plan.kind==='load'?'The sleigh leaves when loading is complete.':
      carrying?'The crew is preparing the next batch.':step.detail;
    $('#idle-prepared').textContent=`${prepared} / ${ORDERS.length}`;
    $('#idle-meter').style.width=`${prepared/ORDERS.length*100}%`;
    $('#idle-producing').textContent=String(count(state,'making')+count(state,'made')+count(state,'packing'));
    $('#idle-ready').textContent=String(count(state,'warehouse'));
    $('#idle-status').textContent=blocked?'Reload needed':terminal?'Finished':idlePaused?'Paused':!ready()?'Starting':exploring?'Exploring':interaction?'Talking':`Running · ${idleSpeed}×`;
    const pause=$<HTMLButtonElement>('#idle-pause');
    pause.textContent=idlePaused?'Resume':'Pause';pause.disabled=!ready()||terminal;
    pause.setAttribute('aria-pressed',String(idlePaused));
    root.querySelectorAll<HTMLButtonElement>('[data-idle-speed]').forEach(b=>{
      b.setAttribute('aria-pressed',String(Number(b.dataset.idleSpeed)===idleSpeed));b.disabled=terminal;
    });
    $('#idle-controls').hidden=terminal;
    $('#resume-travel').hidden=!exploring||terminal;
    $('#crew-status').textContent=idlePaused&&!carrying?'Workshop paused':crew??(count(state,'warehouse')?'Gifts waiting at dispatch':'All gifts prepared');
    next.hidden=!terminal;next.textContent='Play again';next.disabled=!controlsReady();
  }else if(guided){
    const task=activeDemo??nextDemoTask(state);
    $('#demo-title').textContent=task.title;$('#demo-detail').textContent=task.detail;
    next.hidden=false;next.textContent=activeDemo?'Working…':task.button;next.disabled=!controlsReady();
    for(const stage of ['prepare','load','deliver'] as const){
      const node=$(`[data-stage="${stage}"]`);
      const prepared=preparedCount(state)===ORDERS.length;
      node.classList.toggle('complete',stage==='prepare'?prepared:stage==='load'?cargo>0||delivered>0:missionPhase==='won');
      node.classList.toggle('active',task.kind===stage);
    }
  }
  updateInteraction();
  const log=$('#log'); log.replaceChildren(...history.slice(0,4).map(message=>{const li=document.createElement('li');li.textContent=message;return li;}));
  scheduleIdle();
}
function saveIdlePrefs():void{
  try{localStorage.setItem(IDLE_PREFS_KEY,JSON.stringify({speed:idleSpeed,paused:idlePaused}));}catch{/* Optional preference only. */}
}
function cancelLane(lane:Lane):void{
  const pending=pendingTimers.get(lane);
  if(pending)clearTimeout(pending.timer);
  pendingTimers.delete(lane);
}
function stopIdleTimer():void{cancelLane('workshop');cancelLane('delivery');}
function idleCanRun():boolean{return playMode==='idle'&&ready()&&!idlePaused&&!activeDemo&&!document.hidden;}
function laneStep(lane:Lane){
  if(!idleCanRun())return;
  if(lane==='workshop'){
    if(!carrying)return workshopStep(state,santa?.plan.kind==='fly');
    return;
  }
  if(santa||exploring||interaction||carrying?.plan.kind==='load')return;
  return deliveryStep(state);
}
/** Independent due times. Re-read the shared reducer state when a timer fires, since either
 * actor can commit first. Walking or opening a panel never resets workshop progress. */
function scheduleIdle():void{
  for(const lane of ['workshop','delivery'] as const){
    const step=laneStep(lane);
    if(!step){cancelLane(lane);continue;}
    const key=JSON.stringify(step.action);
    if(pendingTimers.get(lane)?.key===key)continue;
    cancelLane(lane);
    const timer=setTimeout(()=>{
      pendingTimers.delete(lane);
      const current=laneStep(lane);
      if(!current||JSON.stringify(current.action)!==key||!canOperate(current.action)){scheduleIdle();return;}
      if(!run(current.action)){idlePaused=true;saveIdlePrefs();updateUI();}
    },idleDelay(step,idleSpeed));
    pendingTimers.set(lane,{key,timer});
  }
}
function setIdleSpeed(speed:IdleSpeed):void{
  idleSpeed=speed;saveIdlePrefs();stopIdleTimer();updateUI();
}
function toggleIdlePause():void{
  if(playMode!=='idle'||!ready()||!nextIdleStep(state).action)return;
  idlePaused=!idlePaused;saveIdlePrefs();stopIdleTimer();
  report(idlePaused?'Automation paused. Resume when ready.':'Automation resumed.');
  updateUI();
}
function stopAuto():void {if(autoTimer)clearInterval(autoTimer);autoTimer=undefined;}
function updateInteraction():void{
  nearestElf=canInteract()?nearbyElf(state):undefined;
  nearestGift=canInteract()&&world?nearbyGift(world,state):undefined;
  const talk=$<HTMLButtonElement>('[data-command="talk"]'),inspect=$<HTMLButtonElement>('[data-command="inspect"]');
  talk.hidden=!nearestElf;inspect.hidden=!nearestGift;
  talk.textContent=nearestElf?`E · Talk to ${ELVES.find(e=>e.role===nearestElf)!.name}`:'';
  inspect.textContent=nearestGift?'F · Read gift label':'';
  $('#nearby-hint').hidden=!!nearestElf||!!nearestGift||fixedCamera()||!movementAllowed();
  if(interaction?.kind==='elf'){
    const role=interaction.role;
    if(!canInteract()||!canTalkToElf(state,role))closeInteraction();
    else $('#interaction-detail').textContent=$(`#job-${role}`).textContent;
  }else if(interaction?.kind==='gift'&&nearestGift?.id!==interaction.id)closeInteraction();
}
function closeInteraction():void{
  interaction=undefined;$('#interaction-panel').hidden=true;$('#interaction-result').textContent='';scheduleIdle();if(playMode==='idle'&&!idlePaused&&ready()&&nextIdleStep(state).action)$('#idle-status').textContent=exploring?'Exploring':`Running · ${idleSpeed}×`;
}
function openElf():void{
  if(interaction?.kind==='elf'){closeInteraction();return;}
  if(!nearestElf){report('Walk closer to an elf to talk.',true);return;}
  const elf=ELVES.find(e=>e.role===nearestElf)!;
  // Face the nearby elf when starting a conversation; this changes only the camera.
  if(!fixedCamera()){
    const position=elfPosition(state,elf.role),dx=position[0]-state.player[0],dz=position[2]-state.player[2],range=Math.hypot(dx,dz);
    if(range>.1){yaw=normalizeHeading(Math.atan2(dx,dz)*180/Math.PI);pitch=clampPitch(Math.atan2(.84-SANTA_EYE_HEIGHT,range)*180/Math.PI);updateCamera();}
  }
  interaction={kind:'elf',role:elf.role};$('#interaction-title').textContent=`${elf.name} · ${elf.title}`;
  $('#interaction-detail').textContent=$(`#job-${elf.role}`).textContent;
  const select=$<HTMLSelectElement>('#local-priority');
  select.replaceChildren(...priorityOptions(elf.role).map(option=>new Option(option.label,option.id)));
  select.value=state.priorities[elf.role];
  $('#interaction-result').textContent='';$('#elf-interaction').hidden=false;$('#gift-interaction').hidden=true;$('#interaction-panel').hidden=false;scheduleIdle();if(playMode==='idle'&&!idlePaused)$('#idle-status').textContent='Talking';
}
function openGift():void{
  if(interaction?.kind==='gift'){closeInteraction();return;}
  if(!nearestGift){report('Approach a wrapped present to inspect its label.',true);return;}
  const gift=nearestGift;interaction={kind:'gift',id:gift.id};$('#interaction-title').textContent='Gift label';
  $('#interaction-detail').textContent=gift.id;
  $('#gift-recipient').textContent=gift.recipient;$('#gift-address').textContent=gift.address;$('#gift-contents').textContent=gift.name;
  $('#interaction-result').textContent='';$('#elf-interaction').hidden=true;$('#gift-interaction').hidden=false;$('#interaction-panel').hidden=false;scheduleIdle();if(playMode==='idle'&&!idlePaused)$('#idle-status').textContent='Talking';
}
const fixedCamera=()=>cameraMode==='overview'||cameraMode==='workshop';
function updateCamera():void {
  if(!view)return;
  if(cameraMode==='workshop'){
    view.setCamera([-5.7,8.7,13.5],[-14.3,.6,1.7]);
  }else if(cameraMode==='first'||cameraMode==='third'){
    const player=displayed?.instances.find(i=>i.id==='santa-player')?.pose.position??state.player;
    const pose=playerCamera(player,cameraMode,yaw,pitch);view.setCamera(pose.position,pose.target);
  }else{
    const host=$('#viewport'),scale=Math.max(1,1.4/(host.clientWidth/host.clientHeight));
    view.setCamera([46*scale,49*scale,48*scale],[0,0,0]);
  }
}
function scheduleCamera():void{
  if(cameraRAF)return;cameraRAF=requestAnimationFrame(()=>{cameraRAF=0;updateCamera();});
}
// Fullscreen is a presentation-only change. Reparent the existing guided objective (no duplicate controls or state).
const scene=$('#game-scene'),guidedTask=$('#guided-task'),taskAnchor=document.createComment('guided objective');
guidedTask.before(taskAnchor);
let immersive=false,fullscreenPending=false;
function setImmersive(enabled:boolean):void{
  if(immersive===enabled)return;
  immersive=enabled;
  scene.classList.toggle('is-fullscreen',enabled);
  document.body.classList.toggle('game-fullscreen',enabled);
  if(enabled)scene.insertBefore(guidedTask,$('.scene-footer'));
  else taskAnchor.after(guidedTask);
  const button=$<HTMLButtonElement>('#fullscreen-button');
  button.setAttribute('aria-pressed',String(enabled));
  button.title=enabled?'Exit fullscreen (M or Esc)':'Fullscreen (M)';
  $('#fullscreen-text').textContent=enabled?'Exit fullscreen':'Fullscreen';
  scheduleCamera();
}
async function toggleFullscreen():Promise<void>{
  if(fullscreenPending)return;
  fullscreenPending=true;
  try{
    if(immersive){
      if(document.fullscreenElement===scene)await document.exitFullscreen();
      setImmersive(false);
    }else{
      // The browser can deny native fullscreen (for example in an embedded preview).
      // Fall back to a fixed, viewport-sized game area in that case.
      if(document.fullscreenEnabled&&typeof scene.requestFullscreen==='function'){
        try{await scene.requestFullscreen();}catch{ /* CSS fallback */ }
      }
      setImmersive(true);
    }
  }catch(error){console.error('Fullscreen transition failed',error);}
  finally{fullscreenPending=false;}
}
document.addEventListener('fullscreenchange',()=>{
  if(document.fullscreenElement===scene)setImmersive(true);
  else if(immersive)setImmersive(false);
  scheduleCamera();
});
function switchCamera(mode:CameraMode):void{
  if(!view)return;
  if(fixedCamera()&&(mode==='first'||mode==='third')){yaw=state.heading;pitch=0;}
  drag=undefined;cameraMode=mode;
  $('.viewport-wrap').dataset.mode=mode;
  $('#camera-label').textContent={first:'Santa POV',third:'Third person',overview:'Management',workshop:'Workshop'}[mode];
  $('#crosshair').hidden=mode!=='first';
  $('#view-hint').textContent=fixedCamera()?'WASD / arrows · Drag to orbit · Scroll to zoom':'WASD / arrows · Drag or Q/R to look · E talk · F inspect';
  const labels=fixedCamera()?['Walk north','Walk west','Walk south','Walk east']:['Walk forward','Walk left','Walk backward','Walk right'];
  root.querySelectorAll<HTMLButtonElement>('[data-walk]').forEach((b,i)=>b.setAttribute('aria-label',labels[i]));
  projectView();updateCamera();updateUI();
}
function walk(direction:Direction):void{
  if(!movementAllowed())return;
  if(santa){queuedWalk=direction;return;}
  if(run(fixedCamera()?{type:'walk',direction}:{type:'walk',direction,viewHeading:yaw})&&playMode==='idle'&&!exploring){
    exploring=true;cancelLane('delivery');report('Exploring: elves keep working. Resume deliveries when you are ready.');updateUI();
  }
}
function projectView():void {
  if(!world||!view)return;
  try{
    displayed=composePresentation(frame(world,state),carrying,santa,cameraMode==='first');
    view.setFrame(displayed);renderError=false;$('#viewport-error').hidden=true;
  }
  catch(error){renderError=true; const el=$('#viewport-error');el.hidden=false;el.textContent='3D view could not update. Mission state is still saved. Reload to reconnect the viewport.';console.error(error);}
}
function motionTitle(plan:PresentationPlan):string{
  if('moves' in plan)return plan.loading?'Elves are loading the sleigh':'Merry is carrying wrapped gifts';
  switch(plan.kind){
    case 'fly':return `Santa is flying to ${getStop(state.location).name}`;
    case 'deliver':return 'Presents are being placed at the doorstep';
    case 'demo-board':return 'Santa is walking back to the sleigh';
    case 'walk':return 'Santa is walking';
    default:return 'Elves are moving to their workstations';
  }
}
// One render loop samples independent, view-only tracks at natural speed.
function updateMotionLabel():void{
  const toast=$('#demo-toast');
  const active=carrying??(ownsSanta(santa?.plan)?santa:undefined);
  if(active){toast.hidden=false;toast.textContent=motionTitle(active.plan);}
  else if(!activeDemo)toast.hidden=true;
}
function finishTrack(track:'work'|'santa'):void{
  const clip=track==='work'?carrying:santa;
  if(!clip)return;
  if(track==='work'){
    carrying=undefined;$('#viewport').removeAttribute('data-carrying');
  }else{
    santa=undefined;$('#viewport').removeAttribute('data-walking');$('#viewport').removeAttribute('data-journey');
  }
  updateMotionLabel();
  clip.resolve();
}
function endCarry(render=true):void{
  cancelAnimationFrame(presentationRAF);presentationRAF=0;heldWalk.clear();queuedWalk=undefined;
  finishTrack('work');finishTrack('santa');
  if(render){projectView();if(!fixedCamera())updateCamera();updateUI();}
}
function tickPresentation(time:number):void{
  presentationRAF=0;
  if(renderError||matchMedia('(prefers-reduced-motion: reduce)').matches){endCarry();return;}
  let changed=false;
  for(const clip of [carrying,santa]){
    if(!clip)continue;
    if(document.hidden){clip.painted=time;continue;}
    if(time-clip.painted<65)continue;
    clip.sample=Math.min(clip.plan.duration,clip.sample+Math.min(95,time-clip.painted));clip.painted=time;changed=true;
  }
  const workDone=!!carrying&&carrying.sample>=carrying.plan.duration;
  const santaDone=!!santa&&santa.sample>=santa.plan.duration;
  const walkDone=santaDone&&santa?.plan.kind==='walk';
  if(workDone)finishTrack('work');
  if(santaDone)finishTrack('santa');
  if(changed){projectView();if(!fixedCamera())updateCamera();}
  if(workDone||santaDone)updateUI();
  if(walkDone){
    const next=queuedWalk??Array.from(heldWalk.values()).at(-1);queuedWalk=undefined;
    if(next&&movementAllowed())walk(next);
  }
  if((carrying||santa)&&!presentationRAF)presentationRAF=requestAnimationFrame(tickPresentation);
}
function beginCarry(plan:PresentationPlan):void{
  if(!view||renderError||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const completion=new Promise<void>(resolve=>{
    const clip={plan,sample:0,painted:performance.now(),resolve};
    if(plan.kind==='shift'||plan.kind==='load'){
      carrying=clip;
      $('#viewport').dataset.carrying='moves' in plan?(plan.loading?'loading':'dispatch'):plan.kind;
    }else{
      santa=clip;
      if(plan.kind==='walk')$('#viewport').dataset.walking='true';
      else $('#viewport').dataset.journey=plan.kind;
    }
  });
  if(activeDemo&&plan.kind!=='walk')guidedMotion=completion;
  updateMotionLabel();
  if(!presentationRAF)presentationRAF=requestAnimationFrame(tickPresentation);
}
function run(action:Action):boolean {
  if(!canOperate(action))return false;
  try{
    // Detect changes from another tab before writing any mission transition.
    if(JSON.stringify(restore(localStorage))!==JSON.stringify(state))throw new Error('Another tab changed the saved mission. Reload before continuing.');
    const before=state;const result=applyAction(before,action);
    save(localStorage,result.state);state=result.state;
    if(action.type==='demo-board')closeInteraction();
    if(action.type==='fly'){closeInteraction();target=state.location===WORKSHOP.id?HOUSES.find(h=>forHouse(state,h.id,'delivered')<2)?.id??HOUSES[0].id:WORKSHOP.id;}
    const status=phase(state);
    const message=status==='won'?'All presents delivered. Merry Christmas!':status==='lost'?'Not enough time to finish the mission. Start a new mission to try again.':result.message;
    if(action.type!=='walk'){history.unshift(result.message,...result.events.slice().reverse());history.splice(12);report(message);}else if($('#message').classList.contains('error'))report('Walking through Snowbell Village.');
    $('#save-status').textContent='Mission saved locally';
    // Commit first. These temporary poses only visualize the accepted transition; exports and saves stay canonical.
    if(world&&action.type!=='priority'){
      try{const plan=planCarry(world,before,state,action)??planMotion(world,before,state,action);if(plan)beginCarry(plan);}
      catch(error){console.error('Presentation motion unavailable; showing committed state.',error);}
    }
    projectView();if(!fixedCamera())updateCamera();updateUI();return true;
  }catch(error){const message=error instanceof Error?error.message:'Action failed.';report(message,true);if(interaction)$('#interaction-result').textContent=message;return false;}
}
/** Each displayed shortcut is a short sequence of existing, validated actions.
 * Release controls even when a storage conflict interrupts a step; every accepted action is individually saved.
 */
async function runDemo():Promise<void>{
  if(!controlsReady()||playMode!=='demo')return;
  const task=nextDemoTask(state);
  if(task.kind==='complete'||task.kind==='restart'){resetMission();return;}
  stopAuto();closeInteraction();activeDemo=task;const generation=++demoGeneration;updateUI();
  report(task.kind==='prepare'?'Elves are preparing gifts · fast-forwarding the workshop.':task.kind==='load'?'Crew loading the sleigh · scripted shortcut.':'Santa is delivering the next address · scripted shortcut.');
  try{
    let completed=true;
    const toast=$('#demo-toast');
    for(const action of task.actions){
      if(generation!==demoGeneration||!ready()){completed=false;break;}
      toast.hidden=false;
      toast.textContent=action.type==='fly'?`✦ Scripted flight to ${getStop(action.destination).name}`:action.type==='shift'?'✦ Workshop fast-forward':action.type==='load'?'✦ Scripted loading':action.type==='deliver'?'✦ Scripted doorstep handoff':'✦ Return to the sleigh';
      if(action.type==='fly'||action.type==='deliver')await new Promise<void>(resolve=>setTimeout(resolve,250));
      if(generation!==demoGeneration||!ready()||!run(action)){completed=false;break;}
      // Finish any scripted cargo transfer before starting the next canonical action.
      await guidedMotion;
      await new Promise<void>(resolve=>setTimeout(resolve,action.type==='shift'?180:action.type==='fly'?600:320));
    }
    if(completed&&generation===demoGeneration&&phase(state)==='playing'){
      if(task.kind==='prepare')report('All gifts are wrapped and labelled. The sleigh is ready to load.');
      if(task.kind==='load')report(`${count(state,'sleigh')} gifts aboard. Santa is ready for the next address.`);
    }
  }finally{
    $('#demo-toast').hidden=true;if(generation===demoGeneration){activeDemo=undefined;updateUI();}
  }
}
function setPlayMode(mode:PlayMode):void{
  if(activeDemo||carrying||santa)return;
  stopIdleTimer();stopAuto();exploring=false;playMode=mode;root.dataset.playMode=mode;if(mode==='idle'){idlePaused=false;saveIdlePrefs();}
  closeInteraction();updateUI();
  report(mode==='idle'?'Elves and Santa work automatically. Boost the pace or pause anytime.':mode==='demo'?'Follow the next objective. Scripted shortcuts skip waiting and repetitive handling.':'Detailed controls: prioritize, advance shifts, load, select destinations and deliver.');
}
function resetMission():void{
  if(!confirm('Start a new Christmas Eve mission? This will replace the local save.'))return;
  try{stopIdleTimer();stopAuto();exploring=false;idlePaused=false;saveIdlePrefs();const next=initialState();save(localStorage,next);state=next;yaw=state.heading;pitch=0;closeInteraction();target=HOUSES[0].id;blocked=false;history.length=0;report(playMode==='idle'?'New mission started. Automation is running.':'New mission started. Ask the elves to prepare gifts.');$('#save-status').textContent='Mission saved locally';projectView();updateCamera();updateUI();}
  catch(error){report('Could not reset the local save.',true);console.error(error);}
}
root.addEventListener('click',event=>{
  const button=(event.target as HTMLElement).closest<HTMLButtonElement>('button');
  if(!button||button.disabled)return;
  if(button.dataset.camera){switchCamera(button.dataset.camera as CameraMode);return;}
  if(button.dataset.command==='fullscreen'){void toggleFullscreen();return;}
  if(button.dataset.command==='idle-pause'){toggleIdlePause();return;}
  if(button.dataset.idleSpeed){setIdleSpeed(Number(button.dataset.idleSpeed) as IdleSpeed);return;}
  if(button.dataset.command==='resume-travel'){exploring=false;queuedWalk=undefined;heldWalk.clear();cancelLane('delivery');report('Automatic deliveries resumed.');updateUI();return;}
  if(button.dataset.walk){walk(button.dataset.walk as Direction);return;}
  const command=button.dataset.command;
  if(activeDemo&&!['talk','inspect','close-interaction','assign-elf','export'].includes(command??''))return;
  if(button.dataset.playMode){setPlayMode(button.dataset.playMode as PlayMode);return;}
  if(button.dataset.target){target=button.dataset.target;updateUI();return;}
  switch(button.dataset.command){
    case 'demo-next':if(playMode==='idle')resetMission();else void runDemo();break;
    case 'shift':case 'load':case 'deliver':run({type:button.dataset.command});break;
    case 'fly':run({type:'fly',destination:target});break;
    case 'auto':if(autoTimer)stopAuto();else autoTimer=setInterval(()=>{if(!document.hidden&&canOperate({type:'shift'}))run({type:'shift'});},1300);updateUI();break;
    case 'talk':openElf();break;
    case 'inspect':openGift();break;
    case 'close-interaction':closeInteraction();break;
    case 'assign-elf':if(interaction?.kind==='elf'){
      const role=interaction.role,priority=$<HTMLSelectElement>('#local-priority').value;
      const assigned=run({type:'priority',role,priority,via:'nearby'});
      if(assigned&&interaction)$('#interaction-result').textContent='Priority assigned. The current job will finish first.';
    }break;
    case 'export':if(world){
      const url=URL.createObjectURL(new Blob([exportScene(world,state)],{type:'application/json'}));
      const a=document.createElement('a');a.href=url;a.download=`santa-revision-${state.revision}.oi.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      report('Exported a portable OI scene observation.');break;
    }break;
    case 'reset':resetMission();break;
  }
});
root.addEventListener('change',event=>{const select=event.target as HTMLSelectElement;if(canInteract()&&select.dataset.role)run({type:'priority',role:select.dataset.role as ElfRole,priority:select.value});});
const lookSurface=$('#look-surface');
lookSurface.addEventListener('pointerdown',event=>{
  if(fixedCamera()||event.button!==0)return;
  event.preventDefault();drag={id:event.pointerId,x:event.clientX,y:event.clientY};lookSurface.setPointerCapture(event.pointerId);
});
lookSurface.addEventListener('pointermove',event=>{
  if(!drag||drag.id!==event.pointerId)return;
  yaw=normalizeHeading(yaw-(event.clientX-drag.x)*.35);pitch=clampPitch(pitch-(event.clientY-drag.y)*.27);
  drag={id:event.pointerId,x:event.clientX,y:event.clientY};scheduleCamera();
});
for(const type of ['pointerup','pointercancel','lostpointercapture'] as const)lookSurface.addEventListener(type,()=>{drag=undefined;});
window.addEventListener('keydown',event=>{
  const key=event.key.toLowerCase();
  if(key==='escape'&&interaction){closeInteraction();return;}
  if(key==='escape'&&immersive&&!document.fullscreenElement){void toggleFullscreen();return;}
  if(event.target instanceof HTMLElement&&['INPUT','SELECT','TEXTAREA'].includes(event.target.tagName))return;
  if(event.ctrlKey||event.metaKey||event.altKey)return;
  if(key==='m'){event.preventDefault();if(!event.repeat)void toggleFullscreen();return;}
  if(['e','f','c','q','r'].includes(key)){
    event.preventDefault();if(event.repeat)return;
    if(key==='e'){if(canInteract())openElf();}else if(key==='f'){if(canInteract())openGift();}else if(key==='c')switchCamera(cameraMode==='third'?'first':cameraMode==='first'?'overview':cameraMode==='overview'?'workshop':'third');
    else if(!fixedCamera()){yaw=normalizeHeading(yaw+(key==='q'?15:-15));updateCamera();}
    return;
  }
  const keys:Record<string,Direction>={w:'north',a:'west',s:'south',d:'east',arrowup:'north',arrowleft:'west',arrowdown:'south',arrowright:'east'};
  const direction=keys[key];if(!direction)return;event.preventDefault();
  if(!movementAllowed())return;
  heldWalk.set(key,direction);
  if(event.repeat&&performance.now()-lastWalk<150)return;
  lastWalk=performance.now();
  if(!santa||!event.repeat)walk(direction);
});
window.addEventListener('keyup',event=>heldWalk.delete(event.key.toLowerCase()));
window.addEventListener('blur',()=>{heldWalk.clear();queuedWalk=undefined;});
window.addEventListener('storage',e=>{if(e.key===STORAGE_KEY){stopIdleTimer();stopAuto();demoGeneration++;activeDemo=undefined;blocked=true;endCarry();report('The mission changed in another tab. Reload before continuing.',true);updateUI();}});
document.addEventListener('visibilitychange',()=>{if(document.hidden){stopIdleTimer();heldWalk.clear();queuedWalk=undefined;}else {for(const clip of [carrying,santa])if(clip)clip.painted=performance.now();scheduleIdle();}});
window.addEventListener('resize',()=>updateCamera());
window.addEventListener('pagehide',()=>{stopIdleTimer();stopAuto();demoGeneration++;endCarry(false);if(cameraRAF)cancelAnimationFrame(cameraRAF);view?.dispose();},{once:true});

async function start():Promise<void>{
  updateUI();
  try{state=restore(localStorage);if(state.revision)report('Saved mission restored. Continue operating the supply hub.');}
  catch(error){blocked=true;report('The saved mission is invalid or inaccessible. Use New mission to reset it.',true);$('#save-status').textContent='Local save unavailable';console.error(error);}
  try{
    const layout=await fetch(import.meta.env.BASE_URL+'santa-world.oi.json');
    if(!layout.ok)throw new Error('Missing generated OI layout. Run npm run world:export.');
    const authored:World={workspace:await loadScene(await layout.json())};
    if(new URLSearchParams(location.search).get('layout')==='forma'){
      const response=await fetch(import.meta.env.BASE_URL+'forma-world.json');
      if(!response.ok)throw new Error('Run npm run world:forma to prepare the FormaRust snapshot.');
      world=await fromFormaInitial(await response.json(),authored);
      $('.engine').textContent='FormaRust layout · OI viewport';
    }else {world=authored;}
    yaw=state.heading;pitch=0;
    view=createViewport($('#viewport'),frame(world,state,cameraMode==='first'));switchCamera(cameraMode);
  }catch(error){
    renderError=true;const el=$('#viewport-error');el.hidden=false;el.textContent='Could not initialize the OI WebGL viewport. Enable hardware acceleration or try another browser.';console.error(error);
    if(!world)report(error instanceof Error?error.message:'World declaration failed validation. Mission cannot start.',true);
  }
  if(renderError)$('#scene-status').textContent='3D viewport unavailable';
  updateUI();
  if(phase(state)==='won')report('All presents delivered. Merry Christmas!');
  else if(playMode==='idle'&&!blocked)report(idlePaused?'Automation is paused. Resume when ready.':'Elves and Santa are working automatically. Increase the speed or pause whenever you like.');
}
void start();
