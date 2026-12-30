"""python -m pytest training/vision/test_select_commercial.py"""

import csv
import gzip
import sys

import select_commercial
from select_commercial import quota_cut, skipped_ids
from splits import split_of_observer

TRAIN = [str(i) for i in range(400) if split_of_observer(str(i), 0, 0.10, 0.065) == "train"]
TEST = [str(i) for i in range(400) if split_of_observer(str(i), 0, 0.10, 0.065) == "test"]


def sp(taxon, europe, north_america, snail=0):
    return {"taxon_id": taxon, "latin": f"Genus s{taxon}", "class": "", "order": "", "family": "", "obs_count": "1",
            "forced": "0", "europe": str(europe), "north_america": str(north_america), "snail": str(snail)}


def test_quota_takes_the_next_species_when_one_has_too_few_photos():
    rows = [sp("1", 900, 0), sp("2", 800, 0), sp("3", 700, 0), sp("4", 0, 500), sp("5", 0, 400)]
    assert quota_cut(rows, {"1", "3", "4", "5"}, europe=2, north_america=1) == ["1", "3", "4"]


def test_a_species_common_on_both_continents_fills_both_quotas_and_snails_need_none():
    rows = [sp("1", 900, 900), sp("2", 800, 1), sp("3", 1, 800), sp("9", 1, 1, snail=1)]
    assert quota_cut(rows, {"1", "2", "3", "9"}, europe=1, north_america=1) == ["1", "9"]


def test_skipped_ids_reads_credits_and_other_lists(tmp_path):
    with gzip.open(tmp_path / "credits.csv.gz", "wt", newline="") as f:
        csv.writer(f).writerows([["photo_id", "split"], ["7", "test"]])
    (tmp_path / "ids.csv").write_text("photo_id,kind\n8,known\n9,unknown\n")
    assert skipped_ids([tmp_path / "credits.csv.gz", tmp_path / "ids.csv"]) == {"7", "8", "9"}


def test_new_classes_and_extra_photos_never_reuse_an_earlier_photo(tmp_path, monkeypatch):
    com = tmp_path / "commercial"
    com.mkdir()
    with (tmp_path / "species.csv").open("w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(sp("1", 0, 0)))
        w.writeheader()
        w.writerows([sp("1", 900, 0), sp("2", 800, 0)])
    rows = [(f"1{i:03}", "jpg", "CC0", f"u1{i}", o, "1", "research") for i, o in enumerate(TRAIN[:20] + TEST[:5])]
    rows += [("2000", "jpg", "CC0", "u2", TRAIN[0], "2", "research")]  # too few
    rows += [(f"5{i:03}", "jpg", "CC-BY", f"u5{i}", o, "5", "research") for i, o in enumerate(TRAIN[:10] + TEST[:10])]
    rows += [("5900", "jpg", "CC-BY-SA", "u59", TRAIN[30], "5", "research")]
    (com / "cand.tsv").write_text("".join("\t".join(r) + "\n" for r in rows))
    (tmp_path / "ids.csv").write_text("photo_id\n1000\n5000\n")
    (tmp_path / "more.txt").write_text("5\n")
    monkeypatch.setattr(sys, "argv", ["x", "--data", str(tmp_path), "--min-photos", "10", "--per-species", "250",
                                      "--quota", "5", "5", "--skip", str(tmp_path / "ids.csv"),
                                      "--more", str(tmp_path / "more.txt"), "--more-photos", "6"])
    select_commercial.main()

    assert [r["taxon_id"] for r in csv.DictReader((com / "species.csv").open())] == ["1"]
    picked = [line.split("\t") for line in (com / "picked.tsv").read_text().splitlines()]
    assert not {"1000", "5000", "5900"} & {p[0] for p in picked}
    assert sum(p[3] == "1" for p in picked) == 24
    extra = [p for p in picked if p[3] == "5"]  # an old class: more to train on, its test stays as it was
    assert len(extra) == 6 and all(p[2] in TRAIN for p in extra)
