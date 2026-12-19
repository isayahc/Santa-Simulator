# Polar Freight

This Vite entry imports the Polar Container Terminal scenario. The Christmas Eve mission and this scenario use different inventories and runtimes. Only the terminal page downloads MuJoCo and the Polar Freight adapter.

## How the handoff works

- The FormaRust ledger records custody, inspection, unpacking, processing and assembly. Rust sets the track and lift targets and checks observations at 200 Hz.
- MuJoCo simulates one active free pallet per lane, a guided carriage with two tines, and a simplified operator balance hinge. Each pallet must stay supported during hauling. The controller requires a centered, settled load, stand force within 4% of its weight, and less than 3 N left on the forks before accepting delivery. Container doors and locking bars have a separate MuJoCo model.
- The operator turns to face the direction of travel while the lift changes height. The direction, telescoping links and workshop shutter are visual mechanisms. The shutter begins opening on approach and stays open through the return and until the pallet clears it. After stand acceptance, the Rust intake clock moves the rendered pallet to storage over four seconds. The conveyor, shutter, crane and vessel are kinematic. They do not feed contact forces back into the lift.
- Lift follow mode cuts away whole warehouse, container and crane parts. Selecting the home control restores the overview. Orbit and zoom change only the camera.

## Verification

Run `npm run test:terminal` with a Playwright Chromium installation, or use `SANTA_BUNDLED_CHROMIUM=1 npm run test:terminal` on Linux. The test runs live WASM and WebGL, checks Jun’s second wool delivery and all three lanes, and writes screenshots under `test-results/`. Set `FULL_VOYAGE=1` to check all 72 receipts and the departure of 24 empty containers.

## Rebuilding the Rust adapter

The included `polar.wasm` is built from `bridge/`. Use a separate checkout for its pinned FormaRust lifecycle API so the main mission’s contract checkout is unaffected. Run from the repository root.

```sh
git init .contract/polar-forma
git -C .contract/polar-forma fetch --depth=1 https://github.com/Mapped-Assembly/FormaRust.git 065958cf462bd83d8fabad675713e5d8ea96d3ee
git -C .contract/polar-forma checkout --detach FETCH_HEAD
rustup target add wasm32-unknown-unknown
cargo build --locked --release --target wasm32-unknown-unknown --manifest-path src/terminal/bridge/Cargo.toml
cp src/terminal/bridge/target/wasm32-unknown-unknown/release/polar.wasm src/terminal/polar.wasm
```

[Three.js](https://github.com/mrdoob/three.js) is MIT licensed. [MuJoCo](https://github.com/google-deepmind/mujoco) is Apache 2.0 licensed. The globe texture in `coastline.png` is a colorized, downsampled 4096 × 2048 rendering of the [Basemap GSHHS land mask](https://github.com/matplotlib/basemap) from basemap-data 2.0.0, LGPL-3.0-or-later. Routes and transit times are illustrative.
