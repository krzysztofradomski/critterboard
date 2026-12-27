"""python -m pytest tools/names/test_fetch_inat.py"""
from fetch_inat import pick


def test_pick():
    t = {"name": "Popillia japonica", "preferred_common_name": "japanese Beetle", "english_common_name": "Japanese Beetle"}
    assert pick(t, "en") == "Japanese Beetle"
    assert pick(t, "pl") is None  # English fallback
    assert pick({**t, "preferred_common_name": "Popilia japońska"}, "pl") == "Popilia japońska"
    assert pick({**t, "preferred_common_name": "Popillia Japonica"}, "de") is None
    assert pick({"name": "X y"}, "en") is None
