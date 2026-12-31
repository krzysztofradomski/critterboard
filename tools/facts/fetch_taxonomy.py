"""Taxonomy (class/order/family) and regions for every pack species.

Class, order and family come from iNaturalist, as listed with each model in training/vision/results
(one tree, so a genus never ends up in two families); SETTLED lists where we keep another choice.
GBIF's name match is not used for them: its old backbone files Polistes under Eumenidae and
Brintesia circe under Lycaenidae. The regions come from GBIF record counts.

Writes tools/facts/taxa.json: {latin: {class, order, family, continents:[GBIF regions]}}.
Run: python3 tools/facts/fetch_taxonomy.py
"""
import csv, json, pathlib, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / "tools/facts/taxa.json"
known = json.load(open(OUT))  # delete the file to fetch every species again
latins = sorted({b["latin"] for p in (ROOT / "packs/v2").glob("*.json") if p.name != "manifest.json" for b in json.load(open(p))["bugs"]} - known.keys())

# iNaturalist family or genus -> the family that GBIF's Catalogue of Life and Wikidata (or the species'
# Wikipedia article) give today.
SETTLED = {
    "Nephilidae": "Araneidae", "Phonognathidae": "Araneidae", "Cicindelidae": "Carabidae", "Sehiridae": "Cydnidae",
    "Libelloides": "Ascalaphidae", "Rhynchophorus": "Dryophthoridae",
}
inat = {r["latin"]: r for p in (ROOT / "training/vision/results").glob("*/species.csv") for r in csv.DictReader(open(p))}

def taxonomy(latin):
    r = inat[latin]
    family = SETTLED.get(latin.split()[0]) or SETTLED.get(r["family"], r["family"])
    # Gall mites: iNaturalist says Sarcoptiformes, Catalogue of Life Trombidiformes (the app has a name for that one).
    order = "Trombidiformes" if family == "Eriophyidae" else r["order"]
    return {"class": r["class"], "order": order, "family": family or None}

def get(url):
    for attempt in range(5):
        try:
            return json.load(urllib.request.urlopen(url, timeout=60))
        except Exception:
            time.sleep(2 * (attempt + 1))  # GBIF throttles bursts of occurrence searches
    return {}

def one(latin):
    m = get("https://api.gbif.org/v1/species/match?name=" + urllib.parse.quote(latin))
    key = m.get("usageKey")
    out = {}
    if key:
        f = get(f"https://api.gbif.org/v1/occurrence/search?taxonKey={key}&limit=0&facet=GBIF_REGION&facetLimit=10")
        facets = f.get("facets") or []
        counts = {c["name"]: c["count"] for c in (facets[0]["counts"] if facets else [])}
        total = sum(counts.values()) or 1
        # Keep regions with at least 1% of records (and 20+), to drop stray or misplaced points.
        out["continents"] = [k for k, v in sorted(counts.items(), key=lambda kv: -kv[1]) if v / total >= 0.01 and v >= 20]
    return latin, out

with ThreadPoolExecutor(3) as ex:
    res = known | dict(ex.map(one, latins))
res = {latin: v | taxonomy(latin) for latin, v in res.items()}
json.dump(res, open(ROOT / "tools/facts/taxa.json", "w"), ensure_ascii=False, indent=1, sort_keys=True)
import collections
print("orders", collections.Counter(v.get("order") for v in res.values()).most_common(30))
print("families", len({v.get("family") for v in res.values()}), "with continents", sum(1 for v in res.values() if v.get("continents")))
