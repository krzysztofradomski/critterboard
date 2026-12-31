# Species icons

`#module` `#ml` `#assets`

Every pack species gets a sticker-style icon drawn from a **real photo** of that species, so the cartoon looks like the actual insect. Species without an icon keep their emoji.

> Related: [[ml-roadmap]], [[architecture]], [[handoff]]. Code: `src/data/bugIcons.ts`, `src/components/BugIcon.tsx`, `training/vision/make_icons.py`, `training/vision/build_icon_atlas.py`.

## Look

A cut-out of the insect with flattened cartoon colours (about 7 per icon) and ink lines, framed like the app's stickers: a cream border, an ink outline and a hard offset shadow. Icons are 256 px WebP, about 9 KB each; the `eu-ce` atlas (icons v1, pack v5) is 9.1 MB for 1,000 species.

In the Dex, uncaught species show the icon as an **ink silhouette** (the same image, tinted), so the shape is a hint without giving away the colours.

## How an icon is made (offline, `make_icons.py`)

```mermaid
flowchart LR
  A[32 CC0 photos<br/>per species] --> B[Rank with the<br/>species model]
  B --> C[Top 5: attention heat map<br/>finds the insect]
  C --> D[Crop the large photo<br/>around it]
  D --> E[SAM cut-out<br/>point + box prompt]
  E --> F{Score: model still<br/>recognises the cut-out<br/>× mask quality}
  F --> G[Best one → cartoon<br/>+ sticker frame]
```

- **Photos:** iNaturalist open data, **CC0** where a species has at least 8 CC0 candidates, otherwise CC-BY too (credited in `packs/icons/CREDITS.md`).
- **Finding the insect:** a gradient-weighted attention map from the trained ViT, for the target species. A salient-object cutter (the first attempt) kept the flower or leaf the insect sat on in about a quarter of icons; prompting SAM at the attention peak segments just the insect.
- **Choosing the photo:** the species model must still recognise the cut-out on a grey background, and the mask must be big enough in pixels, one solid shape and sharp. Photos where the insect is tiny, blurred or only partly segmented lose.
- **Review:** contact sheets, then `--reject taxon_id=photo_id` to redo a bad pick with the next best photo (or `--override taxon_id=photo_id` to force one). The model's scores don't separate good from bad icons, so review is by eye.

### Icons v1 in numbers

- All 1,000 icons come from **CC0** photos (no species needed the CC-BY fallback); `packs/icons/CREDITS.md` still names each photo and photographer.
- Review: 148 of 1,000 rejected in the first pass (15%), 20 of those again in the second; for 5 species an earlier pick was kept as the least bad.
- Typical rejects: a caterpillar instead of the adult, a shapeless blob (fuzzy bumblebees and mining bees are the weakest group), or a flower/leaf kept in the cut-out.
- Kept on purpose: galls and leaf mines (that's what people see of gall wasps, gall mites and leaf miners), and caterpillars for species usually met as larvae (e.g. pine processionary, lackey, goat moth).

### Icons v2 (pack v13, Oct 2026)

- 108 new icons for the species the household model added, drawn with that model; the 1,000 v1 icons are unchanged (cut from the v1 atlas, so `make_icons.py` skipped them). All 1,108 from **CC0** photos.
- Review: 16 of 108 rejected in the first pass (shapeless blobs, a crane fly's wings, a moth on its flower), 3 of those again. Kept on purpose: aphid colonies on a stem, a gooseberry sawfly larva on its leaf, ermine-moth webs, a bagworm case and a paper-wasp nest.
- `build_icon_atlas.py` needs `selection.csv` rows for every icon: the v1 rows were rebuilt from `packs/icons/CREDITS.md` (logins → ids via the iNaturalist `observers.csv`).

### Icons v3 (`eu-ce`) and v1 (`na`), Dec 2026

- 957 new icons for the species of the Northern Hemisphere model, drawn with that model: 69 for `eu-ce` and 888 for `na`. The 1,108 published ones are unchanged, and the species both packs share have the same icon in both.
- Review: all 957 looked at by eye on contact sheets. 142 were redone with another photo, 27 a second time and 8 a third, nearly always because a leaf, flower or bark was cut out with the animal. The emerald ash borer (photos are mostly bark) and the large milkweed bug use hand-picked photos (`--override`).
- Licences: every source photo is CC0, in both packs. Credits: `packs/icons/CREDITS.md` for Europe and `packs/icons/CREDITS-na.md` for North America.
- `make_icons.py` now runs SAM (`facebook/sam-vit-base`, through `transformers`) and the species model on the Mac's graphics chip in half precision, and downloads the next species' photos while it draws. About 12 s per icon on an M1.
- `build_icon_atlas.py --keep <published packs>` carries icons over from an already published atlas, so a run only needs the new ones.

### Icons v4 (`eu-ce`) and v2 (`na`), Dec 2026

- 1,514 new icons for the species `nh-3k-v1` added, drawn with that model. The published ones are unchanged, and the species both packs share have the same icon in both.
- Review: all looked at by eye on contact sheets. 146 were redone with another photo and 14 of those a second time, nearly always because a leaf, flower or wall was cut out with the animal. For the harvestman *Leiobunum verrucosum* the third photo was worse, so the second is kept (it sits on a leaf).
- `mask_quality` now marks down a cut-out that runs along the edge of the photo: that is a leaf, a flower or the wall. In the 886 icons drawn before that rule 11% were rejected, in the 628 after it 8%.
- Licences: every source photo is CC0, in both packs. Credits: `packs/icons/CREDITS.md` and `packs/icons/CREDITS-na.md`.

## Delivery with the pack

```mermaid
sequenceDiagram
  participant App
  participant GitHub as packs/ on GitHub
  App->>GitHub: pack JSON (v5+ has an icons block)
  App->>GitHub: icon atlas (~20 MB, all .webp back to back)
  App->>App: split into icons/<pack>/<bugId>.webp, write .v<version>
  App->>App: register file URIs → BugIcon re-renders
```

- The pack JSON's `icons` block holds the atlas URL, an icon version and each bug's `[offset, length]`. One file keeps the download to a single request. The atlas is checked against the size/MD5 pinned in the same block ([[../decisions/007-download-integrity]]), and only ids that look like species ids (`a-z`, `0-9`, `-`) are written, since they become file names.
- **Install** (Settings) fetches icons after the model. **Boot** registers icons already on disk, or fetches them if missing. **Pack update** re-fetches icons only if their version changed and skips the model if its URL didn't change (v5 adds icons, not a new model).
- **Uninstall** deletes the folder. Web has no pack install, so it shows emoji.
- Everything is best-effort: any failure leaves the emoji fallback.

## Where icons show

Dex grid, Home recent catches, Result hero (when there is no photo), Disambiguate candidates, Map species card, Activity catch rows, region detail samples and friend profiles: all through `<BugIcon bug size silhouette? />`.
