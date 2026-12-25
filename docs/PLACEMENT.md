# Placement demo · From a code change to a review plan

## The question to lead with

“If I change one shared type in this repository, which other files should I review, and how can I verify the answer?”

Start with the graph. The live analysis is reproducible without a hosted model. Save Gemini for the end, if enabled, so the audience can see which claims came from the code and which were generated.

## Four-minute presentation

| Time | Show | Explain |
| --- | --- | --- |
| 0:00–0:30 | Scroll through Map, Impact and Trace. On Trace choose **Trace a path**. | The animated landing visuals illustrate concepts. The workspace derives its edges from source. |
| 0:30–1:00 | Inspect the path from ui/cart.tsx to store/orders.ts. Open the second step. | The UI imports the route module on line 2. That module re-exports the order lookup on line 2. A breadth-first search gives one shortest import path including both lines. |
| 1:00–1:40 | Open **Review → Changes**. Clear all and select core/types.ts, then add core/events.ts. | With only types.ts, five direct and three indirect consumers are reachable. Adding events.ts gives seven direct and two indirect consumers. The algorithm counts a consumer once and excludes selected files from the totals. |
| 1:40–2:20 | Expand an affected file, then open **Review → Compare**. Select the sample design baseline. | The prepared variant shows where a cycle appeared. A new import from the audit service back into the events module closes the loop. The baseline is a demonstration variant, not a reconstructed historical commit. |
| 2:20–3:00 | Go to **Rules** and test ui → services. Then open **Quality**. | A direct import of pricing bypasses the preferred API layer in this example. The boundary is an engineering decision. The tool reports evidence and leaves the policy to the reviewer. |
| 3:00–3:35 | Show **Review → Search → Symbols** and type publish. Use **Report .md** to download a summary. | Tree-sitter extracts definitions. Search links to source. The report records the selected change set, static checks and transitive reach without copying source bodies. |
| 3:35–4:00 | Show the two CLI checks below. | The same analysis can flag a regression in a build pipeline. Demonstrate a failing case and explain the exit status. |

## Reproduce an architecture regression

Two small, first-party ZIP fixtures are in the examples directory. They are safe to inspect as text. Both include two test files in addition to the storefront modules. Codeverse detects test candidates by path and static imports. It does not run tests from a repository.

From the api directory with dependencies installed, use the following commands.

```sh
python -m app.check ../examples/Storefront-Before.zip
python -m app.check ../examples/Storefront-After.zip
```

The first archive has 13 modules, 20 imports and zero cycles. The second has 14 modules, 24 imports and one circular group. The second check intentionally exits with status 1. Exit 0 means all configured checks passed. Exit 2 indicates bad input or an unreadable archive. Parse errors always fail. The defaults allow complexity up to 12, no cycles and no unresolved local references.

```sh
python -m app.check ../examples/Storefront-After.zip --allow-cycles 1 --max-complexity 10 --allow-missing 0 --json
```

The command reads a ZIP with the same ingestion limits as the API. Run the checker from a trusted Codeverse installation in CI. Treat the target repository only as ZIP data. Do not install dependencies or invoke scripts from the target project.

For the full-stack demo, create an account and upload Before, then After. Compare After against Before. In **Changes**, select core/types.ts and choose **Tests only**. Both test files should appear. Open Pricing and Validation in Monaco, change a comment in both, then select **Save & analyze**. The new draft includes both edits in one snapshot. Choose the previous After snapshot for the diff.

## Reproduce the benchmark

From api, run `python benchmark.py`. It constructs three synthetic TypeScript graphs and asserts equality between expected and extracted edge sets. The fixtures use literal relative imports with .js to .ts substitution. Runs include a warm-up and three timed trials per size. The sample results in [sample-benchmark.json](sample-benchmark.json) include software versions and median times from the build environment.

| Modules | Expected imports | Matched | Unexpected | Dependents of m0.ts |
| --- | ---: | ---: | ---: | ---: |
| 12 | 19 | 19 | 0 | 11 |
| 50 | 95 | 95 | 0 | 49 |
| 125 | 245 | 245 | 0 | 124 |

The synthetic fixtures check a narrow family of import patterns. Their results cannot establish real-world accuracy or production throughput. Timings include AST extraction and layout for the analysis stage. They exclude network, database and rendering. Shared-machine load can dominate short runs. Rerun locally, describe your hardware and include failures on manually labeled repositories in your evaluation.

## Interview questions

**Why reverse the edges?** For an edge A → B, A consumes B. Reversing discovers consumers of a changed dependency. Multi-source BFS starts with every selected file at distance zero. The first visit gives a shortest path. The traversal takes O(V + E) time and space with adjacency lists.

**How do you handle cycles?** Strongly connected components identify mutually reachable sets, including self-loops. A visited map prevents repeated processing. Collapsing these groups produces an acyclic structure suitable for layered graph layout.

**Why two snapshots?** If an import disappears, the current graph may no longer show consumers that used the deleted dependency. The comparison takes the union of consumers reached in the old and new graphs and lists surviving unchanged files for review.

**What can go wrong?** Type-only edges may overstate runtime impact. Computed imports, custom aliases and dependency injection can hide relationships. Complexity is a heuristic. A test suggestion means the file has a recognized name and a static path to a selected module. It does not establish coverage.

**What would you change at scale?** Move parsing to isolated workers, store file content by version, cache unchanged ASTs, index referenced symbols, and update graph components incrementally. Compare incremental results with full reanalysis to catch invalidation errors.

## Résumé draft

Use this only after you can explain and demonstrate the implementation. Adapt it to reflect your actual contribution.

> Built a TypeScript and FastAPI code intelligence application with interactive 3D dependency graphs. Used Tree-sitter and NetworkX to detect cycles, trace import paths and estimate multi-file change impact. Implemented version comparison, architecture checks and a CI command for JavaScript and TypeScript snapshots.

Keep the demo local if the network is unreliable. The offline preview includes the six scenes, read-only account screen, reference sample, review tools and source reader. Real sign-in, ZIP import, editing and optional Gemini require the full application.


## Optional placement demonstration

Before the interview, create two accounts in separate browser profiles with the local inbox. Share a saved snapshot in **Live**, follow a teammate, select a different file and revoke access. Explain the membership check and two-second polling interval. Next, use **History → Open time machine** on the storefront and show how adding a file changes the folder graph. In **AI Studio**, separate the measured import and cycle counts from generated guidance. If you have authorized a model, request a small fix and review its diff. Explain why parsing alone cannot establish semantic correctness. End with the exported report in VS Code and jump to a dependent file.

See [Accounts and integrations](V3.md) for setup. Use only non-sensitive fixtures for the presentation.
