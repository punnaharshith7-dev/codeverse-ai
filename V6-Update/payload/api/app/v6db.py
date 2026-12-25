"""Additive migration. Imported before metadata.create_all in the application lifespan."""

import time, uuid
from sqlalchemy import (
    Column as Col,
    String as S,
    Integer as I,
    JSON,
    Table,
    LargeBinary,
    select,
    delete,
)
from . import db


def table(name, *cols):
    return Table("v6_" + name, db.metadata, *cols)


def pk(key="owner"):
    return Col(key, S, primary_key=True)


def owner():
    return Col("owner", S, index=True, nullable=False)


def now():
    return int(time.time())


def uid():
    return uuid.uuid4().hex


people = table(
    "people",
    pk(),
    Col("handle", S, unique=True),
    Col("fields", JSON),
    Col("options", JSON),
)
assets = table("assets", pk(), pk("kind"), Col("body", LargeBinary))
library = table(
    "library",
    pk("project"),
    owner(),
    Col("settings", JSON),
    Col("summary", JSON),
    Col("opened", I),
)
alerts = table(
    "alerts",
    pk("id"),
    owner(),
    Col("title", S),
    Col("text", S),
    Col("created", I),
    Col("seen", I),
)
awards = table("awards", pk(), pk("title"), Col("created", I))
practice = table(
    "practice",
    pk("id"),
    owner(),
    Col("project", S),
    Col("created", I),
    Col("record", JSON),
)
factors = table(
    "factors", pk(), Col("secret", S), Col("last", I), Col("recovery", JSON)
)
pending = table(
    "pending",
    pk("id"),
    owner(),
    Col("kind", S),
    Col("expires", I),
    Col("tries", I),
    Col("data", JSON),
)
weekly = table("weekly", pk(), Col("sent", I))


def options(c, user):
    return c.scalar(select(people.c.options).where(people.c.owner == user)) or {}


def alert(c, user, title, text):
    c.execute(
        alerts.insert().values(
            id=uid(),
            owner=user,
            title=title[:140],
            text=text[:1000],
            created=now(),
            seen=0,
        )
    )
    stale = (
        select(alerts.c.id)
        .where(alerts.c.owner == user)
        .order_by(alerts.c.created.desc(), alerts.c.id)
        .offset(150)
    )
    c.execute(delete(alerts).where(alerts.c.id.in_(stale)))


def earn(c, user, title):
    exists = c.scalar(
        select(awards.c.title).where(awards.c.owner == user, awards.c.title == title)
    )
    if not exists:
        from sqlalchemy.exc import IntegrityError

        try:
            with c.begin_nested():
                c.execute(
                    awards.insert().values(owner=user, title=title, created=now())
                )
        except IntegrityError:
            return
        alert(c, user, "Achievement unlocked", title + " · 100 XP")
