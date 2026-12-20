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

Open the deployed simulator and text the line, or select **Wish** to try it in your browser. A greeting prompts Santa to ask what you want. For example, a PS5 request queues the PlayStationary 5. Choose **Run to my build** to advance the simulation until your order reaches the bench. Reopen the wish to follow the parcel and find it on the sleigh manifest.

Santa uses [eleven catalog categories](lib/wishes.js) and asks for clarification on unknown items. Rust reserves the next unstarted kit and keeps its recipe through loading. Each browser runs its own workshop. Reloading starts a fresh voyage. The active page polls every two seconds for up to 32 recent signals from the last minute. This regional cache is best effort. Concurrent events can overlap. Anyone watching can see the catalog item and an anonymous wish code. The browser never receives a sender or the original text from Linq. In-browser wishes stay local.

Santa answers on screen. To enable an automatic text reply for direct messages, configure the server-only variables `LINQ_API_KEY` and `LINQ_AUTO_REPLY=true` and redeploy. The reply uses the inbound chat and an idempotency key. A six-character wish code links it to the local gift record. Keep credentials out of the client and repository.

Run `npm run test:phone` with the same browser setup as `npm test`. The test submits a synthetic signed wish, checks the phone gesture and verifies that all eleven recipes are weighed and loaded in order. These tests do not contact Linq.
