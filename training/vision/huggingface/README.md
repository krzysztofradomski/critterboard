---
license: apache-2.0
library_name: timm
pipeline_tag: image-classification
base_model: timm/vit_small_patch16_224.augreg_in21k_ft_in1k
tags:
- image-classification
- timm
- executorch
- biology
- biodiversity
- insects
- entomology
- inaturalist
- on-device
metrics:
- accuracy
---

# Critterboard species model: 1,963 European and North American garden animals

A small image classifier that names the insect, spider, slug or snail in a photo. It was made for [Critterboard](https://critterboard.app), a free, open-source insect-collecting game that identifies bugs on the phone without a connection. The app is planned for iOS and Android in the first quarter of 2027.

- **Model:** ViT-S/16, 22M parameters, 256×256 input
- **Classes:** 1,949 species and 14 groups (such as aphids or thrips), named in Latin, plus "No animal"
- **Photos:** 487,220 from iNaturalist for training and testing, every one CC0 or CC BY 4.0
- **Licence:** Apache 2.0, with [required attribution](#licence-and-attribution)

It follows [critterboard-european-insects](https://huggingface.co/radomski-dev/critterboard-european-insects) (1,004 species, Europe only).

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

**Use the location.** `regions.csv` says how often each class was recorded in Europe and in North America. If you know the continent, multiply the score of every class never recorded there by 0.05 and rescale. That is worth about 3 points of accuracy, and without it this model is worse on European species than the Europe-only one:

```python
import csv
from huggingface_hub import hf_hub_download

def table(name):
    return list(csv.DictReader(open(hf_hub_download("REPO_ID", name))))

seen = {r["taxon_id"]: int(r["europe"]) for r in table("regions.csv")}  # or "north_america"
prior = torch.tensor([1.0 if seen.get(r["taxon_id"], 1) else 0.05 for r in table("labels.csv")])
scores = scores * prior / (scores * prior).sum()
```

**Crop before you classify.** The transform squashes the image to 256×256, and the model expects a roughly square crop that the bug fills. On a full phone photo with a small bug in it, results are poor.

## Files

| File | What |
|---|---|
| `model.safetensors`, `config.json` | Weights and settings for `timm` |
| `nh-2k-v1-256-int8dyn.pte` | The same model for phones: ExecuTorch, XNNPACK, dynamic int8 weights, 24 MB, exported with `executorch==1.0.1`. Input is a 1×3×256×256 float tensor scaled to 0–1 and normalised with the ImageNet mean and std; output is raw logits |
| `nh-2k-v1-europe-256-int8dyn.pte` | The file the app ships in Europe: the location prior is built in and "No animal" is removed, so it has 1,963 outputs |
| `labels.csv` | Class index, iNaturalist taxon ID and Latin name |
| `species.csv` | Class, order and family of each species |
| `regions.csv` | How often each class was recorded in Europe and North America |
| `eval.json` | All test results |
| `LICENSE`, `NOTICE` | Apache 2.0 text and the attribution to keep |
| `ATTRIBUTION.md`, `credits.csv.gz`, `backgrounds.csv` | Credits for every training and background photo |

## How well it works

It does well on clear, close photos and much worse on small bugs in ordinary phone shots.

| Clean iNaturalist photos never trained on | Photos | Top-1 | Top-3 |
|---|---|---|---|
| Europe's species, with the location | 19,410 | 81.2% | 91.8% |
| North America's species, with the location | 29,794 | 76.6% | 89.4% |
| All animals, no location | 43,037 | 75.5% | 88.6% |
| Groups, no location | 355 | 56.3% | 77.2% |

| Simulated phone shot, European species (300 each) | Top-1 | Top-3 |
|---|---|---|
| Large bug, cropped around it | 82.3% | 90.0% |
| Large bug, position unknown | 75.7% | 88.0% |
| **Small bug**, cropped around it | **43.0%** | 55.7% |
| **Small bug**, position unknown | **34.3%** | 45.7% |

The simulated shots are test photos pasted onto plant backgrounds. "Position unknown" means the app's own search, which tries several crops and combines them. The same generator was used in training, so these numbers flatter the model. It has not been scored on a labelled set of real phone photos.

**How far to trust a score** (no location): at 70% or more it is right in 98.0% of cases. But it also gives a name at 70% or more to 6.9% of animals it has no class for, and to 1.3% of plant photos. At 90% those fall to 0.7% and 0.3%.

## Limits

- **It names animals it does not know.** "No animal" only covers photos without one. A species outside the list often gets the name of a relative, so treat a score below 80% as "not sure".
- **Look-alikes get mixed up,** especially small aphids, *Ischnura* damselflies, bumblebees, *Vespula* wasps and *Lasius* ants.
- **Groups are weak.** The aphid group was never the first answer in 20 test photos: they get a single aphid species instead. Add related classes up if you need the group.
- **Europe and North America only.** Don't expect useful answers elsewhere.
- **Don't use it for safety decisions,** such as whether a bug is dangerous to touch or whether a bite needs treatment.
- **An answer is not a verified record.** Check identifications before adding them to a biodiversity database.

## Training

The Europe-only model (itself Google's ViT-S/16 AugReg, fine-tuned on iNaturalist photos) was trained for two more epochs on 409,967 photos of all classes at 256 px. Half the photos were pasted small onto CC0 plant backgrounds and some degraded with blur, noise and JPEG compression, to resemble crops of phone photos.

Code, full model card and logs: [github.com/krzysztofradomski/critterboard](https://github.com/krzysztofradomski/critterboard/tree/main/training/vision).

## Licence and attribution

The weights are under Apache 2.0, and commercial use is allowed. If you use or redistribute them, or a model derived from them, keep `NOTICE` and show this in your credits or documentation:

> Uses the Critterboard species model by Krzysztof Radomski (https://github.com/krzysztofradomski/critterboard), a fine-tune of Google's Vision Transformer (AugReg, Apache 2.0), trained on iNaturalist photos under CC0 and CC-BY 4.0.

Two things you should know before using it commercially. This is not legal advice.

- Google released the base weights under Apache 2.0, but trained them on ImageNet, whose own terms limit researchers to non-commercial use.
- iNaturalist photo licences are declared by the uploader, so a wrongly labelled photo is possible.

Thank you to the **12,001 photographers** whose photos made this possible. They are all named in [`ATTRIBUTION.md`](ATTRIBUTION.md).
