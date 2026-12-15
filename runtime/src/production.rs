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
}
#[derive(Deserialize, Serialize)]
pub struct State {
    minutes: u32,
    received: Vec<String>,
    jobs: Map<String, Option<Job>>,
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
        {
            return Err("Invalid plan limits".into());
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
    // A save has no stock counters. Replay receipts and reservations from its stages.
    fn inspect(&self, s: &State) -> Result<Stock> {
        if s.minutes > self.minutes
            || s.jobs.len() != self.workers.len()
            || s.priorities.len() != self.workers.len()
            || s.stages.len() != self.orders.len()
            || s.stages.values().filter(|&v| *v == self.cargo).count() > self.capacity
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
                if j.remaining == 0 || j.remaining > w.duration || !claimed.insert(&j.id) {
                    return Err("Invalid job".into());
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
    fn minute(&self, s: &mut State, events: &mut Vec<Value>) -> Result<()> {
        s.minutes -= 1;
        for w in &self.workers {
            let slot = s.jobs.get_mut(&w.id).unwrap();
            if let Some(j) = slot {
                j.remaining -= 1;
                if j.remaining > 0 {
                    continue;
                }
                if let Some(i) = self.step(w) {
                    s.stages.insert(j.id.clone(), self.steps[i].output.clone());
                } else {
                    s.received.push(j.id.clone());
                }
                events.push(json!({"worker":w.id,"id":j.id,"started":false}));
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
            s.jobs.insert(
                w.id.clone(),
                Some(Job {
                    id: id.clone(),
                    remaining: w.duration,
                }),
            );
            events.push(json!({"worker":w.id,"id":id,"started":true}));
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
            Command::Shift => {
                for _ in 0..self.shift.min(s.minutes) {
                    self.minute(&mut s, &mut events)?
                }
                0
            }
            Command::Priority { worker, priority } => {
                s.priorities.insert(worker, priority);
                0
            }
            Command::Travel { cost } => cost,
            Command::Load => {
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
