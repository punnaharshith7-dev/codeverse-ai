import hashlib
import os
import secrets
import time

from argon2 import PasswordHasher
from fastapi import HTTPException, Request, Response
from sqlalchemy import (
    JSON,
    Column,
    ForeignKey,
    Integer,
    MetaData,
    String,
    Table,
    create_engine,
    event,
    delete,
    select,
)

engine = create_engine(
    os.getenv("DATABASE_URL", "sqlite:///./codeverse.db"), pool_pre_ping=True
)
# Session deletion also removes browser labels during local SQLite development.
if engine.dialect.name == "sqlite":

    @event.listens_for(engine, "connect")
    def enforce_keys(connection, _):
        connection.execute("PRAGMA foreign_keys = ON")


metadata = MetaData()
users = Table(
    "users",
    metadata,
    Column("id", String, primary_key=True),
    Column("email", String, unique=True, nullable=False),
    Column("password", String, nullable=False),
)
sessions = Table(
    "sessions",
    metadata,
    Column("token", String, primary_key=True),
    Column("owner", ForeignKey("users.id")),
    Column("expires", Integer),
)
projects = Table(
    "projects",
    metadata,
    Column("id", String, primary_key=True),
    Column("owner", ForeignKey("users.id"), index=True),
    Column("name", String),
    Column("created", Integer),
    Column("data", JSON),
)
hasher = PasswordHasher()
fake = hasher.hash(secrets.token_hex())


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def clear_session(request: Request):
    with engine.begin() as db:
        db.execute(
            delete(grants).where(
                (grants.c.session == digest(request.cookies.get("cv", "")))
                | (
                    grants.c.session.in_(
                        select(sessions.c.token).where(
                            sessions.c.expires < int(time.time())
                        )
                    )
                )
            )
        )
        db.execute(
            delete(sessions).where(
                (sessions.c.token == digest(request.cookies.get("cv", "")))
                | (sessions.c.expires < int(time.time()))
            )
        )


def logout(request: Request, response: Response):
    clear_session(request)
    response.delete_cookie("cv")


# Keep coarse labels only. Older sessions continue to work without this table.
devices = Table(
    "devices",
    metadata,
    Column(
        "session", ForeignKey("sessions.token", ondelete="CASCADE"), primary_key=True
    ),
    Column("label", String, nullable=False),
)


def device_label(agent):
    browser = next(
        (
            name
            for match, name in (
                ("Edg/", "Edge"),
                ("OPR/", "Opera"),
                ("Firefox/", "Firefox"),
                ("FxiOS/", "Firefox"),
                ("Chrome/", "Chrome"),
                ("CriOS/", "Chrome"),
                ("Safari/", "Safari"),
            )
            if match in agent
        ),
        "Browser",
    )
    platform = next(
        (
            n
            for n in ("Android", "iPhone", "iPad", "Windows", "Macintosh", "Linux")
            if n in agent
        ),
        None,
    )
    return browser + (" on " + platform if platform else "")


def start_session(owner, request, response):
    clear_session(request)
    key = secrets.token_urlsafe(32)
    with engine.begin() as db:
        db.execute(
            sessions.insert().values(
                token=digest(key), owner=owner, expires=int(time.time()) + 604800
            )
        )
        db.execute(
            devices.insert().values(
                session=digest(key),
                label=device_label(request.headers.get("user-agent", "")),
            )
        )
    response.set_cookie(
        "cv",
        key,
        max_age=604800,
        httponly=True,
        samesite="lax",
        secure=os.getenv("COOKIE_SECURE") == "true",
    )


def identity(request: Request, required=True):
    with engine.connect() as db:
        row = (
            db.execute(
                select(users.c.id, users.c.email)
                .join(sessions)
                .where(
                    sessions.c.token == digest(request.cookies.get("cv", "")),
                    sessions.c.expires > time.time(),
                )
            )
            .mappings()
            .first()
        )
    if required and not row:
        raise HTTPException(401, "Please log in to continue.")
    return row


# V3 adds separate tables so an existing V2 database can be upgraded in place.
profiles = Table(
    "profiles",
    metadata,
    Column("owner", ForeignKey("users.id"), primary_key=True),
    Column("name", String),
    Column("activity", Integer, default=1),
)
challenges = Table(
    "challenges",
    metadata,
    Column("id", String, primary_key=True),
    Column("email", String, index=True),
    Column("purpose", String),
    Column("proof", String),
    Column("details", JSON),
    Column("tries", Integer),
    Column("created", Integer),
)
social = Table(
    "social",
    metadata,
    Column("subject", String, primary_key=True),
    Column("owner", ForeignKey("users.id")),
)
flows = Table(
    "oauth_flows",
    metadata,
    Column("state", String, primary_key=True),
    Column("provider", String),
    Column("verifier", String),
    Column("binding", String),
    Column("expires", Integer),
)
grants = Table(
    "github_grants",
    metadata,
    Column("session", String, primary_key=True),
    Column("secret", String),
    Column("login", String),
)
members = Table(
    "members",
    metadata,
    Column("project", String, primary_key=True),
    Column("owner", String, primary_key=True),
)
presence = Table(
    "presence",
    metadata,
    Column("project", String, primary_key=True),
    Column("owner", String, primary_key=True),
    Column("path", String),
    Column("mode", String),
    Column("seen", Integer),
)
messages = Table(
    "messages",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("project", String, index=True),
    Column("owner", String),
    Column("content", String),
    Column("sent", Integer),
)
hooks = Table(
    "hooks",
    metadata,
    Column("project", String, primary_key=True),
    Column("secret", String),
)
deliveries = Table(
    "deliveries",
    metadata,
    Column("id", String, primary_key=True),
    Column("project", String, index=True),
    Column("event", String),
    Column("detail", String),
    Column("sent", Integer),
)
