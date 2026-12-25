# CODEVERSE — See Beyond the Code.

Explore a JavaScript, TypeScript, Python, Java or C++ repository as a 3D dependency graph. Pick a module, trace its consumers, inspect the source, and save an edited snapshot to compare the analysis. This project includes a real parser, account storage and a self-contained sample for a classroom demo.

## Version 5.1 · Sign-in and Gmail

**Windows users with Docker Desktop** can run `Setup-Gmail.cmd` from this folder. Read [Gmail setup and troubleshooting](docs/GMAIL.md) first. Copy your existing `.env` across when upgrading so the original database password and app secret stay in place. For local-only testing use the standard Docker instructions below.

The account buttons stay in place while the lighting moves. Login, registration, password recovery and verification reuse the same renderer. Pending requests show progress, email delivery failures surface in the form and verification can resume after a page refresh.

## Version 5 · Interactive 3D

Open the HTML preview in a desktop browser. Drag the ringed planet on the login screen, tap to send out a pulse, then switch between **Violet orbit**, **Flux knot** and **Solar drift**. Choose **Back to home** to try the interactive scroll sequence or **Try the impact simulator** to see changes propagate through the sample.

See [3D controls and demo notes](docs/V5.md) for the keyboard shortcuts, accessibility options, graph semantics and graphics test. For real sign-in and repository imports, follow the setup steps below.

## Insights and accounts

Try the [90-second walkthrough](docs/V4.md) for the **Insights** views and email sign-in. In the offline preview choose **Enter demo** to open the sample, or **Back to home** for the scroll animation. Real accounts use the full app.

- Explore file hotspots in a treemap, open folder-level import evidence and export an SVG.
- Remove imports in a temporary graph to see whether a cycle breaks. Download the scenario as JSON.
- Trace shortest paths from likely tests, filter unreachable modules and inspect commit activity.
- Sign in with a password or a one-time email code and revoke sessions on other devices.

Read [Accounts and integrations](docs/V3.md) for the key-free rehearsal, mail setup, redirect URLs, webhook configuration, model data sharing and operational limits.

| Where | What you can do |
| --- | --- |
| Account | Sign up with an emailed code, recover access or connect Google, Microsoft and GitHub |
| Repository picker | Import public and authorized private GitHub sources at a branch, tag or SHA. Open invitations and edit activity mail preferences |
| Live | Invite and revoke teammates, follow a selection, see presence and chat |
| History | Reconstruct and play past code and architecture, page through the chosen history and configure signed GitHub notifications |
| AI Studio | Generate an onboarding tutorial, review a PR, estimate technical debt or review a syntax-checked fix as a new snapshot |
| Ask | Dictate a question, inspect supporting source and hear an answer in supported browsers |
| VS Code | Install the VSIX from the extension folder, load an exported JSON report and jump to affected source lines |

Start with the [four-minute placement walkthrough](docs/PLACEMENT.md). The examples directory contains two ZIP files for demonstrating a regression. The six scroll chapters are Overview, Map, Impact, Trace, Compare and Start. The account screens feature an interactive ringed planet, a procedural 3D trefoil and a solar scene. Offline preview fields are read-only and do not collect credentials.

Select **Review** in any workspace for the static analysis tools.

| Tool | What to try |
| --- | --- |
| Changes | Pick several files, inspect shared dependents and follow the source-line evidence. Narrow results to likely test files |
| Trace | Find one shortest directed import path between two modules, then reverse the query |
| Compare | Select another owned snapshot or the sample baseline. Review line diffs, changes in complexity, added or removed edges and changed circular groups. Download the delta as JSON |
| Quality | Review transitive reach, disconnected components, exact duplicate groups, potential entry points and quality checks |
| Rules | Select two directories and export the direct imports crossing the proposed boundary |
| Search | Search saved source or definitions, with an optional case filter. Ctrl+Shift+F or Cmd+Shift+F opens search |
| Report .md | Download a Markdown review with the selected changes, default quality thresholds and file metrics |

The Python CLI supports repeatable ZIP checks with exit codes. In api, run `python -m app.check ../examples/Storefront-Before.zip` for a passing example. Run `python benchmark.py` for a local evaluation. In web, Node 24 can run the graph, search and insights tests using `node --test tests/*.test.mjs`.

## Start with Docker

Install Docker Desktop with the Compose plugin, or Docker Engine with Compose on Linux. Extract the source ZIP and open a terminal inside the folder containing `compose.yaml`. On Windows, use PowerShell.

1. Copy the environment template with `Copy-Item .env.example .env` on Windows or `cp .env.example .env` on macOS and Linux.
2. Edit `.env` and replace `POSTGRES_PASSWORD` with a long random value using letters, numbers, hyphens or underscores. Set it **before the first start**. The database volume retains the initial credentials.
3. Generate a persistent APP_SECRET as shown in the template. Optionally add a Gemini API key and a model ID enabled for your Google project. Leave the key blank for local results only.
4. Start the stack.

```sh
docker compose up --build -d
docker compose ps
docker compose logs -f web api
```

Open [Codeverse](http://localhost:3000) and click **Explore demo**. To test the full stack, create an account with a name, email and a password of at least ten characters. Open [the development inbox](http://127.0.0.1:8025) to read the code. Enter it in the same browser tab. The default SMTP catcher keeps mail local. Choose **GitHub** or **Upload ZIP**. Remove sensitive material before importing.

Stop with `docker compose down`. This keeps the database volume. See [deployment](docs/DEPLOYMENT.md) before exposing a server to other users.

## A two-minute demo

1. Scroll through the opening scene. The accretion disk gives way to a constellation and impact wave. The landing illustration is procedural. The workspace positions and links come from the analyzer.
2. Open **Explore demo**. The included storefront contains 12 source files, 22 resolved edges and one circular group. Drag to orbit, wheel to zoom, click a node to select, and use the crosshair to focus. The explorer gives keyboard access to the same files. Narrow screens use the panel buttons on either side of the graph controls.
3. Select `core/types.ts` and click **Simulate**. Five direct importers and three indirect consumers are reachable. The longest shortest path is three hops. Type-only imports count, so this is a review list, not a prediction of runtime failures.
4. Under **Health**, inspect the cycle between `core/events.ts` and `services/audit.ts`. Open the import line in Monaco. **2D** shows directed file imports. **Architecture** aggregates imports between directories.
5. In **Ask**, try “Which file is most complex?” and click a source excerpt. With an account, a configured key and **Use Gemini** checked, the question, static facts and up to five excerpts go to Google. Generated explanations appear separately from the measured facts. Treat model text and citations as unverified.
6. Open **History → Open time machine** and press Play. The sample reconstructs 12 additive commits recorded from the included source. GitHub imports start with 40 commits or fewer. Load older pages to explore earlier revisions. ZIPs and edited drafts have no Git history.
7. Log in, open a file, change an import, and click **Save & analyze**. This creates a new snapshot for all changed files in the current editor session, up to a 1 MB JSON request. It never writes to GitHub. Unsaved edits stay in the current browser view. Export the JSON report or the Mermaid architecture diagram from **Export**. The report excludes source bodies but includes paths, symbols and history. Review it before sharing.

Use Ctrl+K or Cmd+K for commands and file search. Escape closes dialogs. The optional audio is synthesized locally. The app honors reduced-motion preferences and falls back to a 2D graph when WebGL 2 is unavailable.

## Local development without Docker

Use Node.js 24, npm, and Python 3.12. The local API defaults to a SQLite file in its working directory. Compose uses PostgreSQL. In the first terminal, run the commands below from the project root.

```sh
cd api
python -m venv .venv
```

Activate with `.venv\Scripts\Activate.ps1` on Windows PowerShell or `source .venv/bin/activate` on macOS or Linux. If needed use `py -3.12` or `python3.12` to create the environment. Then run the following.

```sh
python -m pip install -r requirements-dev.txt
python -m uvicorn app.main:app --reload --port 8000 --env-file ../.env
```

Create the root `.env` from the example first. Use SMTP_HOST=127.0.0.1 with an SMTP catcher on port 1025, or configure a real SMTP server. The bundled default name mailpit is a Compose service hostname. Without SMTP you can still use the storefront demo. In another terminal, from the project root, run the following.

```sh
cd web
npm ci
npm run dev
```

Open [localhost on port 3000](http://localhost:3000). The Next.js proxy forwards `/api/*` to the API. The postinstall step copies Monaco's assets from the installed package into `public/vs`. Run `node copy-editor.mjs` if npm lifecycle scripts are disabled.

## Verification

- In `api` with the Python environment active, run `python -m pytest -q`. The suite uses a throwaway SQLite database and controlled HTTP responses. It never sends an actual Gemini request.
- From the root with Node 24, run `node --test web/tests/*.test.mjs tests/extension.test.cjs` for motion, graph, review and extension tests.
- In `web`, run `npm run typecheck` and `npm run build`. Production uses Next's standalone server. The Dockerfile copies its static assets and the local editor.
- For the end-to-end test, start a **disposable Mailpit** stack with the local SMTP defaults. Run `python tests/test_setup.py` to check the configuration helper separately. From the root, run `python -m pip install playwright`, `python -m playwright install chromium`, then `python tests/buttons.py` and `python tests/browser.py`. The test creates an account and two snapshots. It disables WebGL to cover the 2D fallback, exercises Monaco and checks the exported JSON. The CI workflow runs the same checks in containers.
- To regenerate the optional offline HTML preview, run `node preview/build.mjs` in `web` after installing dependencies. It embeds the precomputed sample and its impact distances, a source reader and the landing animation. The sign-in screen is a visual demonstration. Real accounts, repository ingestion, cloud AI and live saving require the full stack. Regenerate the bundled sample data after changing the fixture from `api` using `PYTHONPATH=. python ../web/preview/export.py > ../web/preview/sample.json` in a POSIX shell.

## Source map

| Path | Responsibility |
| --- | --- |
| `web/app` | Next App Router, hash navigation, Tailwind and visual system |
| `web/components/Cosmos.tsx`, `Landing.tsx` | GLSL disk, particle field, GSAP entrance, scroll camera and audio |
| `web/components/Access.tsx`, `Common.tsx` | Registration, login, scanning sequence and imports |
| `web/components/Workspace.tsx`, `Panels.tsx` | Explorer, simulation, timeline, health, assistant and palette |
| `web/components/Graph.tsx`, `Source.tsx` | React Three Fiber, React Flow, Monaco and keyboard-accessible alternatives |
| `web/lib/api.ts` | Shared client types, request helper, directory graph and exports |
| `web/components/space/`, `OrbitScene.tsx`, `web/lib/story.ts` | Account scenes, atmospheric rendering and scroll chapter coordinates |
| `web/components/Depth.ts`, `StarFlight.tsx`, `web/app/motion.css` | Pointer lighting, control depth and scan starfield |
| `web/components/Sessions.tsx`, `api/app/accounts.py` | Passwordless sign-in and active device management |
| `web/components/Insights.tsx`, `web/lib/insights.ts` | Static graph experiments, test evidence, matrix SVG and report export |
| `web/components/Review.tsx`, `web/lib/review.ts` | Multi-file BFS, comparisons, source search, reports and architecture rules |
| `api/app/quality.py`, `api/app/check.py`, `api/benchmark.py` | Quality signals, CLI and evaluation |
| `examples`, `web/tests` | Reproducible ZIP fixtures and browser-side algorithm checks |
| `web/preview` | Optional offline sample builder |
| `api/app/main.py`, `db.py` | FastAPI endpoints, sessions and snapshot persistence |
| `api/app/ingest.py`, `remote.py`, `hooks.py` | In-memory ZIP reader, bounded GitHub downloads and signed events |
| `api/app/accounts.py`, `mail.py`, `team.py` | OTP, OAuth, email alerts and collaboration |
| `api/app/intelligence.py`, `languages.py` | AI workflows and additional Tree-sitter grammars |
| `web/components/Studio.tsx`, `Live.tsx`, `Evolution.tsx` | Generated proposals, collaboration, voice, history and webhooks |
| `extension` | VS Code extension source, usage notes and installable VSIX |
| `api/app/analysis.py`, `assistant.py` | Tree-sitter AST traversal, NetworkX and grounded source retrieval |
| `api/sample`, `api/history.json` | First-party TypeScript demo and commit metadata |
| `api/tests`, `tests` | Parser, graph, ingestion, endpoint, provider and browser checks |
| `docs`, `.github/workflows` | Design notes, deployment guide and CI |
| `compose.yaml`, `.env.example`, service Dockerfiles | Runtime configuration and packaging |

## Scope and limitations

The JS and TypeScript analyzer supports UTF-8 JS, JSX, TS, TSX, MJS, CJS, MTS and CTS. It resolves literal imports, re-exports, literal dynamic imports and common `require` calls. It tries relative paths, index files, JS-to-TS extension substitution and a conventional `@/` alias. It does not evaluate configuration, conditional exports, computed paths or the complete TypeScript compiler resolution rules. Check unresolved imports and syntax warnings before using a report.

Python resolves explicit imports and common relative, root and src layouts. Java resolves explicit imports using packages and file names, including static and wildcard cases. C++ resolves literal includes using common include roots and unique path suffixes. Dynamic imports, implicit same-package usage, custom classpaths, compiler flags and macros can yield missing or extra edges. These are file-level analyses.

GitHub archives are read over HTTPS. Private access is opt-in. The client follows only a validated archive redirect to codeload.github.com and omits the authorization header on that hop. No repository checkout, writeback, dependency installation or test execution occurs on uploaded source.

The supported workload is intentionally bounded to 600 readable source files, 6 MiB of source, 256 KiB per source, 15 MiB per ZIP, 100 MiB declared expansion, 10,000 archive entries, 12,000 graph references and 15 snapshots per account. Generated artifacts and vendor folders are filtered. Imports are synchronous. Large organizations need separate job workers and stronger tenant quotas.

See [architecture and algorithms](docs/ARCHITECTURE.md) for the data model, complexity definitions and API. See [deployment and security](docs/DEPLOYMENT.md) for server setup, checks and remaining public-launch work.
"# codeverse-ai" 
