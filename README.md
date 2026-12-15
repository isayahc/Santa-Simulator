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

The mission is saved in local storage after each accepted action. The supply-chain scenario uses a new save key rather than silently interpreting the original MVP save. Use **New mission** to restart. **Export OI scene** downloads a portable observation of the current world for use in OI/FormaRust.

## Architecture

| Layer | Responsibility |
| --- | --- |
| `src/scenario.ts` | Fixed scenario, stable entities, declarative station positions and gift orders |
| `src/game.ts` | Single authoritative mission reducer: unique gift status, shipment receipts, elf jobs and priorities, Santa position, time, revision |
| `src/idle.ts` | Independent workshop and delivery decisions, validated against the same saved state |
| `src/navigation.ts` | Shared obstacle checks, shortest visible routes and distance-based sampling |
| `src/presentation.ts` | Independent player/workshop presentation composition keyed by canonical instances |
| `src/motion.ts` | View-only distance-based walk, transition and flight interpolation |
| `src/carry.ts` | Pure pickup/carry/placement presentation clip derived from committed gift transitions; stable OI instance and part poses |
| `src/demo.ts` | Pure guided task planner that composes validated mission actions; no independent simulation or inventory |
| `src/persistence.ts` | Validated local save; no scene transforms or duplicate counters |
| `src/world.ts` | Procedurally authored original low-poly assets, OI manifest and pure read-only state projection |
| `src/camera.ts` | Pure Y-up camera orientation math; no game or scene authority |
| `src/main.ts` | Player commands, proximity interaction panels, camera mode and inventory/order UI, OI viewport |
| `src/forma.ts` | Narrow read adapter for a real validated FormaRust initial snapshot |

The released `open-industries@0.2.0` package provides `parseAsset`, `serializeScene`, `loadScene`, and `createViewport`. Meshes are generated during `world:export` with a SHA-256 content pin; the runtime loads the portable `astra.scene` v1 document. All geometry is original, authored procedurally in this project. OI consumes evaluated poses; it does not execute game rules. First person uses a camera at the avatar's eye height and hides the Santa mesh in the viewport only; native/portable scene exports retain the full character. Elf positions are shared by proximity validation and world projection, so nearby priorities cannot be applied remotely through the local interaction.

No independent mutable scene graph is saved, and no second physics loop or copy of the FormaRust editor is implemented. The mission saves stable IDs and game-specific state; sleigh/avatar/gift/material visibility and transforms are derived from that state and the fixed declared layout. Exported scenes are observations, not a separate restore/edit mechanism. One active browser tab is supported (cross-tab changes fence the UI, but storage is not a distributed lock).

### FormaRust contract mode

The standard game can run with only Node and OI. To prepare the initial layout through the actual FormaRust importer and validator, clone the pinned upstream version (not a source fork or vendored replacement):

```sh
git clone https://github.com/Mapped-Assembly/FormaRust.git ../FormaRust
git -C ../FormaRust checkout 0afaac9fdaeaa5d9506420458e1425f3cecbd756
(cd ../FormaRust && cargo build --locked -p forma-service)
FORMA_SERVICE_BIN="$(realpath ../FormaRust/target/debug/forma-service)" npm run world:forma
npm run dev
```

Open `http://127.0.0.1:5173/?layout=forma`. The browser loads the generated native snapshot from `public/forma-world.json` and renders its current initial placements, resolving bundled original geometry through OI. The source archive is not used as current transform authority. The game rejects unsupported, changed, or mismatched initial layouts instead of silently falling back. Game-specific motion/inventory remains a single local reducer; this is not live Rust scene editing or MuJoCo execution.

On Windows use `$env:FORMA_SERVICE_BIN = (Resolve-Path ../FormaRust/target/debug/forma-service.exe).Path` in PowerShell before running the form verification command.

The contract check imports and validates the initial scene and a post-delivery observation using **real upstream** `forma-service import-oi` and `validate`; it checks the instance transform/identity relationship and a rejected wrong-axis case. CI builds the pinned validator independently.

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

## Scope and next milestones

This MVP is a deterministic logistics game, not a physically validated simulation. Flight jumps between declared stops; Santa walks in 0.8 m steps with conservative obstacle checks; first-person looking uses drag/keyboard rotation (no pointer lock), elf work progresses with discrete simulated minutes rather than physically simulated handling and assembly. Raw materials enter through finite supplier manifests and leave as allocated components in dispatched gifts, not as independently traded material lots. OI renders state only, and FormaRust validates scene contracts; neither is a competing game-state authority. No cloud account, AI planner, multiplayer, or server-side save is required.

Next milestones: continuous character movement and physically grounded cargo handling, live FormaRust execution and state binding (rather than just validated layout import), and OpenForma-authored workshop machinery with real process/inventory receipts. Implement these behind the domain boundary, not by adding a second scene authority.
