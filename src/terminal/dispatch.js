const $ = id => document.getElementById(id);
const key = 'polar.toys.v4';
const number = n => n.toLocaleString('en-US');

function deliveryStatus(state, routes) {
  const { benchFault, fault, hold, mode, assembly, missing, made, loaded, paused } = state;
  if (benchFault) return ['BENCH', 'Bench stopped · ' + benchFault];
  if (fault) return ['LIFT', 'Lift fault · Bay ' + (fault.j + 1)];
  if (hold) return ['HOLD', hold + ' on hold · Review inspection in Terminal → Manifest'];
  const blocked = routes.find(r => !r.enabled && r.t < 1);
  if (mode === 'Consolidating' && blocked)
    return ['ROUTE', 'Shipment waiting · Resume ' + blocked.place + ' in Globe → Manifest'];
  if (paused) return ['', 'Paused · Press play to resume deliveries'];
  if (made > loaded) return ['', (made - loaded) + ' on the belt to the sleigh'];
  if (assembly) return ['', 'Assembly in progress · Next stop, the sleigh'];
  if (missing.length) return ['STOCK', 'Waiting for ' + missing.join(', ') + ' · Ship ' + mode.toLowerCase()];
  return ['', 'Materials ready · No delays detected'];
}

export function createDispatch(routes) {
  const dialog = $('shift'), button = $('dispatch'), meter = $('toyGoal');
  const events = [], type = $('eventType'), elf = $('routeElf');
  for (const route of routes) elf.add(new Option(route.elf + ' · ' + route.place, route.elf));
  let dirty = true, previous = 0, total = 0, saved = true;
  function readTotal() {
    try {
      const n = Number(localStorage.getItem(key));
      if (Number.isSafeInteger(n) && n >= 0) total = Math.max(total, n);
    } catch { saved = false; }
  }
  readTotal();

  function render() {
    if (!dialog.open || !dirty) return;
    const list = $('events');
    const rows = [];
    for (const item of events) {
      if (type.value && item.type !== type.value) continue;
      if (elf.value && item.elf !== elf.value) continue;
      const row = document.createElement('li');
      const time = document.createElement('small');
      time.textContent = Math.floor(item.at / 60) + 'm ' + Math.floor(item.at % 60) + 's';
      row.append(time, [item.elf, item.text].filter(Boolean).join(' · '));
      rows.push(row);
      if (rows.length === 60) break;
    }
    list.replaceChildren(...(rows.length ? rows : ['No matching events yet.']));
    dirty = false;
  }
  button.onclick = () => { dialog.showModal(); render(); };
  type.onchange = elf.onchange = () => {
    dirty = true;
    $('events').scrollTop = 0;
    render();
  };
  return {
    loaded: 0,
    log(at, type, text, elf) {
      events.unshift({ at, type, text, elf });
      if (events.length > 1000) events.pop();
      dirty = true;
    },
    update(state) {
      const { made, loaded } = state;
      if (made > previous) {
        readTotal();
        const before = total;
        total += made - previous;
        previous = made;
        try { localStorage.setItem(key, String(total)); } catch { saved = false; }
        if (before < meter.max && total >= meter.max) {
          $('victory').hidden = false;
          setTimeout(() => { $('victory').hidden = true; }, 8000);
        }
      }
      const done = total >= meter.max;
      const [delay, status] = deliveryStatus(state, routes);
      meter.value = Math.min(meter.max, total);
      $('goalCount').textContent = done ? '★ Goal met' : number(total) + ' / 2,025';
      $('goalSummary').textContent = (done ? '★ Christmas saved! ' : '') +
        number(total) + ' / 2,025 toys' + (saved ? ' on this device' : ' this session') +
        ' · This run produced ' + made + ' and loaded ' + loaded;
      $('delivery').textContent = status;
      button.title = status + ' · Open dispatch log';
      button.dataset.delay = String(Boolean(delay));
      button.querySelector('small').textContent = (delay || 'TOYS') + ' · LOG ↗';
      button.setAttribute('aria-label', 'Toy goal and dispatch log. ' + status);
      render();
    },
  };
}
