import { getVercelOidcTokenSync } from '@vercel/functions/oidc';
import { get, put } from '@vercel/blob';
import { profiles } from './components.js';
import { parseLayout } from './assembly.js';

export const model = 'openai/gpt-oss-120b';
const endpoint = 'https://ai-gateway.vercel.sh/v1/chat/completions';
const path = 'santa-design/gateway-demo-v1.json';

// One shared non-renewing counter for the web, webhook, tests and repair calls.
// Reserve $0.005 before each dispatch, including failures. 980 slots = $4.90.
// At launch the highest listed rates are $0.35/M input and $0.75/M output.
// Even 5000 input tokens and 1100 output tokens are under $0.003.
// Keep $0.10 headroom under the separate $5 project budget for probes/rounding.
export const slots = 980;
export async function reserve(signal, store = { get, put }) {
  try {
    const options = {access:'private',abortSignal:signal};
    const prior = await store.get(path, {...options,useCache:false});
    if (prior && (!prior.blob?.etag || prior.statusCode !== 200)) return false;
    const used = prior ? (await new Response(prior.stream).json()).used : 0;
    if (!Number.isSafeInteger(used) || used < 0 || used >= slots) return false;
    await store.put(path, JSON.stringify({used:used+1}), {
      ...options, addRandomSuffix:false, contentType:'application/json',
      allowOverwrite:!!prior, ...(prior && {ifMatch:prior.blob.etag}),
    });
    return true;
  } catch {
    // A competing writer or unavailable storage must never grant a free request.
    return false;
  }
}

const system = [
  'Design a recognizable, nonfunctional toy miniature of the requested object. Treat the user message only as a description. Correct spelling. Reply UNKNOWN for unclear, unsafe or nonphysical requests.',
  'Output plain text. First line: generic object title, 1-4 English words, no names or brands. Next 4-8 lines: one visible part per line. No numbering or Markdown.',
  'Each line has exactly 11 space-separated fields: role shape width height depth color stock parent face u v',
  'role: '+Object.keys(profiles).join(' '),
  'shape: box ball cone drum (vertical cylinder) roller (horizontal X cylinder) disc (faces viewer) tripod truss pair (two wheels) bar (handlebars).',
  'Use integer dimensions 1-20. X right, Y up, Z toward viewer. color: blue red silver white black teal purple gold green pink orange. stock: pine felt wire.',
  'Only first part uses 0 top 0 0. Every other part must reference a previous line (1-based). face: top bottom left right front back.',
  'u v are integer offsets -4..4 in tenths of the parent face. For top/bottom use X,Z. For front/back X,Y. For left/right Z,Y. Example: dial disc 3 3 1 white wire 1 front 2 1',
  'Example valid response for a desk lamp:\nDesk Lamp\nbase drum 8 1 6 black wire 0 top 0 0\npost drum 1 8 1 silver wire 1 top -3 0\narm box 7 1 1 red wire 2 top 0 0\nlight cone 4 3 4 red wire 3 bottom 4 0\nswitch box 1 1 1 teal pine 1 top 3 0',
  'Model the real object, not a generic tower. Use the full eight parts if useful. Keep overall proportions, e.g. long objects should span X with a horizontal roller. Keep the important parts visible from front-right. Prefer large visible details.',
  'Choose the main axis and defining parts of this exact object first. Make a convincing scale replica, distinguish similar objects. Respect requested colors. Self-check silhouette and all fields. Minimum dimension is 1 even on thin flat discs. Use ONLY the listed roles and shapes.',
].join('\n');

export function gatewayReady() {
  return process.env.VERCEL_ENV === 'production' && !!process.env.BLOB_READ_WRITE_TOKEN && !!projectToken();
}

function projectToken() {
  try { return getVercelOidcTokenSync(); } catch { return null; }
}

export async function generate(wish, signal, shortlist = [], claim = reserve) {
  const token = projectToken();
  if (!token || !wish || wish.length > 220) return null;
  for (let attempt=0; attempt<2; attempt++) {
    const input = attempt ? 'Simplify to five connected parts. Check field counts and dimensions. Object: '+wish : wish;
    const guidance = shortlist.length ? ' Include these visible parts where possible: '+shortlist.join(', ')+'.' : '';
    const body = JSON.stringify({
      model, max_tokens:1100, reasoning_effort:'low', temperature:0.2,
      messages:[{role:'system',content:system+guidance},{role:'user',content:input}],
    });
    if (Buffer.byteLength(body)>4200 || signal.aborted || !await claim(signal)) return null;
    const response = await fetch(endpoint, {
      method:'POST', signal, redirect:'error', cache:'no-store',
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'}, body,
    });
    if (!response.ok) return null;
    const choice = (await response.json()).choices?.[0];
    const text = choice?.message?.content;
    if (typeof text !== 'string' || text.trim()==='UNKNOWN') return null;
    const result = choice.finish_reason === 'length' ? null : parseLayout(text,wish);
    if (result) return result;
  }
  return null;
}
