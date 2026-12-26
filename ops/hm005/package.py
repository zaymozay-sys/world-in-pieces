# Compatibility entry point: use the canonical Node builder to avoid divergent packages.
import subprocess, sys
from pathlib import Path
if len(sys.argv) != 3:
    raise SystemExit("Usage: package.py <repo-root> <new-output-dir>")
subprocess.run(["node", str(Path(__file__).resolve().with_name("package.cjs")), *sys.argv[1:]], check=True)
