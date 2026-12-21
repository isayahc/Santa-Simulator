# Santa Simulator · Polar Freight

**[Open the live workshop](https://santa-simulator.vercel.app/) · Text `START` to +1 (629) 316-4038 · [View the test run](https://github.com/isayahc/Santa-Simulator/actions/workflows/ci.yml)**

Ask Santa for fluffy purple slippers or a telescope. Every accepted wish reserves a real spot on the simulated production line. Follow your toy from raw materials to the workbench, then find it on Santa’s sleigh.

## Version 9 · Design every wish from the full request

Try `a telescope` or `a vacuum pump`. Select **Inspect parts & connections** and download the JSON blueprint. **Watch R&D** shows the same components coming together. In iMessage, the private reply identifies the object. Public displays use component labels for these prototypes.

This toy-scale workflow borrows the idea of typed parts, connections and checks from [OpenForma](https://github.com/Mapped-Assembly/OpenForma). In production, the [hybrid designer](lib/gateway.js) asks GPT-OSS 120B via Vercel AI Gateway for up to eight pieces with individual shapes, dimensions, colors, materials, parent links, mounting faces and offsets. The [part library](lib/components.js) supplies fallback geometry. Luxor also writes the elf update when available. The [planner](lib/assembly.js) attaches components to earlier parts, checks bounding boxes and fits the assembly on the bench. The order includes Rust’s target weights. The JSON uses a game-specific format and is unsuitable for fabrication.

The model may omit details or misidentify parts. These are stylized previews. The checks use nominal part boxes and exclude decorative details. Unrecognized part names become generic pieces with their generated dimensions intact. The designer can retry an invalid layout once if time and budget allow. A valid layout can still resemble the requested object only loosely. The existing catalog and familiar toy patterns remain available offline.

### Hybrid demo limits

Both channels use the same [wish handler](lib/santa.js). In production, ordinary wishes go to the designer first, even if they mention a catalog item. For a repeatable demo, select **PS5** under **Santa’s knockoffs** or text `Classic PS5` to get the PlayStationary 5. Try `Classic iPhone`, `Classic Lamborghini` or `Classic AirPods` for the other parody builds. On a Mac, selecting **Santa** shows a clickable speech bubble with the configured text number. The server strips common contact patterns and limits the brief to 220 characters. The shared scene receives only validated labels and bounded geometry. Avoid personal details.

Gateway calls require production Vercel OIDC, private Blob access and a budget reservation. When a detailed design is unavailable, Qwen on Luxor can propose a **Simplified design** using library parts. Otherwise Santa asks for more detail. Static demos and nonproduction previews retain the local catalog. The Gateway can work independently after the Luxor lease ends.

The demo uses a non-renewing $5 Vercel project budget. A private conditional write reserves one slot before each Gateway call, including repairs and failed requests. A single counter covers both channels and deployments. The 980-call allowance reserves $0.005 per attempt, leaving $0.10 headroom at the tested prices. Reservations do not reset or refund. Keep the counter in place and recheck pricing before changing models. The existing Luxor lease and normal Blob operations are separate from Gateway credits.

## Watch the elves research a wish

After a web or iMessage wish arrives, choose **Watch R&D** on its ticket. Two elves open the request, sketch a wireframe and test the fit of the pieces. The board shows the ticket’s actual part quantities and target weights. Select a previous ticket to replay it or choose **Run to my build** to follow production.

The lab is an animated explanation of the existing recipe. Replaying it consumes no materials, makes no model calls and leaves the production queue unchanged.

## Version 7 · Design a toy

Try **a purple dragon with a gold crown** and then **a blue rocket with red fins**. Compare the silhouettes, part counts and target weights. In iMessage, send `Maya: a purple dragon with a gold crown` while the workshop is open. Santa texts back the design and a receipt. The matching 3D toy appears in the workshop.

![Santa reviewing a six-part purple dragon on the wish desk](docs/dragon.png)

In Version 7, Qwen chose a [validated blueprint](lib/blueprints.js) with a body, proportions, material, colors and attachments. The [3D builder](src/terminal/custom.js) combines primitives into separately weighed parts. [Rust](src/terminal/bridge/src/lib.rs) calculates target grams from part volume and simulated material density. MuJoCo measures the pieces before the gift can leave the bench.

Each browser holds up to 64 distinct custom designs per voyage. In the static demo, familiar subjects like dragons, castles and rockets still work from local patterns. Only live model responses show the Luxor timing badge.

## Try it in a minute

| | What to do | What to look for |
| --- | --- | --- |
| 1 | Open the [demo](https://santa-simulator.vercel.app/) and select **Try online**. No login or phone required. | Santa’s wish desk opens over the 3D workshop. |
| 2 | Enter `Maya` and wish for `fluffy purple slippers`. Select **Ask Santa**. | Check the generated title, materials and provider. Open **Inspect parts & connections** to see the layout. |
| 3 | Select **Run to my build**. At the bench, open **Order screen**. | Watch parts get weighed and assembled. Reopen your wish to follow the gift through wrapping and loading. |

**In the offline demo**, try `PS5` or `headphones`. The browser sends no texts and awards no referral credit.

![Santa checks his phone as Maya’s wish becomes an AirPlanks Max work order. The live desk shows Luxor, Qwen2.5 1.5B and a 730 ms response.](docs/wish-to-workshop.png)

## Play by iMessage

On a Mac, select **Text START** to open Messages. Check the draft and send `START` to **+16293164038**. On other devices, **Text START** is disabled and labeled **Mac only**. Use **Try online** to play in the browser, or text the number manually. Then text `Maya: PS5`. Look for the **six-character wish receipt** in Santa’s reply and match it to the gift in the workshop. Use a nickname and leave out personal details.

The **invite code** is separate from the wish receipt. It gives players a reason to bring a friend into the workshop.

| Text Santa | What happens |
| --- | --- |
| `SHARE` | Get a forwardable invitation containing Santa’s number and your code, without your nickname or wish. |
| `REWARDS` | Check unopened gifts and get a link to your latest elf badge collection. |
| `UNWRAP` | Queue a bonus mystery toy and unlock the next of 11 collectible elf badges. |

To test with two phones, forward the invitation to someone who hasn’t made a wish yet. They open the link, fill in their nickname and wish, select **Copy text**, and send the copied wish to Santa’s number in Messages. Their first accepted wish with your code earns you one surprise. Text `UNWRAP` from the original phone. The first badge is **Peppermint Scout**. Self-invites, repeat wishes and duplicate webhook deliveries earn no extra prizes. All prizes are virtual.

## What runs behind a wish

### Linq · One Text Away

The [Linq webhook](api/linq.js) verifies the signature, destination and message direction before processing a wish. It skips group messages and opt-outs. A retry uses the same outbound message key and the same toy selection. The [reward ledger](lib/rewards.js) uses private Vercel Blob records to track first wishes and claims across deployments.

- The [five-turn feed](https://santa-simulator.vercel.app/api/turns) shows catalog summaries and confirmed standard replies. It omits nicknames, phone numbers, original messages, invite codes and generated prose. An empty list means there are no recent cached turns.
- [Live workshop signals](https://santa-simulator.vercel.app/api/linq) let each open browser play incoming orders. Each browser simulates its own voyage. Reloading starts a new one.
- [Service health](https://santa-simulator.vercel.app/api/health) reports configuration flags. For an actual delivery check, match an iMessage receipt to a gift in the workshop.

### Luxor · Give your agent a computer

**[Sandbox launcher](scripts/luxor.mjs) · [Inference and fallback](lib/santa.js) · [Browser endpoint](api/brain.js)**

The Luxor Sandbox SDK starts an isolated Linux VM with 4 vCPUs and 8 GiB of memory. The launcher downloads Qwen2.5 1.5B Instruct weights and runs an authenticated llama.cpp server. Both the web and iMessage handlers call that same server. Keeping the weights in memory lets Santa answer successive wishes without loading the model for every request.

Try `sneakers with wings`. Inspect the generated layout for wings and see how the model placed them. Luxor can add a short elf update about an approved part.

Run this from a terminal to check inference independently of the 3D scene.

```sh
curl -sS https://santa-simulator.vercel.app/api/brain \
  -H 'Content-Type: application/json' \
  -d '{"message":"sneakers with wings"}'
```

Look for `blueprint.layout` and an `inference` object with the provider, model and elapsed milliseconds. Planning gets 5.9 seconds. Luxor gets up to 1.4 seconds for narration or 3.2 seconds for a simplified design. The judging sandbox is scheduled to stop on **December 23, 2026 at 23:23 UTC**.

### Inside the workshop

Switch to **Terminal** and follow **Jun · Lift 2** to see a wool pallet change hands. MuJoCo measures the force on the stand and forks. The Rust controller checks the load 200 times a second and accepts the handoff only when the pallet is centered and settled, the stand carries its expected weight within 4%, and less than 3 N remains on the forks. [Physics model, limitations and credits](src/terminal/README.md)

Two builder reviews shaped the game. One reviewer found the event log hard to follow at high speed, so the **Log** now filters by route elf and event type and tracks a **2,025-toy goal**. Another wanted to understand delays. The same panel identifies missing materials, inspection holds and paused routes.

## Verification

See the [latest CI results](https://github.com/isayahc/Santa-Simulator/actions) for the production build and these checks.

| Evidence | What it verifies |
| --- | --- |
| [Signed webhook tests](tests/linq.test.js) | Signature rejection, retries, privacy, model fallback, referral eligibility and concurrent claims |
| [Phone and workshop test](scripts/phone-smoke.mjs) | Santa’s phone gesture, eleven classic recipes and four custom designs weighed and loaded, the prefilled invite and badge collection |
| [Terminal test](scripts/terminal-smoke.mjs) | Pallet forces, inspection holds, log filters, mobile layout and the goal celebration |

The automated tests use synthetic messages and simulated outbound delivery. The live iMessage flow above is the carrier test. CI also uploads browser screenshots as `santa-browser-evidence`.

<details>
<summary><strong>Run locally and reproduce the checks</strong></summary>

Use Node.js 22.16 or later and a WebGL-capable browser.

```sh
npm ci
npm run dev
```

Open the root URL printed by Vite. For a production preview, run `npm run build` and `npm run preview`. Serve all of `dist/` together over HTTP so the WASM and image assets load. The static build uses local catalog matching.

```sh
npx playwright install chromium
npm test
npm run test:phone
```

On Linux, set `SANTA_BUNDLED_CHROMIUM=1` to use bundled Chromium. Set `FULL_VOYAGE=1` for all 72 pallet receipts. See the [Rust adapter build instructions](src/terminal/README.md) to rebuild the simulator.

</details>

<details>
<summary><strong>Deployment, privacy and operating limits</strong></summary>

Keep credentials server-side. Redeploy after changing Vercel environment variables.

- **Linq** — Set `LINQ_PHONE_NUMBER` in E.164 format and `LINQ_WEBHOOK_SECRET` from the Linq subscription. Subscribe that line to `message.received` using webhook version `2026-02-03` at `https://santa-simulator.vercel.app/api/linq`. Set `LINQ_API_KEY` and `LINQ_AUTO_REPLY=true` for direct replies. Only the service number belongs in the public text button.
- **Signals** — Browsers poll every two seconds for up to 32 anonymous signals from the last minute. The desk refreshes the five-turn mirror every four seconds. Both use regional cache and can miss concurrent or expired events.
- **Rewards** — Connect a private Blob store via `BLOB_READ_WRITE_TOKEN` or `BLOB_STORE_ID` and set a stable random `SANTA_REFERRAL_KEY`. Rotation changes player codes and invalidates old collection links. The store holds pseudonymous codes, hashed event identifiers, referral associations and claims. A code sent with START is cached for up to 30 minutes. Include it in the first wish for reliable attribution.
- **Luxor** — Use a workspace key with the operator launcher. Calling `launch()` starts a billed 20-minute trial. After verification, `activate(lease)` extends that same session to 72 hours total. Save `JSON.stringify(lease.config)` directly as the sensitive `SANTA_LUXOR` variable. Never log it. Call `lease.session.release()` to detach or `await lease.session.close()` to stop compute. No browser request, webhook or build renews the VM. For unmatched wishes and custom designs, the server removes common contact patterns and sends up to 220 characters to the model.
- **Merry Shipmas** — `MS_PROJECT_ID` enables the web counter. `MS_INGEST_KEY` signs sender identifiers for Linq counting. Only the project, channel and a truncated HMAC identifier go to the counter. Check the live health flags before relying on counts.

</details>
