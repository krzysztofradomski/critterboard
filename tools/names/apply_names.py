"""Apply fetched and reviewed common names to every region pack and bump their manifest versions."""
import json, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2]
BAD = {"Aulocera circe", "Groene schildpadkever", "Groen zuringhaantje", "Carilia virginea", "Anorthoa munda"}  # Latin synonyms / Dutch from Wikidata
# Names of people and places keep their capital; every other word after the first is written small (except in German).
PROPER = set("""Draparnauda Fabrycjusza Pfeiffera Roesela Smirnowa Ulrichiego Alaska Arizona Armoricana Asso Baja California Carolina
Coahuila Edith Esper Estados Unidos Florida Fonscolombe Graells Halloween Hunt Isabella Juan San Lydia Mann Napoleón Needham
Norteamérica Pacífico Polifemo Rambur Reverdin Sonora Surinam Suzuki Texas Thisbe Turquía Virginia""".split())


def tidy(name, lang):
    if lang != "de":
        name = " ".join(w if w in PROPER else w.lower() for w in name.split())
    return name[:1].upper() + name[1:]


names = json.load(open(ROOT / "tools/names/names.json"))
reviewed = json.load(open(ROOT / "tools/names/reviewed.json"))
manifest_path = ROOT / "packs/v2/manifest.json"
manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
for pack_path in sorted((ROOT / "packs/v2").glob("*.json")):
    if pack_path.name == "manifest.json":
        continue
    pack = json.loads(pack_path.read_text(encoding="utf-8"))
    n = 0
    for b in pack["bugs"]:
        latin = b["latin"]
        got = {l: tidy(v, l) for l, v in names.get(latin, {}).items() if v not in BAD}
        got.update(reviewed.get(latin, {}))
        if got:
            b["names"] = got
            n += 1
        else:
            b.pop("names", None)
    pack["version"] += 1
    manifest["packs"][pack["id"]]["version"] = pack["version"]
    pack_path.write_text(json.dumps(pack, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(pack["id"], "species with names", n, "version", pack["version"])
manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
