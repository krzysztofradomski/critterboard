"""python -m pytest training/vision/test_export.py"""

import torch

from export import ForPack, region_weights


def test_pack_model_spreads_no_animal_and_holds_foreign_species_back(tmp_path):
    (tmp_path / "regions.csv").write_text("taxon_id,europe,north_america\n1,10,0\n2,0,99\n")
    species = [{"taxon_id": t} for t in ("1", "2", "3", "0")]
    w = region_weights(species, tmp_path / "regions.csv", "europe")
    assert w.tolist() == torch.tensor([1.0, 0.05, 1.0, 1.0]).tolist()

    model = ForPack(torch.nn.Identity(), w)
    empty = torch.softmax(model(torch.tensor([[0.0, 0.0, 0.0, 9.0]])), 1)[0]
    assert empty.shape == (3,) and empty.max() < 0.34  # sure of nothing (1/3 each)
    foreign = torch.softmax(model(torch.tensor([[2.0, 3.0, 0.0, -9.0]])), 1)[0]
    assert foreign.argmax() == 0  # the look-alike never seen in Europe loses
    clear = torch.softmax(model(torch.tensor([[9.0, 0.0, 0.0, 0.0]])), 1)[0]
    assert clear[0] > 0.99
