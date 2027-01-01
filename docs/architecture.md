# Architecture overview

`#architecture` `#index`

Critterboard is an Expo (SDK 59) React Native app, TypeScript throughout. It runs on iOS, Android and web from one codebase. It is local-first: bug ID, chat and all game state live on the device. The only optional server is a Cloudflare Worker for social features, and it is gated behind the Network toggle in Settings.

> See also: [[deployment]] (EAS builds), [[modules/backend-adapter]] (Cloudflare seam), [[ml-roadmap]] (on-device models), [[i18n]] (language packs).

## Top-level map

```mermaid
flowchart TB
  subgraph Device["📱 Device (Expo / React Native)"]
    App[App.tsx boot effects] --> Router[navigation/Router<br/>Zustand stack]
    Router --> Screens[screens/*<br/>Home · Scan · Dex · Map · Me …]
    Screens --> Store[(store/useAppStore<br/>Zustand + AsyncStorage)]
    Screens --> AI[ai/* seam]
    Screens --> Hooks[backend/hooks]
    AI --> Vision[ExecuTorch .pte from region pack<br/>no pack → install prompt]
    AI --> Chat[Apple Intelligence<br/>modules/apple-chat<br/>unsupported phone or language → no chat]
    Hooks --> Adapter{backend/index}
    Adapter -->|no URL| Mock[mockAdapter]
    Adapter -->|EXPO_PUBLIC_BACKEND_URL| CF[cloudflareAdapter]
    Screens --> Map[Map screen<br/>MapLibre + local PMTiles<br/>globe behind a flag]
  end

  subgraph Remote["🌐 Remote (all optional)"]
    Worker[worker/ Cloudflare Worker<br/>D1 · KV · Durable Object · Cron]
    PK[packs.critterboard.app R2<br/>species, models,<br/>icons, maps per region]
    Maywind[Maywind<br/>statistics and errors, opt-in]
    Search[Google Lens / Bing<br/>photo search on tap]
  end

  CF -->|JWT, networkOn only| Worker
  App -->|region + i18n packs| PK
  Vision -. model download .-> PK
  App -. if opted in .-> Maywind
  Screens -->|explicit photo-search tap| Search
```

## Folders

| Path | Role |
|---|---|
| `App.tsx` / `index.ts` | Boot: language seeding, region-pack hydrate + refresh, i18n pack sync, opt-in statistics, streak notification. |
| `src/navigation/` | Type-safe route table + a Zustand-backed stack router (no react-navigation). Home, Dex and Me stay mounted after a visit; nothing renders until the store has loaded ([[modules/ui-performance]]). |
| `src/screens/` | One file per screen. Native `Map.tsx` uses the offline MapLibre map ([[modules/offline-map]]); `Map.web.tsx` still uses the globe. |
| `src/map/` | Offline map style + map-pack download helper. |
| `src/components/` | Shared UI ("sticker" design language, tokens in `src/tokens/pb.ts`). |
| `src/store/` | Single persisted Zustand store: profile, catches, dex, quests, installed packs, backend id. Saves are batched (≤1 write per 500 ms, flushed on background; [[modules/ui-performance]]). |
| `src/ai/` | Vision + chat seams. Chat is wrapped in regex guardrails (`guardrails.ts`: length, secrets, injection, prompt leakage, PII), the same on every platform. Flags in `src/ai/index.ts`. |
| `src/backend/` | Backend adapter seam, see [[modules/backend-adapter]]. |
| `src/data/` | Static seeds (bugs, sightings, quests, badges, regions) + region-pack loader. |
| `src/i18n/`, `assets/i18n/` | Bundled en/pl/de/es packs + remote pack sync. |
| `worker/` | Cloudflare Worker (`critterboard-api`), D1 schema, wrangler config. Deployed on its own, not bundled into the app. |
| `packs/` | Region-pack manifest + pack JSON, model, icons and maps. `pnpm run packs:upload` mirrors what the v2 packs name to `packs.critterboard.app` (R2). |
| `training/`, `tools/training-ui/` | Python pipelines for the vision model and persona LoRAs. |
| `website/` | Landing page at critterboard.app: static pages on Cloudflare, no server code (see [[deployment]]). |
| `evals/` | Evalite chat evals. |

## Native surface (what forces a dev client)

These modules have native code, so the app **cannot run in Expo Go** and needs an EAS development build:

- `react-native-executorch` (vision; its podspec pins iOS **17.0**)
- `modules/apple-chat` (our own Expo module: chat on Apple's on-device model, iOS 26+, [[decisions/009-apple-intelligence-chat]])
- `@maplibre/maplibre-react-native` (offline map)
- `expo-camera`, `expo-location`, `expo-notifications`, `expo-image-picker`, Reanimated/Worklets

## Network touchpoints

Everything below is optional. Without it the app degrades to bundled or mock behavior.

| Call | When | Source |
|---|---|---|
| Region pack + `.pte` model + species icon atlas ([[modules/species-icons]]) | User installs a pack; refreshed on boot while Network is on (model only if its URL or pinned MD5 changed), or by hand with **Update model** on the region screen, which appears when the manifest has a newer pack. Both go through `updatePack`, which shares one download if they overlap. **Remove pack** on the same screen deletes the model, pack, icons and map; Settings downloads it again. Every file is checked against the size/MD5 pinned in the pack JSON ([[decisions/007-download-integrity]]) | `packs.critterboard.app/v2/manifest.json` (R2) |
| Translation packs | Boot, best-effort | `src/i18n/loader.ts` |
| Map pack (PMTiles) | Once, when the Map tab first opens (spike: `EXPO_PUBLIC_MAP_PACK_URL`) | `src/map/mapPack.ts` |
| Cloudflare Worker | `profile.networkOn` **and** `EXPO_PUBLIC_BACKEND_URL` set | `src/backend/cloudflare.ts` |
| Google Lens / Bing Visual Search ([[modules/species-facts]]) | User taps a Dex photo-search button; sends only a resized, re-encoded copy directly to the chosen provider and opens results. Independent of the Critterboard social/training settings. No app backend or photo hosting. | `src/lib/searchPhoto.ts` / `.web.ts`, `src/lib/imageSearch.ts` |
| Maywind ([[modules/analytics]]) | `profile.networkOn` **and** `profile.analyticsOn` **and** `EXPO_PUBLIC_MAYWIND_KEY` set | `src/lib/analytics.ts` |
