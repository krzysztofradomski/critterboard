"""Score .pte models on the test split, separately for photos no model in the warm-start
chain trained on ("unseen") and photos an earlier run had in its train split ("seen").

Test photos are split by photographer within one run, but v7 was warm-started from
household-v3, itself from commercial-1k-v1, whose split was different: some later test
photos were train photos then. "unseen" is the honest clean-photo score.

  python overlap_eval.py --data $DATA --pte a.pte b.pte \\
      --credits results/commercial-1k-v1/credits.csv.gz results/household-v3/credits.csv.gz
"""

import argparse
import csv
import gzip
import json
from pathlib import Path

from torch.utils.data import DataLoader

from export import eval_pte
from train import Photos, eval_tf, load_species


def trained_ids(credits: list[Path]) -> set[str]:
    """Photo IDs any of these runs had in its train split."""
    ids = set()
    for path in credits:
        with gzip.open(path, "rt") as f:
            ids |= {r["photo_id"] for r in csv.DictReader(f) if r["split"] == "train"}
    return ids


def split_items(items, seen_ids: set[str]):
    """(unseen, seen) test items; images are saved as <photo_id>.jpg."""
    unseen = [it for it in items if it[0].stem not in seen_ids]
    seen = [it for it in items if it[0].stem in seen_ids]
    return unseen, seen


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", type=Path, required=True)
    ap.add_argument("--pte", type=Path, nargs="+", required=True)
    ap.add_argument("--credits", type=Path, nargs="+", required=True,
                    help="credits.csv.gz of every earlier run in the warm-start chain")
    ap.add_argument("--size", type=int, default=256)
    args = ap.parse_args()

    species = load_species(args.data)
    test = Photos(args.data, "test", species, eval_tf(args.size))
    unseen, seen = split_items(test.items, trained_ids(args.credits))
    report = {"n_all": len(test.items), "n_unseen": len(unseen), "n_seen": len(seen)}
    for pte in args.pte:
        scores = {}
        for name, items in (("unseen", unseen), ("seen", seen)):
            test.items = items
            top1, top3, ms = eval_pte(pte, DataLoader(test, batch_size=64))
            scores[name] = {"top1": round(top1, 4), "top3": round(top3, 4), "ms": round(ms, 1)}
        report[str(pte)] = scores
        print(pte, json.dumps(scores), flush=True)
    print(json.dumps(report, indent=1))


if __name__ == "__main__":
    main()
