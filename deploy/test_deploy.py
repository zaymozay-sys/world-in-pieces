import json
from pathlib import Path
import tempfile
import unittest
import zipfile
import deploy

class DeploymentTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.base = Path(self.tmp.name)
        self.root = self.base / "sites"

    def tearDown(self):
        self.tmp.cleanup()

    def archive(self, game, version, extra=None, actual=None):
        path = self.base / deploy.GAMES[game][1].format(v=version)
        files = {"index.html": "<html>Game</html>", "version.json": json.dumps({"v": actual or version})}
        files.update({f: "// test" for f in deploy.GAMES[game][2]})
        files.update(extra or {})
        with zipfile.ZipFile(path, "w") as z:
            for name, content in files.items():
                z.writestr(name, content)
        checksum = path.with_suffix(".zip.sha256")
        checksum.write_text(deploy.sha256(path) + "  " + path.name + "\n")
        return path, checksum

    def install(self, game, version, **kw):
        return deploy.deploy(self.root, game, version, *self.archive(game, version, **kw))

    def test_independent_sites_and_rollback(self):
        hm1 = self.install("hm", "2.9.8")
        psr = self.install("psr", "1.1.2")
        hm2 = self.install("hm", "2.9.9")
        self.assertEqual(deploy.pointer(hm2.parent.parent, "current"), hm2)
        self.assertEqual(deploy.pointer(hm2.parent.parent, "previous"), hm1)
        self.assertEqual(deploy.rollback(self.root, "hm"), hm1)
        self.assertEqual(deploy.pointer(psr.parent.parent, "current"), psr)

    def test_checksum_failure_keeps_current(self):
        old = self.install("hm", "2.9.8")
        archive, checksum = self.archive("hm", "2.9.9")
        checksum.write_text("0" * 64 + "  " + archive.name + "\n")
        with self.assertRaises(ValueError):
            deploy.deploy(self.root, "hm", "2.9.9", archive, checksum)
        self.assertEqual(deploy.pointer(old.parent.parent, "current"), old)

    def test_traversal_and_version_mismatch(self):
        old = self.install("psr", "1.1.2")
        for kwargs in ({"extra": {"../outside": "x"}}, {"actual": "1.1.1"}):
            with self.assertRaises(ValueError):
                self.install("psr", "1.1.3", **kwargs)
            self.assertEqual(deploy.pointer(old.parent.parent, "current"), old)
            self.assertFalse((old.parent / "1.1.3").exists())

    def test_immutable_release(self):
        first = self.install("hm", "2.9.8")
        with self.assertRaises(ValueError):
            self.install("hm", "2.9.8", extra={"changed.txt": "different"})
        self.assertEqual(deploy.pointer(first.parent.parent, "current"), first)

    def test_archive_symlink_is_rejected(self):
        archive, checksum = self.archive("hm", "2.9.8")
        with zipfile.ZipFile(archive, "a") as z:
            info = zipfile.ZipInfo("evil")
            info.create_system = 3
            info.external_attr = 0o120777 << 16
            z.writestr(info, "/etc/passwd")
        checksum.write_text(deploy.sha256(archive) + "  " + archive.name + "\n")
        with self.assertRaises(ValueError):
            deploy.deploy(self.root, "hm", "2.9.8", archive, checksum)

if __name__ == "__main__":
    unittest.main()
