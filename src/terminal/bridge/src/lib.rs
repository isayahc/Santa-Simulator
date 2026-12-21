//! Polar Freight host adapter. Each exported call runs on the browser main thread.
use forma_core::lifecycle::*;
use std::{cell::RefCell, collections::VecDeque};
#[derive(Default)]
struct Lift {
    box_id: usize,
    phase: usize,
    time: f64,
    stable: f64,
    lot: usize,
    pickup: f64,
    kind: usize,
    z: f64,
    y: f64,
}
// (pieces, nominal grams). Repeated pieces are verified independently.
const BOM: [&[(usize, usize)]; 11] = [
    &[
        (1, 78),
        (1, 62),
        (1, 38),
        (1, 14),
        (4, 9),
        (2, 4),
        (1, 7),
        (2, 2),
    ],
    &[(1, 54), (2, 19), (1, 6), (1, 9), (1, 8), (1, 3), (2, 1)],
    &[
        (1, 70),
        (1, 47),
        (1, 28),
        (1, 12),
        (4, 11),
        (2, 5),
        (1, 6),
        (2, 3),
    ],
    &[
        (1, 66),
        (1, 41),
        (2, 13),
        (2, 18),
        (2, 1),
        (1, 4),
        (1, 12),
        (1, 8),
    ],
    // Phone, handheld, sneakers, headphones, home, laptop and watch.
    &[(1, 48), (1, 8), (1, 7), (3, 2), (1, 3)],
    &[(1, 51), (1, 9), (2, 14), (1, 3), (4, 1)],
    &[(2, 18), (2, 13), (2, 7), (2, 3), (4, 1)],
    &[(1, 15), (2, 9), (2, 19), (2, 6)],
    &[(1, 39), (1, 57), (2, 16), (1, 5), (2, 4), (1, 7)],
    &[(1, 54), (1, 8), (1, 36), (1, 9), (1, 12), (1, 3)],
    &[(1, 22), (1, 7), (2, 9), (2, 1), (1, 3)],
];
#[no_mangle]
pub extern "C" fn spec(k: usize, row: usize, grams: bool) -> usize {
    let (q, g) = Y.with(|v| v.borrow().bill(k)[row]);
    if grams {
        g
    } else {
        q
    }
}
#[derive(Default)]
struct Bench {
    measured: Vec<f64>,
    placed: usize,
    stable: u32,
    sum: f64,
    last: u64,
}
impl Bench {
    fn count(bill: &[(usize, usize)]) -> usize {
        bill.iter().map(|p| p.0).sum()
    }
    fn ready(&self, bill: &[(usize, usize)]) -> bool {
        self.placed == Self::count(bill)
    }
}
// One sample per physics tick. Only a released part can pass either check.
#[no_mangle]
pub extern "C" fn bench_sample(
    index: usize,
    seat: bool,
    force: f64,
    speed: f64,
    error: f64,
    released: bool,
    locked: bool,
) -> bool {
    Y.with(|v| {
        let mut a = v.borrow_mut();
        if a.timers[3] != 1200
            || a.bench.last == a.clock
            || index != a.bench.placed
            || a.bench.measured.len() != index + seat as usize
        {
            return false;
        }
        let k = a.recipe(a.kits + 1);
        let Some(target) = a.bill(k)
            .iter()
            .flat_map(|(q, g)| std::iter::repeat(*g).take(*q))
            .nth(index)
        else {
            return false;
        };
        let now = a.clock;
        let b = &mut a.bench;
        if b.last + 1 != now {
            b.stable = 0;
            b.sum = 0.
        }
        b.last = now;
        let grams = force * 1000. / 9.81;
        let valid = released
            && speed.is_finite()
            && speed.abs() < 0.003
            && error.is_finite()
            && error.abs() < 0.0015
            && if seat {
                locked && force.abs() < 0.0001
            } else {
                !locked && (grams - target as f64).abs() <= target as f64 * 0.04
            };
        if !valid {
            b.stable = 0;
            b.sum = 0.;
            return false;
        }
        b.stable += 1;
        b.sum += grams;
        if b.stable < 30 {
            return false;
        }
        if seat {
            b.placed += 1
        } else {
            b.measured.push(b.sum / b.stable as f64)
        }
        b.sum = 0.;
        b.stable = 0;
        true
    })
}
#[no_mangle]
pub extern "C" fn weigh_in(n: usize, index: usize) -> f64 {
    Y.with(|v| {
        let a = v.borrow();
        if n == a.kits + 1 {
            a.bench.measured.get(index).copied().unwrap_or(0.)
        } else {
            a.gifts
                .get(n.wrapping_sub(1))
                .and_then(|g| g.masses.get(index))
                .copied()
                .unwrap_or(0.)
        }
    })
}

struct Yard {
    custom: Vec<Vec<(usize, usize)>>,
    wishes: VecDeque<(usize, usize)>,
    bench: Bench,
    inbound: VecDeque<(u64, usize, Vec<String>)>,
    batch: Vec<String>,
    gifts: Vec<Gift>,
    loaded: usize,
    freight: [Freight; 24],
    ledger: Ledger,
    lifts: [Lift; 3],
    bins: [VecDeque<String>; 6],
    timers: [u32; 4],
    clock: u64,
    kits: usize,
    landed: usize,
    serial: usize,
}
thread_local! {static Y:RefCell<Yard>=RefCell::new(Yard{custom:vec![],wishes:VecDeque::new(),bench:Bench::default(),inbound:Default::default(),batch:vec![],gifts:vec![],loaded:0,freight:Default::default(),ledger:Ledger::new(vec![]).unwrap(),lifts:Default::default(),bins:Default::default(),timers:[0;4],clock:0,kits:0,landed:0,serial:0});}
fn part(k: usize, q: u64) -> Amount {
    Amount {
        material: ["wood", "fiber", "metal"][k % 3].into(),
        unit: Unit::Piece,
        quantity: q,
    }
}
/// Reserve an unstarted kit. Material already on the belt belongs to the current order.
#[no_mangle]
pub extern "C" fn request_toy(kind: usize) -> usize {
    Y.with(|v| {
        let mut a = v.borrow_mut();
        if kind >= BOM.len() + a.custom.len() || a.wishes.len() >= 64 {
            return 0;
        }
        let next = a.kits + 1 + usize::from(a.timers[3] != 0);
        let n = a.wishes.back().map_or(next, |(last, _)| next.max(last + 1));
        a.wishes.push_back((n, kind));
        n
    })
}

/// Return the locked recipe for completed gifts, reservations and ordinary work.
#[no_mangle]
pub extern "C" fn toy_kind(n: usize) -> usize {
    Y.with(|v| v.borrow().recipe(n))
}
// Each slot encodes a material and the solid volume in cubic centimetres.
// Zero pads unused slots. Keep registered recipes immutable for old receipts.
#[no_mangle]
pub extern "C" fn blueprint(a: usize, b: usize, c: usize, d: usize, e: usize, f: usize, g: usize, h: usize) -> usize {
    Y.with(|v| {
        let mut yard = v.borrow_mut();
        let mut bill = vec![];
        for part in [a,b,c,d,e,f,g,h] {
            if part == 0 { break; }
            let density = match part / 1000 {
                0 => 55, // pine
                1 => 24, // felt
                2 => 90, // wire frame
                _ => return 0,
            };
            let volume = part % 1000;
            if volume == 0 { return 0; }
            bill.push((1, ((volume * density + 50) / 100).clamp(5, 120)));
        }
        if bill.len() < 3 || yard.custom.len() >= 64 { return 0; }
        let kind = BOM.len() + yard.custom.len();
        yard.custom.push(bill);
        kind
    })
}

impl Yard {
    fn bill(&self, kind: usize) -> &[(usize, usize)] {
        if kind < BOM.len() { BOM[kind] } else { &self.custom[kind - BOM.len()] }
    }
    fn recipe(&self, n: usize) -> usize {
        let index = n.saturating_sub(1);
        if let Some(gift) = self.gifts.get(index) {
            return gift.kind;
        }
        self.wishes
            .iter()
            .find(|(ticket, _)| *ticket == n)
            .map_or(index % 4, |(_, kind)| *kind)
    }

    fn event(&mut self, at: &str, action: Action) {
        let rev = self.ledger.history().events.len() as u64;
        self.ledger
            .apply(Event {
                operation: format!("op{rev}"),
                tick: self.clock,
                at: at.into(),
                expected_revision: rev,
                action,
            })
            .unwrap();
    }
    fn accept(&mut self, i: usize) {
        let l = &self.lifts[i];
        let n = l.lot;
        let k = l.kind;
        let id = format!("load{n}");
        self.event(
            "warehouse",
            Action::Transfer {
                id: id.clone(),
                to: "works".into(),
                carrier: format!("lift{i}"),
                evidence: format!("support{n}"),
            },
        );
        let mut items = vec![];
        let outputs = (0..4)
            .map(|j| {
                let id = format!("lot{n}p{j}");
                items.push(id.clone());
                Entity {
                    id,
                    components: vec![part(k, 1)],
                }
            })
            .collect();
        self.event(
            "works",
            Action::Transform {
                inputs: vec![id],
                outputs,
                process: "unbundle".into(),
            },
        );
        self.inbound.push_back((self.clock + 800, k, items));
        self.landed += 1;
        let f = &mut self.freight[self.lifts[i].box_id];
        f.delivered += 1;
        if f.delivered == 3 {
            f.stage = 5;
        }
    }
    // A standing workshop order plus a new batch every 18 seconds.
    fn pending(&self) -> usize {
        (12 + self.clock as usize / 3600)
            .saturating_sub(self.kits)
            .max(self.wishes.len())
    }
    fn advance(&mut self) {
        self.clock += 1;
        // Moving a lot into storage keeps it unavailable to production until arrival.
        while self.inbound.front().is_some_and(|x| x.0 <= self.clock) {
            let (_, kind, items) = self.inbound.pop_front().unwrap();
            for id in items {
                self.transport("works", "stores", &id, "intake");
                self.bins[kind].push_back(id);
            }
        }
        for j in 0..3 {
            if self.bins[j].is_empty() {
                continue;
            }
            self.timers[j] += 1;
            if self.timers[j] < 1400 {
                continue;
            }
            self.timers[j] = 0;
            let raw = self.bins[j].pop_front().unwrap();
            let id = format!("{raw}ready");
            self.bins[j + 3].push_back(id.clone());
            self.event(
                "stores",
                Action::Transform {
                    inputs: vec![raw],
                    outputs: vec![Entity {
                        id,
                        components: vec![part(j, 1)],
                    }],
                    process: ["cut", "felt", "draw"][j].into(),
                },
            );
        }
        if self.timers[3] > 0 || self.pending() > 0 && self.bins[3..].iter().all(|b| !b.is_empty())
        {
            if self.timers[3] == 0 {
                self.batch = (3..6).map(|k| self.bins[k].pop_front().unwrap()).collect();
            }
            if self.timers[3] < 1200 {
                self.timers[3] += 1;
                if self.timers[3] == 1200 {
                    for id in self.batch.clone() {
                        self.transport("stores", "toyshop", &id, "belt")
                    }
                }
            }
            if self.timers[3] == 1200 && self.bench.ready(self.bill(self.recipe(self.kits + 1))) {
                let kind = self.recipe(self.kits + 1);
                if self
                    .wishes
                    .front()
                    .is_some_and(|(n, _)| *n == self.kits + 1)
                {
                    self.wishes.pop_front();
                }
                self.timers[3] = 0;
                self.kits += 1;
                let inputs = std::mem::take(&mut self.batch);
                let loads = std::array::from_fn(|j| {
                    inputs[j][3..]
                        .split('p')
                        .next()
                        .unwrap()
                        .parse::<usize>()
                        .unwrap()
                });
                self.gifts.push(Gift {
                    kind,
                    masses: std::mem::take(&mut self.bench).measured,
                    loads,
                    born: self.clock,
                });
                let output = Entity {
                    id: format!("toy{}", self.kits),
                    components: (0..3).map(|k| part(k, 1)).collect(),
                };
                self.event(
                    "toyshop",
                    Action::Transform {
                        inputs,
                        outputs: vec![output],
                        process: "assemble".into(),
                    },
                );
            }
        }
        if self.kits > self.loaded {
            let n = self.loaded + 1;
            let age = self.clock - self.gifts[n - 1].born;
            if age == 800 {
                self.event(
                    "toyshop",
                    Action::Transform {
                        inputs: vec![format!("toy{n}")],
                        outputs: vec![Entity {
                            id: format!("gift{n}"),
                            components: (0..3).map(|k| part(k, 1)).collect(),
                        }],
                        process: "wrap".into(),
                    },
                );
            }
            if age >= 2000 {
                self.transport("toyshop", "sleigh", &format!("gift{n}"), "giftbelt");
                self.loaded = n;
            }
        }
    }
    fn transport(&mut self, at: &str, to: &str, id: &str, carrier: &str) {
        self.event(
            at,
            Action::Transfer {
                id: id.into(),
                to: to.into(),
                carrier: carrier.into(),
                evidence: format!("move{}{}", self.clock, id),
            },
        );
    }
}
struct Gift {
    kind: usize,
    masses: Vec<f64>,
    loads: [usize; 3],
    born: u64,
}
#[no_mangle]
pub extern "C" fn gift(n: usize, field: usize) -> usize {
    Y.with(|v| {
        let a = v.borrow();
        let Some(g) = n.checked_sub(1).and_then(|i| a.gifts.get(i)) else {
            return 0;
        };
        match field {
            0..=2 => g.loads[field],
            3 => g.born as usize,
            4 => {
                if n <= a.loaded {
                    2
                } else if a.clock - g.born >= 800 {
                    1
                } else {
                    0
                }
            }
            _ => 0,
        }
    })
}
// State changes at custody boundaries. A container keeps its identity over voyages.
#[derive(Default, Clone, Copy)]
struct Freight {
    stage: usize,
    first: usize,
    kind: usize,
    seal: usize,
    held: bool,
    verified: bool,
    opened: bool,
    delivered: usize,
}
const STATIONS: [&str; 9] = [
    "supplier",
    "ship",
    "quay",
    "stack",
    "warehouse",
    "warehouse",
    "outbound",
    "ship",
    "supplier",
];
#[no_mangle]
pub extern "C" fn load_box(id: usize, k: usize) -> usize {
    Y.with(|v| {
        let mut a = v.borrow_mut();
        let old = a.freight[id];
        if old.stage != 0 && old.stage != 8 || id / 8 != k % 3 {
            return 0;
        }
        let container = format!("PF{}", 1001 + id);
        if old.stage == 0 {
            a.event(
                "supplier",
                Action::Receive {
                    delivery: format!("register{id}"),
                    entity: Entity {
                        id: container.clone(),
                        components: vec![Amount {
                            material: "equipment".into(),
                            unit: Unit::Piece,
                            quantity: 1,
                        }],
                    },
                },
            )
        }
        let first = a.serial + 1;
        for n in first..first + 3 {
            let lot = format!("load{n}");
            a.event(
                "supplier",
                Action::Receive {
                    delivery: format!("manifest{n}"),
                    entity: Entity {
                        id: lot.clone(),
                        components: vec![part(k, 4)],
                    },
                },
            );
            a.event(
                "supplier",
                Action::Pack {
                    id: lot,
                    container: container.clone(),
                },
            );
        }
        a.serial += 3;
        a.event(
            "supplier",
            Action::Transfer {
                id: container,
                to: "ship".into(),
                carrier: "feeder".into(),
                evidence: format!("seal{first}"),
            },
        );
        a.freight[id] = Freight {
            first,
            seal: 10000 + first,
            kind: k,
            stage: 1,
            ..Default::default()
        };
        10000 + first
    })
}
#[no_mangle]
pub extern "C" fn status(id: usize, key: usize) -> usize {
    Y.with(|v| {
        let f = v.borrow().freight[id];
        match key {
            0 => f.stage,
            1 => f.held as usize,
            2 => f.verified as usize,
            3 => f.delivered,
            4 => f.seal,
            5 => f.kind,
            7 => f.opened as usize,
            _ => f.first,
        }
    })
}
#[no_mangle]
pub extern "C" fn hold(id: usize, on: bool) -> bool {
    Y.with(|v| {
        let mut a = v.borrow_mut();
        let f = &mut a.freight[id];
        if !(1..=3).contains(&f.stage) || f.verified {
            return false;
        }
        f.held = on;
        f.verified = false;
        true
    })
}
#[no_mangle]
pub extern "C" fn verify(id: usize, seal: usize, kind: usize, kg: usize) -> bool {
    Y.with(|v| {
        let mut a = v.borrow_mut();
        let f = &mut a.freight[id];
        if f.stage != 3 || f.held {
            return false;
        }
        let tare = if f.kind == 2 || f.kind == 5 {
            2250
        } else {
            3800
        };
        f.verified = f.seal == seal && f.kind == kind && kg == tare + 3 * mass(f.kind) as usize;
        f.held = !f.verified;
        f.verified
    })
}
#[no_mangle]
pub extern "C" fn move_box(id: usize, next: usize) -> bool {
    Y.with(|v| {
        let mut a = v.borrow_mut();
        let f = a.freight[id];
        if next != f.stage + 1
            || ![2, 3, 4, 6, 7, 8].contains(&next)
            || next == 4 && (!f.verified || f.held)
            || next >= 6 && f.delivered != 3
        {
            return false;
        }
        let carrier = [
            "",
            "",
            "gantry",
            "tractor",
            "yardcrane",
            "",
            "tractor",
            "gantry",
            "feeder",
        ][next];
        a.event(
            STATIONS[f.stage],
            Action::Transfer {
                id: format!("PF{}", 1001 + id),
                to: STATIONS[next].into(),
                carrier: carrier.into(),
                evidence: format!("trip{}step{next}", f.first),
            },
        );
        a.freight[id].stage = next;
        true
    })
}
#[no_mangle]
pub extern "C" fn open_container(
    id: usize,
    seal: usize,
    right: f64,
    lock_r: f64,
    left: f64,
    lock_l: f64,
) -> bool {
    if ![right, left].iter().all(|v| (1.88..=2.1).contains(v))
        || ![lock_r, lock_l].iter().all(|v| (1.3..=1.5).contains(v))
    {
        return false;
    }
    Y.with(|v| {
        let mut yard = v.borrow_mut();
        let Some(f) = yard.freight.get_mut(id) else {
            return false;
        };
        if f.stage != 4 || f.held || !f.verified || f.opened || f.seal != seal {
            return false;
        }
        f.opened = true;
        true
    })
}
#[no_mangle]
pub extern "C" fn arrive(id: usize, slot: usize) -> usize {
    Y.with(|v| {
        let mut a = v.borrow_mut();
        let f = a.freight[id];
        let k = f.kind;
        let i = k % 3;
        if f.stage != 4
            || !f.opened
            || !f.verified
            || f.held
            || slot != f.delivered
            || slot >= 3
            || a.lifts[i].phase != 0 && a.lifts[i].phase != 6
        {
            return 0;
        }
        let n = f.first + slot;
        a.event(
            "warehouse",
            Action::Unpack {
                id: format!("load{n}"),
                container: format!("PF{}", 1001 + id),
            },
        );
        a.lifts[i] = Lift {
            box_id: id,
            pickup: 14.4 + 2.1 * slot as f64,
            lot: n,
            phase: 1,
            kind: k,
            z: 7.,
            y: 0.4,
            ..Default::default()
        };
        n
    })
}
#[no_mangle]
pub extern "C" fn advance() {
    Y.with(|v| v.borrow_mut().advance())
}
#[no_mangle]
pub extern "C" fn read(k: usize) -> usize {
    Y.with(|v| {
        let a = v.borrow();
        match k {
            0..=5 => a.bins[k].len(),
            6 => a.kits,
            7 => a.landed,
            8 => a.ledger.history().events.len(),
            9 => a.timers[3] as usize,
            13 => a.pending(),
            14..=16 => {
                (a.pending() + 12).saturating_sub(a.bins[k - 14].len() + a.bins[k - 11].len())
            }
            17 => a.loaded,
            18 => a.clock as usize,
            25 => a.bench.placed,
            26 => a.bench.measured.len(),
            19..=21 => a
                .inbound
                .iter()
                .find(|(_, kind, _)| *kind % 3 == k - 19)
                .map_or(0, |(due, _, _)| (801 + a.clock - due) as usize),
            22..=24 => a
                .inbound
                .iter()
                .find(|(_, kind, _)| *kind % 3 == k - 22)
                .map_or(0, |(_, kind, _)| *kind),
            _ => a.timers[k - 10] as usize,
        }
    })
}
#[no_mangle]
pub extern "C" fn target(i: usize, y: bool) -> f64 {
    Y.with(|v| {
        let a = v.borrow();
        let l = &a.lifts[i];
        if y {
            l.y
        } else {
            l.z
        }
    })
}
#[no_mangle]
pub extern "C" fn mass(k: usize) -> f64 {
    [480., 185., 810., 410., 145., 620.][k]
}
// Only control targets are interpolated. Positions and support come from MuJoCo.
#[no_mangle]
pub extern "C" fn observe(
    i: usize,
    z: f64,
    y: f64,
    x: f64,
    h: f64,
    p: f64,
    v: f64,
    lift: f64,
    pad: f64,
) -> usize {
    Y.with(|cell| {
        let mut a = cell.borrow_mut();
        let l = &mut a.lifts[i];
        let pickup = l.pickup;
        let weight = mass(l.kind) * 9.81;
        let (from, to, duration, height) = match l.phase {
            1 => (7., pickup, (pickup - 7.) * 0.82, 0.4),
            2 => (pickup, pickup, 1.9, 1.),
            3 => (pickup, -3.3, (pickup + 3.3) * 0.79, 1.),
            4 => (-3.3, -3.3, 2.1, 0.4),
            5 => (-3.3, 7., 7., 0.4),
            _ => return l.phase,
        };
        l.time += 0.005;
        let f = (l.time / duration).min(1.);
        let s = f * f * (3. - 2. * f);
        l.z = from + (to - from) * s;
        l.y = match l.phase {
            2 => 0.4 + 0.6 * s,
            4 => 1. - 0.6 * s,
            _ => height,
        };
        let centered = x.abs() < 0.12 && (p + 3.3).abs() < 0.12;
        let ok = match l.phase {
            1 => (p - pickup).abs() < 0.08,
            2 | 3 => lift > weight * 0.84 && h > 1.48 && (p - z).abs() < 0.12,
            4 | 5 => {
                centered
                    && (h - 1.15).abs() < 0.03
                    && (pad - weight).abs() < weight * 0.04
                    && lift < 3.
                    && v < 0.04
            }
            _ => false,
        };
        if l.phase == 3 && !ok || l.time > duration + 4. {
            l.phase = 7;
            return 7;
        }
        if f >= 1. && (z - to).abs() < 0.04 && (y - height).abs() < 0.065 && ok {
            l.stable += 0.005
        } else {
            l.stable = 0.
        }
        if l.stable >= 0.25 {
            l.phase += 1;
            l.time = 0.;
            l.stable = 0.;
        }
        let phase = l.phase;
        if phase == 6 {
            a.accept(i)
        }
        phase
    })
}
