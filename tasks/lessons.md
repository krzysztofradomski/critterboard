# Session lessons

Patterns from corrections / refinements to avoid repeating.

## Package name is not necessarily the CLI binary

**Session**: EAS dev-client setup.

I changed scripts to call `eas-cli ...` because the dependency package is named
`eas-cli`. The installed binary is actually `eas`, so `pnpm run build:dev-device`
failed with `sh: eas-cli: command not found`.

**Rules:**
1. Before writing package-script commands for a new CLI dependency, inspect
   `node_modules/<pkg>/package.json` → `bin` or list `node_modules/.bin`.
2. Use the binary name in scripts (`eas ...`), and use `pnpm exec <binary>` in
   docs (`pnpm exec eas ...`).
3. Smoke-test script resolution with `pnpm run <script> -- --help` before
   telling the user to run it.

## EAS summary errors are not specific enough

**Session**: iOS development-client EAS build.

I first fixed the generic "Some pods require a higher minimum deployment target"
message by setting Expo SDK 57's baseline iOS target (`16.4`). The next EAS run
failed the same way because the real blocker was narrower: `react-native-executorch`
declares iOS `17.0` in its podspec.

**Rules:**
1. For EAS native install failures, fetch the full build log before choosing the
   exact config value. The dashboard summary is only a category.
2. If the log says a pod needs a higher deployment target, inspect that pod's
   `.podspec` locally and match the declared `s.platforms` / deployment target.
3. When EAS log URLs download as Brotli data, decode them before searching:
   `zlib.brotliDecompressSync(...)` is enough.

## timm: an arch name existing ≠ pretrained weights existing

**Session**: EfficientNetV2-S fine-tune (`02_train.py`).

The script hardcoded `model_name="efficientnetv2_s"`. `timm.list_models()` lists it, so it
*looks* valid — but `create_model(..., pretrained=True)` raises `RuntimeError: No pretrained
weights exist for efficientnetv2_s`. The downloadable ImageNet weights live under the
TensorFlow-ported name `tf_efficientnetv2_s.*` (`.in1k`, `.in21k`, `.in21k_ft_in1k`).

**Rules:**
1. To check a timm model is *usable pretrained*, filter with `timm.list_models(pat, pretrained=True)`
   — not plain `list_models()`, which includes weightless arch defs.
2. Prefer `.in21k_ft_in1k` tags for fine-grained / look-alike classification — ImageNet-21k
   pretraining transfers noticeably better than plain in1k.
3. Smoke-test model construction (`create_model(pretrained=True)` + one forward pass) **before**
   launching a 30-min training run. Caught this in seconds instead of after a wasted run.

Result once fixed: test top-1 jumped 59% (lite, frozen MobileNetV3) → **77%** (fine-tuned
EfficientNetV2-S), top-3 93%. Backbone fine-tuning is what resolves intra-genus confusions
(e.g. *Apis mellifera* 12% → 75%).

## Verify external IDs before trusting a hardcoded dataset list

**Session**: training the local vision classifier.

`training/local/train_lite.py` (and `insect_data.py`) shipped 20 hardcoded iNaturalist
taxon IDs. **Every single one was stale.** Some returned `422 "Unknown taxon_id"`; worse,
several silently resolved to the *wrong species* (old `48484` labelled "Apis mellifera"
actually pointed at *Harmonia axyridis*), so the "successful" downloads were mislabelled —
a silent data-poisoning bug that training would happily learn from.

**Rules for next time:**
1. When a pipeline depends on external IDs (taxon IDs, API resource IDs, model hub slugs),
   **validate them against the live API before a long run** — don't assume hardcoded values
   are still correct. One cheap `/taxa?q=<name>` lookup per ID would have caught all 20.
2. Treat a partial-success download as a **red flag, not a shrug**. "8 of 20 classes" wasn't
   throttling; it was a sign the inputs were wrong. A direct single-request probe revealed the
   real error body immediately.
3. For a **bijective ID remap**, never use chained find-replace (old→new sets overlap, e.g.
   old `47219`→`51702` while another species moves *to* `47219`). Do a single-pass mapping
   evaluated against the original text.
4. iNaturalist `422` is its generic "bad request / unknown taxon" — not a rate-limit (that's
   `429`). Read the JSON `error` field instead of guessing.

## App Store concerns — explain before assuming

**Session**: localization OTA loader.

Mid-implementation the user asked "perhaps this is too complicated for MVP and will not be accepted into App Store with such an OTA loader?"

I'd built a full OTA pack loader without flagging the policy assumption first. The user reasonably worried about Apple 4.7.

**Rule for next time**: when building anything that touches remote code/content fetching for an iOS app, *up front*:

1. State the App Store policy reading explicitly (4.7 = executable code restricted, content/JSON is fine).
2. Cite the precedent (Duolingo, Slack, news apps all fetch JSON content).
3. Confirm the user actually wants the OTA capability, since the simpler bundle-only solution is half the code.

Don't bury this in implementation — it changes scope decisions.

## Translation packs: array vs nested object trade-off

Used `notes: ["...", "...", "..."]` in pack JSON for region notes. Initially typed `Dict` as `{ [k: string]: string | Dict }` which broke at JSON import.

**Rule**: when designing a recursive `Dict` type for translation packs, allow `string[]` as a leaf. Arrays are useful for ordered lists (notes, canned lines, tip series) where the consumer iterates by count. Resolver walks them via numeric string keys (`Array.isArray(cur) ? cur[Number(p)] : cur[p]`).

## Persona / data refactor sequence

When moving strings out of TS data files into JSON packs, the cleanest order is:

1. Author the en.json source-of-truth pack first.
2. Refactor data files (strip strings, keep IDs + numeric/visual fields).
3. Update consumers to use `t(key)` resolution.
4. Mirror packs into target languages.

Doing #4 before #2/#3 creates duplicate work because the key shapes change as you discover what consumers actually need.

## Quote dataset statistics from a query, not from memory

**Session**: vision v3 licence question.

I told the user "about 91%" of training photos were NonCommercial by adding up
remembered per-licence counts in my head. Recounting from the manifest gave
86.2%. The correction was caught before anything shipped, but the user had
already heard the wrong number.

**Rules:**
1. Any percentage or count that informs a decision (licensing, accuracy, size)
   comes from a command run at the time of writing, e.g. `awk` over the manifest.
2. When correcting a number already given to the user, say so explicitly.

## Translated copy: verify phrases exist, don't calque English

**Session**: critterboard.app landing copy rewrite (2026-10-01).

I "fixed" the Polish copy but still wrote calques like "0% Chmury / 0% Kont /
100% Zabawy" (English "0% Cloud" bent into Polish genitive). The user caught it.

**Rules:**
1. Before shipping any non-English phrase, web-search it in quotes. If native
   sites don't use it, rephrase until they do.
2. Reuse the app's own translations (`assets/i18n/<lang>.json`) for game terms
   (passa/Serie, Zadania, pakiet regionalny) so the site matches the app.
3. When a layout forces English grammar (big "0%" + noun), use a plain
   nominative label rather than inflecting the noun to fit the number.

## Check artifacts, not just source, before calling a claim unbacked

**Session**: critterboard.app landing copy (2026-10-01).

I told the user the "~50–100 MB" model size wasn't backed by anything because
grep over `src/` found no number. The real models sit in `packs/models/*.pte`
(eu-1k-commercial-v1.pte = 88 MB) and the pack config points to them.

**Rule:** before calling a figure unsupported, `ls -l` the relevant files
(models, packs, assets, build outputs). Absence in the code isn't proof.

## Rewrite per language, don't fix translations word by word

**Session**: critterboard.app landing copy, third pass (2026-10-01).

Twice I patched individual Polish words while keeping the English structure
("0% + noun" stat cards, "Find/Snap/Collect" rhythm). The user rejected both:
the layout itself forced unnatural grammar in every language except English.

**Rules:**
1. If a layout trick (big "0%" over a noun, puns, rhyme) only works in English,
   change the layout so each language can use a natural phrase.
2. Write each language's headline as a native copywriter would, using that
   language's own idioms ("wciąga", "engancha", "macht süchtig"), not a translation of
   the English line. Natural, not try-hard: the user dropped "na gimbala – albo z rąsi"
   as cringy (2026-12-19). No youth slang or forced rhymes in headlines.
3. Show the user non-English copy before deploying. They are the native speaker.

## Website legal/support pages are generated: edit the generator, not the HTML

**Session**: exact locations + shared sightings (2026-10-03).

I edited `website/public/privacy/**` and `support/**` directly, twice. They are generated by
`tools/website/gen_site.py` (support) from `tools/website/legal_content.py` (privacy, terms) and the
app's i18n packs, so the next regeneration would have silently restored the old "blurred ~500 m"
wording. Caught only when reading `docs/deployment.md` before deploying.

**Rules:**
1. Before editing anything under `website/public/` other than `index.html`, check
   `docs/deployment.md` → the pages listed there are generated.
2. Change `tools/website/*.py`, run `python3 tools/website/gen_site.py`, and commit sources and
   output together.
3. Before any website deploy, regenerate and confirm `git status website/` is clean: output in
   sync with sources.

## Writing about the project: tell what happened, not a pitch

**Session**: vision pipeline article draft (2026-10-11).

The first draft read as AI slop. It sold licensing, "commercially shippable" and a
deleted-model accuracy comparison that didn't matter, and it implied users ("people use
it in gardens") when the app has none yet. It also leaned on aphorisms, bold and
"staff signal" framing.

**Rules:**
1. Write what actually happened, including the unflattering context (no users yet,
   summer window missed, spring target). That context often explains the technical
   choices (no bugs in October → fake phone shots).
2. Never claim users, usage or impact the project doesn't have.
3. Cut anything the reader doesn't need for the story, even if it's true and impressive
   (licensing, comparisons across different setups).
4. Plain first-person prose: no punchline after each paragraph, no "X, not Y" reveals,
   bold only where it helps scanning, no meta-commentary on what the reader should infer.

## Writing about the author's work: position them as the lead

**Session**: vision pipeline article, "How it was built" paragraph (2026-10-11).

I wrote "the agents wrote most of the code … my part was deciding what counted as
working". It reads as the author downplaying their own role, in an article meant to
support a staff-level job search.

**Rules:**
1. The author leads; agents are the team or the tools. Describe what the author
   decided, specified, reviewed and shipped.
2. Never volunteer a split of credit that diminishes the author. If agent use is
   mentioned, frame it as how they led the work.
3. Before writing anything about the author's role, ask what framing they want if it
   isn't already clear.
4. Never call the author's statements "your claim" or hand evidence-gathering back to
   them. If a point needs an example, find it in git history or docs and add it.

## Never `git commit -a` when the tree holds someone else's edits

**Session**: spec items (2026-10-11 to 13).

One `git commit -qam` swept another session's uncommitted outreach notes (index rows, todo sections) into a spec commit, and they were pushed to the public repo. They held no personal data, but they were meant to stay out of the repo.

**Rules:**
1. Before any commit, check `git status --short` for files I didn't change in this task.
2. Stage named files only (`git add <paths>`); never `-a` or `add .` while others' edits are present.
3. Outreach material (names, contact details, draft messages) never goes into this repo: it is public.


## Outreach needs discovery context and shared purpose

**Session:** Naturalist outreach copy correction (2026-10-13).

The first drafts named specialties but often omitted how each person was found. The user found this creepy.

**Rules:**
1. Name the actual discovery source in every first message and connect the relevant detail to a shared purpose.
2. Do not claim prior familiarity, following, or shared credentials.
3. Make TestFlight an explicit optional invitation, not just an app-status statement.
4. Review how the message feels to receive, as well as its brevity.

## Write every UI request into tasks/todo.md the moment it's made

**Session:** Apple Intelligence chat + simulator checks (2026-10-13).

The user had already asked for a "shared for training" marker on Dex entries. It was never written down, so it was lost between sessions, and they had to ask again.

**Rules:**
1. When the user asks for a change, even in passing or mid-task, add an unchecked item to `tasks/todo.md` before continuing.
2. Before closing a session, check that every request made in it is either done or listed as open.


## Explain developer-only terms to ordinary readers

**Session:** Email terminology correction (2026-10-13).

The invitation assumed recipients knew TestFlight, and repeated its name without explaining the experience.

**Rules:**
1. Explain unfamiliar developer services at first mention in plain language; do not assume the audience has built an app.
2. Mention the term once where possible, state the relevant device and describe what happens next.
3. Audit the whole message for unexplained jargon and repeated product names before handing it back.

## Prefer audience-friendly category words

**Session:** TestFlight wording correction (2026-10-13).

The phrase “app for testing apps” was repetitive. The user prefers “tool for testing apps.”

**Rule:** Describe unfamiliar services with a simple category word that explains their purpose without repeating the surrounding noun; preserve the user’s chosen wording consistently across languages and saved drafts.

## Separate technical review from app-testing outreach

**Session:** Vision training review draft (2026-10-21).

The user clarified that cold emails have not been sent because an Android test release is not ready.

**Rules:**
1. Treat drafted outreach and sent outreach as separate states; never infer sending from the existence of drafts.
2. A technical document can invite model/pipeline feedback before an installable Android build exists. Keep its call to action focused on review; defer app-testing invitations until the release is ready.


## Visual search must carry the selected photo

**Session:** Dex visual search (2026-11-15).

The initial implementation opened a provider home page and required saving then uploading the photo. The user clarified that tapping the visual-search CTA should send the selected photo automatically.

**Rules:**
1. A visual-search action on a stored photo must carry that photo into the search, without a manual export/import round trip.
2. Verify an actual upload-to-results flow before treating a provider link as a completed integration.
3. Explain photo transmission clearly next to the CTA; the deliberate tap initiates the upload.
4. Absence of a public API does not prove manual upload is required. Inspect first-party browser upload code and test the actual provider flow before settling on that limitation.


## Verify native photo uploads before a TestFlight release

**Session:** Google Lens failure on build 26 (2026-11-15).

Google search passed a browser test and tests that mocked native transport, but failed on the user's iPhone before opening results.

**Rules:**
1. Exercise the actual native photo preparation, multipart encoding and redirect response before calling a mobile upload integration verified.
2. A browser form or curl success does not validate an Expo/native networking path.
3. Keep transport regression tests representative of the real SDK boundary; do not mock away the part most likely to differ by platform.
