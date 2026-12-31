"""Free photos from Arter.dk, Denmark's national species portal, through GBIF: a second source besides
iNaturalist, with other people, cameras and habits.

  python gbif_photos.py --data $DATA --classes $DATA/merged/species.csv --photos $DATA/merged/images

Writes $DATA/arter/images/train/<taxon_id>/ (merge_garden.py --more), $DATA/arter/test/<taxon_id>/, credits.csv
and photo_places.csv. Rules: the licence of the photo itself, not of its record; CC0 or CC-BY; somebody to
credit; photographers are either for training or for testing; no near-copies of an iNaturalist photo of the
same species, because one person may post to both.
"""

import argparse
import csv
import hashlib
import io
import json
import random
import re
import urllib.parse
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from pathlib import Path

import urllib3
from PIL import Image

from splits import split_of_observer

API = "https://api.gbif.org/v1"
ARTER = "963a6b96-4d22-4428-86e4-afee52cf4a8e"
POOL = urllib3.PoolManager(maxsize=8, retries=urllib3.Retry(4, backoff_factor=2, status_forcelist=(429, 500, 502, 503, 504)),
                           timeout=urllib3.Timeout(60))


def get(url):
    r = POOL.request("GET", url)
    if r.status != 200:
        raise RuntimeError(f"HTTP {r.status} {url}")
    return r.data


def licence(text):
    """CC0 or CC-BY, any version. Everything else, NC, ND and SA too, is None."""
    if re.search(r"creativecommons\.org/publicdomain/zero/", text or ""):
        return "CC0"
    return "CC-BY" if re.search(r"creativecommons\.org/licenses/by/", text or "") else None


def free_photo(record):
    """The record's first free photo, or None. Only one: photos of one record show the same animal."""
    for i, m in enumerate(record.get("media", [])):
        person = m.get("creator") or m.get("rightsHolder") or record.get("recordedBy")
        if m.get("type") == "StillImage" and m.get("identifier") and person and (lic := licence(m.get("license"))):
            lat, lon = record.get("decimalLatitude"), record.get("decimalLongitude")
            placed = lat is not None and lon is not None
            return {"photo_id": f"gbif-{record['key']}-{i}", "key": record["key"], "url": m["identifier"], "license": lic,
                    "person": person, "region": "E", "lat": f"{lat:.2f}" if placed else "", "lon": f"{lon:.2f}" if placed else "",
                    "month": record.get("month") or ""}
    return None


def choose(photos, train, test, per_person=3):
    """Up to `train` and `test` photos with their split. A tenth of the photographers are for testing."""
    photos = sorted(photos, key=lambda p: p["photo_id"])
    random.Random(0).shuffle(photos)
    seen, left, got = Counter(), {"train": train, "test": test}, []
    for p in photos:
        split = "test" if split_of_observer(f"arter:{p['person']}", 0, 0.10, 0) == "test" else "train"
        if left[split] and seen[p["person"]] < per_person:
            seen[p["person"]] += 1
            left[split] -= 1
            got.append(p | {"split": split})
    return got


def one_key_each(keys):
    """Drop names GBIF doesn't know, and classes it treats as one species: their photos could be either."""
    n = Counter(keys.values())
    return {t: k for t, k in keys.items() if k and n[k] == 1}


def species_key(latin):
    """GBIF's accepted species for a name, old names included; exact matches only."""
    q = urllib.parse.urlencode({"name": latin, "strict": "true", "kingdom": "Animalia"})
    m = json.loads(get(f"{API}/species/match?{q}"))
    return m.get("speciesKey") if m.get("matchType") == "EXACT" and m.get("rank") == "SPECIES" else None


def species_with_photos():
    """GBIF gives 1,000 species an answer at most, plants and fungi included."""
    have = set()
    for start in range(0, 100_000, 1000):
        found = json.loads(get(f"{API}/occurrence/search?datasetKey={ARTER}&mediaType=StillImage&limit=0&facet=speciesKey"
                               f"&facetLimit=1000&facetOffset={start}"))["facets"][0]["counts"]
        have |= {int(c["name"]) for c in found}
        if len(found) < 1000:
            return have
    raise RuntimeError("more than 100,000 species?")


def cache_url(key, url):
    """GBIF's own 800 px copy; the originals are about 2 MB each, on a small public server."""
    return f"{API}/image/cache/fit-in/800x800/occurrence/{key}/media/{hashlib.md5(url.encode()).hexdigest()}"


def dhash(img):
    """64 bits: is each spot brighter than its right neighbour? Survives shrinking and recompressing."""
    px = img.convert("L").resize((9, 8), Image.BILINEAR).tobytes()
    return sum((px[r * 9 + c] > px[r * 9 + c + 1]) << (r * 8 + c) for r in range(8) for c in range(8))


def near_copy(h, others, bits=6):
    return any((h ^ o).bit_count() <= bits for o in others)


def hashes(folder: Path):
    return [dhash(Image.open(p)) for p in folder.glob("*.jpg")]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", type=Path, required=True)
    ap.add_argument("--classes", type=Path, required=True, help="species.csv of the model to train")
    ap.add_argument("--photos", type=Path, required=True, help="images/<split>/<taxon_id> of those classes")
    ap.add_argument("--per-class", type=int, default=20)
    ap.add_argument("--test", type=int, default=2000)
    ap.add_argument("--short-side", type=int, default=320)
    ap.add_argument("--quality", type=int, default=90)
    args = ap.parse_args()
    out = args.data / "arter"
    out.mkdir(parents=True, exist_ok=True)

    names = {r["taxon_id"]: r["latin"] for r in csv.DictReader(args.classes.open()) if " " in r["latin"] and r["taxon_id"] != "0"}
    # Four at a time, for names and photos alike: these are free public services.
    with ThreadPoolExecutor(4) as pool:
        keys = one_key_each(dict(zip(names, pool.map(species_key, names.values()))))
        have = species_with_photos()
        wanted = {t: k for t, k in keys.items() if k in have}
        print(f"{len(names)} species, {len(keys)} matched by name, {len(wanted)} with Danish photos", flush=True)

        def records(item):
            t, k = item
            found = json.loads(get(f"{API}/occurrence/search?datasetKey={ARTER}&mediaType=StillImage&speciesKey={k}&limit=300"))
            free = [p for r in found["results"] if (p := free_photo(r))]
            return [p | {"taxon_id": t} for p in choose(free, args.per_class, 5)]

        picked = [p for ps in pool.map(records, wanted.items()) for p in ps]
        tests = [p for p in picked if p["split"] == "test"]
        random.Random(0).shuffle(tests)
        picked = [p for p in picked if p["split"] == "train"] + tests[: args.test]
        print(f"{len(picked)} photos to fetch", flush=True)

        with ProcessPoolExecutor() as cpus:
            taxa = sorted({p["taxon_id"] for p in picked})
            folders = [(t, d / t) for t in taxa for d in sorted(args.photos.iterdir()) if d.name != "teach" and (d / t).is_dir()]
            known = defaultdict(list)
            for (t, _), hs in zip(folders, cpus.map(hashes, [d for _, d in folders], chunksize=8)):
                known[t] += hs

        def fetch(p):
            folder = out / ("images/train" if p["split"] == "train" else "test") / p["taxon_id"]
            dest = folder / f"{p['photo_id']}.jpg"
            if dest.exists():
                return "ok"
            try:
                img = Image.open(io.BytesIO(get(cache_url(p["key"], p["url"])))).convert("RGB")
            except Exception as e:  # one broken photo must not stop the other 20,000
                return f"failed: {type(e).__name__}"
            if near_copy(dhash(img), known[p["taxon_id"]]):
                return "near-copy"
            # Test photos stay as they are: app_eval.py searches them like a phone photo.
            s = min(1, args.short_side / min(img.size)) if p["split"] == "train" else 1
            folder.mkdir(parents=True, exist_ok=True)
            img.resize((round(img.width * s), round(img.height * s)), Image.BICUBIC).save(dest, "JPEG", quality=args.quality)
            return "ok"

        results = list(pool.map(fetch, picked))
    print(dict(Counter(results)))
    kept = [p for p, r in zip(picked, results) if r == "ok"]
    with (out / "credits.csv").open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["photo_id", "license", "photographer", "species", "split", "source"])
        w.writerows([p["photo_id"], p["license"], p["person"], names[p["taxon_id"]], p["split"],
                     f"https://www.gbif.org/occurrence/{p['key']}"] for p in kept)
    with (out / "photo_places.csv").open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["photo_id", "region", "lat", "lon", "month"])
        w.writerows([p[k] for k in ("photo_id", "region", "lat", "lon", "month")] for p in kept if p["lat"])
    print(f"{len(kept)} photos by {len({p['person'] for p in kept})} people, {dict(Counter(p['split'] for p in kept))}")


if __name__ == "__main__":
    main()
