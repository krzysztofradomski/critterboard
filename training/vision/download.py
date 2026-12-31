"""Download sampled photos from the iNaturalist open-data bucket and shrink them.

Reads sampled.tsv + photos.tsv (or a run's credits.csv.gz with --credits), fetches `photos/<id>/medium.<ext>` (≤500 px),
resizes so the short side is 256 px and writes
  images/<split>/<taxon_id>/<photo_id>.jpg
plus images/manifest.csv (photo_id, taxon_id, split, license) for attribution. Photos of species without
a class (select_others.py) go to images/test/unknown and images/teach/<group> and stay out of the manifest.
Run it again to fetch what failed: photos already there are skipped.

Usage:
  python download.py --data /path/to/vdata --threads 48
  python download.py --data /path/to/vdata --credits results/household-v3/credits.csv.gz --short-side 224
    (rebuilds that run's exact photo list and split; needs the run's species.csv in --data)
  python download.py --data $DATA --list $DATA/eval.csv --version large --out $DATA/eval --short-side 768
    (any csv with a photo_id column, all into one folder, or one per split if it has that column)
"""

import argparse
import csv
import gzip
import io
import os
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from functools import partial
from multiprocessing import get_context
from pathlib import Path

import urllib3
from PIL import Image

BUCKET = "https://inaturalist-open-data.s3.amazonaws.com/photos"
CHUNK = 2000  # photos handed to a process at a time


# One pool for all threads: keep-alive connections and a single TLS context
# (a fresh urllib context per request reloads the CA bundle: ~0.3 s CPU each).
POOL = urllib3.PoolManager(maxsize=64, retries=urllib3.Retry(3, backoff_factor=1.5),
                           timeout=urllib3.Timeout(30))


class NotFound(Exception):
    pass


def fetch(url: str) -> bytes:
    r = POOL.request("GET", url)
    if r.status in (403, 404):  # the bucket answers 403 for keys that don't exist
        raise NotFound(url)
    if r.status != 200:
        raise RuntimeError(f"HTTP {r.status}")
    return r.data


def fetch_photo(photo_id: str, exts=("jpg", "jpeg", "png"), version="medium"):
    """<version>.<ext> for a photo whose extension isn't known (credits.csv.gz has none)."""
    for ext in exts:
        try:
            return fetch(f"{BUCKET}/{photo_id}/{version}.{ext}")
        except NotFound:
            continue
    return None


def rows_from_credits(credits_gz: Path, species_csv: Path):
    """Rebuild a run's exact photo list and split from its credits.csv.gz."""
    with species_csv.open() as f:
        taxon = {r["latin"]: r["taxon_id"] for r in csv.DictReader(f)}
    with gzip.open(credits_gz, "rt") as f:
        return [(r["photo_id"], None, r["license"], taxon[r["species"]], r["split"])
                for r in csv.DictReader(f) if r["species"] in taxon]


def other_rows(data: Path):
    """Photos of species without a class: the unknown-animal test and the teachers (select_others.py)."""
    def read(name):
        return list(csv.DictReader((data / name).open())) if (data / name).exists() else []

    return [(r["photo_id"], r["ext"], r["license"], "unknown", "test") for r in read("unknown.csv")] + \
           [(r["photo_id"], r["ext"], r["license"], r["group"], "teach") for r in read("teachers.csv")]


def process(row, out_root: Path, short_side: int, quality: int = 90, version: str = "medium"):
    photo_id, ext, _lic, taxon_id, split = row
    dest = out_root / split / taxon_id / f"{photo_id}.jpg"
    if dest.exists():
        return True
    try:
        data = fetch_photo(photo_id, version=version) if ext is None else fetch(f"{BUCKET}/{photo_id}/{version}.{ext}")
        if data is None:
            return False
        img = Image.open(io.BytesIO(data)).convert("RGB")
        w, h = img.size
        s = short_side / min(w, h)
        if s < 1:
            img = img.resize((round(w * s), round(h * s)), Image.BICUBIC)
        dest.parent.mkdir(parents=True, exist_ok=True)
        part = dest.with_suffix(".part")
        img.save(part, "JPEG", quality=quality)
        os.replace(part, dest)  # an interrupted run never leaves half a photo
        return True
    except Exception:
        return False


def process_many(rows, threads: int, how: tuple) -> int:
    with ThreadPoolExecutor(threads) as pool:
        return sum(pool.map(lambda r: process(r, *how), rows))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", type=Path, required=True)
    ap.add_argument("--threads", type=int, default=48, help="for each process")
    ap.add_argument("--processes", type=int, default=1, help="one process tops out near 5 cores and 200 photos a second")
    ap.add_argument("--short-side", type=int, default=256, help="resize so the short side is this many px")
    ap.add_argument("--quality", type=int, default=90, help="JPEG quality")
    ap.add_argument("--credits", type=Path, help="a run's credits.csv.gz instead of sampled.tsv + photos.tsv")
    ap.add_argument("--splits", nargs="+", default=["train", "val", "test"], help="only these parts of --credits")
    ap.add_argument("--list", type=Path, help="csv with a photo_id column: fetch just these into --out")
    ap.add_argument("--out", type=Path, help="folder for --list")
    ap.add_argument("--version", default="medium", choices=("medium", "large", "original"), help="up to 500, 1024 or 2048 px")
    args = ap.parse_args()

    if args.list:
        # Photos from elsewhere (gbif-...) are already on disk.
        rows = [(r["photo_id"], None, "", "", r.get("split", "")) for r in csv.DictReader(args.list.open()) if r["photo_id"].isdigit()]
    elif args.credits:
        rows = [r for r in rows_from_credits(args.credits, args.data / "species.csv") if r[4] in args.splits]
    else:
        sampled = {}
        with (args.data / "sampled.tsv").open() as f:
            for line in f:
                uuid, taxon_id, split = line.rstrip("\n").split("\t")
                sampled[uuid] = (taxon_id, split)

        rows = []
        with (args.data / "photos.tsv").open() as f:
            for line in f:
                photo_id, ext, lic, uuid = line.rstrip("\n").split("\t")
                taxon_id, split = sampled[uuid]
                rows.append((photo_id, ext, lic, taxon_id, split))

    out_root = args.out if args.list else args.data / "images"
    others = [] if args.list else other_rows(args.data)
    rows_all, ok, seen = [*rows, *others], 0, 0
    chunks = [rows_all[i:i + CHUNK] for i in range(0, len(rows_all), CHUNK)]
    work = partial(process_many, threads=args.threads, how=(out_root, args.short_side, args.quality, args.version))
    with ProcessPoolExecutor(args.processes, mp_context=get_context("fork")) as pool:
        for chunk, n in zip(chunks, pool.map(work, chunks) if args.processes > 1 else map(work, chunks)):
            ok, seen = ok + n, seen + len(chunk)
            print(f"{seen}/{len(rows_all)}  ok={ok} failed={seen - ok}", flush=True)
    failed = seen - ok

    print(f"done: ok={ok} failed={failed}")
    if args.list:
        return
    with (out_root / "manifest.csv").open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["photo_id", "taxon_id", "split", "license"])
        for photo_id, _ext, lic, taxon_id, split in rows:
            if (out_root / split / taxon_id / f"{photo_id}.jpg").exists():
                w.writerow([photo_id, taxon_id, split, lic])


if __name__ == "__main__":
    main()
