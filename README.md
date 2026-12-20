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

## Santa’s phone

On Vercel, configure `LINQ_PHONE_NUMBER` in E.164 format and `LINQ_WEBHOOK_SECRET` with the signing secret from the Linq subscription. Subscribe the same line to `message.received` with webhook version `2026-02-03` at `https://santa-simulator.vercel.app/api/linq`. Redeploy after changing environment variables. A GET there reports whether the configuration is present. It cannot confirm delivery from Linq.

Open the deployed simulator and text the line. From a free terminal or workshop overview the camera cuts to Santa for seven seconds, then returns. If you are inspecting something else, tap **New text for Santa**. A static HTML copy has no webhook. The active page polls the same origin every two seconds. The regional cache holds only the latest anonymous signal for 30 seconds, so rapid arrivals can share one gesture. The browser never receives sender or message content.

By default the animation is the acknowledgement. To opt into a fixed text reply for one-to-one messages, configure the server-only `LINQ_API_KEY` and `LINQ_AUTO_REPLY=true`. Replies use the inbound chat and an idempotency key. Keep credentials out of the client and repository.

Run `npm run test:phone` with the same browser setup as `npm test` to send a synthetic signed delivery to the handler and check the phone gesture, camera return and simulation clock. These tests do not contact Linq.
