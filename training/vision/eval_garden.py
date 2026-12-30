"""Score a Northern Hemisphere checkpoint: old classes, new classes, plant-only photos and
animals it has no class for, plus the effect of the location prior.

  python eval_garden.py --data $DATA/merged --ckpt runs/nh/best.pth --old results/field-v7/species.csv \
      --regions $DATA/regions.csv --unknown $DATA/unknown \
      --credits results/commercial-1k-v1/credits.csv.gz results/household-v3/credits.csv.gz \
      --backgrounds ~/vdata-v7/backgrounds $DATA/backgrounds --out runs/nh/eval.json

Old test photos an earlier run trained on are left out (overlap_eval.py), and so are plant photos
by photographers whose other plant photos were trained on.
"""

import argparse
import csv
import json
from pathlib import Path

import timm
import torch
from torch.utils.data import DataLoader

from overlap_eval import trained_ids
from train import Photos, eval_tf, fit_positions, load_species, pick_device

THRESHOLDS = (0.33, 0.5, 0.7, 0.9)


def accepts(probs, threshold, no_animal):
    """Photos the app would put a name on: a confident answer other than "no animal"."""
    conf, top = probs.max(1)
    return (conf >= threshold) & (top != no_animal)


def apply_prior(probs, region_counts, floor=0.05):
    """Shrink classes never recorded in the region; the app does the same with regions.csv."""
    q = probs * torch.where(region_counts > 0, 1.0, floor)
    return q / q.sum(1, keepdim=True)


@torch.no_grad()
def predict(model, items, size, device, workers):
    data = Photos.__new__(Photos)
    data.tf, data.items = eval_tf(size), items
    out = [torch.softmax(model(x.to(device)).float(), 1).cpu()
           for x, _ in DataLoader(data, batch_size=128, num_workers=workers)]
    return torch.cat(out), torch.tensor([y for _, y in items])


def known(probs, y, no_animal, genus):
    top = probs.topk(3, 1).indices
    hit = top[:, 0] == y
    res = {"n": len(y), "top1": hit.float().mean().item(),
           "top3": (top == y[:, None]).any(1).float().mean().item(),
           "genus_top1": sum(genus[a] == genus[b] for a, b in zip(top[:, 0].tolist(), y.tolist())) / len(y)}
    for t in THRESHOLDS:
        a = accepts(probs, t, no_animal)
        res[f"accept@{t}"] = a.float().mean().item()
        res[f"precision@{t}"] = hit[a].float().mean().item()
    return res


def unknown(probs, no_animal):
    return {"n": len(probs)} | {f"false_accept@{t}": accepts(probs, t, no_animal).float().mean().item() for t in THRESHOLDS}


def rounded(x):
    return {k: rounded(v) for k, v in x.items()} if isinstance(x, dict) else round(x, 4) if isinstance(x, float) else x


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", type=Path, required=True)
    ap.add_argument("--ckpt", type=Path, required=True)
    ap.add_argument("--old", type=Path, required=True)
    ap.add_argument("--regions", type=Path, required=True)
    ap.add_argument("--unknown", type=Path, required=True, help="folder of <photo_id>.jpg")
    ap.add_argument("--credits", type=Path, nargs="+", required=True)
    ap.add_argument("--backgrounds", type=Path, nargs="+", required=True)
    ap.add_argument("--garden", type=Path, help="text file: garden species scored on their own")
    ap.add_argument("--arch", default="vit_small_patch16_224")
    ap.add_argument("--size", type=int, default=256)
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--out", type=Path, required=True)
    args = ap.parse_args()

    species = load_species(args.data)
    names = [r["latin"] for r in species]
    genus = [n.split()[0] for n in names]
    no_animal = names.index("No animal")
    old = {r["taxon_id"] for r in csv.DictReader(args.old.open())}
    is_old = torch.tensor([r["taxon_id"] in old for r in species])
    is_group = torch.tensor([" " not in n for n in names])
    regions = {r["taxon_id"]: (int(r["europe"]), int(r["north_america"])) for r in csv.DictReader(args.regions.open())}
    eu, na = (torch.tensor([regions.get(r["taxon_id"], (1, 1))[i] for r in species]) for i in (0, 1))

    device = pick_device()
    model = timm.create_model(args.arch, num_classes=len(species), dynamic_img_size=True)
    model.load_state_dict(fit_positions(torch.load(args.ckpt, map_location="cpu", weights_only=True), model))
    model.eval().to(device)

    earlier = trained_ids(args.credits)
    trained_people, person = set(), {}
    for b in args.backgrounds:
        for r in csv.DictReader((b / "manifest.csv").open()):
            person[r["photo_id"]] = r["observer"]
            if r["split"] == "train":
                trained_people.add(r["observer"])
    items = []
    for path, y in Photos(args.data, "test", species, None).items:
        if y == no_animal and person[path.stem] in trained_people:
            continue
        if path.stem in earlier:
            continue
        items.append((path, y))
    p, y = predict(model, items, args.size, device, args.workers)
    pu, _ = predict(model, [(f, -1) for f in sorted(args.unknown.glob("*.jpg"))], args.size, device, args.workers)

    animal, old_y = y != no_animal, is_old[y]
    group_y = is_group[y]
    report = {
        "all_animals": known(p[animal], y[animal], no_animal, genus),
        "old_classes": known(p[old_y], y[old_y], no_animal, genus),
        "new_species": known(p[animal & ~old_y & ~group_y], y[animal & ~old_y & ~group_y], no_animal, genus),
        "groups": known(p[group_y], y[group_y], no_animal, genus),
        "plants_only": unknown(p[~animal], no_animal),
        "unknown_animals": unknown(pu, no_animal),
    }
    if args.garden:
        want = {line.strip() for line in args.garden.read_text().splitlines()}
        g = torch.tensor([n in want for n in names])[y]
        report["garden_species"] = known(p[g], y[g], no_animal, genus)
    # Old photos are European; a new class is scored in the region it is seen in most.
    in_na = ~old_y & (na[y] >= eu[y])
    q = torch.where(in_na[:, None], apply_prior(p, na), apply_prior(p, eu))
    report["with_location_prior"] = {
        "old_classes": known(q[old_y], y[old_y], no_animal, genus),
        "new_species": known(q[animal & ~old_y & ~group_y], y[animal & ~old_y & ~group_y], no_animal, genus),
    }
    # What each Critterboard pack gets: its own species, with its own region's prior.
    report["packs"] = {name: known(apply_prior(p, seen)[own], y[own], no_animal, genus)
                       for name, seen in (("europe", eu), ("north_america", na))
                       for own in [animal & (seen[y] >= 100)]}
    by = {}
    for t, hit in zip(y.tolist(), (p.argmax(1) == y).tolist()):
        by.setdefault(names[t], []).append(hit)
    report["weakest"] = {n: f"{sum(h)}/{len(h)}" for n, h in
                         sorted(by.items(), key=lambda kv: sum(kv[1]) / len(kv[1])) if len(h) >= 8}
    report["weakest"] = dict(list(report["weakest"].items())[:40])
    args.out.write_text(json.dumps(rounded(report), indent=1))
    print(json.dumps(rounded(report), indent=1))


if __name__ == "__main__":
    main()
