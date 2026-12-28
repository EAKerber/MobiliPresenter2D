#!/usr/bin/env python3
"""Append-only Git-tag receipts that prevent replay of destructive branch grants."""
from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import time
import uuid
from typing import Any


SCHEMA = "BranchHygieneConsumption 0.1"

TAGGER_NAME = "MobiliPresenter2D Branch Hygiene"
TAGGER_EMAIL = "branch-hygiene@m2d.invalid"


def create_annotated_tag(
    tag_name: str, message: str, commit_sha: str, *,
    cwd: str | None = None, env: dict[str, str] | None = None,
) -> None:
    """Create a marker tag with a stable service identity, independent of runner config."""
    proc = subprocess.run(
        [
            "git", "-c", "user.name=" + TAGGER_NAME,
            "-c", "user.email=" + TAGGER_EMAIL,
            "tag", "-a", tag_name, "-m", message, commit_sha,
        ],
        cwd=cwd, env=env, text=True, capture_output=True, check=False,
    )
    if proc.returncode:
        detail = proc.stderr.strip().replace("\r", " ").replace("\n", " ")[:300]
        suffix = (": " + detail) if detail else ""
        raise RuntimeError("CONSUMPTION_GIT_FAILED:tag -a (exit=" + str(proc.returncode) + ")" + suffix)


def _git(*args: str, input_text: str | None = None, check: bool = True) -> str:
    proc = subprocess.run(
        ["git", *args], input=input_text, text=True, capture_output=True, check=False
    )
    if check and proc.returncode:
        raise RuntimeError("CONSUMPTION_GIT_FAILED:" + " ".join(args))
    return proc.stdout.strip()


def operation_key(repository: str, flow: str, identity: dict[str, Any]) -> str:
    canonical = json.dumps(
        {"repository": repository, "flow": flow, "identity": identity},
        sort_keys=True, separators=(",", ":"), ensure_ascii=False,
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _tag_ref(key: str, stage: str, pin: dict[str, str] | None = None) -> str:
    suffix = ""
    if pin is not None:
        pin_hash = hashlib.sha256(json.dumps(
            pin, sort_keys=True, separators=(",", ":")
        ).encode("utf-8")).hexdigest()
        suffix = "/" + pin_hash
    if stage not in {"reservation", "intent", "done", "applied"}:
        raise ValueError("INVALID_CONSUMPTION_STAGE")
    return f"refs/tags/branch-hygiene/consumption/v1/{key}/{stage}{suffix}"


def read_marker(key: str, stage: str, pin: dict[str, str] | None = None) -> dict[str, Any] | None:
    remote_ref = _tag_ref(key, stage, pin)
    rows = _git("ls-remote", "--refs", "origin", remote_ref).splitlines()
    if not rows:
        return None
    if len(rows) != 1:
        raise RuntimeError("CONSUMPTION_MARKER_READBACK_INVALID")
    object_sha, found_ref = rows[0].split("\t", 1)
    if found_ref != remote_ref or not re.fullmatch(r"[0-9a-f]{40}", object_sha):
        raise RuntimeError("CONSUMPTION_MARKER_READBACK_INVALID")
    local_ref = "refs/codex-hygiene/consumption/read/" + object_sha
    _git("fetch", "--no-tags", "origin", remote_ref + ":" + local_ref)
    raw = _git("cat-file", "-p", local_ref)
    header, separator, message = raw.partition("\n\n")
    fields = dict(line.split(" ", 1) for line in header.splitlines() if " " in line)
    if not separator or fields.get("type") != "commit":
        raise RuntimeError("CONSUMPTION_MARKER_NOT_ANNOTATED")
    try:
        value = json.loads(message)
    except json.JSONDecodeError as error:
        raise RuntimeError("CONSUMPTION_MARKER_INVALID_JSON") from error
    identity = value.get("identity")
    repository, flow = value.get("repository"), value.get("flow")
    try:
        recomputed_key = operation_key(repository, flow, identity)
    except (TypeError, ValueError):
        recomputed_key = None
    if (value.get("schemaVersion") != SCHEMA or value.get("key") != key
            or recomputed_key != key
            or value.get("stage") != stage or value.get("commitSha") != fields.get("object")
            or (pin is not None and value.get("pin") != pin)):
        raise RuntimeError("CONSUMPTION_MARKER_IDENTITY_MISMATCH")
    return value


def _push_failure_category(stderr: str | None) -> str:
    """Classify push failures without recording credentials or remote output."""
    text = (stderr or "").lower()
    if any(term in text for term in ("authentication failed", "could not read username", "invalid credentials", "401")):
        return "authentication"
    if any(term in text for term in ("protected", "gh006", "gh013", "ruleset", "repository rule")):
        return "repository_rule"
    if any(term in text for term in ("permission", "denied", "403", "not authorized")):
        return "permission"
    if any(term in text for term in ("stale info", "cannot lock ref", "already exists", "non-fast-forward")):
        return "ref_conflict"
    if any(term in text for term in ("timed out", "timeout", "could not resolve", "connection", "unable to access", "reset by peer")):
        return "transport"
    return "unknown"


def write_marker(
    key: str, stage: str, repository: str, flow: str, identity: dict[str, Any],
    run_id: str, commit_sha: str, pin: dict[str, str] | None = None,
) -> dict[str, Any]:
    if not re.fullmatch(r"[0-9a-f]{40}", commit_sha):
        raise ValueError("INVALID_CONSUMPTION_COMMIT")
    remote_ref = _tag_ref(key, stage, pin)
    expected = {
        "schemaVersion": SCHEMA, "key": key, "repository": repository, "flow": flow,
        "identity": identity, "runId": run_id, "commitSha": commit_sha,
        "stage": stage,
    }
    if pin is not None:
        expected["pin"] = pin
    existing = read_marker(key, stage, pin)
    if existing is not None:
        if existing != expected:
            raise RuntimeError("CONSUMPTION_MARKER_CONFLICT:" + stage)
        return existing

    local_tag = "codex-consumption-" + key[:16] + "-" + stage + "-" + uuid.uuid4().hex[:12]
    message = json.dumps(expected, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    create_annotated_tag(local_tag, message, commit_sha)
    try:
        for attempt in range(2):
            proc = subprocess.run(
                ["git", "push", "--force-with-lease=" + remote_ref + ":", "origin",
                 "refs/tags/" + local_tag + ":" + remote_ref],
                text=True, capture_output=True, check=False,
            )
            if not proc.returncode:
                break
            # A push can succeed remotely even when its response is lost.
            # Re-read before retrying and never overwrite a different marker.
            existing = read_marker(key, stage, pin)
            if existing == expected:
                break
            if existing is not None or attempt == 1:
                reason = "conflicting_readback" if existing is not None else _push_failure_category(getattr(proc, "stderr", None))
                raise RuntimeError("CONSUMPTION_MARKER_CREATE_FAILED:" + stage + ":" + reason)
            time.sleep(1)
    finally:
        _git("tag", "-d", local_tag, check=False)
    recorded = read_marker(key, stage, pin)
    if recorded != expected:
        raise RuntimeError("CONSUMPTION_MARKER_READBACK_FAILED:" + stage)
    return recorded


def reserve_operation(
    repository: str, flow: str, identity: dict[str, Any], run_id: str, commit_sha: str,
) -> tuple[str, dict[str, Any] | None]:
    if not isinstance(run_id, str) or not run_id:
        raise RuntimeError("CONSUMPTION_RUN_ID_MISSING")
    key = operation_key(repository, flow, identity)
    applied = read_marker(key, "applied")
    if applied is not None:
        return key, applied
    reservation = read_marker(key, "reservation")
    if reservation is not None and reservation.get("runId") != run_id:
        raise RuntimeError("CONSUMPTION_RESERVED_BY_OTHER_RUN")
    if reservation is None:
        write_marker(key, "reservation", repository, flow, identity, run_id, commit_sha)
    return key, None


def pin_marker(
    key: str, stage: str, pin: dict[str, str] | None = None,
) -> dict[str, Any] | None:
    if stage not in {"intent", "done"}:
        raise ValueError("INVALID_PIN_STAGE")
    return read_marker(key, stage, pin)


def write_pin_marker(
    key: str, stage: str, repository: str, flow: str, identity: dict[str, Any],
    run_id: str, commit_sha: str, pin: dict[str, str],
) -> dict[str, Any]:
    if stage not in {"intent", "done"}:
        raise ValueError("INVALID_PIN_STAGE")
    return write_marker(key, stage, repository, flow, identity, run_id, commit_sha, pin)


def mark_applied(
    key: str, repository: str, flow: str, identity: dict[str, Any],
    run_id: str, commit_sha: str,
) -> dict[str, Any]:
    return write_marker(key, "applied", repository, flow, identity, run_id, commit_sha)
