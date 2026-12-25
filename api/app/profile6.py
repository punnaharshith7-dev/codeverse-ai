"""Owner-only profile, library and opt-in publication routes."""

import io, re, datetime as dt, os
from typing import Literal
from urllib.parse import urlsplit
from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field, ConfigDict
from sqlalchemy import select, delete, update
from sqlalchemy.exc import IntegrityError
import qrcode
from PIL import Image, ImageOps
from . import db, metrics6
from .v6db import people, assets, alerts, library, practice, awards, earn
from .ingest import Invalid

router = APIRouter(prefix="/api")
P = db.projects.c
FIELDS = set(
    "name bio phone birthday gender pronouns city state country language zone university degree department specialization semester graduation cgpa scale certificates achievements courses role experience skills languages frameworks databases cloud tools interests goals roles internships employment availability github linkedin leetcode codechef codeforces hackerrank portfolio website accent".split()
)
URLS = set(
    "github linkedin leetcode codechef codeforces hackerrank portfolio website".split()
)
PUBLIC = (
    set(
        "name role bio skills languages frameworks degree university employment experience availability avatar cover resume projects awards".split()
    )
    | URLS
)


def get_person(c, user):
    return c.execute(select(people).where(people.c.owner == user)).first()


def require(c, user, key):
    data = c.scalar(select(P.data).where(P.owner == user, P.id == key))
    if not data:
        raise HTTPException(404, "Snapshot unavailable.")
    return data


class Profile(BaseModel):
    model_config = ConfigDict(extra="forbid")
    handle: str = ""
    fields: dict[str, str]
    visible: list[str] = Field(default_factory=list, max_length=36)
    publish: bool = False
    digest: bool = False
    complete: bool = True


@router.post("/desk/profile")
def put_profile(body: Profile, request: Request):
    u = db.identity(request)
    handle = body.handle.strip().lower()
    if (handle or body.publish) and not re.fullmatch("[a-z][a-z0-9_-]{2,29}", handle):
        raise Invalid(
            "Use a username starting with a letter, with 3–30 letters, numbers, underscores or hyphens."
        )
    f = {k: v.strip() for k, v in body.fields.items() if v.strip()}
    if not set(f) <= FIELDS or not set(body.visible) <= PUBLIC:
        raise Invalid("Unknown profile field.")
    if any(
        len(v)
        > (
            1800
            if k
            in [
                "employment",
                "bio",
                "internships",
                "achievements",
                "courses",
                "certificates",
            ]
            else 350
        )
        for k, v in f.items()
    ):
        raise Invalid("Shorten the longest field.")
    if len(f.get("name", "")) > 80:
        raise Invalid("Use a display name of up to 80 characters.")
    for k in URLS & f.keys():
        try:
            url = urlsplit(f[k])
            if (
                url.scheme != "https"
                or not url.hostname
                or url.username
                or url.password
                or "\\" in f[k]
            ):
                raise ValueError()
        except ValueError:
            raise Invalid("Use a complete HTTPS link for " + k)
    if "birthday" in f:
        try:
            if dt.date.fromisoformat(f["birthday"]) > dt.date.today():
                raise ValueError()
        except ValueError:
            raise Invalid("Enter a valid birth date.")
    if f.get("accent", "violet") not in ("violet", "cyan", "rose", "amber"):
        raise Invalid("Unknown accent.")
    config = dict(
        visible=sorted(set(body.visible)),
        publish=body.publish,
        digest=body.digest,
        complete=body.complete,
    )
    try:
        with db.engine.begin() as c:
            old = get_person(c, u.id)
            data = dict(handle=handle or None, fields=f, options=config)
            if old:
                c.execute(update(people).where(people.c.owner == u.id).values(**data))
            else:
                c.execute(people.insert().values(owner=u.id, **data))
            if f.get("name"):
                c.execute(
                    update(db.profiles)
                    .where(db.profiles.c.owner == u.id)
                    .values(name=f["name"])
                )
            if handle and f.get("skills") and f.get("bio"):
                earn(c, u.id, "Developer identity")
    except IntegrityError:
        raise HTTPException(409, "Username is already taken.") from None
    return {"ok": True}


@router.get("/desk")
def desk(request: Request):
    user = db.identity(request)
    uid = user.id
    with db.engine.begin() as c:
        person = get_person(c, uid)
        settings = person.options if person else {}
        rows = []
        for r in c.execute(
            select(P.id, P.name, P.created)
            .where(P.owner == uid)
            .order_by(P.created.desc())
        ).all():
            meta = c.execute(
                select(library).where(library.c.project == r.id, library.c.owner == uid)
            ).first()
            if not meta:
                summary = metrics6.metrics(require(c, uid, r.id))
                from sqlalchemy.dialects import sqlite, postgresql

                dialect = sqlite if c.dialect.name == "sqlite" else postgresql
                c.execute(
                    dialect.insert(library)
                    .values(
                        owner=uid, project=r.id, summary=summary, settings={}, opened=0
                    )
                    .on_conflict_do_nothing()
                )
            rows.append(
                dict(
                    id=r.id,
                    name=r.name,
                    created=r.created,
                    meta=meta.settings if meta else {},
                    opened=meta.opened if meta else 0,
                    stats=meta.summary if meta else summary,
                )
            )
        if rows:
            earn(c, uid, "First universe")
        if len(set(k for r in rows for k in r["stats"]["langs"])) >= 3:
            earn(c, uid, "Polyglot developer")
        if len(set(r["stats"]["dna"] for r in rows)) >= 3:
            earn(c, uid, "Repository explorer")
        if any(
            r["stats"]["files"] >= 10
            and r["stats"]["edges"] >= 10
            and not r["stats"]["cycles"]
            for r in rows
        ):
            earn(c, uid, "Repository architect")
        return dict(
            handle=person.handle or "" if person else "",
            fields=person.fields if person else {},
            options=settings,
            rows=rows,
            assets=c.scalars(select(assets.c.kind).where(assets.c.owner == uid)).all(),
            linked=[
                v.split(":")[0]
                for v in c.scalars(
                    select(db.social.c.subject).where(db.social.c.owner == uid)
                )
            ],
            awards=[
                dict(r)
                for r in c.execute(
                    select(awards.c.title, awards.c.created).where(
                        awards.c.owner == uid
                    )
                ).mappings()
            ],
            alerts=[
                dict(r)
                for r in c.execute(
                    select(alerts)
                    .where(alerts.c.owner == uid)
                    .order_by(alerts.c.created.desc())
                    .limit(100)
                ).mappings()
            ],
            interviews=[
                dict(r)
                for r in c.execute(
                    select(practice)
                    .where(practice.c.owner == uid)
                    .order_by(practice.c.created.desc())
                    .limit(50)
                ).mappings()
            ],
        )


class Settings(BaseModel):
    alias: str = Field("", max_length=100)
    collection: str = Field("", max_length=60)
    tags: str = Field("", max_length=200)
    notes: str = Field("", max_length=2000)
    pin: bool = False
    favorite: bool = False
    archived: bool = False
    showcase: bool = False
    autoScan: bool = False
    description: str = Field("", max_length=500)


class Bulk(BaseModel):
    ids: list[str] = Field(min_length=1, max_length=15)
    changes: dict[str, str | bool]


@router.post("/desk/library")
def organize(body: Bulk, request: Request):
    uid = db.identity(request).id
    with db.engine.begin() as c:
        for key in set(body.ids):
            row = c.execute(
                select(library)
                .where(library.c.owner == uid, library.c.project == key)
                .with_for_update()
            ).first()
            if not row:
                raise HTTPException(
                    404, "Open your library to refresh the snapshot list."
                )
            try:
                s = Settings(**{**row.settings, **body.changes})
            except ValueError:
                raise Invalid("Check label, notes and collection lengths.")
            if s.showcase and not s.alias.strip():
                raise Invalid("Choose an explicit display title before sharing.")
            if s.autoScan and (not row.summary["repo"] or row.summary["private"]):
                raise Invalid("Automatic rescanning requires a public GitHub snapshot.")
            c.execute(
                update(library)
                .where(library.c.project == key)
                .values(settings=s.model_dump())
            )
    return {"ok": True}


@router.post("/desk/read")
def read_alerts(request: Request):
    with db.engine.begin() as c:
        c.execute(
            update(alerts)
            .where(alerts.c.owner == db.identity(request).id)
            .values(seen=1)
        )
    return {"ok": True}


class Pair(BaseModel):
    ids: list[str] = Field(min_length=1, max_length=2)


@router.post("/desk/clones")
def find_copies(body: Pair, request: Request):
    uid = db.identity(request).id
    with db.engine.connect() as c:
        projects = [require(c, uid, key) for key in dict.fromkeys(body.ids)]
    from .main import capacity

    with capacity():
        return metrics6.clones(projects)


Kind = Literal["avatar", "cover", "resume"]


@router.post("/desk/media/{kind}")
async def media(kind: Kind, request: Request):
    from starlette.concurrency import run_in_threadpool

    uid = (await run_in_threadpool(db.identity, request)).id
    raw = await request.body()

    def process():
        if len(raw) > 1024**2:
            raise Invalid("Upload up to 1 MiB.")
        try:
            if kind == "resume":
                if (
                    not raw.startswith(b"%PDF-")
                    or not raw.rstrip().endswith(b"%%EOF")
                    or re.search(
                        rb"/(JS|JavaScript|Launch|OpenAction|EmbeddedFile|RichMedia|AA)\b",
                        raw,
                    )
                ):
                    raise ValueError()
                from pypdf import PdfReader

                pdf = PdfReader(io.BytesIO(raw), strict=True)
                if pdf.is_encrypted or not 1 <= len(pdf.pages) <= 12:
                    raise ValueError()
                result = raw
            else:
                with Image.open(io.BytesIO(raw), formats=["JPEG", "PNG", "WEBP"]) as im:
                    if im.width * im.height > 8_000_000:
                        raise ValueError()
                    output = io.BytesIO()
                    ImageOps.fit(
                        im.convert("RGB"),
                        (420, 420) if kind == "avatar" else (1440, 480),
                    ).save(output, "JPEG", quality=88)
                    result = output.getvalue()
        except Exception:
            raise Invalid(
                "Use a valid JPG, PNG, WebP or a plain unencrypted PDF of 1–12 pages."
            ) from None
        with db.engine.begin() as c:
            c.execute(
                delete(assets).where(assets.c.owner == uid, assets.c.kind == kind)
            )
            c.execute(assets.insert().values(owner=uid, kind=kind, body=result))
        return {"ok": True}

    return await run_in_threadpool(process)


@router.delete("/desk/media/{kind}")
def clear_asset(kind: Kind, request: Request):
    uid = db.identity(request).id
    with db.engine.begin() as c:
        c.execute(delete(assets).where(assets.c.owner == uid, assets.c.kind == kind))
    return {"ok": True}


def public_person(c, handle):
    row = c.execute(select(people).where(people.c.handle == handle)).first()
    if not row or not row.options.get("publish"):
        raise HTTPException(404, "Profile is private or unavailable.")
    return row


@router.get("/desk/media/{kind}")
def download(kind: Kind, request: Request, handle: str = ""):
    with db.engine.connect() as c:
        if handle:
            p = public_person(c, handle)
            if kind not in p.options["visible"]:
                raise HTTPException(404)
            uid = p.owner
        else:
            uid = db.identity(request).id
        data = c.scalar(
            select(assets.c.body).where(assets.c.owner == uid, assets.c.kind == kind)
        )
    if not data:
        raise HTTPException(404)
    return Response(
        data,
        media_type="application/pdf" if kind == "resume" else "image/jpeg",
        headers={
            "Content-Disposition": 'attachment; filename="resume.pdf"'
            if kind == "resume"
            else "inline",
            "Content-Security-Policy": "default-src 'none'; sandbox",
        },
    )


def qr(text):
    out = io.BytesIO()
    qrcode.make(text).save(out, format="PNG")
    return Response(out.getvalue(), media_type="image/png")


@router.get("/portfolio/{handle}/qr")
def share_qr(handle: str):
    with db.engine.connect() as c:
        public_person(c, handle)
    return qr(
        os.getenv("APP_ORIGIN", "http://localhost:3000").rstrip("/") + "/#u/" + handle
    )


@router.get("/portfolio/{handle}")
def portfolio(handle: str):
    with db.engine.connect() as c:
        p = public_person(c, handle)
        visible = set(p.options["visible"]) & PUBLIC
        projects = []
        if "projects" in visible:
            for r in c.execute(select(library).where(library.c.owner == p.owner)):
                if r.settings.get("showcase") and not r.settings.get("archived"):
                    projects.append(
                        dict(
                            name=r.settings["alias"],
                            description=r.settings["description"],
                            files=r.summary["files"],
                            langs=r.summary["langs"],
                        )
                    )
        return dict(
            handle=handle,
            fields={k: v for k, v in p.fields.items() if k in visible},
            projects=projects,
            awards=c.scalars(
                select(awards.c.title).where(awards.c.owner == p.owner)
            ).all()
            if "awards" in visible
            else [],
            assets=[
                k
                for k in c.scalars(
                    select(assets.c.kind).where(assets.c.owner == p.owner)
                )
                if k in visible
            ],
        )
