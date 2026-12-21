import { profiles, decompose, identify } from './components.js';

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
    const along = axis === 0 ? 2 : 0;
    const across = axis === 1 ? 2 : 1;
    if (part.offset) offsets.unshift(part.offset[0]/10);
    for (const offset of offsets) {
      at[along] = parent.at[along]+offset*parent.size[along];
      at[across] = parent.at[across]+(part.offset?.[1] || 0)*parent.size[across]/10;
      if (!parts.some(p=>overlaps(p,{at,size:part.size}))) {
        part.face = face;
        part.at = at;
        return true;
      }
    }
  }
  return false;
}

// Only validated terms and bounded dimensions can enter shared event data.
const shapes = ['box','ball','cone','drum','roller','disc','tripod','truss','pair','bar'];
function layoutPart(row,i) {
  if (!Array.isArray(row) || row.length!==10) return null;
  const [shape,x,y,z,color,stock,parent,face,u,v] = row;
  if (!shapes.includes(shape) || !colors.includes(color) || !['pine','felt','wire'].includes(stock) ||
      ![x,y,z].every(n=>Number.isInteger(n) && n>=1 && n<=20) ||
      ![u,v].every(n=>Number.isInteger(n) && Math.abs(n)<=4) ||
      !Number.isInteger(parent) || (i===0 ? parent!==0 : parent<1 || parent>i) ||
      typeof face!=='string' || !Object.hasOwn(normals,face)) return null;
  return {shape, size:[x,y,z], color, stock, ...(i && {parent:parent-1,face,offset:[u,v]})};
}

export function parseLayout(text,wish) {
  if (text.length>1800) return null;
  const [title,...lines] = text.trim().split(/\r?\n/);
  if (!/^[A-Za-z]{2,20}( [A-Za-z]{2,20}){0,3}$/.test(title) || !grounded(title,wish)) return null;
  const roles = [], layout = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    const fields = line.trim().toLowerCase().split(/\s+/);
    if (fields.length<11 || fields.length>12) return null;
    const role = fields.splice(0,fields.length-10).join(' ');
    if (!/^[a-z][a-z _-]*$/.test(role)) return null;
    const row = fields.map((value,i)=>[1,2,3,6,8,9].includes(i) ? Number(value) : value);
    // A drawing plane has no thickness. Give flat details one unit of toy stock.
    if (row.slice(1,4).filter(x=>x===0).length===1)
      for (let i=1;i<=3;i++) if (row[i]===0) row[i]=1;
    // Normalize shape synonyms before applying the strict public schema.
    const label = role.replace(/^(front|rear|left|right)_/, '');
    const name = label==='handlebar' ? 'handlebars' : identify(label);
    if (!name) return null;
    if (['cylinder','rod','tube','pipe','needle'].includes(row[0])) {
      const [,x,y,z] = row;
      row[0] = x>y && x>z ? 'roller' : z>y ? 'disc' : 'drum';
    }
    if (['lid','lever','block','blade','wing','panel'].includes(row[0])) row[0]='box';
    if (row[0]==='light') row[0]='ball';
    if (row[4]==='yellow') row[4]='gold';
    if (row[4]==='gray' || row[4]==='grey') row[4]='silver';
    if (row[0]==='dial') row[0]='disc';
    if (row[0]==='bar' && name!=='handlebars') row[0]='box';
    if (row[0]==='pair' && name!=='wheels') row[0]='disc';
    roles.push(name);
    layout.push(row);
  }
  const blueprint = {type:'assembly',roles,layout};
  // Preserve the model's component choices when its geometry is implausible.
  // Use the shared part profiles for another layout, without a new model call.
  const checked = compile(blueprint);
  if (!checked) return null;
  const span = [0,1,2].map(axis =>
    Math.max(...checked.map(p=>p.at[axis]+p.size[axis]/2)) -
    Math.min(...checked.map(p=>p.at[axis]-p.size[axis]/2)));
  const unstable = span[1] > 3*Math.max(span[0],span[2]);
  if (unstable || layout.some(([shape,x,y,z],i) =>
    (roles[i]==='wheel' && (Math.max(x,y)>Math.min(x,y)*1.4 || checked[i].at[1]>checked[i].size[1]*.65)) ||
    (shape==='pair' && x<y*1.5) || (shape==='tripod' && y<2))) {
    const distinct = [...new Set(roles.map(r=>r==='wheel' && roles.filter(n=>n==='wheel').length>1?'wheels':r))];
    return planAssembly(title+'\n'+distinct.join(', '),wish);
  }
  return {title,blueprint};
}

export function compile(plan) {
  if (plan?.type !== 'assembly' || Object.keys(plan).length !== 3 ||
      !Array.isArray(plan.roles) || plan.roles.length < 3) return null;
  const detailed = Object.hasOwn(plan,'layout');
  if (detailed) {
    if (!Array.isArray(plan.layout) || plan.layout.length!==plan.roles.length ||
        plan.roles.length>8 || new Set(plan.roles).size<3) return null;
  } else if (!colors.includes(plan.color) || plan.roles.length>6 ||
      new Set(plan.roles).size !== plan.roles.length) return null;
  const parts = [];
  for (const role of plan.roles) {
    if (typeof role !== 'string' || !Object.hasOwn(profiles,role)) return null;
    if (detailed) {
      const part = layoutPart(plan.layout[parts.length],parts.length);
      if (!part) return null;
      part.role = role;
      if (!parts.length) part.at = [0,0,0];
      else if (!mount(parts,part)) return null;
      parts.push(part);
      continue;
    }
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

function grounded(title, wish) {
  // Require at least one grounded object word. Tolerate spelling variation by
  // comparing the consonants, e.g. doubled letters in a typo.
  const key = s=>s.toLowerCase().replace(/[aeiou]/g,'').replace(/(.)\1+/g,'$1');
  const words = (wish.toLowerCase().match(/[a-z]+/g) || []).map(key);
  return title.split(' ').some(w=>key(w).length>=2 && words.includes(key(w)));
}

export function planAssembly(output, wish) {
  const brief = decompose(output);
  if (!brief || !grounded(brief.title,wish)) return null;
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
