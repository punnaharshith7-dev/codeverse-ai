"""Deterministic architecture checks shared between the app and the CI command."""

from collections import defaultdict

import networkx as nx

from .ingest import Invalid


def inspect_graph(report, sources):
    graph = nx.DiGraph()
    graph.add_nodes_from(sources)
    graph.add_edges_from((e["source"], e["target"]) for e in report["edges"])
    # Running a breadth-first traversal per module is bounded by the ingestion limit.
    reverse = graph.reverse(copy=False)
    reach = {p: len(nx.descendants(reverse, p)) for p in sorted(graph)}
    groups = sorted(
        (sorted(group) for group in nx.weakly_connected_components(graph)),
        key=lambda g: (-len(g), g[0]),
    )
    copies = defaultdict(list)
    for path, text in sources.items():
        normalized = text.replace("\r\n", "\n").strip()
        if len(normalized) >= 80:
            copies[normalized].append(path)
    return dict(
        reach=reach,
        components=groups,
        duplicateGroups=[sorted(paths) for paths in copies.values() if len(paths) > 1],
        entries=sorted(
            p for p in graph if not graph.in_degree(p) and graph.out_degree(p)
        ),
        isolated=sorted(nx.isolates(graph)),
    )


def checks(report, max_complexity=12, allowed_cycles=0, allowed_missing=0):
    return [
        dict(
            name="Files with parse errors",
            value=sum(n["syntaxError"] for n in report["nodes"]),
            limit=0,
        ),
        dict(name="Circular groups", value=len(report["cycles"]), limit=allowed_cycles),
        dict(
            name="Unresolved imports",
            value=len(report["unresolved"]),
            limit=allowed_missing,
        ),
        dict(
            name="Maximum complexity",
            value=max((n["complexity"] for n in report["nodes"]), default=0),
            limit=max_complexity,
        ),
    ]


def edited(old, changes):
    sources = dict(old["sources"])
    if not changes or len(changes) > 600:
        raise Invalid("Choose at least one existing file.")
    for path, source in changes.items():
        if path not in sources or "\0" in source or len(source.encode()) > 262144:
            raise Invalid("Invalid path or source over 256 KiB.")
        sources[path] = source
    if sum(len(s.encode()) for s in sources.values()) > 6 * 1024**2:
        raise Invalid("Source limit exceeded.")
    return sources
