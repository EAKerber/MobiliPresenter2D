"""Pair operator-supplied team measurements using the existing offline budget tool."""
import argparse
import importlib.util
import json
from pathlib import Path
import re
import sys
from decimal import Decimal


def load_budget(root):
    sys.dont_write_bytecode = True
    path = Path(root) / "tools/m2d_ops/build_budget.py"
    spec = importlib.util.spec_from_file_location("existing_build_budget", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def audit(record, budget):
    pre = record["pre"]
    checked = record["checkedAt"]
    projection = budget.project(pre, checked)
    deploys = record.get("deploys", [])
    if not isinstance(deploys, list):
        raise ValueError("deploys must be a list")
    ids = set()
    seconds = []
    for deploy in deploys:
        ident = deploy.get("id", "")
        if not re.fullmatch(r"[a-f0-9]{24}", ident) or ident in ids:
            raise ValueError("invalid or duplicate deploy id")
        ids.add(ident)
        duration = budget.number(deploy.get("seconds"), "deploy seconds")
        if duration <= 0:
            raise ValueError("deploy duration must be positive")
        seconds.append(duration)
    result = {"projection": projection, "deployIds": sorted(ids),
              "observedDeploySeconds": str(sum(seconds, Decimal(0))),
              "estimatedDeployMinutes": str(budget.build_minutes(seconds, "deploy seconds")[0]),
              "post": None, "teamDeltaMinutes": None,
              "limit": "Team delta is not attributable to this batch; deploy seconds are not billed minutes."}
    post = record.get("post")
    if post is None:
        return result
    start = budget.timestamp(pre["cycleStart"], "cycleStart")
    end = budget.timestamp(pre["cycleEnd"], "cycleEnd")
    observed = budget.timestamp(post["observedAt"], "post.observedAt")
    if not budget.timestamp(checked, "checkedAt") < observed < end or observed < start:
        raise ValueError("post observation must follow pre-check in the same cycle")
    used = budget.number(post.get("usedMinutes"), "post.usedMinutes")
    prior = budget.number(pre.get("usedMinutes"), "usedMinutes")
    if used < prior:
        raise ValueError("team measurement decreased; reconcile provider readings")
    result["post"] = {"observedAt": observed.isoformat(), "usedMinutes": str(used)}
    result["teamDeltaMinutes"] = str(used - prior)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("product_root")
    parser.add_argument("record")
    args = parser.parse_args()
    try:
        record = json.loads(Path(args.record).read_text(encoding="utf-8-sig"))
        print(json.dumps(audit(record, load_budget(args.product_root)), indent=2))
    except (ValueError, KeyError, OSError, TypeError) as error:
        parser.exit(2, str(error) + "\n")


if __name__ == "__main__":
    main()
