"""Static module graph. Edge A → B means that A imports B."""

import posixpath

import networkx as nx
import tree_sitter_javascript as js
import tree_sitter_typescript as ts
from tree_sitter import Language, Parser

from . import languages
from .ingest import JS_EXTENSIONS as EXTENSIONS
from .ingest import Invalid

LANGS = {
    "js": Language(js.language()),
    "ts": Language(ts.language_typescript()),
    "tsx": Language(ts.language_tsx()),
}
BRANCHES = {
    "if_statement",
    "for_statement",
    "for_in_statement",
    "while_statement",
    "do_statement",
    "catch_clause",
    "switch_case",
    "ternary_expression",
    "&&",
    "||",
    "??",
}
SYMBOLS = {
    "function_declaration",
    "class_declaration",
    "interface_declaration",
    "type_alias_declaration",
    "variable_declarator",
    "method_definition",
    "enum_declaration",
}


def parse(path, source):
    lang = (
        "tsx"
        if path.endswith(".tsx")
        else "ts"
        if path.endswith(("ts", ".cts", ".mts"))
        else "js"
    )
    tree = Parser(LANGS[lang]).parse(source.encode())
    pending = [tree.root_node]
    refs = []
    symbols = []
    complexity = 1
    while pending:
        node = pending.pop()
        pending.extend(reversed(node.children))
        complexity += int(node.type in BRANCHES)
        if node.type in SYMBOLS and len(symbols) < 100:
            name = node.child_by_field_name("name")
            if name and name.end_byte - name.start_byte < 120:
                symbols.append(
                    {"name": name.text.decode(), "line": name.start_point.row + 1}
                )
        arg = None
        if node.type in (
            "import_statement",
            "export_statement",
            "import_require_clause",
        ):
            arg = node.child_by_field_name("source")
        elif node.type == "call_expression":
            fn = node.child_by_field_name("function")
            args = node.child_by_field_name("arguments")
            if (
                fn
                and fn.end_byte - fn.start_byte <= 7
                and fn.text in (b"import", b"require")
                and args
                and args.named_children
            ):
                arg = args.named_children[0]
        if arg and arg.type == "string" and arg.end_byte - arg.start_byte < 400:
            refs.append((arg.text.decode()[1:-1], arg.start_point.row + 1))
    return dict(
        id=path,
        lang=lang,
        lines=len(source.splitlines()),
        complexity=complexity,
        syntaxError=tree.root_node.has_error,
        symbols=symbols,
    ), refs


def resolve(path, spec, sources):
    if spec.startswith("."):
        base = posixpath.normpath(posixpath.join(posixpath.dirname(path), spec))
    elif spec.startswith("@/"):
        base = (
            "src/" + spec[2:]
            if any(k.startswith("src/") for k in sources)
            else spec[2:]
        )
    else:
        return None
    variants = [base]
    if base.endswith((".js", ".mjs", ".cjs", ".jsx")):
        root, ext = posixpath.splitext(base)
        variants.extend(
            [
                root + e
                for e in (
                    [".mts"]
                    if ext == ".mjs"
                    else [".cts"]
                    if ext == ".cjs"
                    else [".ts", ".tsx"]
                )
            ]
        )
    variants.extend(base + e for e in EXTENSIONS)
    variants.extend(base + "/index" + e for e in EXTENSIONS)
    return next((v for v in variants if v in sources), None)


def analyze(sources):
    graph = nx.DiGraph()
    graph.add_nodes_from(sorted(sources))
    nodes = []
    unresolved = []
    packages = set()
    foreign = {
        k: languages.parse(k, v, BRANCHES, SYMBOLS)
        for k, v in sources.items()
        if languages.language(k)
    }
    java_classes = {
        ".".join(filter(None, [node["package"], posixpath.basename(k)[:-5]])): k
        for k, (node, _) in foreign.items()
        if k.endswith(".java")
    }
    for path in graph:
        if path in foreign:
            node, imports = foreign[path]
            refs = []
            for spec, line, hint in imports:
                targets = languages.resolve(path, spec, hint, sources, java_classes)
                if not targets:
                    if spec.startswith(".") or hint == '"':
                        unresolved.append(dict(source=path, spec=spec, line=line))
                    else:
                        packages.add(spec)
                for target in targets:
                    if not graph.has_edge(path, target):
                        graph.add_edge(path, target, line=line)
                    if graph.number_of_edges() > 12000:
                        raise Invalid("Too many module references.")
        else:
            node, refs = parse(path, sources[path])
        nodes.append(node)
        for spec, line in refs:
            target = resolve(path, spec, sources)
            if target:
                if not graph.has_edge(path, target):
                    graph.add_edge(path, target, line=line)
            elif spec.startswith((".", "@/")):
                unresolved.append(dict(source=path, spec=spec, line=line))
            else:
                packages.add(spec)
        if graph.size() + len(unresolved) + len(packages) > 12000:
            raise Invalid("Too many module references.")
    components = list(nx.strongly_connected_components(graph))
    cycles = [
        sorted(c)
        for c in components
        if len(c) > 1 or graph.has_edge(next(iter(c)), next(iter(c)))
    ]
    cyclic = {p for component in cycles for p in component}
    dag = nx.condensation(graph, components)
    tiers = {}
    for i, layer in enumerate(nx.topological_generations(dag)):
        for item in layer:
            for path in dag.nodes[item]["members"]:
                tiers[path] = i
    # Fixed seed for reproducible camera positions across reloads.
    pos = (
        nx.spring_layout(
            graph.to_undirected(),
            dim=3,
            seed=42,
            iterations=45,
            scale=5,
            method="force",
        )
        if len(graph) < 480
        else nx.random_layout(graph, dim=3, seed=42)
    )
    for n in nodes:
        p = n["id"]
        xyz = pos[p] if len(graph) < 480 else (pos[p] - 0.5) * 9
        n.update(
            incoming=graph.in_degree(p),
            outgoing=graph.out_degree(p),
            cycle=p in cyclic,
            tier=tiers[p],
            group=posixpath.dirname(p) or "(root)",
            xyz=[round(float(x), 3) for x in xyz],
        )
    return dict(
        nodes=nodes,
        edges=[
            dict(source=a, target=b, line=d["line"])
            for a, b, d in graph.edges(data=True)
        ],
        cycles=cycles,
        packages=sorted(packages),
        unresolved=unresolved,
    )


def impact(report, path):
    graph = nx.DiGraph()
    graph.add_nodes_from(n["id"] for n in report["nodes"])
    graph.add_edges_from((e["target"], e["source"]) for e in report["edges"])
    if path not in graph:
        raise Invalid("Unknown module.")
    distances = nx.single_source_shortest_path_length(graph, path)
    return dict(
        distance=distances,
        direct=sum(v == 1 for v in distances.values()),
        indirect=sum(v > 1 for v in distances.values()),
        depth=max(distances.values()),
    )
