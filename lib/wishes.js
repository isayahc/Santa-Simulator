// Stable indices match the Rust recipes. Public labels are fixed, never sender input.
export const catalog = [
  [
    'train',
    'Slow Motion Express',
    'It runs on time if you push it on time.',
    /\b(train|locomotive|subway|amtrak|railroad|choo choo)\b/,
  ],
  [
    'private jet',
    'Paper Class Air',
    'First class seats. You supply the runway and the throwing arm.',
    /\b(jet|airplane|plane|helicopter|drone|flight|rocket|spaceship)\b/,
  ],
  [
    'sports car',
    'Lambortini',
    'Zero to sixty in one trip down the stairs.',
    /\b(lambo\w*|ferrari|car|tesla|porsche|bmw|mercedes|bugatti|corvette|mustang|truck|suv|rover|cybertruck|vehicle|mclaren|rolls royce)\b/,
  ],
  [
    'robot',
    'ChatGPFree',
    'It runs locally. Wind it up every six steps.',
    /\b(robot\w*|droid|bot|ai|chatgpt|optimus|humanoid)\b/,
  ],
  [
    'smartphone',
    'iPine Pro Max',
    'Three cameras. All wood. The screen is a painting of good reception.',
    /\b(i ?phone\d*|smart ?phone|phone|android|galaxy|samsung|pixel|ipad|tablet)\b/,
  ],
  [
    'game console',
    'PlayStationary 5',
    'One game included. The pause screen is permanent.',
    /\b(ps ?[1-9]|play ?station\d*|x ?box\w*|nintendo|switch|steam deck|console|game ?boy|video game\w*|controller)\b/,
  ],
  [
    'sneakers',
    'Air Gordons',
    'The air is real. We left a little space in the toes.',
    /\b(jordans?\d*|sneakers?|shoes?|nikes?|yeezys?|boots?|air max|air force|dunks?|adidas|trainers?)\b/,
  ],
  [
    'headphones',
    'AirPlanks Max',
    'Noise cancellation by two extremely thick felt pads.',
    /\b(air ?pods?\w*|head ?phones?|ear ?buds?|beats|headset|earphones?)\b/,
  ],
  [
    'house',
    'Studio Apparently',
    'Detached. Fully paid off. Fits on your windowsill.',
    /\b(house|home|apartment|mansion|condo|castle|penthouse|townhouse|villa)\b/,
  ],
  [
    'laptop',
    'MacBlock Air',
    'No fans, no updates, no processor. Absolutely silent.',
    /\b(mac ?book\w*|laptop|computer|pc|desktop|chromebook|thinkpad|imac)\b/,
  ],
  [
    'watch',
    'Fauxlex',
    'Handcrafted. Both hands point to Christmas morning.',
    /\b(rolex|watch|apple watch|smartwatch|patek|cartier|timepiece)\b/,
  ],
].map(([request, name, joke, pattern], kind) => ({ kind, request, name, joke, pattern }));

// Explicit demo requests only. Leave ordinary wishes with the designer.
export const classics = ['PS5', 'iPhone', 'Lamborghini', 'AirPods'].map(label => ({
  label, kind: classify(label),
}));
export function classicGift(text) {
  const key = text.trim().toLowerCase();
  return classics.find(({ label, kind }) =>
    key === 'classic ' + label.toLowerCase() || key === catalog[kind].name.toLowerCase());
}

export const greeting = 'What do you want for Christmas? Try an iPhone, a PS5 or a Lamborghini.';
export const clarify =
  'My elves need a hint. What shape or parts should it have?';
export function classify(text) {
  const words = text
    .toLowerCase()
    .replace(/(iphone|ps|xbox|playstation)([0-9]+)(pro|max|plus)/g, '$1$2 $3')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  if (
    !words ||
    /^(start|hi|hey|hello|howdy|yo|sup|test|hi there|merry christmas|ho ho ho|santa|santa claus)( santa( claus)?)?$/.test(
      words,
    )
  )
    return -1;
  return catalog.find((item) => item.pattern.test(words))?.kind ?? -2;
}
export function reply(kind) {
  const item = catalog[kind];
  return item
    ? 'Best I can do is the ' + item.name + '. ' + item.joke
    : kind === -1
      ? greeting
      : clarify;
}
