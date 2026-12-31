"""The place rule as a table the apps can read: for every 2.5 degree square with enough records, how likely each
class is there (place_counts.py `common`, the rule chosen for nh-3k-v1). One character per class, in the model's order.

  python place_table.py --data $DATA --run results/nh-3k-v1 --pack E=../../packs/v2/eu-ce.json --pack N=../../packs/v2/na.json
  python place_table.py --data $DATA --run results/nh-3k-v1 --out places.json     # both continents, for another app

A character stands for a factor from 0.05 ("#") to 1 ("}"), in 90 equal steps of its logarithm, so it is at most 2% off.
`default` is for a square without a table: only the species never recorded on the continent are held back.
"""

import argparse
import json
from pathlib import Path

import numpy as np

from place_counts import COLS, FOREIGN, MIN_TOTAL, STEP

STEPS, FIRST = 90, ord("#")
FLOOR, POWER = 0.1, 0.25  # A3 in app_eval.py; results/nh-3k-v1/place.json


def encode(factors):
    levels = np.rint(STEPS * (1 - np.log(factors) / np.log(FOREIGN))).astype(int)
    return "".join(chr(FIRST + k) for k in levels)


def decode(text):
    return FOREIGN ** (1 - (np.frombuffer(text.encode(), np.uint8).astype(float) - FIRST) / STEPS)


def middle(c):
    row, col = divmod(c, COLS)
    return (row + 0.5) * STEP - 90, (col + 0.5) * STEP - 180


def continent_of(c):
    return "E" if middle(c)[1] > -30 else "N"  # only squares in Europe or North America have records


def cells(places, regions="EN"):
    return {str(c): encode(places.common(*middle(c), continent_of(c), FLOOR, POWER))
            for c, n in sorted(places.totals.items()) if n >= MIN_TOTAL and continent_of(c) in regions}


def build(places, region):
    return {"default": encode(places.continent(region)), "cells": cells(places, region)}


def into_pack(path, places, region, latins):
    pack = json.loads(path.read_text())
    assert pack["labelMap"] == {latin: i for i, latin in enumerate(latins)}, f"{path} is for another model"
    pack["places"] = build(places, region)
    path.write_text(json.dumps(pack, indent=2, ensure_ascii=False) + "\n")
    print(f"{path}: {len(pack['places']['cells'])} squares")


def main():
    from app_eval import load_places, read_csv
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", type=Path, required=True, help="folder with place_cells.csv, place_totals.csv and regions.csv")
    ap.add_argument("--run", type=Path, required=True, help="folder with the model's species.csv")
    ap.add_argument("--pack", action="append", default=[], help="E=<pack.json> or N=<pack.json>")
    ap.add_argument("--out", type=Path)
    args = ap.parse_args()
    species = read_csv(args.run / "species.csv")
    places = load_places(args.data, [s["taxon_id"] for s in species])
    for region, path in (p.split("=", 1) for p in args.pack):
        into_pack(Path(path), places, region, [s["latin"] for s in species])
    if args.out:
        table = {"cells": cells(places)}
        args.out.write_text(json.dumps(table, indent=0) + "\n")
        print(f"{args.out}: {len(table['cells'])} squares")


if __name__ == "__main__":
    main()
