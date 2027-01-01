# Deployment — TestFlight & Google Play

#deployment #release

How Critterboard ships to **iOS TestFlight** and **Google Play internal testing** via [EAS](https://docs.expo.dev/eas/) (Expo Application Services). Managed workflow — no `ios/` or `android/` folders are committed; EAS prebuilds in the cloud.

## Many photos, seen again, near you — 2 January 2027

- App version **1.8.0**, iOS build **33**; source commit `ea80855b5938f3a31ccdaf97adaef592c34509fe` on `main`. Many library photos at once, species seen again, "Near you this month", a Bug of the Day in season ([[modules/catches]]), report and block ([[modules/backend-adapter]]), and packs from `packs.critterboard.app`.
- [EAS build](https://expo.dev/accounts/stronginarm/projects/critterboard/builds/76c1a461-2209-46b1-b7d9-5fc18bcc1892) and [submission](https://expo.dev/accounts/stronginarm/projects/critterboard/submissions/65665f38-10c0-4121-b90a-2f94aeb577c5) finished without errors. Apple has processed it: internal testing is on, and no external beta review was requested.
- **Database** first: `0002_reports_and_blocks.sql` adds three tables and changes none. Users and catches counted the same before and after. Restore point from just before: bookmark `0000673c-00000000-00005153-3141dc37dca1346d094ae7f9b3cabe54` (D1 Time Travel; it expires after 7 or 30 days, depending on the plan).
- **Worker** next: version `ae6d7b85-ec10-4dab-a53b-f2bc704c0c14`, all traffic. Before it: typecheck and the local smoke test. After it: requests without a login get a 401, and the next scheduled run finished without errors. Reporting and blocking were not tried live, since that needs two accounts. Rollback: `7f8b1dbd-3e90-45b3-b5d9-088e510433a3`, which ignores the new tables.
- **Website**: version `46718df7-fd9a-4a0c-a871-3393f48522e3`, with the new privacy page. All 42 files changed since 1.7.0 matched the committed ones. Rollback: `385ce2a2-7529-4bef-ba8e-661d5c525804`.
- Before the build: CI green on this commit, all 1,771 app tests passed. **Not run in the simulator**: the Mac had 12 GB free, and a clean build needs about 11. Home, Dex and the species card were checked in the web preview.
- Still to do: a phone check. Above all: install a pack (the new download address), add several photos at once, scan a species twice, share a photo, report and block. Build 32 (1.7.0) is the rollback candidate.

## `nh-3k-v1` TestFlight release — 31 December 2026

- App version **1.7.0**, iOS build **32**; source commit `ac1cc47687ddf0d48fbf499c2e8f5646fbd90c38` on `main`. The `nh-3k-v1` model (3,477 species and groups) for both packs, places in 2.5° squares, a closer look when a scan is unsure, and a clearer text about the match threshold ([[ml-roadmap]]).
- [EAS build](https://expo.dev/accounts/stronginarm/projects/critterboard/builds/4d59b393-1277-4e6a-b28f-f3c34fadaed1) and [submission](https://expo.dev/accounts/stronginarm/projects/critterboard/submissions/defdfa53-649a-4d47-9a32-75e0b4e1fa02) finished without errors. Apple's processing state was not checked from here.
- The new packs are in `packs/v2/` (`eu-ce` v31, `na` v11). Apps before 1.7 keep reading `packs/manifest.json`, which did not change. After the push, every file the packs name was downloaded from GitHub and matched its pinned size and MD5. Since 2 January 2027 the packs name `packs.critterboard.app` instead (same files, same versions).
- Before the build: CI green on this commit; all 1,598 app tests passed. In the simulator, the app replaced last week's pack with v31, and the icons, pack sizes and threshold text were right.
- The worker followed the same day (its species list grew): version `7f8b1dbd-3e90-45b3-b5d9-088e510433a3`, all traffic. Before it: typecheck, 48 worker tests and the local smoke test. After it: requests without a login get a 401. XP for a new species was not tried live, since that needs an account. Rollback: `a09d9ff2-1622-4d89-b472-fcdd3f09e532`.
- The website followed too (new counts, sizes, accuracy, how location is used, Brains screenshots): version `c7ecaf9c-fc5f-4456-86c9-8571f9894a4c`. All 42 changed files on `critterboard.app` matched the committed ones. Rollback: `a5a4b78f-e8a2-42df-afa9-e1ae1788d5ee`.
- `nh-3k-v1` is on Hugging Face, on a page of its own: [critterboard-northern-hemisphere-3k](https://huggingface.co/radomski-dev/critterboard-northern-hemisphere-3k). All 13 files matched the local ones, and the page's example code ran without a login. The page of `nh-2k-v1` was not changed.
- The website links it since version `385ce2a2-7529-4bef-ba8e-661d5c525804`. The training guide still tells the story of `nh-2k-v1`, on purpose.
- Still to do: a phone check (load the model, time a scan: at most 2 s, about 50 real photos). Build 31 (1.6.0) is the rollback candidate.

## Northern Hemisphere model TestFlight release — 27 December 2026

- App version **1.6.0**, iOS build **31**; source commit `3d1d559adf27ee080812f368cfde7184b266ff91` on `main`. The `nh-2k-v1` model, the North America pack, stricter cutoffs for naming a species (80% automatic, 85% after a tap) and wider answers when the species isn't sure ([[ml-roadmap]]).
- [EAS build](https://expo.dev/accounts/stronginarm/projects/critterboard/builds/f548b0ab-92c0-4fea-aabc-a78ac1030448) and [submission](https://expo.dev/accounts/stronginarm/projects/critterboard/submissions/d6b6de96-e680-4d21-a483-5a228a06be49) finished without errors. Apple's processing state was not checked from here.
- Build 30 (commit `92d9fbd`) was built but never submitted: it lacks the stricter cutoffs and wider answers.
- Before the build: CI green on this commit (lint, typecheck, unit tests).
- Still to do: a phone check of this build, above all loading the model and a scan. Build 29 (1.5.0) remains the rollback candidate.

## Expo SDK 59 TestFlight release — 22 December 2026

- App version **1.5.0**, iOS build **29**; source commit `362e79fa4cc46844d2f77d7bf9d820f63ed7e827` on `main`. Expo SDK 59, React Native 0.89, the int8 vision model and confidence-weighted auto search ([[ml-roadmap]]).
- [EAS build](https://expo.dev/accounts/stronginarm/projects/critterboard/builds/410451d5-027d-4f12-91ea-795cf9aee6af) finished successfully; the [submission](https://expo.dev/accounts/stronginarm/projects/critterboard/submissions/ff3f5c5f-f7a7-4d2b-a5b0-01cb841d0516) finished without errors. Apple's processing state was not checked from here (no App Store Connect key on this machine).
- Build 28 (commit `4b55a6d`) failed in `Build ExpoModulesJSI xcframework`: expo-modules-jsi 59.0.1 can't be archived on Xcode 27. Expo's fix (expo/expo#55584, in 59.0.3) is applied as `patches/expo-modules-jsi@59.0.1.patch` because 59.0.3 is younger than the 7-day install rule. Drop the patch when upgrading.
- Before the build: lint clean, typecheck clean, 1,038 of 1,039 unit tests (the known Google Lens upload test fails). Release simulator build checked by hand: Home, Scan, Chat, Dex, the lightbox, and a gallery scan straight to Result.
- Still to do: a phone check of this build, and the App Store privacy answers for the Maywind opt-in before external review.
- `runtimeVersion` follows the app version, so 1.4.0 builds don't get this JS. No save schema, model pack or backend migration. Internal build 26 (1.4.0) remains the rollback candidate.

## Visual search TestFlight release — 15 November 2026

- App version **1.4.0**, iOS build **26**; source commit `03554511de063671a02598e3280f680073fb8bb5` on `main`.
- [EAS build](https://expo.dev/accounts/stronginarm/projects/critterboard/builds/eeab3a73-9d16-4729-9473-19d4deeaf234) finished successfully; [submission](https://expo.dev/accounts/stronginarm/projects/critterboard/submissions/912cf75c-6ba5-43a7-a902-3a90a51afe89) was accepted by Apple.
- Verified in App Store Connect: processing **VALID**, internal state **IN_BETA_TESTING**, not expired. External state **READY_FOR_BETA_SUBMISSION**; no external beta review or public App Store release was requested.
- Typecheck and all 529 tests passed. Native iOS/Android bundles exported; browser uploads to Google Lens and Bing returned photo-search results. Test each native CTA on a real phone using this build.
- The matching privacy pages (English, Polish, German and Spanish) were published to `critterboard.app`; homepage and all four privacy pages matched committed content when fetched. Website deployment version: `628a0ac2-a68f-4f9b-83ac-cbf24dc4f9e0`.
- No save schema, model pack or backend migration. Previous internal TestFlight build 25 remains the rollback candidate.

## TL;DR

`eas-cli` is pinned as a dev dependency, so after `pnpm install` you don't
need a global install — call it with `pnpm exec eas`. (Install globally
with `npm install -g eas-cli` if you'd rather type `eas` directly.)

`eas-cli` is patched to work with `tar` 8 (`patches/eas-cli@28.3.1.patch`). When
you update `eas-cli`, make the patch again with `pnpm patch eas-cli`, or delete it
and the `tar` override if the new version already uses `tar` 8.

```bash
# one-time
pnpm install
pnpm exec eas login
pnpm exec eas init          # creates the EAS project, writes extra.eas.projectId into app.json

# build
pnpm run build:dev-ios      # development client for a physical iPhone
pnpm run build:dev-android  # development client APK for Android
pnpm run build:ios          # production .ipa  -> TestFlight
pnpm run build:android      # production .aab  -> Play internal track

# upload to the stores
pnpm run submit:ios
pnpm run submit:android
```

> `eas: command not found` means `eas-cli` isn't on your PATH. Either run
> `pnpm install` (then use the `pnpm run build:*` / `pnpm exec eas` forms above)
> or install it globally with `npm install -g eas-cli`.

## Local builds with Xcode (no EAS)

On a Mac with Xcode you don't need EAS for day-to-day work. `expo run:ios`
generates `ios/` (git-ignored), builds with Xcode, installs the app and starts Metro:

```bash
pnpm install
pnpm ios:sim        # build + run on the iOS Simulator
pnpm ios:device     # build + run on a USB-connected iPhone (pick it from the list)
pnpm android:device # same for an Android phone / emulator
```

- **Signing on a phone:** Xcode signs with your Apple ID. A free "Personal Team"
  works for your own iPhone (apps expire after 7 days), but it can't grant the
  Push Notifications capability that `expo-notifications` adds. Either use a paid
  team, or remove that capability under Signing & Capabilities in Xcode for local
  builds. The app only schedules local notifications.
- **First run on the phone:** enable Settings → Privacy & Security → Developer
  Mode, and trust the developer profile under Settings → General → VPN & Device
  Management.
- **Env vars:** `EXPO_PUBLIC_*` values come from your local `.env`.
- **Simulator limits:** no camera (use the photo picker to test scanning). The
  on-device vision and LLM libraries may be slow or unsupported there; test
  those on a phone.
- Re-run the command after changing `app.json`, plugins or native dependencies.
  JS-only changes just hot-reload.

## Local device development

Critterboard targets Expo SDK 59. Use a **development client** for iPhone testing:

```bash
pnpm run build:dev-device
pnpm run start:dev
```

For an iPhone, prefer the explicit command:

```bash
pnpm run build:dev-ios
pnpm run start:dev
```

Install the generated dev-client build on an iOS 17+ phone, then scan the QR
code from that app. The App Store Expo Go binary is not the target for this
project. Expo Go is a fixed native app and can only open projects for the SDK
version bundled inside that installed Expo Go build; on iPhone, older or
alternate Expo Go binaries cannot be side-loaded. If Expo Go shows "Project is
incompatible with this version of Expo Go", keep SDK 59 and use the dev client
above.

`pnpm run start:go` is kept as an explicit escape hatch for quick web/plain
Expo Go experiments, but it is not the supported physical-device path for this
app.

The dev client registers the `critterboard://` URL scheme. If the terminal QR
code says "no usable data" from the iOS Camera app, first open the installed
Critterboard dev client and use its built-in launcher/QR scanner, or tap the
development server link from Safari. Rebuild the dev client after changing the
scheme because iOS URL schemes are native config.

The iOS deployment target is pinned through `expo-build-properties`:

```json
["expo-build-properties", { "ios": { "deploymentTarget": "17.0" } }]
```

Expo SDK 59 targets iOS 16.4+, but `react-native-executorch` declares
`s.platforms = { :ios => '17.0' }` in its podspec. EAS prebuild must therefore
generate a Podfile at iOS 17.0 or CocoaPods rejects the native dependency set.

`react-native-reanimated@4.8.x` also requires `react-native-worklets@0.14.x` as
a direct dependency for dev-client/runtime builds. `@expo/dom-webview@59.0.0`
is pinned to satisfy Expo 59's log-box peer graph; `expo-modules-core` should
stay transitive through Expo modules rather than being listed directly.

Chat is our own local Expo module, `modules/apple-chat` (Apple's Foundation
Models, iOS 26+). Autolinking picks it up from `modules/`; it needs an Xcode
with the iOS 26 SDK or newer (EAS `image: latest`). There is no chat dependency
to install.

## Build profiles (`eas.json`)

| Profile | Distribution | iOS | Android | Use |
|---|---|---|---|---|
| `development` | internal | simulator + dev client | `.apk` | day-to-day simulator dev client |
| `development-device` | internal | physical-device dev client | `.apk` | local testing on a real phone |
| `preview` | internal | device build, ad-hoc | `.apk` | share a testable build over a link |
| `production` | store | App Store / TestFlight | `.aab` (app bundle) | what gets submitted |

`appVersionSource` is `remote` and `production` sets `autoIncrement: true`, so EAS owns the iOS **build number** and Android **versionCode** and bumps them every production build. The human-facing marketing version stays in `app.json` → `expo.version` (currently `1.8.0`) — bump it there for each release. It must change whenever native code does (an SDK upgrade, a new native module): `runtimeVersion` follows the app version, so an over-the-air update only reaches builds of the same version.

Each profile has a matching `channel` for EAS Update OTA delivery if/when that gets wired up.

## One-time setup

1. **Expo account + project** — `pnpm exec eas login`, then `pnpm exec eas init`. This writes `extra.eas.projectId` into `app.json`. Commit that change. (It is intentionally absent until you run this — a placeholder UUID would break builds.)
2. **App identifiers** — already set in `app.json`:
   - iOS `bundleIdentifier`: `app.critterboard.ios`
   - Android `package`: `app.critterboard.android`
3. **Apple credentials** — let EAS manage signing (recommended). On the first `pnpm run build:ios` it walks you through generating the distribution certificate and provisioning profile. You need an Apple Developer Program membership ($99/yr) and must create the app record in [App Store Connect](https://appstoreconnect.apple.com).
4. **Physical iOS devices** — internal/ad-hoc dev builds must include the phone's UDID in the provisioning profile. If iOS installs the app but refuses to open it with an integrity warning, register the device with `pnpm exec eas device:create`, then rebuild the `development-device` profile with a fresh profile.
5. **Android credentials** — EAS generates and stores the upload keystore on first Android build. Create the app in the [Play Console](https://play.google.com/console) ($25 one-time).

## Submitting

Fill in the placeholders in `eas.json` → `submit.production` before running the `npm run submit:*` scripts:

**iOS**
- `appleId` — your Apple account email
- `ascAppId` — the App Store Connect app's numeric Apple ID (App Store Connect → App → App Information)
- `appleTeamId` — your 10-char Apple Developer Team ID

**Android**
- `serviceAccountKeyPath` — `./google-service-account.json`, a Play Console service-account key with the *Service Account User* role. **Git-ignored — never commit it.**
- `track` — `internal` (internal testing). Promote to `alpha` / `beta` / `production` later in the Play Console.

After `pnpm run submit:ios`, the build appears in TestFlight once Apple finishes processing (a few minutes to an hour). Add it to an internal or external test group from App Store Connect. For Android, the build lands on the **internal testing** track in the Play Console.

## Region packs (packs.critterboard.app)

The app downloads packs, models, maps and icons from `packs.critterboard.app`, a Cloudflare R2 bucket (`critterboard-packs`) that mirrors `packs/`. GitHub limits how many raw downloads one address may make, R2 does not.

After a pack change, with the files and their new pins committed ([[decisions/007-download-integrity]]):

```bash
pnpm run packs:upload
```

- It uploads only what changed: files first, then the packs, then the manifest, so a phone never sees a pack before its files are there. It compares MD5 sums after each upload.
- A model, map or atlas with new contents needs a **new file name**. Phones with the old pack check the old file against its pin, so the script refuses to replace one.
- Pack JSON is cached for 5 minutes, files for a year.
- App 1.7.0 reads `packs/v2/manifest.json` from GitHub, and older apps `packs/manifest.json`. So push pack changes too, and keep the repo public until nobody has those.

## Secrets & env

Runtime config uses `EXPO_PUBLIC_*` vars (see [`.env.example`](../.env.example)). For cloud builds these are **not** read from your local `.env` — set them as EAS environment variables so the build can see them (`eas secret:*` is deprecated):

```bash
pnpm exec eas env:create --name EXPO_PUBLIC_BACKEND_URL --value "..." --environment production --visibility plaintext
pnpm exec eas env:create --name EXPO_PUBLIC_MAYWIND_KEY --value "..." --environment production --visibility plaintext
```

Repeat with `--environment preview` / `development` for the other profiles. `EXPO_PUBLIC_*` values end up in the app bundle, so never put real secrets in them.

Or add a non-secret `env` block per profile in `eas.json`. Keep real keys out of git either way.

## Order of a release that changes the server

1. The database: `cd worker`, then `npx wrangler d1 execute critterboard --remote --file=migrations/<file>.sql`.
2. The worker, which reads the new tables.
3. The app, which calls the new worker.

## Checklist before a store build

- [ ] `pnpm exec eas init` has run and `extra.eas.projectId` is committed
- [ ] `expo.version` bumped in `app.json` for the release
- [ ] App records created in App Store Connect and Play Console
- [ ] `submit.production` placeholders filled in `eas.json`
- [ ] `google-service-account.json` present locally (Android), git-ignored
- [ ] EAS env vars (`eas env:create`) set for any `EXPO_PUBLIC_*` the app needs at runtime
- [ ] `pnpm run check` is green

## Landing page (critterboard.app)

`website/public/index.html` is a single self-contained page. The Cloudflare
Worker `critterboard-site` (`website/wrangler.jsonc`) serves it as a static
asset on the `critterboard.app` custom domain. No build step.

The support, privacy and terms pages (`/support/`, `/privacy/`, `/terms/`, each with `/pl/`, `/de/`, `/es/` variants) are generated, not hand-edited: edit `tools/website/gen_site.py` (support) or `tools/website/legal_content.py` (privacy, terms) and run `python3 tools/website/gen_site.py`. The generated pages reuse the landing page's own header, footer and base CSS (read from `website/public/index.html` at generation time), so change those there and regenerate. Support's photo tips, FAQ and contact text are read from `assets/i18n/*.json`, so the site matches the app. The app's ↗ button on the Help screen opens `/support/` in the UI language, and `_redirects` sends the old `/help` URLs there. Keep the privacy copy true to the code (what the worker stores, what the app sends) whenever either changes.

`website/worker.ts` only redirects `http://` and `www.` to `https://critterboard.app`; on the live site `www.` is handled by a separate worker, `www-redirect-critterboard`, so `wrangler.jsonc` lists only the apex domain. Everything else is a static file, and unknown URLs get `404.html` (generated). Images skip the Worker. `wrangler dev` pretends to be critterboard.app and so redirects every request: run it with `--host example.test`, or use the `site` entry in `.claude/launch.json`.

There is no email sign-up: the page states the launch window (first quarter of 2027) in the hero, footer, meta descriptions and `llms.txt`. Change all of them together when it moves.
`src/__tests__/unit/website.test.ts` checks the hero line in all four languages, the redirects, and titles, descriptions, headings and photo-privacy wording on every page.

**Search landing pages** are generated too, one entry per slug with four languages. The generator turns each into `/<slug>/{,pl/,de/,es/}` with FAQ structured data, adds it to the sitemap and lists it on the `/guides/` hub, which the footer links to.

- `landing_pages.py`: copy for most pages. `landing_content.py`: the offline page.
- `landing_species.py`: species names in four languages, the 25 common bugs, and the picks for each month. The generator fails if a month pick is out of season in `tools/facts/season.json`.
- `species_photos.json`: photo ID, author and licence for every file in `website/public/img/species/`. Photos come from iNaturalist and must be CC0 or CC BY; the generator refuses other licences and prints the credit under each photo.
- The "25 most common" list is an editorial choice, and the page says so. GBIF record counts are skewed by butterfly monitoring schemes.
- The launch date on landing pages lives in `LAUNCH_FAQ` in `gen_site.py`.
- `og_images.py`: link-preview images for the insect pages, with photo credits printed in the image. Other pages use `og.jpg`.
- `lastmod.json`: generated. Holds each page's content hash and dates, which feed the sitemap's `lastmod` and the Article data. Commit it with the pages.
- To add a page, add the slug to `LANDING` in the test and a line to `llms.txt`.

```bash
cd website && npx wrangler deploy        # deploy
npx wrangler dev --host example.test     # local
```

Cloudflare manages the apex DNS record for the custom domain; don't add A/CNAME
records for `critterboard.app` by hand, or the next deploy fails with
"already has externally managed DNS records".

### SEO, preview cards and crawler files

#seo

- **Head tags.** The landing page has canonical, Open Graph and Twitter tags and JSON-LD (`WebSite` + `MobileApplication`) in its `<head>`. The EN `title` and `meta_desc` also live in the page's `I18N` table: change both, or the JS overwrites the static tag. The generator fails if the EN body text in the markup and in `I18N` differ. `gen_site.py` emits the same set (with `hreflang` + `x-default`) for every generated page.
- **Preview card.** `og.jpg` (1200x630, kept under 300 KB so WhatsApp shows it) is rendered from `tools/website/og_card.html`. The re-render command is in that file's header comment.
- **Icons.** `favicon.ico`, `favicon-96.png` and `apple-touch-icon.png` are resized from `assets/icons/icon-butterfly_1024x1024.png`, the app icon.
- **Localized landing pages.** `/pl/`, `/de/` and `/es/` are generated by `gen_site.py` (`render_landing`) from `index.html` with that language's `I18N` strings baked in, so crawlers see the copy without running JS. Never hand-edit them: change `index.html` and regenerate. They carry `data-fixed-lang`, so the JS keeps their language. Only `/` picks a language from the stored choice or the browser. The language menu is plain links, which both navigate and give crawlers a path to every variant. `render_landing` asserts on every substitution, so markup changes in `index.html` that it can't map fail the generator instead of shipping English copy.
- **`sitemap.xml`** is written by `gen_site.py`: every page in four languages, each with its `hreflang` alternates and `x-default`.
- **`robots.txt`** allows everything and points at the sitemap. Cloudflare's managed robots.txt prepends its content-signal preamble to it on the live site.
- **`llms.txt`** is a hand-written summary for AI assistants ([llmstxt.org](https://llmstxt.org)). Keep its facts (pack sizes, platforms, opt-in features) in step with the landing page and the privacy copy.

### Landing page screenshots

`website/public/img/screens/<lang>-<home|map|quests|brains>.webp` (4 screens x 4 languages) are real simulator captures. Retake them from a **Release** build (no Expo dev button): `npx expo run:ios --configuration Release --no-bundler`, set the status bar with `xcrun simctl status_bar <udid> override --time 9:41 --batteryState charged --batteryLevel 100`, capture with `xcrun simctl io <udid> screenshot`, then `cwebp -q 80 -resize 540 0`. The landing page swaps them with the language switcher (`data-shot` attributes).
