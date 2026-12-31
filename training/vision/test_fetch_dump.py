"""python -m pytest training/vision/test_fetch_dump.py"""

import http.server
import threading

import pytest

import fetch_dump

BODY = bytes(range(256)) * 40


class Bucket(http.server.BaseHTTPRequestHandler):
    etag = '"1"'
    short = 1  # the first piece breaks off once

    def do_HEAD(self):
        self.send_response(200)
        self.send_header("Content-Length", str(len(BODY)))
        self.send_header("ETag", '"1"')
        self.end_headers()

    def do_GET(self):
        if self.headers["If-Match"] != self.etag:
            return self.send_error(412)
        a, b = map(int, self.headers["Range"].removeprefix("bytes=").split("-"))
        part = BODY[a:b + 1]
        self.send_response(206)
        self.send_header("Content-Length", str(len(part)))
        self.end_headers()
        if a == 0 and Bucket.short:
            Bucket.short, part = 0, part[:5]
            self.close_connection = True
        self.wfile.write(part)

    def log_message(self, *_):
        pass


@pytest.fixture
def url():
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Bucket)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_port}/x.gz"
    server.shutdown()


def test_pieces_add_up_to_the_file(url, tmp_path):
    fetch_dump.fetch(url, tmp_path / "x.gz", piece=1000, pause=0)
    assert (tmp_path / "x.gz").read_bytes() == BODY


def test_a_file_that_changed_halfway_is_refused(url, tmp_path, monkeypatch):
    monkeypatch.setattr(Bucket, "etag", '"2"')
    with pytest.raises(RuntimeError):
        fetch_dump.fetch(url, tmp_path / "x.gz", piece=1000, pause=0)
    assert not (tmp_path / "x.gz").exists()
