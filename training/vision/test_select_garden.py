"""python -m pytest training/vision/test_select_garden.py"""

import random

from select_garden import candidates, class_of, sample, taxon_of

#          id: (ancestry, rank, name)
TAXA = {
    "47158": ("48460", "class", "Insecta"),
    "2": ("48460", "class", "Gastropoda"),
    "3": ("48460/2", "order", "Stylommatophora"),
    "10": ("48460/47158", "family", "Aphididae"),
    "12": ("48460/47158/10", "species", "Aphis nerii"),
    "13": ("48460/47158/10", "species", "Aphis rara"),
    "20": ("48460/47158", "species", "Danaus plexippus"),
    "21": ("48460/47158", "species", "Apis mellifera"),
    "22": ("48460/47158", "species", "Aglais io"),
    "23": ("48460/47158", "genus", "Aglais"),
    "30": ("48460/2/3", "species", "Limax maximus"),
    "31": ("48460/2", "species", "Littorina littorea"),
}
EU = {"31": 900, "21": 800, "13": 700, "23": 600, "22": 500, "20": 5, "30": 4}
NA = {"21": 900, "20": 800, "12": 700, "31": 600, "22": 5, "30": 1}


def test_candidates_are_the_most_seen_species_the_model_lacks_on_each_continent():
    got = candidates(EU, NA, old={"21", "10"}, by_id=TAXA, groups={"10"}, n_eu=1, n_na=1, n_snails=5)
    # Bees are known, aphids belong to a group, "Aglais" is no species, periwinkles live in the sea.
    assert got == ["22", "20", "30"]


def test_candidates_seen_on_both_continents_appear_once():
    assert candidates(EU, NA, old={"21", "10"}, by_id=TAXA, groups={"10"}, n_eu=5, n_na=5, n_snails=0) == ["22", "20"]


def test_observation_goes_to_its_species_class_before_its_group():
    classes, groups = {"12", "10", "20"}, {"10"}
    assert class_of("12", TAXA, classes, groups) == "12"  # own class
    assert class_of("13", TAXA, classes, groups) == "10"  # rolled up
    assert class_of("10", TAXA, classes, groups) == "10"  # identified to family only
    assert class_of("31", TAXA, classes, groups) is None


def test_nested_groups_use_the_nearest_one():
    taxa = {**TAXA, "14": ("48460/47158/10", "genus", "Aphis"), "15": ("48460/47158/10/14", "species", "Aphis x")}
    assert class_of("15", taxa, {"10", "14"}, {"10", "14"}) == "14"


def test_species_without_a_class_keep_their_own_name():
    assert taxon_of("22", TAXA, {"20"}, set()) == "22"
    assert taxon_of("23", TAXA, {"20"}, set()) is None  # only a genus: it can't be a test or a teacher


def row(uuid, taxon, region="N"):
    return (uuid, "o", taxon, "research", region, "52.2", "21.0", "7")


def test_sample_keeps_small_classes_whole_and_thins_large_ones():
    rows = [row(f"s{i}", "20") for i in range(50)] + [row(f"b{i}", "12") for i in range(5000)]
    kept = list(sample(rows, {"20": "20", "12": "12"}, {"20": 50, "12": 5000}, lambda c: 500, set(), random.Random(0)))
    assert sum(r[2] == "20" for r in kept) == 50
    assert 400 < sum(r[2] == "12" for r in kept) < 600


def test_observations_outside_both_continents_count_for_groups_only():
    rows = [row("a", "13", "O"), row("b", "20", "O")]
    kept = list(sample(rows, {"13": "10", "20": "20"}, {"10": 1, "20": 1}, lambda c: 9, {"10"}, random.Random(0)))
    assert kept == [("a", "o", "10", "research")]
