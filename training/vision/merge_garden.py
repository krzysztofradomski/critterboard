"""Join the photos of the model being extended, the new classes and a "no animal" class into one training folder.

Only symlinks, no copies. A new photo of an old class joins the ones already there; --more folders (the Danish
photos) add photos to known classes only. images/teach holds teacher photos by group (select_others.py). The no-animal class (taxon id 0) is the plant photos of
fetch_backgrounds.py; its train part is also the background folder for field shots.

  python merge_garden.py --old $DATA/old --new $DATA/commercial --more $DATA/arter \
      --taxa $DATA/taxa.tsv --backgrounds $DATA/backgrounds --out $DATA/merged
"""

import argparse
import csv
from pathlib import Path

from select_species import lineage, load_taxa

NO_ANIMAL = {"taxon_id": "0", "latin": "No animal", "class": "", "order": "", "family": "", "obs_count": "0", "forced": "1"}


def link(dest, src):
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.unlink(missing_ok=True)
    dest.symlink_to(src.resolve())


def merge(old, new, backgrounds, out, more=()):
    rows = []
    for root in (old, new):
        with (root / "species.csv").open() as f:
            rows += list(csv.DictReader(f))
    rows.append(NO_ANIMAL)
    for key in ("taxon_id", "latin"):
        seen = set()
        if twice := [r[key] for r in rows if r[key] in seen or seen.add(r[key])]:
            raise ValueError(f"classes present twice: {twice}")

    known = {r["taxon_id"] for r in rows}
    for root in (old, new, *more):
        for d in (root / "images").glob("*/*"):
            if d.name in known or d.parent.name == "teach":
                for p in d.glob("*.jpg"):
                    link(out / "images" / d.parent.name / d.name / p.name, p)
    for root in backgrounds:
        for p in root.glob("*/*.jpg"):
            link(out / "images" / p.parent.name / "0" / p.name, p)

    write_species(rows, out / "species.csv")
    return rows


def renew_families(rows, taxa: Path):
    """Families get split between rounds. The teacher groups use today's, so the classes must too."""
    by_id, changed = load_taxa(taxa)[0], []
    for r in rows:
        if r["taxon_id"] in by_id:
            names = lineage(r["taxon_id"], by_id) | {by_id[r["taxon_id"]][1]: by_id[r["taxon_id"]][2]}
            for level in ("order", "family"):
                if (now := names.get(level, "")) != r[level]:
                    changed.append(f"{r['latin']}: {r[level]} -> {now}")
                    r[level] = now
    return changed


def write_species(rows, path: Path):
    with path.open("w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(NO_ANIMAL), extrasaction="ignore")  # new species also say where they are common
        w.writeheader()
        w.writerows(rows)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--old", type=Path, required=True)
    ap.add_argument("--new", type=Path, required=True)
    ap.add_argument("--backgrounds", type=Path, nargs="*", default=[])
    ap.add_argument("--more", type=Path, nargs="*", default=[], help="folders with more photos of known classes")
    ap.add_argument("--taxa", type=Path, required=True, help="iNaturalist's taxa.tsv, for the current families")
    ap.add_argument("--out", type=Path, required=True)
    args = ap.parse_args()
    rows = merge(args.old, args.new, args.backgrounds, args.out, args.more)
    print("families renewed:", renew_families(rows, args.taxa))
    write_species(rows, args.out / "species.csv")
    for split in ("train", "val", "test", "teach"):
        if not (args.out / "images" / split).exists():
            continue
        dirs = [d for d in (args.out / "images" / split).iterdir()]
        print(split, len(dirs), "classes,", sum(len(list(d.glob("*.jpg"))) for d in dirs), "photos")
    print(len(rows), "classes")


if __name__ == "__main__":
    main()
