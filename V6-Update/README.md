# CODEVERSE · V6 workspace upgrade

This is a local source update for the extracted Codeverse-V5.1-Gmail.zip. It includes new and changed files only. It requires the rest of the existing V5.1 project.

## Update on Windows

1. Save your edits and stop local development watchers. Leave your existing project in place. Keep Docker Desktop running if you use Compose.
2. Extract the ZIP. Move the single folder named V6-Update into the existing folder containing compose.yaml, api, web, tests and your configured .env. For example, the script should be at C:\Projects\codeverse\V6-Update\Apply-V6.cmd. Do not copy the contents of payload manually.
3. Double-click Check-V6.cmd to see the plan. Double-click Apply-V6.cmd to apply it. The Windows launchers use the Python 3 launcher if available, otherwise Docker with the Python 3.12 slim image. Docker may need to download this image once. The update runs offline. Alternatively, use the Python commands below with Python 3.9 or newer.
4. If the update succeeds, open a terminal in the existing folder containing compose.yaml and run this command.

       docker compose up -d --build --wait web

5. Open http://localhost:3000/#login or your configured origin. Use the same hostname and port you used before. If already signed in, open /#desk. Use Ctrl+Shift+R once if the browser shows a stale screen. Do not run the Gmail setup again, copy .env.example over .env, delete volumes, change the Compose project name or change APP_SECRET.

## Other systems and manual local development

From the project root on Windows use python or py -3. On macOS or Linux use python3.

    python -I V6-Update/apply.py --check
    python -I V6-Update/apply.py

For Docker use the same rebuild command as above. If you already run the two servers directly, install the added dependencies in the existing backend virtual environment with python -m pip install -r api/requirements.txt. Restart your normal API and web commands using the existing environment. No new Node packages are needed. Existing SMTP, OAuth and Gemini configuration is reused. The UI may still show the original package release number in build logs.

## Protection, conflicts and undo

The updater compares only the source paths listed in apply.py. It accepts Windows line endings. It never opens .env, .env.local, other credential files, databases or volumes. It writes the previous versions of changed source files in V6-Update/originals and records which files it added. Keep this folder private and outside your commits. You can move it out after updating. Keep it intact if you want to undo later. A separate database backup is advisable for important deployments. The source backup does not contain the database.

If a file differs from both releases, the updater lists it and stops before applying any changes. Make sure the right project root was selected. Keep local edits. The included changes.diff is a unified diff against stock V5.1 for manual comparison. To get help here, share the conflicting paths and only the necessary redacted source snippets, never keys, email codes, configuration or database contents. Do not force a replacement. If the updater lists zero changes, the source is current.

To undo, put the same V6-Update folder with its originals back in the root, run Undo-V6.cmd or python -I V6-Update/apply.py --undo and rebuild. Undo refuses to overwrite subsequent edits. The new tables remain in the database. V5.1 cannot enforce V6 authenticator checks. Disable authenticator enrollment for all accounts before reverting and never expose an older build on a server that relies on those checks.

## What's inside

- Sign in to open the developer dashboard. Profile opens it again from Imports or the graph. The onboarding prompt is optional. Save personal, academic, career and external profile fields using Edit profile. The tabs share one draft until you save or leave. Image cropping and PDF uploads save immediately. Keep sensitive information to a minimum.
- Private by default. Public portfolio has per-field visibility and a QR code. To show a project, give it a display title, opt into showcase in the library, then enable Projects on the public profile. Sharing exposes the chosen title, description, language counts and file count. Review every field, link and resume carefully before publishing. A localhost QR only works on that computer. A deployed instance needs APP_ORIGIN matching its public URL.
- My repositories organizes owned snapshots with collections, search, tags, notes, pins, favorites, bulk actions and archive. The existing Import page handles GitHub, ZIP, shared work and deletion. A maximum of 15 owned snapshots still applies, including archived items. Reimport older snapshots to capture new npm manifest data.
- Multiverse maps snapshots to interactive planets. Use the list if WebGL is unavailable. Compare pairs, shared packages, exact file matches, structural fingerprints and repeated code. Health is a static heuristic. Package versions come from supported manifests. Checking latest versions contacts the npm registry with up to 15 package names. This is not a vulnerability scanner. Analytics shows imported history across authors. Achievements count recorded milestones.
- Open repository details for a presentation, Markdown README with a Mermaid diagram, print/PDF, and a review plan. Verify generated material before sharing. Imported code is never run.
- Interview lab supports source-based practice, timed or untimed rounds, browser read-aloud, history and JSON export. Local feedback is a wording checklist. Optional Gemini sends a code excerpt, metadata and your answer to the configured model. The results are labeled. Use only with permission to share that source.
- Account security includes session management, verified email change, password updates, optional TOTP, one-time recovery codes, account export and deletion. Keep APP_SECRET stable and private. Store recovery codes offline. Exports include private data and code.
- Notifications include activity, security and award events. Weekly digests are opt-in and depend on activity email settings and a running API. Optional public GitHub rescans also require a working V5 webhook setup and a signed push. External services require their own working credentials and network access.

## Verification

Sign in, save a username, refresh and check persistence. Import a small test ZIP, pin it, open its graph and start one practice round. Verify that the public link stays unavailable until you publish. Check the original README for local development and deployment instructions. Run automated browser tests only against a disposable test stack with local SMTP. Never point registration tests at your real Gmail account.
