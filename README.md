<p align="center">
  <img src="assets/icons/icon-stickerbug_1024x1024.png" width="120" alt="Critterboard app icon" />
</p>

<h1 align="center">Critterboard</h1>

<p align="center"><strong>id any bug · stay offline · be smug</strong></p>

<p align="center">
  The free insect hunting game that runs entirely on your phone.<br />
  No cloud. No account. No $$$.
</p>

<p align="center">
  <code>Coming soon · iOS &amp; Android</code> · MIT Open Source · <a href="https://critterboard.app">critterboard.app</a>
</p>

<p align="center">
  <img src="docs/images/readme/home.webp" width="200" alt="Home screen with the bug of the day" />
  <img src="docs/images/readme/map.webp" width="200" alt="Map of Europe, working offline" />
  <img src="docs/images/readme/quests.webp" width="200" alt="Quests and badges" />
  <img src="docs/images/readme/brains.webp" width="200" alt="Choosing the on-device AI guide" />
</p>

## What it does

Point the camera at an insect (or pick a photo) and the phone names it. Nothing is uploaded: the species model runs on the device.

- **Scan & ID:** 3,477 European and North American insects, spiders, slugs and snails, recognised on-device. If you allow location, species that live near you come first; the lookup happens on the phone. Unsure results show the top candidates; anything under your confidence floor (default 33%) can't enter the Dex. Tap the photo on a species page to zoom in.
- **Name it yourself:** when the model gets it wrong or finds nothing, search the region's species by name (your language, English or Latin) and add it. It counts for the Dex, quests and streak, but not for the leaderboard.
- **Dex:** every species as a sticker icon drawn from a real photo, with habitat, size, range and diet. Uncaught species show as silhouettes.
- **Hunt & level up:** XP per species by rarity, daily and weekly quests, badges, levels and day streaks (with freezes that cover a missed day).
- **Offline map:** a map of Europe or North America that works with no signal, with your catches as pins, and (if you turn it on) other players' nearby sightings.
- **Guides:** three personas (snarky Prof. Larva, calm Dr. Snail, cheerful R.A. Maywind) to chat with about what you found, run on the phone by Apple Intelligence (iPhone 15 Pro or later, iOS 26+; not in Polish yet). Nothing to download.
- **4 languages:** English, Polski, Deutsch, Español.
- **Your data stays yours:** backup and restore to a file, clear scan photos, wipe everything. Models can be unloaded from memory or deleted, and Brains checks for newer packs and models.
- **Help train the model (opt-in):** share labelled photos, without location or metadata, under CC BY 4.0 so the next model gets better on real phone photos. Delete them any time.

✓ no account · ✓ works offline · ✓ no $$$ · ✓ nothing leaves the phone by default · ✓ MIT licensed code (models, map data and icons: see [`NOTICE.md`](NOTICE.md))

### What gets downloaded

The app itself is small. Species and the map come as a **region pack**, downloaded once from the Brains tab (ideally on Wi-Fi):

| Download | Size | Needed for |
| --- | --- | --- |
| Species model | 25 MB | Scan |
| Offline map of Europe | 56 MB | Map |
| Offline map of North America | 45 MB | Map |

### Optional social (opt-in)

Bug ID and chat always stay on-device. If you turn **Network** on in Brains, the app syncs **pseudonymous** activity (catches, XP, friends, leaderboard rank) to a [Cloudflare Workers](https://workers.cloudflare.com/) backend so rankings and friends work. No account, no email, no ads. Shared catches appear with their exact spot, species and date (never your name) on nearby players' maps, and turning sharing off deletes the locations from the server. Everything uploaded can be deleted again from the app, and with Network off nothing leaves the phone. Usage statistics and error reports are a separate opt-in ([what is sent](docs/modules/analytics.md)).

## Where things stand

Status lives in [`tasks/todo.md`](tasks/todo.md), the living checklist of what's shipped and what's next.

- **Vision:** `nh-3k-v1`, 3,477 European and North American insects, spiders, slugs and snails, one 25 MB int8 download. The first guess is right for 91.5% of known species in Europe and 90.7% in North America, on photos by people whose photos were never trained on. It still names 2–3% of the animals it has no class for. Runs through `react-native-executorch`. Licence-clean for commercial use: trained only on CC0/CC-BY photos on Google's Apache-2.0 base. See [`training/vision/README.md`](training/vision/README.md) and the [model card](training/vision/results/nh-3k-v1/MODEL_CARD.md).
- **Chat:** Apple's on-device model (Foundation Models, Apple Intelligence) through our own Expo module in [`modules/apple-chat`](modules/apple-chat/). It replaced the downloaded Qwen3 1.7B, which overheated and froze a 4 GB iPhone ([ADR 009](docs/decisions/009-apple-intelligence-chat.md)). Chat is off on older iPhones, Android, web and in Polish. No scripted fallback. Personas are system prompts; a LoRA pipeline for per-persona adapters is in [`training/personas/`](training/personas/), not shipped.
- **Map:** MapLibre Native drawing a local PMTiles file in the app's sticker style ([`docs/modules/offline-map.md`](docs/modules/offline-map.md)).
- **Backend:** live on Cloudflare Workers (D1, KV, a Durable Object), deployed 2 Oct 2026 ([`docs/modules/backend-adapter.md`](docs/modules/backend-adapter.md)). Training contributions add an R2 bucket and need a deploy ([`docs/modules/training-contributions.md`](docs/modules/training-contributions.md)).
- **Next:** more testing on real phones, translated names for the pack species (pl/de/es fall back to English today), choosing where the models are hosted, and store submission.

## Tech stack

| Area | What |
| --- | --- |
| App | Expo SDK 59, React Native 0.89 (New Architecture), TypeScript, Zustand |
| On-device ML | `react-native-executorch` (vision `.pte`), Apple Foundation Models (chat, `modules/apple-chat`) |
| Map | `@maplibre/maplibre-react-native` + PMTiles (Protomaps basemap) |
| Backend | Cloudflare Workers + D1 + KV + Durable Objects ([`worker/`](worker/)) |
| Training | PyTorch, `timm`, ExecuTorch export ([`training/vision/`](training/vision/)) |
| Website | Static page on Cloudflare ([`website/`](website/)) |

## Run it

Needs Node 22, pnpm 10 and Xcode (or Android Studio). The app uses native modules, so Expo Go won't work: build a dev client.

```bash
pnpm install
```

```bash
pnpm ios:sim
```

```bash
pnpm run check
```

`ios:sim` builds and opens the app in the iOS Simulator, and `check` runs the lint (Biome, oxlint, knip), the type check and the unit tests. `pnpm run format` applies Biome's formatting and safe fixes. For a physical iPhone, EAS builds, Android and the backend, follow [`docs/handoff.md`](docs/handoff.md).

## Repository layout

| Path | What's there |
| --- | --- |
| [`src/`](src/) | The app: screens, store, on-device AI, map, i18n, backend client |
| [`packs/`](packs/) | Region packs: species list, model, map, icon atlas (downloaded by the app) |
| [`worker/`](worker/) | Cloudflare Worker API (`npm run smoke` tests it end to end locally) |
| [`training/`](training/) | Vision model pipeline (`vision/`), persona LoRA (`personas/`), the original 20-species pipeline (`local/`) |
| [`tools/`](tools/) | Map pack extraction, species facts and names, pack builders |
| [`website/`](website/) | Landing, support, privacy and terms pages |
| [`docs/`](docs/) | Architecture notes and decisions ([index](docs/README.md)) |

## Docs

- [`docs/README.md`](docs/README.md): map of all architecture docs and ADRs
- [`docs/architecture.md`](docs/architecture.md): system overview
- [`docs/ml-roadmap.md`](docs/ml-roadmap.md): the on-device ML plan
- [`docs/modules/ui-performance.md`](docs/modules/ui-performance.md): what keeps the UI fast

## Links

- Landing page: [critterboard.app](https://critterboard.app)
- Contact: [hello@critterboard.app](mailto:hello@critterboard.app)
- Licence: [MIT](LICENSE) for the code; models, map data, photos and icons in [`NOTICE.md`](NOTICE.md)
