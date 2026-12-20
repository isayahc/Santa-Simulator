# Santa Simulator · Polar Freight

Follow a shipment from the docks to Santa’s sleigh. Select **Jun · Lift 2** to follow a wool pallet into the textile shop, open **Workshop** to inspect a toy order, or use **Globe** to trace supply routes.

## Run locally

Use Node.js 22.16 or later and a WebGL-capable browser.

```sh
npm ci
npm run dev
```

Open the root URL printed by Vite. [index.html](index.html) loads the [wish desk](src/terminal/desk.js) and [workshop](src/terminal/main.js). This is the only simulator. Existing links to `terminal.html` redirect here. Reloading starts a fresh voyage.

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

Open the deployed simulator and choose **Text START**, then send a gift request. Alternatively, select **Try online**, **Try START**, then enter a wish. A greeting prompts Santa to ask what you want. For example, a PS5 request queues the PlayStationary 5. Choose **Run to my build** to advance the simulation until your order reaches the bench. Reopen the wish to follow the parcel and find it on the sleigh manifest.

Santa uses [eleven catalog categories](lib/wishes.js) and asks for clarification on unknown items. Rust reserves the next unstarted kit and keeps its recipe through loading. Each browser runs its own workshop. Reloading starts a fresh voyage. The active page polls every two seconds for up to 32 recent signals from the last minute. This regional cache is best effort. Concurrent events can overlap. Anyone watching can see the catalog item and an anonymous wish code. The browser never receives a sender or the original text from Linq. On Vercel the browser sends trial messages to `POST /api/brain` as JSON with a `message` field. It returns the catalog kind and reply, plus model and latency information when inference contributes. Static builds fall back to local classification. Neither path sends texts or adds trial messages to the public feed.

### Version 6 · Mystery toys and elf badges

Text Santa a nickname and wish together, for example `Maya: PS5`. A plain wish still works. The reply includes a personal share link and the workshop number. Forward the link to a friend, who can compose a message on the site and tap the text button. A friend can also text `Ren: a train #0123456789` with the actual code in place of the example. A code sent with START is remembered for up to 30 minutes in the regional cache. Including it directly in the wish is the most reliable way to get credit.

Each distinct sender’s first successful catalog wish can reward one other player. Text `SHARE` for an invitation without your nickname or wish, `REWARDS` to see progress and `UNWRAP` to claim one surprise at a time. Each of the eleven prizes queues a different simulator toy and unlocks an elf badge. The collection link is a shareable snapshot. Text REWARDS for the latest one. These are virtual prizes. Santa never contacts friends on a player’s behalf. Browser demos do not grant credit.

Production needs a private Vercel Blob store connected via `BLOB_READ_WRITE_TOKEN` or `BLOB_STORE_ID`, and a stable random `SANTA_REFERRAL_KEY` stored as a server secret. Changing that secret changes player codes and invalidates earlier collection links. The store holds pseudonymous player codes, hashed event identifiers, referral associations and reward claims. It never needs a raw phone number, nickname or wish. The nickname is used for the current greeting only. Referral commands stay out of the public feed except for the anonymous toy produced by a successful claim.

### Version 5 · Luxor inference

Try “Wireless music for my ears” in the browser or by iMessage. Both handlers use [the same server-side logic](lib/santa.js). Exact matches keep their existing recipe. For unmatched wishes, the server strips common contact details and sends up to 220 characters to Qwen2.5 1.5B Instruct on a Luxor VM. Leave personal details out of wishes. Only one of the eleven labels can start a build. A second prompt uses just the catalog label to generate a short elf update. The public feed shows only the standard catalog response. Greetings and opt-outs bypass the model. If the model is unavailable, the shared 2.8-second deadline leaves the ordinary catalog and clarification flow available.

The [operator launcher](scripts/luxor.mjs) uses the Luxor Sandbox SDK with a workspace key, downloads Q4_K_M weights and starts an authenticated llama.cpp server. Calling `launch()` starts a billed 20-minute trial. After testing, `activate(lease)` extends that same lease to 72 hours total. Save `JSON.stringify(lease.config)` directly as the sensitive server-only Vercel variable `SANTA_LUXOR` and redeploy. Never log this value. Use `lease.session.release()` to detach or `await lease.session.close()` to end compute immediately. No build, webhook or browser request provisions or renews a VM. After expiry the app serves catalog replies until an operator supplies a new lease.

Santa answers on screen. To enable an automatic text reply for direct messages, configure the server-only variables `LINQ_API_KEY` and `LINQ_AUTO_REPLY=true` and redeploy. The reply uses the inbound chat and an idempotency key. A six-character wish code links it to the local gift record. Keep credentials out of the client and repository.

Run `npm run test:phone` with the same browser setup as `npm test`. The test submits a synthetic signed wish, checks the phone gesture and verifies that all eleven recipes are weighed and loaded in order. These tests do not contact Linq.

## Merry Shipmas

Use the public Vercel URL and the same Linq service number in the event dashboard. The production build includes that public destination in an SMS link. Never use a sender number here. Set these production variables in Vercel and redeploy after changes.

- `MS_PROJECT_ID` is the public project ID from the Shipmas counter snippet. It enables the official web counter on production builds.
- `MS_INGEST_KEY` is the private Shipmas ingest key. The webhook uses it to authenticate sender pings and to HMAC the project, channel and verified inbound sender. Only a truncated digest and the public project and channel identifiers go in the payload. Keep the key server-side.

`GET /api/health` reports configuration flags. It does not confirm delivery or counter acceptance. `GET /api/turns` returns the five latest anonymous Linq exchanges in the regional cache, oldest first. The desk refreshes every four seconds while open. Requests are represented by fixed labels. Only replies accepted by Linq appear as replies, without wish codes. Cache entries can expire or be evicted.

Test by texting START, then “I want a PS5”. Look for Santa’s reply and a wish code in the thread. Open the desk to check the redacted feed. Repeat the conversation in the browser and confirm that the feed and Linq sender count do not change.
