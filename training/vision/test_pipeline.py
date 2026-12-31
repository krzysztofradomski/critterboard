"""The whole chain on tiny made-up data: iNaturalist's lists -> classes, teachers, photos -> training -> report.
Needs mawk. About 20 seconds.

python -m pytest training/vision/test_pipeline.py"""

import csv
import gzip
import io
import json
import os
import subprocess
import sys
from pathlib import Path

import numpy as np
import timm
import torch
from PIL import Image

import app_eval
import download
import merge_garden
import place_counts
import select_commercial
import select_garden
import select_others
import train
import trials
from splits import split_of_observer

HERE = Path(__file__).parent
ARCH = "vit_tiny_patch16_224"
PEOPLE = {s: [str(i) for i in range(3000) if split_of_observer(str(i), 0, 0.10, 0.065) == s] for s in ("train", "val", "test")}
OLD, NEW, REST = ["1", "2", "3"], ["11", "12", "13", "14"], [str(t) for t in range(21, 41)]


def write_csv(path, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    with (gzip.open(path, "wt", newline="") if path.suffix == ".gz" else path.open("w", newline="")) as f:
        csv.writer(f).writerows(rows)


def test_from_lists_to_report(tmp_path, monkeypatch):
    data, dumps = tmp_path / "data", tmp_path / "dumps"
    groups = {n: str(900 + i) for i, n in enumerate(select_garden.read_list(HERE / "garden_groups.txt"))}
    taxa = [("47158", "48460", "50", "class", "Insecta", "true"), ("100", "48460/47158", "40", "order", "Coleoptera", "true"),
            ("110", "48460/47158/100", "30", "family", "Carabidae", "true"), ("111", "48460/47158/100/110", "20", "genus", "Carabus", "true")]
    taxa += [(i, "48460/47158", "30", "family", n, "true") for n, i in groups.items()]
    taxa += [(t, "48460/47158/100/110/111", "10", "species", f"Carabus s{t}", "true") for t in OLD + NEW + REST]

    obs, photos, credits = [], [], [["photo_id", "license", "photographer", "inaturalist_login", "species", "split", "source"]]
    for t in OLD + NEW + REST:
        for split, n in (("train", 14), ("val", 3), ("test", 4)):
            for i in range(n):
                uuid, pid, who = f"u{t}{split}{i}", str(len(photos) + 1000), PEOPLE[split][i]
                here = ("52.2", "21.0") if i % 2 else ("40.7", "-74.0")
                obs.append((uuid, who, *here, "", t, "research", "2024-07-01", ""))
                photos.append(("x", pid, uuid, who, "jpg", "CC-BY", "9", "9", "0"))
                if t in OLD:
                    credits.append([pid, "CC-BY", "P", "p", f"Carabus s{t}", split, ""])
    heads = {"taxa": "taxon_id ancestry rank_level rank name active",
             "observations": "observation_uuid observer_id latitude longitude positional_accuracy taxon_id quality_grade observed_on anomaly_score",
             "photos": "photo_uuid photo_id observation_uuid observer_id extension license width height position"}
    for name, rows in (("taxa", taxa), ("observations", obs), ("photos", photos)):
        dumps.mkdir(exist_ok=True)
        with gzip.open(dumps / f"{name}.csv.gz", "wt") as f:
            f.write(heads[name].replace(" ", "\t") + "\n" + "".join("\t".join(r) + "\n" for r in rows))

    head = ["taxon_id", "latin", "class", "order", "family", "obs_count", "forced"]
    old = [[t, f"Carabus s{t}", "Insecta", "Coleoptera", "Carabidae", 1, 0] for t in OLD] + [[i, n, "Insecta", "", n, 1, 1] for n, i in groups.items()]
    write_csv(tmp_path / "old_species.csv", [head, *old, ["0", "No animal", "", "", "", 0, 1]])
    write_csv(data / "old/species.csv", [head, *old])
    write_csv(tmp_path / "credits.csv.gz", credits)
    earlier_tests = [r[0] for r in credits[1:] if r[5] != "train"]

    # An earlier test of the old model: two animals it had no class for, one it had.
    fresh = [["photo_id", "species", "region", "kind"]]
    for t, kind in (("11", "unknown"), ("40", "unknown"), ("1", "known")):
        n = next(i for i, o in enumerate(obs) if o[5] == t)
        fresh.append([photos[n][1], f"Carabus s{t}", "E", kind])
    write_csv(tmp_path / "fresh.csv", fresh)

    def noise(_url=None):
        buf = io.BytesIO()
        Image.effect_noise((200, 150), 80).convert("RGB").save(buf, "JPEG")
        return buf.getvalue()

    def run(main, *args):
        monkeypatch.setattr(sys, "argv", ["x", *map(str, args)])
        main()

    def shell(script):
        subprocess.run(["bash", str(HERE / script)], check=True, capture_output=True, env={**os.environ, "DATA": str(data), "BUCKET": dumps.as_uri()})

    monkeypatch.setattr(download, "fetch", noise)
    for split in ("train", "test"):
        (data / "backgrounds" / split).mkdir(parents=True)
        for i in range(3):
            (data / "backgrounds" / split / f"9{i}{split}.jpg").write_bytes(noise())
    write_csv(data / "backgrounds/manifest.csv", [["photo_id", "split", "observer"], *[[f"9{i}{s}", s, f"{s}{i}"] for s in ("train", "test") for i in range(3)]])

    # Lists and choices.
    shell("stream_garden.sh")
    (data / "more.txt").write_text("1\n")
    run(select_garden.main, "--data", data, "--old", tmp_path / "old_species.csv", "--europe", 4, "--north-america", 4, "--more", data / "more.txt")
    (data / "want_photos.txt").write_text("\n".join([*earlier_tests, *(r[0] for r in fresh[1:])]))
    shell("stream_commercial_photos.sh")
    run(select_commercial.main, "--data", data, "--min-photos", 10, "--per-species", 250, "--quota", 3, 3, "--skip", tmp_path / "credits.csv.gz", tmp_path / "fresh.csv",
        "--more", data / "more.txt")
    run(select_others.main, "--data", data, "--old", tmp_path / "old_species.csv", "--skip", tmp_path / "credits.csv.gz",
        tmp_path / "fresh.csv", "--aside", tmp_path / "fresh.csv", "--per-species", 5, "--unknown", 12)
    com = data / "commercial"
    chosen = {r["taxon_id"] for r in csv.DictReader((com / "species.csv").open())}
    teachers, unknown = (list(csv.DictReader((com / f"{n}.csv").open())) for n in ("teachers", "unknown"))
    assert len(chosen) == 3
    assert not chosen & {r["taxon_id"] for r in teachers} and not {r["taxon_id"] for r in teachers} & {r["taxon_id"] for r in unknown}

    assert "40" not in {r["taxon_id"] for r in teachers}  # an animal of the earlier test stays unknown
    used = {line.split("\t")[0] for line in (com / "photos.tsv").open()} | {r["photo_id"] for r in [*teachers, *unknown]}
    assert not used & {*earlier_tests, *(r[0] for r in fresh[1:])}

    # Photos, places, one training folder.
    run(download.main, "--data", com, "--short-side", 64, "--threads", 4)
    run(download.main, "--data", data / "old", "--credits", tmp_path / "credits.csv.gz", "--short-side", 64, "--threads", 4)
    run(place_counts.main, "--data", data)
    run(merge_garden.main, "--old", data / "old", "--new", com, "--backgrounds", data / "backgrounds", "--taxa", data / "taxa.tsv", "--out", data / "merged")
    species = list(csv.DictReader((data / "merged/species.csv").open()))
    assert len(species) == len(OLD) + len(groups) + 3 + 1

    # Training from the old model.
    torch.save(timm.create_model(ARCH, num_classes=len(old) + 1).state_dict(), tmp_path / "old.pth")
    write_csv(tmp_path / "labels.csv", [["index", "taxon_id", "latin"], *[[i, r[0], r[1]] for i, r in enumerate([*old, ["0", "No animal"]])]])
    run(train.main, "--data", data / "merged", "--arch", ARCH, "--init", tmp_path / "old.pth", "--init-labels",
        tmp_path / "labels.csv", "--out", tmp_path / "run", "--epochs", 1, "--size", 64, "--start-size", 64, "--batch", 32, "--workers", 0, "--device", "cpu",
        "--backgrounds", data / "backgrounds/train", "--field-p", 0.5, "--label-smoothing", 0, "--teachers")
    assert (tmp_path / "run/best.pth").exists() and (tmp_path / "run/species.csv").exists()

    # Trials. The run just made stands in for the old model.
    run(trials.main, "confused", "--data", data / "merged", "--run", tmp_path / "run", "--arch", ARCH, "--out", tmp_path, "--workers", 0)
    run(trials.main, "make", "--data", data / "merged", "--confused", tmp_path / "confused.csv", "--old", tmp_path / "old_species.csv", "--out",
        tmp_path / "trial", "--workers", 2)
    run(trials.main, "score", "--data", data / "merged", "--unknown", com, "--old", tmp_path / "old_species.csv", "--run",
        tmp_path / "run", "--arch", ARCH, "--out", tmp_path / "trials.json", "--workers", 0)
    assert 0 <= json.loads((tmp_path / "trials.json").read_text())["run"]["named@3%"] <= 1

    # The apps' steps.
    run(app_eval.main, "list", "--data", data, "--old", tmp_path / "old_species.csv", "--fresh", tmp_path / "fresh.csv",
        "--skip", tmp_path / "credits.csv.gz")  # its own test photos may still be tested on
    run(download.main, "--data", data, "--list", data / "eval.csv", "--version", "large", "--out", data / "eval", "--short-side", 768, "--threads", 4)
    run(app_eval.main, "place", "--data", data, "--run", tmp_path / "run", "--arch", ARCH, "--workers", 0)
    assert json.loads((tmp_path / "run/place.json").read_text())["photos"] == 18
    run(app_eval.main, "score", "--data", data, "--run", tmp_path / "run", "--arch", ARCH, "--shots", 2, "--workers", 2)
    run(app_eval.main, "rules", "--data", data, "--run", tmp_path / "run", "--place", "A0", "A1 0.1", "A2 0.1 0.5", "A3 0.1 0.25")
    result = json.loads((tmp_path / "run/app_eval.json").read_text())
    assert len(result) == 4 * 2 * (2 + 3)
    known = result["critter auto B2 A1 0.1"]["new cutoff"]
    assert set(known) == {"known_old", "known_new", "plants", "unknown", "unknown_europe", "big", "small", "fresh_known", "fresh_unknown"}
    assert np.isfinite([v for part in known.values() for v in part.values()]).all()
