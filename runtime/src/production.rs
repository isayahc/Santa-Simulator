//! Ordered transformations with finite receipts and input reservation at job start.
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap as Map, BTreeSet as Set};
type Stock = Map<String, i64>;
type Result<T> = std::result::Result<T, String>;

#[derive(Deserialize)]
pub struct Plan {
    materials: Vec<String>,
    shipments: Vec<Shipment>,
    orders: Vec<Order>,
    workers: Vec<Worker>,
    steps: Vec<Step>,
    initial: String,
    cargo: String,
    goal: String,
    capacity: usize,
    minutes: u32,
    shift: u32,
    load: u32,
    deliver: u32,
    #[serde(default)]
    transport: Option<Transport>,
    #[serde(default)]
    routes: Map<String, Routes>,
}
/// Scene-derived travel costs in milliseconds. The runtime chooses who moves.
#[derive(Deserialize)]
struct Routes {
    minute: u32,
    dispatch: Map<String, u32>,
    bays: Map<String, String>,
    origins: Map<String, Origin>,
}
#[derive(Deserialize)]
struct Origin {
    station: u32,
    loads: Map<String, [u32; 2]>, // approach and total, including handling
}
impl Routes {
    fn ticks(&self, ms: u32) -> u32 {
        ms.div_ceil(self.minute.max(1))
    }
    fn origin(&self, anchor: Option<&String>) -> Result<&Origin> {
        self.origins
            .get(anchor.map(String::as_str).unwrap_or("idle"))
            .ok_or_else(|| "Unknown route origin".into())
    }
}
#[derive(Deserialize)]
struct Transport {
    dispatch: u32,
    loading: u32,
}
#[derive(Deserialize)]
struct Shipment {
    id: String,
    arrival: u32,
    family: String,
    contents: Stock,
}
#[derive(Deserialize)]
struct Order {
    id: String,
    product: String,
    destination: String,
}
#[derive(Deserialize)]
struct Worker {
    id: String,
    duration: u32,
    process: String,
}
#[derive(Deserialize)]
struct Step {
    id: String,
    active: String,
    output: String,
    inputs: Map<String, Stock>,
}
#[derive(Deserialize, Serialize)]
struct Job {
    id: String,
    remaining: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    duration: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    transfer: Option<Transfer>,
}
#[derive(Deserialize, Serialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "camelCase")]
enum Transfer {
    Dispatch,
    Loading,
}
#[derive(Deserialize, Serialize)]
pub struct State {
    minutes: u32,
    received: Vec<String>,
    jobs: Map<String, Option<Job>>,
    #[serde(default)]
    anchors: Map<String, String>,
    priorities: Map<String, String>,
    stages: Map<String, String>,
}
#[derive(Deserialize)]
pub struct Request {
    state: State,
    #[serde(flatten)]
    action: Command,
}
#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
enum Command {
    Inspect,
    Shift,
    Tick,
    Load,
    Deliver { destination: String },
    Travel { cost: u32 },
    Priority { worker: String, priority: String },
}

fn unique<'a>(items: impl Iterator<Item = &'a String>) -> Result<()> {
    let mut seen = Set::new();
    for id in items {
        if id.trim().is_empty() || !seen.insert(id) {
            return Err(format!("Empty or duplicate ID: {id}"));
        }
    }
    Ok(())
}
fn adjust(stock: &mut Stock, recipe: &Stock, sign: i64) -> Result<()> {
    for (id, n) in recipe {
        let v = stock
            .get_mut(id)
            .ok_or_else(|| format!("Unknown material: {id}"))?;
        if *n <= 0 {
            return Err("Quantities must be positive".into());
        }
        *v = v.checked_add(sign * n).ok_or("Quantity overflow")?;
        if *v < 0 {
            return Err(format!("Insufficient stock: {id}"));
        }
    }
    Ok(())
}
impl Step {
    fn recipe(&self, o: &Order) -> Result<&Stock> {
        self.inputs
            .get(&o.product)
            .or_else(|| self.inputs.get("*"))
            .ok_or_else(|| format!("Missing recipe: {}", o.product))
    }
}
impl Plan {
    pub fn validate(&self) -> Result<()> {
        unique(self.materials.iter())?;
        unique(
            self.orders
                .iter()
                .map(|o| &o.id)
                .chain(self.shipments.iter().map(|q| &q.id)),
        )?;
        unique(self.workers.iter().map(|w| &w.id))?;
        unique(self.steps.iter().map(|s| &s.id))?;
        unique(
            [&self.initial, &self.cargo, &self.goal]
                .into_iter()
                .chain(self.steps.iter().flat_map(|s| [&s.active, &s.output])),
        )?;
        if self.orders.is_empty()
            || self.steps.is_empty()
            || self.capacity == 0
            || self.shift == 0
            || self.minutes == 0
            || self.shift > self.minutes
            || self.load == 0
            || self.deliver == 0
            || self
                .transport
                .as_ref()
                .is_some_and(|t| t.dispatch == 0 || t.loading == 0)
        {
            return Err("Invalid plan limits".into());
        }
        if !self.routes.is_empty() {
            for w in &self.workers {
                let r = self.routes.get(&w.id).ok_or("Missing worker routes")?;
                if r.minute == 0 {
                    return Err("Invalid minute".into());
                }
                for a in ["idle", "work"] {
                    if !r.origins.contains_key(a) {
                        return Err("Missing station route".into());
                    }
                }
                for o in &self.orders {
                    if !r.bays.contains_key(&o.id)
                        || !r.origins.contains_key(&format!("load:{}", o.id))
                        || (self.step(w) == Some(self.steps.len() - 1)
                            && (!r.origins.contains_key(&format!("dispatch:{}", o.id))
                                || !r.dispatch.contains_key(&o.id)))
                        || r.origins.values().any(|a| {
                            a.loads
                                .get(&o.id)
                                .is_none_or(|cost| cost[1] == 0 || cost[1] < cost[0])
                        })
                    {
                        return Err("Incomplete transport routes".into());
                    }
                }
            }
        }
        let mut stock = self.empty();
        for q in &self.shipments {
            adjust(&mut stock, &q.contents, 1)?;
        }
        for w in &self.workers {
            if w.duration == 0
                || (w.process != "receive" && !self.steps.iter().any(|s| s.id == w.process))
            {
                return Err(format!("Unknown process or invalid duration: {}", w.id));
            }
        }
        if !self.workers.iter().any(|w| w.process == "receive") {
            return Err("Missing receiving worker".into());
        }
        for step in &self.steps {
            if step.id == "receive" || !self.workers.iter().any(|w| w.process == step.id) {
                return Err(format!("Invalid process assignment: {}", step.id));
            }
            for recipe in step.inputs.values() {
                adjust(&mut self.empty(), recipe, 1)?;
            }
            for o in &self.orders {
                adjust(&mut stock, step.recipe(o)?, -1)?
            }
        }
        Ok(())
    }
    fn empty(&self) -> Stock {
        self.materials.iter().map(|id| (id.clone(), 0)).collect()
    }
    pub fn initial(&self) -> State {
        State {
            minutes: self.minutes,
            received: vec![],
            anchors: Map::new(),
            jobs: self.workers.iter().map(|w| (w.id.clone(), None)).collect(),
            priorities: self
                .workers
                .iter()
                .map(|w| (w.id.clone(), "first".into()))
                .collect(),
            stages: self
                .orders
                .iter()
                .map(|o| (o.id.clone(), self.initial.clone()))
                .collect(),
        }
    }
    fn step(&self, w: &Worker) -> Option<usize> {
        self.steps.iter().position(|s| s.id == w.process)
    }
    fn input(&self, i: usize) -> &str {
        if i == 0 {
            &self.initial
        } else {
            &self.steps[i - 1].output
        }
    }
    fn valid_priority(&self, w: &Worker, p: &str) -> bool {
        p == "first"
            || if self.step(w).is_none() {
                self.shipments.iter().any(|q| q.family == p)
            } else {
                self.orders
                    .iter()
                    .any(|o| o.product == p || o.destination == p)
            }
    }
    fn reserved(&self, s: &State) -> usize {
        s.jobs
            .values()
            .flatten()
            .filter(|j| j.transfer == Some(Transfer::Loading))
            .count()
    }
    // A save has no stock counters. Replay receipts and reservations from its stages.
    fn inspect(&self, s: &State) -> Result<Stock> {
        if s.minutes > self.minutes
            || s.jobs.len() != self.workers.len()
            || s.priorities.len() != self.workers.len()
            || s.stages.len() != self.orders.len()
            || s.stages.values().filter(|&v| *v == self.cargo).count() + self.reserved(s)
                > self.capacity
        {
            return Err("Invalid state dimensions".into());
        }
        let mut stock = self.empty();
        let arrived = |id: &str| {
            self.shipments
                .iter()
                .find(|q| q.id == id && q.arrival <= self.minutes - s.minutes)
                .ok_or("Unknown or early receipt")
        };
        for (worker, key) in &s.anchors {
            let r = self.routes.get(worker).ok_or("Invalid worker anchor")?;
            r.origin(Some(key))?;
            if let Some(id) = key.strip_prefix("load:") {
                if s.stages.get(id) != Some(&self.cargo) {
                    return Err("Unknown delivered parcel".into());
                }
            } else if let Some(id) = key.strip_prefix("dispatch:") {
                if !s
                    .stages
                    .get(id)
                    .is_some_and(|v| v == &self.cargo || v == self.input(self.steps.len()))
                {
                    return Err("Unknown dispatch parcel".into());
                }
            } else if key != "work" {
                return Err("Invalid anchor".into());
            }
        }
        let mut bays = Set::new();
        let mut claimed = Set::new();
        for id in &s.received {
            if !claimed.insert(id) {
                return Err("Duplicate receipt".into());
            }
            adjust(&mut stock, &arrived(id)?.contents, 1)?;
        }
        for w in &self.workers {
            if !self.valid_priority(w, s.priorities.get(&w.id).ok_or("Missing priority")?) {
                return Err("Invalid priority".into());
            }
            if let Some(j) = s.jobs.get(&w.id).ok_or("Missing worker")? {
                let limit = match j.transfer {
                    None => w.duration,
                    Some(kind) => {
                        let times = self
                            .transport
                            .as_ref()
                            .ok_or("Missing transport declaration")?;
                        match kind {
                            Transfer::Dispatch if w.process == self.steps.last().unwrap().id => {
                                times.dispatch
                            }
                            Transfer::Loading
                                if s.stages
                                    .get(&j.id)
                                    .is_some_and(|stage| stage == self.input(self.steps.len())) =>
                            {
                                times.loading
                            }
                            _ => return Err("Invalid transfer assignment".into()),
                        }
                    }
                };
                let limit = if let Some(d) = j.duration {
                    let r = self.routes.get(&w.id).ok_or("Missing travel costs")?;
                    let a = r.origin(s.anchors.get(&w.id))?;
                    let expected = match j.transfer {
                        Some(Transfer::Loading) => {
                            r.ticks(a.loads.get(&j.id).ok_or("Missing pickup")?[1])
                        }
                        Some(Transfer::Dispatch) => {
                            r.ticks(*r.dispatch.get(&j.id).ok_or("Missing dispatch")?)
                        }
                        None => w
                            .duration
                            .checked_add(r.ticks(a.station))
                            .ok_or("Duration overflow")?,
                    };
                    if d != expected {
                        return Err("Invalid route duration".into());
                    }
                    d
                } else {
                    limit
                };
                if j.remaining == 0 || j.remaining > limit || !claimed.insert(&j.id) {
                    return Err("Invalid job".into());
                }
                if j.transfer == Some(Transfer::Loading) {
                    if let Some(r) = self.routes.get(&w.id) {
                        if j.duration.is_some()
                            && !bays.insert(r.bays.get(&j.id).ok_or("Missing bay")?)
                        {
                            return Err("Pickup bay already reserved".into());
                        }
                    }
                    continue;
                }
                if let Some(i) = self.step(w) {
                    if s.stages.get(&j.id) != Some(&self.steps[i].active) {
                        return Err("Job stage mismatch".into());
                    }
                } else {
                    arrived(&j.id)?;
                }
            }
        }
        for o in &self.orders {
            let stage = s.stages.get(&o.id).ok_or("Missing order")?;
            if stage == &self.initial {
                continue;
            }
            let mut found = stage == &self.cargo || stage == &self.goal;
            for step in &self.steps {
                adjust(&mut stock, step.recipe(o)?, -1)?;
                if stage == &step.active && !claimed.contains(&o.id) {
                    return Err("Unassigned job".into());
                }
                if stage == &step.active || stage == &step.output {
                    found = true;
                    break;
                }
            }
            if !found {
                return Err("Invalid order stage".into());
            }
        }
        Ok(stock)
    }
    fn minute(&self, s: &mut State, events: &mut Vec<Value>, autonomous: bool) -> Result<()> {
        s.minutes -= 1;
        for w in &self.workers {
            let slot = s.jobs.get_mut(&w.id).unwrap();
            if let Some(j) = slot {
                j.remaining -= 1;
                if j.remaining > 0 {
                    continue;
                }
                if self.routes.contains_key(&w.id) {
                    let anchor = match j.transfer {
                        Some(Transfer::Loading) => format!("load:{}", j.id),
                        Some(Transfer::Dispatch) => format!("dispatch:{}", j.id),
                        None => "work".into(),
                    };
                    s.anchors.insert(w.id.clone(), anchor);
                }
                if j.transfer == Some(Transfer::Loading) {
                    s.stages.insert(j.id.clone(), self.cargo.clone());
                } else if let Some(i) = self.step(w) {
                    if autonomous && i + 1 == self.steps.len() && j.transfer.is_none() {
                        j.transfer = Some(Transfer::Dispatch);
                        j.duration = self.routes.get(&w.id).map(|r| r.ticks(r.dispatch[&j.id]));
                        j.remaining = j
                            .duration
                            .unwrap_or(self.transport.as_ref().unwrap().dispatch);
                        continue;
                    }
                    s.stages.insert(j.id.clone(), self.steps[i].output.clone());
                } else {
                    s.received.push(j.id.clone());
                }
                events.push(json!({"worker":w.id,"id":j.id,"started":false,"transfer":j.transfer}));
                *slot = None;
            }
        }
        if s.minutes == 0 {
            return Ok(());
        }
        let mut stock = self.inspect(s)?;
        for w in &self.workers {
            if s.jobs[&w.id].is_some() {
                continue;
            }
            let p = &s.priorities[&w.id];
            let id = if let Some(i) = self.step(w) {
                let step = &self.steps[i];
                let item = self
                    .orders
                    .iter()
                    .filter(|o| {
                        s.stages[&o.id] == self.input(i)
                            && step
                                .recipe(o)
                                .is_ok_and(|r| r.iter().all(|(m, n)| stock[m] >= *n))
                    })
                    .min_by_key(|o| o.product != *p && o.destination != *p);
                let Some(o) = item else { continue };
                adjust(&mut stock, step.recipe(o)?, -1)?;
                s.stages.insert(o.id.clone(), step.active.clone());
                &o.id
            } else {
                let item = self
                    .shipments
                    .iter()
                    .filter(|q| {
                        q.arrival <= self.minutes - s.minutes
                            && !s.received.contains(&q.id)
                            && !s.jobs.values().flatten().any(|j| j.id == q.id)
                    })
                    .min_by_key(|q| q.family != *p);
                let Some(q) = item else { continue };
                &q.id
            };
            let duration = if autonomous {
                self.routes
                    .get(&w.id)
                    .map(|r| -> Result<u32> {
                        let travel = r.ticks(r.origin(s.anchors.get(&w.id))?.station);
                        w.duration
                            .checked_add(travel)
                            .ok_or("Duration overflow".into())
                    })
                    .transpose()?
            } else {
                None
            };
            s.jobs.insert(
                w.id.clone(),
                Some(Job {
                    id: id.clone(),
                    remaining: duration.unwrap_or(w.duration),
                    duration,
                    transfer: None,
                }),
            );
            events.push(json!({"worker":w.id,"id":id,"started":true}));
        }
        // Give station work first refusal. Only free workers can claim ready stock.
        if autonomous {
            let mut space = self.capacity
                - self.reserved(s)
                - s.stages.values().filter(|v| **v == self.cargo).count();
            while space > 0 {
                // Re-evaluate after each reservation. Ties follow declaration order.
                let mut best = None;
                for w in &self.workers {
                    if s.jobs[&w.id].is_some() {
                        continue;
                    }
                    let routes = self.routes.get(&w.id);
                    for o in &self.orders {
                        if s.stages[&o.id] != self.input(self.steps.len())
                            || s.jobs.values().flatten().any(|j| j.id == o.id)
                        {
                            continue;
                        }
                        let (cost, duration) = if let Some(r) = routes {
                            // Stacked boxes may share the same pickup bay. Reserve the
                            // bay with the parcel until the loader clears this job.
                            if s.jobs.values().flatten().any(|j| {
                                j.transfer == Some(Transfer::Loading)
                                    && r.bays.get(&j.id) == r.bays.get(&o.id)
                            }) {
                                continue;
                            }
                            let [empty, total] = r.origin(s.anchors.get(&w.id))?.loads[&o.id];
                            ((total, empty), Some(r.ticks(total)))
                        } else {
                            ((0, 0), None)
                        };
                        if best.is_none_or(|(prev, _, _, _)| cost < prev) {
                            best = Some((cost, w, o, duration));
                        }
                    }
                }
                let Some((_, w, o, duration)) = best else {
                    break;
                };
                s.jobs.insert(
                    w.id.clone(),
                    Some(Job {
                        id: o.id.clone(),
                        remaining: duration.unwrap_or(self.transport.as_ref().unwrap().loading),
                        duration,
                        transfer: Some(Transfer::Loading),
                    }),
                );
                space -= 1;
                events.push(json!({"worker":w.id,"id":o.id,"started":true,"transfer":"loading"}));
            }
        }
        Ok(())
    }
    pub fn execute(&self, req: Request) -> Result<Value> {
        let mut s = req.state;
        self.inspect(&s)?;
        let mut events = vec![];
        let mut batch = vec![];
        let cost = match req.action {
            Command::Inspect => 0,
            Command::Tick => {
                if self.transport.is_none() || s.minutes == 0 {
                    return Err("Cannot tick this plan".into());
                }
                self.minute(&mut s, &mut events, true)?;
                0
            }
            Command::Shift => {
                for _ in 0..self.shift.min(s.minutes) {
                    self.minute(&mut s, &mut events, false)?
                }
                0
            }
            Command::Priority { worker, priority } => {
                s.priorities.insert(worker, priority);
                0
            }
            Command::Travel { cost } => cost,
            Command::Load => {
                if self.reserved(&s) != 0 {
                    return Err("Loads already in progress".into());
                }
                let space = self.capacity - s.stages.values().filter(|&v| *v == self.cargo).count();
                for o in &self.orders {
                    if batch.len() < space && s.stages[&o.id] == self.input(self.steps.len()) {
                        s.stages.insert(o.id.clone(), self.cargo.clone());
                        batch.push(&o.id);
                    }
                }
                if batch.is_empty() {
                    return Err("No ready orders or no cargo space.".into());
                }
                self.load
            }
            Command::Deliver { destination } => {
                for o in &self.orders {
                    if o.destination == destination && s.stages[&o.id] == self.cargo {
                        s.stages.insert(o.id.clone(), self.goal.clone());
                        batch.push(&o.id);
                    }
                }
                if batch.is_empty() {
                    return Err("No cargo for this address.".into());
                }
                self.deliver
            }
        };
        s.minutes = s
            .minutes
            .checked_sub(cost)
            .ok_or("Not enough time remaining.")?;
        let stock = self.inspect(&s)?;
        Ok(json!({"state":s,"stock":stock,"events":events,"batch":batch}))
    }
}
