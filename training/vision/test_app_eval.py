"""python -m pytest training/vision/test_app_eval.py"""

import numpy as np
import pytest

import place_counts
import scan_crops as sc
from app_eval import Labels, allowed, app_scores, plants_to_test, choose_cutoff, combine, exported, factors, fake_shots, load_model, named_at, outcome, pick_rule, place_rules, report, rule_scores, second_look

ROWS = [{"taxon_id": str(i), "latin": n, "family": f, "order": o} for i, (n, f, o) in enumerate(
    [("Pieris rapae", "Pieridae", "Lepidoptera"), ("Pieris napi", "Pieridae", "Lepidoptera"), ("Aglais io", "Nymphalidae", "Lepidoptera"),
     ("Vespula vulgaris", "Vespidae", "Hymenoptera"), ("Aphididae", "Aphididae", "Hemiptera"), ("No animal", "", "")])]
L = Labels(ROWS, care={"Pieris rapae": "whites", "Pieris napi": "whites"})


F1 = np.ones((1, 6))


def q(**p):
    names = {"rapae": 0, "napi": 1, "io": 2, "wasp": 3, "aphids": 4, "none": 5}
    row = np.zeros(6)
    for k, v in p.items():
        row[names[k]] = v
    return row


def test_combine_is_the_apps_combine_scores():
    rng = np.random.default_rng(0)
    p = rng.dirichlet(np.ones(6), (7, 5)).astype(np.float32)
    p[..., 5] = 0  # the exported model has no "No animal"
    got = combine([p[:, :3], p[:, 3:4], p[:, 4:5]], L)
    for i in range(7):
        assert np.allclose(got[i], sc.combine_scores([list(p[i, :3]), [p[i, 3]], [p[i, 4]]]))


def test_second_look_is_five_half_size_squares_inside_the_tile():
    rects = sc.second_look_rects((1000, 1200, 437, 437))
    assert len(set(rects)) == 5
    for x, y, w, h in rects:
        assert w == h == 219 and 1000 <= x <= 1218 and 1200 <= y <= 1418


def crops(**at):
    """17 crops that see nothing, except the named ones."""
    p = np.tile(q(none=1.0), (1, 17, 1))
    for k, row in at.items():
        p[0, int(k[1:])] = row
    return p


def test_a_second_look_only_counts_when_the_best_tile_is_unsure():
    p, s = crops(c4=q(rapae=0.5, napi=0.5)), np.tile(q(rapae=0.95, napi=0.05), (1, 5, 1))
    assert second_look(p, s, 0.8, L)[0].max() > 0.9
    sure = crops(c4=q(io=0.9, none=0.1))
    assert second_look(sure, s, 0.8, L)[0].max() == 0


def test_exported_matches_what_critterboard_ships():
    torch = pytest.importorskip("torch")
    from export import ForPack
    logits = torch.randn(4, 6)
    seen = torch.tensor([3, 0, 9, 1, 0, 0])
    factors = np.where(seen.numpy() > 0, 1, 0.05)
    factors[5] = 1
    shipped = torch.softmax(ForPack(torch.nn.Identity(), torch.tensor(factors, dtype=torch.float32))(logits), 1).numpy()
    mine = exported(torch.softmax(logits, 1).numpy()[:, None], np.tile(factors, (4, 1)), L)[:, 0]
    assert np.allclose(mine[:, :5], shipped, atol=1e-5)


def test_app_steps_look_at_the_right_crops():
    s = np.tile(q(none=1.0), (1, 5, 1))
    tile, middle, tap = crops(c4=q(rapae=1.0)), crops(c9=q(napi=1.0)), crops(c16=q(io=1.0))
    top = lambda p, app, path, rule: ROWS[app_scores(p, s, app, path, rule, 0.8, L, F1)[0].argmax()]["latin"]
    # Without tiles the second app misses a bug that only a tile sees; its middle crop is always there.
    assert top(tile, "garden", "auto", "B0") == "No animal"
    assert top(middle, "garden", "auto", "B0") == "Pieris napi"
    assert app_scores(tile, s, "garden", "auto", "B1", 0.8, L, F1)[0][0] > 0.1
    assert app_scores(tile, s, "critter", "auto", "B0", 0.8, L, F1)[0][0] > 0.1
    assert app_scores(tap, s, "critter", "tap", "B0", 0.8, L, F1)[0].max() < 0.3
    assert top(tap, "garden", "tap", "B2") == "Aglais io"  # the extra 6% square


def test_outcome_follows_the_apps_order_species_then_care_group_then_wider():
    p = np.stack([q(rapae=0.9, napi=0.1), q(rapae=0.5, napi=0.45), q(rapae=0.4, io=0.5), q(none=0.95), q(aphids=0.5, wasp=0.3)])
    got = outcome(p, 0.9, L, care=True)
    assert got["species"].tolist() == [0, -1, -1, -1, -1]
    assert [L.care_names[i] if i >= 0 else None for i in got["care"]] == [None, "whites", None, None, None]
    assert got["wider"] == [None, None, ("order", "Lepidoptera"), None, None]
    assert outcome(p, 0.9, L, care=False)["wider"][1] == ("genus", "Pieris")


def test_report_counts_a_true_wider_group_as_right_and_a_wrong_one_as_wrong():
    items = [{"taxon_id": "1", "genus": "Pieris", "family": "Pieridae", "order": "Lepidoptera"},
             {"taxon_id": "x", "genus": "Vanessa", "family": "Nymphalidae", "order": "Lepidoptera"},
             {"taxon_id": "y", "genus": "Pieris", "family": "Pieridae", "order": "Lepidoptera"},
             {"taxon_id": "z", "genus": "Apis", "family": "Apidae", "order": "Hymenoptera"}]
    p = np.stack([q(napi=0.95), q(rapae=0.92), q(rapae=0.5, io=0.45), q(rapae=0.5, io=0.45)])
    r = report(p, items, 0.9, L, care=False)
    assert r["named"] == 0.5 and r["named_right"] == 0.25 and r["wrong_group"] == 0.25
    assert r["first"] == 0.25


def test_cutoff_is_the_lowest_that_keeps_unknown_animals_unnamed():
    p = np.stack([q(rapae=t) for t in np.linspace(0.505, 0.995, 50)])
    cut = choose_cutoff(p, np.zeros(50, bool), L, care=False, limit=0.1, europe_limit=1)
    assert (p.max(1) >= cut).mean() <= 0.1 < (p.max(1) >= cut - 0.02).mean()
    europe = np.arange(50) >= 45  # the surest wrong names are all European
    assert choose_cutoff(p, europe, L, care=False, limit=0.1, europe_limit=0.2) > cut


def test_named_at_compares_models_at_the_same_rate_of_false_names():
    known = np.array([0.95, 0.9, 0.6, 0.2])
    right = np.array([True, False, True, True])
    unknown = np.array([0.1, 0.2, 0.3, 0.7])
    assert named_at(known, right, unknown, 0.25) == 0.5  # above 0.3: 0.95 right, 0.9 wrong, 0.6 right


def test_pick_rule_takes_the_simplest_within_half_a_point():
    assert pick_rule({"A0": 0.80, "A1": 0.821, "A2": 0.824, "A3": 0.825}) == "A1"
    assert pick_rule({"A0": 0.80, "A1": 0.81, "A2": 0.824, "A3": 0.825}) == "A2"


def test_place_rule_must_keep_newcomers_findable():
    class Places:
        n = 6
    items = [{"region": "E", "lat": "52", "lon": "21", "month": "7"}] * 2 + [{"region": "N", "lat": "40", "lon": "-74", "month": "7"}] * 2
    probs = np.stack([q(rapae=0.4, napi=0.5), q(rapae=0.4, napi=0.5), q(io=0.6, wasp=0.3), q(napi=0.4, io=0.3, wasp=0.2, rapae=0.1)])
    y = np.array([0, 0, 2, 1])
    only = lambda *seen: lambda p, r: np.array([1.0 if i in seen else 0.001 for i in range(6)])
    rules = {"A0": lambda p, r: np.ones(6), "A1 0.001": only(0, 2, 3, 4), "A1 0.5": only(0, 2, 3, 4)}  # napi was never seen here
    got = rule_scores(probs, y, items, Places(), rules)
    # Newcomers: each photo as if its species had never been recorded here. The last one drops out of the best three.
    assert got["A0"] == {"first": 0.5, "E": 0.0, "N": 1.0, "newcomers": 1.0, "newcomers_n": 4}
    assert got["A1 0.001"] == {"first": 0.75, "E": 1.0, "N": 0.5, "newcomers": 0.75, "newcomers_n": 4}
    assert got["A1 0.5"]["newcomers"] == 1.0
    assert allowed(got) == {"A0": 0.5, "A1 0.5": 0.75}  # better, but a new arrival would never be found


def test_photos_from_elsewhere_or_without_a_place_are_not_held_back():
    places = place_counts.Places(["1", "0"], {}, {}, {}, {"1": (0, 0)})
    here = {"lat": "52", "lon": "21", "month": "7"}
    items = [here | {"region": "E"}, here | {"region": "O"}, {"region": "E", "lat": "", "lon": "", "month": ""}]
    for name, rule in place_rules().items():
        assert np.allclose(factors(rule, places, items)[1:], 1), name
    assert np.allclose(factors(place_rules()["A0"], places, items)[0], [0.05, 1])


def test_no_cutoff_is_reported_when_none_is_strict_enough():
    p = np.stack([q(rapae=1.0)] * 10)
    assert choose_cutoff(p, np.zeros(10, bool), L, care=False) is None


def test_fake_shots_use_old_and_new_species_alike():
    items = [{"set": "known_old", "photo_id": str(i)} for i in range(50)] + [{"set": "known_new", "photo_id": f"n{i}"} for i in range(5)] + [{"set": "unknown"}]
    shots = fake_shots(items, 8)
    assert len(shots) == 16
    assert [r["photo_id"] for name, r, _seed, _span in shots if name == "small"] == ["0", "1", "2", "3", "n0", "n1", "n2", "n3"]


def test_plants_by_training_photographers_are_left_out(tmp_path):
    (tmp_path / "test").mkdir()
    for i in "1234":
        (tmp_path / "test" / f"{i}.jpg").touch()
    (tmp_path / "manifest.csv").write_text("photo_id,split,observer\n9,train,ann\n1,test,ann\n2,test,bob\n3,test,cy\n")
    assert [p.stem for p in plants_to_test(tmp_path)] == ["2", "3"]  # 4 has no known photographer


def test_checkpoints_load_whatever_size_their_position_table_has(tmp_path):
    torch = pytest.importorskip("torch")
    import timm
    (tmp_path / "species.csv").write_text("taxon_id,latin\n1,a\n2,b\n")
    model = timm.create_model("vit_tiny_patch16_224", num_classes=2, dynamic_img_size=True).eval()
    x, got = torch.randn(1, 3, 256, 256), []
    from export import build
    for size in (224, 256):  # as train.py used to save it, and as published
        torch.save(model.state_dict(), tmp_path / "best.pth")
        if size == 256:
            torch.save(build("vit_tiny_patch16_224", tmp_path / "best.pth", 2, 256).state_dict(), tmp_path / "best.pth")
        got.append(load_model(tmp_path, "vit_tiny_patch16_224", "cpu")(x))
    assert torch.allclose(got[0], got[1], atol=1e-5) and torch.allclose(got[0], model(x), atol=1e-4)
