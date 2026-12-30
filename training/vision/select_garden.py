"""Choose candidates for new classes: the most-seen insects, arachnids and land snails the model lacks.

It extends a Northern Hemisphere model (--old, its species.csv). Photos of the old classes are fetched
again from that run's credits.csv.gz, so only the rest goes through the photo steps here. More candidates
than needed are kept, because some turn out to have too few free photos (select_commercial.py --quota).

Input  (stream_garden.sh)
  taxa.tsv, region_counts.tsv   taxon_id, europe, north_america
  garden_obs.tsv                obs_uuid, observer_id, taxon_id, quality_grade, region (E/N/O), lat, lon, month
Output
  species.csv                   candidates, with how often each is seen on either continent
  eu_obs.tsv                    observations to look for free photos of: candidates, --more classes and every
                                other species (for the unknown-animal test and teachers, select_others.py)
  to_class.tsv, regions.csv     which class a taxon counts as; where each class is seen

  python select_garden.py --data $DATA --old results/nh-2k-v1/species.csv --more $DATA/more.txt
"""

import argparse
import csv
import random
from collections import Counter
from pathlib import Path

from select_species import load_taxa, lineage

HERE = Path(__file__).parent
ARTHROPODS = {"47158", "47119"}  # Insecta, Arachnida
LAND_SNAILS = "Stylommatophora"  # the order of nearly all land snails and slugs; the rest live in water


def read_list(path):
    lines = (line.split(",")[0].strip() for line in path.read_text().splitlines())
    return [n for n in lines if n and not n.startswith("#")]


def class_of(taxon, by_id, classes, groups):
    """The taxon's own class, else its nearest group, else None."""
    if taxon in classes:
        return taxon
    return next((a for a in reversed(by_id[taxon][0].split("/")) if a in groups), None)


def taxon_of(taxon, by_id, classes, groups):
    """As class_of, but a species without a class stands for itself."""
    return class_of(taxon, by_id, classes, groups) or (taxon if by_id[taxon][1] == "species" else None)


def candidates(eu, na, old, by_id, groups, n_eu, n_na, n_snails):
    """Most-seen missing species of Europe, then of North America, then land snails. Species inside a
    group (aphids, thrips) stay in it: they are there because a photo can't tell them apart."""
    snails = {t for t, (_a, rank, name) in by_id.items() if rank == "order" and name == LAND_SNAILS}
    missing = [t for t in eu.keys() | na.keys()
               if by_id[t][1] == "species" and t not in old and class_of(t, by_id, old, groups) is None]
    bugs = [t for t in missing if ARTHROPODS & set(by_id[t][0].split("/"))]
    land = [t for t in missing if snails & set(by_id[t][0].split("/"))]

    def top(taxa, seen, n):
        return sorted((t for t in taxa if seen(t)), key=lambda t: (-seen(t), int(t)))[:n]

    return list(dict.fromkeys([*top(bugs, lambda t: eu.get(t, 0), n_eu), *top(bugs, lambda t: na.get(t, 0), n_na),
                               *top(land, lambda t: eu.get(t, 0) + na.get(t, 0), n_snails)]))


def sample(rows, to_class, totals, limit, groups, rng):
    """Rows of the wanted classes, randomly thinned to about limit(class) each."""
    for uuid, observer, taxon, grade, region, *_ in rows:
        c = to_class.get(taxon)
        if c is None or (region == "O" and c not in groups):
            continue
        if rng.random() * totals[c] < limit(c):
            yield uuid, observer, c, grade


def group_ids(taxa_tsv: Path, names):
    # Family and order names are unique among the taxa streamed; genera can also exist as subgenera.
    ids = {}
    with taxa_tsv.open() as f:
        for line in f:
            t, anc, _lvl, rank, name, active = line.rstrip("\n").split("\t")
            if name in names and active == "true" and rank in ("order", "family", "genus") and ARTHROPODS & set(anc.split("/")):
                assert name not in ids, name
                ids[name] = t
    if missing := names - set(ids):
        raise SystemExit(f"groups not in taxa.tsv: {missing}")
    return set(ids.values())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", type=Path, required=True)
    ap.add_argument("--old", type=Path, required=True, help="species.csv of the model being extended")
    ap.add_argument("--europe", type=int, default=1800, help="candidates, not classes: see select_commercial.py --quota")
    ap.add_argument("--north-america", type=int, default=1000)
    ap.add_argument("--snails", type=int, default=400)
    ap.add_argument("--more", type=Path, help="taxon ids of old classes that get extra photos, one per line")
    ap.add_argument("--max-obs", type=int, default=12000, help="observations per candidate")
    ap.add_argument("--other-obs", type=int, default=2000, help="observations per species without a class")
    args = ap.parse_args()

    by_id, _ = load_taxa(args.data / "taxa.tsv")
    with args.old.open() as f:
        old = {r["taxon_id"] for r in csv.DictReader(f)}
    eu, na = {}, {}
    with (args.data / "region_counts.tsv").open() as f:
        for line in f:
            t, e, n = line.split()
            eu[t], na[t] = int(e), int(n)
    groups = group_ids(args.data / "taxa.tsv", set(read_list(HERE / "garden_groups.txt")))
    assert groups <= old, "the model being extended has every group as a class"
    more = set(args.more.read_text().split()) if args.more else set()

    new = candidates(eu, na, old, by_id, groups, args.europe, args.north_america, args.snails)
    own = set(new) | old
    to_class = {t: c for t in eu if (c := class_of(t, by_id, own, groups))}
    with (args.data / "to_class.tsv").open("w") as f:
        f.writelines(f"{t}\t{c}\n" for t, c in to_class.items())
    wanted = {t: c for t in eu if (c := taxon_of(t, by_id, own, groups)) and (c not in old or c in more)}

    def rows():
        with (args.data / "garden_obs.tsv").open() as f:
            for line in f:
                yield line.rstrip("\n").split("\t")

    totals = Counter()
    for _u, _o, t, _g, region, *_ in rows():
        if (c := wanted.get(t)) and (region != "O" or c in groups):
            totals[c] += 1

    e_sum, n_sum = Counter(), Counter()
    for t, c in to_class.items():
        e_sum[c] += eu[t]
        n_sum[c] += na[t]
    with (args.data / "species.csv").open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["taxon_id", "latin", "class", "order", "family", "obs_count", "forced", "europe", "north_america", "snail"])
        for t in new:
            lin = lineage(t, by_id)
            w.writerow([t, by_id[t][2], lin.get("class", ""), lin.get("order", ""), lin.get("family", ""), totals[t], 0,
                        e_sum[t], n_sum[t], int(lin.get("order") == LAND_SNAILS)])
    # Where each class lives, for the app's location prior.
    with (args.data / "regions.csv").open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["taxon_id", "europe", "north_america"])
        w.writerows([c, e_sum[c], n_sum[c]] for c in [*sorted(old, key=int), *new])

    classes, kept = own, Counter()
    with (args.data / "eu_obs.tsv").open("w") as out:
        for r in sample(rows(), wanted, totals, lambda c: args.max_obs if c in classes else args.other_obs, groups, random.Random(0)):
            out.write("\t".join(r) + "\n")
            kept[r[2] in classes] += 1
    print(f"{len(new)} candidates, {len(totals.keys() - own)} species without a class; observations kept: "
          f"{kept[True]:,} and {kept[False]:,}")


if __name__ == "__main__":
    main()
