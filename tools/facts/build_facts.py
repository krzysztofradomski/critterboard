"""Merge taxonomy (taxa.json), sizes (wiki_en.json), seasons (season.json), descriptions
(about.json) and rule-based habitat/diet into every region pack.

Each pack species gets `facts`: {o: order, fa: family, h: habitat key, d: diet key,
sz: [lo_mm, hi_mm], k: 'l'|'w' (length|wingspan), r: [GBIF regions], m: 12 digits 0-9 (records
per month in Europe, or North America with na: true, Jan..Dec, relative to the busiest), ab: {lang: short Wikipedia description}}.
Habitat and diet are *typical for the family/order* (rules below), not species-specific research;
size comes from the English Wikipedia text and range and season from GBIF record counts.
The pack versions are bumped.
Run after fetch_taxonomy.py, fetch_wiki.py, fetch_season.py and fetch_about.py:
python3 tools/facts/build_facts.py
"""
import json, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2]
taxa = json.load(open(ROOT / "tools/facts/taxa.json"))
wiki = json.load(open(ROOT / "tools/facts/wiki_en.json"))
season = json.load(open(ROOT / "tools/facts/season.json"))
about = json.load(open(ROOT / "tools/facts/about.json"))
european = {b["latin"] for b in json.load(open(ROOT / "packs/eu-ce.json"))["bugs"]}

AQUATIC_HEMIPTERA = {"Notonectidae", "Corixidae", "Nepidae", "Gerridae", "Naucoridae", "Pleidae", "Veliidae", "Hydrometridae"}
PRED_HEMIPTERA = {"Reduviidae", "Nabidae", "Anthocoridae", "Notonectidae", "Nepidae", "Gerridae", "Naucoridae"}
BEES = {"Apidae", "Andrenidae", "Megachilidae", "Halictidae", "Colletidae", "Melittidae"}
PARASITOID_HYM = {"Ichneumonidae", "Braconidae", "Chalcididae", "Pompilidae", "Sphecidae", "Crabronidae", "Ichneumonoidea", "Scoliidae", "Tiphiidae"}

def diet(order, fam):
    if order == "Lepidoptera": return "lepi"
    if order == "Odonata": return "predator_flying"
    if order == "Orthoptera": return "grass" if fam == "Acrididae" else "plants_insects"
    if order == "Araneae": return "spiders"
    if order == "Opiliones": return "harvestman"
    if order in ("Mantodea", "Scorpiones"): return "predator"
    if order == "Phasmida": return "leaves"
    if order in ("Blattodea", "Dermaptera", "Psocodea", "Zygentoma"): return "detritus"
    if order == "Neuroptera": return "predator"
    if order == "Mecoptera": return "scavenge"
    if order in ("Trombidiformes", "Thysanoptera"): return "sap"
    if order == "Stylommatophora": return "leaves"
    if order in ("Trichoptera", "Ephemeroptera"): return "nonfeeding"
    if order == "Ixodida": return "blood"
    if order == "Coleoptera":
        if fam == "Coccinellidae": return "aphid_eaters"
        if fam in ("Carabidae", "Staphylinidae", "Cantharidae", "Cleridae"): return "predator"
        if fam in ("Cerambycidae", "Lucanidae", "Buprestidae"): return "wood"
        if fam in ("Chrysomelidae", "Curculionidae"): return "leaves"
        if fam in ("Scarabaeidae", "Geotrupidae"): return "beetle_mixed"
        if fam in ("Oedemeridae", "Meloidae"): return "pollen"
        if fam == "Tenebrionidae": return "detritus"
        return "varied"
    if order == "Hemiptera": return "predator" if fam in PRED_HEMIPTERA else "sap"
    if order == "Hymenoptera":
        if fam in BEES: return "nectar_pollen"
        if fam == "Vespidae": return "wasp"
        if fam == "Formicidae": return "omnivore_ant"
        if fam in ("Cynipidae", "Diplolepididae"): return "gall"
        if fam in PARASITOID_HYM: return "parasitoid"
        if fam == "Tenthredinidae": return "leaves"
        return "varied"
    if order == "Diptera":
        if fam == "Syrphidae": return "hoverfly"
        if fam in ("Tachinidae", "Bombyliidae"): return "parasitoid"
        if fam == "Asilidae": return "predator"
        return "varied"
    return "varied"

def habitat(order, fam):
    if order == "Odonata" or order in ("Trichoptera", "Ephemeroptera"): return "water"
    if order == "Orthoptera": return "grassland"
    if order == "Araneae": return "vegetation"
    if order in ("Opiliones", "Blattodea", "Stylommatophora"): return "leaflitter"
    if order in ("Trombidiformes", "Thysanoptera"): return "plants"
    if order == "Mantodea": return "dry_sunny"
    if order in ("Dermaptera", "Psocodea", "Zygentoma"): return "crevices"
    if order == "Neuroptera": return "vegetation"
    if order == "Mecoptera": return "damp_woods"
    if order in ("Ixodida", "Scorpiones"): return "ground"
    if order == "Megaloptera": return "water"
    if order == "Phasmida": return "plants"
    if order == "Coleoptera":
        if fam in ("Cerambycidae", "Lucanidae", "Buprestidae"): return "deadwood"
        if fam in ("Carabidae", "Staphylinidae", "Tenebrionidae", "Geotrupidae", "Scarabaeidae"): return "ground"
        return "flowery"
    if order == "Hemiptera": return "water" if fam in AQUATIC_HEMIPTERA else "plants"
    if order == "Hymenoptera": return "ground" if fam == "Formicidae" else "flowery"
    return "flowery"

for path in sorted((ROOT / "packs").glob("*.json")):
    if path.name == "manifest.json": continue
    pack = json.load(open(path))
    n = 0
    for b in pack["bugs"]:
        t = taxa.get(b["latin"]) or {}
        w = wiki.get(b["latin"]) or {}
        order, fam = t.get("order"), t.get("family")
        f = {}
        if order: f["o"] = order
        if fam: f["fa"] = fam
        if order:
            f["h"], f["d"] = habitat(order, fam), diet(order, fam)
        sz = w.get("size_mm")
        if sz and sz[0] >= 1.5:  # drops eggs/larvae mis-read as the adult
            f["sz"], f["k"] = sz, "w" if w.get("kind") == "wingspan" else "l"
        if t.get("continents"): f["r"] = t["continents"]
        months = season.get(b["latin"])
        if months and sum(months) >= 50:  # a handful of records makes no season
            top = max(months)
            f["m"] = "".join(str(round(9 * c / top)) for c in months)
            if b["latin"] not in european: f["na"] = True  # counted in North America
        if about.get(b["latin"]): f["ab"] = about[b["latin"]]
        if f:
            b["facts"] = f
            n += 1
        else:
            b.pop("facts", None)
    pack["version"] += 1
    path.write_text(json.dumps(pack, ensure_ascii=False, indent=2) + "\n")
    count = lambda k: sum(1 for b in pack["bugs"] if k in b.get("facts", {}))
    print(pack["id"], "species with facts", n, "size", count("sz"), "season", count("m"), "about", count("ab"), "version", pack["version"])
