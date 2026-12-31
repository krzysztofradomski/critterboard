---
license: apache-2.0
library_name: timm
pipeline_tag: image-classification
base_model: radomski-dev/critterboard-northern-hemisphere
base_model_relation: finetune
tags:
- image-classification
- timm
- executorch
- biology
- biodiversity
- insects
- entomology
- inaturalist
- gbif
- on-device
metrics:
- accuracy
---

# Critterboard species model: 3,477 European and North American garden animals

A small image classifier that names the insect, spider, slug or snail in a photo. It was made for [Critterboard](https://critterboard.app), a free, open-source insect-collecting game that identifies bugs on the phone without a connection. The app is planned for iOS and Android in the first quarter of 2027.

- **Model:** ViT-S/16, 22M parameters, 256×256 input
- **Classes:** 3,463 species and 14 groups (such as aphids or thrips), named in Latin, plus "No animal"
- **Photos:** 1,063,074 for training and testing, from iNaturalist and the Danish Arter collection (through GBIF), every one CC0 or CC BY 4.0
- **Licence:** Apache 2.0, with [required attribution](#licence-and-attribution)

It follows [critterboard-northern-hemisphere](https://huggingface.co/radomski-dev/critterboard-northern-hemisphere) (1,949 species). It adds 1,514 species. The older classes keep their index, the new ones come after them, and "No animal" moved from 1963 to 3477.

## Use it

```python
import timm, torch
from PIL import Image

model = timm.create_model("hf-hub:REPO_ID", pretrained=True).eval()
transform = timm.data.create_transform(**timm.data.resolve_model_data_config(model), is_training=False)

image = Image.open("bug.jpg").convert("RGB")  # crop to a square around the bug first
with torch.no_grad():
    scores = model(transform(image)[None]).softmax(-1)[0]

for score, index in zip(*scores.topk(3)):
    print(f"{score:.0%}  {model.pretrained_cfg['label_names'][index]}")
```

**Use the location.** `regions.csv` says how often each class was recorded in Europe and in North America. If you know the continent, multiply the score of every species never recorded there by 0.05 and rescale:

```python
import csv
from huggingface_hub import hf_hub_download

def table(name):
    return list(csv.DictReader(open(hf_hub_download("REPO_ID", name))))

seen = {r["taxon_id"]: int(r["europe"]) for r in table("regions.csv")}  # or "north_america"
prior = torch.tensor([1.0 if r["latin"] == "No animal" or seen[r["taxon_id"]] else 0.05 for r in table("labels.csv")])
scores = scores * prior / (scores * prior).sum()
```

The app goes further and uses a table of what has been recorded in each 2.5° square. The table is in its [region packs](https://github.com/krzysztofradomski/critterboard/tree/main/packs/v2) under `places`, and [`place_table.py`](https://github.com/krzysztofradomski/critterboard/blob/main/training/vision/place_table.py) explains the format.

**Crop before you classify.** The transform squashes the image to 256×256, and the model expects a roughly square crop that the bug fills. On a full phone photo with a small bug in it, results are poor.

## Files

| File | What |
|---|---|
| `model.safetensors`, `config.json` | Weights and settings for `timm` |
| `nh-3k-v1-256-int8dyn.pte` | The same model for phones, as the app ships it: ExecuTorch, XNNPACK, dynamic int8 weights, 25 MB, exported with `executorch==1.0.1`. Input is a 1×3×256×256 float tensor scaled to 0–1 and normalised with the ImageNet mean and std; output is raw logits |
| `labels.csv` | Class index, iNaturalist taxon ID and Latin name |
| `species.csv` | Class, order and family of each species |
| `regions.csv` | How often each class was recorded in Europe and North America |
| `report.json` | Test accuracy and the weakest classes |
| `LICENSE`, `NOTICE` | Apache 2.0 text and the attribution to keep |
| `ATTRIBUTION.md`, `credits.csv.gz`, `backgrounds.csv` | Credits for every training, test and background photo |

## How well it works

It does well on clear, close photos and worse on small bugs in ordinary phone shots.

**The model alone**, one look at each photo:

| Photos by people whose photos were never trained on | Photos | First guess | In the first three |
|---|---|---|---|
| Test photos, no location | 84,198 | 81.6% | 92.1% |
| Validation photos, with the continent (as above) | 51,658 | 83.3% | |
| Validation photos, with the app's table of squares | 51,658 | 85.7% | |

**The whole scan in the app**, which looks at several crops, looks closer when unsure and uses the table of squares:

| | Photos | First guess | In the first three |
|---|---|---|---|
| Species the model before it knew too | 5,000 | 90.9% | 97.3% |
| New species | 4,990 | 89.3% | 96.7% |
| Danish photos, not from iNaturalist | 1,981 | 93.2% | 97.3% |
| Simulated phone shot, large bug | 500 | 85.6% | 93.8% |
| **Simulated phone shot, small bug** | 500 | **59.8%** | 68.0% |

The simulated shots are test photos pasted onto plant backgrounds. The same generator was used in training, so these two numbers flatter the model. It has not been scored on a labelled set of real phone photos.

**How far to trust a score.** In the app's scan, a species with a score of 80% or more was right at least 99% of the time. That happens for about 4 in 10 photos. Animals the model has no class for got such a score in 2.0% of cases (2.9% after a tap on the bug), and plants without an animal in 2 of 386.

## Limits

- **It names animals it does not know.** "No animal" only covers photos without one. A species outside the list can get the name of a relative, so treat a score below 80% as "not sure".
- **Look-alikes get mixed up,** especially *Formica*, *Camponotus* and *Lasius* ants, *Pyrgus* skippers, *Plebejus* blues, *Calopteryx* damselflies and *Vespula* wasps.
- **Groups are weak.** The aphid group was never the first answer in 20 test photos: they get a single aphid species instead. Add related classes up if you need the group.
- **Europe and North America only.** Don't expect useful answers elsewhere.
- **Don't use it for safety decisions,** such as whether a bug is dangerous to touch or whether a bite needs treatment.
- **An answer is not a verified record.** Check identifications before adding them to a biodiversity database.

## Training

The model before it (itself Google's ViT-S/16 AugReg, fine-tuned on iNaturalist photos) was trained for 12 more passes on 922,901 photos at 256 px, in about 3 hours on a rented L40S. Half the photos were pasted small onto CC0 plant backgrounds and some degraded with blur, noise and JPEG compression, to resemble crops of phone photos. 199,987 of the photos show 12,509 species without a class of their own. They teach only the genus or family, which makes the model less sure about animals it does not know.

Code, full model card and results: [github.com/krzysztofradomski/critterboard](https://github.com/krzysztofradomski/critterboard/tree/main/training/vision).

## Licence and attribution

The weights are under Apache 2.0, and commercial use is allowed. If you use or redistribute them, or a model derived from them, keep `NOTICE` and show this in your credits or documentation:

> Uses the Critterboard species model by Krzysztof Radomski (https://github.com/krzysztofradomski/critterboard), a fine-tune of Google's Vision Transformer (AugReg, Apache 2.0), trained on iNaturalist photos under CC0 and CC-BY 4.0.

Two things you should know before using it commercially. This is not legal advice.

- Google released the base weights under Apache 2.0, but trained them on ImageNet, whose own terms limit researchers to non-commercial use.
- Photo licences are declared by the uploader, so a wrongly labelled photo is possible.

Thank you to the **16,513 photographers** whose photos made this possible. They are all named in [`ATTRIBUTION.md`](ATTRIBUTION.md).
