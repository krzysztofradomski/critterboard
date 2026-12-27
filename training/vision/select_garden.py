"""Choose the classes a Northern Hemisphere model adds to eu-1k-field-v7.

New classes = North America's most-observed insects and arachnids + garden_species.txt +
garden_groups.txt, minus the species v7 already has. v7's own photos are reused as they are
(merge_garden.py), so only the new classes go through the photo steps.

Input  (stream_garden.sh)
  taxa.tsv, region_counts.tsv   taxon_id, europe, north_america   (all taxa, v7's too)
  garden_obs.tsv                obs_uuid, observer_id, taxon_id, quality_grade, region (E/N/O)
Output (the layout stream_commercial_photos.sh and select_commercial.py read)
  species.csv                   the new classes, forced ones first
  eu_obs.tsv                    their observations, thinned to --max-obs per class, plus ~--unknown
                                of species without a class, as taxon "unknown": test photographers
                                only, to measure how often the model names what it can't know

  python select_garden.py --data $DATA --old results/field-v7/species.csv --top 1000
"""

import argparse
import csv
import random
from collections import Counter
from pathlib import Path

from select_species import load_taxa, lineage
from splits import split_of_observer

HERE = Path(__file__).parent
ARTHROPODS = {"47158", "47119"}  # Insecta, Arachnida


def read_list(path):
    lines = (line.split(",")[0].strip() for line in path.read_text().splitlines())
    return [n for n in lines if n and not n.startswith("#")]


def choose_classes(na_counts, old, forced, groups, rankable, top):
    """Forced species, then groups, then the North American top N; v7's species use up a rank."""
    ranked = sorted((t for t in na_counts if rankable(t)), key=lambda t: -na_counts[t])[:top]
    return [t for t in dict.fromkeys([*forced, *groups, *ranked]) if t not in old]


def class_of(taxon, by_id, classes, groups):
    """The taxon's own class, else its nearest group, else None."""
    if taxon in classes:
        return taxon
    return next((a for a in reversed(by_id[taxon][0].split("/")) if a in groups), None)


def sample(rows, to_class, totals, max_obs, groups, rng):
    """Rows of the chosen classes, randomly thinned to about max_obs per class."""
    for uuid, observer, taxon, grade, region in rows:
        c = to_class.get(taxon)
        if c is None or (region == "O" and c not in groups):
            continue
        if rng.random() * totals[c] < max_obs:
            yield uuid, observer, c, grade


def unknowns(rows, to_class, chance, rng):
    """Research-grade observations of species without a class, by test photographers only."""
    for uuid, observer, taxon, grade, region in rows:
        if taxon not in to_class and grade == "research" and region != "O" \
                and split_of_observer(observer, 0, 0.10, 0.065) == "test" and rng.random() < chance:
            yield uuid, observer, "unknown", grade


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", type=Path, required=True)
    ap.add_argument("--old", type=Path, required=True, help="species.csv of the model being extended")
    ap.add_argument("--top", type=int, default=1000)
    ap.add_argument("--max-obs", type=int, default=12000)
    ap.add_argument("--unknown", type=int, default=8000)
    args = ap.parse_args()

    by_id, by_name = load_taxa(args.data / "taxa.tsv")
    with args.old.open() as f:
        old = {r["taxon_id"] for r in csv.DictReader(f)}
    eu, na = {}, {}
    with (args.data / "region_counts.tsv").open() as f:
        for line in f:
            t, e, n = line.split()
            eu[t], na[t] = int(e), int(n)

    species_names, group_names = read_list(HERE / "garden_species.txt"), set(read_list(HERE / "garden_groups.txt"))
    missing = [n for n in species_names if n not in by_name]
    # Family and order names are unique among the taxa streamed; genera can also exist as subgenera.
    group_ids = {}
    with (args.data / "taxa.tsv").open() as f:
        for line in f:
            t, anc, _lvl, rank, name, active = line.rstrip("\n").split("\t")
            if name in group_names and active == "true" and rank in ("order", "family", "genus") \
                    and ARTHROPODS & set(anc.split("/")):
                assert name not in group_ids, name
                group_ids[name] = t
    missing += group_names - set(group_ids)
    if missing:
        raise SystemExit(f"names not in taxa.tsv: {missing}")
    groups = set(group_ids.values())

    def rankable(t):
        return by_id[t][1] == "species" and bool(ARTHROPODS & set(by_id[t][0].split("/")))

    forced = [by_name[n] for n in species_names]
    new = choose_classes(na, old, forced, list(group_ids.values()), rankable, args.top)
    # v7's species keep their own class: without this their photos would also train their group.
    own = set(new) | old
    to_class = {t: c for t in na if (c := class_of(t, by_id, own, groups)) and c not in old}

    def rows():
        with (args.data / "garden_obs.tsv").open() as f:
            for line in f:
                yield line.rstrip("\n").split("\t")

    totals, spare = Counter(), 0
    for _u, _o, t, _g, region in rows():
        c = to_class.get(t)
        if c and (region != "O" or c in groups):
            totals[c] += 1
        spare += c is None

    head = set(forced) | groups
    with (args.data / "species.csv").open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["taxon_id", "latin", "class", "order", "family", "obs_count", "forced"])
        for t in new:
            lin = lineage(t, by_id) | {by_id[t][1]: by_id[t][2]}
            w.writerow([t, by_id[t][2], lin.get("class", ""), lin.get("order", ""), lin.get("family", ""),
                        totals[t], int(t in head)])

    kept = Counter()
    with (args.data / "eu_obs.tsv").open("w") as out:
        for r in sample(rows(), to_class, totals, args.max_obs, groups, random.Random(0)):
            out.write("\t".join(r) + "\n")
            kept[r[2]] += 1
        # A tenth of the photographers are test ones, hence the 10.
        for r in unknowns(rows(), to_class, min(1.0, 10 * args.unknown / max(1, spare)), random.Random(1)):
            out.write("\t".join(r) + "\n")

    # Where each class lives, for the app's location prior.
    e_sum, n_sum = Counter(), Counter()
    for t in na:
        c = class_of(t, by_id, own, groups)
        if c:
            e_sum[c] += eu[t]
            n_sum[c] += na[t]
    with (args.data / "regions.csv").open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["taxon_id", "europe", "north_america"])
        w.writerows([c, e_sum[c], n_sum[c]] for c in [*sorted(old, key=int), *new])

    ranked = [t for t in new if t not in head]
    print(f"{len(new)} new classes: {len(ranked)} North American, {len(new) - len(ranked) - len(groups)} forced, {len(groups)} groups")
    print(f"{sum(kept.values()):,} observations kept; fewest: "
          + ", ".join(f"{by_id[t][2]} ({totals[t]})" for t in sorted(new, key=totals.__getitem__)[:12]))


if __name__ == "__main__":
    main()
