"""python -m pytest training/vision/test_place_counts.py"""

import numpy as np

from place_counts import Places, band, cell, count
from splits import split_of_observer

WHO = {split_of_observer(str(i), 0, 0.10, 0.065): str(i) for i in range(200)}
WARSAW, LISBON = (52.2, 21.0), (38.7, -9.1)


def row(taxon, place, month="7", observer=WHO["train"], region="E"):
    return ("uuid", observer, taxon, "research", region, str(place[0]), str(place[1]), month)


def test_cell_is_a_square_of_two_and_a_half_degrees():
    assert cell(52.2, 21.0) == cell(51.0, 20.1)
    assert cell(52.2, 21.0) != cell(49.9, 21.0)
    assert cell(0.1, 0.1) != cell(-0.1, 0.1)


def test_band_splits_each_continent_into_north_and_south():
    assert len({band("E", 60), band("E", 40), band("N", 60), band("N", 30)}) == 4


def test_count_leaves_out_the_photographers_the_model_is_tested_on():
    rows = [row("20", WARSAW), row("20", WARSAW, observer=WHO["test"]), row("20", WARSAW, observer=WHO["val"])]
    cells, months, totals = count(rows, {"20": "20"})
    assert cells == {("20", cell(*WARSAW)): 1}
    assert months == {("20", band("E", 52.2), 7): 1}
    assert totals == {cell(*WARSAW): 1}


def test_count_rolls_up_to_the_class_and_counts_unlisted_animals_in_the_total_only():
    rows = [row("13", WARSAW), row("99", WARSAW), row("13", WARSAW, month=""), row("13", WARSAW, region="O")]
    cells, months, totals = count(rows, {"13": "10"})
    assert cells == {("10", cell(*WARSAW)): 2}
    assert sum(months.values()) == 1  # one had no date
    assert totals == {cell(*WARSAW): 3}  # outside both continents doesn't count


def places():
    here, there = cell(*WARSAW), cell(*LISBON)
    cells = {("1", here): 500, ("2", there): 500, ("3", here): 2, ("1", there): 5}
    months = {("1", band("E", 52.2), 7): 500, ("3", band("E", 52.2), 1): 2}
    regions = {"1": (505, 0), "2": (500, 0), "3": (2, 0), "4": (0, 90)}
    return Places(["1", "2", "3", "4", "0"], cells, months, {here: 5000, there: 5000}, regions)


def test_continent_rule_holds_back_what_was_never_seen_there():
    assert places().continent("E").tolist() == [1, 1, 1, 0.05, 1]


def test_near_rule_wants_three_records_in_the_square_or_next_to_it():
    p = places()
    # Class 2 is only known from Lisbon, class 3 has two records; "No animal" is never held back.
    assert p.near(*WARSAW, "E", 0.1).tolist() == [1, 0.1, 0.1, 0.05, 1]
    # One square east of Warsaw: its own total is too small to prove anything, so the continent rule.
    assert p.near(52.2, 23.0, "E", 0.1).tolist() == [1, 1, 1, 0.05, 1]


def test_near_rule_sees_the_neighbouring_squares():
    p = places()
    p.totals[cell(52.2, 23.0)] = 5000
    assert p.near(52.2, 23.0, "E", 0.1).tolist() == [1, 0.1, 0.1, 0.05, 1]


def test_season_rule_allows_the_month_next_to_a_record_and_wraps_the_year():
    p = places()
    assert p.season(52.2, "E", 8, 0.2).tolist()[0] == 1
    assert p.season(52.2, "E", 12, 0.2).tolist()[:3] == [0.2, 0.2, 1]  # class 3 was seen in January
    assert p.season(52.2, "E", None, 0.2).tolist() == [1, 1, 1, 1, 1]
    assert p.season(52.2, "E", 3, 0.2).tolist()[4] == 1


def test_common_rule_favours_what_is_seen_most_nearby_but_never_below_the_floor():
    f = places().common(*WARSAW, "E", 0.1, 0.5)
    assert f[0] == 1 and f[4] == 1
    assert np.allclose(f[1:4], [0.1, 0.1, 0.05])


def test_no_rule_makes_a_species_from_another_continent_likelier_than_today():
    p = places()
    foreign = [i for i, seen in enumerate(p.seen["E"]) if not seen]
    assert foreign
    for f in (p.near(*WARSAW, "E", 0.5), p.common(*WARSAW, "E", 0.2, 0.5)):
        assert (f[foreign] <= p.continent("E")[foreign]).all()
