"""python -m pytest training/vision/test_backup_r2.py"""

import subprocess

import pytest

from backup_r2 import restore, upload


def test_backup_reads_the_photos_through_a_remote_shell(tmp_path, monkeypatch):
    monkeypatch.setenv("HOME", str(tmp_path))
    monkeypatch.setenv("REMOTE", "bash -c")  # stands in for: ssh -p PORT root@HOST
    src, store = tmp_path / "it's here", {}
    (src / "real").mkdir(parents=True)
    for i in range(5):
        (src / "real" / f"{i}.jpg").write_bytes(bytes([i]) * 3000)
    (src / "images").mkdir()
    (src / "images" / "7").symlink_to(src / "real")
    upload("b", "p.tar", src, ["images"], None, store.__setitem__, store.__getitem__, 4096)
    monkeypatch.delenv("REMOTE")
    restore("b", "p.tar", tmp_path / "out", store.__getitem__)
    assert sorted(p.name for p in (tmp_path / "out" / "images" / "7").iterdir()) == [f"{i}.jpg" for i in range(5)]
    assert (tmp_path / "out" / "images" / "7" / "3.jpg").read_bytes() == bytes([3]) * 3000


@pytest.mark.parametrize("problem", ["missing folder", "broken link"])
def test_an_incomplete_remote_backup_is_never_finished(tmp_path, monkeypatch, problem):
    monkeypatch.setenv("HOME", str(tmp_path))
    monkeypatch.setenv("REMOTE", "bash -c")
    src, store = tmp_path / "src", {}
    (src / "images").mkdir(parents=True)
    (src / "images" / "1.jpg").write_bytes(b"x")
    if problem == "broken link":
        (src / "images" / "2.jpg").symlink_to(src / "gone.jpg")
    with pytest.raises((subprocess.CalledProcessError, AssertionError)):
        upload("b", "p.tar", src, ["images", *(["gone"] if problem == "missing folder" else [])], None, store.__setitem__, store.__getitem__, 4096)
    assert "b/p.tar/parts.json" not in store


@pytest.mark.parametrize("archive", ["run/photos.tar", "run/tables.tar.gz"])
def test_round_trip_follows_links_and_resumes(tmp_path, monkeypatch, archive):
    monkeypatch.setenv("HOME", str(tmp_path))
    src, store = tmp_path / "src", {}
    (src / "real").mkdir(parents=True)
    for i in range(5):
        (src / "real" / f"{i}.jpg").write_bytes(bytes([i]) * 3000)
    (src / "set").mkdir()
    (src / "set" / "42").symlink_to(src / "real")
    (src / "a b.csv").write_text("x,y\n")

    calls = []

    def flaky(key, data):
        calls.append(key)
        if len(calls) == 2 and not store.get("retried"):
            store["retried"] = True
            raise ConnectionError
        store[key] = data

    args = ("b", archive, src, ["set", "a b.csv"], None, flaky, store.__getitem__, 100 if archive.endswith("gz") else 4096)
    with pytest.raises(ConnectionError):
        upload(*args)
    assert f"b/{archive}/parts.json" not in store
    upload(*args)
    assert calls.count(f"b/{archive}/0000") == 1  # not sent twice

    restore("b", archive, tmp_path / "out", store.__getitem__)
    out = tmp_path / "out"
    assert not (out / "set" / "42").is_symlink()
    assert (out / "set" / "42" / "3.jpg").read_bytes() == bytes([3]) * 3000
    assert (out / "a b.csv").read_text() == "x,y\n"

    store[f"b/{archive}/0000"] = b"broken"
    with pytest.raises(AssertionError):
        restore("b", archive, tmp_path / "out2", store.__getitem__)
