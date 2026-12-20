# Santa Simulator · Polar Freight

Follow a shipment from the docks to Santa’s sleigh. Select **Jun · Lift 2** to follow a wool pallet into the textile shop, open **Workshop** to inspect a toy order, or use **Globe** to trace supply routes.

## Run locally

Use Node.js 22.16 or later and a WebGL-capable browser.

```sh
npm ci
npm run dev
```

Open the root URL printed by Vite. [index.html](index.html) loads [src/terminal/main.js](src/terminal/main.js). This is the only simulator. Existing links to `terminal.html` redirect here. Reloading starts a fresh voyage.

## Build and verify

```sh
npm run build
npm run preview
```

Serve the contents of `dist/` together over HTTP. The page loads local JavaScript, WASM and image assets.

Run `npx playwright install chromium` and then `npm test`. On Linux, `SANTA_BUNDLED_CHROMIUM=1 npm test` uses the bundled browser instead. Add `FULL_VOYAGE=1` for the full voyage.

See [Polar Freight internals](src/terminal/README.md) for the physics model, browser checks, asset credits and Rust adapter build instructions.
