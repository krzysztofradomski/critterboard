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

# Critterboard species model: 1,004 European insects and arachnids

A small image classifier that names the insect or spider in a photo. It was made for [Critterboard](https://critterboard.app), a free, open-source insect-collecting game that identifies bugs on the phone without a connection. The app is planned for iOS and Android in the first quarter of 2027.

- **Model:** ViT-S/16, 22M parameters, 256×256 input
- **Classes:** 1,004 species (930 insects, 74 spiders and other arachnids), mostly the most-observed ones in Europe, named in Latin
- **Training photos:** 248,378 from iNaturalist, every one CC0 or CC BY 4.0
- **Licence:** Apache 2.0, with [required attribution](#licence-and-attribution)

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

**Crop before you classify.** The transform squashes the image to 256×256, and the model expects a roughly square crop that the bug fills. On a full phone photo with a small bug in it, results are poor.

## Files

| File | What |
|---|---|
| `model.safetensors`, `config.json` | Weights and settings for `timm` |
| `eu-1k-field-v7-256.pte` | The same model for phones: ExecuTorch, XNNPACK, fp32, exported with `executorch==1.0.1`. Input is a 1×3×256×256 float tensor scaled to 0–1 and normalised with the ImageNet mean and std; output is raw logits |
| `eu-1k-field-v7-256-int8dyn.pte` | The file the app ships: the same model with dynamic int8 weights (XNNPACK quantizer), 24 MB instead of 88 MB. Same input and output; accuracy within 0.1 points of fp32 |
| `labels.csv` | Class index, iNaturalist taxon ID and Latin name |
| `species.csv` | Class, order and family of each species |
| `LICENSE`, `NOTICE` | Apache 2.0 text and the attribution to keep |
| `ATTRIBUTION.md`, `credits.csv.gz`, `backgrounds.csv` | Credits for every training and background photo |

## How well it works

It does well on clear, close photos and much worse on small bugs in ordinary phone shots.

| Test | Top-1 | Top-3 |
|---|---|---|
| Clean iNaturalist photos never trained on (17,626) | 81.7% | 92.3% |
| Simulated phone shot, large bug, cropped around it | 81.2% | 90.0% |
| Simulated phone shot, large bug, position unknown | 78.4% | 89.0% |
| Simulated phone shot, **small bug**, cropped around it | **46.0%** | 59.6% |
| Simulated phone shot, **small bug**, position unknown | **33.8%** | 44.0% |

The simulated shots are 500 test photos, one per species, pasted onto plant backgrounds. "Position unknown" means the app's own search, which tries several crops and combines them. The same generator was used in training, so these numbers flatter the model. It has not been scored on a labelled set of real phone photos. All numbers were measured on the fp32 `.pte` file; the int8 file scores 81.7% / 92.4% on the clean photos.

**About the test photos.** The model was fine-tuned in several stages, and 6,969 of the 24,595 test photos had been used to train the first stage. The clean-photo row leaves them out; with them it would read 82.4% / 92.7%. The simulated shots use photos from the same list; re-run with only never-trained photos, they change by at most 1.6 points, which is within the noise of 500 shots.

## Limits

- **It always answers.** There is no "unknown" class. A species outside the list, or a photo with no bug at all, still gets a name, so treat a low score as "don't know".
- **Look-alikes get mixed up,** especially small aphids, *Lasius* ants, house spiders, white butterflies and *Vespula* wasps.
- **Rare classes are weak.** Fruit fly, bed bug, green peach aphid and pharaoh ant had few photos to learn from.
- **It is a European model.** Don't expect useful answers elsewhere.
- **Don't use it for safety decisions,** such as whether a bug is dangerous to touch or whether a bite needs treatment.
- **An answer is not a verified record.** Check identifications before adding them to a biodiversity database.

## Training

Google's ViT-S/16 (AugReg) was fine-tuned on the iNaturalist photos in several stages. It then had two more epochs at 256 px in which half the photos were pasted small onto CC0 plant backgrounds and degraded with blur, noise and JPEG compression, to resemble crops of phone photos. The earlier version without that step scored 82.8% on clean photos, but only 22.6% on small cropped bugs.

Code, full model card and logs: [github.com/krzysztofradomski/critterboard](https://github.com/krzysztofradomski/critterboard/tree/main/training/vision).

## Licence and attribution

The weights are under Apache 2.0, and commercial use is allowed. If you use or redistribute them, or a model derived from them, keep `NOTICE` and show this in your credits or documentation:

> Uses the Critterboard species model by Krzysztof Radomski (https://github.com/krzysztofradomski/critterboard), a fine-tune of Google's Vision Transformer (AugReg, Apache 2.0), trained on iNaturalist photos under CC0 and CC-BY 4.0.

Two things you should know before using it commercially. This is not legal advice.

- Google released the base weights under Apache 2.0, but trained them on ImageNet, whose own terms limit researchers to non-commercial use.
- iNaturalist photo licences are declared by the uploader, so a wrongly labelled photo is possible.

Thank you to the **7,101 photographers** whose photos made this possible. They are all named in [`ATTRIBUTION.md`](ATTRIBUTION.md).
