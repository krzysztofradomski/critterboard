# Critterboard — master task tracker

Living checklist of what's shipped and what's left. Treat this as the source of truth for project status; commit changes here in the same commit that lands the work.

`#tasks` `#roadmap`

> See also: [[docs/ml-roadmap]] (on-device ML), [[docs/architecture]] (system overview), [[tasks/archive]] (past plans).

---

> Local runbook for everything below: [[docs/handoff]].

## Ready for Android and real players, and four new features (2027-01-02)

Fixes before launch:

- [x] Android config: iOS permission texts kept out of Android, icon fitted, backup rules that save the Dex ([[docs/modules/backup-restore]]).
- [x] Player card with real data, working follow, report and block ([[docs/modules/backend-adapter]]).
- [x] Library photos keep their own day and place.
- [x] Packs, models and maps come from `packs.critterboard.app` (R2) instead of GitHub ([[docs/deployment]]).
- [x] Sharing sends the photo and a link on both systems, without the photo's metadata. Shorter scans, and a role on every button for screen readers.

New ([[docs/modules/catches]]):

- [x] Up to 30 library photos at once.
- [x] A species seen again counts for quests and the streak.
- [x] "Near you this month" on Home and in the Dex.
- [x] Bug of the Day is in season and one the model can recognise.

Release:

- [x] Put the server side live: first `0002_reports_and_blocks.sql`, then the worker, then the website (its privacy page now covers packs, reports and blocks).
- [x] Version 1.8.0, build 33 to TestFlight ([[docs/deployment]]).
- [ ] First Android build on EAS. Nothing was compiled for Android yet; the config is only checked by tests.
- [ ] Phone check of build 33: install a pack, add several photos, scan a species twice, share a photo, follow/report/block, "Near you" with location on.
- [ ] Privacy page for Android: it names only Apple for place names and the phone's own backup.

Review: a second model read the new features and found five real problems (an old photo blocking today's sighting, a list that doubled after a pack update, no way out when the model fails, the picker opening again on Back, many photos on the web). All fixed, each with a test except the web one. Home, Dex and the species card were checked in the web preview; adding many photos runs only on a phone.

## 3,477 species, finer places and a closer look (2026-12-31)

- [x] Model `nh-3k-v1` for both packs: 1,514 more species ([[docs/ml-roadmap]], `training/vision/results/nh-3k-v1/MODEL_CARD.md`).
- [x] What is likely where, by 2.5° square, from the phone's location or the photo's own ([[docs/ml-roadmap]]).
- [x] Automatic search looks closer when it is unsure; a tap adds a smaller square.
- [x] New packs in `packs/v2/`, for app 1.7 and later. The packs older versions read are unchanged, and a test keeps them so.
- [x] Names, facts and icons for the new species.
- [x] Version 1.7.0, build 32 to TestFlight ([[docs/deployment]]).
- [ ] A phone check of that build (load the model, time a scan: at most 2 s, about 50 real photos).
- [x] With the release: deploy the worker (its species list grew), then the website with the new species counts, pack sizes and accuracy, and "your location is used only to centre the map" on the help page (it now also ranks likely species).
- [x] Published on Hugging Face as `radomski-dev/critterboard-northern-hemisphere-3k`, and the website's training guide and open-source page link it.

## Test coverage and security updates (2026-12-27)

- [x] CI measures coverage. Every hot-path file named in `vitest.config.ts` stays above 75% of lines, functions and branches ([[docs/test-plan]]).
- [x] `src/i18n/loader.ts` is not on that list: `PACK_MANIFEST_URL` is `null`, so most of it can't run yet. Add it when translations are downloaded.
- [x] App tooling: vite, css-select, glob, node-forge, semver, uuid, ws and tar updated. Worker: `wrangler` 4.176.
- [x] `training/local`: patched versions; executorch 1.4.1, torchvision 0.28 and torchao 0.18 now fit torch 2.13 (the old set could not be installed). Export and runtime checked.
- [x] The packages `nh-2k-v1` was trained with are now a record (`environment.md`), not a file to install from.
- [x] `tar` 8 (2026-12-31): `eas-cli` is written for version 7, so `patches/eas-cli@28.3.1.patch` changes the three calls that broke (template download, build metadata on upload, write permission of folders in the project archive).
- [x] `minimatch` 11 (2026-12-31): `glob` 9 and 10 can't use it, so they are now `glob` 14. `patches/babel-plugin-module-resolver@5.0.3.patch` replaces the default export that `glob` 14 no longer has.
- [ ] From 2027-01-03, 18:30 UTC (7-day rule): raise the overrides to `node-forge` 1.5.0, `minimatch` 11.0.25, `tar` 8.2.2, `glob` 15.0.14 and `@isaacs/nonrecursive-glob-match` 1.1.11, or later. `glob` 15 drops its stream functions; nothing here uses them.
- [x] `ws` 7.5.16 and 8.23.4 (2026-12-31), in the app tooling and in `worker` (npm override, because `miniflare` pins an older one).
- [ ] Left open: `pillow` in `training/local` has no fixed version yet.
- [ ] Left open: `minimatch` needs version 11, but `babel-plugin-module-resolver` needs glob 9, which can't use it.

## Northern Hemisphere model and a North America pack (2026-12-27)

- [x] Model `nh-2k-v1`: 1,949 species and 14 groups, trained on CC0 and CC-BY photos from both continents, with a "No animal" class ([[docs/ml-roadmap]], `training/vision/results/nh-2k-v1/MODEL_CARD.md`).
- [x] One export per region pack: species never recorded on that continent count for less.
- [x] New pack `na`: 1,194 species, map, icons, facts, names. The app offers the pack that fits the phone's time zone.
- [x] `eu-ce`: 69 new species, new model, icons v3.
- [x] Worker species table covers both packs.
- [x] Published on Hugging Face: `radomski-dev/critterboard-northern-hemisphere`.
- [x] Website copy in four languages: one model, two region packs, accuracy from the model card. A test fails if the Europe-only model comes back.
- [x] Deploy the website: live since 27 December 2026, version `a5a4b78f`. The North America pack it describes needs an app build newer than TestFlight 1.5.0 (29).
- [ ] Phone check: install the North America pack, scan a few photos, compare the time per scan with 1.5.0.
- [ ] Missed targets, for the next round: unknown animals named at 70% (6.9%, target 3%) and small animals in the frame (34% right with the automatic search).

## Expo SDK 59 and app 1.5.0 (2026-12-22)

- [x] Dependencies updated to their newest versions at least 7 days old (`minimumReleaseAge: 10080` in `pnpm-workspace.yaml`): Expo SDK 57 → 59, React Native 0.86 → 0.89, React 19.3, gesture-handler 3, Reanimated 4.8, vision-camera 5.2.5, MapLibre 11.5.
- [x] Held back on purpose: `react-native-executorch` 0.9.3 (every newer release requires worklets < 0.14; SDK 59 needs 0.14.1), async-storage 2.2 (SDK 59 pins it), Babel 7 (Expo's preset uses Babel 7 plugins). A few SDK 59 patch releases were under 7 days old: run `npx expo install --fix` again after 2026-12-22.
- [x] Screens opened from Home came up blank and untappable on RN 0.89: its C++ native Animated (`cxxNativeAnimatedEnabled`, now on by default) sometimes dropped a fade started in the commit that mounts its view, leaving opacity 0. Entrance fades (screens, dialogs, toasts) now run on the JS driver (`ENTRANCE_NATIVE_DRIVER` in `src/lib/animation.ts`); try the native driver again after the next RN upgrade, on a simulator, Home → Scan.
- [x] App version 1.5.0: `runtimeVersion` follows the app version, and the SDK change is native, so 1.4.0 builds must not get this JS.
- [x] Auto search weights crop groups by confidence ([[docs/ml-roadmap]], *Combining*).
- [x] EAS archive failed on Xcode 27 in `Build ExpoModulesJSI xcframework`: `patches/expo-modules-jsi@59.0.1.patch` is Expo's own fix (expo/expo#55584), since 59.0.3 is younger than the 7-day rule.
- [ ] From 2026-12-24: upgrade expo-modules-jsi to 59.0.3 or later and delete the patch and its `patchedDependencies` entry.
- [ ] App Store Connect: update the privacy answers for the Maywind opt-in before submitting (author).
- [ ] Phone check of the 1.5.0 build: live guess and auto snap, a gallery scan, Chat while a reply streams, the lightbox, map, Maywind events with a key.

## Lint setup: Biome, oxlint, knip (2026-12-21)

- [x] Biome (tabs, 120 columns, double quotes) formats and lints the app, the worker and the config files; JSON written by the Python tools is left to them (`biome.jsonc`).
- [x] oxlint `--type-aware` with the correctness rules and no `any`; knip for unused files, exports and dependencies. `pnpm run lint` runs all three and is the first step of `pnpm run check`.
- [x] Fixed on the way: `Btn` and `IconBtn` only wrapped a plain string in `<Text>`, so the quest dialog's `✨ {label}` and `✓ {label}` buttons put raw text in a `Pressable` (`components/isTextOnly.ts`); Result called three hooks after an early return; dead code and unused exports removed; `expo-device` and `react-native-screens` removed (nothing imported them).
- [x] Review the effect dependency lists (2026-12-22): fixed the Chat typing dots (restarted on every render), the paged fetchers' stale `opts`, NameItSheet's names and PhotoLightbox's list; the 17 deliberate lists say why in a `biome-ignore`. Biome's rule is on again. Phone check: Chat while a reply streams.
- [x] Install `expo-system-ui` (2027-01-01): Android needs it for app.json's `userInterfaceStyle` (knip ignores it until then).
- [x] CI (`.github/workflows/check.yml`): lint, typecheck and tests for the app, typecheck and smoke test for the worker, on every push to main and pull request.



- [x] Replace the Sentry crash switch with one opt-in for statistics and errors, off by default ([[docs/modules/analytics]]).
- [x] Settings text, privacy policy, support page and site claims in four languages.
- [x] Critterboard added as a game in Maywind; its public key is in `.env` and in `eas.json` (preview, production).
- [x] Events are kept for 365 days; the privacy policy says so in four languages.
- [x] Website redeployed with the retention line on 2026-12-20 (version `4686d294-1652-4c58-b238-7e33c1b247e0`).
- [x] Polish, German and Spanish wording approved by the author (2026-12-20).
- [x] Website deployed on 2026-12-20, at the author's go-ahead (version `8a7bb0b5-9a05-4be1-a44e-6ddf3602ec08`). The current TestFlight build still has the Sentry switch; the author is its only tester.
- [ ] Update the App Store and Google Play privacy answers before the next store build.
- [ ] On a device with a key: turn it on, see the events arrive, force an error, turn it off.

## Website: launch window and search visibility (2026-12-19)

- [x] Replace the beta sign-up with the Q1 2027 launch window; rewrite the Polish headline.
- [x] Audit fixes: titles, descriptions, headings, photo-privacy wording, Polish font fallback, 404 page, http/www redirects.
- [x] First search landing page (offline insect identification) and the template for more.
- [x] Deployed to critterboard.app on 2026-12-20, at the author's go-ahead. The non-English copy has not had a native review.
- [ ] Add the site to Google Search Console and submit the sitemap.
- [x] Ten more landing pages and a guides hub, in four languages, with credited iNaturalist photos.

## Google Lens native upload failure (2026-11-15)

- [ ] Reproduce the TestFlight 26 failure through the native upload path and identify the failing boundary.
- [ ] Add a regression test and fix the demonstrated cause without changing the one-tap photo flow.
- [ ] Verify the actual native flow, run checks, and update the species module/release notes.
- [ ] Commit, push and deliver the verified fix to TestFlight.

**Plan.** Inspect preparation, actual Expo multipart encoding, the provider response and redirect handling separately. Use a bundled test image rather than personal catch photos. Browser success and mocked transport are insufficient proof of the iOS path. Preserve unrelated article changes.

**Findings (2026-12-20), not reproduced.** Ran the real `searchPhoto` in a Release build on the iOS 27 simulator: 9 of 9 Google and 5 of 5 Bing searches returned a results link (1200 px, 12 MP, EXIF-rotated, HEIC and file name with a space; EN and PL). `/v3/upload` and `/upload` both redirect to results, so the route is not the proven cause (the route test in `imageSearch.test.ts` now expects `/v3/upload`, as shipped). Not ruled out: the phone's network, its iOS version, a change on Google's side since November, and Sentry (in build 26, since removed). Next: retry Google Lens in build 26 on the phone and note the exact message.

## Visual search TestFlight release (2026-11-15)

- [x] Verify the feature, translations, photo-upload tests and current production build configuration.
- [x] Commit and push only the visual-search work, preserving unrelated article edits.
- [x] Build iOS with the production EAS profile and submit the exact build to TestFlight.
- [x] Verify Apple processing and internal testing availability; record the build and submission results.

**Plan.** Keep app version 1.4.0 and let EAS increment its remote iOS build number. Build the committed app sources; upload only that build to the existing App Store Connect app. Check the final TestFlight status rather than treating a queued submission as delivery. No store production release is requested.

**Review.** Source commit `03554511de063671a02598e3280f680073fb8bb5` was pushed to `origin/main`. EAS production build `eeab3a73-9d16-4729-9473-19d4deeaf234` created version **1.4.0 (26)**; submission `912cf75c-6ba5-43a7-a902-3a90a51afe89` finished successfully. App Store Connect confirms **VALID**, **IN_BETA_TESTING**, not expired. The updated homepage/privacy pages are live and matched committed content. All 529 tests and typecheck passed. Unrelated article/index/lesson/todo changes remain uncommitted. See [[docs/deployment]].

## Dex automatic visual search (2026-11-15)

- [x] Verify direct photo upload into Google Lens / Bing results, with no manual download/upload.
- [x] Replace the export flow with a single-tap upload and results handoff, accurate privacy copy and loading/error states.
- [x] Verify upload routing, errors, translations, mobile bundles and rendered card; update species docs and review results.
- [ ] Phone follow-up: tap each provider on a real Dex photo and verify the browser results on iOS/Android.

**Plan.** Re-encode the selected photo as a JPEG (long edge ≤1600 px) after a deliberate tap. Upload directly to Google Lens using Chromium’s current multipart flow, then open its validated results redirect. Implement Bing only with a verified photo-to-results route. Web submits the prepared file directly as a browser form; native uses Expo fetch with manual redirects. Remove photo export and its instructions, add a busy state and honest failure handling, and state that the chosen provider receives the photo. No Critterboard backend, hosting, paid API, or new native dependency.

**Review.** Typecheck and all 529 tests passed (54 files). iOS and Android bundles exported successfully. Actual browser actions sent the bundled flower test icon directly to both providers; Lens displayed the uploaded image and visual matches. Verified translated cards at a 320 px content width with no overflow, and saved a 390 px preview. Native transport, redirect validation, preparation cleanup, blocked popups, missing photos and network/browser failures are covered by tests; on-phone native upload verification remains outstanding. Updated [[docs/modules/species-facts]], [[docs/architecture]], privacy-page source and generated pages, and the correction in [[tasks/lessons]]. Qualified the landing page’s no-upload claim to describe on-device identification.

## Dex photo image search (2026-11-14)

> The manual export design below was superseded by automatic visual search on 2026-11-15.

- [x] Verify supported browser handoff for Google Lens and an alternative image search.
- [x] Add a matching card between Life cycle and Share for entries with a photo; include both providers, photo export, upload instructions, and a privacy footnote in all four languages.
- [x] Verify photo export and failure paths, translations, typecheck, tests, and the rendered layout.
- [x] Update species-card documentation and record verification results.

**Design.** Open Google Images (Lens) and Bing Images with the same external-link mechanism as Wikipedia. Their browser upload controls require a user-selected image; do not promise automatic transfer or host private photos. Offer the saved catch photo through the OS share sheet (download on web) so users can save it before selecting it. Links send no photo or species query. Uploading on the provider site sends the selected photo to Google or Microsoft under their terms. No provider API or new dependency.

**Review.** Typecheck and all 514 tests passed (51 files). Browser fixture verified English, Polish, German and Spanish at 320/390 px with no horizontal overflow; local PNG download and both fixed external search URLs worked. The only console warning came from the existing shared Sticker shadow styles. iOS and Android production bundles exported successfully. Physical-device share-sheet and third-party upload checks remain manual. Updated [[docs/modules/species-facts]] and the docs index.

## Localization follow-up (2026-11-07)

- [x] Match Dex rarity searches against the same translated labels shown on the filter chips. Preserve English keywords and existing filters.
- [x] Review the remaining Polish, German and Spanish species leads. Add the names supported by the source for each species and regenerate the pack and manifest.
- [x] Verify the Dex search path, localized name lookup, and pack compatibility. Update [[docs/i18n]] with the revised coverage.

**Review.** Pack v16 adds 136 names across 106 species. All existing names and other pack data match v15. A screen-level check verified Polish, German and Spanish rarity searches, English keywords and Dex-number search.

## Scan camera controls (2026-11-07)

- [x] Keep the current zoom visible on the live preview, with a tap to reset it to 1×.
- [x] Focus and show a marker on the first tap. A second tap within 300 ms and 32 points captures and searches around that point. Pinches, drags and taps outside the preview break the pair.
- [x] Keep manual focus in control for the rest of the Scan visit. Preserve the shutter, gallery and automatic capture before manual focus.
- [x] Verify gesture boundaries, capture routing and translations. Update [[docs/ml-roadmap]].

**Review.** Typecheck and 496 tests passed. A screen-level test verified focus without capture, pinch zoom, and one capture aimed at the second tap. The iOS and Android bundles exported successfully. Physical lens behavior needs an on-device check.

## Species names (2026-11-07)

- [x] Review missing Polish, German and Spanish common names against exact-species sources, starting with the crane fly and lacewing.
- [x] Add the reviewed names to the region-pack pipeline and refresh the pack manifest.
- [x] Verify runtime lookup, coverage and pack compatibility. Update [[docs/i18n]].

**Review.** Central Europe pack v15 adds 72 names across 34 species. Existing names and all non-name pack data match v14. Tests confirm the reported species display their Polish names after the pack loads.

## Dex sorting (2026-11-07)

- [x] Sort caught species by first capture date, newest first, or by the displayed name in the app language. Keep uncaught placeholders after the caught entries and use Dex number for ties or missing dates.
- [x] Add a localized sort pill at the start of the rarity row. Default to capture date and keep the selection while switching tabs.
- [x] Verify ordering, legacy entries, filter composition, and translation parity. Document the behavior in [[docs/modules/ui-performance]].

**Review.** Typecheck and 494 tests passed. A screen-level smoke test exercised both sort modes, rarity filtering, and text and Dex-number searches. The iOS bundle built and launched with sample catches. Simulator tap testing was unavailable.

## Now — Field-robust vision model v7 (2026-10-08)

Wrong species and low confidence on real iPhone photos: the model learned from tightly framed iNaturalist shots, but the app feeds it small, soft crops on busy backgrounds. Full plan: [[docs/superpowers/plans/2026-10-08-field-robust-vision]]. Kindwise distillation was rejected (cost, top-k only, licence grey area).

- [x] 1 Port MPS/warm-start training to main; rebuild v3's dataset from `credits.csv.gz`; reproduce 82.8%
- [x] 2 Python copy of the app's crop search, pinned to the TypeScript values
- [x] 3 Field augmentation + CC0 plant backgrounds
- [x] 4 `field_eval.py`: fake phone shots + real-photo side-by-side; v3 baseline
- [x] 5 Fine-tune v3 with field shots (2 epochs, overnight)
- [x] 6 Temperature calibration baked into the export
- [x] 7 Ship gate → pack v14 / model v7, model card, docs
- [ ] Push `field-v7` to main (pack v14 + model) and the `field-v7-results` branch, once approved
- [ ] Check on the iPhone: the pack update downloads model v7; compare real photos with `field_eval.py photos`
- [x] Follow-up: auto search averaged 4 crop groups (`combineScores`), diluting confidence. Now a confidence-weighted mean (app 1.5.0): straight-to-Result 8.5% → 20.4% of test shots, still 98.5% right ([[docs/ml-roadmap]], *Combining*).

**Review (2026-10-09).** v3's dataset was rebuilt exactly (byte-identical `.pte`, 82.82%). v7 = v3 + 2 epochs with field shots (5 h 51 min on the M1).
- Clean test: 82.4%.
- Fake phone shots, v3 → v7: small tapped 22.6 → 46.0%, small auto 14.4 → 33.8%, big auto 74.6 → 78.4%, big tapped 79.8 → 81.2%. When small tapped bugs auto-snap, they're right 95% of the time (was 77%).
- The final review found the snap metric matched no real app decision, so it was re-measured on the app's own rules. Live guess at 0.85 (1× reticle crop): right 97.9% when it snaps (v3: 96.8%). Straight to Result (≥ 0.7, 0.15 lead): right 95.9–98.8% on big bugs and 87% on small tapped ones (v3: 64%). Thresholds unchanged.
- Calibration: on clean photos it made things worse (sharpening → wrong snaps). Fitted on fake val shots, it gives T = 1.0 for v7, so no temperature ships.
- The fake shots share v7's training generator, so real photos are the final judge. Model card: `training/vision/results/field-v7/MODEL_CARD.md`.

## Now — Richer species screen (2026-10-06)

Result screen gets more detail. Client-side rules live in `src/data/speciesFacts.ts` (pure, unit-tested); new pack data comes from `tools/facts/` (pack v12).

- [x] 0 Delete dead `FACT_KEYS` (10 of 12 ids don't exist; hcat/lady then use their pack facts) and the `facts.values.*` strings only it used
- [x] 1 Order › family chip under the Latin name, order in plain words ("Butterflies & moths")
- [x] 2 "Your catch" card: caught date; "Show on map" when it has coordinates (Map takes an optional focus point)
- [x] 3 Badges: traits (pollinator, aphid hunter…) + Garden friend / Garden pest (rules by diet, family, curated latin list)
- [x] 4 Actions: Share (photo + text) as the main button when caught; Remove from Dex becomes a small link
- [x] 5 Size next to a familiar object (sesame seed … phone), bars to scale
- [x] 6 When to find it: GBIF records per month in Europe → `facts.m`, 12-bar chart + "peaks Jun–Aug"
- [x] 7 Short description: Wikipedia intro (2 sentences, en/pl/de/es) built into the pack, offline; "Wikipedia, CC BY-SA" credit
- [x] 8 Life cycle strip from the order (complete / incomplete metamorphosis, spiders, ticks)
- [x] 9 Safety badge: stings / bites / irritating hairs / harmless, by family and genus
- [x] 11 Nearby: "Spotted N× near you" from shared sightings, only with Network + sightings on
- [x] Habitat/diet tiles say "typical for the family"
- [x] Texts in en/pl/de/es; tests for every new rule; `docs/modules/species-facts.md`; check in the simulator
- [ ] Ship pack v12: push `packs/eu-ce.json` + `packs/manifest.json` to main (installed apps pick it up as a pack update; older app versions ignore the new fields)

Review: pack v12 has a season for 998/1000 species and a description for 993 (en 946, de 884, pl 569, es 463; species without an article in the UI language show only the Wikipedia link). Pack JSON 717 KB → 1.25 MB. Checked in the simulator (Release build, pack v12 copied into the app's cache): badges, safety, about, season, size, life cycle, your catch → map focus, share sheet with the photo. Not checked live: "spotted near you" (needs Network + sightings on and other players' catches nearby).

## Now — Shared sightings overlay (2026-10-03)

Decided: exact locations (blurring could put a bug in a neighbour's garden), anonymous sightings (species + date, no name), last 12 months, ~100 nearest.

- [x] Worker: `GET /v1/sightings/nearby?lat&lng` → ≤100 nearest catches by other players with stored coordinates, last 365 days, no user ids; index on catches(lat, lng); smoke test
- [x] App: `fetchNearbySightings` in the adapter (Cloudflare + mock returning none); viewer position rounded to ~1 km
- [x] App: `profile.sightingsOn` toggle in Brains (off by default, needs Network); 4 languages
- [x] Map: second pin layer for others' sightings, tap → card (species, when, View insect); fetched on Map visits, cached ~10 min
- [x] Network off with "Keep, hidden" also clears stored locations (it switches sharing off, so they must not stay visible)
- [x] Texts: locShare strings say catches appear anonymously on nearby players' maps; name hint no longer promises "shared sightings"; privacy + support pages (4 languages); docs
- [ ] Deploy: `cd worker && npx wrangler d1 execute critterboard --remote --command "CREATE INDEX IF NOT EXISTS idx_catches_lat ON catches(lat, lng) WHERE lat IS NOT NULL;"`, then `npx wrangler deploy`; redeploy the website (privacy + support pages)

- [x] Prompts when switching on "Show others' sightings" (sends your ~1 km location) and crash reports (what goes to Sentry); switching off never asks, nothing is lost (4 languages)
- [x] Also: Result adds to the Dex only after a scan (has a confidence); from a sighting or a region sample an uncaught species shows "Hunt →" (region samples could be "caught" by tapping before)

## Now — UI performance (review 2026-10-02)

- [x] 1 Persist: coalesced store write (≤1 per 500 ms, in order, flushed when the app leaves the foreground); no writes before hydration
- [x] 2 Chat: save the user's message on send and the reply when it ends, not per token; memo bubbles; no animated scroll per token
- [x] 3 Scan: vision model cached across visits, freed 60 s after Scan is left; reloads on a new file or label map
- [x] 4 Router memo + Toast reads its own state
- [x] 5 Latin name → species index
- [x] 6 Map: PMTiles header cached by the installed-map check (style built once); catch pins as a GeoJSON symbol layer (`assets/map/pin-catch.png`); `PixelBug` removed
- [x] 7 Cold start: `hydrated` flag, Router renders nothing until the store is loaded
- [x] 8 Home, Dex, Me stay mounted after a visit (opacity 0, no touches, hidden from a11y); route params via `RouteContext`
- [x] Low: `streakSummary` (one freeze replay); day-aware memos
- [x] Low: `bugName` uses `lookupFor` (no dev warning per pack species)
- [x] Low: Scan animation loops stopped on unmount
- [x] Low: region pack JSON in `documents/packs/<id>.json`, old AsyncStorage copy migrated on first read
- [x] Dependencies: Dependabot alerts (77 open on main)

**Review (2026-10-03):** `pnpm run check` (typecheck + 395 tests, was 384; new: coalesced writer, streakSummary vs helpers, pack file migration). Release build on the iOS simulator: cold start goes straight to Home, Dex keeps its scroll across tab switches, Me sub-tabs switch, toast shows, a guide change survives background + kill + relaunch. Not checked on a device: the map pin layers (no region pack on the simulator) and chat streaming (needs the 3.1 GB model). Not done: `expo-image` for Dex icons (measure first). Docs: [[docs/modules/ui-performance]].

**Dependencies:** worker `wrangler` 4.141 → 4.147 (`undici` 7.29.1, `npm audit` 0, smoke passes). App: `eas-cli` 24.10, `expo-updates` 57.0.24, same-major `pnpm.overrides` for tooling-only transitive packages; `pnpm audit` 71 → 5. Left: `node-forge` (no fix exists), `uuid` 7/8 → 11, `ts-deepmerge` 6 → 8, `diff` (major bumps inside `eas-cli`/`@expo` internals; all build tooling, none in the app bundle). Training (`training/local`): pillow, anyio, hydra-core, urllib3 bumped (export → `.pte` → runtime smoke passes); `torch` 2.13 and `setuptools` 83 blocked: executorch 1.3.1's runtime fails to load against torch 2.13 (noted in the lock).

## Done — Networking safety fixes (review 2026-10-02)

- [x] 1 Global leaderboard cache never includes a hidden caller (one visible-only builder, shared with cron)
- [x] 2 Suggested friends: only visible users, no made-up "shared bugs" reason
- [x] 3 New users start hidden; a rejected name still applies visibility/country (hiding always works)
- [x] 4 Deleting online data rotates the device identity (no squatting/lockout)
- [x] 5 Account deletion also purges feeds of people the user followed
- [x] 6 Model download: `.part` + HTTP status + rename, one shared download helper
- [x] 7 Checksums: MD5 + size pinned in the pack JSON (model, map, icons); chat model pinned to a HF commit + size
- [x] 8 PMTiles completeness check from the header's section offsets
- [x] 9 Unknown species ids score 0 XP
- [x] 10 Single catch upload validated like the batch (time window, finite coords)
- [x] 11 Follow: target must exist, notify only on a new follow, inbox keeps one follow event per actor
- [x] 12 Profile input validation + safe JSON parsing everywhere
- [x] 13 Workers Rate Limiting bindings (auth per IP, API per user); weekly leaderboard cached in KV
- [x] Low: icon ids from the pack must be species ids (no path in a file name)
- [x] Low: catch pins snapped to a ~700 m grid cell instead of a per-catch random offset (no averaging attack)
- [x] Low: API client 15 s request timeout; concurrent first calls share one login
- [x] Low: failed hide / location removal is owed and retried at launch

**Review (2026-10-03):** all 13 done. Checks: `pnpm run check` (typecheck + 384 tests, was 367) and `cd worker && npm run smoke` (local `wrangler dev`, every server rule end to end; it fails on the old worker at the hidden-user check). Not changed: users who registered before this fix and never synced a profile keep `leaderboard_visible = 1` (indistinguishable from opted-in users); events from a user they had already unfollowed before deleting stay in that person's feed (no record of the link). Deploy: `cd worker && npx wrangler deploy` (rate-limit bindings are in `wrangler.toml`); push `packs/eu-ce.json` with the pinned checksums.


## Now — Licensing and pipeline audit

Findings from the audit of the committed model and training pipeline. The model host is still undecided (user is thinking), so `eu-1k-commercial-v1.pte` stays in git for now.

- [x] Split by photographer across all species: `training/vision/splits.py`, used by `select_commercial.py` and `select_species.py` (`--test-frac` / `--val-frac` replace `--test` / `--val`); checked on synthetic data: no photographer in two splits
- [x] Delete `packs/models/eu-ce-v3.pte` (trained on NC/ND/SA photos + ImageNet-1k weights); run reports kept, marked not licensed for reuse
- [x] `LICENSE` (MIT, code only), `NOTICE.md` (model, photo, icon and chat-model terms), `license` in `package.json`, README wording
- [x] Model card and vision README: per-species split disclosed, test score called slightly optimistic
- [x] `training/vision/requirements.txt` (executorch 1.0.1 pinned; other versions of the shipped run were not recorded)
- [ ] Retrain `eu-1k-commercial-v1` on the photographer-grouped split (~9.5 h on 4 CPUs) and re-measure the `.pte`; save `pip freeze` with the run
- [x] Hugging Face package prepared and checked against the `.pte` (`training/vision/huggingface/`)
- [x] Published on 2026-12-20 as `radomski-dev/critterboard-european-insects`; landing page `/train-vision-model/` links to it
- [ ] Measure the model on a test set with no overlap with any ancestor's training photos
- [x] Decide where the model lives: R2, `packs.critterboard.app`, mirrored from `packs/` by `pnpm run packs:upload` (2027-01-02). GitHub still serves `packs/v2/manifest.json` to app 1.7.0 and `packs/*.json` to older ones, so the repo stays public until nobody has those
- [x] Weights licence: Apache-2.0 + required attribution (`NOTICE.md`)
- [ ] Lawyer review before commercial launch
- [ ] Old `eu-ce-v3.pte` is still in git history; rewrite history or start a clean public repo if the repo goes public

---

## Now — Chat: Gemma 4 E2B only

Decision (user): use Gemma 4 for all cases; disable chat when it isn't installed. See [[docs/decisions/005-gemma-4-only-chat]].

- [x] Compare Gemma 4 E2B with Granite 4.0 H 1B/7B-A1B, SmolLM3 3B, DavidAU Qwen3 4×0.6B, BitCPM4 8B and LFM2.5 1.2B. Gemma 4 E2B wins on licence (Apache 2.0) and languages (Polish).
- [x] `src/ai/chatModel.ts`: download (resumable, non-2xx = error), load, delete, cleanup of the old Gemma 3 file; `useChatModel` hook
- [x] `llm.ts`: chat messages through the GGUF's template (jinja, thinking off), reply language, last 8 turns normalised; mock runtime removed
- [x] Chat gated: "Download Gemma 4" card instead of the input; web says "phone app only"; scripted replies, `chat.ts`, `webNativeLlm.ts` and the `localLlmOn` flag removed
- [x] Settings: model tile + toggle on the shared state; turning off confirms and deletes 3.1 GB; Gemma 4 credit (Apache 2.0)
- [x] Strings in en/pl/de/es; tests for the message builder and the model lifecycle
- [x] Memory tiers via `expo-device`: ≥ 6 GB class downloads directly, 4 GB class confirms first, smaller phones can't chat
- [x] Chat header: icon-only clear button, one-line name and status (was wrapping "Prof. Larva" over three lines)
- [x] Cleanup: Llama 3.2 / Gemma 3 leftovers in `training/`, `tools/training-ui/`, `assets/models/`, docs; persona LoRA pipeline retargeted to Gemma 4 E2B (untested, not shipped)
- [ ] Phone check: download without a login, load time, speed, memory tiers (6 GB / 4 GB / 3 GB iPhones), tone in 4 languages ([[docs/handoff]] §3)

## Now — Remove cloud Gemini; photo-based species icons

Decisions (user): remove Gemini entirely (chat = on-device Gemma or scripted replies; Scan without a pack shows "install the pack", no mock results on phones). Icons: sticker style made from a real CC0 photo (cut-out, flat cartoon colours, ink lines, cream border, hard shadow), delivered with the species pack, emoji fallback.

- [x] Remove `geminiVision`, the tool chat adapter, chat tools, evals, and the `ai` / `@ai-sdk/google` / `zod` / `evalite` / `autoevals` deps; ADR [[docs/decisions/004-remove-cloud-gemini]]
- [x] Chat: `local` (Gemma / Chrome built-in) or `offline` (scripted); offline hint in 4 languages
- [x] Scan: "install the pack" card when no pack is installed on a phone; toast if the model is still loading; mock classifier only on web
- [x] `make_icons.py`: pick a photo per species with the trained model; attention heat map finds the insect, SAM cuts it out (a salient-object cutter kept flowers/leaves in ~25% of icons); cartoon + sticker frame
- [x] App: `bugIcons.ts` (download atlas, split into per-species files, `.v<version>` marker, registry), `BugIcon` (emoji fallback, Dex silhouette for uncaught) in Dex, Home, Result, Disambiguate, Map, Activity, region detail, profiles
- [x] Pack updates skip the ~90 MB model when its URL is unchanged
- [x] `build_icon_atlas.py`: atlas + pack `icons` block + manifest bump + `packs/icons/CREDITS.md`; docs [[docs/modules/species-icons]]
- [x] Generate 1,000 icons (~20 s each on 4 CPUs), review contact sheets, re-pick bad ones (148 rejected, 3 rounds); all CC0
- [x] Build atlas → pack `eu-ce` v5 (icons v1, 9.1 MB atlas, model unchanged), `packs/icons/CREDITS.md`, Settings credit link
- [ ] Check on a phone: first-install icon download + split time, Dex scrolling with 1,000 image cells

## Now — Vision v4: 1,000 species, commercial model first

Why: 200 species cover only 42.9% of European research-grade observations; 1,000 cover 74.5% (500: 60.6%, 2,000: 86.0%).

Decisions (user): base = **Google ViT-S/16 AugReg** (Apache 2.0 from Google, no NC restriction; residual ImageNet-21k provenance risk). The v3 base ConvNeXt-nano `d1h_in1k` fails: timm's author says to assume ImageNet's non-commercial terms apply. Photos = **CC0 + CC-BY only** (no NC / ND / SA). Commercial model first, then the non-commercial retrain.

- [x] Rank 1,500 candidate species; stream CC0/CC-BY first photos for their European observations (1.6M candidates; the stream was cut at 96.9% of the photos dump by a container restart, and only the newest uploads were missed)
- [x] Sample: first 1,000 species with ≥100 usable photos (only 6 of the top 1,000 skipped); ≤250/species, ≤3 per photographer → 243,202 photos, observer-grouped split
- [x] Download at 224 px (5.7 GB, 0 failures)
- [x] `train.py` made resumable (checkpoint every 400 steps); ViT-S/16 trained 5 epochs, ~9.5 h, no restarts
- [x] Export + verify: **78.2% top-1 / 90.1% top-3** on 25,338 test photos (`.pte`, 224 px), 88.4 MB. Static int8 (22.8 MB) failed to load in the runtime, so fp32 ships
- [x] `credits.csv.gz` (5,551 photographers), `MODEL_CARD.md` with licence obligations and risks → `training/vision/results/commercial-1k-v1/`
- [x] ~~Non-commercial retrain~~ → decided: the app uses the commercial model too (one model, clean licensing)
- [x] Pack `eu-ce` v4: 1,000 species, model `eu-1k-commercial-v1`; 736 English names (established UK/EU names), 264 Latin-only; new **epic** tier (<5k observations); all 200 v3 ids kept; manifest v4; region metadata 1,000 species / 89 MB
- [x] Licence notices in-app: Settings → Open source libraries → Vision model (model card, ATTRIBUTION.md with 5,551 photographers, Apache 2.0 text)
- [x] Dex lists every known species (bundled + pack) in a virtualised 2-column `FlatList`; caught first; counts only listed species. Checked in headless Chromium with the v4 pack seeded: "7 of 1000 caught", scrolling, `?512` search, no console errors
- [x] Pack species everywhere: chat tools (`getInsectInfo` / `getAvailableImages` capped at 25, caught first; `epic` rarity filter; totals incl. packs), `Chat.tsx` total, `maxXp()` (was a module-load constant), dex exports
- [ ] pl/de/es names for the 980 pack species (fall back to English/Latin today)

## Now — Vision v3: 200 European species, fast on-device model

Goal: a fast classifier for the ~200 most-observed European insects (and spiders), shipped as region pack `eu-ce` v3.

Constraints found: cloud sandbox has 4 CPUs, no GPU. iNaturalist API, Hugging Face and download.pytorch.org are blocked by egress policy. Available: iNaturalist AWS Open Data bucket (metadata dumps + photos), timm weights on GitHub releases, PyPI.

- [x] Data: stream `taxa` + `observations` dumps → 12.4M European research-grade Insecta/Arachnida observations → top 200 species (+ the 20 current ones)
- [x] Data: stream `photos` dump → first photo per observation, ≤3 observations per observer per species, observer-grouped train/val/test split
- [x] Data: download 79,987 photos (≈240 img/s with a pooled HTTP client), resize to 256 px; licences in `images/manifest.csv`
- [x] Base model: pilots on this CPU → ConvNeXt-nano (50.0%) over ViT-S in21k (47.2%) and ViT-Ti in21k (38.2%); depthwise-heavy EfficientNets were too slow to train here (no AMX benefit)
- [x] Train: 6 epochs, 160→192 px, ~3.5 h → test 80.9% top-1 at 192 px
- [x] Export: `executorch==1.0.1` + XNNPACK; the `.pte` scores **83.7% top-1 / 94.0% top-3 at 224 px** on all 8,085 test photos; fp32 60.4 MB (static int8 lost 9 points, rejected)
- [x] Pack v3: `packs/eu-ce.json` (200 bugs, labelMap), `packs/models/eu-ce-v3.pte`, manifest v3, region metadata + strings
- [x] App: labels map through pack species (`findBugByLatin`); `bugName` falls back to the pack name
- [x] Docs: `training/vision/README.md`, `docs/ml-roadmap.md`
- [ ] Translate the 180 new species names (pl/de/es fall back to English); no name source was reachable from the sandbox
- [ ] Follow-up: on-device latency check on an iPhone; consider smaller model (int8 QAT or a LayerNorm-free backbone) if 60 MB is too big

#### Review — vision v3
- `pnpm run check` ✅ 21 files / 336 tests (new: pack integrity, pack-species lookup + name fallback) · iOS bundle ✅
- Accuracy is measured on the exported `.pte` itself (the ExecuTorch runtime on host), not only on the PyTorch model; at 192 px it matched PyTorch exactly (80.85%)
- Not verified here: on-device load and latency in react-native-executorch 0.9.3. The exporter was picked to match its ET12 / 1.0-era runtime, and the ops used are in its kernel set (XNNPACK, dim_order ops)

## Next — iOS device testing, Leaflet map, Cloudflare setup (plan, awaiting go-ahead)

App map written to [[docs/architecture]].

### A. Test the iOS build on a physical iPhone
- [ ] Apple Developer Program membership active (required for any device install)
- [ ] iPhone: Settings → Privacy & Security → Developer Mode on (needed for ad-hoc/dev builds on iOS 16+)
- [ ] `pnpm exec eas device:create` → register the iPhone UDID
- [ ] Rebuild `pnpm run build:dev-ios` (regenerates the profile with the UDID and bakes in the `critterboard://` scheme)
- [ ] `pnpm run start:dev` (add `--tunnel` if phone and laptop aren't on the same Wi-Fi)
- [ ] Bump `expo` to `^57.0.9` + `npx expo install --fix` (expo-doctor: Hermes V1 memory regression in 57.0.4 / RN 0.86.0)
- [ ] Optional TestFlight path: fill `submit.production` in `eas.json`, create the App Store Connect record
- [x] Docs: swap deprecated `eas secret:create` for `eas env:create` in `docs/deployment.md`

### B. Replace the cartoon globe with an offline MapLibre + PMTiles map
Decision: fully offline vector map. One-time download of a regional PMTiles extract, drawn with a bundled "sticker" MapLibre style. Chosen over Leaflet, which would need a WebView and awkward local-file reads.

**Step 0: dependency refresh (before the spike)**
- [x] Expo SDK 57 latest patch (`expo@57.0.25`) + `expo install --fix` → RN 0.86.3 (fixes the Hermes V1 memory regression expo-doctor flagged)
- [x] Non-SDK packages to latest stable: ai 7.0.114, @ai-sdk/google 4.0.80, zod 4.6.5, zustand 5.0.15, llama.rn 0.12.9, three 0.186, eas-cli 24.8, TypeScript 7.0.2, Vitest 5.0.2
- [x] TypeScript 7: dropped removed `baseUrl` / `ignoreDeprecations` from `tsconfig.json` + `evals/tsconfig.json` (paths now `./src/*`)
- [x] Worker: wrangler 4.141, workers-types 5.x, TypeScript 7
- [x] **BLOCKER (already on main), fixed:** iOS/Android JS bundle failed because `src/ai/guardrails.ts` imported the Node-only `@presidio-dev/hai-guardrails`. Ported its guards to regex (secrets, prompt leakage, input PII redaction) in `guardrailsCore.ts`. One `guardrails.ts` for all platforms; dependency removed.
- [x] Local build scripts: `pnpm ios:sim`, `pnpm ios:device` (`expo run:ios`, no EAS)
- [ ] Follow-up: migrate to `react-native-executorch` 0.10 (full API rewrite: `useClassifier`/`createClassifier`, image buffers instead of URIs, new resource fetcher). Pinned to 0.9.3 (`legacy` tag) until then.

Deliberately held back: Babel 8 (`babel-preset-expo` is on Babel 7), SDK-pinned majors (RN 0.87, Reanimated 4.7, gesture-handler 3, Sentry 8, async-storage 3 are not in the SDK 57 map), llama.rn 0.13 (RC only), ExecuTorch 0.10 (see above).

#### Review — Step 0
- `pnpm run typecheck` ✅ · `pnpm test` ✅ 18 files / 304 tests (Vitest 5) · `expo install --check` ✅ · worker `tsc` ✅ + `wrangler deploy --dry-run` ✅
- expo-doctor: Hermes check now passes. Remaining ✖: two checks that need network (schema, RN Directory) + "eas-cli installed locally" (kept on purpose; scripts call the local `eas` binary)
- `expo prebuild` (iOS + Android) ✅, Podfile at iOS 17.0, `critterboard://` scheme present · `expo export --platform web` ✅
- `expo export --platform ios|android` initially ❌ `Unable to resolve module node:module` from `@presidio-dev/hai-guardrails` (also on unmodified `main`: every dev-client launch would red-screen). After the regex port: iOS ✅ 2104 modules, Android ✅ 2105 modules. Tests 322/322 (engine tests replaced by regex equivalents + false-positive cases). Dropped: the engine's numeric heuristic thresholds only.
- Pre-existing, not in `check`: `tsc -p evals/tsconfig.json` has 29 evalite typing errors, same count before and after.

**Spike: offline map renders on device**
- [x] Add `@maplibre/maplibre-react-native` 11.4 + Expo config plugin (web keeps the globe for now)
- [x] Sticker style in TS (`src/map/stickerStyle.ts`) from `pb.ts` colours; no glyphs/sprites; validated by `validateStyleMin` in tests
- [x] `OfflineMap` component (drop-in for the globe, same props + `flyTo`); download-once pack helper (`src/map/mapPack.ts`, `.part` + rename)
- [x] `altitudeToZoom` so the existing framing logic drives the 2D camera; `USE_OFFLINE_MAP` flag in `Map.tsx`
- [x] `tools/map/extract.sh` (+ `--sizes` estimate) and `tools/map/README.md`
- [ ] **You, on the Mac:** cut a pack, serve it, `pnpm ios:sim`, check the map renders, then kill the server and confirm it still renders (airplane mode)
- [ ] Record real pack sizes per zoom (`extract.sh --sizes`)
- [ ] Same on a physical iPhone (`pnpm ios:device`)

#### Review — spike
- `pnpm run typecheck` ✅ · `pnpm test` ✅ 19 files / 329 tests (new: style validity/offline-ness, zoom conversion)
- `expo prebuild` ✅ (MapLibre plugin writes its Podfile hook) · `expo export` iOS ✅ 2181 modules, Android ✅ 2182, web ✅
- Not verifiable here: native rendering, `pmtiles://file://` loading on iOS, look and feel, sizes (Protomaps builds unreachable from the cloud sandbox)
- Docs: `docs/modules/offline-map.md`, ADR `docs/decisions/003-offline-map-maplibre-pmtiles.md`, index + architecture updated

**After the spike**
- [ ] Add `mapUrl` / `mapVersion` to region packs; download with the species + model pack
- [ ] Optional "save my area" high-zoom download (`OfflineManager.createPack` or a second extract)
- [x] Remove `react-cartoon-planet`, `three`, `@types/three`, `expo-gl`, the `.geojson` Metro ext, `CartoonPlanetGlobe.*`, `Map.web.tsx`
- [ ] "© OpenStreetMap contributors" on the map + in `CreditsDialog`
- [ ] Docs: `docs/modules/offline-map.md` + ADR 003

### C. Cloudflare setup
- [ ] `wrangler d1 create` / `kv namespace create` → replace placeholder IDs in `worker/wrangler.toml`; apply `schema.sql` remotely
- [ ] Durable Object migration `new_classes` → `new_sqlite_classes` (free plan; must happen before first deploy)
- [ ] `wrangler secret put JWT_SECRET`; bump `compatibility_date`; enable `[observability]`
- [ ] Custom domain `api.critterboard.app` (move DNS for `critterboard.app` to Cloudflare)
- [ ] Set `EXPO_PUBLIC_BACKEND_URL` via `eas env:create` for preview/production + local `.env`
- [x] Landing page on Workers static assets with a `/api/waitlist` KV endpoint (`website/worker.js`); Netlify config removed
- [ ] Optional: packs/model → R2; GitHub Action deploy with `CLOUDFLARE_API_TOKEN`

---

## Current Review — local-device readiness inspection

- [x] Map project structure, config, native settings, and dependencies
- [x] Inspect runtime code for likely physical-device issues
- [x] Run available verification commands
- [x] Summarize prioritized findings, gaps, and suggested fixes

## Current Fix — local-device readiness follow-up

- [x] Add regression tests for scan fallback and scan-cache coordinate preservation
- [x] Fix scan fallback so unloaded ExecuTorch falls through to Gemini/mock, not the native placeholder
- [x] Fix `check` to use pnpm and remove the missing lint hop until lint exists
- [x] Add an EAS development profile that can install on physical iOS devices
- [x] Preserve GPS pins when clearing cached scan photos
- [x] Align remaining package versions with Expo's local dependency map
- [x] Run typecheck, tests, and Expo dependency check

### Review

- `package.json` / `pnpm-lock.yaml`: standardized on pnpm, removed the stale npm lockfile, added direct `zod`, aligned Expo SDK 57 dependencies with `expo install --check`, and pinned Babel / TypeScript back to compatible majors after TS 7 broke the existing config.
- `src/ai/scanClassifier.ts` + `Scan.tsx`: Scan now uses ExecuTorch only when the hook is ready; otherwise it calls the Gemini/mock fallback. Regression covered by `scanClassifier.test.ts`.
- `src/store/useAppStore.ts`: `clearScanCache()` now removes `photoUri` while preserving any `lat/lng` fields, so clearing photos does not erase map pins. Regression covered in `useAppStore.test.ts`.
- `eas.json` + `docs/deployment.md`: added `development-device` for physical-device dev clients and documented the pnpm/EAS commands.
- React Native 0.86 type update: replaced `StyleSheet.absoluteFillObject` with `StyleSheet.absoluteFill` across screens/components.
- AI SDK / Vitest type cleanup: adjusted tool-test options, `globalThis.fetch`, and the settings-tool patch type for the newer dependency set.

Verification:

- `pnpm run typecheck` passes.
- `pnpm test` passes: 18 files, 304 tests.
- `pnpm run check` passes.
- `pnpm exec expo install --check` passes using Expo's local dependency map.

## Current Removal — retired prototype

- [x] Remove retired screen and route registration
- [x] Remove recording permissions from native config
- [x] Remove retired translation keys from bundled language packs
- [x] Remove deferred roadmap/task references
- [x] Verify no retired-feature references remain and run checks

### Review

- Removed the unused UI surface from navigation and deleted the screen implementation.
- Removed native recording permissions from `app.json`; the app no longer requests that device capability.
- Removed the bundled translation block and deferred implementation plan so this is no longer presented as future work.
- Verification: retired-feature reference sweep is clean; `pnpm run typecheck`, `pnpm test`, `pnpm run check`, and `pnpm exec expo install --check` all pass.

## Current Fix — Expo Go device incompatibility

- [x] Diagnose SDK/runtime mismatch behind the iPhone Expo Go error
- [x] Add the SDK-matched development-client dependency
- [x] Add explicit `start:dev` and `start:go` scripts
- [x] Document the physical-device dev-client path
- [x] Verify dependency alignment, typecheck, and tests

### Review

- Root cause: the project is on Expo SDK 57, while Expo Go is a fixed native app and can only run SDKs bundled into the installed Expo Go binary. A latest-from-App-Store install can still be unusable for this project if it does not contain SDK 57 for that device/OS.
- Added `expo-dev-client@~57.0.5`, matching Expo's local SDK 57 dependency map.
- `pnpm run start:dev` now starts Metro for the dev client; `pnpm run start:go` is explicit and unsupported for normal physical-device testing.
- Build and submit scripts call the actual `eas` binary exposed by `eas-cli`; `pnpm exec eas --version` and EAS help commands resolve locally.
- `docs/deployment.md` now points iPhone testing at `pnpm run build:dev-device` followed by `pnpm run start:dev`.
- Verification exposed TypeScript 6 side-effect import checks; added the TS 6 deprecation guard and narrow declarations for the platform initializer / CSS side-effect imports.
- The guardrails unit test now mocks the vendor worker package at the module boundary, so `pnpm test` no longer trips over the package's baked-in Piscina worker path.
- Verification: `pnpm exec expo install --check`, `pnpm run typecheck`, `pnpm test`, and `pnpm run check` pass.

## Current Fix — EAS iOS deployment target

- [x] Diagnose EAS native prebuild failure from too-low iOS deployment target
- [x] Add SDK-matched `expo-build-properties`
- [x] Decode the failed EAS build log and identify the exact pod requirement
- [x] Pin iOS deployment target to `17.0` in managed config
- [x] Remove invalid-looking camera microphone plugin config while keeping Android audio recording disabled
- [x] Block `expo-image-picker` from re-adding Android audio recording permission
- [x] Add Reanimated's required `react-native-worklets@0.10.x` peer for development-client runtime builds
- [x] Clean Expo dependency hygiene surfaced by EAS Doctor / pnpm peer checks
- [x] Document the native build-property requirement
- [x] Verify Expo config, dependency alignment, typecheck, and tests

### Review

- EAS uploaded the project and failed during iOS native dependency installation because some pods require a higher minimum deployment target.
- The failing pod is `react-native-executorch`; its podspec declares iOS `17.0`, so the managed prebuild now sets `ios.deploymentTarget` to `17.0` via `expo-build-properties`.
- The Expo Camera plugin keeps Android audio recording disabled with `recordAudioAndroid: false`. The stale camera `microphonePermission: false` value was removed because the app no longer needs an iOS microphone usage string.
- `expo-image-picker` explicitly sets `microphonePermission: false`; without that, its config plugin re-adds Android audio recording permission for video capture defaults.
- Added `react-native-worklets@0.10.0` to satisfy the `react-native-reanimated@4.5.0` peer dependency that EAS Doctor flagged as a dev-client crash risk.
- Removed direct `expo-modules-core`; Expo owns it transitively. Added `@expo/dom-webview@57.0.0` to match Expo 57's log-box peer graph.
- Verification: `pnpm exec expo config --type prebuild --json` shows the build-properties plugin config; `pnpm exec expo install --check`, `pnpm run typecheck`, `pnpm test`, and `pnpm run check` pass.

## Current Fix — llama.rn native artifact install

- [x] Diagnose Xcode failure for missing `rnllama` header
- [x] Inspect `llama.rn` podspec and postinstall artifact flow
- [x] Allow the `llama.rn` postinstall script through pnpm's build-script allowlist
- [x] Verify native artifacts install locally and project checks

### Review

- EAS reached Xcode and failed with a missing `rnllama` header.
- `llama.rn` publishes without `ios/rnllama.xcframework` in the npm tarball; its postinstall script downloads that framework from the package's GitHub release.
- pnpm had been ignoring `llama.rn` build scripts during install, so EAS received the source package without the native framework headers expected by the podspec.
- `package.json` now declares `pnpm.onlyBuiltDependencies: ["llama.rn"]` so cloud installs run only this required dependency script.
- Verification: `pnpm rebuild llama.rn` downloaded `ios/rnllama.xcframework`; the framework contains `Headers/rn-llama.h`; `pnpm exec expo install --check`, `pnpm run typecheck`, and `pnpm test` pass.

## Current Fix — dev-client launch on iPhone

- [x] Diagnose installed dev-client integrity warning and unusable QR report
- [x] Add a native URL scheme for dev-client deep links
- [x] Document iOS ad-hoc device registration and QR scanner flow
- [x] Verify Expo config and project checks

### Review

- The app installed but iOS refused to open it with an integrity warning. For EAS internal/ad-hoc iOS builds, the most likely cause is that the iPhone's UDID is not included in the provisioning profile used for that build, or the profile/certificate is stale.
- The terminal QR also reported "no usable data"; the app did not declare a stable native URL scheme, so dev-client deep links had no app-specific route.
- `app.json` now declares `scheme: "critterboard"`. This is native config and requires one more dev-client rebuild before QR/deep links can use it.
- Verification: `pnpm exec expo config --type prebuild --json` shows `scheme: "critterboard"`; `pnpm run typecheck` and `pnpm test` pass.

### Review

Findings from the local-device readiness pass:

- Expo dependency set is internally inconsistent. `expo@56` expects React 19.2.3 / React Native 0.85.3 and matching Expo module versions, but `package.json` pins React 18.3.1 / React Native 0.76.5 plus older camera, picker, location, notifications, Reanimated, screens, safe-area, SVG, and web packages. `pnpm exec expo install --check` fails.
- Scan fallback is not wired as described. `USE_NATIVE_VISION = true` makes the global `vision` singleton the placeholder `nativeClassifier`; if the ExecuTorch hook is not ready, Scan calls that placeholder and drops to No Match.
- `npm run check` is broken because it references a missing `lint` script. `pnpm run check` still fails because the script shells out to `npm`.
- `npm run test` fails with the guardrails/Piscina worker path issue, while `pnpm test` passes. The repo should standardize on pnpm and remove the stale npm lockfile or make npm unsupported explicit.
- The EAS development iOS profile builds simulator-only (`ios.simulator: true`), so it cannot install on a physical iPhone. Use preview or add a physical-device dev profile.
- Re-catching an already-known species from Result does not create a catch event, map pin, quest progress, streak progress, or backend publish. This is only OK if "catch" means first dex unlock, not every real sighting.
- Clearing scan cache strips whole catch events down to `{ id, at }`, which also erases GPS pins for photo-backed catches.

Verification:

- `pnpm run typecheck` passes.
- `pnpm test` passes: 17 files, 301 tests.
- `pnpm exec expo install --check` fails with expected-version mismatches.
- `npm run test` fails with the guardrails/Piscina worker path error.
- `npm run check` / `pnpm run check` fail due to missing `lint` script.

Docs: no `docs/` update needed; this review did not change architecture or app behavior.

---

## Done

### Mobile-Safari camera unblock

Fixed a soft-brick on the Permissions screen for mobile-Safari (and any non-secure-context web) users: tapping "Allow" silently failed because `navigator.mediaDevices` is undefined over HTTP, but the camera was marked `required` so the Continue button stayed disabled with no explanation.

- [x] `Permissions.tsx` — camera is now `recommended` (not `required`) on web; user can tap "Not now" and proceed
- [x] Web-only pre-flight (`diagnoseWebCameraAvailability`) distinguishes HTTPS-missing from API-missing and shows an actionable toast
- [x] Native (iOS/Android) gate unchanged: camera is still required, "Not now" still disabled
- [x] Two new i18n keys (`permissions.cameraUnavailableWeb`, `permissions.cameraNeedsHttps`) in en/pl/de/es
- [x] `docs/modules/permissions-web.md` + index update explains the rationale and Safari constraints
- [x] `npx tsc --noEmit` clean

#### Review

- Worst-case web flow is now "snap" → "use the photo picker" instead of "dead button", because `expo-image-picker` on web is a `<input type="file">` and needs no runtime permission.
- The classifier and the rest of the app already accept a `null` photo URI, so no downstream changes were needed.
- The Sticker pill on the camera card now reads "RECOMMENDED" on web, which also doubles as a hint to the user that they can proceed without granting.

### Responsive shell for larger screens

Prevented desktop/tablet stretch by constraining the whole app to a centered mobile viewport. This applies once in `App.tsx`, so every route inherits the same max-width behavior.

- [x] Added global shell + centered `maxWidth` app frame in `App.tsx`
- [x] Preserved existing screen internals (no per-screen layout forks)
- [x] Updated docs index + module note for future contributors
- [x] Run `npm run typecheck` after this batch

#### Review

- The fix is intentionally global and low-risk: all existing absolute-positioned UI and tab bars now anchor to a stable app frame on larger displays.
- Mobile behavior is unchanged because devices under `520px` still use full width.

### Backend adapter seam (mock today, Cloudflare tomorrow)

Single seam between the UI and any out-of-process service. Mock implementation resolves today; the Cloudflare Workers impl is a stub behind one flag. Leaderboard / friend graph / suggested feed all read through the seam.

- [x] `src/backend/types.ts` — schemas (`BackendUser`, `LeaderboardEntry`, `FriendNode`, `FeedEvent`, page envelopes, `BackendError`)
- [x] `src/backend/adapter.ts` — `BackendAdapter` interface (`identity / syncProfile / publishCatch / fetchLeaderboard / fetchFriends / fetchFeed / follow / unfollow / ready`)
- [x] `src/backend/mock.ts` — default impl, synthesizes from `LEADERS` + `FRIENDS` + deterministic peer-activity ticker. Identity via `bindMockIdentity`
- [x] `src/backend/cloudflare.ts` — placeholder, throws `BackendError('unavailable')` everywhere
- [x] `src/backend/index.ts` — switchboard with `USE_REMOTE_BACKEND` flag
- [x] `src/backend/hooks.ts` — `useLeaderboard / useFriends / useFeed / useToggleFollow / usePublishCatch / useBackendIdentityBridge` with network gating + offline error state
- [x] `backendUserId` slice in `useAppStore` (lazy UUID v4, persisted, rotated on `wipeAll`, backfilled for legacy profiles)
- [x] `App.tsx` mounts `useBackendIdentityBridge` so the mock sees fresh xp/followed on every adapter call
- [x] `Leaderboard.tsx` reads `useLeaderboard(scope)` (with the prior in-screen synthesis kept as an offline fallback)
- [x] `Friends.tsx` reads `useFriends(scope)` + `useToggleFollow`; suggestion reasons render via the existing `person.why.*` keys
- [x] `Activity.tsx` grows a 4th tab — "Friends" — fed by `useFeed()`, with a dedicated offline empty state
- [x] i18n: `activity.tab.friends` + `activity.kind.friend{Catch,Streak,Badge,RankUp,Follow}*` + `friendCta` + `feedOffline` in en/pl/de/es
- [x] `docs/modules/backend-adapter.md` + `docs/decisions/002-backend-adapter-seam.md` + index update
- [x] `npx tsc --noEmit` clean

#### Review

- The hooks layer is the single chokepoint — screens never `import { backend } from '@/backend'` directly.
- `profile.networkOn` gates every hook, so flipping `USE_REMOTE_BACKEND` true with network off still issues zero requests. Same opt-in posture as crash reporting.
- The mock is good enough for screenshots and dev work without a server; flipping in the Cloudflare adapter is a one-line change in `src/backend/index.ts` (plus actually shipping the Worker — see ADR 002 for the planned wiring).
- `wipeAll` rotates `backendUserId` so a wiped install is indistinguishable from a fresh one to the server.

### Crash reporting (opt-in)

Sentry behind an opt-in toggle. Off by default; gated by `networkOn`. DSN read from `EXPO_PUBLIC_SENTRY_DSN`; missing DSN or missing native SDK degrades to a console fallback.

- [x] `@sentry/react-native` added to `package.json`
- [x] `src/lib/crashReporting.ts` — `initCrashReporting` / `setCrashReportingEnabled` / `captureException` / `captureMessage`, lazy-loaded via `require()` inside try/catch
- [x] `profile.crashReportingOn` (default `false`) in `useAppStore` + `wipeAll` reset + wire backfill for legacy profiles
- [x] `App.tsx` initializes wrapper at mount and reacts to toggle flips
- [x] `Settings.tsx` — 🛟 toggle below location-share, cascades off when `networkOn` flips off
- [x] i18n keys `settings.crashLabel / crashOn / crashOff / crashNeeds` in en/pl/de/es
- [x] `docs/modules/crash-reporting.md` + `docs/decisions/001-crash-reporting-opt-in.md` + index update
- [x] `npx tsc --noEmit` clean

#### Review

- The wrapper is the single chokepoint for crash reporting — never import `@sentry/react-native` outside `src/lib/crashReporting.ts`.
- The toggle reacts to `networkOn`: turning network off clears `crashReportingOn` in the same `setProfile` call, mirroring the leaderboard/locShare cascade.
- For a real build: `pnpm install`, set `EXPO_PUBLIC_SENTRY_DSN`, then run with a dev client (Expo Go won't capture native crashes).

---

## Done

Most-recent batches first. Older work below the "Foundation" heading.

### Tier C — completeness ([commit 3e0c12a](https://github.com/anthropics/critterboard))

- [x] Streak freezes derived from catch history (`computeFreezeState`, ❄ in calendar)
- [x] Recent finds strip on Home — `useRecentBugIds(4)`
- [x] `wipeAll` store action — clears AsyncStorage, resets every slice, lang preserved
- [x] Badges derived from catch data (`useBadges` over `BADGES` static)

### Tier B — real progression ([commit b883cfc](https://github.com/anthropics/critterboard))

- [x] `catchLog` + `activityLog` + `questProgress` slices in store, persisted
- [x] `src/lib/streak.ts` — local-day bucketing, `currentStreak`/`bestStreak`/`calendarGrid`, seed builder
- [x] `src/lib/quests.ts` + `BUGS.traits` + `QUEST_RULES` — catches bump matching counters
- [x] `src/lib/timeAgo.ts` — i18n-aware relative timestamps
- [x] Streak.tsx drops hard-coded `cur=4/best=11/total=142/PATTERN`
- [x] Home week strip + streak pill from real data; days-to-badge computed
- [x] Quests.tsx + `QuestCard` read live progress via `useQuests()`
- [x] Activity.tsx renders real entries with `timeAgo`, three kinds (catch/persona/streak)
- [x] New i18n keys for activity (`kind.*`, `when.*`) in all four packs

### Tier A — derived numbers ([commit 1588c7e](https://github.com/anthropics/critterboard))

- [x] `hasOnboarded` persisted; `onRehydrateStorage` skips returning users past onboarding
- [x] `followed: Set<string>` persisted; Friends screen reads from store
- [x] `src/lib/level.ts` — `xpFromDex` / `levelFromXp` / `rankFromXp` / `formatXp` + selector hooks
- [x] `src/lib/bugOfDay.ts` — day-of-year rotation through the legendary pool
- [x] Home stat tiles (CAUGHT / XP / RANK) derived live
- [x] Quests level + xpCurrent + xpNext + progress bar derived
- [x] `Permissions.finish()` calls `setOnboarded(true)`

### Localization — EN / PL / DE / ES

See [[tasks/archive/2026-05-localization]] for the full plan + review. Highlights:

- [x] Tiny custom i18n module (~150 lines, no new deps)
- [x] All four packs bundled, English is fallback source of truth
- [x] OTA loader dormant by default; `setPackManifestUrl(url)` enables it
- [x] Settings → Language picker is real, persisted
- [x] Data files (BUGS / REGIONS / BADGES / QUESTS / FRIENDS / PERSONAS) stripped of display strings

### MVP scaffolding — real device features

- [x] Real camera (`expo-camera` `CameraView`) + `takePictureAsync`
- [x] Image picker (`expo-image-picker`) wired to the 🖼️ button
- [x] Result.tsx shows captured photo via `Image`
- [x] Real OS permission requests in Permissions.tsx
- [x] Zustand `persist` middleware + AsyncStorage adapter (Set ↔ array)
- [x] Haptics on shutter / catch / persona switch / no-match (`src/lib/haptics.ts`)
- [x] Persona system prompts threaded through `mockRuntime.completeWithPersona`
- [x] iOS Info.plist + Android manifest permission strings in `app.json`

### AI seams (scaffolded, awaiting real models)

- [x] `src/ai/vision.ts` — `VisionClassifier` interface, `mockClassifier` (default) + `nativeClassifier` (throws)
- [x] `src/ai/llm.ts` — `LlmRuntime` interface mirroring `llama.rn`'s streaming API
- [x] `src/ai/index.ts` — single switchboard with `USE_NATIVE_VISION` / `USE_LLAMA_RN` flags
- [x] `src/ai/chat.ts` — back-compat shim over the new seam
- [x] `assets/models/README.md` — exact wiring instructions for the bundle slot
- [x] `src/ai/chatAdapter.ts` — chat adapter seam with AI SDK Gemini cloud POC (`GEMINI_API_KEY`) + mock fallback
- [x] `Chat.tsx` now streams through `chatAdapter`, passing user-state + insects dataset context for grounded replies
- [x] `docs/modules/chat-gemini-poc.md` + roadmap/index updates mark cloud Gemini as temporary proof-of-concept
- [x] Chat history now persists by default in `chatThreads` (Zustand persist, keyed `persona::topic`)
- [x] Chat header includes a current-thread wipe button (trash icon) that clears only active transcript
- [x] Cross-thread conversation memory index (`conversationMemory`) with keyword tagging + retrieval into prompt context
- [x] Brains screen adds "Wipe stored conversations" action to clear transcripts + memory index

### Training pipelines (full scaffolds, runnable when needed)

- [x] `training/local/` — 20-species M2 mini run (`01_setup_and_download` → `04_export`)
- [x] `training/kaggle/insect_classifier_training.ipynb` — full EU run on T4 ×2
- [x] `training/personas/` — five-step LoRA pipeline (seed → curate → train → eval → export GGUF)
- [x] `training/personas/examples/{larva,snail,maywind}.jsonl` — 10 hand-written examples each
- [x] `training/personas/kaggle/persona_lora_training.ipynb` — T4 ×2 LoRA notebook
- [x] [[docs/ml-roadmap]] — three-track master plan, exit criteria per tier

### Foundation

- [x] React Native + TypeScript port of the prototype (20 screens, 54 source files)
- [x] Zustand store consolidating nav stack + dex + persona + profile + toast
- [x] Type-safe routes (`RouteParamMap`, `nav.go(route, params)` is type-checked)
- [x] Shared primitives in `src/components/` (Btn, Sticker, IconBtn, TabBar, dialogs, modals)
- [x] PB design tokens — colors, ink-border + hard-offset shadow recipes
- [x] Custom Router + Screen fade-up wrapper

### Batch 1 — "make the privacy story true" (review)

Shipped in four commits on `main`:

- `414abe5` — 1.1 real data export (`src/lib/export.ts`, `expo-sharing`)
- `d3850f7` — 1.2 per-catch photo persistence (`CatchEvent.photoUri`, Dex tile lookup, Activity thumbnail)
- `7d8cbb9` — 1.3 real scan-cache deletion (`clearScanCache` action, truthful toast)
- 1.4 — completed quests from real timestamps (`questCompletedAt` slice, `useCompletedQuests`, localized date in `CompletedDrawer`)

Every claim Help/Settings makes about "your data lives on your phone, take it with you" is now literally true: export gives you the actual JSON/CSV via the OS share sheet; the clear button deletes the actual files and reflects what was freed; completed quests show real catch history (with the static seed as a fallback). All four i18n packs updated; `npm run typecheck` clean throughout.

---

## Remaining

Each item is a tracer-bullet vertical slice — touches data / store / UI / i18n in one PR. AFK = agent can ship without human review; HITL = needs a design call or external artifact.

### Batch 1 — "make the privacy story true"

Goal: every claim in Help / Settings about local-first data ownership becomes literally true.

- [x] **1.1 — Real data export** *(AFK)*
  - [x] Add `expo-sharing` dep
  - [x] `src/lib/export.ts` builds JSON (dex) and CSV (sightings) blobs from `dex` + `catchLog`
  - [x] Help.tsx export buttons call into it + `Sharing.shareAsync`
  - [x] Toast updates with the actual filename
- [x] **1.2 — Per-catch photo persistence** *(AFK)*
  - [x] Extend `CatchEvent` with optional `photoUri?: string`
  - [x] `useAppStore.catchBug` accepts photo URI, stores it on the event
  - [x] `Scan.tsx` passes the captured/picked URI when calling `catchBug` (routed via Result params)
  - [x] Dex grid swap: tap a caught bug → Result with that URI instead of the default `CameraScene`
  - [x] Activity feed entries render the real thumbnail
- [x] **1.3 — Real scan-cache deletion** *(AFK)*
  - [x] Walk `catchLog` URIs, `FileSystem.deleteAsync` each one
  - [x] Strip the URIs from the events (and activity entries) post-delete
  - [x] Help.tsx "Clear scan cache" toast becomes truthful (`N photos · M MB`)
- [x] **1.4 — Completed quests derived from progress** *(AFK)*
  - [x] Add `questCompletedAt: Record<string, number>` slice
  - [x] `catchBug` records timestamp when a quest first hits 100%
  - [x] `CompletedDrawer` consumes `questCompletedAt` (with localized date) instead of static `COMPLETED_QUESTS`
  - [x] Keep static seed as fallback for empty histories

### Batch 2 — "world feels alive"

Goal: features that hook into real OS APIs we already have permission for.

- [x] **2.1 — Daily streak nudge notification** *(AFK)*
  - [x] `src/lib/notify.ts` schedules a single daily local notification at 18:00 local
  - [x] Scheduling gated on `currentStreak >= 1` and no catch today
  - [x] Notification body uses the active persona's voice (`personas.<id>.streakSass`)
  - [x] Cancel + reschedule on every catchLog/persona/language change (App.tsx effect)
- [x] **2.2 — GPS-tagged catches on Map** *(AFK)*
  - [x] Extend `CatchEvent` with optional `lat?: number; lng?: number`
  - [x] `catchBug` accepts opts; Result.tsx reads position via `expo-location` when `profile.locationShareOn` (2.5s GPS budget, never blocks the catch)
  - [x] Map.tsx renders user's real catches as diamond pins, projected from the newest user catch via a coarse equirectangular formula
- [x] **2.3 — Leaderboard user row reflects real XP** *(AFK)*
  - [x] Compute user's xp via `useXp`
  - [x] Replace static `LEADERS.self.xp = 24612` with the derived value
  - [x] Re-sort the roster by XP desc + renumber ranks; podium pulls from the resorted top 3
- [x] **2.4 — Reverse-geocoded Map header** *(AFK)*
  - [x] `src/lib/geocode.ts` calls `getCurrentPositionAsync` + `reverseGeocodeAsync`
  - [x] Gated on `profile.locationShareOn`; renders `map.locNamePrivate` when off
  - [x] Cache persisted in `mapLocation` store slice, 24h TTL, refreshed on every Map mount + share-toggle change

### Batch 2 — "world feels alive" (review)

Shipped in four commits on `main`:

- `8256bc6` — 2.1 daily streak nudge notification (`src/lib/notify.ts`, persona-voiced body, App.tsx effect)
- `7e998fe` — 2.2 GPS-tagged catches on Map (`CatchEvent.lat/lng`, equirectangular projection, diamond pins)
- `10b100f` — 2.3 leaderboard with real XP (full re-sort + renumber)
- 2.4 — reverse-geocoded Map header (`mapLocation` slice + 24h TTL in `src/lib/geocode.ts`)

The app now reacts to real OS state. The streak nudge speaks in the active persona, real catches drop pins where the user was standing, the leaderboard re-orders itself live, and the Map header reads the actual city/region (or shows a private label when share is off).

### Batch 3 — small polish (one-PR each)

- [x] **3.1 — Facts table for all 12 species** *(AFK)* — `Result.tsx` populated for every bug via 4-fact tiles (habitat/wingspan-or-size/range/diet-or-active). 20 new value keys (`gardens`/`ponds`/`eaves`/per-bug sizes/`tropics`/`europe`/`seAsia`/`insects`/`aphids`/`sap`/`leaves`/`fruit`) added in en/pl/de/es
- [x] **3.2 — Streak calendar date range computed** *(AFK)* — `Intl.DateTimeFormat(lang, {month:'short', day:'numeric'})` over the trailing 35-day window
- [x] **3.3 — "Resets in Xh" computed** *(AFK)* — `Math.ceil((midnight - now) / 3 600 000)` (min 1H); `{h}` placeholder in `quests.daily`
- [x] **3.4 — Onboarding footer reflects network state** *(AFK)* — `onboarding.legalOnline` picked when `profile.networkOn`
- [x] **3.5 — Streak at-risk banner on Home** *(AFK)* — when streak ≥ 1 and `week.today.caught === false`, persona sticker swaps to red bg + `streakSass` line
- [x] **3.6 — Dex completion ribbon** *(AFK)* — purple "Halfway there" at 50 %, gold "Full dex!" at 100 % (purple loses to gold)
- [x] **3.7 — Persona switch animation** *(AFK)* — `Animated` 1 → 1.18 → 1 spring on the active avatar in `PersonaPick`
- [x] **3.8 — Display-name char counter** *(AFK)* — `N/18` next to the section label, turns red at the cap

### Batch 3 — small polish (review)

Shipped in three commits on `main`:

- `9b9a513` — 3.1 facts table for all 12 species (20 new value keys × 4 packs)
- `3a08a88` — 3.2 calendar range + 3.3 reset countdown (`Intl.DateTimeFormat` + ceil-to-midnight math)
- 3.4 – 3.8 — onboarding footer toggle, Home at-risk banner, Dex 50 %/100 % ribbon, persona pulse animation, name char counter (one commit)

Every visible "fake number" or "fake date" from the prototype is now derived. Settings/Help promises about local-only data export and per-catch photos are now demonstrable.

### Batch 4 — HITL or gated

- [x] **4.1 — Quest claim mechanic + XP grant** *(decided: STACK)* — claimed quest reward stacks on top of catch XP via `xpFromClaimedQuests`. New `questClaimedAt` store slice + `claimQuest(id)` action; QuestDialog shows Claim → Claimed states; QuestCard pill swaps to a gold "✨ CLAIM +N" then dims to "✓ CLAIMED" after
- [x] **4.2 — App icon + splash screen** *(AFK)* — butterfly icon + stickerbug splash wired into `app.json` (iOS `icon`, Android `adaptiveIcon.foregroundImage` on `#ffffff`, splash `image` with `resizeMode: cover`). Source assets in `assets/icons/` and `assets/splashes/`
- [ ] **4.3 — Wire real insect classifier** *(HITL — gated)* — flip `USE_NATIVE_VISION` once `assets/models/insect_classifier.{mlpackage,onnx}` exists. See [[docs/ml-roadmap]] § Track 1
- [ ] **4.4 — Wire real Llama runtime** *(HITL — gated)* — flip `USE_LLAMA_RN` once `llama.rn` is added + a GGUF is bundled. See [[docs/ml-roadmap]] § Track 2

---

## Out of scope (deliberately deferred)

These need either a backend or a substantial change and are explicitly **not** on the current roadmap:

### Needs backend
- ~~Real leaderboard / friend graph / suggested feed~~ — Worker shipped in `worker/`. Set `EXPO_PUBLIC_BACKEND_URL` to activate (`USE_REMOTE_BACKEND` auto-flips). Provision D1 + KV + secret per `worker/wrangler.toml`.
- ~~Real activity events from other users~~ — see above; `FeedInbox` Durable Object fans out catch/follow events to follower inboxes server-side.
- Cross-device sync (intentionally not in the design — the app is account-less by promise)

### Needs substantial native / infra work
- Real map tiles via `react-native-maps` + provider key + native config
- ~~Real BugNet / Larva-3B / Regional pack downloads~~ — regional pack system shipped (PR #22): manifest → pack JSON → `.pte` model download chain, `installRegion` / `uninstallRegion` store actions, `useExecutorchClassifier` parameterised hook. Activate by hosting pack files and flipping `USE_NATIVE_VISION = true`.

### Needs richer classifier output
- Real lookalike-distinguished signal for badge b5 — current classifier returns argmax, not "distinguished mimics"
- Real Quest q1 photo-trait detection (currently driven by stored `BUGS.traits`, not by the classifier inferring "this is a pollinator" from the image)

### Localization stretch
- [x] iOS/Android native locale auto-detection — `Intl.DateTimeFormat().resolvedOptions().locale` on first launch (PR #21)
- RTL language support — would need `I18nManager.forceRTL()` + layout review
- Translation lint script — diff pack keys vs English source, warn on missing

## Workflow

1. Pick a task. Move it to `in-progress` (or just leave the box unchecked and start working).
2. Implement the slice end-to-end in one branch.
3. `npm run typecheck` clean before commit.
4. Tick the box in this file *in the same commit* as the implementation.
5. After a batch lands, summarize in a "Review" section here and link the commit hash.

Lessons learned mid-task go in [[tasks/lessons]].

## Fresh-start & honesty pass (2026-10-01, from simulator testing)

Reported: seeded user data on a new install, fake people/leaderboard/credits, packs listed that don't exist, model naming mixed up, location not detected, slow map tiles, hero tag always "Legendary".

**A. Fresh start (no seeded user data)**
- [x] Store starts empty: dex, catchLog, activityLog, quest progress, followed; profile name empty until onboarding asks for it
- [x] Drop seed data: `CAUGHT_IDS`, `buildSeedCatchLog`, `INITIAL_FOLLOWED`, `COMPLETED_QUESTS` seed rows, quest template progress
- [x] Home / Quests / Dex / Streak / Activity render sane empty states
- [x] Map: drop demo `SIGHTINGS`; show only the user's own pins, real count in the header, empty-state card

**B. Fake people and rankings**
- [x] Credits: remove invented team; fix "made by three people" copy in all 4 locales
- [x] Leaderboard / Friends / PersonModal: no synthetic LEADERS or profiles; empty states; mock backend must not invent people

**C. Models and packs naming**
- [x] One user-facing name for the vision model (single source), real id only in licences
- [x] "Species Database" card: decide what it really is (pack data vs model) and fix or remove
- [x] Regions in Settings: only packs present in `packs/manifest.json` are enabled, others greyed out + "coming soon"

**D. Map and home**
- [x] Location: ask permission when sharing is turned on, then detect; clear "why private" state
- [x] Tile loading: first Map open downloads the 17 MB pack with no feedback; now shows progress/errors. Still open: TestFlight builds have no `EXPO_PUBLIC_MAP_PACK_URL`, so need a hosted pack (R2) before the map has tiles
- [x] Home hero: rotate rarity tags as a preview instead of a fixed Legendary

**E. Audit** — other hardcoded demo numbers/copy (e.g. "320 ms", "0.4 mi"), logic and UX issues found on the way

**Verify**: typecheck, vitest, simulator walkthrough on a wiped install.

## Device feedback round (Oct 2026)
- [x] Scan: gallery button (drop pre-permission, `mediaTypes: ['images']`, toast on failure)
- [x] Scan: guide hint card fades after 6 s instead of always showing
- [x] Confidence floor (default 33%, Brains: 20/33/50/70) — below it nothing can reach the Dex
- [x] Species facts: habitat, size/family, range, diet for pack species (tools/facts, docs/modules/species-facts.md) + Wikipedia link
- [x] Result screen: dead ↗ removed
- [x] Dex / Quests / Ranks: whole page scrolls under the floating menus, header as a card
- [x] Level curve 300·(L−1)^1.7 (L2 ≈ three catches)
- [ ] Verify on device: scan gallery on a real phone, layouts, pack v10 sync

## Online data controls (Oct 2026)
- [x] Network-off no longer leaves a visible profile: prompt keep-hidden / delete
- [x] `DELETE /v1/account`, `DELETE /v1/catches/locations`, "Delete my online data" button; wipe deletes online data first
- [x] Location sharing off clears stored coordinates; false "public map" text removed
- [x] Existing-catch upload (opt-in) with progress, retry outbox (`src/backend/sync.ts`), `SyncPanel`
- [x] Server-computed XP from the species table; idempotent catch ids
- [x] Privacy page updated (in-app deletion)
- [ ] Verify the Brains UI + prompts on a device with Network on

## Scan tap-to-snap, licences, model v3 (Oct 2026)
- [x] Scan: a tap on the live preview snaps and searches around the tap at once; shutter and gallery auto search at once (no 5 s mark step)
- [x] Open source libraries: list read from package.json (was stale: Expo 52 versions, ~15 packages missing), plus ExecuTorch / XNNPACK and llama.cpp notices
- [x] Model household-v3: 1,004 species (+ bed bug, fruit fly, green peach aphid, pharaoh ant), fine-tuned from household-v2 on branch `household-v2-results` (82.8% top-1; the 4 new 44.7%)
- [x] Pack eu-ce v13 published: model eu-1k-household-v3 (model v6), 108 new species with names, facts and icons (icons v2)
- [ ] Verify on a phone: tap-to-focus, 1× lens, live guess + auto snap (VisionCamera; the simulator has no camera)

## Now — Spec items 2026-10-09 (2026-10-12)

Plan: [[docs/superpowers/plans/2026-10-12-spec-items]] · spec: [[docs/superpowers/specs/2026-10-09-name-it-yourself-and-training-contributions-design]]

- [x] 0 Worker species list covers all 1,108 pack species (108 earned 0 XP); needs a worker deploy
- [x] 1 Photo lightbox on the species page (pinch, pan, double tap, swipe down)
- [x] 2 Unload from memory / Delete from phone for the chat and species models
- [x] 3 Chat model: Qwen3 1.7B (1.1 GB) instead of Gemma 4 E2B; ADR 008 (weaker on facts in pl/de)
- [x] 4 Check for updates (packs + chat model via packs/manifest.json)
- [x] 5 Name it yourself (self-named catches: Dex/quests/streak, no XP, never uploaded)
- [x] 6 Help train the model (opt-in CC BY sharing; worker R2 + D1; pull script)
- [x] 7 FAQ, privacy page, README, docs
- [x] Deploy the worker (R2 bucket, D1 migration 0001, TRAINING_ADMIN_TOKEN secret), then an app build
- [ ] Phone check: lightbox gestures; Name it yourself; sharing round trip (Qwen3 check dropped: chat moved to Apple Intelligence, below)

## Chat on Apple Intelligence (2026-10-13)

Why: on the iPhone 13 mini Qwen3 1.7B overheated, froze and wrote poor Polish. ADR: [[docs/decisions/009-apple-intelligence-chat]]. Polish: chat hidden (Apple doesn't support it).

- [x] Own Expo module `modules/apple-chat` (Swift, Foundation Models): availability, streamed reply, stop, error codes
- [x] `src/ai/appleChat.ts`: ChatAdapter on Apple's model, `buildPrompt`, `streamApple`, `chatAvailability`; tests
- [x] Removed `llama.rn`, the chat model download/eject/delete, its update entry and manifest entry; old `.gguf` files deleted at start
- [x] Chat gate, Brains status tile; chat buttons hidden where chat can't run (older iPhones, Android, Polish)
- [x] Copy in 4 languages; credits; privacy + support pages (dated 13 Oct); README, architecture, roadmap, handoff, deployment docs
- [x] UI fixes from the 13 mini: padded weekly podium labels, whole photo card opens the lightbox, "Send to friends", Remove from Dex underline
- [x] Simulator check (iPhone 17, Release): old .gguf/.part/chat-model.json deleted at start, pack kept; Chat gate; Brains tile; Polish hides chat (fixed: language was skipped while Apple's model downloads; Polish pill overflowed the tile)
- [x] Replies in EN/DE/ES: checked on the Mac with the module's exact calls (the iOS 27 simulator reports "not ready" on a macOS 26 host). Temperature 0.8 → 0.4 + plain text: German was inventing facts and Spanish looped at 0.8
- [ ] Replies inside the app: needs an iPhone 15 Pro+ (or a macOS 27 host for the simulator)
- [ ] Phone check on the 13 mini: no chat buttons, Brains says chat needs iPhone 15 Pro+, the 1.1 GB file is gone

**Review:** typecheck clean, all tests pass; Swift typechecked against the iOS 27 SDK (Swift 5 and 6 modes). On this Mac `supportsLocale` confirmed en/de/es ✓, pl ✗. Not yet built into an app (disk full).
- [x] Dex entries show whether their photo went to training (asked twice): 🎓 green "Shared for training" / ⏳ yellow "Waiting to share" as a Dex tile corner badge and a band along the bottom of the species-page photo. Top-right corners already hold the XP badge and the rarity pill, so the marker sits at the bottom
- [x] Text links ("Show on map", "Remove from Dex", "Name it yourself", "Read more", "I have a backup") use a drawn underline (`UNDERLINE` in `src/tokens/pb.ts`); iOS clipped `textDecorationLine` on the 13 mini


## Vision training review draft (2026-10-21)

Purpose: assemble the existing training documentation into a technical draft that invites useful model/pipeline reviews and introduces Critterboard. The user confirms cold emails have not been sent; the Android test release is not prepared yet. Document review can proceed independently of app testing.

- [x] Inventory existing article material, model cards, run reports and training code.
- [x] Assemble a sourced Markdown draft with methods, comparable results, limitations and focused reviewer questions.
- [x] Prepare a lightweight review/distribution plan outside the public repository; no publishing or messaging in this task.
- [x] Audit numerical claims and links, update the docs index, and record review results.
- [ ] Follow-up: prepare an Android test release before the planned cold-email app-testing outreach (not part of this drafting task).

**Review (2026-10-22):** Created `docs/articles/vision-pipeline-draft.md` (about 2,100 words) and `docs/articles/vision-training-evidence.md`; replaced the index's missing article links. Reviewed cards, scripts, archived run artifacts and credits manifests. Recomputed the manifest intersection: 6,971 later test records and 4,210 validation records also occur in commercial-v1's training manifest; the draft discloses the warm-start lineage and treats scores as development results. Synthetic table values and direct-result counts match `field.json`. All local Markdown links in the two new files resolve; code fences balance; `git diff --check` passes. No model training, inference, publishing, commits or messages were performed. Review/distribution notes are saved outside the public repository at `/Users/krzysztofradomski/.codex/outputs/critterboard/vision-training-review-plan-2026-10-22.md`.

- [ ] Follow-up: audit actual training-image lineage, reconcile run inventory counts, and update the older model-card evaluation claims accordingly; design an untouched evaluation set before a performance announcement.
- [ ] Follow-up: author reviews the draft, then share the approved document and collect external technical feedback. No reviews have been solicited yet.

## Int8 vision model and test-overlap scores (2026-12-21)

- [x] Dynamic int8 export of `eu-1k-field-v7` (`export.py --int8-dynamic`): 23.8 MB instead of 88.5 MB; same non-delegated operators as fp32
- [x] Scores on the `.pte`: clean test 82.44% / 92.77% (fp32 82.43% / 92.72%); fake shots within 0.2 points. Static int8 rejected (−3.8 points)
- [x] `overlap_eval.py`: scores apart for the 6,969 test photos `commercial-1k-v1` trained on. fp32 on the 17,626 others: 81.65% / 92.31% (was published as 82.4%)
- [x] `field_eval.py synth --exclude-trained`: fake shots from never-trained photos only; fp32 moves at most 1.6 points
- [x] Pack `eu-ce` v17 points at `packs/models/eu-1k-field-v7-256-int8dyn.pte`; `VISION_MODEL.sizeMb` 24, checked against the pinned size by a test
- [x] Model card, training README, roadmap, handoff, website copy and app text updated (pack now about 80 MB with the map)
- [x] Load and classify with the int8 file in the app: Release build on the iPhone 17 simulator, int8 file swapped into Documents; same photo gives the same answer as fp32 (Harmonia axyridis, 76%)
- [ ] Phone check on the 13 mini: load time and scan latency with int8
- [ ] Ask: upload the int8 `.pte` and the corrected card to Hugging Face; deploy the website

## Wider answers when the species isn't sure (2026-12-27)

- [x] `widerAnswer`: adds up all scores by genus, family and order; the narrowest group that reaches the cutoff wins
- [x] Scan passes every score on; the three guesses shown and shared stay the same
- [x] `groupNames.json`: 245 families and 26 orders in 4 languages, with a test over both packs
- [x] "Probably a ground beetle · family Carabidae" on Disambiguate and NoMatch (there instead of the companion's joke)
- [x] Cutoffs from the measurements on fresh photos: 80% automatic, 85% tapped, the same for species and wider groups
- [x] Confirm the measured numbers with the shipped model files (same decision on 99.7% of the photos or more)
- [ ] Phone check: a real scan that ends in a wider answer

## Correct families in the packs (2026-12-27)

- [x] Checked order and family of all 2,065 species against iNaturalist and GBIF's Catalogue of Life; 38 corrected (paper wasps are Vespidae again, 8 species had none)
- [x] Families come from the model's own species list, so a rebuild keeps them; test: a genus has one family, a family one order
- [x] Packs eu-ce v27 and na v7: only facts changed, so an update downloads just the pack file
