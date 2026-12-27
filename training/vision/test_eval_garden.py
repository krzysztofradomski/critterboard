"""python -m pytest training/vision/test_eval_garden.py"""

import torch

from eval_garden import accepts, apply_prior


def test_accepts_counts_confident_animal_answers_only():
    p = torch.tensor([[0.8, 0.1, 0.1], [0.4, 0.5, 0.1], [0.05, 0.05, 0.9]])
    # class 2 is "no animal": saying it confidently is not an accepted answer
    assert accepts(p, 0.7, no_animal=2).tolist() == [True, False, False]


def test_prior_shrinks_classes_never_seen_in_the_region_and_renormalises():
    p = torch.tensor([[0.5, 0.4, 0.1]])
    q = apply_prior(p, torch.tensor([0, 10, 5]), floor=0.05)
    assert q.argmax(1).item() == 1
    assert abs(q.sum().item() - 1) < 1e-6
    assert abs(q[0, 0] / q[0, 1] - 0.5 * 0.05 / 0.4) < 1e-6
