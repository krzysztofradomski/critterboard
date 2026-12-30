"""The two streaming scripts on tiny copies of iNaturalist's dumps. Needs mawk.

python -m pytest training/vision/test_streams.py"""

import gzip
import os
import subprocess
from pathlib import Path

import pytest

import place_counts
from splits import split_of_observer

HERE = Path(__file__).parent
TRAIN = next(str(i) for i in range(99) if split_of_observer(str(i), 0, 0.10, 0.065) == "train")
TEST = next(str(i) for i in range(99) if split_of_observer(str(i), 0, 0.10, 0.065) == "test")
TAXA = [("47158", "48460", "50", "class", "Insecta", "true"), ("5", "48460/47158", "10", "species", "Aglais io", "true"),
        ("6", "48460/47158/5", "5", "subspecies", "Aglais io b", "true"), ("7", "48460", "10", "species", "Quercus robur", "true"),
        ("9", "48460/47158", "30", "family", "Aphididae", "true"), ("8", "48460/47158", "10", "species", "Old name", "false")]
OBS = [("u1", TRAIN, "52.23", "21.01", "9", "5", "research", "2024-07-15", ""), ("u2", TEST, "40.7", "-74.0", "", "6", "needs_id", "", ""),
       ("u3", TRAIN, "-33.9", "151.2", "", "5", "research", "2024-01-01", ""), ("u4", TRAIN, "-33.9", "151.2", "", "9", "research", "2024-01-01", ""),
       ("u5", TRAIN, "52.2", "21.0", "", "7", "research", "2024-01-01", ""), ("u6", TRAIN, "52.2", "21.0", "", "5", "casual", "2024-01-01", ""),
       ("u7", TRAIN, "52.2", "21.0", "", "8", "research", "2024-01-01", "")]
PHOTOS = [("11", "u1", "CC-BY", "0"), ("12", "u1", "CC-BY", "1"), ("13", "u2", "CC-BY-NC", "0"), ("14", "u4", "CC0", "0"), ("15", "u5", "CC0", "0")]


@pytest.fixture
def data(tmp_path):
    dumps = tmp_path / "dumps"
    dumps.mkdir()
    for name, rows in (("taxa", TAXA), ("observations", OBS),
                       ("photos", [("x", p, u, TRAIN, "jpg", lic, "9", "9", pos) for p, u, lic, pos in PHOTOS])):
        with gzip.open(dumps / f"{name}.csv.gz", "wt") as f:
            f.write("header\n" + "".join("\t".join(r) + "\n" for r in rows))
    out = tmp_path / "data"
    out.mkdir()

    def run(script):
        subprocess.run(["bash", str(HERE / script)], check=True, capture_output=True,
                       env={**os.environ, "DATA": str(out), "BUCKET": dumps.as_uri()})
        return out

    return run


def lines(path):
    return [line.split("\t") for line in path.read_text().splitlines()]


def test_observations_keep_place_and_month(data):
    out = data("stream_garden.sh")
    assert lines(out / "garden_obs.tsv") == [
        ["u1", TRAIN, "5", "research", "E", "52.23", "21.01", "7"],
        ["u2", TEST, "5", "needs_id", "N", "40.70", "-74.00", ""],   # a subspecies counts as its species
        ["u4", TRAIN, "9", "research", "O", "-33.90", "151.20", "1"]]  # elsewhere: groups only
    assert sorted(lines(out / "region_counts.tsv")) == [["5 1 1"], ["9 0 0"]]


def test_photos_are_first_free_ones_and_earlier_photos_get_their_observation(data):
    out = data("stream_garden.sh")
    (out / "eu_obs.tsv").write_text(f"u1\t{TRAIN}\t5\tresearch\nu2\t{TEST}\t5\tneeds_id\nu4\t{TRAIN}\t9\tresearch\n")
    (out / "want_photos.txt").write_text("13\n")
    data("stream_commercial_photos.sh")
    assert lines(out / "commercial/cand.tsv") == [["11", "jpg", "CC-BY", "u1", TRAIN, "5", "research"],
                                                 ["14", "jpg", "CC0", "u4", TRAIN, "9", "research"]]
    assert lines(out / "commercial/photo_obs.tsv") == [["13", "u2"]]


def test_place_counts_also_writes_where_each_test_photo_was_taken(data, monkeypatch):
    out = data("stream_garden.sh")
    (out / "to_class.tsv").write_text("5\t5\n")
    (out / "commercial").mkdir()
    (out / "commercial/photo_obs.tsv").write_text("13\tu2\n")
    monkeypatch.setattr("sys.argv", ["x", "--data", str(out)])
    place_counts.main()
    assert (out / "place_cells.csv").read_text().splitlines()[1:] == [f"5,{place_counts.cell(52.23, 21.01)},1"]
    assert (out / "photo_places.csv").read_text().splitlines() == ["photo_id,region,lat,lon,month", "13,N,40.70,-74.00,"]
