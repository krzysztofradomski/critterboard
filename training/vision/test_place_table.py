"""python -m pytest test_place_table.py"""
import json

import numpy as np
import pytest

import place_table
from place_counts import Places, cell

CLASSES = ["common", "rare", "elsewhere", "foreign", "0"]
WARSAW, PARIS = (52.2, 21.0), (48.9, 2.3)


@pytest.fixture
def places():
    here = cell(*WARSAW)
    return Places(CLASSES, {("common", here): 5000, ("rare", here): 40, ("elsewhere", cell(*PARIS)): 900}, {},
                  {here: 5040, cell(*PARIS): 900}, {"foreign": (0, 10), "0": (0, 0)})


def test_the_table_gives_the_factors_of_the_measured_rule(places):
    table = place_table.build(places, "E")
    assert list(table["cells"]) == [str(cell(*WARSAW))], "Paris has too few records to say anything"
    got = place_table.decode(table["cells"][str(cell(*WARSAW))])
    np.testing.assert_allclose(got, places.common(*WARSAW, "E", 0.1, 0.25), rtol=0.02)
    np.testing.assert_allclose(place_table.decode(table["default"]), [1, 1, 1, 0.05, 1], rtol=1e-9)


def test_no_animal_is_never_held_back(places):
    table = place_table.build(places, "E")
    assert all(place_table.decode(s)[-1] == 1 for s in [table["default"], *table["cells"].values()])


def test_a_square_belongs_to_the_continent_it_is_on(places):
    assert place_table.build(places, "N")["cells"] == {}


def test_it_goes_into_the_pack_in_the_order_of_the_label_map(places, tmp_path):
    pack = tmp_path / "eu.json"
    pack.write_text(json.dumps({"id": "eu", "labelMap": {"a": 0, "b": 1, "c": 2, "d": 3, "No animal": 4}}))
    place_table.into_pack(pack, places, "E", ["a", "b", "c", "d", "No animal"])
    assert len(json.loads(pack.read_text())["places"]["default"]) == 5
    with pytest.raises(AssertionError):
        place_table.into_pack(pack, places, "E", ["b", "a", "c", "d", "No animal"])
