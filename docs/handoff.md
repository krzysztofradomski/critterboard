# Handoff — finishing the app on your Mac

`#handoff` `#runbook`

What to run locally to finish Critterboard, in order. Everything below assumes the latest `main`.

> Related: [[deployment]] (EAS / TestFlight details), [[modules/offline-map]], [[modules/species-icons]], [[modules/backend-adapter]], [[architecture]], `training/vision/README.md`, `tasks/todo.md` (full checklist).

## Where things stand

| Area | State on `main` | Needs you |
|---|---|---|
| Build | Typecheck + 395 tests pass; iOS Release build runs in the Simulator (2026-10-03); dev builds tested on an iPhone | Android device run |
| Vision | One Northern Hemisphere model, `nh-3k-v1` (3,463 species and 14 groups), one file for both region packs; a table in each pack says what is likely where. First guess right for 91.5% of known species in Europe, 90.7% in North America. Trained on CC0 and CC-BY photos only; downloads on pack install | On-device check (load time, latency) |
| Species icons | Photo-based sticker icon for every pack species (one file per pack, about 11 MB, split on the phone; emoji fallback) | Phone check (§3) |
| Map | Offline MapLibre + PMTiles maps of Europe (56 MB, `eu-ce` pack) and North America (45 MB, `na` pack), downloaded on demand; catch pins as a map layer | Check pins on a phone with geotagged catches |
| Chat | Apple Intelligence (Apple's on-device model, iOS 26+) via our own module `modules/apple-chat`; nothing to download. Off on older iPhones, Android, web and in Polish (no scripted replies); regex guardrails (ADR 009) | Replies in EN/DE/ES on an iPhone 15 Pro+ or the simulator (§3) |
| Backend | Live at `critterboard-api.stronginarm.workers.dev` since 2026-10-02 (§5); URL baked into every EAS profile | Custom domain (optional) |
| Store | EAS profiles ready; `submit.production` placeholders unfilled | Apple / Play accounts |

---

## 0. One-time prerequisites

- macOS with **Xcode** (plus its command-line tools) and an iOS Simulator
- **CocoaPods**: `brew install cocoapods`
- **Node 22** and **pnpm 10.33**: `corepack enable && corepack prepare pnpm@10.33.0 --activate`
- For map packs: `brew install pmtiles`
- For Cloudflare: a Cloudflare account. `wrangler` comes with `worker/`'s dev dependencies.
- For a physical iPhone: your Apple ID signed into Xcode (Settings → Accounts)

## 1. Get the code running

```bash
git checkout main && git pull
pnpm install
cp .env.example .env         # fill in only what you need, see below
pnpm run check               # lint + typecheck + tests, should be green
```

`.env` keys (all optional):

| Key | Effect when set |
|---|---|
| `EXPO_PUBLIC_MAP_PACK_URL` | App downloads that PMTiles map pack once (spike) |
| `EXPO_PUBLIC_BACKEND_URL` | Social features switch from mock data to your Worker |
| `EXPO_PUBLIC_MAYWIND_KEY` | Opt-in usage statistics and errors |

## 2. Simulator

```bash
pnpm ios:sim                 # expo run:ios — generates ios/, pod install, builds, launches, starts Metro
```

The first build takes a while (CocoaPods + MapLibre + ExecuTorch). After that, JS changes hot-reload. Re-run the command after changing `app.json`, plugins or native deps.

**Smoke test in the simulator:**

1. **Onboarding → Home** renders.
2. **Vision:** Settings → On-device Brains → Regional packs → install **Europe** or **North America**. It downloads the pack JSON, the 24 MB model, the icon file (about 11 MB) and the map from `packs.critterboard.app`. Afterwards the **Dex** shows sticker icons: caught species in colour, the rest as ink silhouettes. Then open Scan and use the **photo picker**, because the simulator has no camera. Try a photo of a peacock butterfly, a ladybird or a bumblebee; the result should name the species. If it falls back to mock or "no match", check the Metro log for ExecuTorch load errors.
3. **Map:** see §4.
4. **Chat:** runs on Apple Intelligence. In the simulator it works only when Apple Intelligence is on in macOS (System Settings → Apple Intelligence & Siri) and the app is in English, German or Spanish. Otherwise Chat shows why it's off.
5. **No pack installed:** Scan shows a card that offers the pack for your part of the world instead of results.

The simulator's on-device ML may be slow or unsupported. Treat vision/LLM speed as phone-only measurements.

## 3. Physical iPhone

1. iPhone: **Settings → Privacy & Security → Developer Mode → On** (restarts the phone).
2. Plug it in by USB, then run:
   ```bash
   pnpm ios:device           # pick the phone from the list
   ```
3. **Signing:** Xcode signs with your Apple ID.
   - **Free Personal Team:** the build fails on the Push Notifications capability that `expo-notifications` adds. Open `ios/Critterboard.xcworkspace` → target → Signing & Capabilities → remove **Push Notifications**, then re-run. The app only schedules local notifications. Free-team installs expire after 7 days.
   - **Paid team ($99/yr):** no changes needed.
4. First launch: **Settings → General → VPN & Device Management → trust** your developer profile.

**On the phone, check and note down:**
- Time for the model download plus the first scan (cold load), then a second scan (warm).
- That a real camera shot of a common garden insect is identified.

**Species icons (new in pack v5):**
- **First install:** after the model finishes, time how long until the Dex shows icons. The app downloads one file of about 11 MB and splits it into 1,200 small files; the split is the unknown. Under ~10 s is fine. If it's much slower, tell me and I'll batch it differently.
- **Update path:** if the phone already had pack v4, relaunch the app. It should fetch only the icon file, not the 88 MB model again (watch the network or the time it takes).
- **Dex scrolling:** scroll the full species list quickly. Note any stutter or blank cells that fill in late.
- **Looks:** a caught species shows a coloured sticker; an uncaught one shows a grey silhouette. Open a species from the Dex: the result card shows the big icon.
- **Offline:** turn on flight mode and relaunch. Icons must still show, because they're stored on the phone.
- **Uninstall:** remove the pack in Settings. The Dex falls back to emoji and nothing crashes.
- **Credits:** Settings → Open source libraries → On-device models → "Species icons" opens the credits page.

**Chat (Apple Intelligence, new):**
- **Older iPhone (e.g. the 13 mini):** no chat buttons on Result or Disambiguate; Brains says chat needs an iPhone 15 Pro or later. Settings → General → iPhone Storage: the old 1.1 GB chat model is gone after the first start.
- **iPhone 15 Pro or later, Apple Intelligence off:** chat buttons show; Chat explains how to turn it on. Turn it on, come back: chat opens.
- **Replies:** in English, German and Spanish, send a message to each persona. Replies stream, stay short, match the persona and come in the app language. Note the time to the first word.
- **Polish:** switch the app to Polish. The chat buttons go away and Brains says chat isn't available in Polish yet.
- **Stop:** leave Chat mid-reply, or clear the thread; nothing keeps generating (no heat).

## 4. Offline map spike

```bash
tools/map/extract.sh --sizes 19.79,49.97,20.22,50.13        # size per zoom level
tools/map/extract.sh europe -25,34,45,72 7      # → tools/map/out/europe.pmtiles (~56 MB)
python3 -m http.server 8787 --directory tools/map/out        # keep running
echo 'EXPO_PUBLIC_MAP_PACK_URL=http://localhost:8787/europe.pmtiles' >> .env
pnpm ios:sim
```

- Open the **Map** tab. The app downloads the pack once, then renders the sticker-style map.
- Stop the server and relaunch: the map must still render, since it's offline after the download.
- On a phone, use your Mac's LAN IP instead of `localhost`.
- If it renders nothing: MapLibre may not accept the `pmtiles://file://…` URL on iOS. That's the spike's main risk. Tell me and I'll switch to a fallback. To get the globe back immediately, set `USE_OFFLINE_MAP = false` in `src/screens/Map.tsx`.

**Send back:** a screenshot and the `--sizes` output. Those decide the zoom levels for region packs.

## 5. Cloudflare backend

> **Deployed 2026-10-02** to `https://critterboard-api.stronginarm.workers.dev` (D1 `critterboard`, KV `LEADERBOARD`, `JWT_SECRET` set, Durable Object on SQLite). Smoke-tested live: auth, profile, follow, catch, leaderboard, friends, feed. The URL is baked into every EAS profile via `EXPO_PUBLIC_BACKEND_URL`. The rest of this section is how it was provisioned.

The code is ready; the account resources aren't. From `worker/`:

```bash
cd worker && npm ci
npx wrangler login
npx wrangler d1 create critterboard              # copy database_id
npx wrangler kv namespace create LEADERBOARD     # copy id
```

Edit `worker/wrangler.toml` **before the first deploy**:

- Paste the real `database_id` and KV `id`.
- Change `new_classes = ["FeedInbox"]` to **`new_sqlite_classes = ["FeedInbox"]`**. The free plan only supports SQLite-backed Durable Objects, and this can't be changed after the first deploy.
- Bump `compatibility_date` to today.
- Optionally add `[observability]` with `enabled = true` for logs.

Then:

```bash
npx wrangler d1 execute critterboard --remote --file=schema.sql
openssl rand -base64 48 | npx wrangler secret put JWT_SECRET
npx wrangler deploy                                # prints https://critterboard-api.<you>.workers.dev
```

Point the app at it:

- Local: set `EXPO_PUBLIC_BACKEND_URL=https://critterboard-api.<you>.workers.dev` in `.env`.
- Store builds: `pnpm exec eas env:create --name EXPO_PUBLIC_BACKEND_URL --value <url> --environment production --visibility plaintext` (repeat for `preview`).
- Optional: a custom domain `api.critterboard.app`. Move the domain's DNS to Cloudflare, then add a route with `custom_domain = true`.

Test: in the app, Settings → turn **Network** on. Leaderboard, Friends and Activity should now show real (initially empty) data instead of the mock seeds.

## 6. TestFlight / Play (when ready)

Full detail in [[deployment]]. Short version:

```bash
pnpm exec eas login
pnpm exec eas device:create          # only for ad-hoc/dev builds on your phone
# fill eas.json → submit.production: appleId, ascAppId, appleTeamId
pnpm run build:ios && pnpm run submit:ios
```

Needs the Apple Developer Program, and the app record created in App Store Connect.

## 7. What's left, and who does it

| # | Task | Who | Notes |
|---|---|---|---|
| 1 | First Xcode build + smoke test (§2–3) | You | Report any native build error with the full log |
| 2 | On-device model check: load time, scan latency | You | If too slow/big: int8 QAT or a smaller backbone |
| 3 | Map spike verdict + sizes (§4) | You → me | Then I wire map packs into region packs, host on R2, remove the globe |
| 4 | Cloudflare deploy (§5) | You | Account/DNS steps can't be done from the cloud sandbox |
| 5 | Pack & model hosting on R2 (instead of GitHub raw) | Me, after 4 | Needs an R2 bucket and an API token |
| 6 | Translate 180 new species (pl/de/es) | Me or you | They fall back to English today; I couldn't reach a name source |
| 7 | ~~Commercial-clean vision model~~ | Done | First `eu-1k-commercial-v1`, now `nh-3k-v1`; see its MODEL_CARD |
| 10 | ~~Dex: list all pack species~~ | Done | Virtualised grid over bundled + pack species; caught species first |
| 11 | ~~Photo-based species icons~~ | Done | Pack `eu-ce` v5; see [[modules/species-icons]] |
| 12 | Phone check: icon download/split time, Dex scrolling (§3) | You → me | If the split is slow, I'll batch it or ship per-species files |
| 13 | Chat on Apple Intelligence: replies in EN/DE/ES, Polish shows "not available yet", an older iPhone shows no chat buttons (§3) | You → me | Needs an iPhone 15 Pro+ tester or the simulator with Apple Intelligence on |
| 14 | Better icons for bumblebees and mining bees | Me | Weakest group: fuzzy outlines come out as blobs |
| 8 | `react-native-executorch` 1.x migration | Me | Wait for a stable 1.1. 1.0.0 (7 Dec 2026) needs `react-native-worklets` below 0.14, and Reanimated 4.8 needs 0.14; only the 1.1 nightlies accept it. The 0.9 API is gone in 1.x: replace `ClassificationModule` in `src/ai/executorchVision.ts` with `createClassifier` (or `loadModel`), decode photos ourselves, drop `initExecutorch` and the Expo fetcher, add `react-native-blob-util`, and call `setTelemetryEnabled(false)`, as 1.x reports model downloads by default. The current `.pte` files need no new export: on 40 photos, ExecuTorch 1.0.1 and 1.6 gave the same scores (Python on a Mac, 27 Dec 2026). Check on a phone before release |
| 9 | Fill `eas.json` submit config, store listings | You | Needs your Apple / Google accounts |

## 8. Retraining the vision model (optional)

Full pipeline and design notes are in `training/vision/README.md`. On a Mac:

```bash
python3 -m venv ~/mlenv && ~/mlenv/bin/pip install "executorch==1.0.1" timm pillow numpy
export DATA=~/vdata PATH=~/mlenv/bin:$PATH
training/vision/stream_obs.sh && python training/vision/select_species.py --data $DATA --top 200
training/vision/stream_photos.sh && python training/vision/download.py --data $DATA
```

`train.py` is written for x86 CPUs with bf16 (it took ~3.5 h on 4 cores with AMX). On an Apple-silicon Mac it will run but slowly on CPU. A GPU box, or adding MPS support to `train.py`, is the faster route.

## Known risks

- **Model not yet loaded on a device.** The exporter (`executorch` 1.0.1) was chosen to match the app's ET12 runtime, and all operators are supported kernels, but only a phone run proves it.
- **24 MB model download** on pack install (dynamic int8 since pack v17; it was 88 MB in fp32), plus an icon file of about 11 MB. An earlier static-int8 build (22.8 MB) did not load in the ExecuTorch runtime; static int8 also loses about 4 points.
- **Icon split on the device** (1,200 small file writes) is untested on a phone; see §3.
- **Chat** needs Apple Intelligence: iPhone 15 Pro or later, iOS 26+, turned on, app not in Polish (ADR 009). Nothing to download or license.
- **Licence notices:** the model's Apache-2.0 notice and CC-BY photo credits are linked from Settings → Open source libraries → On-device models. Keep them there if you fork the app.
- **Guardrails are regex-only** since the Node-only library was removed. They are fine for obvious cases, not a full moderation system.
- **Licences:** the shipped model uses only CC0/CC-BY photos and Google's Apache-2.0 base weights. The residual risk is the base weights' ImageNet-21k pretraining; see `training/vision/results/nh-3k-v1/MODEL_CARD.md`. The older v3 model (NonCommercial photos) is no longer referenced by the pack.
