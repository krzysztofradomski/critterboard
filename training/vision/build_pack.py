"""Write region pack JSON (bugs + labelMap + model URL) for a trained model.

Species that already exist in the current pack keep their bug entry untouched
(ids, names, rarity), so existing catches, quests and translations stay valid.
New species get an id from their latin name and traits/emoji/colour from
their taxonomy; rarity comes from how often they are observed in the region.

  python build_pack.py --data /path/to/vdata --labels runs/x/labels.csv \\
      --pack ../../packs/eu-ce.json --version 3 --model-url https://...
"""

import argparse
import csv
import json
from pathlib import Path

HERE = Path(__file__).parent

BUTTERFLY_FAMILIES = {"Nymphalidae", "Lycaenidae", "Pieridae", "Papilionidae",
                      "Hesperiidae", "Riodinidae"}
DAMSELFLY_FAMILIES = {"Coenagrionidae", "Calopterygidae", "Platycnemididae", "Lestidae"}

ORDER_STYLE = {  # emoji, colour
    "Coleoptera": ("🪲", "#5a3a22"),
    "Hymenoptera": ("🐝", "#f0b020"),
    "Lepidoptera": ("🦋", "#e8903a"),
    "Odonata": ("🪰", "#2a8fb5"),
    "Diptera": ("🪰", "#8a7a3a"),
    "Hemiptera": ("🪲", "#3d8c30"),
    "Araneae": ("🕷️", "#6b5a4a"),
    "Opiliones": ("🕷️", "#8a6a4a"),
    "Orthoptera": ("🦗", "#6aa040"),
    "Mantodea": ("🦗", "#7ab648"),
    "Blattodea": ("🪳", "#7a4a2a"),
    "Dermaptera": ("🪲", "#6a3a22"),
    "Mecoptera": ("🪰", "#b07030"),
    "Neuroptera": ("🪰", "#5a9a50"),
    "Ephemeroptera": ("🪰", "#a09060"),
    "Trichoptera": ("🦋", "#8a7050"),
    "Ixodida": ("🕷️", "#5a3a2a"),
    "Sarcoptiformes": ("🐛", "#a07060"),
    "Trombidiformes": ("🕷️", "#a05040"),
    "Scorpiones": ("🦂", "#8a6a3a"),
    "Stylommatophora": ("🐌", "#a08060"),
    "Phasmida": ("🦗", "#7a8a4a"),
    "Megaloptera": ("🪰", "#7a6a50"),
    "Thysanoptera": ("🐛", "#c0a040"),
}


def traits(order, family, latin):
    if order == "Coleoptera":
        return ["beetle"]
    if order == "Hemiptera":
        return ["bug"]
    if order == "Lepidoptera":
        return ["butterfly", "pollinator"] if family in BUTTERFLY_FAMILIES else []
    if order == "Odonata":
        return ["damselfly"] if family in DAMSELFLY_FAMILIES else []
    if order == "Hymenoptera":
        if family == "Apidae":
            return ["pollinator"]
        if family == "Vespidae":
            return ["wasp"] if latin.startswith("Vespa ") else ["wasp", "pollinator"]
        return ["wasp"]
    if order == "Diptera" and family in {"Syrphidae", "Bombyliidae"}:
        return ["pollinator"]
    return []


def rarity(obs_count):
    """Research-grade observation count in the region → rarity, xp, tier."""
    if obs_count >= 50_000:
        return "common", 20, "★"
    if obs_count >= 20_000:
        return "uncommon", 45, "★★"
    if obs_count >= 5_000:
        return "rare", 90, "★★★"
    return "epic", 150, "★★★★"


def slug(latin):
    return latin.lower().replace(" ", "-")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", type=Path, required=True)
    ap.add_argument("--labels", type=Path, required=True)
    ap.add_argument("--pack", type=Path, required=True)
    ap.add_argument("--version", type=int, required=True)
    ap.add_argument("--model-url", required=True)
    ap.add_argument("--regions", type=Path, help="regions.csv: add a new species only when it is seen in --region")
    ap.add_argument("--shared", type=Path, help="another pack: a species in both gets that pack's entry (id, rarity, XP), "
                                                "so a catch counts once whichever pack is on")
    ap.add_argument("--region", default="europe", help="column of --regions")
    ap.add_argument("--min-seen", type=int, default=100, help="observations in the region a new species needs")
    args = ap.parse_args()

    old = json.loads(args.pack.read_text())
    existing = {b["latin"]: b for b in old["bugs"]}
    shared = {b["latin"]: b for b in json.loads(args.shared.read_text())["bugs"]} if args.shared else {}
    names = {r["latin"]: r["name"] for r in csv.DictReader((HERE / "names_en.csv").open())}
    species = {r["latin"]: r for r in csv.DictReader((args.data / "species.csv").open())}
    labels = list(csv.DictReader(args.labels.open()))
    seen = {r["taxon_id"]: int(r[args.region]) for r in csv.DictReader(args.regions.open())} if args.regions else None

    bugs, label_map = [], {}
    for row in labels:
        latin = row["latin"]
        label_map[latin] = int(row["index"])
        if latin in existing:
            bugs.append(existing[latin])
            continue
        s = species[latin]
        if seen is not None:
            if seen.get(row["taxon_id"], 0) < args.min_seen:
                continue  # in the model, not in this region's pack: the app never offers it
            s = {**s, "obs_count": seen[row["taxon_id"]]}
        if latin in shared:
            bugs.append(shared[latin])
            continue
        emoji, color = ORDER_STYLE.get(s["order"], ("🐛", "#8a7a5a"))
        if s["family"] == "Coccinellidae":
            emoji, color = "🐞", "#d72638"
        # Household species are everyday catches, whatever their observation count.
        r, xp, tier = rarity(10**9 if s.get("forced") == "1" else int(s["obs_count"]))
        bugs.append({
            # No established English name → show the Latin name.
            "id": slug(latin), "name": names.get(latin, latin), "latin": latin,
            "rarity": r, "xp": xp, "tier": tier, "emoji": emoji, "color": color,
            "traits": traits(s["order"], s["family"], latin),
        })

    # Species from the previous pack that this model no longer predicts stay in
    # the pack (without a label), so earlier catches keep resolving.
    in_model = {b["latin"] for b in bugs}
    bugs += [b for b in old["bugs"] if b["latin"] not in in_model]
    held = [l for l in label_map if l not in in_model]

    ids = [b["id"] for b in bugs]
    assert len(set(ids)) == len(ids), "duplicate bug ids"
    assert sorted(label_map.values()) == list(range(len(labels))), "labelMap must be 0..N-1"

    # Everything else (map, icons, checksums) carries over; the model version only moves with
    # the model, so installed apps don't re-download an unchanged model. Re-pin checksums
    # afterwards (tools/packs/pin_checksums.py).
    pack = {
        **old,
        "version": args.version,
        "modelUrl": args.model_url,
        "modelVersion": old.get("modelVersion", 0) + (args.model_url != old.get("modelUrl")),
        "bugs": bugs,
        "labelMap": label_map,
    }
    args.pack.write_text(json.dumps(pack, indent=2, ensure_ascii=False) + "\n")
    print(f"{len(held)} labels without a species in the pack")
    print(f"wrote {args.pack}: {len(bugs)} bugs, {len(label_map)} labels, version {args.version}")


if __name__ == "__main__":
    main()
