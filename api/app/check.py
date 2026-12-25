"""Run with python -m app.check repo.zip in trusted CI tooling."""

import argparse
import json
import sys

from .analysis import analyze
from .ingest import MAX_UPLOAD, Invalid, extract
from .quality import checks


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="Inspect a JS/TS ZIP without running its code"
    )
    parser.add_argument("archive")
    parser.add_argument("--max-complexity", type=int, default=12)
    parser.add_argument("--allow-cycles", type=int, default=0)
    parser.add_argument("--allow-missing", type=int, default=0)
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)
    try:
        with open(args.archive, "rb") as f:
            sources, skipped = extract(f.read(MAX_UPLOAD + 1))
        report = analyze(sources)
    except (Invalid, OSError) as e:
        print(json.dumps({"error": str(e)}), file=sys.stderr)
        return 2
    gates = checks(report, args.max_complexity, args.allow_cycles, args.allow_missing)
    passed = all(row["value"] <= row["limit"] for row in gates)
    if args.json:
        print(
            json.dumps(
                dict(passed=passed, checks=gates, skipped=skipped, report=report),
                ensure_ascii=True,
            )
        )
    else:
        print(
            f"Codeverse | {len(sources)} modules | {len(report['edges'])} local imports | {skipped} skipped"
        )
        for g in gates:
            status = "PASS" if g["value"] <= g["limit"] else "FAIL"
            print(f"{status}  {g['name']}  {g['value']} / {g['limit']}")
    return 0 if passed else 1


if __name__ == "__main__":
    sys.exit(main())
