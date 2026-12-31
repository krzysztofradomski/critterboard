"""python -m pytest training/vision/test_download.py"""

import csv
import gzip
import io

from PIL import Image

import download


def test_other_photos_go_to_the_unknown_test_and_the_teacher_groups(tmp_path):
    for name, extra, value in (("unknown.csv", "half", "a"), ("teachers.csv", "group", "genus-Carabus")):
        with (tmp_path / name).open("w", newline="") as f:
            csv.writer(f).writerows([["photo_id", "ext", "license", extra], ["1" + value[0], "jpg", "CC0", value]])
    assert download.other_rows(tmp_path) == [("1a", "jpg", "CC0", "unknown", "test"), ("1g", "jpg", "CC0", "genus-Carabus", "teach")]
    assert download.other_rows(tmp_path / "nowhere") == []


def test_photo_is_saved_at_the_wanted_size_and_never_left_half_written(tmp_path, monkeypatch):
    buf = io.BytesIO()
    Image.effect_noise((500, 375), 60).convert("RGB").save(buf, "JPEG", quality=95)
    monkeypatch.setattr(download, "fetch", lambda url: buf.getvalue())
    assert download.process(("5", "jpg", "CC0", "7", "train"), tmp_path, 320, 80)
    files = [p for p in tmp_path.rglob("*") if p.is_file()]
    assert [p.name for p in files] == ["5.jpg"]
    assert Image.open(files[0]).size == (427, 320)
    small = files[0].stat().st_size
    assert download.process(("6", "jpg", "CC0", "7", "train"), tmp_path, 320, 95)
    assert (files[0].parent / "6.jpg").stat().st_size > small


def test_list_keeps_a_split_and_credits_can_be_fetched_in_parts(tmp_path, monkeypatch):
    asked = []
    monkeypatch.setattr(download, "process", lambda row, *_: asked.append(row) or True)

    def run(*args):
        asked.clear()
        monkeypatch.setattr("sys.argv", ["download.py", "--data", str(tmp_path), *args])
        download.main()
        return sorted((r[0], r[4], r[3]) for r in asked)

    (tmp_path / "plants.csv").write_text("photo_id,split\n1,train\n2,test\n")
    assert run("--list", str(tmp_path / "plants.csv"), "--out", str(tmp_path / "bg")) == [("1", "train", ""), ("2", "test", "")]
    (tmp_path / "species.csv").write_text("taxon_id,latin\n7,Apis mellifera\n")
    (tmp_path / "images").mkdir()
    with gzip.open(tmp_path / "c.csv.gz", "wt") as f:
        f.write("photo_id,license,species,split\n3,CC0,Apis mellifera,train\n4,CC0,Apis mellifera,val\n")
    assert run("--credits", str(tmp_path / "c.csv.gz"), "--splits", "val", "test") == [("4", "val", "7")]


def test_several_processes_fetch_every_photo_once(monkeypatch, tmp_path, capsys):
    buf = io.BytesIO()
    Image.new("RGB", (400, 400)).save(buf, "JPEG")
    monkeypatch.setattr(download, "CHUNK", 3)
    monkeypatch.setattr(download, "fetch", lambda url: buf.getvalue() if "/13/" not in url else (_ for _ in ()).throw(download.NotFound(url)))
    (tmp_path / "list.csv").write_text("photo_id\n" + "".join(f"{i}\n" for i in range(10, 20)))
    monkeypatch.setattr("sys.argv", ["download.py", "--data", str(tmp_path), "--list", str(tmp_path / "list.csv"),
                                     "--out", str(tmp_path / "out"), "--short-side", "32", "--threads", "2", "--processes", "3"])
    download.main()
    assert sorted(p.stem for p in (tmp_path / "out").rglob("*.jpg")) == [str(i) for i in range(10, 20) if i != 13]
    assert "done: ok=9 failed=1" in capsys.readouterr().out
