"""One of iNaturalist's lists in 24 parallel pieces: 14 GB in half a minute where one connection takes half an hour.

  python fetch_dump.py /path/to/dumps taxa.csv.gz observations.csv.gz photos.csv.gz
  BUCKET=file:///path/to/dumps DATA=/path/to/vdata ./stream_garden.sh      # and stream_commercial_photos.sh

Needs room for the files, which the stream scripts alone do not.
"""

import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import urllib3

BUCKET = "https://inaturalist-open-data.s3.amazonaws.com"


def fetch(url: str, out: Path, piece: int = 64 << 20, pause: float = 2, tries: int = 5) -> int:
    pool = urllib3.PoolManager(maxsize=24, timeout=60)
    head = pool.request("HEAD", url)
    size, etag = int(head.headers["Content-Length"]), head.headers["ETag"]
    part = out.with_name(out.name + ".part")

    def get(start: int):
        want = min(piece, size - start)
        for _ in range(tries):
            try:  # If-Match: never mix two versions of the file
                r = pool.request("GET", url, headers={"Range": f"bytes={start}-{start + want - 1}", "If-Match": etag}, retries=False)
                if r.status == 206 and len(r.data) == want:
                    assert os.pwrite(f.fileno(), r.data, start) == want
                    return
            except urllib3.exceptions.HTTPError:
                pass
            time.sleep(pause)
        raise RuntimeError(f"{url}: no luck with the piece at {start}")

    with part.open("wb") as f, ThreadPoolExecutor(24) as threads:
        f.truncate(size)
        list(threads.map(get, range(0, size, piece)))
    part.rename(out)
    return size


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    folder.mkdir(parents=True, exist_ok=True)
    for name in sys.argv[2:]:
        print(name, fetch(f"{BUCKET}/{name}", folder / name), "bytes", flush=True)
