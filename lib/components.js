// Reusable part profiles, never whole products. Dimensions are relative XYZ units.
// Preferred mount and parent are resolved after the model identifies components.
export const profiles = {
  body: 'box 645 blue pine',
  shell: 'roller 845 teal wire',
  frame: 'truss 832 blue pine',
  base: 'box 815 black pine bottom',
  motor: 'roller 544 blue wire left',
  tank: 'drum 454 silver wire right',
  tube: 'roller 933 blue wire',
  handle: 'box 421 black pine top',
  post: 'drum 262 silver wire top',
  stand: 'tripod 555 black wire bottom',
  arm: 'box 511 blue wire top post',
  blade: 'box 611 silver wire right arm',
  battery: 'box 423 black wire bottom',
  screen: 'box 431 teal wire front',
  switch: 'box 121 red wire front',
  dial: 'disc 221 white wire front',
  wheel: 'disc 331 black wire front',
  wheels: 'pair 941 black wire bottom',
  handlebars: 'bar 134 black wire top',
  gear: 'disc 331 gold wire front',
  axle: 'roller 711 silver wire bottom',
  shaft: 'roller 311 silver wire left',
  rotor: 'disc 441 gold wire back',
  knob: 'disc 111 gold wire front',
  light: 'cone 343 gold wire right arm',
  lens: 'roller 144 teal wire right',
  ring: 'roller 144 gold wire left',
  eyepiece: 'roller 222 black wire left ring',
  pedal: 'disc 221 black pine front',
  seat: 'box 212 red felt top',
  lid: 'box 413 silver wire top',
  wing: 'box 511 blue pine right',
  tail: 'cone 232 red pine top',
  fin: 'box 231 gold pine top',
  foot: 'box 212 black wire bottom',
  needle: 'drum 141 silver wire bottom arm',
  spool: 'drum 232 red felt top',
  pad: 'box 313 red felt front',
  panel: 'box 531 silver wire front',
  keys: 'box 714 white pine top',
  cable: 'roller 511 black wire left',
  hose: 'roller 411 black wire right',
  pipe: 'drum 141 silver wire top',
  valve: 'drum 222 red wire top',
  nozzle: 'roller 211 silver wire right hose',
  filter: 'drum 232 white felt bottom',
  bell: 'cone 333 gold wire top',
  head: 'ball 333 blue pine top',
  neck: 'drum 242 blue wire top',
  eye: 'disc 111 white wire front head',
  ear: 'ball 121 pink felt top head',
  leg: 'box 131 blue pine bottom',
  hook: 'box 121 gold wire bottom',
  dish: 'disc 441 silver wire front',
  bag: 'ball 354 red felt back',
  basket: 'drum 323 silver wire bottom',
  antenna: 'drum 151 silver wire top',
};

const synonyms = {
  led:'light', tower:'post', periscope:'pipe', leverarm:'arm', grille:'panel', vent:'panel',
  casing:'body', housing:'body', case:'body', chassis:'frame', hull:'shell', cover:'lid',
  propeller:'rotor', impeller:'rotor', fan:'rotor', hatch:'lid', rudder:'fin',
  cylinder:'tank', barrel:'tube', chamber:'tank', reservoir:'tank', engine:'motor',
  handlebar:'handle', piston:'shaft', terminal:'cable', coil:'spool',
  grip:'handle', lever:'arm', support:'stand', mount:'stand', tripod:'stand',
  gauge:'dial', meter:'dial', regulator:'dial', button:'switch', display:'screen',
  inlet:'nozzle', outlet:'nozzle', spout:'nozzle', wand:'pipe', suction:'nozzle',
  wire:'cable', cord:'cable', key:'keys', keycap:'keys', bulb:'light', lamp:'light',
  bobbin:'spool', thread:'spool', container:'tank', stick:'post', seatbelt:'pad',
};

export function identify(description) {
  if (/[^\x20-\x7e]/.test(description)) return;
  const words = description.toLowerCase().match(/[a-z]+/g) || [];
  for (const word of words.reverse()) {
    for (const candidate of [word, word.replace(/s$/, '')]) {
      if (Object.hasOwn(profiles, candidate)) return candidate;
      if (Object.hasOwn(synonyms, candidate)) return synonyms[candidate];
    }
  }
}

export const examples = [
  {role:'user',content:'toy car'},
  {role:'assistant',content:'Car\nbody, wheel, axle, seat, light'},
  {role:'user',content:'toy desk lamp'},
  {role:'assistant',content:'Desk Lamp\nbase, post, arm, switch, bulb'},
];
export const brief = 'Answer with the object name and five different components of that object. Focus on its distinctive visible parts. Correct spelling. No commentary.';

export function decompose(output) {
  if (typeof output !== 'string' || output.length > 360) return null;
  const [title,...lines] = output.trim().split(/\r?\n/);
  if (!/^[A-Za-z]{2,20}( [A-Za-z]{2,20}){0,3}$/.test(title) ||
      /\b(unknown|unidentified|toy|thing|object|unspecified|nothing|none|sorry|sculpture)\b/i.test(title)) return null;
  const roles = [...new Set(lines.join(',').split(/[,;]/).map(identify).filter(Boolean))];
  if (roles.length < 3 || !roles.some(r=>!['body','frame','base','shell','handle','lid'].includes(r))) return null;
  return {title,roles};
}
