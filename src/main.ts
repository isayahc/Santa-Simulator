import './style.css';
import { createViewport } from 'open-industries/renderer';
import type { Viewport } from 'open-industries/renderer';
import { applyAction, available, completedHouses, count, forHouse, initialState, phase, travelCost } from './game.ts';
import type { Action, GameState } from './game.ts';
import { CAPACITY, getStop, HOUSES, ORDERS, START_MINUTES, STOPS, WORKSHOP } from './scenario.ts';
import { exportScene, frame } from './world.ts';
import { loadScene } from 'open-industries/scene';
import type { World } from './world.ts';
import { restore, save, STORAGE_KEY } from './persistence.ts';
import { fromFormaInitial } from './forma.ts';

const root=document.querySelector<HTMLElement>('#app')!;
root.innerHTML=`
  <header class="topbar">
    <div class="brand"><span class="brand-icon">✦</span><div><h1>Santa Simulator</h1><p>Christmas Eve • North Pole operations</p></div></div>
    <div class="header-right"><span class="engine"><i></i> OI 3D viewport</span><button data-command="reset" class="quiet">New mission</button></div>
  </header>
  <section class="stats" aria-label="Mission status">
    <div><span>Presents delivered</span><strong id="delivered">0 <small>/ 10</small></strong><div class="meter"><i id="progress"></i></div></div>
    <div><span>Houses completed</span><strong id="houses">0 <small>/ 5</small></strong></div>
    <div><span>Sleigh cargo</span><strong id="cargo">0 <small>/ 6</small></strong></div>
    <div><span>Time until midnight</span><strong id="clock">3h 00m</strong></div>
  </section>
  <section class="card workshop">
      <div class="card-head"><div><h2>Workshop &amp; cargo</h2><p id="workshop-subtitle">Make, wrap and load your presents.</p></div><span class="tag" id="base-tag">AT WORKSHOP</span></div>
      <div class="inventory" id="inventory"></div>
      <div class="actions"><button class="primary" data-command="make">Make 2 presents <span>4 min</span></button><button class="secondary" data-command="load">Load sleigh <span>2 min</span></button><button class="secondary" data-command="deliver">Deliver gifts <span>3 min</span></button></div>
    </section>
  <div class="layout">
    <section class="scene card">
      <div class="card-head"><div><h2>Snowbell Village</h2><p id="current-location">Santa is at the North Pole Workshop</p></div><div class="view-controls"><button data-command="overview" class="quiet">Overview</button><button data-command="focus" class="quiet">Find Santa</button></div></div>
      <div class="viewport-wrap"><div id="viewport" aria-label="Interactive 3D Christmas village"></div><div id="viewport-error" hidden></div><div class="viewport-label"><span class="dot"></span><span id="map-location">North Pole Workshop</span></div><span class="hint">Drag to orbit · Scroll to zoom</span></div>
      <div class="scene-footer"><span>✦ December 24</span><span id="scene-status">Waiting for workshop orders</span><button class="quiet" data-command="export">Export OI scene</button></div>
    </section>
    <aside class="routes card">
      <div class="card-head"><div><h2>Delivery route</h2><p>Choose your next destination</p></div><span id="route-count" class="route-count">0 / 5</span></div>
      <div id="route-list" class="route-list"></div>
      <div class="route-footer"><button class="primary" data-command="fly" id="fly-button">Fly to destination</button><p id="route-advice"></p></div>
    </aside>
  </div>
  <div class="bottom-grid">
    <section class="card mission">
      <div class="card-head"><div><h2>Mission log</h2><p id="save-status">Local save ready</p></div></div>
      <div class="message" id="message" role="status" aria-live="polite">Welcome, Santa! Make and wrap your first batch of presents.</div>
      <ol id="log" aria-label="Recent activity"></ol>
    </section>
  </div>
  <footer>OpenIndustries scene rendering · Deterministic holiday logistics · No external account required</footer>
`;
const $=<T extends HTMLElement=HTMLElement>(s:string):T=>root.querySelector<T>(s)!;
let state=initialState(), target=HOUSES[0].id, world:World|undefined, view:Viewport|undefined;
let blocked=false, renderError=false;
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
  $('#route-advice').textContent=atBase&&!cargo?'Load presents at the workshop before flying.':missionPhase!=='playing'?'Start a new mission to play again.':'Flight consumes simulated time.';
  $('#workshop-subtitle').textContent=atBase?'Make, wrap and load your presents.':`Deliver matching cargo at ${getStop(state.location).name}.`;
  $('#base-tag').textContent=atBase?'AT WORKSHOP':'ON DELIVERY';
  $('#inventory').innerHTML=([
    ['Unmade',count(state,'unmade'),'#aab9d0'],['Wrapped',count(state,'warehouse'),'#e8b768'],['On sleigh',cargo,'#5ecbab'],['Delivered',delivered,'#77a6ed'],
  ] as const).map(([l,n,c])=>`<div><span class="inventory-mark" style="--mark:${c}"></span><span>${l}</span><strong>${n}</strong></div>`).join('');
  for(const actionType of ['make','load','deliver'] as const) {
    $<HTMLButtonElement>(`[data-command="${actionType}"]`).disabled=!ready()||!available(state,{type:actionType});
  }
  $<HTMLButtonElement>('[data-command="export"]').disabled=!world;
  $<HTMLButtonElement>('[data-command="focus"]').disabled=!view;
  $<HTMLButtonElement>('[data-command="overview"]').disabled=!view;
  const log=$('#log'); log.replaceChildren(...history.slice(0,4).map(message=>{const li=document.createElement('li');li.textContent=message;return li;}));
}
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
    history.unshift(result.message);report(message);$('#save-status').textContent='Mission saved locally';
    projectView();updateUI();
  }catch(error){report(error instanceof Error?error.message:'Action failed.',true);}
}
root.addEventListener('click',event=>{
  const button=(event.target as HTMLElement).closest<HTMLButtonElement>('button');
  if(!button||button.disabled)return;
  if(button.dataset.target){target=button.dataset.target;updateUI();return;}
  switch(button.dataset.command){
    case 'make':case 'load':case 'deliver':run({type:button.dataset.command});break;
    case 'fly':run({type:'fly',destination:target});break;
    case 'overview':overview();break;
    case 'focus':{
      const [x,,z]=getStop(state.location).parking;view?.setCamera([x+10,11,z+12],[x,1,z]);break;
    }
    case 'export':if(world){
      const url=URL.createObjectURL(new Blob([exportScene(world,state)],{type:'application/json'}));
      const a=document.createElement('a');a.href=url;a.download=`santa-revision-${state.revision}.oi.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      report('Exported a portable OI scene observation.');break;
    }break;
    case 'reset':{
      if(!confirm('Start a new Christmas Eve mission? This will replace the local save.'))break;
      try{const next=initialState();save(localStorage,next);state=next;target=HOUSES[0].id;blocked=false;history.length=0;report('New mission started. Make your first gifts!');$('#save-status').textContent='Mission saved locally';projectView();updateUI();}
      catch(error){report('Could not reset the local save.',true);console.error(error);}break;
    }
  }
});
window.addEventListener('storage',e=>{if(e.key===STORAGE_KEY){blocked=true;report('The mission changed in another tab. Reload before continuing.',true);updateUI();}});
window.addEventListener('resize',()=>overview());
window.addEventListener('pagehide',()=>view?.dispose(),{once:true});

async function start():Promise<void>{
  updateUI();
  try{state=restore(localStorage);if(state.revision)report('Saved mission restored. Continue delivering presents.');}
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
    view=createViewport($('#viewport'),frame(world,state));overview();
  }catch(error){
    renderError=true;const el=$('#viewport-error');el.hidden=false;el.textContent='Could not initialize the OI WebGL viewport. Enable hardware acceleration or try another browser.';console.error(error);
    if(!world)report(error instanceof Error?error.message:'World declaration failed validation. Mission cannot start.',true);
  }
  if(renderError)$('#scene-status').textContent='3D viewport unavailable';
  updateUI();
  if(phase(state)==='won')report('All presents delivered. Merry Christmas!');
}
void start();
