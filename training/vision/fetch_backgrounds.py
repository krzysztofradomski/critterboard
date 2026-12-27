"""~800 CC0 research-grade plant photos, European by default, as busy backgrounds (iNaturalist API).

  python fetch_backgrounds.py --data $DATA [--pages 4] [--place 97391 97394]   # Europe, North America

Writes backgrounds/{train,test}/<photo_id>.jpg (split by photographer, field_aug.bg_split) and
backgrounds/manifest.csv. A plant photo can still show an insect now and then; that
noise is accepted.
"""
import argparse
import csv
import json
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from download import fetch
from field_aug import bg_split

API = ("https://api.inaturalist.org/v1/observations?taxon_id=47126&place_id={}"
       "&photo_license=cc0&quality_grade=research&per_page=200&order_by=random&page={}")


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", type=Path, required=True)
    ap.add_argument("--pages", type=int, default=4, help="pages of 200 per place")
    ap.add_argument("--place", type=int, nargs="+", default=[97391], help="iNaturalist place ids: 97391 Europe, 97394 North America")
    args = ap.parse_args()
    root = args.data / "backgrounds"
    rows, jobs = {}, []
    for place in args.place:
        for page in range(1, args.pages + 1):
            for obs in json.loads(get(API.format(place, page)))["results"]:
                if not obs["photos"]:
                    continue
                ph, login = obs["photos"][0], obs["user"]["login"]
                pid, split = str(ph["id"]), bg_split(login)
                if pid not in rows:
                    jobs.append((ph["url"].replace("/square.", "/medium."), root / split / f"{pid}.jpg"))
                rows[pid] = [pid, split, "CC0", login, f"https://www.inaturalist.org/photos/{pid}"]
            time.sleep(1.0)  # iNaturalist asks for <= 1 request/s; the photos come from its open-data bucket
    for split in ("train", "test"):
        (root / split).mkdir(parents=True, exist_ok=True)

    def save(job):
        url, dest = job
        if not dest.exists():
            dest.write_bytes(fetch(url))  # retries dropped connections

    with ThreadPoolExecutor(8) as pool:
        list(pool.map(save, jobs))
    with (root / "manifest.csv").open("w", newline="") as f:
        csv.writer(f).writerows([["photo_id", "split", "license", "observer", "url"], *rows.values()])
    print({s: sum(r[1] == s for r in rows.values()) for s in ("train", "test")}, len({r[3] for r in rows.values()}), "photographers")


if __name__ == "__main__":
    main()
