"""Invite-only, read-only exploration of one saved snapshot."""

import time

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import delete, select, update

from . import db, mail
from .accounts import ROOT, Address, email_address

router = APIRouter(prefix="/api/projects")
P, M, A, T = db.projects.c, db.members.c, db.presence.c, db.messages.c


def access(c, key, user, owner_only=False):
    owner = c.scalar(select(P.owner).where(P.id == key))
    if owner == user:
        return True
    if (
        owner
        and not owner_only
        and c.scalar(select(M.owner).where(M.project == key, M.owner == user))
    ):
        return False
    raise HTTPException(404, "Snapshot unavailable.")


def shared(c, owner):
    return [
        dict(row)
        for row in c.execute(
            select(P.id, P.name, P.created)
            .join(db.members, P.id == M.project)
            .where(M.owner == owner)
        ).mappings()
    ]


@router.post("/{key}/members")
def member(
    key: str,
    body: Address,
    request: Request,
    tasks: BackgroundTasks,
    remove: bool = False,
):
    u = db.identity(request)
    with db.engine.begin() as c:
        access(c, key, u.id, True)
        address = email_address(body.email)
        target = c.scalar(select(db.users.c.id).where(db.users.c.email == address))
        if not target or target == u.id:
            raise HTTPException(422, "Choose another registered account.")
        if remove:
            c.execute(delete(db.members).where(M.project == key, M.owner == target))
            c.execute(delete(db.presence).where(A.project == key, A.owner == target))
        elif not c.scalar(select(M.owner).where(M.project == key, M.owner == target)):
            c.execute(db.members.insert().values(project=key, owner=target))
        else:
            return {"ok": True}
    tasks.add_task(
        mail.notify,
        target,
        "Access removed" if remove else "Shared workspace",
        "Access was removed."
        if remove
        else "You can explore a snapshot at " + ROOT + "/#p/" + key,
        True,
    )
    tasks.add_task(
        mail.notify,
        u.id,
        "Sharing changed",
        "Access to one snapshot was " + ("revoked." if remove else "granted."),
        True,
    )
    return {"ok": True}


class Heartbeat(BaseModel):
    path: str = Field(max_length=350)
    mode: str = Field(pattern="^(3D|2D|Code|Architecture)$")
    message: str = Field(default="", max_length=500)


@router.post("/{key}/live")
def live(key: str, body: Heartbeat, request: Request):
    u = db.identity(request)
    now = int(time.time())
    with db.engine.begin() as c:
        owner = access(c, key, u.id)
        where = (A.project == key) & (A.owner == u.id)
        values = dict(path=body.path, mode=body.mode, seen=now)
        if not c.execute(update(db.presence).where(where).values(**values)).rowcount:
            c.execute(db.presence.insert().values(project=key, owner=u.id, **values))
        if body.message.strip():
            c.execute(
                db.messages.insert().values(
                    project=key, owner=u.id, content=body.message.strip(), sent=now
                )
            )
            old = c.scalar(
                select(T.id)
                .where(T.project == key)
                .order_by(T.id.desc())
                .offset(99)
                .limit(1)
            )
            if old:
                c.execute(delete(db.messages).where(T.project == key, T.id < old))
        people = [
            dict(row)
            for row in c.execute(
                select(A.owner, A.path, A.mode, db.users.c.email)
                .join(db.users, A.owner == db.users.c.id)
                .where(A.project == key, A.seen > now - 12)
            ).mappings()
        ]
        chat = [
            dict(row)
            for row in c.execute(
                select(T.id, T.content, T.sent, db.users.c.email)
                .join(db.users, T.owner == db.users.c.id)
                .where(T.project == key)
                .order_by(T.id.desc())
                .limit(50)
            ).mappings()
        ]
        invited = (
            c.scalars(
                select(db.users.c.email)
                .join(db.members, M.owner == db.users.c.id)
                .where(M.project == key)
            ).all()
            if owner
            else []
        )
    return dict(people=people, chat=chat[::-1], invited=invited, owner=owner)
