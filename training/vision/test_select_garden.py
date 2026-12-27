"""python -m pytest training/vision/test_select_garden.py"""

import random

from select_garden import choose_classes, class_of, sample, unknowns
from splits import split_of_observer

#          id: (ancestry, rank, name)
TAXA = {
    "1": ("48460", "class", "Insecta"),
    "10": ("48460/1", "family", "Aphididae"),
    "11": ("48460/1/10", "species", "Aphis fabae"),
    "12": ("48460/1/10", "species", "Aphis nerii"),
    "13": ("48460/1/10", "species", "Aphis rara"),
    "20": ("48460/1", "species", "Danaus plexippus"),
    "21": ("48460/1", "species", "Apis mellifera"),
    "30": ("48460", "species", "Limax maximus"),
    "31": ("48460", "species", "Littorina littorea"),
}
NA = {"21": 900, "20": 800, "31": 700, "12": 600, "13": 5}


def test_new_classes_are_top_north_american_arthropods_forced_species_and_groups():
    new = choose_classes(NA, old={"11", "21"}, forced=["30"], groups=["10"], rankable=lambda t: t not in {"30", "31"}, top=3)
    # 21 is old but still uses up a rank; the marine snail never ranks; nothing appears twice.
    assert new == ["30", "10", "20", "12"]


def test_observation_goes_to_its_species_class_before_its_group():
    classes, groups = {"11", "12", "10", "20"}, {"10"}
    assert class_of("12", TAXA, classes, groups) == "12"  # own class
    assert class_of("13", TAXA, classes, groups) == "10"  # rolled up
    assert class_of("10", TAXA, classes, groups) == "10"  # identified to family only
    assert class_of("31", TAXA, classes, groups) is None


def test_nested_groups_use_the_nearest_one():
    taxa = {**TAXA, "14": ("48460/1/10", "genus", "Aphis"), "15": ("48460/1/10/14", "species", "Aphis x")}
    assert class_of("15", taxa, {"10", "14"}, {"10", "14"}) == "14"


def test_sample_keeps_small_classes_whole_and_thins_large_ones():
    rows = [(f"s{i}", "o", "20", "research", "N") for i in range(50)] + \
           [(f"b{i}", "o", "12", "research", "N") for i in range(5000)]
    kept = list(sample(rows, {"20": "20", "12": "12"}, {"20": 50, "12": 5000}, 500, set(), random.Random(0)))
    assert sum(r[2] == "20" for r in kept) == 50
    assert 400 < sum(r[2] == "12" for r in kept) < 600


def test_observations_outside_both_regions_count_for_groups_only():
    rows = [("a", "o", "13", "research", "O"), ("b", "o", "20", "research", "O")]
    kept = list(sample(rows, {"13": "10", "20": "20"}, {"10": 1, "20": 1}, 9, {"10"}, random.Random(0)))
    assert [r[0] for r in kept] == ["a"]


def test_unknowns_are_confirmed_photos_of_unlisted_species_by_test_photographers():
    who = {split_of_observer(str(i), 0, 0.10, 0.065): str(i) for i in range(200)}
    rows = [("a", who["test"], "13", "research", "N"), ("b", who["train"], "13", "research", "N"),
            ("c", who["test"], "13", "needs_id", "N"), ("d", who["test"], "20", "research", "N")]
    assert list(unknowns(rows, {"20": "20"}, 1.0, random.Random(0))) == [("a", who["test"], "unknown", "research")]
