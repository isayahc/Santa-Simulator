import { MathUtils } from 'three';
import { box, group } from './primitives.js';

// Pose the existing actor in wall time. Simulation speed and elf scheduling stay independent.
export function phoneRig(head, [left, right]) {
  const phone = group(right, -0.083, 0.096, 0.535);
  phone.name = 'phone';
  phone.visible = false;
  box(phone, 0x142133, 0, 0, 0, 0.175, 0.308, 0.032);
  box(phone, 0x89faf3, 0, 0, -0.017, 0.151, 0.277, 0.005);
  box(phone, 0xffffff, 0.008, 0.061, -0.022, 0.105, 0.043, 0.006);
  box(phone, 0x19897e, 0, 0.007, 0.017, 0.156, 0.277, 0.006);
  box(phone, 0x0f1d30, 0.047, 0.106, 0.023, 0.043, 0.043, 0.011);
  box(phone, 0xffdc8a, 0, 0, 0.024, 0.042, 0.042, 0.01).rotation.z = Math.PI / 4;

  return (seconds) => {
    const lift =
      MathUtils.smoothstep(seconds, 0, 1.05) * (1 - MathUtils.smoothstep(seconds, 5.9, 7));
    const read =
      MathUtils.smoothstep(seconds, 0.55, 1.4) * (1 - MathUtils.smoothstep(seconds, 5.6, 6.55));
    const tap =
      MathUtils.smoothstep(seconds, 2.9, 3.6) * (1 - MathUtils.smoothstep(seconds, 5, 5.6));
    right.rotation.set(1.06 - 1.26 * lift, -0.08 - 0.31 * lift, 0);
    left.rotation.set(
      1.06 - 1.26 * tap + 0.035 * Math.sin(14 * seconds) * tap,
      0.08 + 0.55 * tap,
      0,
    );
    head.rotation.set(0.37 * read, 0.18 * read, -0.045 * read);
    phone.rotation.set(-right.rotation.x + 0.27, 0.21, -0.05);
    phone.visible = lift > 0;
  };
}

// A missing API is normal on static builds. Never poll a third-party origin.
export function listenForTexts(receive) {
  const seen = new Set();
  const poll = async () => {
    if (!document.hidden) {
      try {
        const response = await fetch('./api/linq', {
          cache: 'no-store',
          signal: AbortSignal.timeout(5000),
        });
        if (response.status === 404) return;
        if (!response.ok) throw Error('Linq unavailable');
        if (!response.headers.get('content-type')?.includes('application/json')) return;
        const { ready, events, pulse } = await response.json();
        if (!ready) return;
        for (const item of events ?? (pulse ? [pulse] : [])) {
          if (!item.id || seen.has(item.id)) continue;
          seen.add(item.id);
          if (seen.size > 128) seen.delete(seen.values().next().value);
          receive(item.kind ?? -1, item.id, item.blueprint);
        }
      } catch {
        setTimeout(poll, 10000);
        return;
      }
    }
    setTimeout(poll, 2000);
  };
  poll();
}
