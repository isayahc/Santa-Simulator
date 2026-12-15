import './style.css';
import { createViewport } from 'open-industries/renderer';
import type { Viewport } from 'open-industries/renderer';
import { applyAction, available, completedHouses, count, forHouse, initialState, phase, travelCost, priorityOptions, materialLedger, shipmentStatus, nearSleigh, nearPorch, elapsed } from './game.ts';
import type { Action, GameState, Direction } from './game.ts';
import { CAPACITY, getStop, HOUSES, ORDERS, START_MINUTES, STOPS, WORKSHOP, MATERIALS, SHIPMENTS, ELVES } from './scenario.ts';
import type { ElfRole } from './scenario.ts';
import { exportScene, frame } from './world.ts';
import { loadScene } from 'open-industries/scene';
import type { World } from './world.ts';
import { restore, save, STORAGE_KEY } from './persistence.ts';
import { fromFormaInitial } from './forma.ts';

const root=document.querySelector<HTMLElement>('#app')!;
root.innerHTML=`
  <header class="topbar">
    <div class="brand"><span class="brand-icon">✦</span><div><h1>Santa Simulator</h1><p>Christmas Eve • Supply chain operations</p></div></div>
    <div class="header-right"><span class="engine"><i></i> OI 3D viewport</span><button data-command="reset" class="quiet">New mission</button></div>
  </header>
  <section class="stats" aria-label="Mission status">
    <div><span>Presents delivered</span><strong id="delivered">0 <small>/ 10</small></strong><div class="meter"><i id="progress"></i></div></div>
    <div><span>Houses completed</span><strong id="houses">0 <small>/ 5</small></strong></div>
    <div><span>Sleigh cargo</span><strong id="cargo">0 <small>/ 6</small></strong></div>
    <div><span>Time until midnight</span><strong id="clock">3h 00m</strong></div>
  </section>
  <section class="card workshop">
      <div class="card-head"><div><h2>North Pole Supply Hub</h2><p id="workshop-subtitle">Receive, assemble, wrap, dispatch.</p></div><span class="tag" id="base-tag">AT HUB</span></div>
      <div class="inventory" id="inventory"></div>
      <div class="actions"><button class="primary" data-command="shift">Advance shift <span>5 min</span></button><button class="secondary" data-command="auto" aria-pressed="false">Run workshop</button><button class="secondary" data-command="load">Load sleigh <span>2 min</span></button><button class="secondary" data-command="deliver">Deliver gifts <span>3 min</span></button></div>
    </section>
  <div class="layout">
    <section class="scene card">
      <div class="card-head"><div><h2>Snowbell Village</h2><p id="current-location">Santa is at the North Pole Supply Hub</p></div><div class="view-controls"><button data-command="overview" class="quiet">Overview</button><button data-command="focus" class="quiet">Follow Santa</button></div></div>
      <div class="viewport-wrap"><div id="viewport" aria-label="Interactive 3D Christmas village"></div><div id="viewport-error" hidden></div><div class="viewport-label"><span class="dot"></span><span id="map-location">North Pole Supply Hub</span></div><span class="hint">WASD / arrows to walk · Drag to orbit</span><div class="walk-pad" aria-label="Walk Santa"><button data-walk="north" aria-label="Walk north">↑</button><button data-walk="west" aria-label="Walk west">←</button><button data-walk="south" aria-label="Walk south">↓</button><button data-walk="east" aria-label="Walk east">→</button></div></div>
      <div class="scene-footer"><span>✦ December 24</span><span id="scene-status">Waiting for workshop orders</span><span id="player-position"></span><button class="quiet" data-command="export">Export OI scene</button></div>
    </section>
    <aside class="routes card">
      <div class="card-head"><div><h2>Delivery route</h2><p>Choose your next destination</p></div><span id="route-count" class="route-count">0 / 5</span></div>
      <div id="route-list" class="route-list"></div>
      <div class="route-footer"><button class="primary" data-command="fly" id="fly-button">Fly to destination</button><p id="route-advice"></p></div>
    </aside>
  </div>
  <div class="operations">
    <section class="card"><div class="card-head"><div><h2>Elf crew</h2><p>Choose what each elf handles next. Active jobs finish first.</p></div></div><div class="elf-list" id="elf-list">${ELVES.map(e=>`<div class="elf-row"><div class="elf-avatar" style="--elf:${e.color}">✦</div><div class="elf-details"><b>${e.name} · ${e.title}</b><small id="job-${e.role}">Idle</small></div><label>Priority<select id="priority-${e.role}" data-role="${e.role}">${priorityOptions(e.role).map(o=>`<option value="${o.id}">${o.label}</option>`).join('')}</select></label></div>`).join('')}</div></section>
    <section class="card"><div class="card-head"><div><h2>Material ledger</h2><p>Finite units; allocated includes materials in finished gifts.</p></div></div><div class="table-scroll"><table><thead><tr><th>Material</th><th>Incoming</th><th>Dock</th><th>Stock</th><th>Allocated</th></tr></thead><tbody id="material-list"></tbody></table></div></section>
    <section class="card"><div class="card-head"><div><h2>Inbound shipments</h2><p>Arriving from suppliers throughout the shift</p></div></div><div class="shipments" id="shipments"></div></section>
  </div>
  <section class="card manifest"><div class="card-head"><div><h2>Gift order manifest</h2><p>Each order has a unique recipient and fictional delivery address.</p></div><span class="tag">10 ORDERS</span></div><div class="table-scroll"><table><thead><tr><th>Recipient</th><th>Fictional delivery address</th><th>Gift</th><th>Status</th></tr></thead><tbody id="order-list"></tbody></table></div></section>
  <div class="bottom-grid">
    <section class="card mission">
      <div class="card-head"><div><h2>Mission log</h2><p id="save-status">Local save ready</p></div></div>
      <div class="message" id="message" role="status" aria-live="polite">Welcome, Santa! Set your elves’ priorities and advance the workshop shift.</div>
      <ol id="log" aria-label="Recent activity"></ol>
    </section>
  </div>
  <footer>OpenIndustries scene rendering · Deterministic holiday logistics · No external account required</footer>
`;
const $=<T extends HTMLElement=HTMLElement>(s:string):T=>root.querySelector<T>(s)!;
let state=initialState(), target=HOUSES[0].id, world:World|undefined, view:Viewport|undefined;
let blocked=false, renderError=false, follow=true;
let autoTimer:ReturnType<typeof setInterval>|undefined;
let lastWalk=0;
const history:string[]=[];
function report(text:string,error=false):void {
  $('#message').textContent=text; $('#message').classList.toggle('error',error);
}
function ready():boolean {return !!world && !blocked;}
function updateUI():void {
  const delivered=count(state,'delivered'), cargo=count(state,'sleigh'), atBase=state.location===WORKSHOP.id;
  const missionPhase=phase(state);
  $('#delivered').innerHTML=`${delivered} <small>/ ${ORDERS.length}</small>`;
  $('#progress').style.width=`${delivered/ORDERS.length*100}%`;
  $('#houses').innerHTML=`${completedHouses(state)} <small>/ ${HOUSES.length}</small>`;
  $('#cargo').innerHTML=`${cargo} <small>/ ${CAPACITY}</small>`;
  $('#clock').textContent=`${Math.floor(state.minutes/60)}h ${String(state.minutes%60).padStart(2,'0')}m`;
  $('#clock').classList.toggle('urgent',state.minutes<=20);
  $('#current-location').textContent=`Santa is at ${getStop(state.location).name}`;
  $('#map-location').textContent=getStop(state.location).name;
  $('#player-position').textContent=`Santa: ${state.player[0].toFixed(1)}, ${state.player[2].toFixed(1)} m · ${nearSleigh(state)?'Near sleigh':'Walking'}`;
  $('#scene-status').textContent=renderError?'3D viewport unavailable':missionPhase==='won'?'Christmas is saved!':missionPhase==='lost'?'Mission ended — not enough time':`${START_MINUTES-state.minutes} simulated minutes elapsed`;
  $('#route-count').textContent=`${completedHouses(state)} / ${HOUSES.length}`;
  $('#route-list').innerHTML=STOPS.map(s=>{
    const current=s.id===state.location, base=s.id===WORKSHOP.id, done=base?false:forHouse(state,s.id,'delivered')===2;
    const loaded=base?0:forHouse(state,s.id,'sleigh');
    const detail=current?'Current location':base?'Restock and load':done?'Delivered':loaded?`${loaded} ready to deliver`:'Awaiting cargo';
    const time=current?'HERE':`${travelCost(state.location,s.id)}m`;
    return `<button class="destination ${s.id===target?'selected':''}" data-target="${s.id}" aria-pressed="${s.id===target}" ${current?'disabled':''}><span class="house-icon" style="--house:${s.color}">${base?'✦':done?'✓':'⌂'}</span><span class="destination-text"><b>${s.name}</b><small>${detail}</small></span><span class="destination-time">${time}</span></button>`;
  }).join('');
  const fly:Action={type:'fly',destination:target};
  const flyButton=$<HTMLButtonElement>('#fly-button');
  flyButton.textContent=target===state.location?'Choose another destination':`Fly to ${getStop(target).name}`;
  flyButton.disabled=!ready()||!available(state,fly);
  $('#route-advice').textContent=!nearSleigh(state)?'Walk back to the parked sleigh.':atBase&&!cargo?'Load wrapped presents before flying.':missionPhase!=='playing'?'Start a new mission to play again.':'Flight consumes simulated time.';
  $('#workshop-subtitle').textContent=atBase?'Receive materials, make gifts, pack and dispatch.':`Elves continue working at the hub. ${nearPorch(state)?'Near delivery porch.':'Walk toward the porch.'}`;
  $('#base-tag').textContent=atBase?'AT HUB':'ON DELIVERY';
  $('#inventory').innerHTML=([
    ['Queued',count(state,'unmade'),'#aab9d0'],['Making',count(state,'making'),'#de9a6b'],['Made',count(state,'made'),'#65b5c1'],['Packing',count(state,'packing'),'#ad9cde'],['Ready',count(state,'warehouse'),'#e8b768'],['Sleigh',cargo,'#5ecbab'],['Delivered',delivered,'#77a6ed'],
  ] as const).map(([l,n,c])=>`<div><span class="inventory-mark" style="--mark:${c}"></span><span>${l}</span><strong>${n}</strong></div>`).join('');
  for(const actionType of ['shift','load','deliver'] as const) {
    $<HTMLButtonElement>(`[data-command="${actionType}"]`).disabled=!ready()||!available(state,{type:actionType});
  }
  const canWork=ready()&&missionPhase==='playing'&&(['unmade','making','made','packing'] as const).some(status=>count(state,status)>0);
  if(!canWork&&autoTimer)stopAuto();
  const auto=$<HTMLButtonElement>('[data-command="auto"]');auto.disabled=!canWork;auto.textContent=autoTimer?'Pause workshop':'Run workshop';auto.setAttribute('aria-pressed',String(!!autoTimer));
  for(const e of ELVES){
    const select=$<HTMLSelectElement>(`#priority-${e.role}`);select.value=state.priorities[e.role];select.disabled=!ready()||missionPhase!=='playing';
    const job=state.jobs[e.role],order=ORDERS.find(o=>o.id===job?.id);
    $(`#job-${e.role}`).textContent=job?`${order?order.recipient:job.id} · ${job.remaining}m remaining`:'Idle / waiting for inputs';
  }
  $('#material-list').innerHTML=materialLedger(state).map(m=>`<tr><td><span class="swatch" style="background:${MATERIALS.find(x=>x.id===m.id)!.color}"></span>${MATERIALS.find(x=>x.id===m.id)!.name}</td><td>${m.transit}</td><td>${m.dock+m.receiving}</td><td class="stock-number">${m.stock}</td><td>${m.allocated} / ${m.total}</td></tr>`).join('');
  $('#shipments').innerHTML=SHIPMENTS.map(q=>{const status=shipmentStatus(state,q.id);return `<div><span><b>${q.id} · ${q.name}</b><small>${MATERIALS.filter(m=>q.contents[m.id]).map(m=>`${q.contents[m.id]} ${m.name.toLowerCase()}`).join(' · ')}</small></span><span class="order-status" data-status="${status}">${status==='transit'?`ETA ${q.arrival-elapsed(state)}m`:status}</span></div>`;}).join('');
  const labels={unmade:'Queued',making:'Assembling',made:'Awaiting wrap',packing:'Wrapping & labelling',warehouse:'Ready to dispatch',sleigh:'On sleigh',delivered:'Delivered'};
  $('#order-list').innerHTML=ORDERS.map(o=>`<tr><td><b>${o.recipient}</b></td><td>${o.address}</td><td>${o.name}</td><td><span class="order-status" data-status="${state.gifts[o.id]}">${labels[state.gifts[o.id]]}</span></td></tr>`).join('');
  root.querySelectorAll<HTMLButtonElement>('[data-walk]').forEach(b=>b.disabled=!ready());
  $<HTMLButtonElement>('[data-command="export"]').disabled=!world;
  $<HTMLButtonElement>('[data-command="focus"]').disabled=!view;
  $<HTMLButtonElement>('[data-command="overview"]').disabled=!view;
  const log=$('#log'); log.replaceChildren(...history.slice(0,4).map(message=>{const li=document.createElement('li');li.textContent=message;return li;}));
}
function stopAuto():void {if(autoTimer)clearInterval(autoTimer);autoTimer=undefined;}
function focusSanta():void {const [x,,z]=state.player;view?.setCamera([x+7,9,z+9],[x,1,z]);}
function overview():void {
  if(!view)return;
  const host=$('#viewport');
  const scale=Math.max(1,1.4/(host.clientWidth/host.clientHeight));
  view.setCamera([46*scale,49*scale,48*scale],[0,0,0]);
}
function projectView():void {
  if(!world||!view)return;
  try{view.setFrame(frame(world,state));renderError=false;$('#viewport-error').hidden=true;}
  catch(error){renderError=true; const el=$('#viewport-error');el.hidden=false;el.textContent='3D view could not update. Mission state is still saved. Reload to reconnect the viewport.';console.error(error);}
}
function run(action:Action):void {
  if(!ready())return;
  try{
    // Detect changes from another tab before writing any mission transition.
    if(JSON.stringify(restore(localStorage))!==JSON.stringify(state))throw new Error('Another tab changed the saved mission. Reload before continuing.');
    const result=applyAction(state,action);
    save(localStorage,result.state);state=result.state;
    if(action.type==='fly'){target=state.location===WORKSHOP.id?HOUSES.find(h=>forHouse(state,h.id,'delivered')<2)?.id??HOUSES[0].id:WORKSHOP.id;}
    const status=phase(state);
    const message=status==='won'?'All presents delivered. Merry Christmas!':status==='lost'?'Not enough time to finish the mission. Start a new mission to try again.':result.message;
    if(action.type!=='walk'){history.unshift(result.message,...result.events.slice().reverse());history.splice(12);report(message);}else if($('#message').classList.contains('error'))report('Walking through Snowbell Village.');
    $('#save-status').textContent='Mission saved locally';
    projectView();if(follow&&(action.type==='walk'||action.type==='fly'))focusSanta();updateUI();
  }catch(error){report(error instanceof Error?error.message:'Action failed.',true);}
}
root.addEventListener('click',event=>{
  const button=(event.target as HTMLElement).closest<HTMLButtonElement>('button');
  if(!button||button.disabled)return;
  if(button.dataset.walk){run({type:'walk',direction:button.dataset.walk as Direction});return;}
  if(button.dataset.target){target=button.dataset.target;updateUI();return;}
  switch(button.dataset.command){
    case 'shift':case 'load':case 'deliver':run({type:button.dataset.command});break;
    case 'fly':run({type:'fly',destination:target});break;
    case 'auto':if(autoTimer)stopAuto();else autoTimer=setInterval(()=>{if(!document.hidden)run({type:'shift'});},1300);updateUI();break;
    case 'overview':follow=false;overview();break;
    case 'focus':follow=true;focusSanta();break;
    case 'export':if(world){
      const url=URL.createObjectURL(new Blob([exportScene(world,state)],{type:'application/json'}));
      const a=document.createElement('a');a.href=url;a.download=`santa-revision-${state.revision}.oi.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      report('Exported a portable OI scene observation.');break;
    }break;
    case 'reset':{
      if(!confirm('Start a new Christmas Eve mission? This will replace the local save.'))break;
      try{stopAuto();const next=initialState();save(localStorage,next);state=next;target=HOUSES[0].id;blocked=false;history.length=0;report('New mission started. Set priorities and advance the workshop.');$('#save-status').textContent='Mission saved locally';projectView();if(follow)focusSanta();updateUI();}
      catch(error){report('Could not reset the local save.',true);console.error(error);}break;
    }
  }
});
root.addEventListener('change',event=>{const select=event.target as HTMLSelectElement;if(select.dataset.role)run({type:'priority',role:select.dataset.role as ElfRole,priority:select.value});});
window.addEventListener('keydown',event=>{
  if(event.target instanceof HTMLElement&&['INPUT','SELECT','TEXTAREA'].includes(event.target.tagName))return;
  const keys:Record<string,Direction>={w:'north',a:'west',s:'south',d:'east',arrowup:'north',arrowleft:'west',arrowdown:'south',arrowright:'east'};
  const direction=keys[event.key.toLowerCase()];if(!direction||event.ctrlKey||event.metaKey||event.altKey)return;event.preventDefault();
  if(event.repeat&&performance.now()-lastWalk<150)return;lastWalk=performance.now();run({type:'walk',direction});
});
window.addEventListener('storage',e=>{if(e.key===STORAGE_KEY){stopAuto();blocked=true;report('The mission changed in another tab. Reload before continuing.',true);updateUI();}});
window.addEventListener('resize',()=>follow?focusSanta():overview());
window.addEventListener('pagehide',()=>{stopAuto();view?.dispose();},{once:true});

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
    view=createViewport($('#viewport'),frame(world,state));focusSanta();
  }catch(error){
    renderError=true;const el=$('#viewport-error');el.hidden=false;el.textContent='Could not initialize the OI WebGL viewport. Enable hardware acceleration or try another browser.';console.error(error);
    if(!world)report(error instanceof Error?error.message:'World declaration failed validation. Mission cannot start.',true);
  }
  if(renderError)$('#scene-status').textContent='3D viewport unavailable';
  updateUI();
  if(phase(state)==='won')report('All presents delivered. Merry Christmas!');
}
void start();
