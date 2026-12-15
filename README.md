# 🎅 Santa Simulator

**Receive materials. Direct your elves. Deliver addressed gifts before midnight.**

Santa Simulator is an original, local-first Christmas logistics game built as an independent consumer of the released OpenIndustries SDK. Five snowy houses each need two gifts; Santa has 180 simulated minutes and a six-present sleigh. Finish all orders in two or more sorties. The open-front North Pole Supply Hub has inbound pallets, six raw-material stocks, assembly and wrapping benches, and dispatch staging.

## Play locally

Requires Node.js 22.16+ and a WebGL-capable browser.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite (normally `http://127.0.0.1:5173`).

### Idle mode (default)

The workshop and Santa have independent schedules. Elves receive materials, assemble toys and wrap gifts even while Santa walks, talks, boards, flies or delivers. When six gifts or the last partial batch are ready, the crew loads the sleigh wherever Santa is standing. The sleigh must be parked at the hub and stays there until loading finishes. If it is away, wrapped orders wait at dispatch.

Use **WASD**, the arrow keys or the walk pad to explore. Walking gives you control of Santa while production and crew loading continue. Choose **Resume deliveries** when you want Santa to fly automatically again. An open conversation or gift label also holds automatic travel. **Pause** stops new tasks for both schedules and lets active movements finish. The **1×**, **2×** and **4×** buttons shorten waits between jobs while preserving natural walking speed. Speed and pause preferences survive reload. Automation runs only in a visible tab.

Use **Guided** for the previous eight-click experience, or **Detailed** for individual logistics controls. All three modes share the same saved mission.

### Guided demo

The guided demo presents one recommended task at a time. A new mission can be completed in eight primary clicks: **Prepare gifts**, **Load sleigh**, three doorstep deliveries, **Return & reload**, and two more deliveries.

Workshop waiting is compressed; boarding, flight, cargo loading and doorstep handoff use clearly labeled scripted shortcuts rather than physical handling. As wrapping completes, Merry visibly lifts and carries the addressed parcel from the packing bench to dispatch. During loading, the three elves carry the exact selected gifts to the sleigh in batches. Idle starts with a fixed workshop camera, with no automatic cuts. Choose Santa POV, Third person, Workshop or Management at any time. Characters walk at a distance-based pace of at most 1 m/s; the sleigh visibly boards, flies and lands. Speed boosts shorten only the intervals between operations. Motion pauses in hidden tabs and does not catch up by skipping frames. Reduced-motion preferences skip scripted motion. The shared navigation graph finds clear routes around scene footprints for elf approach, carry and return legs and Santa’s automatic walk to the sleigh. Manual walks validate the entire segment. Separate presentation tracks compose Santa and workshop poses by stable IDs; only Santa-controlled travel or delivery locks his manual input. These are temporary OI instance and part poses, not grasp/contact dynamics, live crowd avoidance or additional mission state. The same mission reducer still checks finite material stocks, recipes, elapsed time, sleigh capacity and matching fictional addresses. The gifts and deliveries are not invented by the shortcut. You can walk around during workshop tasks, change camera, speak to elves within the validated interaction range and inspect labels; the guide resumes from your actual saved progress. Click **Fullscreen** beside the camera controls (or press **M**) to expand the game view while keeping the next guided objective, camera and interaction controls available. Click **Exit fullscreen**, press **M**, or use browser **Esc** to return to the dashboard. Browsers that disallow native fullscreen use an in-page immersive view instead. In detailed mode, exit fullscreen to access the logistics dashboard.

### Detailed mode

Switch to **Detailed** in the header (or open `/?mode=detailed`) to use the full individual logistics controls. Both modes share the same mission save.

1. Set each elf's priority in **Elf crew**. Pip receives supplier pallets; Tinsel assembles wooden toys or teddy bears; Merry wraps and labels finished products.
2. **Advance shift** by five simulated minutes, or use **Run workshop** to advance automatically (pause whenever you want). Priority changes take effect on the next feasible job, not mid-job.
3. Switch between **Santa POV**, **Third person**, and **Management** (or press **C**). In character views, **WASD**, arrow keys and the on-screen pad move relative to the camera; drag the viewport or press **Q/R** to look around. The management view uses compass-relative movement, orbit dragging and scroll zoom.
4. Walk within 2.1 metres of an elf and press **E** (or tap **Talk**) to view their active job and assign the next priority. Walk near a wrapped present and press **F** (or tap **Read gift label**) to inspect its recipient, fictional address and contents. Press **Escape** to close a conversation or label.
5. Inspect the material ledger, inbound shipments and individual addresses. Ready gifts can be loaded into the six-present sleigh when Santa is near it at the hub.
6. Choose a destination and fly. Deliver matching gifts near the porch, then return to the hub to load the remaining orders.

All recipient names and addresses are fictional. The six finite supplier lots contain exactly the materials required for ten orders. Wooden toys consume two wood and one paint; teddy bears consume two cloth and one stuffing; wrapping consumes one paper and one ribbon per gift. Inputs are reserved at job start and outputs only become available on completion. Only workshop shifts advance elf jobs. In Detailed mode, enable **Run workshop** for automatic production during flights and deliveries. Each shift, flight, load and delivery spends its own cost from the common mission budget, including when their animations overlap. Walking and priority changes are free.

The mission is saved in local storage after each accepted action. Use **New mission** to restart. **Export OI scene** downloads a portable observation of the current world for use in OI/FormaRust.

## Editing the scenario

Change [christmas.json](scenarios/christmas.json) and restart Vite or run `npm run build`. Keep the version for compatible edits. Change it when IDs or save semantics change. Existing Christmas Eve v2 saves retain their key.

| Declaration | Effect |
| --- | --- |
| `mission`, `movement`, `schedule` | Time budget, objective stage, capacity, action costs, movement rates, interaction distances and automation delays |
| `houses`, `orders`, `products` | Each order references a product and a destination. Its label inherits the house address. |
| `workers`, `steps` | Each worker references a process. The reserved process `receive` brings shipments into stock. Each subsequent step has an active stage, output, station and product recipes. The `*` recipe applies to any product without an override. |
| `materials`, `shipments` | Finite quantities and arrival minutes. Rust checks total supply before play and reserves inputs at job start. |
| `stations`, `slots`, `stages` | Footprints, work anchors, product and parcel placement grids, progress labels and colors |
| [models.json](scenarios/models.json) | Named OI model templates assembled from metric primitives. `$tint` uses the instance color. Parametric cabins, benches, platforms and pallets use the generators in `src/models.ts`. |

For example, moving the packing station changes the bench, worker poses, routing obstacle, parcel placement and carry pickup. Changing its worker duration changes throughput. Updating a recipe also requires enough supply in the shipment manifests. Test changes with `npm test` and `npm run build`. Scenario files are trusted build inputs.

## Runtime boundaries

- The browser loads [FormaRust](https://github.com/Mapped-Assembly/FormaRust/tree/0afaac9fdaeaa5d9506420458e1425f3cecbd756) through the compiled WASM module on every launch. Its `forma-core` importer validates the OI document and returns native placements. One active village is bound at startup. The OpenIndustries SDK loads geometry and displays projected poses.
- [The production extension](runtime/src/production.rs) lives in this repository. It runs ordered transformations, selects feasible jobs using priorities, accounts for receipts and reservations, and applies loading, destination matching and time charges. This logistics API is specific to this consumer. The pinned upstream runtime supplies scene operations.
- [The host](src/game.ts) validates player movement, distance and location, calculates flight costs and owns the save revision. It passes the production fields of the same snapshot through Rust for each operation. Rust retains only the plan. The local save contains no independent stock counters or animation state.
- The idle and guided planners request actions. OI interpolates the resulting frames through the presentation layer. Walks, carries and flights use separate display tracks, with no writes back into inventory or the layout.

[The furniture fixture](scenarios/furniture.json) is a second production plan with a different workforce, three steps, two products and a one-order truck. Native Rust and browser-module tests exercise it without any Christmas process IDs. It covers the logistics contract only. The playable UI, controls and animation rig remain Christmas-specific.

### Rebuilding the Rust module

The checked-in `src/workshop.wasm` lets Node and Vercel build the game without a Rust installation. To rebuild after a Rust change, use Bash with Rust stable and rustup.

```sh
git clone https://github.com/Mapped-Assembly/FormaRust.git .contract/FormaRust
git -C .contract/FormaRust checkout 0afaac9fdaeaa5d9506420458e1425f3cecbd756
rustup target add wasm32-unknown-unknown
cargo test --locked --manifest-path runtime/Cargo.toml
npm run runtime:build
npm test
```

Commit the rebuilt module with its sources. CI runs tests with the committed module and repeats them after rebuilding it from the pinned checkout.

### Native layout verification

After preparing the checkout above, run the upstream CLI checks.

```sh
(cd .contract/FormaRust && cargo build --locked -p forma-service)
FORMA_SERVICE_BIN="$(realpath .contract/FormaRust/target/debug/forma-service)" npm run world:forma
npm run dev
```

The optional local `?layout=forma` mode loads the generated `public/forma-world.json`. The WASM validator reads the current native transforms. The source archive pins the original geometry. This adapter accepts horizontal translations of axis-aligned stations and rejects unsupported edits, overlaps and blocked work positions. The CLI test moves a bench in a new native revision, validates a delivery observation and rejects a wrong-axis document.


## Verify

```sh
npm test
npm run build
npx playwright install chromium
npm run test:browser
# after running world:forma and rebuilding:
SANTA_FORMA_MODE=1 npm run test:browser
```

Linux CI uses the npm-pinned Chromium headless shell instead of a separate browser CDN/apt download. To use it locally on Linux, set `SANTA_BUNDLED_CHROMIUM=1` for the browser test.

The browser smoke test checks simultaneous real-time player walking and elf movement, crew loading with Santa away from the sleigh, and warehouse dispatch during a flight. It completes an autonomous idle mission, checks pause/resume, speed and saved preferences, then completes the eight-click guided demo, switches modes, recovers after optional walking, verifies save/reload and mobile layout, then switches all four cameras in detailed mode, looks around in first person, approaches an elf and assigns a priority, reads a nearby gift label, walks Santa, inspects the addressed order manifest, plays the complete mission, checks reload persistence, exports the portable scene, and checks mobile overflow. It saves screenshots to `test-results/`.

## Scope

This is a deterministic logistics game. It uses scripted handoffs, discrete simulated minutes and obstacle-aware walking. The model does not simulate grasp forces, crowd collisions or MuJoCo dynamics. Production supports linear step sequences and parallel workers. One browser tab owns the current local save.
