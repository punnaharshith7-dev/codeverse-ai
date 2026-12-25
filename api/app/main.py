import asyncio
import logging
import json
import os
import re
import threading
import time
import uuid
from collections import defaultdict, deque
from contextlib import asynccontextmanager, contextmanager
from functools import lru_cache
from pathlib import Path
from typing import Literal

from fastapi import BackgroundTasks, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select
from starlette.concurrency import run_in_threadpool

from . import accounts, db, hooks, ingest, intelligence, mail, remote, team
from .analysis import analyze, impact
from . import profile6, security6, lab6, v6db
from .assistant import answer
from .quality import checks, edited, inspect_graph


@asynccontextmanager
async def lifespan(app):
    db.metadata.create_all(db.engine)

    async def schedule():
        while True:
            await asyncio.sleep(3600)
            try:
                await run_in_threadpool(lab6.digest)
            except Exception:
                logging.warning("Weekly summary cycle interrupted")

    task = asyncio.create_task(schedule())
    try:
        yield
    finally:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)
        db.engine.dispose()


app = FastAPI(title="Codeverse", lifespan=lifespan)
for router in (
    accounts.router,
    team.router,
    hooks.router,
    profile6.router,
    security6.router,
    lab6.router,
):
    app.include_router(router)
limits = defaultdict(deque)
slots = threading.BoundedSemaphore(2)


@contextmanager
def capacity():
    if not slots.acquire(blocking=False):
        raise HTTPException(503, "Analyzer busy. Please retry shortly.")
    try:
        yield
    finally:
        slots.release()


@app.middleware("http")
async def guard(request: Request, call_next):
    if request.method not in ("GET", "HEAD"):
        if request.headers.get("x-codeverse") != "1" and not re.fullmatch(
            r"/api/hooks/[a-f0-9]{32}", request.url.path
        ):
            return JSONResponse({"detail": "Missing client header."}, 403)
        maximum = ingest.MAX_UPLOAD if request.url.path == "/api/upload" else 2**20
        length = request.headers.get("content-length", "0")
        if not length.isdigit() or len(length) > 9 or int(length) > maximum:
            return JSONResponse({"detail": "Request is too large."}, 413)
        if request.method == "POST":
            bucket = (
                "auth"
                if request.url.path.startswith("/api/auth/")
                else "presence"
                if request.url.path.endswith("/live")
                else "work"
            )
            key = (request.client.host if request.client else "local", bucket)
            now = time.monotonic()
            queue = limits[key]
            while queue and queue[0] < now - 60:
                queue.popleft()
            if len(queue) >= (
                35 if bucket == "auth" else 1200 if bucket == "presence" else 180
            ):
                return JSONResponse(
                    {"detail": "Too many requests. Retry in a minute."}, 429
                )
            queue.append(now)
            if request.url.path != "/api/upload" and (
                "content-length" not in request.headers
                or request.headers.get("transfer-encoding")
            ):
                return JSONResponse({"detail": "Content-Length required."}, 411)
    response = await call_next(request)
    if response.status_code >= 400 and request.url.path in (
        "/api/upload",
        "/api/github",
    ):
        owner = await run_in_threadpool(db.identity, request, False)
        if owner:
            from starlette.background import BackgroundTask

            if not response.background:
                response.background = BackgroundTask(
                    mail.notify,
                    owner.id,
                    "Repository scan failed",
                    "An import did not complete. Check the archive or access permissions.",
                )
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


@app.exception_handler(ingest.Invalid)
async def invalid(_, exc):
    return JSONResponse({"detail": str(exc)}, 422)


@app.exception_handler(RequestValidationError)
async def validation(_, exc):
    return JSONResponse(
        {"detail": "Invalid input. Check required fields and size limits."}, 422
    )


class Repo(BaseModel):
    url: str = Field(max_length=250)
    ref: str = Field(default="", max_length=160)
    private: bool = False


class Generate(BaseModel):
    kind: Literal["fix", "pr", "debt", "guide"]
    path: str = Field(default="", max_length=350)
    issue: str = Field(default="", max_length=900)
    number: int = Field(default=0, ge=0, le=1000000000)


class Selection(BaseModel):
    path: str = Field(max_length=350)


class Question(Selection):
    query: str = Field(min_length=1, max_length=800)
    generate: bool = False


class ChangeSet(BaseModel):
    changes: dict[str, str] = Field(min_length=1, max_length=600)


class Edit(Selection):
    source: str = Field(max_length=262144)


@app.get("/api/health")
def health():
    with db.engine.connect() as conn:
        conn.execute(select(1))
    return {"ok": True}


app.post("/api/logout")(db.logout)
P = db.projects.c


@app.get("/api/session")
def session(request: Request):
    user = db.identity(request, False)
    rows = []
    shared = []
    profile = None
    login = None
    if user:
        with db.engine.connect() as conn:
            shared = team.shared(conn, user.id)
            profile = conn.execute(
                select(db.profiles).where(db.profiles.c.owner == user.id)
            ).first()
            login = conn.scalar(
                select(db.grants.c.login).where(
                    db.grants.c.session == accounts.sid(request)
                )
            )
            rows = [
                dict(r)
                for r in conn.execute(
                    select(P.id, P.name, P.created)
                    .where(P.owner == user.id)
                    .order_by(P.created.desc())
                ).mappings()
            ]
    return dict(
        email=user.email if user else None,
        projects=rows,
        shared=shared,
        name=profile.name if profile else None,
        activity=bool(profile.activity) if profile else True,
        github=login,
        providers=accounts.available(),
        mailMode=mail.mode(),
        ai=bool(os.getenv("GEMINI_API_KEY")),
    )


def save(owner, name, sources, skipped, history, **extra):
    key = uuid.uuid4().hex
    if hasattr(sources, "versions"):
        extra["versions"] = sources.versions
    data = dict(
        **extra,
        id=key,
        name=name,
        sources=sources,
        report=analyze(sources),
        skipped=skipped,
        history=history,
    )
    with db.engine.begin() as conn:
        conn.execute(
            select(db.users.c.id).where(db.users.c.id == owner).with_for_update()
        )
        if (
            conn.scalar(
                select(func.count()).select_from(db.projects).where(P.owner == owner)
            )
            >= 15
        ):
            raise ingest.Invalid(
                "15 snapshots saved. Delete a snapshot before importing."
            )
        conn.execute(
            db.projects.insert().values(
                id=key, name=name, created=int(time.time()), owner=owner, data=data
            )
        )
    return data


@lru_cache(maxsize=1)
def sample():
    root = Path(__file__).resolve().parents[1]
    folder = root / "sample"
    sources = {
        p.relative_to(folder).as_posix(): p.read_text()
        for p in folder.rglob("*")
        if p.is_file() and p.name.endswith(ingest.EXTENSIONS)
    }
    return dict(
        id="demo",
        name="orbit / storefront",
        sources=sources,
        report=analyze(sources),
        skipped=0,
        history=json.loads((root / "history.json").read_text()),
    )


@lru_cache(maxsize=1)
def reference():
    sources = dict(sample()["sources"])
    del sources["ui/activity.ts"]
    sources["main.ts"] = (
        "export { Cart } from './ui/cart'\nexport * from './api/routes'\n"
    )
    sources["services/audit.ts"] = """import { append } from '../store/log'
export function audit(event: {id: string; kind: string}) {
  append(event)
}
"""
    return dict(
        id="reference",
        name="Storefront · sample baseline",
        sources=sources,
        report=analyze(sources),
        skipped=0,
        history=[],
    )


@app.get("/api/projects/{key}")
def project(key: str, request: Request):
    if key == "demo":
        return sample()
    if key == "reference":
        return reference()
    user = db.identity(request)
    with db.engine.begin() as conn:
        conn.execute(
            v6db.library.update()
            .where(v6db.library.c.owner == user.id, v6db.library.c.project == key)
            .values(opened=int(time.time()))
        )
        owned = team.access(conn, key, user.id)
        data = conn.scalar(select(P.data).where(P.id == key))
        if data and not owned:
            data = {**data, "shared": True}
    if data is None:
        raise HTTPException(404, "Snapshot unavailable.")
    return data


@app.delete("/api/projects/{key}")
def remove(key: str, request: Request, tasks: BackgroundTasks):
    user = db.identity(request)
    with db.engine.begin() as conn:
        if not conn.execute(
            delete(db.projects).where(P.owner == user.id, P.id == key)
        ).rowcount:
            raise HTTPException(404, "Snapshot unavailable.")
        for table in (
            db.members,
            db.messages,
            db.presence,
            db.hooks,
            db.deliveries,
            v6db.library,
            v6db.practice,
        ):
            conn.execute(delete(table).where(table.c.project == key))
    tasks.add_task(
        mail.notify, user.id, "Snapshot deleted", "A saved snapshot was removed."
    )
    return {"ok": True}


def token_for(p, request):
    if not p.get("repo") or p.get("shared"):
        raise ingest.Invalid("Use a GitHub snapshot that you own.")
    if not p.get("private"):
        return accounts.gh_token(request) or os.getenv("GITHUB_TOKEN", "").strip() or None
    token = accounts.gh_token(request)
    if not token:
        raise HTTPException(403, "Connect GitHub for private access in your workspace.")
    return token


@app.post("/api/github")
def github(body: Repo, request: Request, tasks: BackgroundTasks):
    user = db.identity(request)
    repo = remote.slug(body.url)
    token = token_for(dict(repo=repo, private=body.private), request)
    with capacity():
        history = remote.commits(repo, token, ref=body.ref)
        if not history:
            raise ingest.Invalid("No commits on this branch.")
        data = save(
            user.id,
            repo,
            *remote.archive(repo, history[-1]["sha"], token),
            history,
            repo=repo,
            ref=body.ref,
            private=body.private,
        )
    tasks.add_task(
        mail.notify,
        user.id,
        "GitHub snapshot ready",
        "Analysis complete for " + repo + ".",
    )
    return data


@app.get("/api/projects/{key}/history")
def history(key: str, request: Request, page: int = 1):
    p = project(key, request)
    if page < 1:
        raise ingest.Invalid("Invalid history page.")
    if page == 1:
        return p["history"]
    return (
        remote.commits(p["repo"], token_for(p, request), page, p["history"][-1]["sha"])
        if p.get("repo")
        else []
    )


@app.get("/api/projects/{key}/frame/{sha}")
def frame(key: str, sha: str, request: Request):
    p = project(key, request)
    with capacity():
        if key == "demo":
            return remote.demo_frame(p, sha)
        token = token_for(p, request)
        sources, skipped = remote.archive(p["repo"], sha, token)
        return dict(sha=sha, report=analyze(sources), sources=sources, skipped=skipped)


@app.post("/api/projects/{key}/generate")
def generate(key: str, body: Generate, request: Request, tasks: BackgroundTasks):
    user = db.identity(request)
    p = project(key, request)
    if p.get("shared"):
        raise HTTPException(403, "Only the owner can send this snapshot to AI.")
    if not os.getenv("GEMINI_API_KEY"):
        raise HTTPException(503, "Gemini is not configured.")
    with capacity():
        token = token_for(p, request) if body.kind == "pr" else None
        files = (
            remote.pull(p["repo"], body.number, token) if body.kind == "pr" else None
        )
        result = intelligence.run(p, body.kind, body.path, body.issue, files)
    tasks.add_task(
        mail.notify,
        user.id,
        "AI task complete",
        "A requested AI task completed. Review the output in your active workspace.",
    )
    return result


@app.post("/api/upload")
async def upload(request: Request, tasks: BackgroundTasks, name: str = "project.zip"):
    user = await run_in_threadpool(db.identity, request)
    data = bytearray()
    with capacity():
        async for chunk in request.stream():
            data.extend(chunk)
            if len(data) > ingest.MAX_UPLOAD:
                raise HTTPException(413, "Upload limit is 15 MiB.")
        title = re.sub(r"[^\w. -]", "_", name)[:100].removesuffix(".zip") or "Project"
        result = await run_in_threadpool(
            lambda: save(user.id, title, *ingest.extract(bytes(data)), [])
        )
        tasks.add_task(
            mail.notify,
            user.id,
            "ZIP snapshot ready",
            "Your uploaded project was analyzed and saved.",
        )
        return result


@app.post("/api/projects/{key}/impact")
def simulate(key: str, body: Selection, request: Request):
    return impact(project(key, request)["report"], body.path)


@app.post("/api/projects/{key}/ask")
def ask(key: str, body: Question, request: Request, tasks: BackgroundTasks):
    if body.generate:
        user = db.identity(request)
    p = project(key, request)
    if body.generate and p.get("shared"):
        raise HTTPException(403, "Only the owner can send this snapshot to AI.")
    result = answer(p, body.query, body.path, body.generate)
    if body.generate:
        tasks.add_task(
            mail.notify,
            user.id,
            "AI answer ready",
            "An AI answer was generated in your active workspace.",
        )
    return result


@app.post("/api/projects/{key}/edit")
def edit(key: str, body: Edit, request: Request, tasks: BackgroundTasks):
    return save_edits(key, ChangeSet(changes={body.path: body.source}), request, tasks)


@app.post("/api/projects/{key}/edits")
def save_edits(key: str, body: ChangeSet, request: Request, tasks: BackgroundTasks):
    user = db.identity(request)
    old = project(key, request)
    if old.get("shared"):
        raise HTTPException(403, "Read-only invitation.")
    sources = edited(old, body.changes)
    with capacity():
        result = save(
            user.id,
            old["name"].removesuffix(" · draft") + " · draft",
            sources,
            old["skipped"],
            [],
            versions=old.get("versions", {}),
            parent=key,
        )

    tasks.add_task(
        mail.notify,
        user.id,
        "Draft saved",
        "Your changes were saved to a new snapshot.",
    )
    return result


@app.get("/api/projects/{key}/quality")
def quality(key: str, request: Request):
    data = project(key, request)
    with capacity():
        return {
            **inspect_graph(data["report"], data["sources"]),
            "checks": checks(data["report"]),
        }
