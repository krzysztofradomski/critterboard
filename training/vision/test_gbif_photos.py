"""python -m pytest training/vision/test_gbif_photos.py"""

import hashlib
import io
import json
import urllib.parse
from collections import Counter

from PIL import Image, ImageOps

import gbif_photos
from gbif_photos import cache_url, choose, dhash, free_photo, licence, near_copy, one_key_each

BY, NC = "http://creativecommons.org/licenses/by/4.0/", "http://creativecommons.org/licenses/by-nc/4.0/"


def record(key, media, person="A. B."):
    return {"key": key, "recordedBy": person, "decimalLatitude": 55.7993, "decimalLongitude": 8.5314, "month": 1,
            "license": BY, "media": [{"type": "StillImage", "license": lic, "identifier": url, **more} for lic, url, more in media]}


def test_only_free_licences_count():
    assert licence(BY) == "CC-BY"
    assert licence("https://creativecommons.org/licenses/by/4.0/legalcode") == "CC-BY"
    assert licence("http://creativecommons.org/publicdomain/zero/1.0/") == "CC0"
    for bad in (NC, "http://creativecommons.org/licenses/by-sa/4.0/", "http://creativecommons.org/licenses/by-nd/4.0/", "All rights reserved", "", None):
        assert licence(bad) is None


def test_the_photos_own_licence_decides_not_the_records():
    assert free_photo(record(1, [("All rights reserved", "https://x/a.jpg", {})])) is None
    p = free_photo(record(2, [(NC, "https://x/a.jpg", {}), (BY, "https://x/b.jpg", {"creator": "C. D."})]))
    assert (p["photo_id"], p["url"], p["person"], p["license"]) == ("gbif-2-1", "https://x/b.jpg", "C. D.", "CC-BY")
    assert (p["region"], p["lat"], p["lon"], p["month"]) == ("E", "55.80", "8.53", 1)
    assert free_photo(record(3, [(BY, "https://x/a.jpg", {})], person=None)) is None  # nobody to credit


def test_choose_splits_by_photographer_and_limits_each_of_them():
    photos = [{"photo_id": f"{i}-{k}", "person": f"P{i}"} for i in range(60) for k in range(5)]
    got = choose(photos, train=20, test=4)
    n = Counter(p["split"] for p in got)
    assert n["train"] == 20 and 0 < n["test"] <= 4
    assert max(Counter(p["person"] for p in got).values()) <= 3
    assert not {p["person"] for p in got if p["split"] == "test"} & {p["person"] for p in got if p["split"] == "train"}


def test_two_classes_with_one_accepted_name_are_both_dropped():
    assert one_key_each({"7": 100, "8": 200, "9": 200, "10": None}) == {"7": 100}


def test_cache_address_is_the_md5_of_the_original():
    assert cache_url(5, "https://x/a.jpg") == "https://api.gbif.org/v1/image/cache/fit-in/800x800/occurrence/5/media/" + \
        hashlib.md5(b"https://x/a.jpg").hexdigest()


def picture():
    return Image.effect_noise((40, 30), 90).convert("RGB").resize((400, 300), Image.BICUBIC)


def test_near_copies_are_found_after_shrinking_and_saving_again():
    img = picture()
    buf = io.BytesIO()
    img.resize((200, 150)).save(buf, "JPEG", quality=60)
    again = Image.open(io.BytesIO(buf.getvalue()))
    assert near_copy(dhash(again), [dhash(img)])
    assert not near_copy(dhash(picture()), [dhash(img)])
    assert not near_copy(dhash(ImageOps.invert(img)), [dhash(img)])
    assert near_copy(1, []) is False


def test_species_with_photos_come_in_pages_of_a_thousand(monkeypatch):
    def fake(url):  # as GBIF does: never more than 1,000, whatever facetLimit says
        q = dict(urllib.parse.parse_qsl(urllib.parse.urlparse(url).query))
        start = int(q.get("facetOffset", 0))
        return json.dumps({"facets": [{"counts": [{"name": str(k)} for k in range(start, min(2300, start + 1000))]}]}).encode()

    monkeypatch.setattr(gbif_photos, "get", fake)
    assert gbif_photos.species_with_photos() == set(range(2300))
