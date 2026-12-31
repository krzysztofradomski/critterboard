# Vision pipeline v3 — 200 European species

`#ml` `#vision` `#training`

Builds the `eu-ce` region-pack model: the 200 most-observed European insects and spiders on iNaturalist. See [[../../docs/ml-roadmap]] for where this fits.

Everything runs on a CPU. No iNaturalist API, Hugging Face or pytorch.org access is needed, which matters inside locked-down sandboxes.

- **Data:** the [iNaturalist AWS Open Data](https://github.com/inaturalist/inaturalist-open-data) bucket. Its metadata dumps are streamed and filtered on the fly, and photos are fetched from the same bucket.
- **Base weights:** timm's GitHub release assets or Google's ViT AugReg bucket.

## Steps

```bash
python3 -m venv ~/mlenv && ~/mlenv/bin/pip install -r training/vision/requirements.txt
export DATA=~/vdata

# 1. Taxonomy + European research-grade observations (streams ~13 GB, keeps ~0.5 GB)
training/vision/stream_obs.sh

# 2. Rank species, sample ≤400 observations each (≤3 per observer); split by photographer
#    (each photographer lands in exactly one of train/val/test, across all species)
~/mlenv/bin/python training/vision/select_species.py --data $DATA --top 200

# 3. First photo of each sampled observation (streams ~20 GB)
training/vision/stream_photos.sh

# 4. Download + resize to 256 px (writes images/manifest.csv with licenses)
~/mlenv/bin/python training/vision/download.py --data $DATA

# 5. Fine-tune (see train.py --help), 6. export + verify the .pte, 7. write the pack
#    (export needs the venv's bundled `flatc` on PATH: export PATH=~/mlenv/bin:$PATH)
~/mlenv/bin/python training/vision/train.py --data $DATA --arch <arch> --weights <file> --out runs/x
~/mlenv/bin/python training/vision/export.py --data $DATA --arch <arch> --ckpt runs/x/best.pth --out runs/x
~/mlenv/bin/python training/vision/build_pack.py --data $DATA --labels runs/x/labels.csv \
    --pack packs/eu-ce.json --version 3 --model-url <url>
```

## Results — nh-3k-v1 (31 Dec 2026)

In the packs of `packs/v2/`, which app versions from 1.7 on read: [`results/nh-3k-v1/MODEL_CARD.md`](results/nh-3k-v1/MODEL_CARD.md).

1,514 more species (3,477 and "No animal"), photos at 320 px instead of 224, Danish photos from Arter.dk, and 200,000 photos of rare species that teach the model their genus, family or order. 12 passes on a rented L40S, 2 h 44 min. Files: [`results/nh-3k-v1`](results/nh-3k-v1).

Scored the way the app looks at a photo (`app_eval.py`), on people whose photos were never trained on:

| | nh-2k-v1, as in app 1.6 | nh-3k-v1 |
|---|---|---|
| Known species, first guess, Europe / North America | 87.9 / 81.9% | 89.4 / 87.4% |
| ... with the place by 2.5° square and a closer second look | 89.7 / 85.5% | **91.5 / 90.7%** |
| New species, first guess, with both | – | 88.7 / 90.1% |
| Small bugs in mock phone shots, camera / after a tap, with both | 34.8 / 51.6% (without) | **58.8 / 74.0%** |
| Danish photos, first guess | 58.6% | 93.2% |
| Unknown animals given a name at 80%, camera / after a tap | 3.0 / 3.8% | 2.0 / 2.9% |

- All 84,198 test photos, whole photo only, no place: 81.6% / 92.1%.
- Trials on 300 often confused species ([`trials.json`](results/nh-3k-v1/trials.json)): more passes and enough teachers helped most. 60,000 teachers in the full set would have been too few (T6). Larger photos helped only together with teachers. Without label smoothing, fewer species could be named safely.
- Place rule: A3 0.1 0.25 (`place_counts.py`), chosen on validation photos.
- Not measured: real phone photos, and the time for a scan on a phone.

[`run_nh3k.sh`](run_nh3k.sh) has every step in order, for a rented GPU. New scripts:

| Script | What it does |
|---|---|
| `place_counts.py` | Where and when each class is seen: counts per 2.5° square and per month, from training photographers only |
| `select_others.py` | Of the species without a class, 30% are set aside to test with; the rest teach their genus, family or order |
| `gbif_photos.py` | Free photos from Arter.dk through GBIF, with the licence checked per photo |
| `trials.py` | Short trainings on 300 often confused species, to choose what goes into the full one |
| `app_eval.py` | Scores a checkpoint the way the app uses it: crops, a closer second look, place and month, cutoffs |

Tests: `python -m pytest training/vision`. `test_pipeline.py` runs the whole chain on tiny made-up data and needs `mawk`.

## Results — nh-2k-v1 (Dec 2026)

In the packs `eu-ce` v26 and `na` v6 (model v8), for app versions before 1.7: [`results/nh-2k-v1/MODEL_CARD.md`](results/nh-2k-v1/MODEL_CARD.md). v7 fine-tuned for 2 epochs with 959 more classes, mostly North American, and a "No animal" class.

- With the region's prior: 81.2% top-1 on Europe's species, 76.6% on North America's.
- Without it, 78.5% on v7's species (v7: 81.7%).

The scripts have changed since, for nh-3k-v1. To rebuild this model, check out commit `50c3f68` first.

```bash
OLD=results/field-v7/species.csv DATA=$DATA ./stream_garden.sh                 # observations in Europe and North America
python select_garden.py --data $DATA --old results/field-v7/species.csv        # the new classes
# then stream_commercial_photos.sh, select_commercial.py, download.py, fetch_backgrounds.py, merge_garden.py
python train.py --data $DATA/merged --init runs/v7/best.pth --init-labels runs/v7/labels.csv \
    --backgrounds $DATA/merged/images/train/0 --field-p 0.5 --epochs 2 --start-size 256 --size 256 --lr 1e-4 --device mps ...
python eval_garden.py --data $DATA/merged --ckpt runs/nh-2k-v1/best.pth ...    # every number in the model card
python export.py ... --size 256 --int8-dynamic --pack-region europe --regions $DATA/regions.csv   # one file per region pack
python backup_r2.py upload <bucket> <archive> <folder> <paths>                 # photos and checkpoints to private storage
```

## Results — eu-1k-field-v7 (Oct 2026)

In the app since pack `eu-ce` v14 (model v7), as dynamic int8 (23.8 MB) since v17: [`results/field-v7/MODEL_CARD.md`](results/field-v7/MODEL_CARD.md). It is household-v3 fine-tuned for 2 epochs on its own photos, half of them turned into **field shots** (`field_aug.py`: pasted small onto CC0 plant backgrounds, degraded like the app's phone crops).

- Clean test: 81.7% / 92.3% on the 17,626 test photos no earlier model trained on (`overlap_eval.py`); 82.4% / 92.7% on all of them (v3: 82.8% / 93.1%).
- Dynamic int8 (`export.py --int8-dynamic`): same scores, 23.8 MB instead of 88.5 MB. Static int8 lost 3.8 points.
- Fake phone shots (`field_eval.py`): small bugs, tapped, 46.0% top-1 (v3: 22.6%); small bugs, auto search, 33.8% (v3: 14.4%).
- Run files are on the branch `field-v7-results`.

```bash
# Python 3.12 (executorch 1.0.1 has no newer wheels): uv venv --python 3.12 ~/mlenv
python download.py --data $DATA --credits results/household-v3/credits.csv.gz --short-side 224   # v3's exact photos + split
python fetch_backgrounds.py --data $DATA                                                         # 799 CC0 plant photos
python train.py ... --init results/household-v3/best.pth --init-labels results/household-v3/labels.csv \
    --backgrounds $DATA/backgrounds/train --field-p 0.5 --epochs 2 --start-size 256 --size 256 --lr 1e-4 --device mps
python export.py --data $DATA --arch vit_small_patch16_224 --ckpt runs/v7/best.pth --out runs/v7 --size 256
python calibrate.py --data $DATA --arch vit_small_patch16_224 --ckpt runs/v7/best.pth \
    --out runs/v7/temperature.json --field-pte runs/v7/model_fp32.pte   # T on fake val shots; v7: 1.0
python field_eval.py synth --data $DATA --pte <v3.pte> runs/v7/model_fp32.pte --labels labels.csv --out field.json
python field_eval.py photos --dir ~/critterboard-field --pte <v3.pte> runs/v7/model_fp32.pte --labels labels.csv
# The shipped file (flatc comes with executorch: put the venv's bin on PATH)
python export.py --data $DATA --arch vit_small_patch16_224 --ckpt runs/v7/best.pth --out runs/v7 --size 256 --int8-dynamic
# Scores without the test photos commercial-1k-v1 trained on
C="results/commercial-1k-v1/credits.csv.gz results/household-v3/credits.csv.gz"
python overlap_eval.py --data $DATA --pte runs/v7/model_fp32.pte runs/v7/model_int8dyn.pte --credits $C
python field_eval.py synth --data $DATA --pte runs/v7/model_int8dyn.pte --labels labels.csv --out field-unseen.json --exclude-trained $C
```

(`best.pth` of v3 lives on the branch `household-v2-results`: `git show household-v2-results:training/vision/results/household-v3/best.pth > best.pth`.)

## Results — eu-1k-commercial-v1 (Sep 2026)

> **Replaced in the app by `eu-1k-household-v3`** (1,004 species incl. 41 home and garden ones, 82.8% top-1) **since pack `eu-ce` v13 (model v6)**: [`results/household-v3/MODEL_CARD.md`](results/household-v3/MODEL_CARD.md). Its training scripts and run files are on the branch `household-v2-results`.

A commercially usable 1,000-species model, used by the app from pack `eu-ce` v4 to v12, exported at 256 px since pack v11 (model v5). Built from CC0 + CC-BY photos only, on Google's Apache-2.0 ViT-S/16 AugReg weights. Full details, licence obligations and residual risks are in [`results/commercial-1k-v1/MODEL_CARD.md`](results/commercial-1k-v1/MODEL_CARD.md).

| | |
|---|---|
| Species | 1,000 (939 insects, 61 arachnids); 74.4% of European observations |
| Data | 243,202 CC0/CC-BY photos by 5,551 photographers; 202k / 15.5k / 25.3k split by photographer |
| **Test top-1 / top-3** | **78.2% / 90.1%**, measured on the exported `.pte` at 224 px over 25,338 photos. Slightly optimistic: split per species, not per photographer (see model card). **80.5% / 92.2%** for the 256 px export, on 4,994 of those photos (model card, "Input size") |
| File | `packs/models/eu-1k-commercial-v1-256.pte`, fp32, 88.5 MB (pack v11–v12), and the 224 px `eu-1k-commercial-v1.pte` (v4–v10). Both removed from the tree in pack v13; they remain in the git history |

Pipeline for this variant: `stream_commercial_photos.sh`, then `select_commercial.py --top 1000 --min-photos 100 --per-species 250` (the shipped model used the older per-species split, see the model card), then `download.py --short-side 224`, `train.py` (resumable), `export.py` and `credits.py`.

## Results — eu-ce v3 (Sep 2026, superseded by v4)

> **Not licensed for reuse.** Trained on photos that include CC-BY-NC/ND/SA and on timm's ImageNet-1k weights. The `.pte` was deleted from the repo (see [[../../NOTICE]]); only the run reports remain.

| | |
|---|---|
| Species | 200 (186 insects, 14 arachnids); the least-observed has 7.8k European observations |
| Data | 79,987 photos: 65,809 train / 6,092 val / 8,085 test, split by photographer |
| Base model | **ConvNeXt-nano** (timm `convnext_nano.d1h_in1k`, 15M params) |
| Training | 6 epochs, AdamW, bf16, progressive 160→192 px, label smoothing 0.1, drop-path 0.1 (~3.5 h on 4 CPU cores) |
| **Test top-1 / top-3** | **83.7% / 94.0%** — measured by running the exported `.pte` at 224 px on all 8,085 test photos |
| File (deleted) | `eu-ce-v3.pte`, fp32, 60.4 MB, input 1×3×224×224, output 200 logits |
| Host CPU latency | ~55–70 ms per image (4 threads, x86); phones with XNNPACK are typically faster |

Run artefacts (species list with observation counts, training history, reports, photo manifest with licences) are in [`results/eu-ce-v3/`](results/eu-ce-v3/).

Previous model (v2): EfficientNetV2-S, 20 species, 77% top-1, no XNNPACK delegate.

**Pilot comparison** (1 epoch, 80 photos/species, 160 px, val top-1): ConvNeXt-nano 50.0%, ViT-S/16 in21k 47.2%, ViT-Ti/16 in21k 38.2%.

**Resolution:** trained up to 192 px, evaluated at 224 px (+2.9 points: 80.9% → 83.7%). This is the "FixRes" train/test resolution effect.

**Quantisation tried and rejected:** static int8 (15.6 MB) dropped to 74.8% top-1, because ConvNeXt's LayerNorm/GELU activations don't take PTQ well. Dynamic int8 on Linear layers kept accuracy (82.9% on 1k images) but produced no size saving with ExecuTorch 1.0.1. fp32 ships. (This was ConvNeXt. On the ViT, whose weights are nearly all Linear, dynamic int8 cuts the file to a quarter and ships since `eu-ce` v17.)

**Delegation:** all convolutions, GELU, add/mul and the classifier run on XNNPACK. The 19 LayerNorms and reshape/copy nodes run on the default kernels (ExecuTorch 1.0's XNNPACK backend doesn't delegate LayerNorm).

**Hardest species** (test top-1 ≈ 48–58%): look-alike groups. These are the *Sympetrum* darters (*striolatum*, *sanguineum*, *vulgatum*), *Pieris rapae* vs other whites, *Vespula germanica* vs *vulgaris*, the colour-variable *Harmonia axyridis*, and crab spiders. They are good candidates for the app's Disambiguate screen.

## Design notes

- **Species choice:** ranked by European research-grade + needs-ID observation count (Insecta + Arachnida, infraspecific taxa rolled up). Research grade alone missed the insects people meet most (house fly, fruit fly, garden ant, mosquito): they are hard to confirm from photos, so few observations reach research grade. Photos are still sampled research grade first; needs-ID photos only top up. Always included, listed first so the top-N cut keeps them: the app's original 20 species, and [`household_species.txt`](household_species.txt) (41 home and garden species: flies, mosquitoes, cockroaches, ants, aphids, whitefly, house spiders…), whose observations are taken worldwide (they are cosmopolitan) and which `build_pack.py` makes common catches. `select_commercial.py` prints any forced species it drops for too few CC0/CC-BY photos. The shipped `eu-1k-commercial-v1` predates this: research grade only, no household list.
- **No photographer leakage:** `splits.py` hashes each observer id into train, val or test, the same way for every species, so the test score measures generalisation to new people's photos. (The shipped `eu-1k-commercial-v1` was built before this fix, with a per-species split.)
- **Preprocessing matches the app:** `react-native-executorch` squashes the whole frame to the model input size (no crop) and applies softmax itself. So evaluation squashes too, and the model outputs raw logits.
- **Export:** `executorch==1.0.1`, the oldest 1.x exporter. The app's runtime (react-native-executorch 0.9.3) reads program format ET12 and ExecuTorch is backward compatible from 1.0, so an older exporter is the safe side. The model is lowered to the **XNNPACK** delegate; the v2 model ran on slow portable kernels.
- **Verification:** `export.py` runs the exported `.pte` with the ExecuTorch runtime on the whole test split. The reported accuracy is the shipped artefact's, not just the PyTorch model's.
- **Photo licences:** the open-data bucket only contains CC-licensed photos (CC0, CC-BY, CC-BY-NC, …). `images/manifest.csv` records the licence of every training photo.

## Hardware quirk worth knowing

On CPUs with AMX (Sapphire Rapids and later), bf16 matmuls reach ~1 TFLOP/s while depthwise convolutions gain nothing. Measured train throughput (bf16, 4 threads):

| Backbone | img/s |
|---|---|
| EfficientNet-B0 | ~6 |
| MobileNetV3-L | ~9 |
| ViT-Ti/16 | ~19 |
| ConvNeXt-nano | ~21 |
| RegNetY-016 | ~35 |

That is why mobile-style depthwise convnets are the slow option to *train* here.

## Publishing on Hugging Face

`huggingface/build.py` turns the nh-3k-v1 checkpoint into an upload folder (`huggingface/out/`, git-ignored): `timm` weights and config, the shipped `.pte`, labels, licence and photo credits. It then checks that the `timm` weights and the `.pte` give the same scores. It uploads nothing. Published as [radomski-dev/critterboard-northern-hemisphere-3k](https://huggingface.co/radomski-dev/critterboard-northern-hemisphere-3k); after changing anything, rebuild and run `hf upload radomski-dev/critterboard-northern-hemisphere-3k training/vision/huggingface/out .`. The page's text is `huggingface/README.md`. The app still downloads its model from this repository.

The models before it keep their own pages, so code that loads them goes on working: [critterboard-northern-hemisphere](https://huggingface.co/radomski-dev/critterboard-northern-hemisphere) (nh-2k-v1) and [critterboard-european-insects](https://huggingface.co/radomski-dev/critterboard-european-insects) (Europe only, v7).
