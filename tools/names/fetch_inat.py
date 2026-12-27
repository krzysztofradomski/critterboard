"""Look up common names by iNaturalist taxon id, 30 taxa per request, for species a new model adds.

Usage: python3 tools/names/fetch_inat.py <labels.csv or species.csv>
Adds missing English names to training/vision/names_en.csv and missing pl/de/es names to tools/names/names.json.
Names already there stay. iNaturalist falls back to English when a language has no name; those are skipped.
"""
import csv, json, pathlib, sys, time, urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[2]
EN, OTHER = ROOT / "training/vision/names_en.csv", ROOT / "tools/names/names.json"


def pick(taxon, lang):
    """The taxon's name in `lang`, or None when iNaturalist only has the English or the Latin one."""
    name = (taxon.get("preferred_common_name") or "").strip()
    english = (taxon.get("english_common_name") or "").strip()
    if not name or name.lower() == taxon["name"].lower() or (lang != "en" and name.lower() == english.lower()):
        return None
    return name[:1].upper() + name[1:]


def fetch(ids, lang):
    url = f"https://api.inaturalist.org/v1/taxa/{','.join(ids)}?locale={lang}"
    req = urllib.request.Request(url, headers={"User-Agent": "species-names-script/1.0"})
    for attempt in range(5):
        try:
            return {str(t["id"]): t for t in json.load(urllib.request.urlopen(req, timeout=60))["results"]}
        except OSError:
            time.sleep(5 * (attempt + 1))
    raise SystemExit(f"no answer for {url}")


if __name__ == "__main__":
    rows = [r for r in csv.DictReader(open(sys.argv[1])) if r["taxon_id"] != "0"]
    en = {r["latin"]: r["name"] for r in csv.DictReader(EN.open())}
    other = json.loads(OTHER.read_text())
    for lang in ("en", "pl", "de", "es"):
        todo = [r for r in rows if (r["latin"] not in en if lang == "en" else lang not in other.get(r["latin"], {}))]
        found = 0
        for i in range(0, len(todo), 30):
            chunk = todo[i:i + 30]
            taxa = fetch([r["taxon_id"] for r in chunk], lang)
            for r in chunk:
                name = r["taxon_id"] in taxa and pick(taxa[r["taxon_id"]], lang)
                if name:
                    found += 1
                    if lang == "en":
                        en[r["latin"]] = name
                    else:
                        other.setdefault(r["latin"], {})[lang] = name
            time.sleep(1)
        print(lang, "missing", len(todo), "found", found, flush=True)
    with EN.open("w", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["latin", "name"])
        w.writerows(en.items())
    OTHER.write_text(json.dumps(other, ensure_ascii=False, indent=1, sort_keys=True))
