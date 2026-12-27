"""python -m pytest training/vision/test_merge_garden.py"""

import csv

from merge_garden import merge


def photo(root, split, taxon, pid):
    p = root / "images" / split / taxon / f"{pid}.jpg"
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_bytes(b"x")


def dataset(root, rows):
    root.mkdir(parents=True, exist_ok=True)
    with (root / "species.csv").open("w", newline="") as f:
        csv.writer(f).writerows([["taxon_id", "latin", "class", "order", "family", "obs_count", "forced"],
                                 *[[t, n, "", "", "", 1, 0] for t, n in rows]])


def test_merge_keeps_old_classes_first_and_adds_the_no_animal_class(tmp_path):
    old, new, bg, out = (tmp_path / d for d in ("old", "new", "bg", "out"))
    dataset(old, [("7", "Apis mellifera"), ("5", "Aglais io")])
    dataset(new, [("9", "Popillia japonica")])
    for split in ("train", "val", "test"):
        for root, taxon in ((old, "7"), (old, "5"), (new, "9")):
            photo(root, split, taxon, f"{taxon}{split}")
    for split in ("train", "test"):
        (bg / split).mkdir(parents=True)
        (bg / split / f"plant{split}.jpg").write_bytes(b"x")

    rows = merge(old, new, [bg], out)
    merge(old, new, [bg], out)  # safe to run again

    assert [r["taxon_id"] for r in rows] == ["7", "5", "9", "0"]
    assert rows[-1]["latin"] == "No animal"
    assert len(list((out / "images" / "train").glob("*/*.jpg"))) == 4
    assert [p.name for p in (out / "images" / "test" / "0").iterdir()] == ["planttest.jpg"]


def test_merge_refuses_a_class_present_twice(tmp_path):
    dataset(tmp_path / "old", [("7", "Apis mellifera")])
    dataset(tmp_path / "new", [("8", "Apis mellifera")])
    try:
        merge(tmp_path / "old", tmp_path / "new", [], tmp_path / "out")
    except ValueError as e:
        assert "Apis mellifera" in str(e)
    else:
        raise AssertionError("expected a ValueError")
