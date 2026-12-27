"""python -m pytest training/vision/test_build_pack.py"""

import json
import sys

import build_pack


def test_only_new_species_seen_in_the_region_join_the_pack(tmp_path, monkeypatch):
    (tmp_path / "species.csv").write_text(
        "taxon_id,latin,class,order,family,obs_count,forced\n"
        "1,Apis mellifera,Insecta,Hymenoptera,Apidae,9,0\n"
        "2,Limax maximus,Gastropoda,Stylommatophora,Limacidae,90000,0\n"
        "3,Danaus erippus,Insecta,Lepidoptera,Nymphalidae,90000,0\n")
    (tmp_path / "labels.csv").write_text("index,taxon_id,latin\n0,1,Apis mellifera\n1,2,Limax maximus\n2,3,Danaus erippus\n")
    (tmp_path / "regions.csv").write_text("taxon_id,europe,north_america\n2,6000,5\n3,4,90000\n")
    bee = {"id": "hcat", "latin": "Apis mellifera", "name": "Honey Bee"}
    pack = tmp_path / "pack.json"
    pack.write_text(json.dumps({"id": "x", "version": 1, "modelUrl": "old", "modelVersion": 7, "bugs": [bee]}))
    monkeypatch.setattr(sys, "argv", [
        "build_pack.py", "--data", str(tmp_path), "--labels", str(tmp_path / "labels.csv"), "--pack", str(pack),
        "--version", "2", "--model-url", "new", "--regions", str(tmp_path / "regions.csv")])
    build_pack.main()
    out = json.loads(pack.read_text())
    assert [b["latin"] for b in out["bugs"]] == ["Apis mellifera", "Limax maximus"]
    assert out["bugs"][0] == bee and out["bugs"][1]["emoji"] == "🐌" and out["bugs"][1]["rarity"] == "rare"
    assert out["labelMap"] == {"Apis mellifera": 0, "Limax maximus": 1, "Danaus erippus": 2}
    assert out["modelVersion"] == 8


def test_a_shared_species_keeps_the_other_packs_entry(tmp_path, monkeypatch):
    (tmp_path / "species.csv").write_text(
        "taxon_id,latin,class,order,family,obs_count,forced\n1,Vanessa atalanta,Insecta,Lepidoptera,Nymphalidae,9,0\n"
        "2,Aglais io,Insecta,Lepidoptera,Nymphalidae,9,0\n")
    (tmp_path / "labels.csv").write_text("index,taxon_id,latin\n0,1,Vanessa atalanta\n1,2,Aglais io\n")
    (tmp_path / "regions.csv").write_text("taxon_id,europe,north_america\n1,900,90000\n2,900,3\n")
    admiral, peacock = {"id": "radm", "latin": "Vanessa atalanta", "xp": 20}, {"id": "peac", "latin": "Aglais io"}
    europe, pack = tmp_path / "eu.json", tmp_path / "na.json"
    europe.write_text(json.dumps({"bugs": [admiral, peacock]}))
    pack.write_text(json.dumps({"id": "na", "version": 0, "bugs": []}))
    monkeypatch.setattr(sys, "argv", [
        "build_pack.py", "--data", str(tmp_path), "--labels", str(tmp_path / "labels.csv"), "--pack", str(pack),
        "--version", "1", "--model-url", "m", "--regions", str(tmp_path / "regions.csv"), "--region", "north_america",
        "--shared", str(europe)])
    build_pack.main()
    assert json.loads(pack.read_text())["bugs"] == [admiral]
