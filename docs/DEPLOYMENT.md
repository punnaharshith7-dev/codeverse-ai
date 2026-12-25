# Deployment and operations

## Single-host Docker deployment

Use a Linux VM with a container runtime, Docker Compose v2, a persistent disk, a hostname and an HTTPS reverse proxy. The development setup publishes Next.js and Mailpit on loopback. Keep the Mailpit service offline on production hosts. PostgreSQL and the API stay on the internal Compose network.

1. Copy the source directory to the VM, excluding local databases, credentials and dependency caches. Choose a stable project directory and back up any existing database before updates.
2. Copy `.env.example` to `.env`, restrict access to the deployment user, and set a unique URL-safe database password. Follow [the integration guide](V3.md) to set APP_ORIGIN, a persistent random APP_SECRET, SMTP, authorized OAuth callback URLs and the provider keys. Set `COOKIE_SECURE=true` for HTTPS. Leave it false only when testing over local HTTP.
3. Configure the optional Gemini key on the API service. Set a model ID your provider account can call via generateContent. Use a provider project with an explicit quota. Recreate the API after a secret change.
4. Run the commands below from the repository root.

```sh
docker compose config --quiet
docker compose up --build -d --wait web
docker compose ps
curl --fail http://127.0.0.1:3000/api/health
```

Use the selected PORT instead of 3000 if changed. The expected response is `{"ok":true}`. Allow outbound HTTPS to api.github.com and codeload.github.com for import, and generativelanguage.googleapis.com for opt-in explanations. The API does not accept arbitrary repository hosts.

5. Put the app behind TLS. Here is a minimal Caddy site block for a proxy installed on the host. Replace the domain and direct its DNS to the VM. Configure request and per-client rate limits at your gateway.

```caddyfile
codeverse.example.org {
    request_body {
        max_size 16MB
    }
    reverse_proxy 127.0.0.1:3000
}
```

6. Verify the sample, then use a disposable account and a small ZIP. Confirm a second account cannot access the first account's project. Test GitHub egress and your model separately with non-sensitive sample code. Run the browser smoke test only on a disposable deployment.
7. Send logs to a protected destination. Avoid logging callback URLs, request bodies, cookies, provider headers, source paths or questions. Monitor failed imports, response times, database size, memory, quota exhaustion and provider errors.

## Environment

| Variable | Service | Meaning |
| --- | --- | --- |
| POSTGRES_PASSWORD | Compose | Required on first initialization. Use URL-safe characters for the generated connection URL |
| DATABASE_URL | API | Compose sets the SQLAlchemy URL. A separate API accepts postgresql+psycopg://user:password@host:5432/database or defaults to local SQLite |
| APP_ORIGIN and APP_SECRET | API | Canonical browser origin and high-entropy key for grants, hooks and verification |
| SMTP_HOST, SMTP_PORT, SMTP_SECURITY, SMTP_FROM, SMTP_USER and SMTP_PASSWORD | API | Authenticated SMTP delivery. Replace the local catcher before real use |
| GOOGLE, MICROSOFT and GITHUB settings | API | Configure each CLIENT_ID and CLIENT_SECRET pair independently using the template |
| COOKIE_SECURE | API | Set to true for HTTPS |
| GEMINI_API_KEY | API | Optional server-side secret. An empty value disables generation |
| GEMINI_MODEL | API | Configurable provider model. The example may need changing for your account |
| PORT | Compose | Loopback web port, defaults to 3000 |
| API_INTERNAL_URL | Web build | Server-reachable FastAPI origin with no trailing slash. Rebuild the web image if it changes |

Keep secrets out of NEXT_PUBLIC variables and browser bundles. The full application requires a running API and persistent database. A static hosting upload of the frontend alone cannot provide those services.

## Separate hosting

Deploy the API Dockerfile to a Python container host with a private managed PostgreSQL URL. Use TLS and certificate verification on database connections. The packaged Compose network assumes the local database service. If deploying separately, configure `DATABASE_URL` directly on the API host and set `API_INTERNAL_URL` as a web build argument. Keep the proxy and browser on one public origin for cookies. Preserve the X-Codeverse header and support 15 MiB uploads and at least 65 seconds for larger requests. Check your host's own time and body limits. Use a container hosting plan for the web service if a serverless plan rejects larger requests.

For a Linux standalone Next process without the web Dockerfile, run these commands in `web` with Node 24. Start the API separately first.

```sh
npm ci
API_INTERNAL_URL=http://127.0.0.1:8000 npm run build
cp -r public .next/standalone/
cp -r .next/static .next/standalone/.next/
HOSTNAME=127.0.0.1 PORT=3000 node .next/standalone/server.js
```

## Backups, updates and recovery

Use a restricted machine and encrypted storage for backups. Backups contain full imported source, email addresses and password hashes. Back up before changing versions. Verify restores into a separate empty database.

```sh
docker compose exec -T db pg_dump -U codeverse -d codeverse -Fc > codeverse.dump
docker compose logs --tail=100 api web
```

Changing POSTGRES_PASSWORD in the environment after initialization does not rotate the password in an existing database. Rotate the database role and service secret together. Preserve the named volume. Avoid `docker compose down -v` on a deployment with data. Keep the previous application image available for rollback. SQLAlchemy creates missing tables at first boot. Add reviewed migrations before changing the persisted schema.

## Security boundary and launch checklist

- The parser treats uploads as data. It accepts stored or deflated ZIP entries, rejects unsafe names, encrypted members, symlinks and special files, and checks expansion and source limits. Accepted sources remain in memory before storage. The service never checks out a repository, installs uploaded dependencies, runs package scripts or evaluates JavaScript. The static editor uses local assets.
- Restrict uploads to repositories you are permitted to store and analyze. Source files can contain credentials even when .env files are excluded. Source snapshots and chat are stored in cleartext inside the database. Repository tokens and webhook secrets are encrypted separately. Use encrypted volumes, controlled backups, retention rules and a restricted database role. Delete unwanted snapshots through the saved list.
- The signed-in demo is intended for a controlled classroom or portfolio deployment. Email verification and recovery require working SMTP. Password login has no additional MFA step. Restrict public registration at the gateway or add a managed identity provider before accepting public users. Add consent, retention, account deletion and abuse controls appropriate to your users.
- The built-in limiter is per peer and per process. A reverse proxy can group all traffic under one peer. It is a backstop for small installations. Add a shared per-user and per-IP gateway limiter, especially for registration, expensive parsing and AI spend.
- Parsing native grammars inside the API process is a residual risk even with bounded input. For public untrusted workloads, move parsing to isolated disposable workers with CPU and wall-time limits, no network, a read-only filesystem and no database or provider secrets. Test denial-of-service resilience before admitting unknown users.
- Keep dependencies patched, pin production image digests, test restores and have the deployment independently security reviewed. Review AI excerpts before enabling external sharing. Treat retrieved text as untrusted and verify any generated explanation against the linked source.

## Operational references

- [GitHub commit API](https://docs.github.com/en/rest/commits/commits)
- [Gemini generateContent API](https://ai.google.dev/api/generate-content)
- [OWASP file upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html)
