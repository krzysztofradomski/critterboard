"""Pack the species icons from make_icons.py into one atlas for a region pack.

The atlas is the icons' .webp files back to back; the pack JSON gets an
`icons` block with the atlas URL, an icon version and each bug's byte range.
The app downloads the atlas once and splits it on the device
(src/data/bugIcons.ts). Also writes CREDITS.md next to the atlas, with the
source photo, photographer and licence of every icon.

  python build_icon_atlas.py --icons ~/icons/out --labels results/commercial-1k-v1/labels.csv \\
      --observers $DATA/observers.tsv --pack packs/eu-ce.json --manifest packs/manifest.json \\
      --atlas packs/icons/eu-ce-icons-v1.bin --url <raw URL of the atlas> --icons-version 1 --pack-version 5
"""

import argparse
import csv
import json
import re
from pathlib import Path


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--icons", type=Path, required=True, help="make_icons.py output dir (with selection.csv)")
    ap.add_argument("--labels", type=Path, required=True, help="labels.csv (taxon_id, latin)")
    ap.add_argument("--observers", type=Path, required=True, help="observers.tsv (id, login, name)")
    ap.add_argument("--pack", type=Path, required=True)
    ap.add_argument("--manifest", type=Path, required=True)
    ap.add_argument("--atlas", type=Path, required=True)
    ap.add_argument("--url", required=True)
    ap.add_argument("--icons-version", type=int, required=True)
    ap.add_argument("--pack-version", type=int, required=True)
    ap.add_argument("--keep", type=Path, nargs="*", default=[],
                    help="published packs (JSON): species without a new icon keep the one in their atlas")
    ap.add_argument("--credits", default="CREDITS.md", help="credits file name, next to the atlas")
    args = ap.parse_args()

    taxon_of = {r["latin"]: r["taxon_id"] for r in csv.DictReader(args.labels.open())}
    selection = {r["taxon_id"]: r for r in csv.DictReader((args.icons / "selection.csv").open())}
    observers = {}
    with args.observers.open() as f:
        next(f)
        for line in f:
            oid, login, name = (line.rstrip("\n").split("\t") + ["", ""])[:3]
            observers[oid] = (login, name)

    pack = json.loads(args.pack.read_text())
    old_icons, old_credits = {}, {}
    for path in args.keep:
        icons = json.loads(path.read_text())["icons"]
        atlas = (args.atlas.parent / icons["url"].rsplit("/", 1)[1]).read_bytes()
        old_icons |= {bug: atlas[start:start + length] for bug, (start, length) in icons["index"].items()}
    for path in args.atlas.parent.glob("CREDITS*.md") if args.keep else []:
        for row in path.read_text().splitlines():
            if m := re.match(r"\| \*(.+?)\* \|.*\| (CC\S+) \|", row):
                old_credits[m[1]] = (row, m[2])
    index, blobs, credits, offset = {}, [], [], 0  # credits: (latin, licence, table row)
    for bug in pack["bugs"]:
        tax = taxon_of.get(bug["latin"])
        f = args.icons / f"{tax}.webp"
        fresh = tax is not None and f.exists()
        if fresh:
            data = f.read_bytes()
        elif bug["id"] in old_icons:
            data = old_icons[bug["id"]]
        else:
            continue
        assert data[:4] == b"RIFF" and data[8:12] == b"WEBP", f
        index[bug["id"]] = [offset, len(data)]
        blobs.append(data)
        offset += len(data)
        if not fresh:
            row, lic = old_credits[bug["latin"]]
            credits.append((bug["latin"], lic, row))
            continue
        s = selection[tax]
        login, name = observers.get(s["observer_id"], ("", ""))
        who, pid, lic = name or login, s["photo_id"], s["license"]
        person = f"{who} ([{login}](https://www.inaturalist.org/people/{login}))" if login else who
        credits.append((bug["latin"], lic, f"| *{bug['latin']}* | [{pid}](https://www.inaturalist.org/photos/{pid}) "
                                           f"| {lic} | {person} |"))

    args.atlas.parent.mkdir(parents=True, exist_ok=True)
    args.atlas.write_bytes(b"".join(blobs))
    pack["version"] = args.pack_version
    pack["icons"] = {"url": args.url, "version": args.icons_version, "index": index}
    text = json.dumps(pack, indent=2, ensure_ascii=False) + "\n"
    # One line per index entry instead of four.
    text = re.sub(r"\[\n\s+(\d+),\n\s+(\d+)\n\s+\]", r"[\1, \2]", text)
    args.pack.write_text(text)

    manifest = json.loads(args.manifest.read_text())
    manifest["packs"][pack["id"]]["version"] = args.pack_version
    args.manifest.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n")

    by = sum(1 for c in credits if c[1] == "CC-BY")
    lines = [
        f"# Species icon credits — `{pack['id']}` icons v{args.icons_version}",
        "",
        "Each icon is a cartoon drawn from one iNaturalist photo (cut out, colours flattened,",
        "outlined). Photos are CC0 unless marked CC-BY 4.0; CC-BY photos are adapted and",
        "credited below as the licence requires (https://creativecommons.org/licenses/by/4.0/).",
        "",
        f"{len(credits)} icons: {len(credits) - by} from CC0 photos, {by} from CC-BY photos.",
        "",
        "| Species | Photo | Licence | Photographer |",
        "|---|---|---|---|",
    ]
    lines += [row for _latin, _lic, row in sorted(credits)]
    (args.atlas.parent / args.credits).write_text("\n".join(lines) + "\n")
    print(f"{len(index)} icons, {offset / 1e6:.1f} MB atlas, {by} CC-BY; "
          f"{len(pack['bugs']) - len(index)} bugs without an icon")


if __name__ == "__main__":
    main()
