"""python -m pytest training/vision/test_build_icon_atlas.py"""

import json
import sys

import build_icon_atlas

WEBP = b"RIFF\x00\x00\x00\x00WEBP"


def test_keep_carries_old_icons_and_credits_over(tmp_path, monkeypatch):
    old = tmp_path / "v1.bin"
    old.write_bytes(WEBP + b"bee")
    (tmp_path / "CREDITS.md").write_text("| *Apis mellifera* | [1](u) | CC-BY | Ann |\n")
    pack = tmp_path / "pack.json"
    pack.write_text(json.dumps({"id": "p", "version": 1, "icons": {"url": "http://x/v1.bin", "index": {"bee": [0, 15]}}, "bugs": [
        {"id": "slug", "latin": "Limax maximus"}, {"id": "bee", "latin": "Apis mellifera"},
        {"id": "none", "latin": "Nullus nullus"}]}))
    (tmp_path / "m.json").write_text('{"packs": {"p": {"version": 1}}}')
    (tmp_path / "labels.csv").write_text("index,taxon_id,latin\n0,1,Apis mellifera\n1,2,Limax maximus\n")
    (tmp_path / "observers.tsv").write_text("id\tlogin\tname\n7\tbob\tBob B\n")
    icons = tmp_path / "icons"
    icons.mkdir()
    (icons / "2.webp").write_bytes(WEBP + b"slugs")
    (icons / "selection.csv").write_text("taxon_id,latin,photo_id,license,observer_id\n2,Limax maximus,55,CC0,7\n")
    args = {"icons": icons, "labels": tmp_path / "labels.csv", "observers": tmp_path / "observers.tsv", "pack": pack,
            "manifest": tmp_path / "m.json", "atlas": tmp_path / "v2.bin", "url": "u", "icons-version": 2,
            "pack-version": 5, "keep": pack}
    monkeypatch.setattr(sys, "argv", ["x", *(str(v) for k, a in args.items() for v in (f"--{k}", a))])
    build_icon_atlas.main()
    assert (tmp_path / "v2.bin").read_bytes() == WEBP + b"slugs" + WEBP + b"bee"
    assert json.loads(pack.read_text())["icons"]["index"] == {"slug": [0, 17], "bee": [17, 15]}
    text = (tmp_path / "CREDITS.md").read_text()
    assert "2 icons: 1 from CC0 photos, 1 from CC-BY" in text and "| CC-BY | Ann |" in text and "Bob B" in text
