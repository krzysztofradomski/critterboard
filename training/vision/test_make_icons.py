"""python3 -m unittest test_make_icons (needs the packages of make_icons.py)"""

import unittest

import numpy as np

from make_icons import mask_quality

RGB = np.random.default_rng(0).integers(0, 255, (300, 300, 3), np.uint8)


def mask(y0, y1, x0, x1):
    m = np.zeros((300, 300), np.uint8)
    m[y0:y1, x0:x1] = 255
    return m


class MaskQuality(unittest.TestCase):
    def test_a_piece_of_background_loses_to_a_whole_insect(self):
        insect, leaf = mask(80, 220, 80, 220), mask(0, 200, 0, 200)
        self.assertGreater(mask_quality(RGB, insect), 5 * mask_quality(RGB, leaf))

    def test_a_wing_tip_at_the_edge_does_no_harm(self):
        tip = mask(80, 220, 80, 220)
        tip[140:160, 220:] = 255
        self.assertGreater(mask_quality(RGB, tip), 0.9)

    def test_nothing_and_everything_are_no_icon(self):
        self.assertEqual(mask_quality(RGB, mask(0, 1, 0, 1)), 0)
        self.assertEqual(mask_quality(RGB, mask(0, 300, 0, 300)), 0)


if __name__ == "__main__":
    unittest.main()
