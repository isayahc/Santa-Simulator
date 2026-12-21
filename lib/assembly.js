import { profiles, decompose } from './components.js';

const colors = ['red','blue','gold','green','white','black','pink','purple','orange','teal','silver'];
const normals = {top:[1,1],bottom:[1,-1],left:[0,-1],right:[0,1],front:[2,1],back:[2,-1]};

function overlaps(a,b) {
  return a.at.every((v,i)=>2*Math.abs(v-b.at[i]) < a.size[i]+b.size[i]-0.001);
}

// Attach only to earlier parts. Try the requested face first, then spare faces.
// These are bounding-box checks for a toy preview, not fabrication tolerances.
function mount(parts, part) {
  const parent = parts[part.parent];
  for (const face of new Set([part.face,...Object.keys(normals)])) {
    const [axis,sign] = normals[face];
    const at = parent.at.slice();
    at[axis] += sign*(parent.size[axis]+part.size[axis])/2;
    const offsets = part.role==='handlebars' ? [0.4,0,-0.3] :
      part.role==='seat' ? [-0.25,0,0.3] : [0,-0.3,0.3];
    for (const offset of offsets) {
      const slide = axis === 0 ? 2 : 0;
      at[slide] = parent.at[slide]+offset*parent.size[slide];
      if (!parts.some(p=>overlaps(p,{at,size:part.size}))) {
        part.face = face;
        part.at = at;
        return true;
      }
    }
  }
  return false;
}

// Only the selected component vocabulary and paint cross the public event feed.
export function compile(plan) {
  if (plan?.type !== 'assembly' || Object.keys(plan).length !== 3 || !colors.includes(plan.color) ||
      !Array.isArray(plan.roles) || plan.roles.length < 3 || plan.roles.length > 6 ||
      new Set(plan.roles).size !== plan.roles.length) return null;
  const parts = [];
  for (const role of plan.roles) {
    if (typeof role !== 'string' || !Object.hasOwn(profiles,role)) return null;
    const [shape,dimensions,paint,stock,face,anchor] = profiles[role].split(' ');
    const part = {role,shape,size:[...dimensions].map(Number),color:parts.length?paint:plan.color,stock};
    if (!parts.length) {
      if (face) return null;
      part.at = [0,0,0];
    } else {
      part.parent = Math.max(0,parts.findIndex(p=>p.role===anchor));
      part.face = face || 'top';
      if (!mount(parts,part)) return null;
    }
    parts.push(part);
  }
  const min = [0,1,2].map(i=>Math.min(...parts.map(p=>p.at[i]-p.size[i]/2)));
  const span = min.map((v,i)=>Math.max(...parts.map(p=>p.at[i]+p.size[i]/2))-v);
  const scale = Math.min(2/span[0],1.92/span[1],1.65/span[2]);
  for (const part of parts) {
    part.at = part.at.map((v,i)=>(v-min[i]-(i===1?0:span[i]/2))*scale);
    part.size = part.size.map(v=>v*scale);
  }
  return parts;
}

export function planAssembly(output, wish) {
  const brief = decompose(output);
  if (!brief) return null;
  // Require at least one grounded object word. Tolerate spelling variation by
  // comparing the consonants, e.g. doubled letters in a typo.
  const key = s=>s.toLowerCase().replace(/[aeiou]/g,'').replace(/(.)\1+/g,'$1');
  const words = (wish.toLowerCase().match(/[a-z]+/g) || []).map(key);
  if (!brief.title.split(' ').some(w=>key(w).length>=2 && words.includes(key(w)))) return null;
  const roles = brief.roles;
  const root = roles.find(r=>profiles[r].split(' ').length===4) || 'body';
  const requested = wish.toLowerCase().replace(/\byellow\b/g,'gold').match(/[a-z]+/g) || [];
  const color = requested.find(c=>colors.includes(c)) || profiles[root].split(' ')[2];
  const ordered = [root,...roles.filter(r=>r!==root)].slice(0,6);
  // Place supports before parts which mount to them.
  for (const role of [...ordered]) {
    const anchor = profiles[role].split(' ')[5];
    const index = ordered.indexOf(anchor);
    if (index > ordered.indexOf(role)) {
      ordered.splice(index,1);
      ordered.splice(ordered.indexOf(role),0,anchor);
    }
  }
  const blueprint = {type:'assembly',roles:ordered,color};
  return compile(blueprint) ? {title:brief.title,blueprint} : null;
}

export function assemblyProduct(plan) {
  const name = 'Prototype · ' + plan.roles.slice(1,3).join(' + ');
  return {name, request:'Prototype', answer:'My elves sketched '+plan.roles.length+
    ' pieces including '+plan.roles.slice(1,4).join(', ')+'.'};
}
