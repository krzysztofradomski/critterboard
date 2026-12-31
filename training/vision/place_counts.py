"""Where and when each class is seen: records per 2.5 degree square, and per month in the north and
south of each continent. The model's scores are then held back for animals unlikely at that place.

  python place_counts.py --data $DATA      # garden_obs.tsv + to_class.tsv -> place_{cells,months,totals}.csv
                                           # and photo_places.csv, for scoring test and validation photos

Test and validation photographers are left out: with them the tables would already hold the answers.
Only counts are kept, never who saw what or where exactly.
"""

import argparse
import csv
import math
from collections import Counter
from pathlib import Path

import numpy as np

from splits import split_of_observer

STEP = 2.5  # degrees
COLS = round(360 / STEP)
FOREIGN = 0.05  # never recorded on this continent; same as eval_garden.py and both apps
MIN_RECORDS = 3  # in the square and its 8 neighbours: fewer can be an escape or a wrong name
MIN_TOTAL = 1000  # records of any animal in the square: with fewer, a missing species proves nothing
NORTH = {"E": 50, "N": 40}  # degrees: the seasons differ more within a continent than between them
NO_ANIMAL = "0"


def cell(lat, lon):
    return math.floor((lat + 90) / STEP) * COLS + math.floor((lon + 180) / STEP) % COLS


def around(c):
    r, k = divmod(c, COLS)
    return [(r + i) * COLS + (k + j) % COLS for i in (-1, 0, 1) for j in (-1, 0, 1)]


def band(region, lat):
    return region + ("n" if lat >= NORTH[region] else "s")


def count(rows, to_class):
    """(class, square) -> n, (class, band, month) -> n, square -> n of any animal; training photographers only."""
    cells, months, totals, train = Counter(), Counter(), Counter(), {}
    for _uuid, observer, taxon, _grade, region, lat, lon, month in rows:
        if region == "O":
            continue
        if (keep := train.get(observer)) is None:
            keep = train[observer] = split_of_observer(observer, 0, 0.10, 0.065) == "train"
        if not keep:
            continue
        lat = float(lat)
        here = cell(lat, float(lon))
        totals[here] += 1
        if c := to_class.get(taxon):
            cells[c, here] += 1
            if month:
                months[c, band(region, lat), int(month)] += 1
    return cells, months, totals


class Places:
    """The rules to compare. Each gives one factor per class, in the order of `classes`; multiply the scores by it.

    regions: class -> (records in Europe, in North America). A class missing there is never held back.
    """

    def __init__(self, classes, cells, months, totals, regions):
        self.totals = dict(totals)
        index = {c: i for i, c in enumerate(classes)}
        self.n, self.free = len(classes), index.get(NO_ANIMAL)
        self.cells, self.months, self.known = {}, {}, {}
        for (c, where), k in cells.items():
            if c in index:
                self.cells.setdefault(where, []).append((index[c], k))
        for (c, b, m), k in months.items():
            if c in index:
                self.months.setdefault((b, m), []).append(index[c])
        self.seen = {r: np.array([regions.get(c, (1, 1))[i] > 0 for c in classes]) for i, r in enumerate("EN")}

    def _factors(self, likely, floor):
        f = np.where(likely, 1.0, floor)
        if self.free is not None:
            f[self.free] = 1.0
        return f

    def nearby(self, lat, lon):
        """Records per class in the square and its 8 neighbours. Don't change the answer: it is kept for the next photo."""
        here = cell(lat, lon)
        if here not in self.known:
            n = self.known[here] = np.zeros(self.n)
            for c in around(here):
                for i, k in self.cells.get(c, ()):
                    n[i] += k
        return self.known[here]

    def continent(self, region):
        """A0, what the apps do today."""
        return self._factors(self.seen[region], FOREIGN)

    def near(self, lat, lon, region, floor):
        """A1: held back when not recorded nearby."""
        if self.totals.get(cell(lat, lon), 0) < MIN_TOTAL:
            return self.continent(region)
        return self._factors(self.nearby(lat, lon) >= MIN_RECORDS, np.minimum(floor, self.continent(region)))

    def season(self, lat, region, month, floor):
        """The second half of A2: held back when not recorded in this month or the ones next to it."""
        if month is None:
            return np.ones(self.n)
        likely = np.zeros(self.n, bool)
        for m in (month - 1, month, month + 1):
            likely[self.months.get((band(region, lat), (m - 1) % 12 + 1), [])] = True
        return self._factors(likely, floor)

    def common(self, lat, lon, region, floor, power):
        """A3: the more records nearby, the likelier, dampened by `power` and never below `floor`."""
        if self.totals.get(cell(lat, lon), 0) < MIN_TOTAL:
            return self.continent(region)
        n = self.nearby(lat, lon)
        n = np.where(n < MIN_RECORDS, 0, n)
        f = np.maximum(np.minimum(floor, self.continent(region)), (n / max(1, n.max())) ** power)
        if self.free is not None:
            f[self.free] = 1.0
        return f


def write(path, header, rows):
    with path.open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(header)
        w.writerows(rows)


def load(data: Path, classes, regions):
    def rows(name):
        with (data / name).open() as f:
            yield from csv.DictReader(f)

    return Places(classes,
                  {(r["taxon_id"], int(r["cell"])): int(r["n"]) for r in rows("place_cells.csv")},
                  {(r["taxon_id"], r["band"], int(r["month"])): int(r["n"]) for r in rows("place_months.csv")},
                  {int(r["cell"]): int(r["n"]) for r in rows("place_totals.csv")}, regions)


def photos_to_place(com: Path):
    """obs_uuid -> photo_id, for the test and validation photos of this run and of earlier ones."""
    want = {}
    if (com / "sampled.tsv").exists():
        with (com / "sampled.tsv").open() as s, (com / "photos.tsv").open() as p:  # written in step, line by line
            for a, b in zip(s, p):
                if not a.endswith("\ttrain\n"):
                    want[b.rstrip("\n").split("\t")[3]] = b.split("\t")[0]
    others = set()
    if (com / "unknown.csv").exists():
        others = {r["photo_id"] for r in csv.DictReader((com / "unknown.csv").open())}
    if others:
        with (com / "cand.tsv").open() as f:
            want |= {r[3]: r[0] for r in (line.split("\t") for line in f) if r[0] in others}
    if (com / "photo_obs.tsv").exists():
        with (com / "photo_obs.tsv").open() as f:
            want |= {uuid: photo for photo, uuid in (line.split() for line in f)}
    return want


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", type=Path, required=True)
    args = ap.parse_args()
    with (args.data / "to_class.tsv").open() as f:
        to_class = dict(line.split() for line in f)
    want, found = photos_to_place(args.data / "commercial"), []

    def rows():
        with (args.data / "garden_obs.tsv").open() as f:
            for line in f:
                r = line.rstrip("\n").split("\t")
                if r[0] in want:
                    found.append([want[r[0]], *r[4:8]])
                yield r

    cells, months, totals = count(rows(), to_class)
    write(args.data / "photo_places.csv", ["photo_id", "region", "lat", "lon", "month"], found)
    write(args.data / "place_cells.csv", ["taxon_id", "cell", "n"], ((*k, n) for k, n in sorted(cells.items())))
    write(args.data / "place_months.csv", ["taxon_id", "band", "month", "n"], ((*k, n) for k, n in sorted(months.items())))
    write(args.data / "place_totals.csv", ["cell", "n"], sorted(totals.items()))
    print(f"{sum(totals.values()):,} records in {len(totals)} squares, {sum(n >= MIN_TOTAL for n in totals.values())} "
          f"of them with {MIN_TOTAL:,} or more; {len({c for c, _ in cells})} classes seen")


if __name__ == "__main__":
    main()
