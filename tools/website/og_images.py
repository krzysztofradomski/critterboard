"""Link-preview images (1200x630) for the insect pages: eight species photos with their credits along the bottom.

Needs Pillow. Run after changing PREVIEWS or a photo: python3 tools/website/og_images.py, then gen_site.py.
"""
import json, pathlib

PREVIEWS = {
    "common-bugs-europe": ["Coccinella septempunctata", "Aglais io", "Bombus terrestris", "Lasius niger", "Palomena prasina", "Vespula vulgaris", "Episyrphus balteatus", "Araneus diadematus"],
    "insects-by-month": ["Osmia cornuta", "Anthocharis cardamines", "Melolontha melolontha", "Lucanus cervus", "Zygaena filipendulae", "Argiope bruennichi", "Mantis religiosa", "Erannis defoliaria"],
    "garden-insects": ["Chrysoperla carnea", "Lilioceris lilii", "Osmia bicornis", "Leptinotarsa decemlineata", "Coccinella septempunctata", "Cydalima perspectalis", "Episyrphus balteatus", "Pieris brassicae"],
    "photograph-insects": ["Melanargia galathea", "Calliphora vicina", "Calopteryx splendens", "Cetonia aurata", "Mantis religiosa", "Gonepteryx rhamni", "Pyrochroa coccinea", "Pseudochorthippus parallelus"],
    "bug-hunt": ["Pyrrhocoris apterus", "Aglais io", "Pieris rapae", "Forficula auricularia", "Apis mellifera", "Pseudochorthippus parallelus", "Palomena prasina", "Coccinella septempunctata"],
}

if __name__ == "__main__":
    from PIL import Image, ImageDraw, ImageFont
    here = pathlib.Path(__file__).resolve().parent
    img = here.parents[1] / "website/public/img"
    photos = json.loads((here / "species_photos.json").read_text())
    (img / "og").mkdir(exist_ok=True)
    for page, species in PREVIEWS.items():
        assert len(species) == 8
        out = Image.new("RGB", (1200, 630), "#fdf5e0")
        for i, s in enumerate(species):
            tile = Image.open(img / f"species/{s.replace(' ', '-').lower()}.webp").resize((296, 296), Image.LANCZOS)
            out.paste(tile, (2 + i % 4 * 300, 2 + i // 4 * 300))
        by = {lic: ", ".join(dict.fromkeys(photos[s]["author"] for s in species if photos[s]["licence"] == lic)) for lic in ("cc-by", "cc0")}
        text = "Photos (cropped), iNaturalist: " + "; ".join(f"{names} ({label})" for names, label in ((by["cc-by"], "CC BY 4.0"), (by["cc0"], "CC0")) if names)
        size = 18
        while (font := ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial Unicode.ttf", size)).getlength(text) > 1180:
            size -= 1
        ImageDraw.Draw(out).text((600, 615), text, "#1a1208", font, anchor="mm")
        out.save(img / f"og/{page}.jpg", quality=82, optimize=True)
        print(page, f"credit at {size}px")
