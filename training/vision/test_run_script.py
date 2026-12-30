"""python -m pytest training/vision/test_run_script.py"""

import re
from pathlib import Path

HERE = Path(__file__).parent


def test_every_option_in_the_run_script_exists():
    text = (HERE / "run_nh3k.sh").read_text().replace("\\\n", " ")
    calls = re.findall(r"python (\w+\.py)(.*)", text)
    assert len(calls) > 12
    for script, args in calls:
        source = (HERE / script).read_text()
        for option in re.findall(r"(?<!\w)--[a-z][a-z-]*", args):
            assert f'"{option}"' in source, f"{script} has no {option}"
    for option in re.findall(r"(?:fine_tune|t[0-4] ).*", text):
        for o in re.findall(r"--[a-z][a-z-]*", option):
            assert f'"{o}"' in (HERE / "train.py").read_text(), o
