# 🎅 Santa Simulator

**Make presents. Load the sleigh. Deliver them before midnight.**

Santa Simulator is an original, local-first Christmas logistics game built as an independent consumer of the released OpenIndustries SDK. Five snowy houses each need two gifts; Santa has 180 simulated minutes and a six-present sleigh. Finish all orders in two or more sorties.

## Play locally

Requires Node.js 22.16+ and a WebGL-capable browser.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite (normally `http://127.0.0.1:5173`).

1. **Make 2 presents** repeatedly at the workshop.
2. **Load sleigh** (up to six presents).
3. Choose a destination, then **Fly**. Travel consumes distance-based simulated time.
4. **Deliver gifts** only when the sleigh is at the correct house with matching gifts.
5. Return to the workshop to load the remaining orders.

Drag/scroll in the viewport to orbit/zoom; **Overview** and **Find Santa** change the view. The mission is saved in local storage after each accepted action. Use **New mission** to restart. **Export OI scene** downloads a portable observation of the current world for use in OI/FormaRust.

## Architecture

| Layer | Responsibility |
| --- | --- |
| `src/scenario.ts` | Fixed scenario, stable entities, declarative station positions and gift orders |
| `src/game.ts` | Single authoritative mission reducer: unique gift status, current stop, time, revision |
| `src/persistence.ts` | Validated local save; no scene transforms or duplicate counters |
| `src/world.ts` | Procedurally authored original low-poly assets, OI manifest and pure read-only state projection |
| `src/main.ts` | Player commands, inventory/order UI, OI viewport |
| `src/forma.ts` | Narrow read adapter for a real validated FormaRust initial snapshot |

The released `open-industries@0.2.0` package provides `parseAsset`, `serializeScene`, `loadScene`, and `createViewport`. Meshes are generated during `world:export` with a SHA-256 content pin; the runtime loads the portable `astra.scene` v1 document. All geometry is original, authored procedurally in this project. OI consumes evaluated poses; it does not execute game rules.

No independent mutable scene graph is saved, and no second physics loop or copy of the FormaRust editor is implemented. The mission saves stable IDs and game-specific state; sleigh/gift transforms are derived from that state and the fixed declared layout. Exported scenes are observations, not a separate restore/edit mechanism. One active browser tab is supported (cross-tab changes fence the UI, but storage is not a distributed lock).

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

The browser smoke test plays the complete mission, checks reload persistence, exports the portable scene, and checks mobile overflow. It saves screenshots to `test-results/`.

## Scope and next milestones

This MVP is a turn-based, deterministic logistics game, not a physically validated simulation. Flight jumps between declared stops; the workshop produces in batches rather than mechanically simulating assembly lines. The clock advances on accepted commands only. No hand-coded per-house execution script, cloud account, AI planner, multiplayer, or server-side save is required.

Next milestones: continuous sleigh motion/collisions in the canonical runtime, live FormaRust execution and state binding (rather than just validated layout import), and OpenForma-authored workshop machinery with real process/inventory receipts. Implement these behind the domain boundary, not by adding a second scene authority.
