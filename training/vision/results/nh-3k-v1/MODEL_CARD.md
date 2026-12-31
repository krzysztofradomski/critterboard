# Model card — `nh-3k-v1`

`#ml` `#vision` `#licensing`

The successor of [`nh-2k-v1`](../nh-2k-v1/MODEL_CARD.md) for Europe and North America. It keeps all of its classes and adds 1,514 species. It **can be used in a commercial app**: every training photo is CC0 or CC-BY, the backgrounds are CC0, and the base weights are Google's Apache-2.0 ViT. This is not legal advice.

| | |
|---|---|
| File | `packs/models/nh-3k-v1-256-int8dyn.pte`, for both packs (`packs/v2/`): 256 px, ExecuTorch, XNNPACK, int8 weights, 24.8 MB, MD5 `6af612e9a94ba0f81ce668306e50da6f` |
| Output | 3,478 raw scores (logits, before softmax), in the order of [`labels.csv`](labels.csv). The last one is "No animal" |
| Checkpoint | `best.pth`, SHA-256 `0605b83048588b7e4662b105f9f6b68f4d5ed8e651113386665c85d2f82108b6`; weights on [Hugging Face](https://huggingface.co/radomski-dev/critterboard-northern-hemisphere-3k) |
| Architecture | ViT-S/16 (timm `vit_small_patch16_224`, 22M params), warm-started from `nh-2k-v1` |
| Classes | 3,478: 3,463 species, 14 groups (genus, family or order) and "No animal". Insects, arachnids, slugs and snails |
| Photos | 922,901 to train, 51,874 to validate, 84,198 to test. Of the training photos, 199,987 show 12,509 species without a class ("teachers", see below) |
| **Alone, one look at each test photo** | **81.6% top-1 / 92.1% top-3** |
| Runtime | Exported with `executorch==1.0.1`, for `react-native-executorch` 0.9 / ExecuTorch ≥ 1.0 |

Unlike `nh-2k-v1`, one file serves both continents and nothing about the place is built into it. The app multiplies the scores by a table in the region pack instead (`places`, written by [`place_table.py`](../../place_table.py)).

## Results

These are for the app's whole scan (crops, closer look, place table, cutoffs), scored by [`app_eval.py`](../../app_eval.py) on photos by people whose photos were never trained on. "Before" is `nh-2k-v1` with the app's steps at the time.

| | Before | `nh-3k-v1` |
|---|---|---|
| Species `nh-2k-v1` knows too, first guess, Europe / North America | 87.9 / 81.9% | **91.5 / 90.7%** |
| The same, named outright and right | 47.1 / 27.3% | **47.5 / 44.6%** |
| Animals without a class that are given a name, automatic search / after a tap | 3.0 / 2.5% | 2.0 / 2.9% |
| Small bugs (mock phone shots, species both know), automatic / after a tap | 34.8 / 51.6% | **58.8 / 74.0%** |

- **New species:** 89.3% first guess in automatic search (4,990 photos), 84.7% after a tap.
- **Outside iNaturalist:** 93.2% first guess on 1,981 Danish photos from GBIF.
- **When it names a species outright** (80% or more), it is right 99% of the time or better.
- **Plants without an animal:** 2 of 386 were given a name.
- **The phone file against the original**, on 600 photos: the same first guess in 99.0%, the same named-or-not decision at 80% in 99.5%, never two different names.

The cutoffs, 80% for a species and 85% for a family or order, were chosen on one half of the 4,000 photos of animals without a class; the table is from the other half.

## How it was built

Code: `training/vision/`, in the order of [`run_nh3k.sh`](../../run_nh3k.sh).

1. **Classes:** everything in `nh-2k-v1`, plus the most-observed species of Europe and North America it lacked, slugs and snails among them, with at least 150 free photos.
2. **Photos:** at most 250 per class and 3 per photographer and species, split by photographer, saved at 320 px (before: 224 px, less than the model takes in). 20,584 come from the Danish Arter collection through GBIF.
3. **Teachers:** photos of species without a class teach their genus or family instead: the loss is on the summed probability of its classes. This is what makes the model less sure about animals it does not know. In a trial it raised the share of known photos named rightly, at 3% wrong names on unknown animals, from 31% to 38%.
4. **Fine-tune:** 12 passes at 256 px from `nh-2k-v1`, AdamW, label smoothing 0.1, field shots 0.5, on a rented L40S, about 3 hours. The trials behind these choices are in [`trials.json`](trials.json), the curve in [`history.json`](history.json).
5. **Place table:** how often each class was recorded in a 2.5° square and the eight around it, never below 10% for a species of the continent and 5% for a species never recorded there. Six rules were compared on validation photos: [`place.json`](place.json).

## Licensing and obligations

As `nh-2k-v1`. Ship `packs/models/LICENSE-google-vit-apache-2.0.txt` and say the weights were modified. **16,513 photographers** are credited in [`ATTRIBUTION.md`](ATTRIBUTION.md), and every photo in [`credits.csv.gz`](credits.csv.gz).

## Known limitations

- **It is unsure more often than it needs to be:** about half of the species it knows are offered as a choice of three instead of named.
- **Groups rarely win:** *Liriomyza* 0 of 27 and the aphid group 0 of 20, because their photos go to a relative. Add the related classes up.
- **Look-alikes:** weakest are *Formica*, *Camponotus* and *Lasius* ants, *Pyrgus* skippers, *Plebejus* blues, *Calopteryx* damselflies and *Vespula* wasps. See `worst_classes` in [`report.json`](report.json).
- **The place table comes from the same source as most test photos,** so its gain (1.5 points in Europe, 3.4 in North America on validation photos) may be smaller elsewhere.
- **Never use it to decide whether an animal is dangerous.**
- **No real phone photos were scored,** and it has not been timed on a phone.
- **Northern Asia is not covered.**
