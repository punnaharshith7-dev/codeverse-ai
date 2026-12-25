"""Practice sessions with immutable server-selected evidence and optional Gemini feedback."""

import re, json, time
from typing import Literal
import httpx
from fastapi import APIRouter, Request
from pydantic import BaseModel, Field
from sqlalchemy import select, delete, update
from . import db, mail, intelligence, remote
from .v6db import practice, earn, now, uid, library, people, weekly
from .profile6 import require
from .ingest import Invalid

router = APIRouter(prefix="/api/desk")


class Round(BaseModel):
    project: str
    level: Literal["Beginner", "Intermediate", "Advanced"]
    track: Literal[
        "Architecture",
        "Code",
        "Frameworks",
        "Database",
        "System design",
        "Debugging",
        "Viva",
        "HR",
    ]
    ai: bool = False
    seconds: Literal[0, 60, 180, 300] = 180


prompts = {
    "Architecture": "How does this module fit into the dependency graph? Describe one consequence of moving it.",
    "Code": "Explain the behavior of this excerpt and one assumption it makes.",
    "Frameworks": "Which library or language facilities are visible? How would you replace one?",
    "Database": "Would this module need persistence? Propose a schema or explain why no storage is needed.",
    "System design": "If this code had to serve ten times the traffic, how would you identify a bottleneck?",
    "Debugging": "Suggest a failure case here. What test would distinguish it from a healthy result?",
    "Viva": "What problem does this part of your project solve? Explain its design to an examiner.",
    "HR": "Use this module as a discussion prompt. Describe your own contribution, a trade-off and a lesson.",
}


@router.post("/practice")
def start(body: Round, request: Request):
    owner = db.identity(request).id
    with db.engine.connect() as c:
        p = require(c, owner, body.project)
    report = p["report"]
    ranking = sorted(
        report["nodes"], key=lambda n: n["complexity"] + n["incoming"], reverse=True
    )
    offset = int(time.time() // 60) % min(len(ranking), 8)
    node = ranking[offset]
    path = node["id"]
    line = node["symbols"][0]["line"] if node["symbols"] else 1
    snippet = "\n".join(p["sources"][path].splitlines()[line - 1 : line + 10])[:1400]
    facts = dict(
        path=path,
        line=line,
        complexity=node["complexity"],
        incoming=node["incoming"],
        outgoing=node["outgoing"],
        cycle=node["cycle"],
    )
    question = (
        prompts[body.track]
        + " "
        + {
            "Beginner": "Give one concrete example.",
            "Intermediate": "Compare two approaches and their trade-offs.",
            "Advanced": "Include constraints, failure modes and a validation plan.",
        }[body.level]
    )
    if body.ai:
        question = intelligence.generate(
            "Write exactly one short interview question using the supplied evidence, topic and difficulty. Do not include an answer.",
            dict(task=question, level=body.level, evidence=facts, excerpt=snippet),
        )[:1200]
    item = dict(**body.model_dump(), question=question, evidence=facts)
    key = uid()
    with db.engine.begin() as c:
        c.execute(
            practice.insert().values(
                id=key, owner=owner, project=body.project, created=now(), record=item
            )
        )
        c.execute(
            delete(practice).where(
                practice.c.id.in_(
                    select(practice.c.id)
                    .where(practice.c.owner == owner)
                    .order_by(practice.c.created.desc(), practice.c.id)
                    .offset(100)
                )
            )
        )
    return dict(id=key, excerpt=snippet, **item)


class Submission(BaseModel):
    answer: str = Field(min_length=2, max_length=4000)


@router.post("/practice/{key}")
def submit(key: str, body: Submission, request: Request):
    owner = db.identity(request).id
    with db.engine.connect() as c:
        r = c.execute(
            select(practice).where(practice.c.id == key, practice.c.owner == owner)
        ).first()
        if not r or "answer" in r.record:
            raise Invalid("Start a new question.")
        p = require(c, owner, r.project)
    data = r.record
    text = body.answer.strip()
    if len(text) < 2:
        raise Invalid("Enter your answer.")
    e = data["evidence"]
    tokens = set(re.findall(r"[a-zA-Z_][\w]{3,}", p["sources"][e["path"]]))
    terms = sorted(tokens & set(re.findall(r"\w+", text)))[:8]
    rubric = {
        "Names a source term": bool(terms),
        "At least 25 words": len(text.split()) >= 25,
        "Mentions a check": bool(
            re.search(r"test|verify|check|measure|monitor", text, re.I)
        ),
        "Discusses a trade-off": bool(
            re.search(
                r"because|however|instead|alternativ|trade.off|cost|risk", text, re.I
            )
        ),
    }
    result = dict(
        **data, answer=text, checks=rubric, terms=terms, elapsed=now() - r.created
    )
    if data["ai"]:
        result["feedback"] = intelligence.generate(
            "Give concise, constructive interview feedback and one follow-up. Distinguish evidence from opinion. Do not assign a hiring prediction.",
            dict(
                **result,
                excerpt="\n".join(
                    p["sources"][e["path"]].splitlines()[e["line"] - 1 : e["line"] + 10]
                )[:1400],
            ),
        )[:3000]
    with db.engine.begin() as c:
        current = c.scalar(
            select(practice.c.record)
            .where(practice.c.id == key, practice.c.owner == owner)
            .with_for_update()
        )
        if not current or "answer" in current:
            raise Invalid("Question closed.")
        c.execute(update(practice).where(practice.c.id == key).values(record=result))
        if len(text.split()) >= 25 and terms:
            earn(c, owner, "Interview challenger")
    return result


@router.get("/versions/{key}")
def versions(key: str, request: Request):
    owner = db.identity(request).id
    with db.engine.connect() as c:
        packages = require(c, owner, key).get("versions", {})
    result = {}
    from urllib.parse import quote

    started = time.monotonic()
    with httpx.Client(timeout=3, follow_redirects=False) as client:
        for name in sorted(packages)[:15]:
            if time.monotonic() - started > 14:
                break
            if not re.fullmatch(
                r"(?:@[a-z0-9_-]+/)?[a-z0-9_-][a-z0-9_.-]{0,110}", name
            ):
                continue
            try:
                with client.stream(
                    "GET",
                    "https://registry.npmjs.org/" + quote(name, safe="") + "/latest",
                ) as response:
                    if response.status_code != 200:
                        continue
                    raw = bytearray()
                    for chunk in response.iter_bytes(16384):
                        raw.extend(chunk)
                        if len(raw) > 256000:
                            raise ValueError()
                    value = json.loads(raw)["version"]
                    if isinstance(value, str):
                        result[name] = value[:70]
            except (ValueError, httpx.HTTPError, KeyError, TypeError):
                continue
    return result


def rescan(owner, key, sha):
    from .main import save, capacity

    with db.engine.connect() as c:
        meta = c.execute(
            select(library).where(library.c.project == key, library.c.owner == owner)
        ).first()
        if not meta or not meta.settings.get("autoScan") or meta.summary.get("private"):
            return
        repo = meta.summary.get("repo")
    if not repo or not re.fullmatch("[a-f0-9]{40}", sha) or sha == "0" * 40:
        return
    try:
        with capacity():
            history = remote.commits(repo, None, ref=sha)
            save(
                owner,
                repo,
                *remote.archive(repo, sha, None),
                history,
                repo=repo,
                private=False,
                ref=sha,
                parent=key,
            )
        mail.notify(
            owner,
            "Automatic rescan complete",
            "Saved a new public GitHub snapshot for " + repo,
        )
    except Exception:
        mail.notify(
            owner,
            "Automatic rescan failed",
            "Check GitHub access and the 15-snapshot limit.",
        )


def digest():
    """Run hourly. One reservation per account per seven days."""
    with db.engine.connect() as c:
        enabled = [
            r.owner for r in c.execute(select(people)) if r.options.get("digest")
        ]
    for user in enabled:
        with db.engine.begin() as c:
            c.execute(
                select(db.users.c.id).where(db.users.c.id == user).with_for_update()
            )
            last = c.scalar(select(weekly.c.sent).where(weekly.c.owner == user))
            if last and last > now() - 604800:
                continue
            recent = c.scalars(
                select(db.projects.c.id).where(
                    db.projects.c.owner == user, db.projects.c.created > now() - 604800
                )
            ).all()
            records = c.scalars(
                select(practice.c.record).where(
                    practice.c.owner == user, practice.c.created > now() - 604800
                )
            ).all()
            c.execute(delete(weekly).where(weekly.c.owner == user))
            c.execute(weekly.insert().values(owner=user, sent=now()))
        mail.notify(
            user,
            "Your week in Codeverse",
            f"Over the past seven days you saved {len(recent)} snapshots and answered {sum('answer' in r for r in records)} practice questions.",
        )
