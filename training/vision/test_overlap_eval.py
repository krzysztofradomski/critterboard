"""Tests for overlap_eval.py (test photos an earlier model in the warm-start chain trained on).

  python -m pytest training/vision/test_overlap_eval.py
"""

import csv
import gzip
from pathlib import Path

from overlap_eval import split_items, trained_ids


def write_credits(path: Path, rows):
    with gzip.open(path, "wt", newline="") as f:
        w = csv.writer(f)
        w.writerow(["photo_id", "license", "photographer", "inaturalist_login", "species", "split", "source"])
        for pid, split in rows:
            w.writerow([pid, "CC0", "A", "a", "Apis mellifera", split, ""])


def test_trained_ids_is_the_union_of_train_splits_only(tmp_path):
    write_credits(tmp_path / "a.csv.gz", [("1", "train"), ("2", "test"), ("3", "val")])
    write_credits(tmp_path / "b.csv.gz", [("4", "train"), ("1", "train")])
    assert trained_ids([tmp_path / "a.csv.gz", tmp_path / "b.csv.gz"]) == {"1", "4"}


def test_split_items_by_photo_id_from_the_file_name():
    items = [(Path("test/48484/1.jpg"), 0), (Path("test/48484/2.jpg"), 0), (Path("test/51702/4.jpg"), 1)]
    unseen, seen = split_items(items, {"1", "4"})
    assert unseen == [(Path("test/48484/2.jpg"), 0)]
    assert seen == [(Path("test/48484/1.jpg"), 0), (Path("test/51702/4.jpg"), 1)]
