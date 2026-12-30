"""python -m pytest training/vision/test_trials.py"""

import csv

import torch
from PIL import Image

from trials import make, rank_confused, trial_species


def row(taxon, latin, family="Carabidae"):
    return {"taxon_id": taxon, "latin": latin, "class": "", "order": "Coleoptera", "family": family, "obs_count": "1", "forced": "0"}


def test_confused_with_a_relative_counts_family_mistakes_only():
    species = [row("1", "Carabus a"), row("2", "Carabus b"), row("3", "Abax c"), row("4", "Apis d", "Apidae"), row("5", "Aphididae", "Aphididae")]
    y = torch.tensor([0] * 10 + [1] * 10 + [3] * 10 + [4] * 2)
    top = torch.tensor([1] * 4 + [3] * 3 + [0] * 3 + [0] + [1] * 9 + [0] * 5 + [3] * 5 + [0] * 2)
    got = rank_confused(species, y, top)
    assert [(r["taxon_id"], r["n"], r["relative"]) for r in got] == [("1", 10, 4), ("2", 10, 1), ("4", 10, 0)]  # no group classes


def test_trial_takes_whole_confused_genera_old_and_new():
    species = [row("1", "Carabus a"), row("2", "Carabus b"), row("3", "Abax c"), row("4", "Zabrus d"), row("11", "Carabus x"), row("12", "Zabrus y"),
               row("13", "Lucanus z"), row("0", "No animal", "")]
    confused = [{"taxon_id": "4", "relative": "9"}, {"taxon_id": "1", "relative": "2"}, {"taxon_id": "2", "relative": "2"}, {"taxon_id": "3", "relative": "0"}]
    got = trial_species(species, confused, {"1", "2", "3", "4"}, 2)
    assert [r["taxon_id"] for r in got] == ["4", "12", "1", "11", "0"]  # most confused genus first, plants always


def test_make_builds_the_same_photos_at_two_sizes(tmp_path):
    merged, out = tmp_path / "merged", tmp_path / "trial"
    for split, d in (("train", "1"), ("train", "9"), ("test", "1"), ("val", "1"), ("teach", "genus-Carabus"), ("teach", "genus-Apis")):
        (merged / "images" / split / d).mkdir(parents=True)
        Image.new("RGB", (480, 320)).save(merged / "images" / split / d / f"{split}{d}.jpg")
    species = [row(t, f"Carabus {t}") for t in ("1", "2", "3")]
    make(merged, species, out)
    make(merged, species, out)  # safe to run again
    size = lambda p: Image.open(out / p).size
    assert size("320/images/train/1/train1.jpg") == (480, 320) and size("224/images/train/1/train1.jpg") == (336, 224)
    assert size("224/images/teach/genus-Carabus/teachgenus-Carabus.jpg") == (336, 224)
    assert size("224/images/test/1/test1.jpg") == (480, 320)  # every trial is tested on the same photos
    assert not (out / "224/images/train/9").exists()
    assert not (out / "320/images/teach/genus-Apis").exists()  # fewer than three trial classes
    assert [r["taxon_id"] for r in csv.DictReader((out / "224/species.csv").open())] == ["1", "2", "3"]
