#!/usr/bin/env python3
"""Write a compact, run-specific inventory without archiving image files."""
import argparse
import hashlib
import json
import os
from pathlib import Path


def inventory(root):
    root = Path(root)
    if not root.is_dir() or root.is_symlink():
        raise ValueError("evidence root missing or unsafe")
    files = []
    for path in sorted(root.rglob("*")):
        if path.is_symlink():
            raise ValueError("symlinks are not evidence")
        if not path.is_file():
            continue
        digest = hashlib.sha256()
        with path.open("rb") as stream:
            for block in iter(lambda: stream.read(1024 * 1024), b""):
                digest.update(block)
        files.append({"path": path.relative_to(root).as_posix(),
                      "bytes": path.stat().st_size, "sha256": digest.hexdigest()})
    if not files:
        raise ValueError("empty evidence root")
    return files


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("root", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    if args.output.resolve().is_relative_to(args.root.resolve()):
        raise ValueError("receipt must be outside evidence root")
    files = inventory(args.root)
    receipt = {"schema": "M2DVisualEvidence/1",
               "repository": os.getenv("GITHUB_REPOSITORY"),
               "runId": os.getenv("GITHUB_RUN_ID"),
               "runAttempt": os.getenv("GITHUB_RUN_ATTEMPT"),
               "sourceSha": os.getenv("GITHUB_SHA"),
               "files": files,
               "limits": "Hashes identify generated files. Images are not retained by this receipt."}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(receipt, sort_keys=True, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
