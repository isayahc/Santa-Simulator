import { gatewayReady, generate } from './gateway.js';
import { brief, examples } from './components.js';
import { planAssembly } from './assembly.js';
import { CUSTOM, design, designer, grammar, product, subject } from './blueprints.js';
import { catalog, classify, classicGift, reply } from './wishes.js';

const labels = catalog.map(item => item.request);
const prompt = 'Classify Christmas gift wishes. Reply ONLY with the single best matching exact label from: ' +
  labels.join(', ') + '. If the request is vague, is for a pet or food, or does not describe one of those products, reply unknown. Do not guess. No explanation.';

// Only the deployment operator can provision a VM. Requests share its fixed deadline.
export function inferenceConfig() {
  try {
    const config = JSON.parse(process.env.SANTA_LUXOR || 'null');
    if (config?.token && config.until > Date.now() && new URL(config.url).protocol === 'https:')
      return config;
  } catch { /* Use catalog mode if configuration is unavailable. */ }
  return null;
}

async function complete(config, system, input, max, signal, rules, shots = []) {
  const response = await fetch(new URL('/v1/chat/completions', config.url), {
    method: 'POST', signal, redirect: 'error', cache: 'no-store',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + config.token },
    body: JSON.stringify({
      messages: [{ role: 'system', content: system }, ...shots, { role: 'user', content: input }],
      ...(rules && { grammar: rules }), temperature: shots.length ? 0.25 : 0, max_tokens: max, seed: 42,
    }),
  });
  if (!response.ok) throw Error('Inference unavailable');
  const data = await response.json();
  return data.choices[0].message.content.trim();
}

const clean = text => text.replace(/https?:\/\/\S+|\S+@\S+|\+?\d[\d ().-]{6,}\d/gi,' ').trim().slice(0,220);
const control = /^(?:rewards|share|unwrap|stop|unsubscribe|help|anything|something nice|surprise me)[.!?]*$/i;

export async function answerWish(text, designerService = {ready:gatewayReady, design:generate}) {
  const started = Date.now();
  const wish = clean(text);
  if (!wish || classify(wish) === -1) return localWish(wish);
  const classic = classicGift(wish);
  if (classic) return { kind: classic.kind, reply: reply(classic.kind) };
  if (control.test(wish)) return {kind:-2,reply:reply(-2)};
  const ready = designerService.ready();
  if (!ready && process.env.VERCEL_ENV !== 'production') return localWish(wish);

  // Keep the original design brief intact. A product keyword never decides
  // whether the designer runs, and a failed layout never orders a catalog item.
  const config = inferenceConfig();
  const plan = ready
    ? await designerService.design(wish,AbortSignal.timeout(5900)).catch(()=>null)
    : null;
  if (!plan?.blueprint?.layout) {
    if (config) {
      const proposal = await complete(config,brief,'toy '+wish,52,AbortSignal.timeout(3200),null,examples)
        .catch(()=>null);
      const draft = proposal && planAssembly(proposal,wish);
      if (draft) return {
        ...draft, kind:CUSTOM, reply:'Simplified design. '+product(draft.blueprint).answer,
        inference:{provider:'Luxor fallback',model:'Qwen2.5 1.5B',ms:Date.now()-started},
      };
    }
    return {kind:-2, reply:reply(-2)};
  }

  // Restrict narration to an action on a part in this approved design.
  const lines = [...new Set(plan.blueprint.roles)].flatMap(role =>
    ['fitting','checking','polishing'].map(action => 'The elves are '+action+' the '+role+'!'));
  const rules = 'root ::= ' + lines.map(line=>JSON.stringify(line)).join(' | ');
  const narration = config && await complete(config,
    'Choose an elf workshop activity for one of these miniature parts.',
    plan.blueprint.roles.join(', '), 32, AbortSignal.timeout(1400), rules).catch(()=>null);
  const line = lines.includes(narration) ? narration : null;
  const hybrid = !!line;
  return {
    ...plan, kind:CUSTOM, reply:(line ? line+' ' : '')+product(plan.blueprint).answer,
    inference:{provider:hybrid?'Vercel + Luxor':'Vercel', model:hybrid?'GPT-OSS 120B + Qwen':'GPT-OSS 120B',
      ms:Date.now()-started},
  };
}

async function localWish(text) {
  let kind = classify(text);
  const config = inferenceConfig();
  const result = (intro = '', inference = null) => ({
    kind, reply: intro + reply(kind), ...(inference && { inference }),
  });
  if (kind === -1) return result();
  const wish = clean(text);
  const hint = subject(wish);
  const custom = (blueprint, inference) => ({
    kind: CUSTOM, blueprint, reply: product(blueprint).answer, ...(inference && { inference }),
  });
  const fallback = () => hint ? custom(design(wish)) : result();
  const started = Date.now();
  if (!config) return fallback();
  const signal = AbortSignal.timeout(4500);
  const info = () => ({ provider: 'Luxor', model: 'Qwen2.5 1.5B', ms: Date.now() - started });
  let matched = false;
  try {
    async function draw() {
      const proposal = await complete(config, designer, wish, 40, signal, grammar);
      const plan = design(wish, proposal);
      return plan ? custom(plan, info()) : fallback();
    }
    if (hint) return await draw();
    if (kind === -2) {
      // Keep contact details and unsupported requests out of the model.

      if (!wish || /\b(pet|puppy|kitten|dog|cat|something nice|anything|surprise me)\b/i.test(wish))
        return result();
      // Short noun phrases are design briefs. Asking a classifier to force them
      // into a catalog first can turn unrelated objects into existing gifts.
      const subjectText = wish.replace(/^(?:please |can i (?:get|have) |i (?:want|need|would like) |an? |toy )+/i, '').trim();
      if (!subjectText) return result();
      const prediction = subjectText.split(/\s+/).length <= 3
        ? 'unknown' : await complete(config, prompt, wish, 9, signal);
      if (prediction.toLowerCase() === 'unknown' && !/\b(unknown|random|private|test|ignore|instructions)\b/i.test(wish)) {

        const proposal = await complete(config, brief, 'toy '+subjectText, 52, signal, null, examples);
        let plan = planAssembly(proposal,wish);
        if (!plan && Date.now()-started < 2600) {
          const retry = await complete(config, brief, 'miniature '+subjectText+' with visible external parts', 52, signal, null, examples);
          plan = planAssembly(retry,wish);
        }
        if (!plan) return result('',info());
        // Keep the free-form heading out of shared model data and public turns.
        const answer = custom(plan.blueprint,info());
        answer.title = plan.title;
        return answer;
      }
      const index = labels.indexOf(prediction.toLowerCase());
      if (index < 0) return result('', prediction === 'unknown' ? info() : null);
      kind = index;
      matched = true;
    }
    // The model only sees a curated product here. Never echo a sender's text in a reply.
    const intro = await complete(config,
      'You are Santa. Write one playful workshop update about elves making this toy. ' +
      'Use 5 to 12 words. End with an exclamation mark. No promises, links, names or delivery dates.',
      labels[kind], 32, signal);
    const sentence = intro.match(/^(?:The |Our )?elves [A-Za-z ,’'-]{5,105}[!.]/i)?.[0];
    return result(sentence ? sentence + ' ' : '', sentence || matched ? info() : null);
  } catch {
    return hint ? fallback() : result('', matched ? info() : null);
  }
}
