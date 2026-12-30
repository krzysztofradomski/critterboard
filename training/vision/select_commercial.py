"""Sample a commercially usable training set (CC0 + CC-BY photos only).

Input  $DATA/species.csv, $DATA/commercial/cand.tsv (stream_commercial_photos.sh)
       $DATA/observers.tsv (optional, observer_id -> login, name; for credits)
Output $DATA/commercial/{species.csv, sampled.tsv, photos.tsv} — the same
       layout download.py / train.py expect, so the rest of the pipeline is
       unchanged when run with --data $DATA/commercial.

Photo licences:
  CC0    no conditions.
  CC-BY  commercial use allowed with attribution -> credits.csv lists every
         photographer; ship it (or a link to it) with the app.
  Excluded: any NC (non-commercial), ND (no derivatives) and SA (share-alike:
  could require the model itself to be released under CC-BY-SA).

When a model is extended (select_garden.py): --quota settles the classes, --skip keeps photos of earlier
runs and tests out, and --more adds training photos to old classes that are often confused.
"""

import argparse
import csv
import gzip
import random
from collections import defaultdict
from pathlib import Path

from splits import split_of_observer

ALLOWED = {"CC0", "CC-BY"}


def skipped_ids(paths):
    """Photo ids in credits.csv.gz files or other csv files with a photo_id column."""
    ids = set()
    for p in paths:
        with (gzip.open if p.suffix == ".gz" else open)(p, "rt") as f:
            ids |= {r["photo_id"] for r in csv.DictReader(f)}
    return ids


def quota_cut(species, enough, europe, north_america):
    """The most-seen species of each continent that have enough photos, and every such snail."""
    ok = [s for s in species if s["taxon_id"] in enough]
    keep = {s["taxon_id"] for s in ok if s["snail"] == "1"}
    for region, n in (("europe", europe), ("north_america", north_america)):
        seen = [s for s in ok if s["snail"] != "1" and int(s[region])]
        keep |= {s["taxon_id"] for s in sorted(seen, key=lambda s: -int(s[region]))[:n]}
    return [s["taxon_id"] for s in ok if s["taxon_id"] in keep]


def pick(by_observer, n, per_observer, rng):
    """[(photo, observer)], at most n, a few per photographer. Research grade first (the labels are
    confirmed); needs-ID photos only top up."""
    observers = list(by_observer)
    rng.shuffle(observers)
    observers.sort(key=lambda o: min(by_observer[o])[0])
    picked = []
    for o in observers:
        rows = by_observer[o]
        rng.shuffle(rows)
        rows.sort(key=lambda r: r[0])
        picked += [(r[1:], o) for r in rows[:per_observer]]
        if len(picked) >= n:
            break
    return picked[:n]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", type=Path, required=True)
    ap.add_argument("--top", type=int, default=0, help="keep the first N species (by observation rank) with enough photos; 0 = all")
    ap.add_argument("--min-photos", type=int, default=0, help="skip species with fewer usable photos")
    ap.add_argument("--per-species", type=int, default=400)
    ap.add_argument("--max-per-observer", type=int, default=3)
    ap.add_argument("--test-frac", type=float, default=0.10, help="share of photographers held out for test")
    ap.add_argument("--val-frac", type=float, default=0.065, help="share of photographers held out for validation")
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--quota", type=int, nargs=2, metavar=("EUROPE", "NORTH_AMERICA"),
                    help="new classes per continent, plus every land snail with enough photos")
    ap.add_argument("--skip", type=Path, nargs="*", default=[], help="credits.csv.gz or other csv: photos not to use")
    ap.add_argument("--more", type=Path, help="taxon ids of old classes that get extra training photos")
    ap.add_argument("--more-photos", type=int, default=150, help="extra photos per --more class")
    args = ap.parse_args()
    rng = random.Random(args.seed)
    out = args.data / "commercial"

    species = list(csv.DictReader((args.data / "species.csv").open()))
    skip = skipped_ids(args.skip)
    by_species = defaultdict(lambda: defaultdict(list))  # taxon -> observer -> rows
    for line in (out / "cand.tsv").open():
        photo_id, ext, lic, uuid, observer, taxon, grade = line.rstrip("\n").split("\t")
        if lic in ALLOWED and photo_id not in skip:
            by_species[taxon][observer].append((grade != "research", photo_id, ext, lic, uuid))

    # 1. Pick photos per species (observer-capped), in observation-rank order.
    chosen = []  # (species row, picked)
    for s in species:
        taxon = s["taxon_id"]
        picked = pick(by_species[taxon], args.per_species, args.max_per_observer, rng)
        if len(picked) < args.min_photos:
            if s.get("forced") == "1":
                print(f"forced species dropped, {len(picked)} photos: {s['latin']}")
            continue
        chosen.append((s, picked))
        if args.top and len(chosen) >= args.top:
            break

    if args.quota:
        keep = set(quota_cut(species, {s["taxon_id"] for s, _ in chosen}, *args.quota))
        chosen = [(s, picked) for s, picked in chosen if s["taxon_id"] in keep]

    # Training photographers only, so the old classes are tested on the same photos as before.
    # ponytail: a photographer can have 3 photos here on top of 3 in the earlier run; credits.csv.gz has no observer id.
    extra = []
    for taxon in args.more.read_text().split() if args.more else []:
        train = {o: rows for o, rows in by_species[taxon].items()
                 if split_of_observer(o, args.seed, args.test_frac, args.val_frac) == "train"}
        extra.append(({"taxon_id": taxon, "latin": f"extra for {taxon}"}, pick(train, args.more_photos, args.max_per_observer, rng)))

    # 2. Write the class list and the observer-grouped split.
    with (out / "species.csv").open("w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(species[0].keys()))
        w.writeheader()
        w.writerows(s for s, _ in chosen)

    counts = []
    with (out / "sampled.tsv").open("w") as fs, (out / "photos.tsv").open("w") as fp, \
            (out / "picked.tsv").open("w") as fk:
        for s, picked in [*chosen, *extra]:
            taxon = s["taxon_id"]
            split_of = {o: split_of_observer(o, args.seed, args.test_frac, args.val_frac) for _, o in picked}
            for (photo_id, ext, lic, uuid), o in picked:
                fs.write(f"{uuid}\t{taxon}\t{split_of[o]}\n")
                fp.write(f"{photo_id}\t{ext}\t{lic}\t{uuid}\n")
                fk.write(f"{photo_id}\t{lic}\t{o}\t{taxon}\n")
            if s in species:
                counts.append((len(picked), s["latin"]))

    split_counts = defaultdict(int)
    for line in (out / "sampled.tsv").open():
        split_counts[line.rstrip("\n").split("\t")[2]] += 1
    print("split (photos):", dict(split_counts))
    counts.sort()
    total = sum(c for c, _ in counts)
    print(f"{total:,} photos for {len(counts)} species (CC0 + CC-BY only)")
    print("fewest:", ", ".join(f"{name} ({c})" for c, name in counts[:10]))
    print(f"species below 100 photos: {sum(1 for c, _ in counts if c < 100)}")
    print(f"deepest rank used: {species.index(chosen[-1][0]) + 1} of {len(species)} candidates")


if __name__ == "__main__":
    main()
