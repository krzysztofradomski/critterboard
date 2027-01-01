# Critterboard docs

#index

Architecture notes, decisions, and module guides. Written for skimming in Obsidian — short paragraphs, mermaid diagrams, `[[wiki-links]]` between related pages.

## Map of contents

| Doc | What's inside |
|---|---|
| [[handoff]] | **Start here locally** — what to run on your Mac to finish the app: simulator, iPhone, map spike, Cloudflare, store. |
| [[architecture]] | App map — folders, native modules, network touchpoints, top-level diagram. |
| [[ml-roadmap]] | On-device ML plan — MVP, full training, deferred placeholders. The master "what's next". |
| [[modules/training-contributions]] | Name it yourself (search the pack's species, self-named catches never go online) and Help train the model (opt-in CC BY photo sharing: queue, worker R2 + D1, export, pull script). |
| [[articles/vision-pipeline-draft]] | Technical review draft: offline insect model training, synthetic results, evaluation limitations and questions for reviewers. |
| [[articles/vision-training-evidence]] | Draft evidence audit: checkpoint ancestry, manifest overlap, checked metrics and publication follow-ups. |
| [[../NOTICE|NOTICE]] | Licences of the models, photos and icons (the MIT `LICENSE` covers code only). |
| [[deployment]] | Shipping to iOS TestFlight & Google Play via EAS — build profiles, credentials, submit config. |
| [[i18n]] | i18n architecture — bundled JSON packs, `t()` helper, remote OTA pack manifest, App Store notes. |
| [[modules/responsive-layout-shell]] | Global centered app-shell with `maxWidth` so all screens render cleanly on larger displays. |
| [[modules/permissions-web]] | Camera is "recommended, not required" — explains why mobile Safari can't prompt over HTTP and how the gallery-picker fallback covers it. |
| [[modules/analytics]] | Opt-in usage statistics and errors (Maywind) — what is sent, the switch, scrubbing, setup. |
| [[modules/backend-adapter]] | Backend adapter seam — mock today, Cloudflare Workers tomorrow. Schemas, hooks, privacy gating. |
| [[modules/catches]] | What counts as a catch: first finds, species seen again, many library photos at once, what is near you, Bug of the Day. |
| [[modules/offline-map]] | Offline 2D map — MapLibre Native + local PMTiles packs, sticker style, download-once flow. |
| [[modules/backup-restore]] | Manual file backup and restore: what's in it, the optional online key, how restore merges. |
| [[modules/species-facts]] | Everything on the species card (facts, badges, safety, season, life cycle, description), plus optional automatic Google Lens / Bing photo searches: data sources, app-side rules and rebuild steps. |
| [[modules/ui-performance]] | What keeps the UI fast: batched store saves, hydration gate, kept tabs, model/header caches, map pins as a layer. |
| [[modules/species-icons]] | Photo-based sticker icons per species — how they are made (attention map + SAM), shipped as one atlas with the pack, emoji fallback. |
| [[decisions/001-crash-reporting-opt-in]] | ADR — why crash reporting is opt-in (provider superseded by 010). |
| [[decisions/010-maywind-replaces-sentry]] | ADR — one opt-in for usage statistics and errors, sent to Maywind; Sentry removed. |
| [[decisions/002-backend-adapter-seam]] | ADR — single adapter seam for leaderboard / friends / feed, targeting Cloudflare Workers. |
| [[decisions/004-remove-cloud-gemini]] | ADR — why the cloud Gemini fallback was removed; what scan and chat do instead. |
| [[decisions/005-gemma-4-only-chat]] | ADR — (model superseded) chat on-device only, no scripted fallback, no web chat; Gemma 4 E2B and alternatives considered. |
| [[decisions/006-fresh-start-no-seed-data]] | ADR — new installs start empty; no invented people; one source for model/version/region facts. |
| [[decisions/007-download-integrity]] | ADR — every download goes to a `.part` file and is checked against a size/MD5 pinned in the pack JSON. |
| [[decisions/008-qwen3-chat-model]] | ADR — (superseded) chat on a downloaded Qwen3 1.7B for 4 GB phones; measured quality per language. |
| [[decisions/009-apple-intelligence-chat]] | ADR — chat runs on Apple Intelligence (Apple's on-device model) via our own Expo module; no download; off on older iPhones, Android and in Polish. |
| [[decisions/003-offline-map-maplibre-pmtiles]] | ADR — why an offline MapLibre + PMTiles map instead of Leaflet or the globe. |

## Conventions

- One `.md` per significant module or surface. Empty files aren't pre-created — add them when there's something to say.
- ADRs go in `docs/decisions/NNN-<slug>.md` as the "why" record for non-obvious calls.
- Architecture diagrams use mermaid fences so they render in GitHub and Obsidian both.
- Tag pages with `#tags` (e.g. `#architecture`, `#data-model`) so Obsidian's graph view clusters them.
- Edit existing docs in place rather than appending new ones for the same surface; update this index when adding a page.
