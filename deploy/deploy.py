#!/usr/bin/env python3
"""Install an immutable, verified static game release; never deploy a server."""
import argparse
import fcntl
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import tempfile
import zipfile

GAMES = {
    "hm": ("wipgame.ru", "world-in-pieces-{v}.zip", ("sw.js", "hero.html")),
    "psr": ("wiparena.ru", "first-among-equals-v{v}.zip", ("psr-isolation.js", "psr-battle-host.js")),
}
MAX_BYTES = 3 * 1024**3
MAX_FILES = 25000
VERSION = re.compile(r"[0-9]\.[0-9]\.[0-9]\Z")


def sha256(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def mkdir(path):
    # Parent directories must also be traversable by the unprivileged web server.
    # A restrictive deployment user's umask must not create inaccessible parents.
    missing = []
    parent = path
    while not parent.exists():
        missing.append(parent)
        parent = parent.parent
    path.mkdir(parents=True, exist_ok=True, mode=0o755)
    for directory in reversed(missing):
        directory.chmod(0o755)


def verified_checksum(archive, checksum):
    lines = checksum.read_text(encoding="ascii").splitlines()
    if len(lines) != 1:
        raise ValueError("expected exactly one SHA-256 record")
    m = re.fullmatch(r"([0-9a-fA-F]{64}) [ *](.+)", lines[0])
    if not m or m.group(2) != archive.name:
        raise ValueError("checksum must name this exact release archive")
    digest = sha256(archive)
    if digest != m.group(1).lower():
        raise ValueError("SHA-256 mismatch")
    return digest


def extract_checked(archive, dest):
    with zipfile.ZipFile(archive) as z:
        entries = z.infolist()
        if len(entries) > MAX_FILES or sum(x.file_size for x in entries) > MAX_BYTES:
            raise ValueError("archive exceeds extraction limits")
        seen = set()
        for entry in entries:
            name = entry.filename.rstrip("/")
            p = PurePosixPath(name)
            mode = stat.S_IFMT(entry.external_attr >> 16)
            if (not name or "\\" in name or p.is_absolute()
                    or any(x in ("", ".", "..") for x in name.split("/"))
                    or mode not in (0, stat.S_IFREG, stat.S_IFDIR)
                    or p in seen or p.name == ".release-sha256"):
                raise ValueError("unsafe archive entry: " + entry.filename)
            seen.add(p)
            target = dest.joinpath(*p.parts)
            if entry.is_dir():
                mkdir(target)
            else:
                mkdir(target.parent)
                with z.open(entry) as src, target.open("xb") as out:
                    shutil.copyfileobj(src, out)
                target.chmod(0o644)
        for directory, _, _ in os.walk(dest):
            Path(directory).chmod(0o755)


def read_version(folder):
    return json.loads((folder / "version.json").read_text(encoding="utf-8"))["v"]


def validate(folder, game, version):
    for name in ("index.html", "version.json", *GAMES[game][2]):
        if not (folder / name).is_file():
            raise ValueError("missing game file: " + name)
    if read_version(folder) != version:
        raise ValueError("version.json does not match requested release")


def pointer(site, name):
    p = site / name
    if not p.is_symlink():
        if p.exists():
            raise ValueError("refusing to replace non-symlink: " + str(p))
        return None
    target = p.resolve(strict=True)
    if target.parent != (site / "releases").resolve() or not VERSION.fullmatch(target.name):
        raise ValueError("invalid release pointer: " + str(p))
    return target


def link(site, name, target):
    # Temporary link is on the same filesystem as the destination.
    with tempfile.TemporaryDirectory(prefix=".link-", dir=site) as d:
        temp = Path(d) / name
        temp.symlink_to(target)
        os.replace(temp, site / name)


def deploy(root, game, version, archive, checksum):
    if not VERSION.fullmatch(version):
        raise ValueError("invalid release version")
    if archive.name != GAMES[game][1].format(v=version):
        raise ValueError("archive filename does not match game/version")
    digest = verified_checksum(archive, checksum)
    site = root / GAMES[game][0]
    releases = site / "releases"
    mkdir(releases)
    with (site / ".deploy.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        old = pointer(site, "current")
        pointer(site, "previous")
        final = releases / version
        if final.is_symlink():
            raise ValueError("release directory must not be a symlink")
        if final.exists():
            if (final / ".release-sha256").read_text().strip() != digest:
                raise ValueError("immutable release already exists with another checksum")
            validate(final, game, version)
        else:
            stage = Path(tempfile.mkdtemp(prefix=".stage-", dir=releases))
            try:
                extract_checked(archive, stage)
                validate(stage, game, version)
                (stage / ".release-sha256").write_text(digest + "\n")
                stage.chmod(0o755)
                stage.rename(final)
            finally:
                if stage.exists():
                    shutil.rmtree(stage)
        if old != final.resolve():
            if old is not None:
                link(site, "previous", old)
            link(site, "current", final.resolve())
        return final


def rollback(root, game):
    site = root / GAMES[game][0]
    with (site / ".deploy.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        current, previous = pointer(site, "current"), pointer(site, "previous")
        if current is None or previous is None or current == previous:
            raise ValueError("no previous release available")
        validate(previous, game, previous.name)
        link(site, "current", previous)
        link(site, "previous", current)
        return previous


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root", type=Path, default=Path("/srv/wip-games"))
    sub = p.add_subparsers(dest="command", required=True)
    d = sub.add_parser("deploy")
    d.add_argument("game", choices=GAMES)
    d.add_argument("version")
    d.add_argument("archive", type=Path)
    d.add_argument("checksum", type=Path)
    r = sub.add_parser("rollback")
    r.add_argument("game", choices=GAMES)
    a = p.parse_args()
    try:
        root = a.root.resolve()
        result = (deploy(root, a.game, a.version, a.archive, a.checksum)
                  if a.command == "deploy" else rollback(root, a.game))
    except (OSError, ValueError, KeyError, zipfile.BadZipFile) as e:
        p.exit(1, "Deployment stopped: " + str(e) + "\n")
    print(result)


if __name__ == "__main__":
    main()
