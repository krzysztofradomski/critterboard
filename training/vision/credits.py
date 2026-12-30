"""Photographer credits for a commercially licensed training set.

CC-BY requires attribution. With --old, extra photos of the model's old classes are named too; photos of
species without a class are listed as "teacher" or "unknown" (select_others.py). Writes credits.csv (one row per training photo
actually downloaded) and prints a per-licence summary.

  python credits.py --data $DATA --out results/<run>/credits.csv
"""

import argparse
import csv
from collections import Counter
from pathlib import Path


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", type=Path, required=True, help="dir with observers.tsv and commercial/")
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--old", type=Path, help="species.csv of the model being extended")
    args = ap.parse_args()
    com = args.data / "commercial"

    observers = {}
    with (args.data / "observers.tsv").open() as f:
        next(f)
        for line in f:
            oid, login, name = (line.rstrip("\n").split("\t") + ["", ""])[:3]
            observers[oid] = (login, name)

    observer_of = {}
    for line in (com / "picked.tsv").open():
        photo_id, _lic, observer, _taxon = line.rstrip("\n").split("\t")
        observer_of[photo_id] = observer

    latin = {r["taxon_id"]: r["latin"] for p in (args.old, com / "species.csv") if p for r in csv.DictReader(p.open())}
    licences, people = Counter(), set()
    args.out.parent.mkdir(parents=True, exist_ok=True)
    with (com / "images" / "manifest.csv").open() as f, args.out.open("w", newline="") as g:
        w = csv.writer(g)
        w.writerow(["photo_id", "license", "photographer", "inaturalist_login",
                    "species", "split", "source"])
        for r in csv.DictReader(f):
            login, name = observers.get(observer_of[r["photo_id"]], ("", ""))
            w.writerow([r["photo_id"], r["license"], name or login, login,
                        latin[r["taxon_id"]], r["split"],
                        f"https://www.inaturalist.org/photos/{r['photo_id']}"])
            licences[r["license"]] += 1
            people.add(login)
        for name, split in (("teachers.csv", "teacher"), ("unknown.csv", "unknown")):
            for r in csv.DictReader((com / name).open()) if (com / name).exists() else ():
                folder = f"teach/{r['group']}" if split == "teacher" else "test/unknown"
                if not (com / "images" / folder / f"{r['photo_id']}.jpg").exists():
                    continue
                login, person = observers.get(r["observer"], ("", ""))
                w.writerow([r["photo_id"], r["license"], person or login, login, r["latin"], split,
                            f"https://www.inaturalist.org/photos/{r['photo_id']}"])
                licences[r["license"]] += 1
                people.add(login)
    print(f"{sum(licences.values()):,} photos by {len(people):,} photographers: {dict(licences)}")


if __name__ == "__main__":
    main()
