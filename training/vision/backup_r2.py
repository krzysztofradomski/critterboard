"""Back up a dataset to a private Cloudflare R2 bucket, and restore it. Needs only `wrangler login`, no API keys.

  python backup_r2.py upload  <bucket> <archive> <folder> <path in folder>...   # one path may be a text file list: @paths.txt
  python backup_r2.py restore <bucket> <archive> <folder>

Links are followed, so the archive holds real photos. It is one tar stream cut into parts (wrangler takes at most
300 MiB per object). Every part is read back and its hash compared. An interrupted upload goes on where it stopped,
as long as the files have not changed. `<archive>/parts.json` is written last: without it the backup is incomplete.

With REMOTE="ssh -p PORT root@HOST" the folder is on that machine. The photos stream through this one, 250 MB at a
time, so the Cloudflare login never leaves it.
"""
import hashlib, json, os, pathlib, shlex, subprocess, sys, tempfile

PART = 250 * 1024 * 1024
WRANGLER = os.environ.get("WRANGLER", "npx wrangler").split()


def wrangler(*args, **kw):
    for attempt in range(5):
        r = subprocess.run([*WRANGLER, "r2", "object", *args, "--remote"], stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                           env={**os.environ, "WRANGLER_HIDE_BANNER": "true"}, **kw)
        if r.returncode == 0:
            return r.stdout
    raise SystemExit(f"wrangler {' '.join(args)} failed: {(r.stderr + r.stdout[-2000:]).decode(errors='replace')}")


def put(key, data):
    with tempfile.NamedTemporaryFile() as f:
        f.write(data)
        f.flush()
        wrangler("put", key, "--file", f.name)


def get(key):
    with tempfile.TemporaryDirectory() as d:
        wrangler("get", key, "--file", f"{d}/x")
        return pathlib.Path(d, "x").read_bytes()


def parts(stream, size=PART):
    while chunk := stream.read(size):
        yield chunk


def tar_names(folder, paths):
    """Every file under the paths, links followed, in a fixed order so that a second run makes the same stream."""
    for p in paths:
        top = folder / p
        assert top.exists(), top
        if top.is_file():
            yield p
        for d, dirs, files in os.walk(top, followlinks=True):
            dirs.sort()
            yield from (os.path.relpath(os.path.join(d, f), folder) for f in sorted(files) if f != ".DS_Store")


def remote_tar(remote, folder, paths, gz):
    """As tar_names and tar, but over there. The list goes first: sent along with the tar it could block both ends."""
    def run(command, **kw):
        return subprocess.run([*remote, command], stdout=subprocess.PIPE, check=True, text=True, **kw).stdout

    here = f"cd {shlex.quote(str(folder))}"
    # Sorted here: a pipe over there would hide that find failed.
    names = sorted(run(f"{here} && find -L {shlex.join(paths)} -type f ! -name .DS_Store").splitlines())
    broken = run(f"{here} && find -L {shlex.join(paths)} -type l")
    assert not broken, f"links to missing files: {broken[:500]}"
    lst = run("mktemp").strip()
    run(f"cat > {lst}", input="\n".join(names))
    return names, subprocess.Popen([*remote, f"{here} && tar -c -h {'-z ' if gz else ''}-f - -T {lst}"], stdout=subprocess.PIPE)


def upload(bucket, archive, folder, paths, state=None, put=put, get=get, size=PART):
    """`state` remembers the parts that are already up and checked."""
    state = state or pathlib.Path.home() / f".backup-{bucket}-{archive.replace('/', '-')}.json"
    done = json.loads(state.read_text()) if state.exists() else []
    remote = shlex.split(os.environ.get("REMOTE", ""))
    names = [] if remote else list(tar_names(folder, paths))
    with tempfile.NamedTemporaryFile("w") as lst:
        lst.write("\n".join(names))
        lst.flush()
        gz = ["-z", "--options", "gzip:!timestamp"] if archive.endswith("gz") else []
        if remote:
            names, tar = remote_tar(remote, folder, paths, bool(gz))
        else:
            tar = subprocess.Popen(["tar", "-c", "-h", *gz, "-f", "-", "-C", str(folder), "-T", lst.name], stdout=subprocess.PIPE,
                                   env={**os.environ, "COPYFILE_DISABLE": "1"})
        for i, chunk in enumerate(parts(tar.stdout, size)):
            sha = hashlib.sha256(chunk).hexdigest()
            if i < len(done):
                assert done[i] == sha, f"part {i} changed since the last run: delete {state} and start again"
                continue
            key = f"{bucket}/{archive}/{i:04d}"
            put(key, chunk)
            assert hashlib.sha256(get(key)).hexdigest() == sha, f"{key} came back different"
            done.append(sha)
            state.write_text(json.dumps(done))
            print(f"{key} {len(chunk) / 1e6:.0f} MB checked", flush=True)
        assert tar.wait() == 0, "tar failed"
    put(f"{bucket}/{archive}/parts.json", json.dumps({"files": len(names), "sha256": done}, indent=1).encode())
    state.unlink(missing_ok=True)
    print(f"done: {len(names)} files in {len(done)} parts", flush=True)


def restore(bucket, archive, folder, get=get):
    index = json.loads(get(f"{bucket}/{archive}/parts.json"))
    folder.mkdir(parents=True, exist_ok=True)
    tar = subprocess.Popen(["tar", "-x", *(["-z"] if archive.endswith("gz") else []), "-f", "-", "-C", str(folder)], stdin=subprocess.PIPE)
    for i, sha in enumerate(index["sha256"]):
        chunk = get(f"{bucket}/{archive}/{i:04d}")
        assert hashlib.sha256(chunk).hexdigest() == sha, f"part {i} is damaged"
        tar.stdin.write(chunk)
    tar.stdin.close()
    assert tar.wait() == 0, "tar failed"
    print(f"restored {index['files']} files into {folder}")


if __name__ == "__main__":
    cmd, bucket, archive, folder, *paths = sys.argv[1:]
    folder = pathlib.Path(folder) if os.environ.get("REMOTE") else pathlib.Path(folder).expanduser()
    paths = [line for p in paths for line in (pathlib.Path(p[1:]).read_text().split("\n") if p[0] == "@" else [p]) if line]
    upload(bucket, archive, folder, paths) if cmd == "upload" else restore(bucket, archive, folder)
