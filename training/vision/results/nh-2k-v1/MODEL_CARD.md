# Model card — `nh-2k-v1`

`#ml` `#vision` `#licensing`

The successor of [`eu-1k-field-v7`](../field-v7/MODEL_CARD.md) and the first model for two continents: Europe and North America. It keeps v7's 1,004 species, adds 959 classes and knows photos without an animal. One model serves two region packs, each exported with its own region's prior. It **can be used in a commercial app**: every training photo is CC0 or CC-BY, the backgrounds are CC0, and the base weights are Google's Apache-2.0 ViT. This is not legal advice.

| | |
|---|---|
| Files | `packs/models/nh-2k-v1-europe-256-int8dyn.pte` (pack `eu-ce`) and `packs/models/nh-2k-v1-north-america-256-int8dyn.pte` (pack `na`): 256 px, ExecuTorch, XNNPACK, int8 weights, 24.2 MB each |
| MD5 | Europe `ee49ac32a5e3accd2498777bf278cda4`, North America `e08da34619ebfdfd5fc4cb4a2d86f50f` |
| Checkpoint | `best.pth`, SHA-256 `d5296d67751e18e70d485a829c3be3b2b241dbc881dd2e0fa8dc32a3b473f44f`; weights on [Hugging Face](https://huggingface.co/radomski-dev/critterboard-northern-hemisphere) |
| Architecture | ViT-S/16 (timm `vit_small_patch16_224`, 22M params), warm-started from v7 |
| Classes | 1,964: 1,949 species, 14 groups (genus, family or order) and "No animal". Insects, arachnids, slugs and snails. `labels.csv` |
| Photos | 490,406 in all: 409,967 train, 29,838 val, 50,601 test. 487,220 of animals, the rest plants without one |
| **Europe's species, with the location prior** | **81.2% top-1 / 91.8% top-3** on 19,410 photos |
| **North America's species, with the location prior** | **76.6% top-1 / 89.4% top-3** on 29,794 photos |
| Runtime | Exported with `executorch==1.0.1`, for `react-native-executorch` 0.9 / ExecuTorch ≥ 1.0 |

## Results

Test photographers never appear in training, and the 6,969 European test photos an earlier version trained on are left out. All numbers: [`eval.json`](eval.json).

| Test | Photos | Top-1 | Top-3 | v7 top-1 |
|---|---|---|---|---|
| v7's species, no location | 17,626 | 78.5% | 89.6% | **81.7%** |
| v7's species, with the prior | 17,626 | **81.9%** | 92.1% | 81.7% |
| New species, no location | 25,056 | 73.7% | 88.1% | |
| New species, with the prior | 25,056 | **76.5%** | 89.6% | |
| Groups, no location | 355 | 56.3% | 77.2% | |

**Confidence** (no location): at 0.7 or more it is right 98.0% of the time, and it answers 44% of photos that surely.

**Photos it should not name** (no location):

| | At ≥ 0.5 | At ≥ 0.7 | At ≥ 0.9 |
|---|---|---|---|
| Plants without an animal (387) | 2.3% | 1.3% | 0.3% |
| Animals it has no class for (998) | 16.4% | **6.9%** | 0.7% |

The target for the last row was 3% at 0.7, and the model misses it. In the packs, by the app's rule (0.7 and 0.15 ahead of the second guess), Europe names 8.5% of those animals and North America 6.5%, against 6.7% for v7.

**Fake phone shots**, 300 per row, European species, Europe's int8 file against v7's int8 file ([`field.json`](field.json)):

| | v7 top-1 / top-3 | nh-2k-v1 top-1 / top-3 | Straight to Result (right when it does), v7 → nh-2k-v1 |
|---|---|---|---|
| Big, auto search | 73.3% / 87.3% | 75.7% / 88.0% | 35% (99.1%) → 41% (100%) |
| Big, tapped | 80.7% / 89.7% | 82.3% / 90.0% | 67% (95.0%) → 70% (93.8%) |
| Small, auto search | 30.7% / 43.3% | 34.3% / 45.7% | 5% (93.8%) → 10% (80.6%) |
| Small, tapped | 42.7% / 55.0% | 43.0% / 55.7% | 22% (87.9%) → 28% (84.3%) |

With 300 shots a difference under about 5 points is noise, so read this as "no worse than v7", not better. On small bugs it goes straight to an answer more often and is wrong more often when it does. These v7 numbers differ from its own card because the shots are fewer and the app's crop weighting has changed since.

## How it was built

Code: `training/vision/`. Order of steps: `stream_garden.sh`, `select_garden.py`, `stream_commercial_photos.sh`, `select_commercial.py`, `download.py`, `fetch_backgrounds.py`, `merge_garden.py`, `train.py`, `eval_garden.py`, `export.py`.

1. **Classes:** v7's species as they are, North America's 1,000 most-observed insects and arachnids, the slugs, snails and garden animals in [`garden_species.txt`](../../garden_species.txt), and groups for animals too small to tell apart ([`garden_groups.txt`](../../garden_groups.txt)).
2. **Photos:** at most 250 per class and 3 per photographer and species, split by photographer. v7's photos and split are reused.
3. **No animal:** CC0 plant photos ([`backgrounds.csv`](backgrounds.csv)) are a class of their own and the backgrounds for field shots.
4. **Fine-tune:** 2 epochs at 256 px from v7, AdamW lr 1e-4, label smoothing 0.1, field shots 0.5, batch 64, no drop-path (v7: batch 48, drop-path 0.1), on an Apple M1, 9 h 18 min. Val top-1 70.9% → 76.0%, still rising: more epochs would probably help.
5. **Region packs:** `export.py --pack-region` multiplies a class never recorded on the continent by 0.05 ([`regions.csv`](regions.csv)). "No animal" is taken out and its share spread evenly: the app trusts its most confident crop, and an empty crop is always sure it is empty.

## Licensing and obligations

As v7. Ship `packs/models/LICENSE-google-vit-apache-2.0.txt` and say the weights were modified. **12,001 photographers** are credited in [`ATTRIBUTION.md`](ATTRIBUTION.md), and every photo in [`credits.csv.gz`](credits.csv.gz).

## Known limitations

- **It names animals it does not know** more often than intended, see above.
- **Without a location it is 3 points worse on European species** than v7. Always use the prior.
- **The aphid group never wins:** 0 of 20. The photos get a single aphid species instead. An app should add the related classes up.
- **Look-alikes:** weakest are *Ischnura* damselflies, *Bombus*, *Vespula* and *Dolichovespula*, *Camponotus*, and the western black widow (11 of 40).
- **Never use it to decide whether an animal is dangerous.**
- **No real phone photos were scored,** and it has not been timed on a phone.
- **Northern Asia is not covered.**
