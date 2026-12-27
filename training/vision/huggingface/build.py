"""Assemble the Hugging Face upload folder for the shipped species model, then check it. Uploads nothing.

  # best.pth and model_int8dyn.pte: the run folder (~/runs/nh-2k-v1, backed up in private storage)
  python training/vision/huggingface/build.py --ckpt <run>/best.pth --pte <run>/model_int8dyn.pte --repo <user>/<name>

Needs the venv from training/vision/requirements.txt. Output: training/vision/huggingface/out/ (git-ignored).
"""
import argparse, csv, hashlib, json, pathlib, shutil

import timm, torch
from PIL import Image
from safetensors.torch import save_file
from timm.layers import resample_abs_pos_embed

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[2]
RUN = ROOT / "training/vision/results/nh-2k-v1"
PTE_EUROPE = ROOT / "packs/models/nh-2k-v1-europe-256-int8dyn.pte"  # what the app ships
CKPT_SHA256 = "d5296d67751e18e70d485a829c3be3b2b241dbc881dd2e0fa8dc32a3b473f44f"
PTE_NAME = "nh-2k-v1-256-int8dyn.pte"
ARCH, SIZE, OUT = "vit_small_patch16_224", 256, HERE / "out"


def build(ckpt, pte, repo):
    assert hashlib.sha256(ckpt.read_bytes()).hexdigest() == CKPT_SHA256, "not the nh-2k-v1 checkpoint"
    shutil.rmtree(OUT, ignore_errors=True)
    OUT.mkdir()
    names = [r["latin"] for r in csv.DictReader(open(RUN / "labels.csv"))]
    model = timm.create_model(ARCH, num_classes=len(names), img_size=SIZE)
    state = torch.load(ckpt, map_location="cpu", weights_only=True)
    state["pos_embed"] = resample_abs_pos_embed(state["pos_embed"], new_size=model.patch_embed.grid_size, num_prefix_tokens=1)  # as export.py does
    model.load_state_dict(state)
    save_file({k: v.contiguous() for k, v in model.state_dict().items()}, OUT / "model.safetensors", metadata={"format": "pt"})
    (OUT / "config.json").write_text(json.dumps({
        "architecture": ARCH, "num_classes": len(names), "num_features": model.num_features, "global_pool": "token",
        "model_args": {"img_size": SIZE},
        "pretrained_cfg": {
            "tag": "nh_2k_v1", "input_size": [3, SIZE, SIZE], "fixed_input_size": True, "interpolation": "bilinear", "crop_pct": 1.0, "crop_mode": "squash",
            "mean": [0.485, 0.456, 0.406], "std": [0.229, 0.224, 0.225], "num_classes": len(names), "pool_size": None,
            "first_conv": "patch_embed.proj", "classifier": "head", "license": "apache-2.0", "label_names": names},
    }, indent=1) + "\n")
    (OUT / "README.md").write_text((HERE / "README.md").read_text().replace("REPO_ID", repo))
    shutil.copy(HERE / "NOTICE", OUT)
    shutil.copy(ROOT / "packs/models/LICENSE-google-vit-apache-2.0.txt", OUT / "LICENSE")
    for f in ("labels.csv", "species.csv", "ATTRIBUTION.md", "credits.csv.gz", "backgrounds.csv", "regions.csv", "eval.json"):
        shutil.copy(RUN / f, OUT)
    shutil.copy(pte, OUT / PTE_NAME)
    shutil.copy(PTE_EUROPE, OUT)


def check():
    """The packaged timm model, loaded the way a user would, must agree with the int8 .pte."""
    from executorch.runtime import Runtime
    model = timm.create_model(f"local-dir:{OUT}", pretrained=True).eval()
    tf = timm.data.create_transform(**timm.data.resolve_model_data_config(model), is_training=False)
    names = model.pretrained_cfg["label_names"]
    pte = Runtime.get().load_program(str(OUT / PTE_NAME)).load_method("forward")
    photos, worst, right, same = sorted((ROOT / "website/public/img/species").glob("*.webp")), 0.0, 0, 0
    assert photos
    for p in photos:
        x = tf(Image.open(p).convert("RGB"))[None]
        with torch.no_grad():
            a = model(x)[0]
        b = pte.execute([x.contiguous()])[0][0]
        same += int(a.argmax() == b.argmax())
        worst = max(worst, (a.softmax(-1) - b.softmax(-1)).abs().max().item())
        hit = names[a.argmax()].replace(" ", "-").lower() == p.stem
        right += hit
        if not hit:
            print("  miss:", p.stem, "->", names[a.argmax()], f"{a.softmax(-1).max():.0%}")
    assert same >= 0.95 * len(photos), same  # int8 weights: a borderline photo may flip
    print(f"{len(photos)} photos: same answer as the int8 .pte on {same}, largest score difference {worst:.1e}; {right} named correctly (sanity check only, some may be training photos)")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--ckpt", type=pathlib.Path, required=True)
    ap.add_argument("--pte", type=pathlib.Path, required=True, help="export.py --int8-dynamic output, all classes")
    ap.add_argument("--repo", default="radomski-dev/critterboard-northern-hemisphere")
    a = ap.parse_args()
    build(a.ckpt, a.pte, a.repo)
    check()
