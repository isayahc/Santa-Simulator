// Wire format is a closed vocabulary. Never send a prompt, name or model prose to the public workshop.
export const CUSTOM = 11;
export const paint = {
  purple:0x9454ed, gold:0xffb226, red:0xe73a47, blue:0x3982f6, green:0x27b974,
  pink:0xff79af, orange:0xff7629, white:0xfff6de, black:0x26324a, teal:0x08c4c4, silver:0xbdcede,
};
const colors = Object.keys(paint);
const slots = {
  toy:'dragon dinosaur unicorn rabbit bear bird fish castle rocket pizza robot rover tower sculpture pump'.split(' '),
  color:colors, trim:colors, material:['pine','felt','wire'],
  shape:['ball','block','barrel','cone'], size:['tall','wide','small'],
  sides:['wings','fins','wheels','arms','pods','none'], top:['crown','horns','ears','flag','star','dome','none'],
};
export const grammar = 'root ::= "unknown" | ' + Object.keys(slots).join(' " " ') + '\n' +
  Object.entries(slots).map(([key,list])=>key+' ::= '+list.map(x=>JSON.stringify(x)).join(' | ')).join('\n');
export const designer = 'Design a miniature toy. Choose one word per field in this order: ' +
  Object.entries(slots).map(([key,list])=>key+' ('+list.join(', ')+')').join('; ') +
  '. Use contrasting trim. Use pump for a vacuum pump. Use sculpture only if explicitly requested. If no toy fits, return unknown.';

export function valid(plan) {
  return !!plan && Object.keys(plan).length === Object.keys(slots).length &&
    Object.entries(slots).every(([key,options])=>options.includes(plan[key]));
}

const defaults = {
  dragon:'purple gold felt ball tall wings horns',
  dinosaur:'green orange pine ball wide none none',
  unicorn:'white pink felt ball tall none horns',
  rabbit:'white pink felt ball small none ears',
  bear:'orange white felt ball wide none ears',
  bird:'blue gold felt ball small wings none',
  fish:'teal orange felt ball wide fins none',
  castle:'gold red pine block tall none flag',
  rocket:'silver red wire barrel tall fins dome',
  pizza:'gold red pine barrel wide none none',
  robot:'blue white wire block tall arms dome',
  rover:'red silver wire block wide wheels flag',
  tower:'teal gold pine barrel tall none star',
  sculpture:'purple teal pine ball small pods star',
  pump:'blue silver wire barrel wide none none',
};
function words(value) {
  const parts = value.split(/\s+/);
  if (parts.length !== Object.keys(slots).length) return null;
  const plan = Object.fromEntries(Object.keys(slots).map((key,i)=>[key,parts[i]]));
  return valid(plan) ? plan : null;
}
export function subject(wish) {
  if (/\bvac{1,2}u{1,2}m[\s-]*pumps?\b/i.test(wish)) return 'pump';
  const match = wish.toLowerCase().match(/\b(dragon|dinosaur|dino|t[- ]?rex|unicorn|bunny|rabbit|bear|bird|fish|castle|rocket|spaceship|space ship|pizza|rover|tower|sculpture)s?\b/);
  if (match) return ({dino:'dinosaur',trex:'dinosaur',bunny:'rabbit',spaceship:'rocket'})[match[1].replace(/[- ]/g,'')] || match[1];
  if (/\brobot\b/i.test(wish) && /\b(wings|wheels|horns|crown|ears|fins)\b/i.test(wish)) return 'robot';
  return null;
}
export function design(wish, prediction) {
  const hint = subject(wish);
  const plan = prediction == null ? hint && words(hint+' '+defaults[hint]) : words(prediction);
  if (!plan) return null;
  if (hint) plan.toy = hint;
  if (!hint && ['sculpture','pump'].includes(plan.toy)) return null;
  const tokens = wish.toLowerCase().replace(/\bgolden\b/g,'gold').replace(/\byellow\b/g,'gold')
    .replace(/\bviolet\b/g,'purple').replace(/\bwood(en)?\b/g,'pine').match(/[a-z]+/g) || [];
  const requested = tokens.filter(t=>colors.includes(t));
  plan.color = requested[0] || plan.color;
  plan.trim = requested[1] || plan.trim;
  if (plan.trim === plan.color) plan.trim = plan.color === 'gold' ? 'red' : 'gold';
  for (const key of ['material','size','sides','top','shape']) {
    const explicit = tokens.find(t=>t !== 'none' && slots[key].includes(t));
    if (explicit) plan[key] = explicit;
  }
  if (['dragon','bird'].includes(plan.toy)) plan.sides = 'wings';
  if (['fish','rocket'].includes(plan.toy)) plan.sides = 'fins';
  if (plan.toy === 'unicorn') plan.top = 'horns';
  if (['rabbit','bear'].includes(plan.toy)) plan.top = 'ears';
  if (plan.toy === 'pump') Object.assign(plan,{sides:'none',top:'none',shape:'barrel'});
  if (plan.toy === 'pizza') Object.assign(plan,{sides:'none',top:'none',shape:'barrel'});
  if (plan.toy === 'castle') Object.assign(plan,{sides:'none',shape:'block'});
  return plan;
}
const title = s=>s[0].toUpperCase()+s.slice(1);
export function product(plan) {
  const name = title(plan.color)+' '+(plan.toy === 'pump' ? 'Vacuum Pump' : title(plan.toy));
  const features = [plan.sides,plan.top].filter(t=>t!=='none').join(' + ');
  return {name, request:'Blueprint', answer:'Blueprint ready! '+name+' in '+plan.material+
    ' with '+plan.trim+' trim'+(features?' · '+features:'')+'.'};
}
