import {workcells} from './workcells.ts';
import {drawMap} from './minimap.ts';
import { WALK_STEP, READY, PIPELINE, STAGES, WORKSHOP_CAMERA, MISSION, ORDERS, START_MINUTES, WORKSHOP, MATERIALS, SHIPMENTS, ELVES } from './scenario.ts';
import './style.css';
import {createViewport,type WorkshopViewport as Viewport} from './viewport.ts';
import { advanceWalk, stepPlayer, observedStock, count, phase, priorityOptions, materialLedger, shipmentStatus, nearSleigh, elapsed, nearbyElf, canTalkToElf, elfPosition } from './game.ts';
import type { Action, GameState, Direction } from './game.ts';
import type { ElfRole } from './scenario.ts';
import { exportScene, frame, nearbyGift } from './world.ts';

import type { World } from './world.ts';
import { STORAGE_KEY } from './persistence.ts';
import { fromFormaInitial, fromOI } from './forma.ts';
import { playerCamera, normalizeHeading, clampPitch, SANTA_EYE_HEIGHT } from './camera.ts';
import type { CameraMode } from './camera.ts';
import {connectWorkshop} from './workshop-client.ts';
import type {Observation,Update} from './workshop.worker.ts';
import type { DemoTask } from './demo.ts';
import { crewProjection } from './crew.ts';
import { planCarry } from './carry.ts';
import { planMotion, walkTime, walkParts } from './motion.ts';
import { composePresentation } from './presentation.ts';
import type { PresentationPlan } from './presentation.ts';
import type { ViewportFrame } from 'open-industries/renderer';
import { nextIdleStep, preparedCount, idleDelay, workshopStep } from './idle.ts';
import type { IdleSpeed } from './idle.ts';

const root=document.querySelector<HTMLElement>('#app')!;
let blocked=false,renderError=false,resetting=false;
let batchPending=false;
root.textContent='Starting the workshop…';
const workshop=connectWorkshop(update=>{
  if(blocked||resetting)return;
  progress=0;tickStart=performance.now();
  commit({type:'tick'},update);
},error=>{
  blocked=true;
  if(root.querySelector('#message')){
    stopIdleTimer();report(error.message+' Reload to restart the workshop.',true);updateUI();
  }else root.textContent=error.message;
});
function observed(snapshot:Observation):GameState{
  return {...snapshot.state,[observedStock]:snapshot.stock};
}
let snapshot=await workshop.restore(null).catch(error=>{
  root.textContent='Could not start the workshop. '+error.message;
  throw error;
});
root.innerHTML=`
  <header class="topbar">
    <div class="brand"><span class="brand-icon">✦</span><div><h1>Santa Simulator</h1><p>Christmas Eve • Supply chain operations</p></div></div>
    <div class="header-right"><div class="play-mode" role="group" aria-label="Play mode"><button data-play-mode="idle" class="quiet" aria-pressed="true">Idle</button><button data-play-mode="demo" class="quiet" aria-pressed="false">Guided</button><button data-play-mode="detailed" class="quiet" aria-pressed="false">Detailed</button></div><button data-command="reset" class="quiet">New mission</button></div>
  </header>
  <section class="stats" aria-label="Mission status">
    <div><span>Gifts loaded</span><strong id="loaded"></strong><div class="meter"><i id="progress"></i></div></div>
    <div><span>Shipments received</span><strong id="received"></strong></div>
    <div><span>Materials in stock</span><strong id="waiting"></strong></div>
    <div><span>Time until midnight</span><strong id="clock">—</strong></div>
  </section>
  <section class="card demo-task" id="guided-task" aria-label="Next objective">
    <div class="demo-progress" aria-label="Mission objectives"><span data-stage="prepare">1 · Prepare</span><span data-stage="load">2 · Load</span><span class="demo-tag">Guided demo</span></div>
    <div class="demo-task-body"><div><h2 id="demo-title">Ask the elves to prepare the gifts</h2><p id="demo-detail">Receive raw materials, assemble gifts and load the sleigh.</p></div><button class="primary" data-command="demo-next" id="demo-next" disabled>Prepare gifts</button><div id="idle-controls" hidden><div class="idle-speed" role="group" aria-label="Work speed" title="Change elf work and travel speed. Santa keeps his own pace."><button class="quiet" data-idle-speed="1" aria-pressed="true">1×</button><button class="quiet" data-idle-speed="2" aria-pressed="false">2×</button><button class="quiet" data-idle-speed="4" aria-pressed="false">4×</button></div><button class="secondary" data-command="idle-pause" id="idle-pause" disabled>Pause</button></div></div>
    <div id="idle-pipeline" hidden aria-label="Gift production progress"><div><span>Gifts prepared</span><strong id="idle-prepared">0 / ${ORDERS.length}</strong><div class="meter"><i id="idle-meter"></i></div></div><div><span>In production</span><strong id="idle-producing">0</strong></div><div><span>Ready to load</span><strong id="idle-ready">0</strong></div><div><span>Automation</span><strong id="idle-status">Running</strong></div></div>
    <p id="demo-feedback" role="status" aria-live="polite">Walk freely while the elves work.</p>
  </section>
  <section class="card workshop manual-only">
      <div class="card-head"><div><h2>North Pole Supply Hub</h2><p id="workshop-subtitle">Receive, assemble, wrap, dispatch.</p></div><span class="tag" id="base-tag">AT HUB</span></div>
      <div class="inventory" id="inventory"></div>
      <div class="actions"><button class="primary" data-command="shift">Advance shift <span>${MISSION.shift} min</span></button><button class="secondary" data-command="auto" aria-pressed="false">Run workshop</button><button class="secondary" data-command="load">Load sleigh <span>${MISSION.load} min</span></button></div>
    </section>
  <div class="layout">
    <section class="scene card" id="game-scene">
      <div class="card-head"><div><h2>Santa’s workshop</h2><p id="current-location">Santa is at the North Pole Supply Hub</p></div><div class="view-controls" role="group" aria-label="Camera mode"><button data-camera="first" class="quiet" aria-pressed="false">Santa POV</button><button data-camera="third" class="quiet" aria-pressed="true">Third person</button><button data-camera="workshop" class="quiet" aria-pressed="false">Workshop</button><button data-camera="overview" class="quiet" aria-pressed="false">Management</button><button id="fullscreen-button" class="quiet fullscreen-button" data-command="fullscreen" aria-pressed="false" title="Fullscreen (M)"><span aria-hidden="true" class="fullscreen-icon">⛶</span> <span id="fullscreen-text">Fullscreen</span></button></div></div>
      <div class="viewport-wrap" data-mode="third">
        <div id="viewport" aria-label="Interactive 3D Christmas workshop"></div><div id="look-surface" aria-label="Drag to look around Santa" role="presentation"></div>
        <div class="flight-stats"><span id="hud-cargo"></span><span id="hud-time"></span></div>
        <div class="mini-map">
          <button type="button" id="map-toggle" aria-expanded="true" aria-controls="mini-canvas map-key"><span>Workshop map</span><b>↑ N</b></button>
          <canvas id="mini-canvas" width="512" height="320" aria-label="North-up workshop map. Red arrow marks Santa. Dotted lines show elf routes."></canvas>
          <ol id="map-key" class="map-key" aria-label="Workcells"></ol>
        </div>
        <div id="viewport-error" hidden></div>
        <div class="viewport-label"><span class="dot"></span><span id="map-location">North Pole Supply Hub</span><span id="camera-label">Third person</span></div>
        <div id="crosshair" hidden aria-hidden="true">+</div><div id="demo-toast" class="demo-toast" hidden role="status"></div>
        <div class="nearby-actions" id="nearby-actions"><button class="secondary" data-command="talk" hidden></button><button class="secondary" data-command="inspect" hidden></button><span id="nearby-hint">Approach an elf or wrapped gift.</span></div>
        <div id="interaction-panel" class="interaction-panel" role="region" aria-label="Nearby interaction" hidden>
          <div class="interaction-head"><div><h3 id="interaction-title"></h3><p id="interaction-detail"></p></div><button data-command="close-interaction" class="quiet" aria-label="Close interaction">×</button></div>
          <div id="elf-interaction" hidden><label for="local-priority">Next job priority</label><select id="local-priority"></select><button data-command="assign-elf" class="primary">Assign priority</button></div>
          <div id="gift-interaction" hidden><dl><dt>Recipient</dt><dd id="gift-recipient"></dd><dt>Contents</dt><dd id="gift-contents"></dd></dl></div>
          <p id="interaction-result" role="status"></p>
        </div>
        <span class="hint" id="view-hint">WASD / arrows · Drag or Q/R to look · E talk · F inspect</span>
        <div class="walk-pad" aria-label="Walk Santa"><button data-walk="north" aria-label="Walk forward">↑</button><button data-walk="west" aria-label="Walk left">←</button><button data-walk="south" aria-label="Walk backward">↓</button><button data-walk="east" aria-label="Walk right">→</button></div>
      </div>
      <div class="scene-footer"><span>✦ December 24</span><span id="scene-status">Waiting for workshop orders</span><span id="player-position"></span><button class="quiet" data-command="export">Export OI scene</button></div>
    </section>
    <aside class="stages card">
      <div class="card-head"><div><h2>Gift production</h2><p>Orders at each stage</p></div></div>
      <div id="stage-list" class="stage-list"></div>
    </aside>
  </div>
  <div class="operations manual-only">
    <section class="card"><div class="card-head"><div><h2>Elf crew</h2><p>Choose what each elf handles next. Active jobs finish first.</p></div></div><div class="elf-list" id="elf-list">${ELVES.map(e=>`<div class="elf-row"><div class="elf-avatar" style="--elf:${e.color}">✦</div><div class="elf-details"><b>${e.name} · ${e.title}</b><small id="job-${e.role}">Idle</small></div><label>Priority<select id="priority-${e.role}" data-role="${e.role}">${priorityOptions(e.role).map(o=>`<option value="${o.id}">${o.label}</option>`).join('')}</select></label></div>`).join('')}</div></section>
    <section class="card"><div class="card-head"><div><h2>Material ledger</h2><p>Finite units; allocated includes materials in finished gifts.</p></div></div><div class="table-scroll"><table><thead><tr><th>Material</th><th>Incoming</th><th>Dock</th><th>Stock</th><th>Allocated</th></tr></thead><tbody id="material-list"></tbody></table></div></section>
    <section class="card"><div class="card-head"><div><h2>Inbound shipments</h2><p>Arriving from suppliers throughout the shift</p></div></div><div class="shipments" id="shipments"></div></section>
  </div>
  <section class="card manifest manual-only"><div class="card-head"><div><h2>Gift order manifest</h2><p>Track each gift from production to the sleigh.</p></div><span class="tag">${ORDERS.length} ORDERS</span></div><div class="table-scroll"><table><thead><tr><th>Recipient</th><th>Gift</th><th>Status</th></tr></thead><tbody id="order-list"></tbody></table></div></section>
  <div class="bottom-grid manual-only">
    <section class="card mission">
      <div class="card-head"><div><h2>Mission log</h2><p id="save-status">Local save ready</p></div></div>
      <div class="message" id="message" role="status" aria-live="polite">Welcome, Santa! Set your elves’ priorities and advance the workshop shift.</div>
      <ol id="log" aria-label="Recent activity"></ol>
    </section>
  </div>
  <footer><span class="engine"><i></i> FormaRust · OI 3D viewport</span> · Simulated holiday logistics · No external account required</footer>
`;
const $=<T extends HTMLElement=HTMLElement>(s:string):T=>root.querySelector<T>(s)!;
let state=observed(snapshot), world:World|undefined, view:Viewport|undefined;

type PlayMode='idle'|'demo'|'detailed';
const requestedMode=new URLSearchParams(location.search).get('mode');
let playMode:PlayMode=requestedMode==='detailed'?'detailed':requestedMode==='guided'||requestedMode==='demo'?'demo':'idle';
const IDLE_PREFS_KEY='santa-simulator:calm-idle-preferences';
let idleSpeed:IdleSpeed=1,idlePaused=false;
let clockRunning=false;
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
let carrying:MotionTrack|undefined,cameraDirty=false;
// Manual shortcuts retain their batch clips. Autonomous work is sampled from Rust jobs.
let crew:ReturnType<typeof crewProjection>|undefined;
let tickStart=0,tickLength=1,progress=0,lastPaint=0;
function refreshCrew(previous?:GameState):void{
  crew=undefined;
  if(world&&(playMode==='idle'||autoRunning||Object.values(state.jobs).some(j=>j?.transfer))){
    try{crew=crewProjection(world,state,previous);}
    catch(error){console.error('Could not project crew routes. Showing saved poses.',error);}
  }
  const viewport=$('#viewport');
  const tracks=crew?.tracks??[];
  viewport.dataset.transfers=String(tracks.length);
  if(tracks.length)viewport.dataset.carrying=tracks.some(t=>t.plan.loading)?'loading':'dispatch';
  else if(!carrying)delete viewport.dataset.carrying;
}
let savedState=state,lastCheckpoint=0,savedRaw:string|null=null;
let walkingSince:number|undefined,previousTick=0,strideDistance=0;
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
const heldWalk=new Map<string,Direction>();
let displayed:ViewportFrame|undefined;
let guidedMotion:Promise<void>=Promise.resolve();
let demoGeneration=0;
root.dataset.playMode=playMode;
let cameraMode:CameraMode=playMode==='idle'?'workshop':'third', yaw=state.heading, pitch=0;
let interaction:{kind:'elf';role:ElfRole}|{kind:'gift';id:string}|undefined;
let nearestElf:ElfRole|undefined,nearestGift:ReturnType<typeof nearbyGift>;
let drag:{id:number;x:number;y:number}|undefined, cameraRAF=0;
let autoRunning=false;
let lastWalk=0;
const history:string[]=[];
function report(text:string,error=false):void {
  $('#message').textContent=text; $('#message').classList.toggle('error',error);
  $('#demo-feedback').textContent=text;$('#demo-feedback').classList.toggle('error',error);
}
function ready():boolean {return !!world && !blocked && !resetting && !!view;}
function controlsReady():boolean{return ready()&&!activeDemo&&!carrying;}
function movementAllowed():boolean{return ready();}
function canInteract():boolean{return movementAllowed();}
function canOperate(action:Action):boolean{
  if(action.type==='tick')return ready();
  if(action.type==='walk'||action.type==='priority')return canInteract();
  return ready()&&!carrying&&!autoRunning&&!batchPending;
}
function updatePosition():void{
  $('#player-position').textContent=`Santa: ${state.player[0].toFixed(1)}, ${state.player[2].toFixed(1)} m · ${nearSleigh(state)?'Near sleigh':'Walking'}`;
}
function updateUI():void {
  const cargo=count(state,MISSION.cargo);
  const missionPhase=phase(state);
  $('#loaded').innerHTML=`${cargo} <small>/ ${ORDERS.length}</small>`;
  $('#progress').style.width=`${cargo/ORDERS.length*100}%`;
  $('#received').innerHTML=`${state.received.length} <small>/ ${SHIPMENTS.length}</small>`;
  const ledger=materialLedger(state);
  $('#waiting').textContent=String(ledger.reduce((total,item)=>total+item.stock,0));
  $('#clock').textContent=`${Math.floor(state.minutes/60)}h ${String(state.minutes%60).padStart(2,'0')}m`;
  $('#hud-cargo').textContent='Sleigh  '+cargo+' / '+ORDERS.length;
  $('#hud-time').textContent=$('#clock').textContent+' left';
  $('#clock').classList.toggle('urgent',state.minutes<=20);
  $('#map-location').textContent=WORKSHOP.name;
  updatePosition();
  $('#scene-status').textContent=renderError?'3D viewport unavailable':carrying?.plan.kind==='load'?'Loading sleigh…':missionPhase==='won'?'Sleigh loaded!':missionPhase==='lost'?'Mission ended — not enough time':`${START_MINUTES-state.minutes} simulated minutes elapsed`;
  const guided=playMode!=='detailed',idle=playMode==='idle';
  $('#stage-list').innerHTML=PIPELINE.map(id=>{
    const {color,label}=STAGES[id];
    return `<div class="stage-row"><span class="stage-count" style="--stage:${color}">${count(state,id)}</span><b>${label}</b></div>`;
  }).join('');
  $('#inventory').innerHTML=PIPELINE.map(id=>{
    const {color,label}=STAGES[id];
    return `<div><span class="inventory-mark" style="--mark:${color}"></span><span>${label}</span><strong>${count(state,id)}</strong></div>`;
  }).join('');
  for(const actionType of ['shift','load'] as const) {
    $<HTMLButtonElement>(`[data-command="${actionType}"]`).disabled=!!activeDemo||!canOperate({type:actionType})||!snapshot[actionType];
  }
  const canWork=!activeDemo&&ready()&&!carrying&&missionPhase==='playing';
  if(!canWork&&autoRunning)stopAuto();
  const auto=$<HTMLButtonElement>('[data-command="auto"]');auto.disabled=!canWork;auto.textContent=autoRunning?'Pause workshop':'Run workshop';auto.setAttribute('aria-pressed',String(!!autoRunning));
  for(const e of ELVES){
    const select=$<HTMLSelectElement>(`#priority-${e.role}`);select.value=state.priorities[e.role];select.disabled=!canInteract()||missionPhase!=='playing';
    const job=state.jobs[e.role],order=ORDERS.find(o=>o.id===job?.id);
    $(`#job-${e.role}`).textContent=job?`${job.transfer?job.transfer+' · ':''}${order?order.recipient:job.id} · ${job.remaining}m remaining`:'Idle / waiting for inputs';
  }
  $('#material-list').innerHTML=ledger.map(m=>`<tr><td><span class="swatch" style="background:${MATERIALS.find(x=>x.id===m.id)!.color}"></span>${MATERIALS.find(x=>x.id===m.id)!.name}</td><td>${m.transit}</td><td>${m.dock+m.receiving}</td><td class="stock-number">${m.stock}</td><td>${m.allocated} / ${m.total}</td></tr>`).join('');
  $('#shipments').innerHTML=SHIPMENTS.map(q=>{const status=shipmentStatus(state,q.id);return `<div><span><b>${q.id} · ${q.name}</b><small>${MATERIALS.filter(m=>q.contents[m.id]).map(m=>`${q.contents[m.id]} ${m.name.toLowerCase()}`).join(' · ')}</small></span><span class="order-status" data-status="${status}">${status==='transit'?`ETA ${q.arrival-elapsed(state)}m`:status}</span></div>`;}).join('');
  $('#order-list').innerHTML=ORDERS.map(o=>`<tr><td><b>${o.recipient}</b></td><td>${o.name}</td><td><span class="order-status" data-status="${state.gifts[o.id]}">${STAGES[state.gifts[o.id]].detail}</span></td></tr>`).join('');
  root.querySelectorAll<HTMLButtonElement>('[data-walk]').forEach(b=>b.disabled=!movementAllowed());
  $<HTMLButtonElement>('[data-command="export"]').disabled=!world;
  root.querySelectorAll<HTMLButtonElement>('[data-camera]').forEach(b=>{b.disabled=!view;b.setAttribute('aria-pressed',String(b.dataset.camera===cameraMode));});
  root.querySelectorAll<HTMLButtonElement>('[data-play-mode]').forEach(b=>{b.disabled=!!activeDemo||!!carrying;b.setAttribute('aria-pressed',String(b.dataset.playMode===playMode));});
  $<HTMLButtonElement>('[data-command="reset"]').disabled=!!activeDemo||!!carrying;
  $('#idle-pipeline').hidden=!idle;
  $('#idle-controls').hidden=!idle;
  const next=$<HTMLButtonElement>('#demo-next');
  if(idle){
    const step=nextIdleStep(state),prepared=preparedCount(state);
    const terminal=!step.action&&!carrying;
    $('#demo-title').textContent=carrying?motionTitle(carrying.plan):terminal?step.title:idlePaused?'Automation paused':step.title;
    $('#demo-detail').textContent=idlePaused?'All jobs are paused. Santa can still explore.':
      carrying?.plan.kind==='load'?'The elves are stowing gifts. Keep exploring the workshop.':
      carrying?'The crew is preparing the next batch.':step.detail;
    $('#idle-prepared').textContent=`${prepared} / ${ORDERS.length}`;
    $('#idle-meter').style.width=`${prepared/ORDERS.length*100}%`;
    $('#idle-producing').textContent=String(ORDERS.length-prepared-count(state,MISSION.initial));
    $('#idle-ready').textContent=String(count(state,READY));
    $('#idle-status').textContent=blocked?'Reload needed':terminal?'Finished':idlePaused?'Paused':!ready()?'Starting':interaction?'Talking':`Running · ${idleSpeed}×`;
    const pause=$<HTMLButtonElement>('#idle-pause');
    pause.textContent=idlePaused?'Resume':'Pause';pause.disabled=!ready()||!step.action;
    pause.setAttribute('aria-pressed',String(idlePaused));
    root.querySelectorAll<HTMLButtonElement>('[data-idle-speed]').forEach(b=>{
      b.setAttribute('aria-pressed',String(Number(b.dataset.idleSpeed)===idleSpeed));b.disabled=terminal;
    });
    $('#idle-controls').hidden=terminal;
    next.hidden=!terminal;next.textContent='Play again';next.disabled=!controlsReady();
  }else if(guided){
    const task=activeDemo??snapshot.demo;
    $('#demo-title').textContent=task.title;$('#demo-detail').textContent=task.detail;
    next.hidden=false;next.textContent=activeDemo?'Working…':task.button;next.disabled=!controlsReady();
    for(const stage of ['prepare','load'] as const){
      const node=$(`[data-stage="${stage}"]`);
      const prepared=preparedCount(state)===ORDERS.length;
      node.classList.toggle('complete',stage==='prepare'?prepared:missionPhase==='won');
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
function stopIdleTimer():void{
  if(!clockRunning)return;
  progress=Math.max(progress,Math.min(1,(performance.now()-tickStart)/tickLength));
  clockRunning=false;
  workshop.clock(0);
}
/** The main thread interpolates published poses. Only the worker advances time. */
function scheduleIdle():void{
  const step=((playMode==='idle'&&!idlePaused)||autoRunning)&&ready()&&!document.hidden&&workshopStep(state);
  if(!step)return stopIdleTimer();
  if(clockRunning)return;
  tickLength=idleDelay(step,idleSpeed);
  tickStart=performance.now()-tickLength*progress;
  clockRunning=true;
  workshop.clock(tickLength,progress);
  scheduleFrame();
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
function stopAuto():void {if(autoRunning)stopIdleTimer();autoRunning=false;}
function visibleElf(s:GameState,role:ElfRole){
  return displayed?.instances.find(i=>i.id==='elf-'+role)?.pose.position??elfPosition(s,role);
}
function updateInteraction():void{
  nearestElf=canInteract()?nearbyElf(state,visibleElf):undefined;
  nearestGift=canInteract()&&world?nearbyGift(world,state):undefined;
  const talk=$<HTMLButtonElement>('[data-command="talk"]'),inspect=$<HTMLButtonElement>('[data-command="inspect"]');
  talk.hidden=!nearestElf;inspect.hidden=!nearestGift;
  talk.textContent=nearestElf?`E · Talk to ${ELVES.find(e=>e.role===nearestElf)!.name}`:'';
  inspect.textContent=nearestGift?'F · Read gift label':'';
  $('#nearby-hint').hidden=!!nearestElf||!!nearestGift||fixedCamera()||!movementAllowed();
  if(interaction?.kind==='elf'){
    const role=interaction.role;
    if(!canInteract()||!canTalkToElf(state,role,visibleElf))closeInteraction();
    else $('#interaction-detail').textContent=$(`#job-${role}`).textContent;
  }else if(interaction?.kind==='gift'&&nearestGift?.id!==interaction.id)closeInteraction();
}
function closeInteraction():void{
  interaction=undefined;$('#interaction-panel').hidden=true;$('#interaction-result').textContent='';scheduleIdle();if(playMode==='idle'&&!idlePaused&&ready()&&nextIdleStep(state).action)$('#idle-status').textContent=`Running · ${idleSpeed}×`;
}
function openElf():void{
  updateInteraction();
  if(interaction?.kind==='elf'){closeInteraction();return;}
  if(!nearestElf){report('Walk closer to an elf to talk.',true);return;}
  const elf=ELVES.find(e=>e.role===nearestElf)!;
  // Face the nearby elf when starting a conversation; this changes only the camera.
  if(!fixedCamera()){
    const position=visibleElf(state,elf.role),dx=position[0]-state.player[0],dz=position[2]-state.player[2],range=Math.hypot(dx,dz);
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
  updateInteraction();
  if(interaction?.kind==='gift'){closeInteraction();return;}
  if(!nearestGift){report('Approach a wrapped present to inspect its label.',true);return;}
  const gift=nearestGift;interaction={kind:'gift',id:gift.id};$('#interaction-title').textContent='Gift label';
  $('#interaction-detail').textContent=gift.id;
  $('#gift-recipient').textContent=gift.recipient;$('#gift-contents').textContent=gift.name;
  $('#interaction-result').textContent='';$('#elf-interaction').hidden=true;$('#gift-interaction').hidden=false;$('#interaction-panel').hidden=false;scheduleIdle();if(playMode==='idle'&&!idlePaused)$('#idle-status').textContent='Talking';
}
const fixedCamera=()=>cameraMode==='overview'||cameraMode==='workshop';
const mapCanvas=$<HTMLCanvasElement>('#mini-canvas');
for(const cell of workcells){
  const entry=document.createElement('li');
  entry.textContent=cell.name;
  $('#map-key').append(entry);
}
function updateMap():void{
  if(displayed)drawMap(mapCanvas,displayed,fixedCamera()?state.heading:yaw,crew);
}
$('#map-toggle').addEventListener('click',()=>{
  mapCanvas.hidden=!mapCanvas.hidden;
  $('#map-toggle').setAttribute('aria-expanded',String(!mapCanvas.hidden));
  updateMap();
});
function updateCamera():void {
  updateMap();
  if(!view)return;
  if(cameraMode==='workshop'){
    view.setCamera(WORKSHOP_CAMERA.eye,WORKSHOP_CAMERA.target);
  }else if(cameraMode==='first'||cameraMode==='third'){
    const player=state.player;
    const pose=playerCamera(player,cameraMode,yaw,pitch);view.setCamera(pose.position,pose.target);
  }else{
    const host=$('#viewport'),scale=Math.max(1,1.4/(host.clientWidth/host.clientHeight));
    view.setCamera([46*scale,49*scale,48*scale],[0,0,0]);
  }
}
function scheduleFrame():void{
  if(!cameraRAF)cameraRAF=requestAnimationFrame(renderTick);
}
function scheduleCamera():void{
  cameraDirty=true;
  scheduleFrame();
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
function persist(next:GameState):void{
  if(localStorage.getItem(STORAGE_KEY)!==savedRaw)throw new Error('Another tab changed the saved mission. Reload before continuing.');
  const raw=JSON.stringify(next);
  localStorage.setItem(STORAGE_KEY,raw);
  savedRaw=raw;
  savedState=next;
  lastCheckpoint=performance.now();
}
function checkpoint():void{
  if(blocked||savedState===state)return;
  try{persist(state);}
  catch(error){
    blocked=true;state=savedState;heldWalk.clear();walkingSince=undefined;
    $('#viewport').removeAttribute('data-walking');
    report(error instanceof Error?error.message:'Could not save movement.',true);
    projectView();updateUI();
  }
}
/** Update only Santa in the most recent OI presentation. Workshop changes refresh it separately. */
function drawPlayer(moving:boolean):void{
  if(!displayed||!view)return;
  const stride=moving?Math.sin(strideDistance*2*Math.PI/.7):0;
  displayed={...displayed,revision:String(state.revision),instances:displayed.instances.map(i=>
    i.id!=='santa-player'?i:{...i,pose:{...i.pose,position:state.player,rotation:[0,state.heading,0],parts:walkParts(i,stride)}})};
  view.setFrame(displayed);updateMap();
}
function integrateWalk(ms:number):void{
  const before=state;
  state=advanceWalk(state,heldWalk.values(),ms,fixedCamera()?undefined:yaw);
  if(before!==state)strideDistance+=Math.hypot(state.player[0]-before.player[0],state.player[2]-before.player[2]);
  drawPlayer(before!==state);
}
/** Sample the crew and current input before a single camera and viewport draw. */
function renderTick(time:number):void{
  cameraRAF=0;
  if(carrying)tickPresentation(time);
  if(crew&&clockRunning&&!reducedMotion.matches&&time-lastPaint>=50){
    lastPaint=time;
    progress=Math.min(1,Math.max(0,(time-tickStart)/tickLength));
    projectView();
  }
  if(walkingSince!==undefined&&movementAllowed()){
    if(time>previousTick){
      integrateWalk(time-previousTick);
      previousTick=time;
    }
    if(time-lastCheckpoint>=500){
      checkpoint();
      updatePosition();
    }
    if(!fixedCamera())cameraDirty=true;
  }
  if(cameraDirty){cameraDirty=false;updateCamera();}
  if(carrying||walkingSince!==undefined||(crew&&clockRunning&&!reducedMotion.matches))scheduleFrame();
}
function step(direction:Direction):void{
  if(!movementAllowed())return;
  try{
    const result=stepPlayer(state,fixedCamera()?{type:'walk',direction}:{type:'walk',direction,viewHeading:yaw});
    state=result.state;checkpoint();projectView();if(!fixedCamera())updateCamera();updateUI();
    if(!blocked&&$('#message').classList.contains('error'))report('Walking through Santa’s workshop.');
  }catch(error){report(String(error),true);}
}
function pressMovement(key:string,direction:Direction):void{
  if(!movementAllowed()||document.hidden||heldWalk.has(key))return;
  heldWalk.set(key,direction);
  if(reducedMotion.matches){step(direction);return;}
  if(walkingSince===undefined){
    walkingSince=previousTick=lastCheckpoint=performance.now();
    strideDistance=0;
    $('#viewport').dataset.walking='true';
    if(interaction)closeInteraction();
  }
  scheduleFrame();
}
function releaseMovement(key:string,cancel=false):void{
  if(!heldWalk.has(key))return;
  // Give even a tap shorter than a display frame a small, bounded movement.
  if(!cancel&&walkingSince!==undefined&&previousTick===walkingSince&&movementAllowed())
    integrateWalk(Math.max(1000/60,performance.now()-previousTick));
  heldWalk.delete(key);
  if(!heldWalk.size)stopWalking();
}
function stopWalking():void{
  if(walkingSince===undefined)return;
  walkingSince=undefined;
  $('#viewport').removeAttribute('data-walking');
  checkpoint();
  drawPlayer(false);
  if(!fixedCamera())updateCamera();
  updatePosition();updateInteraction();
}
function projectView():void {
  if(!world||!view)return;
  try{
    const base=crew?.at(reducedMotion.matches?0:progress)??carrying?.plan.after??frame(world,state);
    displayed=composePresentation(base,carrying,undefined,cameraMode==='first');
    drawPlayer(walkingSince!==undefined);
    renderError=false;$('#viewport-error').hidden=true;
  }
  catch(error){renderError=true; const el=$('#viewport-error');el.hidden=false;el.textContent='3D view could not update. Mission state is still saved. Reload to reconnect the viewport.';console.error(error);}
}
function motionTitle(plan:PresentationPlan):string{
  if('moves' in plan)return plan.loading?'Elves are loading the sleigh':`${ELVES.find(e=>e.role===plan.moves[0].role)!.name} is carrying wrapped gifts`;
  return 'Elves are moving to their workstations';
}
function updateMotionLabel():void{
  const toast=$('#demo-toast');
  const active=carrying;
  if(active){toast.hidden=false;toast.textContent=motionTitle(active.plan);}
  else if(!activeDemo)toast.hidden=true;
}
function finishWork():void{
  const clip=carrying;
  carrying=undefined;
  $('#viewport').removeAttribute('data-carrying');
  updateMotionLabel();
  clip?.resolve();
}
function endCarry(render=true):void{
  finishWork();
  if(render){projectView();updateUI();}
}
function tickPresentation(time:number):void{
  if(!carrying)return;
  if(renderError||reducedMotion.matches){endCarry();return;}
  if(document.hidden)carrying.painted=time;
  else if(time-carrying.painted>=65){
    carrying.sample=Math.min(carrying.plan.duration,carrying.sample+Math.min(95,time-carrying.painted));
    carrying.painted=time;
    if(carrying.sample>=carrying.plan.duration){finishWork();updateUI();}
    projectView();
  }
}
function beginCarry(plan:PresentationPlan):void{
  if(!view||renderError||reducedMotion.matches||plan.kind==='walk')return;
  const completion=new Promise<void>(resolve=>{
    carrying={plan,sample:0,painted:performance.now(),resolve};
    $('#viewport').dataset.carrying='moves' in plan?(plan.loading?'loading':'dispatch'):plan.kind;
  });
  if(activeDemo)guidedMotion=completion;
  updateMotionLabel();
  scheduleFrame();
}
async function run(action:Action):Promise<boolean>{
  if(!canOperate(action)||action.type==='walk'||action.type==='tick')return false;
  try{
    if(action.type==='priority'&&action.via==='nearby'&&!canTalkToElf(state,action.role,visibleElf))
      throw new Error('Walk closer to the elf before assigning a priority.');
    const command=action.type==='priority'?{...action,via:undefined}:action;
    const batch=action.type==='shift'||action.type==='load';
    if(batch)batchPending=true;
    let update:Update;
    try{update=await workshop.action(command);}
    finally{if(batch)batchPending=false;}
    if(blocked||resetting)return false;
    return commit(action,update);
  }catch(error){
    const message=error instanceof Error?error.message:'Action failed.';
    report(message,true);if(interaction)$('#interaction-result').textContent=message;
    return false;
  }
}

/** Merge with the latest local pose, including movement since the request was posted. */
function commit(action:Exclude<Action,{type:'walk'}>,result:Update):boolean {
  const before=state;
  const next={...observed(result),player:before.player,heading:before.heading,revision:before.revision+1};
  try{persist(next);}
  catch(error){
    blocked=true;stopIdleTimer();stopAuto();updateUI();
    report(String(error)+' Reload before continuing.',true);return false;
  }
  state=next;snapshot=result;
  try{
    const status=phase(state);
    const message=status==='won'?'All presents loaded. Merry Christmas!':status==='lost'?'Not enough time to finish the mission. Start a new mission to try again.':result.message;
    if(action.type!=='tick'){
      history.unshift(result.message,...result.events.slice().reverse());
      history.splice(12);report(message);
    }
    if(action.type==='tick'&&result.events.length){
      history.unshift(...result.events.slice().reverse());history.splice(12);report(status==='playing'?history[0]:message);
    }
    $('#save-status').textContent='Mission saved locally';
    // Commit first. These temporary poses only visualize the accepted transition; exports and saves stay canonical.
    if(action.type==='tick')refreshCrew(before);
    else if(action.type==='shift'||action.type==='load'){
      progress=0;refreshCrew();
      if(world&&!crew&&!Object.values(before.jobs).some(j=>j?.transfer)){
        try{const plan=planCarry(world,before,state,action)??planMotion(world,before,state,action);if(plan)beginCarry(plan);}
        catch(error){console.error('Presentation motion unavailable; showing committed state.',error);}
      }
    }
    projectView();if(!fixedCamera())updateCamera();updateUI();return true;
  }catch(error){const message=error instanceof Error?error.message:'Action failed.';report(message,true);if(interaction)$('#interaction-result').textContent=message;return false;}
}
/** Each displayed shortcut is a short sequence of existing, validated actions.
 * Release controls even when a storage conflict interrupts a step; every accepted action is individually saved.
 */
async function runDemo():Promise<void>{
  if(!controlsReady()||playMode!=='demo')return;
  const task=snapshot.demo;
  if(task.kind==='complete'||task.kind==='restart'){resetMission();return;}
  stopAuto();closeInteraction();activeDemo=task;const generation=++demoGeneration;updateUI();
  report(task.kind==='prepare'?'The elves are preparing gifts.':'The elves are loading the sleigh.');
  try{
    let completed=true;
    const toast=$('#demo-toast');
    for(const action of task.actions){
      if(generation!==demoGeneration||!ready()){completed=false;break;}
      toast.hidden=false;
      toast.textContent=action.type==='shift'?'✦ Workshop fast-forward':'✦ Loading the sleigh';
      if(generation!==demoGeneration||!ready()||!(await run(action))){completed=false;break;}
      // Finish any scripted cargo transfer before starting the next canonical action.
      await guidedMotion;
      await new Promise<void>(resolve=>setTimeout(resolve,action.type==='shift'?180:320));
    }
    if(completed&&generation===demoGeneration&&phase(state)==='playing'){
      if(task.kind==='prepare')report('All gifts are wrapped and labelled. The sleigh is ready to load.');
    }
  }finally{
    $('#demo-toast').hidden=true;if(generation===demoGeneration){activeDemo=undefined;updateUI();}
  }
}
function setPlayMode(mode:PlayMode):void{
  if(activeDemo||carrying)return;
  stopIdleTimer();stopAuto();playMode=mode;root.dataset.playMode=mode;if(mode==='idle'){idlePaused=false;saveIdlePrefs();}
  progress=0;refreshCrew();projectView();closeInteraction();updateUI();
  report(mode==='idle'?'Elves work automatically. Walk freely or adjust their pace.':mode==='demo'?'Prepare gifts and load the sleigh.':'Set priorities, advance shifts and load the sleigh.');
}
async function resetMission():Promise<void>{
  if(resetting)return;
  if(!confirm('Start a new Christmas Eve mission? This will replace the local save.'))return;
  try{stopIdleTimer();stopAuto();idlePaused=false;saveIdlePrefs();clearMovement();resetting=true;
    const fresh=await workshop.restore(null);
    const next=observed(fresh),raw=JSON.stringify(next);
    localStorage.setItem(STORAGE_KEY,raw);savedRaw=raw;snapshot=fresh;resetting=false;
    savedState=state=next;yaw=state.heading;pitch=0;closeInteraction();blocked=false;history.length=0;progress=0;refreshCrew();report(playMode==='idle'?'New mission started. Automation is running.':'New mission started. Ask the elves to prepare gifts.');$('#save-status').textContent='Mission saved locally';projectView();updateCamera();updateUI();}
  catch(error){resetting=false;blocked=true;report('Could not reset the local save.',true);console.error(error);}
}
root.addEventListener('click',async event=>{
  const button=(event.target as HTMLElement).closest<HTMLButtonElement>('button');
  if(!button||button.disabled)return;
  if(button.dataset.camera){switchCamera(button.dataset.camera as CameraMode);return;}
  if(button.dataset.command==='fullscreen'){void toggleFullscreen();return;}
  if(button.dataset.command==='idle-pause'){toggleIdlePause();return;}
  if(button.dataset.idleSpeed){setIdleSpeed(Number(button.dataset.idleSpeed) as IdleSpeed);return;}
  if(button.dataset.walk){
    // Pointer presses already moved on contact. Keep keyboard and assistive activation.
    if(event.detail===0&&!(event instanceof PointerEvent&&event.pointerType))step(button.dataset.walk as Direction);
    return;
  }
  const command=button.dataset.command;
  if(activeDemo&&!['talk','inspect','close-interaction','assign-elf','export'].includes(command??''))return;
  if(button.dataset.playMode){setPlayMode(button.dataset.playMode as PlayMode);return;}
  switch(button.dataset.command){
    case 'demo-next':if(playMode==='idle')resetMission();else void runDemo();break;
    case 'shift':case 'load':run({type:button.dataset.command});break;
    case 'auto':
      if(autoRunning)stopAuto();else autoRunning=true;
      refreshCrew();projectView();updateUI();break;
    case 'talk':openElf();break;
    case 'inspect':openGift();break;
    case 'close-interaction':closeInteraction();break;
    case 'assign-elf':if(interaction?.kind==='elf'){
      const role=interaction.role,priority=$<HTMLSelectElement>('#local-priority').value;
      const assigned=await run({type:'priority',role,priority,via:'nearby'});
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
const pad=$('.walk-pad');
let padPointer:number|undefined;
let padRepeat:ReturnType<typeof setInterval>|undefined;
function releasePad(cancel=false):void{
  padPointer=undefined;
  releaseMovement('pad',cancel);
  clearInterval(padRepeat);
  padRepeat=undefined;
}
function clearMovement():void{
  releasePad(true);
  heldWalk.clear();
  stopWalking();
}
for(const type of ['contextmenu','selectstart'])pad.addEventListener(type,event=>event.preventDefault());
pad.addEventListener('pointerdown',event=>{
  const button=(event.target as HTMLElement).closest<HTMLButtonElement>('[data-walk]');
  if(!button||button.disabled||event.button!==0||padPointer!==undefined||!movementAllowed())return;
  event.preventDefault();
  button.setPointerCapture(event.pointerId);
  padPointer=event.pointerId;
  const direction=button.dataset.walk as Direction;
  pressMovement('pad',direction);
  if(reducedMotion.matches)padRepeat=setInterval(()=>{
    if(heldWalk.has('pad'))step(direction);
  },walkTime(WALK_STEP));
});
for(const type of ['pointerup','pointercancel','lostpointercapture'] as const){
  pad.addEventListener(type,event=>{if(event.pointerId===padPointer)releasePad(type!=='pointerup');});
}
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
  if(!event.repeat)pressMovement(key,direction);
  else if(reducedMotion.matches&&heldWalk.has(key)&&performance.now()-lastWalk>=walkTime(WALK_STEP))step(direction);
  else return;
  lastWalk=performance.now();
});
window.addEventListener('keyup',event=>releaseMovement(event.key.toLowerCase()));
reducedMotion.addEventListener('change',()=>{clearMovement();scheduleFrame();});
window.addEventListener('blur',()=>{clearMovement();});
window.addEventListener('storage',e=>{if(e.key===STORAGE_KEY){stopIdleTimer();stopAuto();demoGeneration++;activeDemo=undefined;blocked=true;clearMovement();endCarry();report('The mission changed in another tab. Reload before continuing.',true);updateUI();}});
document.addEventListener('visibilitychange',()=>{if(document.hidden){stopIdleTimer();clearMovement();}else {if(carrying)carrying.painted=performance.now();scheduleIdle();}});
window.addEventListener('resize',()=>updateCamera());
window.addEventListener('pagehide',()=>{stopIdleTimer();stopAuto();demoGeneration++;clearMovement();endCarry(false);if(cameraRAF)cancelAnimationFrame(cameraRAF);view?.dispose();workshop.dispose();},{once:true});

async function start():Promise<void>{
  updateUI();
  try{
    const layout=await fetch(import.meta.env.BASE_URL+'santa-world.oi.json');
    if(!layout.ok)throw new Error('Missing generated OI layout. Run npm run world:export.');
    const documentText=await layout.text();
    const authored=await fromOI(documentText,await workshop.oi(documentText));
    if(new URLSearchParams(location.search).get('layout')==='forma'){
      const response=await fetch(import.meta.env.BASE_URL+'forma-world.json');
      if(!response.ok)throw new Error('Run npm run world:forma to prepare the FormaRust snapshot.');
      const native=await response.json();
      world=await fromFormaInitial(native,authored,await workshop.native(native));
      $('.engine').textContent='FormaRust layout · OI viewport';
    }else {world=authored;}
    try{
      savedRaw=localStorage.getItem(STORAGE_KEY);
      snapshot=await workshop.restore(savedRaw);
      savedState=state=observed(snapshot);if(state.revision)report('Saved mission restored. Continue operating the supply hub.');}
    catch(error){blocked=true;report('The saved mission is invalid or inaccessible. Use New mission to reset it.',true);$('#save-status').textContent='Local save unavailable';console.error(error);}
    yaw=state.heading;pitch=0;
    refreshCrew();view=createViewport($('#viewport'),frame(world,state,cameraMode==='first'));switchCamera(cameraMode);
  }catch(error){
    renderError=true;const el=$('#viewport-error');el.hidden=false;el.textContent='Could not initialize the OI WebGL viewport. Enable hardware acceleration or try another browser.';console.error(error);
    if(!world)report(error instanceof Error?error.message:'World declaration failed validation. Mission cannot start.',true);
  }
  if(renderError)$('#scene-status').textContent='3D viewport unavailable';
  updateUI();
  if(phase(state)==='won')report('All presents loaded. Merry Christmas!');
  else if(playMode==='idle'&&!blocked)report(idlePaused?'Automation is paused. Resume when ready.':'Elves are working automatically. Increase the speed or pause whenever you like.');
}
void start();
