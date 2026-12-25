# Architecture and analysis methods

The application has a Next.js web process, a Python analysis API and a database. Development also uses a loopback-only SMTP inbox. The frontend uses same-origin API requests and serves fonts and the Monaco worker locally.

```mermaid
flowchart TD
  UI["Next.js workspace"] --> API["FastAPI"]
  API --> Auth["Session and ownership check"]
  Auth --> DB[(PostgreSQL)]
  Auth --> Mail["SMTP"]
  Auth --> OAuth["Provider profiles"]
  Auth --> Zip["ZIP reader"]
  Auth --> Git["GitHub commit list"]
  Git --> Snapshot["Archive at commit SHA"]
  Snapshot --> Zip
  Zip --> AST["Tree-sitter AST"]
  AST --> Graph["NetworkX module graph"]
  Graph --> DB
  DB --> Retrieve["Ranked source windows"]
  Retrieve --> Facts["Analysis and line references"]
  Retrieve -->|Opt in| Gemini["Gemini"]
  Facts --> UI
  Gemini -->|Generated text| UI
```

## What the graph proves

A node represents one readable file. A directed edge from A to B means A explicitly references B through a supported resolved import, export, include or literal module call. Repeated references between the same pair collapse into a single edge with the first source line. The parser never loads a repository's configuration or invokes its tools. Syntax errors are flagged and partial trees may still yield edges.

The Python implementation uses an iterative tree walk. Each supported literal is matched against normalized project paths with a bounded set of extension and directory candidates. Unresolved relative imports are reported. Bare package specifiers are listed separately. Aliases other than the conventional `@/` form remain external. A shadowed function named `require` can create a false positive.

The complexity displayed for a file starts at one. It increments for each if, conditional expression, loop, catch, switch case and logical operator (AND, OR and nullish coalescing). It is a path-count heuristic aggregated at file level. It does not measure coverage or assign a probability of failure. Definitions are capped at 100 per file for the inspector.

NetworkX computes strongly connected components. Every multi-file component and every self-loop becomes a circular group. The group membership does not imply an edge between every pair. Condensing components creates an acyclic graph that sets the file tiers in the 2D layout. The 3D view uses a seeded spring layout below 480 files and seeded positions for larger graphs. The latter bounds layout cost. In both views the stored edges determine connectivity. Directory aggregation counts inter-folder edges and removes internal edges. Mermaid exports contain generated IDs and sanitized labels.

## Butterfly Effect

Reverse all edges. Run breadth-first search from the changed path and record the first distance to each reachable vertex. Distance zero is the selected file, one is a direct importer, and larger values indicate indirect importers. Each file contributes once even with cycles or several paths. The overlay represents possible propagation along static links. Type-only imports and re-exports count. Dynamic runtime behavior can disagree.

For V files and E edges, cycle grouping and impact traversal each take O(V + E) time and up to O(V + E) graph storage. AST costs depend on source length and error recovery. The iterative spring layout can take O(iterations × V²) time. No all-path enumeration is needed.

See [the Insights guide](V4.md) for treemap ranking, test-path search and cycle experiments.

## Review algorithms

The Changes view seeds the reversed graph with every selected path before visiting any edges. It stores one parent edge on first discovery to recover shortest paths. Trace walks forward instead. A candidate test is a matching file under a test directory or carrying a test or spec suffix. This is a naming heuristic. No uploaded project code runs.

The comparison view indexes source bodies by exact path, compares edge sets using source and target pairs, and treats a changed circular component membership as a new group. Renames appear as a deletion and an addition. A file-by-file line diff is bounded to 1,200 edits and a 130 ms diff budget. The screen lists up to 100 changed links. JSON exports include the complete lists. Comparing unrelated repositories is possible, so choose baselines deliberately.

Reach counts are computed on demand as unique descendants in the reversed graph, with worst-case O(V × (V + E)) time over all V source files. The small repository cap bounds this work. The Quality slider is a temporary exploration tool. Markdown reports use the default thresholds and the current Changes selection. The Rules tab evaluates the chosen folder pair for the open snapshot only. The CLI handles numeric thresholds and parse errors. Text search returns up to 200 matching lines and symbol search uses the saved definitions.

## Persistence and assistant

Users store unique normalized email addresses and Argon2 password hashes. Sessions store a SHA-256 digest of a random opaque cookie, owner ID and expiry. Projects store ID, owner ID, name, creation time and a JSON value containing files, report and history. Reads check ownership or membership. Only the owner may delete a snapshot. A save validates the full batch, replaces each edited file in a new project and recomputes dependencies once. The public sample and comparison baseline are built-in snapshots. The membership, presence and message tables are scoped to the snapshot. Identity links and verification challenges live in separate tables. See [the integration guide](V3.md) for data-sharing rules.

Source retrieval ranks paths, definitions and source text by query terms with a small selected-file and in-degree bonus. Cycle and complexity queries use the corresponding metrics. Up to five windows of at most 16 lines and 1,500 characters each provide file and line anchors. A local response always works without a provider. A generated response requires a session, explicit opt-in and the server key. Model output renders as text. A real source window confirms that the lines exist, not that the explanation is correct.

## API contract

All routes below are under `/api`. Send `X-Codeverse: 1` with every mutation. POST bodies use JSON except for raw ZIP bytes. The client includes cookies on same-origin requests. Signed inbound webhooks use the provider signature instead of the custom client header.

| Method | Path | Request or result |
| --- | --- | --- |
| GET | /health | Database connectivity |
| GET | /session | Email, availability of AI and owned snapshot summaries |
| GET | /auth/pending | Purpose and remaining validity of the current browser challenge. No email address or OTP is returned |
| POST | /auth/login | Email and password. Sets a seven-day HttpOnly cookie |
| POST | /auth/code | Email to request a passwordless challenge for an existing account |
| GET | /sessions | Own active sessions with scoped IDs, device labels, start and expiry |
| DELETE | /sessions/{key} | Sign out another session or use others for all other sessions |
| POST | /auth/register | Name, email and password. Starts a browser-bound challenge |
| POST | /auth/forgot or /auth/resend | Email to request a reset or empty object to resend the active challenge |
| POST | /auth/verify/{purpose} | Six-digit code as a string. Purpose is register, link, signin or reset. Reset also requires password |
| GET | /oauth/{provider}/start and /oauth/{provider}/callback | Browser redirects. Add private=true on GitHub start for a separate session grant |
| POST | /preferences | Boolean activity to opt in or out of email updates |
| DELETE | /github/access | Remove the current repository grant |
| POST | /logout | Revokes the current cookie |
| POST | /github | url string, optional ref and private flag |
| POST | /upload?name=project.zip | Raw application/zip body |
| GET | /projects/{id} | Snapshot including source and analysis. Use demo for the sample |
| DELETE | /projects/{id} | Deletes one owned snapshot and its source |
| POST | /projects/{id}/impact | Path string. Returns shortest distances and totals |
| POST | /projects/{id}/edit | Path and source strings. Returns a new snapshot |
| POST | /projects/{id}/edits | Object named changes mapping existing paths to replacement text. All edits succeed or none are saved |
| GET | /projects/{id}/quality | Transitive reach, duplicate groups, connected components, entries, isolates and default quality checks |
| GET | /projects/{id}/history?page=2 | Older commit metadata, oldest first within each page |
| GET | /projects/{id}/frame/{sha} | Historical sources, report and skipped count |
| POST | /projects/{id}/generate | kind is guide, debt, fix or pr. Optional path, issue and PR number |
| POST | /projects/{id}/members | Email of a registered teammate. Add remove=true to revoke |
| POST | /projects/{id}/live | path, mode and optional message. Returns participants and chat |
| GET or POST | /projects/{id}/hook | Read status and events, or create a one-time secret. Add disable=true on POST to invalidate |
| POST | /hooks/{id} | Raw JSON, GitHub event, delivery and SHA-256 signature headers |
| POST | /projects/{id}/ask | Path, query and generate boolean. Returns facts, excerpts and optional explanation |

The local API exposes generated endpoint documentation at [FastAPI docs](http://127.0.0.1:8000/docs) when started outside Compose. Include the custom header in API clients. Common failure codes include 401 for expired sessions, 403 for the missing mutation header, 404 for unknown or unowned snapshots, 413 for excessive request bodies, 422 for invalid projects, 429 for local throttling and 503 for busy processing slots or missing AI configuration.

## Suggested IOMP evaluation

Build a manually labeled set of small repositories. Include TSX, barrel re-exports, type-only imports, a dynamic expression, a self-loop and a disconnected module. Calculate edge precision as correct resolved edges divided by reported edges. Calculate recall as correct resolved edges divided by expected edges. Compare direct, indirect and unaffected sets manually. Record parsing time separately from layout time. Report missed aliases and dynamic calls alongside successes. Keep measurements separate from AI explanations.
