#!/usr/bin/env python3
"""Read ZIP central directories over HTTP Range. Never downloads member data."""
import argparse
import collections
import io
import json
import os
import re
import urllib.error
import urllib.request
import zipfile

REPO = "EAKerber/MobiliPresenter2D"
LIMIT = 8 * 1024 * 1024
TAIL = 65557


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def api(path, token, redirect=False):
    req = urllib.request.Request("https://api.github.com/repos/" + REPO + path,
        headers={"Authorization": "Bearer " + token,
                 "Accept": "application/vnd.github+json",
                 "User-Agent": "m2d-zip-index-survey"})
    try:
        with urllib.request.build_opener(NoRedirect).open(req, timeout=45) as response:
            if redirect:
                raise RuntimeError("expected signed redirect")
            return json.load(response)
    except urllib.error.HTTPError as exc:
        if redirect and exc.code in (301, 302, 303, 307, 308):
            url = exc.headers.get("Location", "")
            if not url.startswith("https://"):
                raise RuntimeError("invalid storage redirect") from None
            return url
        raise RuntimeError("GitHub API HTTP " + str(exc.code)) from None


class RemoteZip(io.RawIOBase):
    def __init__(self, url):
        self.url, self.pos, self.transferred = url, 0, 0
        self.start, self.tail, self.size = self.fetch("bytes=-" + str(TAIL))

    def fetch(self, byte_range):
        request = urllib.request.Request(self.url, headers={
            "Range": byte_range, "Accept-Encoding": "identity",
            "User-Agent": "m2d-zip-index-survey"})
        try:
            with urllib.request.urlopen(request, timeout=45) as response:
                if response.status != 206:
                    raise RuntimeError("storage does not support Range")
                match = re.fullmatch(r"bytes (\d+)-(\d+)/(\d+)", response.headers.get("Content-Range", ""))
                if not match:
                    raise RuntimeError("invalid Content-Range")
                start, end, total = map(int, match.groups())
                length = end - start + 1
                if length < 1 or length > LIMIT or end >= total:
                    raise RuntimeError("range exceeds survey bounds")
                data = response.read(length + 1)
                if len(data) != length:
                    raise RuntimeError("incomplete range")
                self.transferred += length
                return start, data, total
        except (OSError, urllib.error.URLError):
            raise RuntimeError("storage range transport failed") from None

    def seekable(self):
        return True

    def readable(self):
        return True

    def tell(self):
        return self.pos

    def seek(self, offset, whence=0):
        pos = offset if whence == 0 else self.pos + offset if whence == 1 else self.size + offset if whence == 2 else -1
        if pos < 0:
            raise ValueError("negative seek")
        self.pos = pos
        return pos

    def read(self, size=-1):
        size = max(0, self.size - self.pos) if size < 0 else min(size, max(0, self.size - self.pos))
        if not size:
            return b""
        if size > LIMIT:
            raise RuntimeError("range exceeds survey bounds")
        start, end = self.pos, self.pos + size - 1
        if start >= self.start and end < self.start + len(self.tail):
            data = self.tail[start-self.start:end-self.start+1]
        else:
            actual, data, total = self.fetch(f"bytes={start}-{end}")
            if actual != start or total != self.size or len(data) != size:
                raise RuntimeError("range identity mismatch")
        self.pos += size
        return data


def scan(stream):
    with zipfile.ZipFile(stream) as archive:
        return [(i.file_size, i.CRC) for i in archive.infolist()
                if not i.is_dir() and re.search(r"\.(png|jpe?g|webp|gif|avif|bmp)$", i.filename, re.I)]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--sample", type=int, default=3)
    args = parser.parse_args()
    if not 1 <= args.sample <= 5:
        raise SystemExit("sample must be 1..5")
    token = os.environ["GH_TOKEN"]
    artifacts = []
    for page in range(1, 11):
        data = api(f"/actions/artifacts?per_page=100&page={page}", token)
        artifacts.extend(a for a in data["artifacts"] if not a["expired"] and
                         re.fullmatch(r"current-asset-review-\d+(?:-\d+)?", a["name"]))
        if len(artifacts) >= args.sample or not data["artifacts"]:
            break
    rows, transferred, archive_bytes = [], 0, 0
    for artifact in artifacts[:args.sample]:
        remote = RemoteZip(api(f"/actions/artifacts/{artifact['id']}/zip", token, redirect=True))
        rows.extend(scan(remote))
        transferred += remote.transferred
        archive_bytes += remote.size
    counts = collections.Counter(rows)
    print(json.dumps({"status": "PASS" if artifacts else "NO_SAMPLE",
        "archives": min(len(artifacts), args.sample), "archiveBytes": archive_bytes,
        "rangeBytes": transferred, "images": len(rows),
        "crcSizeCandidateGroups": sum(n > 1 for n in counts.values()),
        "candidateRedundantBytes": sum(size * (n-1) for (size, _), n in counts.items()),
        "limits": "CRC32 and size are screening only; no SHA-256 or deletion authorization."}, sort_keys=True))


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, zipfile.BadZipFile, ValueError) as exc:
        # Do not print URLs or signed credentials from transport exceptions.
        print(json.dumps({"status": "UNSUPPORTED_OR_FAILED", "reason": str(exc)}))
        raise SystemExit(1) from None
