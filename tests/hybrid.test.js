import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reserve, slots, generate } from '../lib/gateway.js';
import { compile, parseLayout } from '../lib/assembly.js';
import { buildToy } from '../src/terminal/custom.js';
import { answerWish } from '../lib/santa.js';

const design = 'Vacuum Pump\nbase box 6 2 6 black pine 0 top 0 0\ntank drum 4 8 4 silver wire 1 top 0 0\nhandle box 8 1 1 teal wire 2 front 0 0\npipe drum 2 6 2 silver wire 2 front 0 0\ndial disc 2 2 1 white wire 2 front 2 0';
const signal = () => AbortSignal.timeout(5000);

test('A valid plan drives actual part dimensions, attachment points and colors', () => {
  const {blueprint} = parseLayout(design,'vaccum pump');
  const parts = compile(blueprint);
  const model = buildToy(blueprint);
  assert.equal(model.children.length,5);
  assert.equal(parts[1].parent,0);
  assert.equal(parts[1].size[1]/parts[1].size[0],2);
  assert.equal(parts[2].color,'teal');
  assert.equal(parts[3].stock,'wire');
  assert.ok(parts.every(p=>p.at[1]>=p.size[1]/2-1e-8));
  assert.ok(model.children.every(p=>p.userData.cc>0));
  for (const invalid of ['dial box 30 1 1 white wire 2 top 0 0','dial box 1 1 1 black wire 5 top 0 0',
    'dial text 1 1 1 blue wire 1 top 0 0','constructor box 2 2 2 red wire 1 front 0 0',
    'dial box 1 1 1 silver wire 1 top 6 0','dial box NaN 1 1 gold wire 1 top 0 0']) {
    assert.equal(parseLayout(design.replace(/dial .+$/,invalid),'vacuum pump'),null);
  }
  assert.equal(parseLayout(design,'bicycle'),null);
});

test('Classic gifts are opt-in and reproducible without inference', async () => {
  const offline = { ready: () => assert.fail('Classic requests skip the designer') };
  for (const [label,name] of [['PS5','PlayStationary 5'],['iPhone','iPine Pro Max'],
      ['Lamborghini','Lambortini'],['AirPods','AirPlanks Max']]) {
    const result = await answerWish('classic ' + label, offline);
    assert.ok(result.reply.includes(name));
    assert.deepEqual(await answerWish(name, offline), result);
  }
});

test('Send the full wish to the designer before catalog matches and familiar patterns',async () => {
  const calls=[];
  const service={ready:()=>true,design:async (wish,signal,...hints)=>{
    calls.push(wish);
    assert.deepEqual(hints,[]);
    return parseLayout(design.replace('Vacuum Pump',wish),wish);
  }};
  const wishes=['slippers','Purple Dragon','PS5','Sneakers with wings'];
  for (const wish of wishes) {
    const answer=await answerWish(wish,service);
    assert.equal(answer.title,wish);
    assert.ok(answer.blueprint.layout);
  }
  assert.equal((await answerWish('START',service)).kind,-1);
  assert.deepEqual(calls,wishes);
  service.design=async()=>null;
  for (const wish of wishes) assert.equal((await answerWish(wish,service)).kind,-2);
});

test('Unfamiliar parts and tall proportions keep the generated dimensions',()=>{
  const {blueprint}=parseLayout(design.replace('tank drum 4 8 4','bellows drum 2 20 2'),'vacuum pump');
  assert.equal(blueprint.roles[1],'piece');
  const unfamiliar=parseLayout(design.replace(/^\w+ (?=box|drum|disc)/gm,'unlisted '),'vacuum pump');
  assert.deepEqual(unfamiliar.blueprint.roles,Array(5).fill('piece'));
  assert.deepEqual(unfamiliar.blueprint.layout,parseLayout(design,'vacuum pump').blueprint.layout);
  const part=compile(blueprint)[1];
  assert.equal(part.size[1]/part.size[0],10);
  assert.equal(buildToy(blueprint).children.length,5);
});

test('One shared counter fails closed on races, exhaustion, corruption and unavailable storage', async () => {
  let used = slots-1;
  const store = {
    async get() { return {statusCode:200,blob:{etag:String(used)},stream:JSON.stringify({used})}; },
    async put(_,data,options) {
      if (options.ifMatch!==String(used)) throw Error('412');
      used = JSON.parse(data).used;
    },
  };
  const results = await Promise.all(Array.from({length:12},()=>reserve(signal(),store)));
  assert.equal(results.filter(Boolean).length,1);
  assert.equal(used,slots);
  assert.equal(await reserve(signal(),store),false);
  used = -1;
  assert.equal(await reserve(signal(),store),false);
  assert.equal(await reserve(signal(),{}),false);
  assert.ok(slots*0.005<=4.90);
});

test('Every repair needs its own permit, failures do not leak credentials', async t => {
  process.env.VERCEL_OIDC_TOKEN = 'fake-oidc';
  t.after(()=>{delete process.env.VERCEL_OIDC_TOKEN;});
  let attempts=0, permits=0;
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    assert.equal(new URL(url).hostname,'ai-gateway.vercel.sh');
    assert.equal(opts.headers.Authorization,'Bearer fake-oidc');
    assert.equal(JSON.parse(opts.body).max_tokens,1100);
    attempts++;
    return Response.json({choices:[{message:{content:attempts===1?'bad':design}}]});
  });
  const plan = await generate('vacuum pump',signal(),async()=>++permits<=2);
  assert.equal(plan.title,'Vacuum Pump');
  assert.doesNotMatch(JSON.stringify(plan),/fake-oidc/);
  assert.equal(await generate('vacuum pump',signal(),async()=>false),null);
  assert.equal(attempts,2);
  assert.equal(permits,2);
});

test('A missing budget store leaves Luxor in charge, even with OIDC enabled', async t => {
  Object.assign(process.env,{VERCEL_OIDC_TOKEN:'test',VERCEL_ENV:'production',
    SANTA_LUXOR:JSON.stringify({url:'https://model.example',token:'fake',until:Date.now()+10000})});
  delete process.env.BLOB_READ_WRITE_TOKEN;
  t.mock.method(globalThis,'fetch',async url=>{
    assert.equal(new URL(url).hostname,'model.example');
    return Response.json({choices:[{message:{content:'Vacuum Pump\nhandle, hose, motor, suction, bag'}}]});
  });
  const answer = await answerWish('vacuum pump');
  assert.equal(answer.inference.provider,'Luxor fallback');
  assert.equal(answer.title,'Vacuum Pump');
});

test('Hybrid handoff uses an independent design, sanitized wish and a bounded narrator with fallback',async t=>{
  process.env.SANTA_LUXOR = JSON.stringify({url:'https://model.example',token:'fake',until:Date.now()+10000});
  let narration='The elves are fitting the dial!';
  t.mock.method(globalThis,'fetch',async (url,opts)=>{
    const req=JSON.parse(opts.body);
    const content=req.max_tokens===52 ? 'Vacuum Pump\nhandle, hose, motor, suction, bag' : narration;
    return Response.json({choices:[{message:{content}}]});
  });
  let args;
  const service = {ready:()=>true, design:async(wish,deadline,roles)=>{
    args={wish,roles};
    return parseLayout(design,wish);
  }};
  const result=await answerWish('vacuum pump user@example.org +12025550191',service);
  assert.equal(args.wish,'vacuum pump');
  assert.equal(args.roles,undefined);
  assert.equal(result.inference.provider,'Vercel + Luxor');
  assert.match(result.reply,/fitting the dial/);
  assert.equal(result.blueprint.layout.length,5);
  for (narration of ['The elves crafted a functional toy water system.',
    'The elves crafted a functional toy vehicle.', 'The elves are fitting the wing!']) {
    const safe = await answerWish('vacuum pump',service);
    assert.equal(safe.title,'Vacuum Pump');
    assert.doesNotMatch(safe.reply,/water system|vehicle|wing/);
    assert.match(safe.reply,/5 pieces/);
  }
  service.design = async()=>{throw Error('quota')};
  const fallback=await answerWish('vacuum pump',service);
  assert.equal(fallback.inference.provider,'Luxor fallback');
  assert.equal(fallback.blueprint.layout,undefined);
});
