"""Which changes are worth a full training? Try each on 300 often confused species first.

  python trials.py confused --data $DATA/old --run runs/nh-2k-v1 --out $DATA                  # confused.csv, more.txt
  python trials.py make --data $DATA/merged --confused $DATA/confused.csv --old results/nh-2k-v1/species.csv --out $DATA/trial
  python trials.py score --data $DATA/trial/320 --unknown $DATA/commercial --old ... --run runs/t0 runs/t1 ... --out trials.json

make writes the same photos twice, 320 and 224 px, so photo size is one of the things to compare. All trials
are scored on the same 320 px photos: by validation photographers, and the half of the unknown animals that also
chooses the cutoffs. The final test photos stay out of it. named@3%: known photos named, and rightly, at the cutoff that puts
a name on 3% of the unknown animals.
"""

import argparse
import csv
import json
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import torch
from PIL import Image

from app_eval import load_model, named_at, read_csv
from eval_garden import predict
from select_others import MIN_CLASSES
from train import Photos, pick_device

SMALL = 224


def rank_confused(species, y, top):
    """Species by how often a relative (same family) is named instead, most confused first."""
    n, wrong = Counter(y.tolist()), Counter()
    for a, b in zip(y.tolist(), top.tolist()):
        wrong[a] += a != b and species[a]["family"] == species[b]["family"] != ""
    rows = [{"taxon_id": s["taxon_id"], "latin": s["latin"], "n": n[i], "relative": wrong[i]}
            for i, s in enumerate(species) if n[i] and " " in s["latin"] and s["taxon_id"] != "0"]
    return sorted(rows, key=lambda r: -r["relative"] / (r["n"] + 5))  # + 5: a few photos prove little


def trial_species(species, confused, old, n):
    """n old and n new species, genus by genus from the most confused one, and "No animal"."""
    relative, genera = {r["taxon_id"]: int(r["relative"]) for r in confused}, defaultdict(list)
    for s in species:
        if s["taxon_id"] != "0" and " " in s["latin"]:
            genera[s["latin"].split()[0]].append(s)
    picked, count = [], Counter()
    for members in sorted(genera.values(), key=lambda m: -sum(relative.get(s["taxon_id"], 0) for s in m)):
        for s in sorted(members, key=lambda s: s["taxon_id"] not in old):
            kind = s["taxon_id"] in old
            if count[kind] < n:
                count[kind] += 1
                picked.append(s)
    return picked + [s for s in species if s["taxon_id"] == "0"]


def shrink(job):
    src, dest = job
    if not dest.exists():
        img = Image.open(src).convert("RGB")
        k = min(1, SMALL / min(img.size))
        tmp = dest.with_suffix(".part")
        img.resize((round(img.width * k), round(img.height * k)), Image.LANCZOS).save(tmp, "JPEG", quality=90)
        tmp.rename(dest)


def make(merged, species, out, workers=None):
    ids, names = {s["taxon_id"] for s in species}, Counter()
    for s in species:
        names.update({f"genus-{s['latin'].split()[0]}", f"family-{s['family']}", f"order-{s['order']}"})
    jobs = []
    for d in sorted((merged / "images").glob("*/*")):
        split = d.parent.name
        if not (names[d.name] >= MIN_CLASSES if split == "teach" else d.name in ids):
            continue
        for size in ("320", str(SMALL)):
            dest = out / size / "images" / split / d.name
            if size == "320" or split in ("val", "test"):
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.is_symlink() or dest.symlink_to(d.resolve())
            else:
                dest.mkdir(parents=True, exist_ok=True)
                jobs += [(p, dest / p.name) for p in d.glob("*.jpg")]
    with ThreadPoolExecutor(workers) as pool:
        list(pool.map(shrink, jobs))  # Pillow resizes and saves outside the lock
    for size in ("320", str(SMALL)):
        with (out / size / "species.csv").open("w", newline="") as f:
            w = csv.DictWriter(f, fieldnames=list(species[0]))
            w.writeheader()
            w.writerows(species)


def cmd_confused(args):
    device = pick_device()
    species = read_csv(args.run[0] / "species.csv")
    items = Photos(args.data, "val", species, None).items
    probs, y = predict(load_model(args.run[0], args.arch, device), items, 256, device, args.workers)
    rows = rank_confused(species, y, probs.argmax(1))
    with (args.out / "confused.csv").open("w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)
    (args.out / "more.txt").write_text("".join(r["taxon_id"] + "\n" for r in rows[: args.n]))
    print(f"{len(items)} photos, {(probs.argmax(1) == y).float().mean():.1%} right; most confused:", [r["latin"] for r in rows[:10]])


def cmd_make(args):
    old = {r["taxon_id"] for r in read_csv(args.old)}
    species = trial_species(read_csv(args.data / "species.csv"), read_csv(args.confused), old, args.n)
    make(args.data, species, args.out, args.workers)
    print(len(species), "classes,", {p.name: sum(1 for _ in p.glob("*/*.jpg")) for p in sorted((args.out / "224/images").iterdir())})


def cmd_score(args):
    device, old = pick_device(), {r["taxon_id"] for r in read_csv(args.old)}
    half = {r["photo_id"] for r in read_csv(args.unknown / "unknown.csv") if r["half"] == "a"}
    unknown_items = [(p, 0) for p in sorted((args.unknown / "images/test/unknown").glob("*.jpg")) if p.stem in half]
    result = {}
    for run in args.run:
        species = read_csv(run / "species.csv")
        model, items = load_model(run, args.arch, device), Photos(args.data, "val", species, None).items
        items = [(p, y) for p, y in items if species[y]["taxon_id"] != "0"]
        (known, y), (unknown, _) = (predict(model, i, 256, device, args.workers) for i in (items, unknown_items))
        animal = torch.tensor([s["taxon_id"] != "0" for s in species])
        right, is_old = known.argmax(1) == y, torch.tensor([species[i]["taxon_id"] in old for i in y.tolist()])
        sure, wrong = (known * animal).amax(1), (unknown * animal).amax(1)
        res = {"photos": len(y), "unknown": len(wrong), "first": right.float().mean().item(), "first_old": right[is_old].float().mean().item(),
               "first_new": right[~is_old].float().mean().item()}
        res |= {f"named@{r:.0%}": named_at(sure.numpy(), right.numpy(), wrong.numpy(), r) for r in (0.01, 0.03, 0.05)}
        result[run.name] = {k: round(v, 4) for k, v in res.items()}
        print(run.name, json.dumps(result[run.name]), flush=True)
    args.out.write_text(json.dumps(result, indent=1))


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    a, b, c = (sub.add_parser(n) for n in ("confused", "make", "score"))
    a.add_argument("--n", type=int, default=100, help="species that get extra photos")
    b.add_argument("--n", type=int, default=150, help="old species, and as many new ones")
    b.add_argument("--confused", type=Path, required=True)
    c.add_argument("--unknown", type=Path, required=True, help="folder with unknown.csv and its photos (select_others.py)")
    for p in (a, b, c):
        p.add_argument("--data", type=Path, required=True)
        p.add_argument("--out", type=Path, required=True)
        p.add_argument("--workers", type=int, default=8)
    for p in (a, c):
        p.add_argument("--run", type=Path, nargs="+", required=True)
        p.add_argument("--arch", default="vit_small_patch16_224")
    for p in (b, c):
        p.add_argument("--old", type=Path, required=True)
    args = ap.parse_args()
    {"confused": cmd_confused, "make": cmd_make, "score": cmd_score}[args.cmd](args)


if __name__ == "__main__":
    main()
