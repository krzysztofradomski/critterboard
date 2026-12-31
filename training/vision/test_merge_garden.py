"""python -m pytest training/vision/test_merge_garden.py"""

import csv

from merge_garden import merge, renew_families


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


def test_merge_adds_extra_photos_and_teachers_without_adding_classes(tmp_path):
    old, new, danish, out = (tmp_path / d for d in ("old", "new", "danish", "out"))
    dataset(old, [("7", "Apis mellifera")])
    dataset(new, [("9", "Popillia japonica")])
    photo(old, "train", "7", "a")
    photo(new, "train", "7", "extra")  # select_commercial.py --more
    photo(new, "teach", "genus-Carabus", "t")
    photo(new, "test", "unknown", "u")
    photo(danish, "train", "9", "gbif-1")
    photo(danish, "train", "404", "gbif-2")  # not a class
    rows = merge(old, new, [], out, more=[danish])
    assert [r["taxon_id"] for r in rows] == ["7", "9", "0"]
    assert sorted(str(p.relative_to(out / "images")) for p in (out / "images").glob("*/*/*.jpg")) == [
        "teach/genus-Carabus/t.jpg", "train/7/a.jpg", "train/7/extra.jpg", "train/9/gbif-1.jpg"]
    assert not list((old / "images").rglob("extra.jpg"))  # the originals stay as they were


def test_merge_refuses_a_class_present_twice(tmp_path):
    dataset(tmp_path / "old", [("7", "Apis mellifera")])
    dataset(tmp_path / "new", [("8", "Apis mellifera")])
    try:
        merge(tmp_path / "old", tmp_path / "new", [], tmp_path / "out")
    except ValueError as e:
        assert "Apis mellifera" in str(e)
    else:
        raise AssertionError("expected a ValueError")


def test_families_follow_the_current_list(tmp_path):
    (tmp_path / "taxa.tsv").write_text("".join("\t".join(r) + "\n" for r in (
        ("taxon_id", "ancestry", "rank_level", "rank", "name", "active"), ("1", "", "40", "order", "Hymenoptera", "true"),
        ("2", "1", "30", "family", "Philanthidae", "true"), ("3", "1/2", "10", "species", "Philanthus triangulum", "true"))))
    rows = [{"taxon_id": "3", "latin": "Philanthus triangulum", "order": "Hymenoptera", "family": "Crabronidae"},
            {"taxon_id": "2", "latin": "Philanthidae", "order": "Hymenoptera", "family": ""},
            {"taxon_id": "0", "latin": "No animal", "order": "", "family": ""}]
    assert renew_families(rows, tmp_path / "taxa.tsv") == ["Philanthus triangulum: Crabronidae -> Philanthidae",
                                                          "Philanthidae:  -> Philanthidae"]
    assert [r["family"] for r in rows] == ["Philanthidae", "Philanthidae", ""]
