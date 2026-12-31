"""Score a checkpoint the way the apps use it: which parts of a photo they look at, how those scores are
joined, what the place says, and when the answer is a name, a group or a choice.

  python app_eval.py list  --data $DATA --old results/nh-2k-v1/species.csv --skip results/{commercial-1k-v1,household-v3}/credits.csv.gz
  python download.py --data $DATA --list $DATA/eval.csv --version large --out $DATA/eval --short-side 768
  python app_eval.py place --data $DATA --run runs/nh-3k-v1                  # chooses a place rule: place.json
  python app_eval.py score --data $DATA --run runs/nh-3k-v1 --shots 500      # GPU; writes runs/nh-3k-v1/scores/
  python app_eval.py rules --data $DATA --run runs/nh-3k-v1                  # writes app_eval.json

Rules (docs of the round that chose them): B0 today; B1 the app without tiles gets them too; B2 a second, closer
look when the best tile is unsure, and a smaller square after a tap. A0 to A3: place_counts.py.
"critter" is Critterboard. "garden" is an app that keeps the one surest crop and has care groups.
"""

import argparse
import csv
import json
import random
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image

import place_counts
import scan_crops as sc
from field_aug import paste

LEVELS = ("genus", "family", "order")
EPS = 1e-6
N_TILES, CENTRED, WHOLE, TAP, TAP_SMALL = 9, slice(9, 12), 12, slice(13, 16), 16
SMALL_TAP_FRAC = 0.06
FULL = (3024, 4032)  # a 12 MP phone photo, portrait
SURE = {"critter": {"auto": 0.8, "tap": 0.85}, "garden": {"auto": 0.9, "tap": 0.9}}


class Labels:
    def __init__(self, rows, care=None):
        self.ids = [r["taxon_id"] for r in rows]
        self.latin = [r["latin"] for r in rows]
        self.n = len(rows)
        self.index = {t: i for i, t in enumerate(self.ids)}
        self.animal = np.array([n != "No animal" for n in self.latin])
        # A class that is itself a family or order has no genus.
        self.lineage = {"genus": [n.split()[0] if " " in n and a else "" for n, a in zip(self.latin, self.animal)],
                        "family": [r["family"] for r in rows], "order": [r["order"] for r in rows]}
        self.members = {k: self._matrix(v) for k, v in self.lineage.items()}
        self.care_names, self.care = self._matrix([(care or {}).get(n, "") for n in self.latin])

    def _matrix(self, names):
        groups = sorted(set(names) - {""})
        m = np.zeros((len(names), len(groups)), np.float32)
        for i, n in enumerate(names):
            if n:
                m[i, groups.index(n)] = 1
        return groups, m


# --- how the apps join their crops. Arrays are [photo, crop, class].

def _take(p, i):
    return p[np.arange(len(p)), i]


def exported(p, factors, labels):
    """As export.py ForPack, which Critterboard ships: each crop held back by place, and "No animal" spread
    evenly over the species, or a tile that is sure of nothing would beat the one that found the bug."""
    q = p * factors[:, None]
    q /= np.maximum(q.sum(2, keepdims=True), 1e-9)
    none = q[..., ~labels.animal].sum(-1, keepdims=True)
    return np.where(labels.animal, q + none / labels.animal.sum(), 0)


def surest(p, labels):
    """The one crop that is surest of an animal."""
    return _take(p, np.where(labels.animal, p, 0).max(2).argmax(1))


def combine(groups, labels):
    """scanCrops.ts combineScores: the surest crop of each group, averaged weighted by its top score."""
    best = np.stack([surest(g, labels) for g in groups], 1)
    w = np.maximum(np.where(labels.animal, best, 0).max(2, keepdims=True), 1e-9)
    return (best * w).sum(1) / w.sum(1)


def second_look(p, s, sure, labels):
    """The closer crops, or zeros where the best tile was sure already."""
    unsure = np.where(labels.animal, p[:, :N_TILES], 0).max((1, 2)) < sure
    return s * unsure[:, None, None]


def app_scores(p, s, app, path, rule, sure, labels, factors, camera=False):
    """The scores an app ends up with, held back by place: per crop in Critterboard, at the end in the other."""
    if app == "critter":
        p, s = exported(p, factors, labels), exported(s, factors, labels)
        return joined(p, s, app, path, rule, sure, labels, camera)
    return placed(joined(p, s, app, path, rule, sure, labels, camera), factors)


def joined(p, s, app, path, rule, sure, labels, camera):
    if path == "tap":
        crops = p[:, TAP] if rule != "B2" else p[:, TAP.start:TAP_SMALL + 1]
        return combine([crops], labels) if app == "critter" else surest(crops, labels)
    if app == "garden" and rule == "B0":
        return surest(p[:, [WHOLE, CENTRED.start]], labels)
    tiles = p[:, :N_TILES]
    if rule == "B2":
        tiles = np.concatenate([tiles, second_look(p, s, sure, labels)], 1)
    whole = [] if camera else [p[:, WHOLE:WHOLE + 1]]  # only for photos from the library
    return combine([tiles, *(p[:, i:i + 1] for i in range(CENTRED.start, CENTRED.stop)), *whole], labels)


def placed(q, factors):
    q = q * factors
    return q / np.maximum(q.sum(1, keepdims=True), 1e-9)


# --- what the apps say

def outcome(q, cut, labels, care):
    top = q.argmax(1)
    animal = labels.animal[top]
    species = np.where(animal & (q.max(1) >= cut - EPS), top, -1)
    groups = np.full(len(q), -1)
    if care and labels.care_names:
        mine = labels.care[top]  # the care group of the best guess, if it has one
        ok = (species < 0) & mine.any(1) & ((q @ labels.care * mine).sum(1) >= cut - EPS)
        groups[ok] = mine[ok].argmax(1)
    wider = [None] * len(q)
    for level in LEVELS:
        names, m = labels.members[level]
        sums = q @ m
        best = sums.argmax(1)
        for i in np.flatnonzero((species < 0) & (groups < 0) & (sums.max(1) >= cut - EPS)):
            wider[i] = wider[i] or (level, names[best[i]])
    return {"species": species, "care": groups, "wider": wider}


def report(q, items, cut, labels, care):
    got, truth = outcome(q, cut, labels, care), np.array([labels.index.get(r["taxon_id"], -1) for r in items])
    order = np.argsort(-q, 1)[:, :3]
    named = (got["species"] >= 0) | (got["care"] >= 0)
    right_group = np.array([g >= 0 and t >= 0 and labels.care[t, g] == 1 for g, t in zip(got["care"], truth)], bool)
    wider = [w and items[i][w[0]] == w[1] for i, w in enumerate(got["wider"])]
    n_named = max(1, int(named.sum()))
    right = (got["species"] == truth) & (truth >= 0)
    out = {"n": len(items), "named": named.mean(), "named_right": right.mean(), "right_when_named": (right | right_group).sum() / n_named,
           "first": ((order[:, 0] == truth) & (truth >= 0)).mean(), "top3": ((order == truth[:, None]).any(1) & (truth >= 0)).mean(),
           "true_group": sum(w is True for w in wider) / len(items), "wrong_group": sum(w is False for w in wider) / len(items)}
    return {k: round(float(v), 4) for k, v in out.items()}


def choose_cutoff(q, europe, labels, care, limit=0.03, europe_limit=0.04):
    """The lowest cutoff at which few enough unknown animals get a name, in all and in Europe. None if there is none."""
    for cut in np.arange(0.5, 1.0, 0.01):
        got = outcome(q, cut, labels, care)
        named = (got["species"] >= 0) | (got["care"] >= 0)
        if named.mean() <= limit and (not europe.any() or named[europe].mean() <= europe_limit):
            return round(float(cut), 2)
    return None


def named_at(known, right, unknown, rate):
    """Share of known photos named, and rightly, at the cutoff that names `rate` of the unknown ones."""
    cut = np.sort(unknown)[::-1][int(rate * len(unknown))]
    return float(((known > cut) & right).mean())


# --- where and when

def place_rules():
    """Simplest first."""
    rules = {"A0": lambda p, r: p.continent(r["region"])}
    for f in (0.05, 0.1, 0.2, 0.5):
        rules[f"A1 {f}"] = lambda p, r, f=f: p.near(float(r["lat"]), float(r["lon"]), r["region"], f)
    for f in (0.05, 0.1, 0.2, 0.5):
        for g in (0.2, 0.5):
            rules[f"A2 {f} {g}"] = lambda p, r, f=f, g=g: rules[f"A1 {f}"](p, r) * p.season(
                float(r["lat"]), r["region"], int(r["month"]) if r["month"] else None, g)
    for f in (0.05, 0.1, 0.2):
        for k in (0.1, 0.25, 0.5):
            rules[f"A3 {f} {k}"] = lambda p, r, f=f, k=k: p.common(float(r["lat"]), float(r["lon"]), r["region"], f, k)
    return rules


def pick_rule(scores, within=0.005):
    """The simplest rule (first in order of its letter) within half a point of the best."""
    best = max(scores.values())
    level = min(k.split()[0] for k, v in scores.items() if v >= best - within)
    return max((k for k in scores if k.split()[0] == level), key=scores.__getitem__)


def factors(rule, places, items):
    """One row per photo. Nothing is held back without a place, or outside Europe and North America."""
    return np.stack([rule(places, r) if r["lat"] and r["region"] in place_counts.NORTH else np.ones(places.n) for r in items]).astype(np.float32)


def rule_scores(probs, y, items, places, rules):
    """First guess right per rule (mean of both continents, so the bigger one doesn't decide), and how often a
    newcomer is still found: each photo as if its species had never been recorded there, so held back all the way.
    Of those that are among the best three with the first rule, the share that stays there."""
    rows, region, out = np.arange(len(y)), np.array([r["region"] for r in items]), {}
    for name, rule in rules.items():
        f = factors(rule, places, items)
        q = placed(probs, f)
        right = q.argmax(1) == y
        if name == "A0":
            f0, floor = f[rows, y], 1.0
        else:
            floor = float(name.split()[1])
        q = probs * f
        q[rows, y] = probs[rows, y] * np.minimum(f0, floor)
        found = (q > q[rows, y][:, None]).sum(1) < 3
        if name == "A0":
            base = found
        by = {r: round(float(right[region == r].mean()), 4) for r in ("E", "N")}
        out[name] = {"first": round(sum(by.values()) / 2, 4), **by, "newcomers": round(float(found[base].mean()), 4) if base.any() else 1.0,
                     "newcomers_n": int(base.sum())}
    return out


def allowed(scores, keep=0.9):
    return {k: v["first"] for k, v in scores.items() if v["newcomers"] >= keep}


# --- the photos

def fake_shots(items, n, big=(0.7, 1.0), small=(0.15, 0.25)):
    """(set, item, seed, side range): test photos pasted at full phone size, drawn when they are needed.
    Half of them show species the last model knew, half new ones."""
    known = [r for name in ("known_old", "known_new") for r in [r for r in items if r["set"] == name][: n // 2]]
    return [(name, r, i, span) for i, r in enumerate(known) for name, span in (("big", big), ("small", small))]


def plants_to_test(folder: Path):
    """Plant photos by people who took none of the training ones."""
    people = {r["photo_id"]: r["observer"] for r in read_csv(folder / "manifest.csv")}
    trained = {r["observer"] for r in read_csv(folder / "manifest.csv") if r["split"] == "train"}
    return [p for p in sorted((folder / "test").glob("*.jpg")) if people.get(p.stem, None) not in {None, *trained}]


def draw_shot(photo, bg, seed, span):
    rng = random.Random(seed)
    k = max(FULL[0] / bg.width, FULL[1] / bg.height)
    bg = bg.resize((round(bg.width * k), round(bg.height * k)), Image.BICUBIC).crop((0, 0, *FULL))
    cx, cy, a = sc.reticle_in_photo(FULL, sc.APP_VIEW, sc.APP_RETICLE)
    side = int(a * rng.uniform(*span))
    s = side / max(photo.size)
    fw, fh = int(photo.width * s), int(photo.height * s)
    x, y = int(cx - a / 2) + rng.randint(0, int(a) - fw), int(cy - a / 2) + rng.randint(0, int(a) - fh)
    j = 0.03 * FULL[0]
    return paste(photo, bg, side, (x, y)), (x + fw / 2 + rng.uniform(-j, j), y + fh / 2 + rng.uniform(-j, j))


def first_rects(size, area, tap):
    small = sc.square_around(size, *tap, SMALL_TAP_FRAC * min(size))
    return [*sc.tile_rects(size, area), *sc.crop_rects(size, area), (0, 0, *size), *sc.tap_rects(size, *tap), small]


def as_input(img, rects):
    from field_eval import app_crop
    return np.stack([np.asarray(app_crop(img, r), np.uint8) for r in rects])


def load(job):
    """One photo in one variant -> its first crops, and every tile's closer crops."""
    data, kind, ref, seed, span, bg, variant = job
    img = Image.open(ref).convert("RGB")
    tap = (img.width / 2, img.height / 2)
    if kind == "shot":
        img, tap = draw_shot(img, Image.open(bg).convert("RGB"), seed, span)
    if variant == "shrunk":  # an app that reads photos at 2,048 px
        k = 2048 / max(img.size)
        img, tap = img.resize((round(img.width * k), round(img.height * k)), Image.BILINEAR), (tap[0] * k, tap[1] * k)
    w, h = img.size
    area = sc.reticle_in_photo(img.size, sc.APP_VIEW, sc.APP_RETICLE) if variant == "camera" else (w / 2, h / 2, sc.CENTRE_FRAC * min(w, h))
    tiles = sc.tile_rects(img.size, area)
    return as_input(img, first_rects(img.size, area, tap)), as_input(img, [r for t in tiles for r in sc.second_look_rects(t)])


def load_model(run: Path, arch, device):
    """best.pth of a run, whose species.csv gives the class order."""
    import timm
    import torch

    from train import fit_positions
    model = timm.create_model(arch, num_classes=len(read_csv(run / "species.csv")), img_size=256)
    model.load_state_dict(fit_positions(torch.load(run / "best.pth", map_location="cpu", weights_only=True), model))
    return model.eval().to(device)


def read_csv(path):
    with path.open() as f:
        return list(csv.DictReader(f))


def cmd_list(args):
    from overlap_eval import trained_ids
    from select_others import earlier_species
    from select_species import lineage, load_taxa
    by_id, by_name = load_taxa(args.data / "taxa.tsv")
    old = {r["taxon_id"] for r in read_csv(args.old)}
    species = read_csv(args.data / "merged/species.csv")
    where = {r["photo_id"]: r for p in ("photo_places.csv", "arter/photo_places.csv") if (args.data / p).exists() for r in read_csv(args.data / p)}
    skip, pools = trained_ids(args.skip), defaultdict(list)
    for r in species:
        if r["taxon_id"] != "0":
            for p in (args.data / "merged/images/test" / r["taxon_id"]).glob("*.jpg"):
                if p.stem not in skip and p.stem in where:
                    pools["known_old" if r["taxon_id"] in old else "known_new"].append((p.stem, r["taxon_id"], ""))
    unknown = [(r["photo_id"], r["taxon_id"], r["half"]) for r in read_csv(args.data / "commercial/unknown.csv") if r["photo_id"] in where]
    danish = [(p.stem, p.parent.name, "") for p in sorted((args.data / "arter/test").glob("*/*.jpg"))]
    rows = []
    # Photos of an earlier test, whose unknown animals may have become classes since.
    fresh = defaultdict(list)
    earlier = read_csv(args.fresh) if args.fresh else []
    for kind in ("known", "unknown"):
        taxon = dict(earlier_species(earlier, by_name, kind))
        fresh[f"fresh_{kind}"] = [(r["photo_id"], taxon[r["species"]], "") for r in earlier if r["kind"] == kind and r["species"] in taxon]
    for name, found, n in (*((k, v, len(v)) for k, v in fresh.items()), ("known_old", pools["known_old"], args.n), ("known_new", pools["known_new"], args.n),
                           ("unknown", unknown, len(unknown)), ("danish", danish, len(danish))):
        found = sorted(found)
        random.Random(0).shuffle(found)
        for pid, taxon, half in found[:n]:
            names, w = lineage(taxon, by_id) | {by_id[taxon][1]: by_id[taxon][2]}, where.get(pid, {})
            rows.append({"photo_id": pid, "set": name, "taxon_id": taxon, **{k: names.get(k, "") for k in LEVELS}, "half": half,
                         "region": w.get("region") or "E", "lat": w.get("lat", ""), "lon": w.get("lon", ""), "month": w.get("month", "")})
    place_counts.write(args.data / "eval.csv", list(rows[0]), (r.values() for r in rows))
    print({k: sum(r["set"] == k for r in rows) for k in dict.fromkeys(r["set"] for r in rows)})


def cmd_score(args):
    import torch

    from train import MEAN, STD, autocast, pick_device
    species = read_csv(args.run / "species.csv")
    device = pick_device()
    model = load_model(args.run, args.arch, device)
    mean, std = (torch.tensor(v, device=device)[None, :, None, None] for v in (MEAN, STD))
    animal = np.array([r["latin"] != "No animal" for r in species])

    @torch.no_grad()
    def run(x):
        x = torch.from_numpy(x).to(device).permute(0, 3, 1, 2).float().div(255).sub(mean).div(std)
        with autocast(device):
            z = model(x)
        return torch.softmax(z.float(), 1).cpu().numpy()

    items = read_csv(args.data / "eval.csv")
    path = {r["photo_id"]: args.data / ("arter/test/" + r["taxon_id"] if r["set"] == "danish" else "eval") / f"{r['photo_id']}.jpg" for r in items}
    items = [r for r in items if path[r["photo_id"]].exists()]
    plants = plants_to_test(args.data / "backgrounds")
    jobs, rows = [], []
    for r in items:
        jobs.append((None, "photo", path[r["photo_id"]], 0, None, None, "library"))
        rows.append(r | {"variant": "library"})
    for p in plants:
        jobs.append((None, "photo", p, 0, None, None, "library"))
        rows.append(dict.fromkeys(items[0], "") | {"photo_id": p.stem, "set": "plants", "region": "E", "variant": "library"})
    for name, r, i, span in fake_shots(items, args.shots):
        for variant in ("camera", "library", "shrunk"):
            jobs.append((None, "shot", path[r["photo_id"]], 2 * i + (name == "small"), span, plants[(2 * i + (name == "small")) % len(plants)], variant))
            rows.append(r | {"set": name, "variant": variant})

    out = args.run / "scores"
    out.mkdir(exist_ok=True)
    first = np.lib.format.open_memmap(out / "first.npy", "w+", np.float16, (len(jobs), 17, len(species)))
    second = np.lib.format.open_memmap(out / "second.npy", "w+", np.float16, (len(jobs), 5, len(species)))
    with ProcessPoolExecutor(args.workers) as pool:
        for i, (a, b) in enumerate(pool.map(load, jobs, chunksize=4)):
            p = run(a)
            best = np.where(animal, p[:N_TILES], 0).max(1).argmax()
            first[i], second[i] = p, run(b[5 * best:5 * best + 5])
            if i % 2000 == 0:
                print(f"{i}/{len(jobs)}", flush=True)
    place_counts.write(out / "rows.csv", list(rows[0]), (r.values() for r in rows))


def load_places(data, ids):
    return place_counts.load(data, ids, {r["taxon_id"]: (int(r["europe"]), int(r["north_america"])) for r in read_csv(data / "regions.csv")})


def cmd_place(args):
    """Choose the place rule on validation photographers; `rules` then confirms it on the test ones."""
    from eval_garden import predict
    from train import Photos, pick_device
    species, device = read_csv(args.run / "species.csv"), pick_device()
    where = {r["photo_id"]: r for r in read_csv(args.data / "photo_places.csv") if r["region"] in ("E", "N")}
    items = [(p, y) for p, y in Photos(args.data / "merged", "val", species, None).items if p.stem in where]
    probs, y = predict(load_model(args.run, args.arch, device), items, 256, device, args.workers)
    scores = rule_scores(probs.numpy(), y.numpy(), [where[p.stem] for p, _ in items], load_places(args.data, [s["taxon_id"] for s in species]), place_rules())
    for name, s in scores.items():
        print(name, s, flush=True)
    best = pick_rule(allowed(scores))
    (args.run / "place.json").write_text(json.dumps({"rule": best, "photos": len(items), "scores": scores}, indent=1))
    print("chosen:", best)


def cmd_rules(args):
    species = read_csv(args.run / "species.csv")
    labels = Labels(species, json.loads(args.care.read_text()) if args.care else None)
    places = load_places(args.data, labels.ids)
    rows = read_csv(args.run / "scores/rows.csv")
    first, second = (np.load(args.run / f"scores/{n}.npy", mmap_mode="r") for n in ("first", "second"))
    rules, result = place_rules(), {}

    def rowset(sets, variant="library", half=None):
        return [i for i, r in enumerate(rows) if r["set"] in sets and r["variant"] == variant and (half is None or r["half"] == half)]

    everything = {name: rowset({name}) for name in ("known_old", "known_new", "danish", "fresh_known", "fresh_unknown", "plants")}
    everything |= {"unknown_a": rowset({"unknown"}, half="a"), "unknown": rowset({"unknown"}, half="b")}
    everything["unknown_europe"] = [i for i in everything["unknown"] if rows[i]["region"] == "E"]
    everything |= {(name, v): rowset({name}, v) for name in ("big", "small") for v in ("camera", "library", "shrunk")}

    for place in args.place:
        here = {name: factors(rules[place], places, [rows[i] for i in idx]) for name, idx in everything.items() if idx}
        for app in ("critter", "garden"):
            care = app == "garden"
            for path in ("auto", "tap"):
                for look in ("B0", "B1", "B2") if care else ("B0", "B2"):
                    def scores(name, camera=False):
                        p, s = (np.asarray(a[everything[name]], np.float32) for a in (first, second))
                        return app_scores(p, s, app, path, look, SURE[app][path], labels, here[name], camera)

                    # Critterboard's camera search has a reticle; the other app reads the photo smaller before B1.
                    variant = "camera" if not care else "shrunk" if look == "B0" else "library"
                    found = {n if isinstance(n, str) else n[0]: (scores(n, camera=not isinstance(n, str) and not care), everything[n])
                             for n in here if isinstance(n, str) or n[1] == variant}
                    qa, ia = found.pop("unknown_a")
                    chosen = choose_cutoff(qa, np.array([rows[i]["region"] == "E" for i in ia]), labels, care)
                    res = {"cutoff": chosen}  # None: no cutoff names few enough unknown animals
                    for cut, tag in ((SURE[app][path], "today's cutoff"), *([(chosen, "new cutoff")] if chosen else [])):
                        res[tag] = {n: report(q, [rows[i] for i in idx], cut, labels, care) for n, (q, idx) in found.items()}
                    result[f"{app} {path} {look} {place}"] = res
                    print(f"{app} {path} {look} {place}: cutoff {chosen}", json.dumps(res.get("new cutoff", "none is strict enough")), flush=True)
    (args.run / "app_eval.json").write_text(json.dumps(result, indent=1))


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("list")
    a.add_argument("--old", type=Path, required=True)
    a.add_argument("--skip", type=Path, nargs="*", default=[], help="credits of runs that trained on some of today's test photos")
    a.add_argument("--n", type=int, default=5000, help="known photos of old and of new classes")
    a.add_argument("--fresh", type=Path, help="photo_id,species,region,kind of an earlier test with unknown animals")
    b = sub.add_parser("score")
    b.add_argument("--arch", default="vit_small_patch16_224")
    b.add_argument("--shots", type=int, default=500)
    b.add_argument("--workers", type=int, default=12)
    c = sub.add_parser("rules")
    c.add_argument("--place", nargs="+", default=["A0"], help="place rules, e.g. A0 'A1 0.1'")
    c.add_argument("--care", type=Path, help='{"latin name": "care group"} for the app that has them')
    d = sub.add_parser("place")
    d.add_argument("--arch", default="vit_small_patch16_224")
    d.add_argument("--workers", type=int, default=8)
    for p in (a, b, c, d):
        p.add_argument("--data", type=Path, required=True)
    for p in (b, c, d):
        p.add_argument("--run", type=Path, required=True, help="folder with best.pth and its species.csv")
    args = ap.parse_args()
    {"list": cmd_list, "place": cmd_place, "score": cmd_score, "rules": cmd_rules}[args.cmd](args)


if __name__ == "__main__":
    main()
