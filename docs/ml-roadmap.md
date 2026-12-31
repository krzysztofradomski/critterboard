# On-Device ML Roadmap

This is the master plan for swapping the mock AI seams in `src/ai/` with real on-device models.

It has **three tracks**, executed in order:

1. **MVP** — 20-species classifier + mocked LLM, end-to-end on a real iPhone.
2. **Full training** — the 200/1000-species Kaggle pipeline + real on-device chat (now Apple Intelligence, see [[decisions/009-apple-intelligence-chat]]).
3. **Out-of-scope placeholders** — social, online sync, real map tiles, localization. Stubbed for now, deferred until the ML core ships.

Every step here maps to either a file in `training/` (Python) or a file in `src/ai/` (TypeScript). Nothing speculative — only work that produces a runnable artifact.

---

## Track 1 — MVP (week 1)

> **Goal:** A user can point the camera at a ladybird, hit shutter, and `Result` shows "Seven-spot Ladybird · 94%". No cloud. Same prototype visuals.

### 1.1  Train the 20-species classifier ⟶ `training/local/`

| Step | Script | Output | Time |
|------|--------|--------|------|
| Download mini dataset | [`01_setup_and_download.py`](../training/local/01_setup_and_download.py) | `data/images/<taxon_id>/*.jpg` | ~20 min |
| Fine-tune EfficientNetV2-S | [`02_train.py`](../training/local/02_train.py) | `checkpoints/best_model.pth` | ~35 min on M2 |
| Sanity-check inference | [`03_inference_test.py --demo`](../training/local/03_inference_test.py) | console top-3 | seconds |
| Export for mobile | [`04_export.py`](../training/local/04_export.py) | `exported/insect_classifier.{onnx,mlpackage}` | ~30 s |

The training scripts already include the 20 Central-European species hard-coded in `TARGET_SPECIES`. Five of them (`mona`, `lhoc`, `hcat`, `mant`, `lady`) overlap with the `BUGS` array in [`src/data/bugs.ts`](../src/data/bugs.ts), so existing screens light up with no UI changes.

### 1.2  Wire the classifier seam ⟶ `src/ai/vision.ts` *(scaffolded)*

The seam takes a frame and returns ranked candidates:

```ts
type Candidate = { bugId: string; confidence: number };
classify(frame: Frame): Promise<Candidate[]>;     // top-3, descending
```

Two implementations live behind that seam:

- **`mockClassifier`** *(default today)* — reads `route.params.hint` for back-compat with the prototype. Lets the rest of the app evolve without blocking on the ML pipeline.
- **`coreMLClassifier`** / **`onnxClassifier`** *(production)* — calls into a thin native module that wraps `Vision` (iOS) or `react-native-fast-tflite`/ONNX Runtime (Android).

Selecting the real impl is a single import swap in `src/ai/index.ts`.

### 1.3  Drop the model into the bundle

- Copy `training/local/exported/insect_classifier.mlpackage` → `assets/models/insect_classifier.mlpackage`
- Copy `training/local/exported/insect_classifier.onnx` → `assets/models/insect_classifier.onnx`
- Copy `training/local/checkpoints/class_map.json` → `assets/models/class_map.json`

The `class_map.json` keys are taxon IDs; map them to `BUGS[].id` in `src/data/classMap.ts` (a 20-row hash). Anything outside the map falls back to the closest match in `BUGS`.

### 1.4  Rewire `Scan` ⟶ `src/screens/Scan.tsx`

- Shutter currently calls `nav.go('result', { id: hint })`.
- After this change: shutter awaits `vision.classify(frame)` → routes to `Result` ("IDENTIFIED!") only when it is sure: at least 80% after the automatic search or 85% after a tap (so far ahead of #2). Any other guess above the player's threshold goes to `Disambiguate` ("NOT QUITE SURE"), even a single one (`src/lib/scanOutcome.ts`).
- When the species isn't sure, `src/lib/widerAnswer.ts` adds up all scores by genus, family and order, and the narrowest group that reaches the same cutoff (80% automatic, 85% tapped; the player's own match threshold doesn't change it) is named on `Disambiguate` and `NoMatch`: "Probably a ground beetle · family Carabidae". It is only shown: no Dex entry, XP or quest progress, and it isn't part of a shared photo. Labels of species outside the installed packs aren't counted, so it may stay silent but doesn't claim more than it knows.
- Why these cutoffs (December 2026, 1,999 fresh photos of animals the model has no class for and 1,248 of known species; before, both were 70%). The numbers come from the original checkpoint. The shipped model files gave the same decision on 99.7% of these photos or more (unknown animals named: 2.6% and 3.4%):

  | | Automatic search, 70% → 80% | Tapped, 70% → 85% |
  |---|---|---|
  | Unknown animals that still get a species name | 5.2% → 2.6% | 8.8% → 3.5% |
  | Known species named outright and correctly (the rest are offered as choices) | 38% → 26% | 40% → 28% |
- The everyday names are in `src/data/groupNames.json` (every family and order of both packs, in four languages, checked against Wikipedia and Wikidata). They carry their article, to fit "Probably …". A name must be true of every species in the family, as the packs sort them (their Vespidae include hornets, paper wasps and potter wasps, so "a wasp"); where no everyday name is, a broader one stands in, such as "a bee" or "a moth". A test fails when a pack brings a family that isn't listed.

### 1.5  Bench the round-trip

Target on iPhone 13 (A15, 4 GB RAM):

| Stage | Budget |
|-------|--------|
| Capture frame | < 16 ms (60 fps) |
| Preprocess (resize+normalize) | < 8 ms |
| CoreML inference | < 80 ms |
| JS round-trip | < 30 ms |
| **Total shutter → Result** | **< 200 ms** |

Anything slower than 250 ms feels laggy and is treated as a bug.

### 1.6  Exit criteria for MVP

- [ ] 5 different real insects identified correctly with confidence > 70% under good light
- [ ] No JS thread freezes on shutter
- [ ] App memory stays under 600 MB during scan
- [ ] `npm run typecheck` clean

---

## Track 2 — Full training (weeks 2–4)

> **Goal:** Same UX, 200 species instead of 20, plus a real on-device LLM for the persona chat (Apple Intelligence since 13 Oct 2026; before that the downloaded Qwen3 1.7B and Gemma 4 E2B).

### 2.1  Scale the classifier ⟶ `training/vision/` ✅ *(v3, Sep 2026)*

Done without Kaggle: `training/vision/` streams the iNaturalist open-data dumps, fine-tunes ConvNeXt-nano on a CPU and exports an XNNPACK `.pte`. Result: 200 species, 83.7% top-1 / 94.0% top-3. Full write-up in `training/vision/README.md`. The Kaggle notebook below stays as the GPU route for 1000+ species.

#### Scan preprocessing: aimed capture, auto search, crops

Phone tests showed busy backgrounds and damaged bugs were hard to identify. A main cause: the whole 12 MP photo was squashed to 224×224, so a bug inside the reticle ended up a few dozen pixels wide. That is far from the tightly framed iNaturalist photos the model learned from.

`src/ai/scanCrops.ts` feeds the model square crops. Tap the bug on the live preview to focus. Double-tap the same spot to take the photo and search around the second tap. The shutter button searches around the reticle, and gallery picks search around the photo centre.

- **Aimed capture:** four squares around the second tap, at 6%, 12%, 25% and 50% of the photo's short side (fruit fly to butterfly; the smallest since app 1.7). The most confident one wins, since the tap marks the bug's location.
- **Shutter or gallery:** auto search. A 3×3 grid of tiles, each 0.4× the reticle, finds a small bug anywhere in it. The most confident tile is averaged with three squares centred on the reticle (1×, 1.6× and the full short side), which keep big bugs whole. Gallery picks search the photo centre and also add the untouched photo.
- **Closer look** (since app 1.7): when even the best tile stays below 80%, its four corners and its middle are classified again at half its size, and the most confident of all of them counts.
- **Place** (since app 1.7): each crop's scores are multiplied by what is likely where the photo was taken, see `nh-3k-v1` below.
- **Combining:** crops come in groups. `useExecutorchClassifier().classify` keeps the most confident crop of each group and averages the groups, each weighted by its top score (`combineScores`, since app 1.5.0). A plain mean let an unsure wide crop drag down a tile that had found the bug.
  - Measured with the int8 model on 1,000 fake shots, the rule chosen on val photos and checked on test photos. Test: top-1 56.1% → 56.4%, top-3 66.6% → 67.2%, and shots that go straight to Result (≥ 0.7 and 0.15 ahead) 8.5% → 20.4%, right 98.8% → 98.5% of the time. Taking only the most confident crop reached 46% straight to Result on val, but only 82% right on small bugs, so it was dropped.

```mermaid
flowchart LR
  P[photo] -->|tap on the preview| T[4 squares around the tap] --> B1[most confident] --> R[top-3]
  P -->|shutter / gallery| G[3×3 tiles over the reticle] --> B2[most confident tile]
  B2 -->|below 80%| D[5 squares inside it] --> B2
  P -->|shutter / gallery| C[1× · 1.6× · full short side]
  B2 & C --> A[mean] --> R
```

**Measured** on synthetic shots: iNat photos pasted onto busy backgrounds, scored with the 256 px `.pte` and the app's resize, 160 shots per row:

| Strategy | Bug about reticle size, top-1 / top-3 | Fruit-fly-sized bug, top-1 / top-3 |
|---|---|---|
| Reticle crops only (before) | 51.9% / 71.9% | 5.0% / 8.8% |
| Tap, most confident crop | 58.8% / 79.4% | 48.1% / 63.7% |
| Auto search (best tile + reticle crops) | 51.9% / 74.4% | 26.9% / 35.0% |

#### Field-robust model v7 *(Oct 2026)*

Crops alone didn't fix wrong species and low confidence on an iPhone 13 mini: the model had never seen photos like the crops it gets. `eu-1k-field-v7` (pack v14, model v7) is v3 fine-tuned for two epochs with half its training photos turned into **field shots**: pasted small onto CC0 plant backgrounds, then degraded (scaled down and back up, blur, noise, JPEG). See [`training/vision/results/field-v7/MODEL_CARD.md`](../training/vision/results/field-v7/MODEL_CARD.md).

The measurement is now repeatable: `training/vision/field_eval.py synth` builds fake phone shots from held-out photos and backgrounds and runs the real `.pte` through a Python copy of `scanCrops.ts` (`scan_crops.py`, pinned to the TypeScript values by a test). Its generator differs from the one above (photo pasted at 0.7–1.0× or 0.15–0.25× the reticle), so compare within this table only. 500 shots per row:

| Shot | v3 top-1 / top-3 | v7 top-1 / top-3 | Straight to Result (≥ 0.7, 0.15 lead), v3 → v7, right when it does |
|---|---|---|---|
| Big, auto search | 74.6% / 84.2% | **78.4% / 89.0%** | 6% → 17% of shots, 100% → 98.8% |
| Big, tapped | 79.8% / 89.0% | **81.2% / 90.0%** | 69% → 68%, 93.9% → 95.9% |
| Small, auto search | 14.4% / 21.0% | **33.8% / 44.0%** | never |
| Small, tapped | 22.6% / 29.2% | **46.0% / 59.6%** | 15% → 27%, 64% → 87% |
| Live guess (1× reticle crop), big | 59.2% / 74.2% | **71.8% / 84.4%** | auto-snap at ≥ 0.85: 19% → 28% of frames, right 96.8% → 97.9% |

Clean iNaturalist test photos: 81.7% top-1 on the 17,626 that no earlier model trained on; 82.4% on all of them, leaked ones included (v3: 82.8%).

Since pack v17 the app downloads v7 as dynamic int8: 23.8 MB instead of 88.5 MB, same scores (see the [model card](../training/vision/results/field-v7/MODEL_CARD.md#int8-build)).

#### Two continents: `nh-2k-v1` *(Dec 2026)*

One model for Europe and North America: v7's 1,004 species plus 959 classes and "No animal". Each region pack (`eu-ce`, `na`) gets its own export with the region's prior built in, because the model alone is 3 points worse than v7 on European species and level with it once it knows the continent. Numbers, misses and method: [`training/vision/results/nh-2k-v1/MODEL_CARD.md`](../training/vision/results/nh-2k-v1/MODEL_CARD.md).

#### Finer places and more species: `nh-3k-v1` *(31 Dec 2026)*

`nh-2k-v1`'s classes plus 1,514 species, in one file for both packs. Results, method and limits: [`training/vision/results/nh-3k-v1/MODEL_CARD.md`](../training/vision/results/nh-3k-v1/MODEL_CARD.md).

- **Place table** (`places` in the pack, `src/ai/place.ts`): one character per class and 2.5° square, for how often the class was recorded in and around it. Never below 10% for a species of the continent and 5% for one never recorded there. Without a position the table for the whole continent counts.
- **Where the position comes from** (`src/lib/roughPosition.ts`): the phone's location, if the player already allowed it; for a photo from the library, the place stored in the photo. The lookup happens on the phone. Scan never asks for permission.
- **Cutoffs** (`src/lib/scanOutcome.ts`): 80% to name a species, 85% for a family or order, the same after a tap. Chosen on photos of animals without a class, so that 2–3% of them get a name.
- **Two sets of packs:** app versions before 1.7 can't read the table and don't know the "No animal" class, and they update packs by themselves. They keep reading `packs/manifest.json`; from 1.7 on the app reads `packs/v2/manifest.json`.

#### Notes on the scan

- **Confidence:** v7 needs no temperature. Fitted on fake val shots through the crop search, it comes out at T = 1.0. Fitting on clean photos instead (`calibrate.py` without `--field-pte`) would sharpen v3 (T = 0.75) and make small tapped bugs snap wrongly half the time.
- **Auto search stays unsure** (45% mean confidence on big bugs that are right 78% of the time). The cause is `combineScores` averaging four groups, of which the wide crops often disagree. Fixed in app 1.5.0: the groups are now weighted by their top score (see *Combining* above).
- **Real photos:** `field_eval.py photos --dir <folder> --pte <v3.pte> <v7.pte> --labels labels.csv` runs iPhone photos (HEIC fine) through the app's gallery path and prints both models side by side. Name a file `Genus species 1.heic` to have it scored.

- **EXIF:** OpenCV's `imread` in react-native-executorch already applies EXIF orientation. The crops come out of the manipulator upright anyway.
- **Camera:** VisionCamera v5 (since Oct 2026; expo-camera before). The photo is the whole sensor frame and the preview shows it `cover`ed, so the on-screen reticle and a tap map onto the photo with `fit: 'cover'` (gallery photos are shown whole, `fit: 'contain'`).
- **Cost:** tapped, 4 inferences; auto search, 12, or 17 with the closer look (12 took about 1.3 s on a phone, mostly inside the 2.2 s analysing hold; 17 has not been timed yet).
- **Focus:** a single tap calls `focusTo()` and briefly shows the focus point on cameras that support it. A second tap within 300 ms and 32 points focuses at the second point, then captures after focus settles or 0.8 s passes. Pinches, drags and long presses break the tap pair.
- **Lens:** Scan keeps the multi-lens back camera, so iPhones can switch to the ultra-wide for macro up close. The main lens is the 1× baseline. The preview pill shows the current pinch zoom and resets it to 1× when tapped.
- **Live guess** (`src/ai/useLiveGuess.ts`): every 0.5 s a preview frame is cropped to the reticle, turned upright, resized to 256 px and classified. Scan shows the top guess from 30% confidence and can capture automatically when the same species scores at least 85% twice in a row. After a focus tap, live guesses continue and the shutter or a double tap controls capture for the rest of that Scan visit. The crop runs on VisionCamera's async runner, and photo search waits for any live guess already in flight.
- **Physical limit:** without a macro lens, a phone captures a fruit fly at about 100 px at best. Enough for "fruit fly", not for telling *Drosophila* species apart.

#### Kaggle route (still valid for bigger runs) ⟶ `training/kaggle/insect_classifier_training.ipynb`

The Kaggle notebook is the same EfficientNetV2-S recipe with three knobs in `CFG`:

```python
CFG = {
    'iconic_taxon':         'Insecta',   # 'Lepidoptera' for a faster first run
    'min_obs_per_species':  200,         # lower = more species, less per-class quality
    'images_per_species':   250,
    'max_species':          200,         # 200 → ~50k images, ~8h. 1000 → ~250k images, ~18h.
    ...
}
```

Two-phase fine-tune, AMP enabled, 30 epochs. Stretch run goes to 1000 species and ~70% top-1 on a held-out test split.

#### 2.1.1  Iterate the dataset

Three knobs to push accuracy up without retraining from scratch:

- **Curate the species list.** Start with `Lepidoptera` (butterflies/moths) — fewer visually-similar species → higher per-class accuracy. Add `Coleoptera`, then `Hymenoptera` once the head is stable.
- **Filter low-quality observations.** The notebook already orders by `votes`; tighten to `quality_grade=research` + `identifications_most_agree=true` if dataset noise shows up in the confusion matrix.
- **Class-balanced sampling.** `WeightedRandomSampler` is in place — verify the histogram of class counts before each run.

#### 2.1.2  Eval beyond top-1

- Per-class precision/recall to find the species the model collapses together — these are usually mimics (hoverfly vs wasp, monarch vs viceroy). Surface them as "lookalikes" in the species DB so `Disambiguate` can explain *why* it's unsure.
- Confusion matrix exported as a PNG + JSON in `checkpoints/`.

### 2.2  Real local LLM ⟶ `src/ai/llm.ts` *(scaffolded)* + `training/personas/` *(scaffolded)*

The persona-training pipeline mirrors `training/local/` exactly — five numbered Python scripts plus a Kaggle notebook. See [`training/personas/README.md`](../training/personas/README.md) for the full quickstart. The seam in `src/ai/llm.ts` is designed so that "different system prompt" and "different LoRA adapter on the same base" look identical from the screen's point of view.


The seam is already typed:

```ts
type LlmRuntime = {
  load(modelPath: string): Promise<void>;
  complete(prompt: string, opts?: CompleteOpts): AsyncIterable<string>;
  unload(): Promise<void>;
};
```

> **Current state (13 Oct 2026):** chat runs only on **Apple Intelligence**, Apple's on-device model (Foundation Models, iOS 26+), through our own module `modules/apple-chat`. No model download, no mock or scripted fallback, no web chat. It is off on iPhones without Apple Intelligence (including the 13 mini), Android, and in Polish (Apple doesn't support it yet). See [[decisions/009-apple-intelligence-chat]]; the downloaded models it replaced are in [[decisions/008-qwen3-chat-model]] (Qwen3 1.7B) and [[decisions/005-gemma-4-only-chat]] (Gemma 4 E2B). The original plan below is kept for history where noted.

Implementation: `src/ai/appleChat.ts`.
- `buildPrompt()` puts the persona `systemPrompt`, "reply in the app language" and the topic into the session instructions, and the last 8 turns plus the new message into the prompt.
- `streamApple()` turns the module's cumulative snapshots into streamed deltas, with stop on abort.
- `chatAvailability()` says whether chat can run here (`available`, `notEnabled`, `notReady`, `language`, `device`).

*Historical:* LoRA adapters per persona were planned on top of a 1B model (`training/personas/`); none ship. Apple's model can't take our LoRA adapters (only Apple's own adapter format), so this pipeline is parked. The planned "lite mode" mock fallback for low-RAM phones was dropped: chat is simply unavailable when the model can't load.

### 2.3  Persona-aware streaming chat

`Chat.tsx` already has a typing indicator. Two changes:

- `complete()` returns an `AsyncIterable<string>` of token chunks → append to the last bubble live instead of waiting for the full reply.
- On persona switch, cancel any in-flight generation and reset the system prompt.

### 2.4  Exit criteria for full training

- [ ] 200-species model ships in `assets/models/`, top-3 > 85% on held-out test
- [ ] Chat on Apple Intelligence answers in EN/DE/ES on an iPhone 15 Pro or later (simulator first)
- [ ] First streamed token visible in < 600 ms
- [ ] Behaviour on a 4 GB phone checked (no RAM gate; load may fail)

---

## Track 3 — Out-of-scope placeholders

These are intentionally **not** part of MVP or full-training scope. They exist as basic placeholders in the app today and stay that way until Tracks 1+2 ship.

| Surface | Today | Deferred until |
|---------|-------|----------------|
| Leaderboard | `LEADERS` array in [`src/data/leaderboard.ts`](../src/data/leaderboard.ts), gated behind `profile.networkOn` | post-MVP |
| Friends / followers | `FRIENDS` array, in-memory `followed` Set | post-MVP |
| Map of sightings | Hand-drawn SVG in [`src/screens/Map.tsx`](../src/screens/Map.tsx) | post-MVP |
| Localization | English-only, language picker is presentational | post-MVP |
| Activity feed | Static array in [`src/screens/Activity.tsx`](../src/screens/Activity.tsx) | post-MVP |
| Streak / freezes | Hard-coded pattern in [`src/screens/Streak.tsx`](../src/screens/Streak.tsx) | post-MVP |

Each surface keeps its placeholder data and stickered visuals so the app remains demoable end-to-end. When the time comes to make them real, every one is a "swap the import" operation against the existing screens — same seam pattern as the AI.

---

## File map

```
training/
  README.md                                   # entry point + new-pack guide
  local/
    insect_data.py                            # 20-species DB with descriptions + sources
    train_lite.py                             # MobileNetV3-Small, any CPU (~40 min)
    generate_demo_data.py                     # synthetic images for offline/CI use
    01_setup_and_download.py                  # iNaturalist S3 → ./data/images/ (~20 min)
    02_train.py                               # EfficientNetV2-S, M2 MPS (~35 min)
    03_inference_test.py                      # CLI sanity check
    04_export.py                              # .pte + ONNX + CoreML + classMap.ts
    requirements.txt
  kaggle/
    insect_classifier_training.ipynb          # vision: full EU run, T4 x2
  personas/                                   # per-persona LoRA on Gemma 4 E2B (not shipped)
    README.md
    examples/{larva,snail,maywind}.jsonl
    01_seed_examples.py … 05_export_adapters.py
    requirements.txt

assets/
  models/
    README.md                                 # drop-zone instructions
    class_map.json                            # committed — index → scientific name
    insect_classifier.pte   (gitignored)      # ExecuTorch — primary mobile path
    insect_classifier.onnx  (gitignored)      # ONNX Runtime fallback
    insect_classifier.mlpackage (gitignored)  # CoreML fallback (iOS)

src/ai/
  index.ts                                    # USE_NATIVE_VISION flag + all AI exports
  vision.ts                                   # VisionClassifier interface + mock impl
  executorchVision.ts                         # useExecutorchClassifier() hook
  classMap.ts                                 # scientific name + index → bug ID (auto-generated)
  llm.ts                                      # AsyncIterable<token>, swap-in seam
  chat.ts                                     # delegates to llm.ts

src/data/
  bugs.ts                                     # 20 Central EU species, BugTrait, CAUGHT_IDS

docs/
  ml-roadmap.md                               # this file
```

## Status — at a glance

| Track | Status |
|-------|--------|
| 1 · TypeScript seams in `src/ai/` | ✅ done |
| 1 · `training/local/` scripts (full + lite pipelines) | ✅ done |
| 1 · 20-species `insect_data.py` with sources | ✅ done |
| 1 · MobileNetV3-Small checkpoint trained (synthetic data) | ✅ done — `checkpoints/best_model_lite.pth` |
| 1 · `src/data/bugs.ts` — 20 Central EU species | ✅ done |
| 1 · `src/ai/classMap.ts` — scientific name + index → bug ID | ✅ done |
| 1 · `src/ai/executorchVision.ts` — `useExecutorchClassifier()` hook | ✅ done |
| 1 · `react-native-executorch` wired into `Scan.tsx` | ✅ done — activate by setting `MODEL_SOURCE` + `USE_NATIVE_VISION = true` |
| 1 · Generate real `.pte` from iNaturalist-trained weights | ⏳ pending — run `04_export.py --pte` after `pip install executorch` |
| 1 · Bench shutter → Result round-trip on device | ⏳ pending |
| 2 · Commercial 1,000-species model (`eu-1k-commercial-v1`) | ✅ done and shipped as pack `eu-ce` v4 — ViT-S/16 (Apache 2.0), CC0/CC-BY photos only, 78.2% top-1 / 90.1% top-3. Re-exported at 256 px for pack v11 (model v5): 80.5% / 92.2%, same weights; see its MODEL_CARD |
| 2 · 200-species EU model (`eu-ce` v3) | ⛔ retired — ConvNeXt-nano, 83.7% top-1. Trained on NC/ND/SA photos and ImageNet-1k weights, so the file was deleted; see `NOTICE.md` |
| 2 · Photographer-grouped split | ✅ scripts fixed (`training/vision/splits.py`); ⏳ retrain `eu-1k-commercial-v1` on it for an honest test score |
| 2 · On-device chat | ✅ Apple Intelligence (ADR 009); llama.rn removed |
| 2 · `training/personas/` scaffold | ✅ done — run when system-prompt drift > 10% |
| 3 · Placeholder surfaces | 🅿️ deliberately paused |
