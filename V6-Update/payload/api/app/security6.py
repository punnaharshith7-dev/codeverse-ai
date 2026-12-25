"""Account security controls. Secrets never enter the analytics or profile records."""

import os, base64, secrets
import pyotp
from fastapi import APIRouter, Request, Response, HTTPException, BackgroundTasks
from pydantic import BaseModel, Field
from sqlalchemy import select, delete, update
from sqlalchemy.exc import IntegrityError
from argon2.exceptions import VerifyMismatchError
from . import db, accounts, mail, v6db as tables
from .v6db import now, factors, pending
from .profile6 import qr
from .ingest import Invalid

router = APIRouter(prefix="/api/auth")
F = factors.c
D = pending.c


class Credentials(BaseModel):
    password: str = Field("", max_length=128)
    newPassword: str = Field("", max_length=128)
    code: str = Field("", max_length=48)
    email: str = Field("", max_length=254)


def authenticate(user, password):
    with db.engine.connect() as c:
        hashed = c.scalar(select(db.users.c.password).where(db.users.c.id == user))
    try:
        db.hasher.verify(hashed, password)
    except VerifyMismatchError:
        raise HTTPException(
            403,
            "Check your current password. If you joined via OAuth, use Forgot password first.",
        ) from None


def protect(secret):
    return accounts.vault.encrypt(secret.encode()).decode()


def reveal(secret):
    try:
        return accounts.vault.decrypt(secret.encode()).decode()
    except accounts.InvalidToken:
        raise Invalid("Restore the original APP_SECRET.") from None


def enabled(user):
    with db.engine.connect() as c:
        return bool(c.scalar(select(F.owner).where(F.owner == user)))


def stage(owner, kind, handle, data):
    with db.engine.begin() as c:
        c.execute(
            delete(pending).where((D.expires < now()) | (D.id == db.digest(handle)))
        )
        c.execute(
            pending.insert().values(
                id=db.digest(handle),
                owner=owner,
                kind=kind,
                expires=now() + 300,
                tries=0,
                data=data,
            )
        )


def require_factor(owner, response):
    if not enabled(owner):
        return False
    handle = secrets.token_urlsafe(32)
    stage(owner, "factor", handle, {})
    response.set_cookie(
        "cv_factor",
        handle,
        httponly=True,
        secure=accounts.SECURE,
        samesite="lax",
        max_age=300,
    )
    return True


def check_second(c, user, value):
    row = c.execute(select(factors).where(F.owner == user).with_for_update()).first()
    if not row:
        return False
    value = value.strip().replace(" ", "")
    update_values = {}
    digest = db.digest(value)
    if len(value) >= 16 and digest in row.recovery:
        update_values["recovery"] = [d for d in row.recovery if d != digest]
    elif len(value) == 6 and value.isascii() and value.isdigit():
        otp = pyotp.TOTP(reveal(row.secret))
        step = now() // 30
        for n in [step, step - 1, step + 1]:
            if n > row.last and otp.verify(value, for_time=n * 30):
                update_values["last"] = n
                break
    if not update_values:
        return False
    c.execute(update(factors).where(F.owner == user).values(**update_values))
    return True


@router.post("/factor")
def verify_factor(
    body: Credentials, request: Request, response: Response, tasks: BackgroundTasks
):
    handle = db.digest(request.cookies.get("cv_factor", ""))
    with db.engine.begin() as c:
        row = c.execute(
            update(pending)
            .where(D.id == handle, D.kind == "factor", D.expires > now(), D.tries < 5)
            .values(tries=D.tries + 1)
            .returning(pending)
        ).first()
        valid = row and check_second(c, row.owner, body.code)
        if valid:
            c.execute(delete(pending).where(D.id == handle))
    if not valid:
        raise HTTPException(
            400, "Invalid or expired second factor. Use a fresh code or sign in again."
        )
    response.delete_cookie("cv_factor")
    db.start_session(row.owner, request, response)
    tasks.add_task(
        mail.notify,
        row.owner,
        "New sign-in",
        "Sign-in completed using your second factor.",
        True,
    )
    return {"ok": True}


@router.get("/security")
def status(request: Request):
    return {"enabled": enabled(db.identity(request).id)}


@router.post("/security/setup")
def setup(body: Credentials, request: Request):
    u = db.identity(request)
    authenticate(u.id, body.password)
    if enabled(u.id):
        raise Invalid("An authenticator is already active.")
    if len(os.getenv("APP_SECRET", "")) < 32:
        raise Invalid(
            "Configure a persistent APP_SECRET before enabling an authenticator."
        )
    secret = pyotp.random_base32()
    stage(u.id, "setup", accounts.sid(request), {"secret": protect(secret)})
    return {"secret": secret}


def staged(c, request, user):
    row = c.execute(
        select(pending).where(
            D.owner == user,
            D.kind == "setup",
            D.id == db.digest(accounts.sid(request)),
            D.expires > now(),
        )
    ).first()
    if not row:
        raise Invalid("Start authenticator setup again.")
    return row.data["secret"]


@router.get("/security/qr")
def otp_qr(request: Request):
    u = db.identity(request)
    with db.engine.connect() as c:
        secret = staged(c, request, u.id)
    return qr(
        pyotp.TOTP(reveal(secret)).provisioning_uri(u.email, issuer_name="Codeverse")
    )


@router.post("/security/activate")
def activate(body: Credentials, request: Request, tasks: BackgroundTasks):
    user = db.identity(request).id
    codes = [secrets.token_hex(10) for _ in range(8)]
    with db.engine.begin() as c:
        secret = staged(c, request, user)
        if not body.code.isascii() or not pyotp.TOTP(reveal(secret)).verify(body.code):
            raise Invalid("Check the current authenticator code.")
        if c.scalar(select(F.owner).where(F.owner == user)):
            raise Invalid("Already active.")
        c.execute(
            factors.insert().values(
                owner=user,
                secret=secret,
                last=now() // 30,
                recovery=[db.digest(v) for v in codes],
            )
        )
        c.execute(delete(pending).where(D.owner == user))
        old = select(db.sessions.c.token).where(
            db.sessions.c.owner == user, db.sessions.c.token != accounts.sid(request)
        )
        c.execute(delete(db.grants).where(db.grants.c.session.in_(old)))
        c.execute(
            delete(db.sessions).where(
                db.sessions.c.owner == user,
                db.sessions.c.token != accounts.sid(request),
            )
        )
    tasks.add_task(
        mail.notify,
        user,
        "Authenticator enabled",
        "Other sessions were signed out. Keep your recovery codes private.",
        True,
    )
    return {"codes": codes}


@router.post("/security/disable")
def disable(body: Credentials, request: Request, tasks: BackgroundTasks):
    u = db.identity(request)
    authenticate(u.id, body.password)
    with db.engine.begin() as c:
        if not check_second(c, u.id, body.code):
            raise Invalid("Enter a fresh authenticator or recovery code.")
        c.execute(delete(factors).where(F.owner == u.id))
        c.execute(delete(pending).where(D.owner == u.id))
    tasks.add_task(
        mail.notify,
        u.id,
        "Authenticator removed",
        "Two-step sign-in has been disabled.",
        True,
    )
    return {"ok": True}


def revoke(c, user):
    accounts.revoke(c, user.id)
    c.execute(delete(pending).where(D.owner == user.id))
    c.execute(delete(db.challenges).where(db.challenges.c.email == user.email))


@router.post("/security/password")
def password(
    body: Credentials, request: Request, response: Response, tasks: BackgroundTasks
):
    u = db.identity(request)
    authenticate(u.id, body.password)
    if len(body.newPassword) < 10:
        raise Invalid("Use at least 10 characters.")
    with db.engine.begin() as c:
        c.execute(
            update(db.users)
            .where(db.users.c.id == u.id)
            .values(password=db.hasher.hash(body.newPassword))
        )
        revoke(c, u)
    response.delete_cookie("cv")
    tasks.add_task(
        mail.notify,
        u.id,
        "Password changed",
        "All sessions have been signed out.",
        True,
    )
    return {"signedOut": True}


@router.post("/security/email")
def change(
    body: Credentials, request: Request, response: Response, tasks: BackgroundTasks
):
    u = db.identity(request)
    authenticate(u.id, body.password)
    if not body.code:
        address = accounts.email_address(body.email)
        if address == u.email:
            raise Invalid("Choose a different address.")
        return accounts.challenge(
            address,
            "change",
            {"owner": u.id, "session": accounts.sid(request)},
            response,
        )
    row = accounts.consume(accounts.handle_for(request), body.code, "change")
    if row.details != {"owner": u.id, "session": accounts.sid(request)}:
        raise Invalid("Use the same account and browser.")
    try:
        with db.engine.begin() as c:
            c.execute(
                update(db.users).where(db.users.c.id == u.id).values(email=row.email)
            )
            revoke(c, u)
            c.execute(delete(db.challenges).where(db.challenges.c.email == row.email))
    except IntegrityError:
        raise Invalid("Email change unavailable.") from None
    response.delete_cookie("cv_verify")
    response.delete_cookie("cv")
    tasks.add_task(
        mail.deliver, u.email, "Email changed", "Your sign-in email was changed."
    )
    tasks.add_task(
        mail.notify,
        u.id,
        "Email verified",
        "Your browser sessions have been signed out.",
        True,
    )
    return {"signedOut": True}


@router.post("/security/export")
def export_data(body: Credentials, request: Request):
    u = db.identity(request)
    authenticate(u.id, body.password)
    with db.engine.connect() as c:
        result = {
            "email": u.email,
            "projects": c.scalars(
                select(db.projects.c.data).where(db.projects.c.owner == u.id)
            ).all(),
            "media": {
                r.kind: base64.b64encode(r.body).decode()
                for r in c.execute(
                    select(tables.assets).where(tables.assets.c.owner == u.id)
                )
            },
        }
        for t in (
            tables.people,
            tables.library,
            tables.awards,
            tables.practice,
            tables.alerts,
            db.profiles,
            db.messages,
        ):
            result[t.name] = [
                dict(r)
                for r in c.execute(select(t).where(t.c.owner == u.id)).mappings()
            ]
    return result


@router.post("/security/delete")
def erase(body: Credentials, request: Request, response: Response):
    u = db.identity(request)
    authenticate(u.id, body.password)
    if body.email != u.email:
        raise Invalid("Enter your account email to confirm.")
    with db.engine.begin() as c:
        if c.scalar(select(F.owner).where(F.owner == u.id)) and not check_second(
            c, u.id, body.code
        ):
            raise Invalid("A second factor is required.")
        revoke(c, u)
        ids = select(db.projects.c.id).where(db.projects.c.owner == u.id)
        for t in (db.members, db.messages, db.presence, db.hooks, db.deliveries):
            c.execute(delete(t).where(t.c.project.in_(ids)))
        for t in (
            db.members,
            db.messages,
            db.presence,
            db.social,
            db.profiles,
            db.projects,
            tables.people,
            tables.assets,
            tables.awards,
            tables.practice,
            tables.alerts,
            tables.weekly,
            factors,
            tables.library,
        ):
            c.execute(delete(t).where(t.c.owner == u.id))
        c.execute(delete(db.users).where(db.users.c.id == u.id))
    response.delete_cookie("cv")
    return {"signedOut": True}
