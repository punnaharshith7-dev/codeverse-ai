"""Per-project signed GitHub push and pull-request notifications."""

import hashlib
import hmac
import json
import re
import secrets
import time

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError

from . import accounts, db, mail, team
from .ingest import Invalid

router = APIRouter(prefix="/api")
H, D, P = db.hooks.c, db.deliveries.c, db.projects.c


@router.post("/projects/{key}/hook")
def configure(
    key: str, request: Request, tasks: BackgroundTasks, disable: bool = False
):
    u = db.identity(request)
    secret = secrets.token_urlsafe(40)
    with db.engine.begin() as c:
        team.access(c, key, u.id, True)
        data = c.scalar(select(P.data).where(P.id == key))
        if not data.get("repo"):
            raise Invalid("Import a GitHub snapshot first.")
        c.execute(delete(db.hooks).where(H.project == key))
        tasks.add_task(
            mail.notify,
            u.id,
            "Webhook configuration changed",
            "A GitHub webhook was disabled."
            if disable
            else "A new GitHub webhook secret was generated.",
            True,
        )
        if disable:
            return {"enabled": False}
        c.execute(
            db.hooks.insert().values(
                project=key, secret=accounts.vault.encrypt(secret.encode()).decode()
            )
        )
    return {
        "enabled": True,
        "secret": secret,
        "url": accounts.ROOT + "/api/hooks/" + key,
    }


@router.get("/projects/{key}/hook")
def status(key: str, request: Request):
    u = db.identity(request)
    with db.engine.connect() as c:
        team.access(c, key, u.id, True)
        return dict(
            enabled=bool(c.scalar(select(H.project).where(H.project == key))),
            events=[
                dict(row)
                for row in c.execute(
                    select(D.event, D.detail, D.sent)
                    .where(D.project == key)
                    .order_by(D.sent.desc())
                    .limit(30)
                ).mappings()
            ],
        )


@router.post("/hooks/{key}")
async def receive(key: str, request: Request, tasks: BackgroundTasks):
    signature = request.headers.get("x-hub-signature-256", "")
    event = request.headers.get("x-github-event", "")
    delivery = request.headers.get("x-github-delivery", "")
    if not re.fullmatch("sha256=[a-f0-9]{64}", signature) or not re.fullmatch(
        "[a-zA-Z0-9-]{1,100}", delivery
    ):
        raise HTTPException(403)
    payload = bytearray()
    async for chunk in request.stream():
        payload.extend(chunk)
        if len(payload) > 1048576:
            raise HTTPException(413)
    with db.engine.connect() as c:
        row = c.execute(
            select(H.secret, P.owner, P.name)
            .join(db.projects, H.project == P.id)
            .where(H.project == key)
        ).first()
    if not row:
        raise HTTPException(404)
    try:
        secret = accounts.vault.decrypt(row.secret.encode())
    except accounts.InvalidToken:
        raise HTTPException(403) from None
    if not hmac.compare_digest(
        signature, "sha256=" + hmac.new(secret, payload, hashlib.sha256).hexdigest()
    ):
        raise HTTPException(403)
    try:
        body = json.loads(payload)
        if body["repository"]["full_name"].lower() != row.name.lower():
            raise HTTPException(403)
        if event == "ping":
            return {"ok": True}
        if event == "push":
            detail = body["ref"][:150] + " · " + body["after"][:10]
        elif event == "pull_request":
            detail = "PR #" + str(int(body["number"])) + " · " + body["action"][:64]
        else:
            return {"ignored": True}
    except (TypeError, ValueError, AttributeError, KeyError):
        raise HTTPException(422, "Invalid GitHub payload.") from None
    try:
        with db.engine.begin() as c:
            c.execute(
                db.deliveries.insert().values(
                    id=key + ":" + hashlib.sha256(payload).hexdigest(),
                    project=key,
                    event=event,
                    detail=detail,
                    sent=int(time.time()),
                )
            )
    except IntegrityError:
        return {"duplicate": True}
    tasks.add_task(
        mail.notify,
        row.owner,
        "GitHub activity",
        f"{event} in {row.name} · {detail}\nOpen the integration panel to review or refresh your saved version.",
    )
    if event == "push":
        from .lab6 import rescan

        tasks.add_task(rescan, row.owner, key, body["after"])
    return {"accepted": True}
