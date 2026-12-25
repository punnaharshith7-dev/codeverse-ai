"""Bounded portfolio metrics derived only from imported snapshots."""

import hashlib, json
from collections import Counter, defaultdict
from tree_sitter import Parser
from . import analysis, languages


def fingerprint(p):
    rows = p["report"]["nodes"]
    encoded = [
        (n["id"], n["lines"], n["complexity"], n["lang"])
        for n in sorted(rows, key=lambda n: n["id"])
    ]
    edges = sorted((e["source"], e["target"]) for e in p["report"]["edges"])
    return hashlib.sha256(json.dumps([encoded, edges]).encode()).hexdigest()[:24]


def metrics(p):
    report = p["report"]
    nodes = report["nodes"]
    defects = sum(n["cycle"] or n["syntaxError"] or n["complexity"] > 12 for n in nodes)
    copies = defaultdict(list)
    for path, source in p["sources"].items():
        normalized = source.replace("\r\n", "\n").strip()
        if len(normalized) >= 80:
            copies[hashlib.sha256(normalized.encode()).hexdigest()[:32]].append(path)
    return dict(
        dna=fingerprint(p),
        files=len(nodes),
        lines=sum(n["lines"] for n in nodes),
        langs=dict(Counter(n["lang"] for n in nodes)),
        edges=len(report["edges"]),
        cycles=len(report["cycles"]),
        health=round(100 * (1 - defects / max(1, len(nodes))), 1),
        complexity=round(sum(n["complexity"] for n in nodes) / max(1, len(nodes)), 2),
        problems=defects,
        packages=report["packages"],
        groups=len(set(n["group"] for n in nodes)),
        commits=[
            {k: x[k] for k in ("author", "date", "sha")}
            for x in p.get("history", [])[:100]
        ],
        repo=p.get("repo", ""),
        private=bool(p.get("private")),
        versions=p.get("versions", {}),
        duplicates=sum(len(x) - 1 for x in copies.values()),
        hashes=dict(copies),
        priorities=[
            dict(
                path=n["id"],
                score=n["complexity"] + n["incoming"] * 2 + 10 * int(n["cycle"]),
                complexity=n["complexity"],
                imports=n["incoming"],
                cycle=n["cycle"],
                syntax=n["syntaxError"],
            )
            for n in sorted(
                nodes,
                key=lambda n: (
                    n["complexity"]
                    + 2 * n["incoming"]
                    + 10 * int(n["cycle"])
                    + 100 * int(n["syntaxError"])
                ),
                reverse=True,
            )[:6]
        ],
    )


def clones(projects):
    """Group repeated windows of 5 significant lines, excluding comments."""
    groups = defaultdict(list)
    count = 0
    for p in projects:
        langs = {n["id"]: n["lang"] for n in p["report"]["nodes"]}
        for path, src in p["sources"].items():
            lang = langs[path]
            grammar = analysis.LANGS.get(lang) or languages.LANGUAGES[lang]
            root = Parser(grammar).parse(src.encode()).root_node
            stack = [root]
            lines = defaultdict(list)
            while stack:
                n = stack.pop()
                count += 1
                if count > 350000:
                    return dict(
                        groups=[g for g in groups.values() if len(g) > 1][:60],
                        partial=True,
                    )
                if "comment" in n.type:
                    continue
                if n.child_count:
                    stack.extend(reversed(n.children))
                elif n.text and n.text.strip():
                    lines[n.start_point.row + 1].append(n.text)
            order = list(lines)
            for i in range(len(order) - 4):
                window = order[i : i + 5]
                block = b"\x00".join(t for k in window for t in lines[k])
                if len(block) < 75:
                    continue
                key = (lang, hashlib.sha256(block).digest())
                if len(groups[key]) < 10:
                    groups[key].append(
                        dict(id=p["id"], path=path, line=window[0], end=window[-1])
                    )
    return dict(groups=[g for g in groups.values() if len(g) > 1][:60], partial=False)
