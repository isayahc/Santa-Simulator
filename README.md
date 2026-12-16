# 🎅 Santa Simulator

**Receive materials. Direct your elves. Load the sleigh before midnight.**

Santa Simulator is a local-first Christmas logistics game built with OpenIndustries. The North Pole Supply Hub has inbound pallets, six raw material stocks, assembly and wrapping benches, and a dispatch area. Load all ten gifts onto the parked sleigh within 180 simulated minutes.

## Play locally

Requires Node.js 22.16+ and a WebGL-capable browser.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite (normally `http://127.0.0.1:5173`).

### Idle mode (default)

Elves receive materials, assemble toys, wrap gifts and load the sleigh concurrently. Each elf completes its own job before accepting another. A free elf can load a wrapped gift as soon as it reaches dispatch. Santa stays wherever you leave him, even when the last gift is loaded.

Hold **WASD**, the arrow keys or a walk pad button to move at 1.8 m/s. Release to stop. Movement follows the camera as you turn. Diagonal input keeps the same speed. Reduced motion keeps individual steps. **Pause** freezes the workshop while Santa can still walk. **1×**, **2×** and **4×** scale the workshop clock, including elf travel. Santa keeps his own pace. Preferences survive reload. Automation runs only in a visible tab.

Use **Guided** for two steps or **Detailed** for individual controls. All three modes share the same saved mission.

### Guided demo

Choose **Prepare gifts** to run the remaining production shifts, then **Load sleigh** to send the elves to dispatch. Both tasks use the same recipes, inventory and clock as idle mode. You can walk, look around and talk to nearby workers during production.

Merry carries wrapped gifts from the packing bench to dispatch. During loading, three elves carry the parcels to their assigned slots. Santa and the elves have independent animation tracks. Reduced motion skips the animations. Choose **Fullscreen** or press **M** for edge-to-edge 3D with floating controls and mission counters. Tap **Workshop map** to collapse or restore the north-up minimap. The red arrow tracks Santa, coloured markers track the elves, and dotted lines show active routes. Match numbered pins to the workcell key below the map. Choose **Management** to see the same numbers and names attached to their locations in the world.

### Detailed mode

Switch to **Detailed** in the header (or open `/?mode=detailed`) to use the full individual logistics controls. All three modes share the same mission save.

1. Set each elf's priority in **Elf crew**. Pip receives supplier pallets; Tinsel assembles wooden toys or teddy bears; Merry wraps and labels finished products.
2. **Advance shift** by five simulated minutes, or use **Run workshop** to advance automatically (pause whenever you want). Priority changes take effect on the next feasible job, not mid-job.
3. Switch between **Santa POV**, **Third person**, and **Management** (or press **C**). In character views, **WASD**, arrow keys and the on-screen pad move relative to the camera; drag the viewport or press **Q/R** to look around. The management view uses compass-relative movement, orbit dragging and scroll zoom.
4. Walk within 2.1 metres of an elf and press **E** (or tap **Talk**) to view their active job and assign the next priority. Walk near a wrapped present and press **F** (or tap **Read gift label**) to inspect its recipient and contents. Press **Escape** to close a conversation or label.
5. Check the material ledger and incoming shipments. Choose **Load sleigh** from anywhere to have the elves load ready gifts. You can load in several batches.

The six supplier lots contain exactly enough materials for ten orders. Wooden toys consume two wood and one paint. Teddy bears consume two cloth and one stuffing. Wrapping consumes one paper and one ribbon per gift. Workers reserve inputs at job start. Shifts and loading spend simulated time. Walking and priority changes are free.

Workshop actions save immediately. Continuous walking saves every half second and when you stop, leave the tab or lose focus. Use **New mission** to restart. **Export OI scene** downloads a portable observation of the current world for use in OI/FormaRust.

## Editing the scenario

Change [christmas.json](scenarios/christmas.json) and restart Vite or run `npm run build`. Keep the version for compatible edits. Change it when IDs or save semantics change. The workshop uses a new save key. Previous missions remain untouched.

| Declaration | Effect |
| --- | --- |
| `mission`, `movement`, `schedule` | Time budget, objective stage, capacity, action costs, movement rates, interaction distances and automation delays |
| `orders`, `products` | Orders specify a product and fictional recipient. Each order has a stable slot on the sleigh. |
| `workers`, `steps` | Each worker references a process. The reserved process `receive` brings shipments into stock. Each subsequent step has an active stage, output, station and product recipes. The `*` recipe applies to any product without an override. |
| `materials`, `shipments` | Finite quantities and arrival minutes. Rust checks total supply before play and reserves inputs at job start. |
| `stations`, `slots`, `stages` | Footprints, work anchors, product and parcel placement grids, progress labels and colors |
| [models.json](scenarios/models.json) | Named OI model templates assembled from metric primitives. `$tint` uses the instance color. Parametric benches, platforms and pallets use the generators in `src/models.ts`. |

For example, moving the packing station changes the bench, worker poses, routing obstacle, parcel placement and carry pickup. Changing its worker duration changes throughput. Updating a recipe also requires enough supply in the shipment manifests. Test changes with `npm test` and `npm run build`. Scenario files are trusted build inputs.

## Runtime boundaries

- The browser loads [FormaRust](https://github.com/Mapped-Assembly/FormaRust/tree/0afaac9fdaeaa5d9506420458e1425f3cecbd756) through the compiled WASM module on every launch. Its `forma-core` importer validates the OI document and returns native placements. One active workshop is bound at startup. The OpenIndustries SDK loads geometry and displays projected poses. The [viewport](src/viewport.ts) uses the pinned OpenIndustries 0.2.0 source modules for world creation, pose updates and camera depth. Check those internal imports when upgrading the SDK.
- [The production extension](runtime/src/production.rs) lives in this repository. It runs ordered transformations, selects feasible jobs using priorities, accounts for receipts and reservations, and applies loading, destination matching and time charges. This logistics API is specific to this consumer. The pinned upstream runtime supplies scene operations.
- A [dedicated module worker](src/workshop.worker.ts) loads WASM and owns the production snapshot, clock, scene validation, save validation and command previews. It signals readiness after module initialization. Vite bundles the worker and WASM for static hosting on Vercel. Node tests and the scene exporter can still call the same Rust module directly.
- [The browser client](src/workshop-client.ts) receives ordered updates. The page handles movement and checks proximity using the visible poses. It merges each production update with Santa’s latest pose, increments the local revision and checks for conflicting storage writes before saving. The renderer uses the worker’s stock observation. Stock counts and animation state are excluded from saves.
- In Idle and **Run workshop**, the worker calls Rust once per simulated minute on a shared timeline. Each elf has its own job deadline. A finished elf can start another task while others are still working. Rust finishes due jobs, assigns feasible station work, then reserves ready parcels and cargo space for free workers. A gift stays in its previous inventory stage until its transfer finishes. The save records the worker, parcel, transfer and remaining whole minutes. Reload resumes at the last committed minute.
- The scene supplies obstacle-aware route costs to Rust. Idle and Run workshop start each assignment at the last recorded stop. Rust gives station work priority and selects the shortest feasible loading trip, breaking ties by empty approach time and declaration order. Each load reserves its pickup bay and cargo slot. Distinct drop lanes separate the elves at the sleigh. This does not guarantee collision-free traffic in every aisle.
- Rust rounds travel and handling time up to whole simulated minutes using `schedule.minute`. Fixed `mission.transport` durations remain available to legacy saves and plans without geometry. The renderer samples each worker’s route from that worker’s remaining time. The scheduler never waits for a frame or animation callback.
- Guided and manual shift/load controls retain batch operations. OI interpolates the resulting frames through the presentation layer. Walking and carrying share a display loop. Only player input changes Santa’s position. The renderer reuses the same geometry throughout the mission.

[The furniture fixture](scenarios/furniture.json) is a second production plan with a different workforce, three steps, two products and a one-order truck. Native Rust and browser-module tests exercise it without any Christmas process IDs. It covers the logistics contract only. The playable UI, controls and animation rig remain Christmas-specific.

### Comparing routes

Run `node --experimental-strip-types scripts/measure-routes.ts > routes.json` with the checked-in WASM and installed dependencies. To repeat the comparison, copy the same script into the scripts directory of a checkout of commit `09639a1` (PR #12) and run it there as well. The script samples XZ positions 12 times per simulated minute throughout the default mission, including station travel. The baseline took 145 minutes and about 381.5 m of walking. Direct routing took 108 minutes and about 199.1 m. These runs differ in both assignment and travel timing.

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

The browser smoke test disables WASM on the page, checks worker progress during a deliberate UI stall and covers idle, guided and detailed play, walking during dispatch and loading, speed and pause settings, fullscreen, camera controls, nearby interactions, local saves, scene export and mobile layout. Screenshots go to `test-results/`.

## Scope

This is a deterministic logistics game. It uses scripted handoffs, discrete simulated minutes and obstacle-aware walking. The model does not simulate grasp forces, crowd collisions or MuJoCo dynamics. Production supports linear step sequences and parallel workers. One browser tab owns the current local save.
