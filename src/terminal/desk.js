import { classify, reply } from '../../lib/wishes.js';

const $ = (id) => document.getElementById(id);
const card = $('wishCard');
const input = $('wishText');
const form = $('wishForm');
const submit = form.querySelector('button');
const status = $('feedStatus');
let lastFeed = '';
let fetching = false;

async function updateFeed() {
  if (fetching || document.hidden || card.hidden || $('textStart').hidden) return;
  fetching = true;
  try {
    const response = await fetch('./api/turns', {
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw Error();
    const { turns } = await response.json();
    status.textContent = turns.length
      ? 'Catalog summaries only. Names and messages hidden.'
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

$('liveTexts').hidden = $('textStart').hidden;
new MutationObserver(updateFeed).observe(card, { attributes: true, attributeFilter: ['hidden'] });
setInterval(updateFeed, 4000);

// Keep texting and the online demo usable even when the 3D engine cannot start.
function showDesk(open) {
  card.hidden = !open;
  $('wishButton').setAttribute('aria-expanded', String(open));
}
$('wishButton').onclick = () => showDesk(card.hidden);
$('wishClose').onclick = () => showDesk(false);

async function ask(message) {
  const response = await fetch('./api/brain', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message }),
    signal: AbortSignal.timeout(6000),
  });
  // GitHub Pages and Vite can run the workshop without server functions.
  if (
    $('textStart').hidden &&
    (response.status === 404 ||
      response.status === 405 ||
      !response.headers.get('content-type')?.includes('application/json'))
  ) {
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
    const detail = await ask(message);
    if (input.value.trim() === message) input.value = '';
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
$('tryStart').onclick = () => {
  input.value = 'START';
  form.requestSubmit();
};

import('./main.js').catch(() => {
  $('loading').textContent = '3D unavailable. You can still message Santa here.';
  showDesk(true);
});
