"""python -m pytest training/vision/test_train_teachers.py"""

import pytest
import torch
import torch.nn.functional as F

from train import soft_targets, teacher_items

SPECIES = [{"taxon_id": str(i), "latin": n, "order": "Coleoptera", "family": f} for i, (n, f) in enumerate(
    [("Carabus a", "Carabidae"), ("Carabus b", "Carabidae"), ("Abax a", "Carabidae"), ("Lucanus a", "Lucanidae")])]
SPECIES.append({"taxon_id": "0", "latin": "No animal", "order": "", "family": ""})


def teacher(tmp_path, group, name="1.jpg"):
    p = tmp_path / "images/teach" / group / name
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_bytes(b"x")
    return p


def test_a_teacher_photo_points_at_every_class_of_its_group(tmp_path):
    a, b = teacher(tmp_path, "family-Carabidae"), teacher(tmp_path, "order-Coleoptera")
    items, shares = teacher_items(tmp_path, SPECIES)
    assert items == [(a, 5), (b, 6)]
    third, quarter = 1 / 3, 1 / 4
    assert torch.allclose(shares, torch.tensor([[third, third, third, 0, 0], [quarter] * 4 + [0]]))


def test_a_group_with_too_few_classes_is_refused(tmp_path):
    teacher(tmp_path, "genus-Carabus")
    with pytest.raises(AssertionError, match="genus-Carabus"):
        teacher_items(tmp_path, SPECIES)


def test_no_teachers_means_no_items(tmp_path):
    items, shares = teacher_items(tmp_path, SPECIES)
    assert items == [] and shares.shape == (0, 5)


def test_soft_targets_give_known_species_the_same_loss_as_before():
    logits, y = torch.randn(4, 5), torch.tensor([0, 1, 3, 4])
    targets = soft_targets(torch.zeros(0, 5))[y]
    for smoothing in (0.0, 0.1):
        assert torch.allclose(F.cross_entropy(logits, targets, label_smoothing=smoothing),
                              F.cross_entropy(logits, y, label_smoothing=smoothing))
