// Names are for the immediate greeting only. Never use them as player IDs.
export function parseWish(input) {
  const text = input.trim();
  const tag = text.match(/(?:^|\s)#([0-9a-f]{10})(?=\s|$)/i);
  const body = (tag ? text.replace(tag[0], ' ').trim() : text).replace(/^name:\s*/i, '');
  const named = body.match(/^(?:my name is |i['’]m |i am )?([\p{L}][\p{L}\p{M}'’ -]{0,23}?)(?:\s*[:–—]\s*|\s+-\s+|,?\s+(?:and\s+)?i(?: want| would like|['’]d like)\s+|,\s+)(.+)$/iu);
  const nickname = named?.[1].trim();
  const useName = nickname && !/^(?:hey|hello|hi|dear|santa|please|can|i want|i would|i need|a |an )\b/i.test(nickname);
  return {
    name: useName ? nickname : '',
    wish: useName ? named[2].trim().replace(/^wish:\s*/i, '') : body,
    invite: tag?.[1].toUpperCase() || '',
  };
}

export const badges = [
  'Peppermint Scout', 'Snowflake Tinker', 'Gingerbread Chef', 'Ribbon Ranger',
  'Cocoa Captain', 'Starlight Pilot', 'Aurora Artist', 'Sleigh Engineer',
  'Frost Keeper', 'Reindeer Whisperer', 'North Pole Champion',
];
