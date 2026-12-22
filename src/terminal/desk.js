import { CUSTOM, design, product } from '../../lib/blueprints.js';
import { classify, classics, classicGift, reply } from '../../lib/wishes.js';
import { parseWish, badges } from '../../lib/wish-text.js';

const $ = (id) => document.getElementById(id);
const card = $('wishCard');
const input = $('wishText');
const form = $('wishForm');
const submit = form.querySelector('button');
const status = $('feedStatus');
const line = $('textStart').dataset.line;
// Desktop-mode iPads can also identify as MacIntel.
const platform = navigator.userAgentData?.platform || navigator.platform;
const isMac = /^(macOS|MacIntel)$/i.test(platform) &&
  !navigator.userAgentData?.mobile && (navigator.maxTouchPoints ?? 0) < 2 &&
  !/iPhone|iPad|iPod|Android|Mobile/i.test(navigator.userAgent);

if (line && isMac) {
  const link = document.createElement('a');
  link.id = 'textStart';
  link.textContent = 'Text START';
  link.title = 'Open Messages on Mac, then send START to Santa';
  link.setAttribute('aria-description', link.title);
  $('textStart').replaceWith(link);
}
$('textStart').hidden = !line;

function messagesLink(body) {
  return 'sms:' + line + '&body=' + encodeURIComponent(body);
}

let lastFeed = '';
let fetching = false;

async function updateFeed() {
  if (fetching || document.hidden || card.hidden || !line) return;
  fetching = true;
  try {
    const response = await fetch('./api/turns', {
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw Error();
    const { turns } = await response.json();
    status.textContent = turns.length
      ? 'Toy summaries only. Names and messages hidden.'
      : 'No texts yet. Send START to Santa.';
    const snapshot = JSON.stringify(turns);
    if (snapshot === lastFeed) return;
    lastFeed = snapshot;
    $('turns').replaceChildren(
      ...turns
        .slice(-5)
        .reverse()
        .map((turn) => {
          const row = document.createElement('li');
          const request = document.createElement('b');
          request.textContent = turn.user;
          const answer = document.createElement('p');
          answer.textContent = turn.reply || 'No confirmed reply yet.';
          row.append(request, answer);
          return row;
        }),
    );
  } catch {
    status.textContent = 'Inbox unavailable. Retrying…';
  } finally {
    fetching = false;
  }
}

$('liveTexts').hidden = !line;
new MutationObserver(updateFeed).observe(card, { attributes: true, attributeFilter: ['hidden'] });
setInterval(updateFeed, 4000);

// Keep texting and the online demo usable even when the 3D engine cannot start.
function showDesk(open) {
  card.hidden = !open;
  $('wishButton').setAttribute('aria-expanded', String(open));
}
$('wishButton').onclick = () => showDesk(card.hidden);
$('wishClose').onclick = () => showDesk(false);

const nick = $('nickname');
let invite = '', lastWish = '';
function compose() {
  const parsed = parseWish(input.value || lastWish);
  const name = nick.value.trim() || parsed.name;
  const tag = invite || parsed.invite;
  const body = (parsed.wish && !/^start$/i.test(parsed.wish)
    ? (name ? name + ': ' : '') + parsed.wish : 'START') + (tag ? ' #' + tag : '');
  if (line) {
    if (isMac) $('textWish').href = messagesLink(body);
    $('textWish').textContent = isMac ? 'Text ' + line : line;
    $('manualWish').textContent = body;
    $('copyWish').textContent = 'Copy text';
  }
  return body;
}
input.addEventListener('input', compose);
nick.addEventListener('input', compose);
$('copyWish').onclick = async () => {
  try {
    await navigator.clipboard.writeText(compose());
    $('copyWish').textContent = 'Copied!';
  } catch {
    const range = document.createRange();
    range.selectNodeContents($('manualWish'));
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
    $('copyWish').textContent = 'Select & copy';
  }
};
async function openCard() {
  const hash = new URLSearchParams(location.hash.slice(1));
  const code = hash.get('invite')?.toUpperCase();
  const token = hash.get('elves');
  invite = /^[A-F0-9]{10}$/.test(code || '') ? code : '';
  $('invitation').hidden = !invite;
  $('elfGame').hidden = !line;
  $('elfAlbum').hidden = true;
  if (line && isMac) {
    $('textStart').href = messagesLink(invite ? 'START #' + invite : 'START');
    $('santaInvite').href = $('textStart').href;
    $('santaNumber').textContent = line.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, '+1 ($1) $2-$3');
  }
  compose();
  if (invite) {
    $('invitation').textContent = 'Invite #' + invite + ' · Text Santa your first wish to unlock your friend’s gift. Browser trials don’t count.';
    showDesk(true);
  }
  if (!/^[a-f0-9]{24}$/.test(token || '')) return;
  showDesk(true);
  const album = $('elfAlbum');
  album.hidden = false;
  album.textContent = 'Opening your elf collection…';
  try {
    const response = await fetch('./api/badges?card=' + token);
    if (!response.ok) throw Error();
    const { count } = await response.json();
    const title = document.createElement('strong');
    title.textContent = badges[count - 1];
    const ribbon = document.createElement('small');
    ribbon.textContent = count + ' / ' + badges.length + ' ELF BADGES';
    const grid = document.createElement('div');
    grid.className = 'elfGrid';
    const icons = ['🍬','❄️','🍪','🎀','☕','⭐','🎨','🛷','🧊','🦌','👑'];
    badges.forEach((badge, i) => {
      const tile = document.createElement('button');
      tile.disabled = i >= count;
      tile.textContent = tile.disabled ? '·' : icons[i];
      tile.title = tile.disabled ? 'Locked' : badge;
      tile.setAttribute('aria-label', tile.title);
      tile.onclick = () => { title.textContent = badge; };
      grid.append(tile);
    });
    album.replaceChildren(ribbon, title, grid);
  } catch { album.textContent = 'Couldn’t open this badge. Text REWARDS for your latest link.'; }
}
window.addEventListener('hashchange', openCard);
openCard();

async function ask(message) {
  const classic = classicGift(message);
  if (classic) return { kind: classic.kind, reply: reply(classic.kind) };
  const response = await fetch('./api/brain', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message }),
    signal: AbortSignal.timeout(12000),
  });
  // GitHub Pages and Vite can run the workshop without server functions.
  if (
    !line &&
    (response.status === 404 ||
      response.status === 405 ||
      !response.headers.get('content-type')?.includes('application/json'))
  ) {
    const blueprint = design(message);
    if (blueprint) return { kind: CUSTOM, blueprint, reply: product(blueprint).answer };
    const kind = classify(message);
    return { kind, reply: reply(kind) };
  }
  if (!response.ok) throw Error();
  return response.json();
}

form.onsubmit = async (event) => {
  event.preventDefault();
  const message = input.value.trim();
  if (!message || submit.disabled) return;
  submit.disabled = $('tryStart').disabled = true;
  $('inference').hidden = true;
  submit.textContent = 'Sending…';
  input.blur();
  try {
    const parsed = parseWish(message);
    const name = nick.value.trim() || parsed.name;
    const detail = await ask(parsed.wish || 'START');
    if (detail.title) detail.reply = detail.title + '! ' + detail.reply;
    if (name && detail.kind >= 0) detail.reply = 'Ho ho ho, ' + name + '! ' + detail.reply;
    lastWish = message;
    if (input.value.trim() === message) input.value = '';
    compose();
    $('wishAnswer').textContent = detail.reply;
    document.dispatchEvent(new CustomEvent('browser-wish', { detail }));
    if (detail.inference) {
      const { provider, model, ms } = detail.inference;
      $('inference').textContent = provider + ' · ' + model + ' · ' + ms + ' ms';
      $('inference').hidden = false;
    }
    card.scrollTop = 0;
  } catch {
    $('wishAnswer').textContent = 'Santa’s line is busy. Please try again.';
  } finally {
    submit.disabled = $('tryStart').disabled = false;
    submit.textContent = 'Ask Santa';
  }
};
for (const { label } of classics) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.onclick = () => {
    if (submit.disabled) return;
    input.value = 'Classic ' + label;
    form.requestSubmit();
  };
  $('classics').append(button);
}
$('tryStart').onclick = () => {
  input.value = 'START';
  form.requestSubmit();
};

import('./main.js').catch(() => {
  $('loading').textContent = '3D unavailable. You can still message Santa here.';
  showDesk(true);
});
