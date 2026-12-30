"""python -m pytest training/vision/test_select_others.py"""

from select_others import group_of, group_sizes, half, is_set_aside, pick_teachers, pick_unknown, earlier_species
from splits import split_of_observer

TRAIN = [str(i) for i in range(900) if split_of_observer(str(i), 0, 0.10, 0.065) == "train"]
TEST = [str(i) for i in range(900) if split_of_observer(str(i), 0, 0.10, 0.065) == "test"]
TAXA = {
    "100": ("1", "order", "Coleoptera"), "110": ("1/100", "family", "Carabidae"), "120": ("1/100", "family", "Lucanidae"),
    "111": ("1/100/110", "genus", "Carabus"), "112": ("1/100/110", "genus", "Abax"), "121": ("1/100/120", "genus", "Lucanus"),
    "200": ("1", "order", "Mantodea"),
    "1111": ("1/100/110/111", "species", "Carabus a"), "1112": ("1/100/110/111", "species", "Carabus b"),
    "1113": ("1/100/110/111", "species", "Carabus c"), "1114": ("1/100/110/111", "species", "Carabus d"),
    "1121": ("1/100/110/112", "species", "Abax a"), "1211": ("1/100/120/121", "species", "Lucanus a"),
    "2001": ("1/200", "species", "Mantis a"), "2002": ("1/200", "species", "Mantis b"),
}
CLASSES = {"1111", "1112", "1113", "2001"}


def photo(pid, observer, taxon, lic="CC0"):
    return (pid, "jpg", lic, "u" + pid, observer, taxon, "research")


def test_group_is_the_nearest_one_with_three_classes():
    sizes = group_sizes(TAXA, CLASSES | {"0"})
    assert group_of("1114", TAXA, sizes) == "genus-Carabus"
    assert group_of("1121", TAXA, sizes) == "family-Carabidae"  # no class in its genus
    assert group_of("1211", TAXA, sizes) == "order-Coleoptera"  # none in its family either
    assert group_of("2002", TAXA, sizes) is None  # one mantis class: it would only learn that name


def test_set_aside_species_are_a_fixed_third_and_always_include_earlier_test_species():
    ids = [str(i) for i in range(2000)]
    aside = {t for t in ids if is_set_aside(t, set())}
    assert 500 < len(aside) < 700
    assert aside == {t for t in ids if is_set_aside(t, set())}
    assert is_set_aside(next(t for t in ids if t not in aside), set(ids))
    assert 200 < sum(half(t) == "a" for t in aside) < 400  # cutoffs on one half, results on the other


def test_teachers_come_from_training_photographers_and_never_from_set_aside_species():
    rows = [photo(f"4{i:02}", o, "1114") for i, o in enumerate(TRAIN[:40])]
    rows += [photo(f"5{i:02}", o, "1121") for i, o in enumerate(TRAIN[:40])]
    rows += [photo(f"6{i:02}", o, "1211") for i, o in enumerate(TRAIN[:9])]  # under ten photos
    rows += [photo("700", TEST[0], "1114"), photo("701", TRAIN[50], "1114", "CC-BY-SA")]
    got = pick_teachers(rows, TAXA, CLASSES, aside={"1121"}, skip={"400"}, per_species=30, total=1000)
    assert len(got) == 30 and {r["taxon_id"] for r in got} == {"1114"}
    assert {r["group"] for r in got} == {"genus-Carabus"}
    assert not {"400", "700", "701"} & {r["photo_id"] for r in got}


def test_teachers_take_turns_when_there_are_too_many():
    rows = [photo(f"{t}{i:02}", o, t) for t in ("1114", "1121") for i, o in enumerate(TRAIN[:30])]
    got = pick_teachers(rows, TAXA, CLASSES, aside=set(), skip=set(), per_species=30, total=20)
    assert sorted(r["taxon_id"] for r in got) == ["1114"] * 10 + ["1121"] * 10


def test_unknown_test_photos_are_confirmed_and_by_test_photographers():
    rows = [photo("1", TEST[0], "1121"), photo("2", TRAIN[0], "1121"), photo("3", TEST[1], "1111"),
            photo("4", TEST[2], "1121")[:6] + ("needs_id",), photo("5", TEST[3], "1114"), photo("6", TEST[4], "1121")]
    got = pick_unknown(rows, TAXA, CLASSES, aside={"1121"}, skip={"6"}, total=100)
    assert [r["photo_id"] for r in got] == ["1"]
    assert got[0]["half"] == half("1121")


def test_names_of_an_earlier_test_resolve_to_their_species():
    by_name = {"Graphosoma italicum": "7", "Apis mellifera": "8"}
    assert earlier_species([{"species": "Graphosoma italicum italicum", "kind": "unknown"}, {"species": "Apis mellifera", "kind": "known"},
                           {"species": "Apis mellifera × cerana", "kind": "unknown"}], by_name, "unknown") == [("Graphosoma italicum italicum", "7")]
