"""python -m pytest training/vision/test_backup_r2.py"""

import pytest

from backup_r2 import restore, upload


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
