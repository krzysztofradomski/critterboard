"""Species without a class: some are set aside to test with, the rest teach the model their family.

  test      30% of these species, never trained on. How often does the model name what it can't know?
            Half of them ("a") choose the cutoffs, the other half ("b") give the reported numbers.
  teachers  a few photos of each remaining species, for "some ground beetle" instead of a wrong name:
            train.py --teachers shares the target among the classes of the group.

Run after select_commercial.py has settled the classes. Writes unknown.csv and teachers.csv to $DATA/commercial.

  python select_others.py --data $DATA --old results/nh-2k-v1/species.csv --skip results/*/credits.csv.gz
"""

import argparse
import csv
import hashlib
import random
from collections import Counter, defaultdict
from pathlib import Path

from select_commercial import ALLOWED, skipped_ids
from select_species import lineage, load_taxa
from splits import split_of_observer

LEVELS = ("genus", "family", "order")
MIN_CLASSES = 3  # with fewer, the model would only learn to give a relative's name
MIN_PHOTOS = 10


def _share(text):
    return hashlib.sha256(text.encode()).digest()[0] / 256


def is_set_aside(taxon, always):
    return taxon in always or _share(f"aside:{taxon}") < 0.3


def half(taxon):
    return "a" if _share(f"half:{taxon}") < 0.5 else "b"


def earlier_species(rows, by_name, kind):
    """[(name, taxon id)] of an earlier test's animals. Subspecies count as their species, hybrids as nothing."""
    return [(r["species"], by_name[name]) for r in rows
            if r["kind"] == kind and "×" not in r["species"] and (name := " ".join(r["species"].split()[:2])) in by_name]


def group_sizes(by_id, classes):
    """How many classes each genus, family and order has. "No animal" is not in taxa.tsv."""
    sizes = Counter()
    for t in classes:
        if t in by_id:
            names = lineage(t, by_id) | {by_id[t][1]: by_id[t][2]}
            sizes.update(f"{level}-{names[level]}" for level in LEVELS if level in names)
    return sizes


def group_of(taxon, by_id, sizes):
    """The nearest group with enough classes, as "family-Carabidae", else None."""
    names = lineage(taxon, by_id)
    return next((g for level in LEVELS if level in names and sizes[g := f"{level}-{names[level]}"] >= MIN_CLASSES), None)


def split(observer):
    return split_of_observer(observer, 0, 0.10, 0.065)


def pick_teachers(rows, by_id, classes, aside, skip, per_species, total):
    sizes, photos = group_sizes(by_id, classes), defaultdict(list)
    for pid, ext, lic, _uuid, observer, taxon, grade in rows:
        if lic in ALLOWED and taxon not in classes and taxon not in aside and pid not in skip and split(observer) == "train":
            photos[taxon].append((grade != "research", pid, ext, lic, observer))
    rng, lists = random.Random(0), []
    for taxon in sorted(photos):
        if len(photos[taxon]) < MIN_PHOTOS or not (group := group_of(taxon, by_id, sizes)):
            continue
        rng.shuffle(photos[taxon])
        photos[taxon].sort(key=lambda p: p[0])  # confirmed names first
        seen, mine = Counter(), []
        for _g, pid, ext, lic, observer in photos[taxon]:
            seen[observer] += 1
            if seen[observer] <= 3 and len(mine) < per_species:
                mine.append({"photo_id": pid, "ext": ext, "license": lic, "observer": observer, "taxon_id": taxon,
                             "latin": by_id[taxon][2], "group": group})
        lists.append(mine)
    rng.shuffle(lists)
    turns = [m[k] for k in range(per_species) for m in lists if k < len(m)]
    return turns[:total]


def pick_unknown(rows, by_id, classes, aside, skip, total):
    found = [{"photo_id": pid, "ext": ext, "license": lic, "observer": observer, "taxon_id": taxon,
              "latin": by_id[taxon][2], "half": half(taxon)}
             for pid, ext, lic, _uuid, observer, taxon, grade in rows
             if grade == "research" and lic in ALLOWED and taxon in aside and taxon not in classes and pid not in skip
             and split(observer) == "test"]
    random.Random(0).shuffle(found)
    return found[:total]


def write(path, rows):
    with path.open("w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", type=Path, required=True)
    ap.add_argument("--old", type=Path, required=True)
    ap.add_argument("--skip", type=Path, nargs="*", default=[], help="photos of earlier runs and tests")
    ap.add_argument("--aside", type=Path, help="csv of an earlier test (species, kind): its unknown animals are always set aside")
    ap.add_argument("--per-species", type=int, default=30)
    ap.add_argument("--teachers", type=int, default=200000)
    ap.add_argument("--unknown", type=int, default=4000)
    args = ap.parse_args()
    com = args.data / "commercial"

    by_id, by_name = load_taxa(args.data / "taxa.tsv")
    classes = {r["taxon_id"] for p in (args.old, com / "species.csv") for r in csv.DictReader(p.open())}
    always = {t for _name, t in earlier_species(csv.DictReader(args.aside.open()), by_name, "unknown")} if args.aside else set()
    with (com / "cand.tsv").open() as f:
        rows = [r for r in (line.rstrip("\n").split("\t") for line in f) if r[5] not in classes]
    aside = {t for t in {r[5] for r in rows} if is_set_aside(t, always)}
    skip = skipped_ids(args.skip)

    teachers = pick_teachers(rows, by_id, classes, aside, skip, args.per_species, args.teachers)
    unknown = pick_unknown(rows, by_id, classes, aside, skip, args.unknown)
    assert not {r["taxon_id"] for r in teachers} & {r["taxon_id"] for r in unknown}
    write(com / "teachers.csv", teachers)
    write(com / "unknown.csv", unknown)
    print(f"teachers: {len(teachers):,} photos of {len({r['taxon_id'] for r in teachers}):,} species, "
          f"{dict(Counter(r['group'].split('-')[0] for r in teachers))}")
    print(f"unknown animals: {len(unknown):,} photos of {len({r['taxon_id'] for r in unknown}):,} species, "
          f"{dict(Counter(r['half'] for r in unknown))}")


if __name__ == "__main__":
    main()
