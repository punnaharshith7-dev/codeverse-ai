"""Local reproducible evaluation. Only synthetic modules are generated, never executed."""

import json
import platform
import statistics
import time
from importlib.metadata import version
from app.analysis import analyze, impact


def fixture(size):
    sources, expected = {}, set()
    for i in range(size):
        path = f"src/m{i}.ts"
        deps = {i - 1, i - 4} if i >= 4 else ({i - 1} if i else set())
        imports = []
        for j in sorted(deps):
            expected.add((path, f"src/m{j}.ts"))
            imports.append(f"import {{f{j}}} from './m{j}.js'")
        body = " + ".join(f"f{j}()" for j in sorted(deps)) or "0"
        sources[path] = "\n".join(imports + [f"export const f{i} = () => {body}"])
    return sources, expected


def measure(size, repeats=3):
    sources, expected = fixture(size)
    analysis_times, impact_times = [], []
    for _ in range(repeats):
        start = time.perf_counter()
        result = analyze(sources)
        analysis_times.append((time.perf_counter() - start) * 1000)
        actual = {(e["source"], e["target"]) for e in result["edges"]}
        start = time.perf_counter()
        stats = impact(result, "src/m0.ts")
        impact_times.append((time.perf_counter() - start) * 1000)
        if actual != expected or len(stats["distance"]) != size:
            raise RuntimeError("Fixture mismatch")
    return dict(
        modules=size,
        expectedEdges=len(expected),
        matchedEdges=len(actual & expected),
        unexpectedEdges=len(actual - expected),
        dependents=len(stats["distance"]) - 1,
        medianAnalysisMs=round(statistics.median(analysis_times), 3),
        medianImpactMs=round(statistics.median(impact_times), 3),
    )


if __name__ == "__main__":
    analyze(fixture(3)[0])
    print(
        json.dumps(
            dict(
                python=platform.python_version(),
                networkx=version("networkx"),
                scenario="Synthetic TS chains with skip imports, 3 warm runs, in-process",
                samples=[measure(n) for n in [12, 50, 125]],
            ),
            indent=2,
        )
    )
