"""Email challenges, password authentication and server-side OAuth code flows."""

import base64
import hashlib
import hmac
import logging
import os
import secrets
import time
import uuid
from typing import Literal
from urllib.parse import urlencode

import httpx
from argon2.exceptions import VerifyMismatchError
from cryptography.fernet import Fernet, InvalidToken
from email_validator import EmailNotValidError, validate_email
from fastapi import APIRouter, BackgroundTasks, HTTPException, Request, Response
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field
from sqlalchemy import delete, select, update
from sqlalchemy.exc import IntegrityError

from . import db, mail

router = APIRouter(prefix="/api")
ROOT = os.getenv("APP_ORIGIN", "http://localhost:3000").rstrip("/")
SECURE = os.getenv("COOKIE_SECURE") == "true"
# A missing secret gives the local single-process demo ephemeral keys.
SECRET = os.getenv("APP_SECRET") or secrets.token_urlsafe(48)
if SECURE and len(os.getenv("APP_SECRET", "")) < 32:
    raise RuntimeError(
        "Set a random APP_SECRET of at least 32 characters before enabling secure cookies"
    )
vault = Fernet(
    base64.urlsafe_b64encode(hashlib.sha256(("tokens:" + SECRET).encode()).digest())
)
C = db.challenges.c
U = db.users.c


def email_address(value):
    try:
        return validate_email(
            value.strip(), check_deliverability=False, allow_smtputf8=False
        ).normalized.lower()
    except EmailNotValidError as e:
        raise HTTPException(422, "Enter a valid email address.") from e


class Address(BaseModel):
    email: str = Field(max_length=254)


class Credentials(Address):
    password: str = Field(min_length=10, max_length=128)


class Register(Credentials):
    name: str = Field(min_length=1, max_length=80)


class Code(BaseModel):
    code: str = Field(pattern=r"^\d{6}$")
    password: str | None = Field(None, min_length=10, max_length=128)


class Preferences(BaseModel):
    activity: bool


def signature(handle, code):
    return hmac.digest(SECRET.encode(), (handle + ":" + code).encode(), "sha256").hex()


def challenge(email, purpose, details, response):
    if not os.getenv("SMTP_HOST"):
        raise HTTPException(503, "Configure SMTP to send verification emails.")
    now = int(time.time())
    handle = secrets.token_urlsafe(32)
    otp = f"{secrets.randbelow(1000000):06d}"
    with db.engine.begin() as c:
        c.execute(delete(db.challenges).where(C.created < now - 600))
        if c.scalar(
            select(C.id)
            .where(C.email == email, C.purpose == purpose, C.created > now - 60)
            .limit(1)
        ):
            raise HTTPException(429, "Wait one minute before requesting another code.")
        exists = c.scalar(select(U.id).where(U.email == email))

        allowed = purpose == "link" or bool(exists) == (purpose in ("reset", "signin"))
        c.execute(
            db.challenges.insert().values(
                id=db.digest(handle),
                email=email,
                purpose=purpose,
                created=now,
                details=details,
                tries=0,
                proof=signature(handle, otp) if allowed else "",
            )
        )
    # No DB connection stays open while talking to SMTP. Reserve the challenge
    # during delivery, then replace the prior code only after provider acceptance.
    key = db.digest(handle)
    try:
        if allowed:
            label = {
                "change": "Confirm your new email",
                "register": "Verify your email",
                "reset": "Reset your password",
                "signin": "Your sign-in code",
                "link": "Confirm sign-in with " + details.get("provider", ""),
            }[purpose]
            mail.send(
                email,
                label,
                f"{label}\n\nYour code is {otp}\n\nEnter this code in the browser that requested it. It expires in 10 minutes. If you did not request this, ignore this message.",
            )
        elif purpose == "register":
            mail.send(
                email,
                "Account already registered",
                "Someone requested a new account using your email. If that was you, log in or choose Forgot password.",
            )
        else:
            # Unknown addresses receive no email. A transport outage should still
            # produce the same error as a request for an existing address.
            mail.probe()
    except Exception as exc:
        with db.engine.begin() as c:
            c.execute(delete(db.challenges).where(C.id == key))
        logging.warning(
            "Verification SMTP failed (%s). %s", type(exc).__name__, mail.failure(exc)
        )
        raise HTTPException(
            503, "Email service unavailable. Check the SMTP settings or try again."
        ) from None
    with db.engine.begin() as c:
        c.execute(
            delete(db.challenges).where(
                C.email == email, C.purpose == purpose, C.id != key, C.created < now
            )
        )
    response.set_cookie(
        "cv_verify", handle, max_age=600, httponly=True, samesite="lax", secure=SECURE
    )
    return {"pending": True}


@router.post("/auth/register")
def register(body: Register, response: Response):
    name = body.name.strip()
    if not name or not name.isprintable():
        raise HTTPException(422, "Enter a valid name.")
    return challenge(
        email_address(body.email),
        "register",
        {"name": name, "hash": db.hasher.hash(body.password)},
        response,
    )


@router.post("/auth/code")
def email_login(body: Address, response: Response):
    return challenge(email_address(body.email), "signin", {}, response)


@router.post("/auth/forgot")
def forgot(body: Address, response: Response):
    return challenge(email_address(body.email), "reset", {}, response)


def handle_for(request):
    return request.cookies.get("cv_verify", "")


@router.get("/auth/pending")
def pending(request: Request):
    """Recover after refresh using the same HttpOnly browser binding."""
    handle = handle_for(request)
    if handle:
        now = int(time.time())
        with db.engine.connect() as c:
            row = c.execute(
                select(C.purpose, C.created).where(
                    C.id == db.digest(handle), C.created > now - 600
                )
            ).first()
        if row:
            return {
                "purpose": row.purpose,
                "resendIn": max(0, row.created + 60 - now),
                "expiresIn": row.created + 600 - now,
            }
    return {"purpose": None}


@router.post("/auth/resend")
def resend(request: Request, response: Response):
    with db.engine.connect() as c:
        row = c.execute(
            select(db.challenges).where(
                C.id == db.digest(handle_for(request)), C.created > time.time() - 600
            )
        ).first()
    if not row:
        raise HTTPException(410, "Request a new code from the first step.")
    return challenge(row.email, row.purpose, row.details, response)


def consume(handle, code, purpose):
    error = HTTPException(400, "Invalid or expired code. Request a new one if needed.")
    if not handle:
        raise error
    with db.engine.begin() as c:
        row = c.execute(
            update(db.challenges)
            .where(
                C.id == db.digest(handle),
                C.purpose == purpose,
                C.tries < 5,
                C.created > int(time.time()) - 600,
            )
            .values(tries=C.tries + 1)
            .returning(db.challenges)
        ).first()
        if (
            row
            and row.proof
            and hmac.compare_digest(row.proof, signature(handle, code))
        ):
            c.execute(delete(db.challenges).where(C.id == row.id))
            return row
    raise error


def new_user(c, email, password, name):
    owner = uuid.uuid4().hex
    c.execute(db.users.insert().values(id=owner, email=email, password=password))
    c.execute(db.profiles.insert().values(owner=owner, name=name, activity=1))
    return owner


def revoke(c, owner):
    c.execute(
        delete(db.grants).where(
            db.grants.c.session.in_(
                select(db.sessions.c.token).where(db.sessions.c.owner == owner)
            )
        )
    )
    c.execute(delete(db.sessions).where(db.sessions.c.owner == owner))


@router.post("/auth/verify/{purpose}")
def verify(
    purpose: Literal["register", "reset", "link", "signin"],
    body: Code,
    request: Request,
    response: Response,
    tasks: BackgroundTasks,
):
    if purpose == "reset" and not body.password:
        raise HTTPException(422, "Enter a new password.")
    row = consume(handle_for(request), body.code, purpose)
    response.delete_cookie("cv_verify")
    try:
        with db.engine.begin() as c:
            owner = c.scalar(select(U.id).where(U.email == row.email).with_for_update())
            if purpose == "reset":
                if not owner:
                    raise HTTPException(400, "Request a new password reset.")
                c.execute(
                    update(db.users)
                    .where(U.id == owner)
                    .values(password=db.hasher.hash(body.password))
                )
                revoke(c, owner)
                from .v6db import pending as waiting

                c.execute(delete(waiting).where(waiting.c.owner == owner))
                c.execute(delete(db.challenges).where(C.email == row.email))
                tasks.add_task(
                    mail.notify,
                    owner,
                    "Password changed",
                    "Your password changed and all sessions were signed out.",
                    True,
                )
                response.delete_cookie("cv")
                return {"reset": True}
            if purpose == "signin":
                if not owner:
                    raise HTTPException(400, "Request a new sign-in code.")
            elif purpose == "register":
                if owner:
                    raise HTTPException(409, "Account already exists.")
                owner = new_user(c, row.email, row.details["hash"], row.details["name"])
            else:
                if not owner:
                    owner = new_user(
                        c,
                        row.email,
                        db.hasher.hash(secrets.token_urlsafe(48)),
                        row.details["name"],
                    )
                c.execute(
                    db.social.insert().values(
                        subject=row.details["subject"], owner=owner
                    )
                )
    except IntegrityError:
        raise HTTPException(
            409, "This account has already been connected. Sign in again."
        ) from None
    from .security6 import require_factor

    if require_factor(owner, response):
        return {"factor": True}
    db.start_session(owner, request, response)
    tasks.add_task(
        mail.notify,
        owner,
        {
            "register": "Account verified",
            "signin": "New sign-in by email",
            "link": "Sign-in provider connected",
        }[purpose],
        "A new session was started for your account.",
        True,
    )
    return {"email": row.email}


@router.post("/auth/login")
def login(
    body: Credentials, request: Request, response: Response, tasks: BackgroundTasks
):
    email = email_address(body.email)
    with db.engine.connect() as c:
        row = c.execute(select(db.users).where(U.email == email)).first()
    try:
        db.hasher.verify(row.password if row else db.fake, body.password)
    except VerifyMismatchError:
        raise HTTPException(
            401,
            "Invalid email or password. Finish email verification or use Forgot password.",
        ) from None
    if not row:
        raise HTTPException(
            401,
            "Invalid email or password. Finish email verification or use Forgot password.",
        )
    from .security6 import require_factor

    if require_factor(row.id, response):
        return {"factor": True}
    db.start_session(row.id, request, response)
    tasks.add_task(
        mail.notify,
        row.id,
        "New sign-in",
        "A password sign-in just succeeded. If this was not you, reset your password immediately.",
        True,
    )
    return {"email": email}


@router.post("/preferences")
def preferences(body: Preferences, request: Request):
    u = db.identity(request)
    with db.engine.begin() as c:
        if not c.execute(
            update(db.profiles)
            .where(db.profiles.c.owner == u.id)
            .values(activity=int(body.activity))
        ).rowcount:
            c.execute(
                db.profiles.insert().values(
                    owner=u.id, name=u.email.split("@")[0], activity=int(body.activity)
                )
            )
    return {"activity": body.activity}


# Authentication is based on the provider's authenticated user-info endpoint.
# No ID token claims or user-supplied email addresses are trusted for linking.
PROVIDERS = {
    "google": (
        "https://accounts.google.com/o/oauth2/v2/auth",
        "https://oauth2.googleapis.com/token",
        "https://openidconnect.googleapis.com/v1/userinfo",
        "openid email profile",
    ),
    "microsoft": (
        "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
        "https://login.microsoftonline.com/common/oauth2/v2.0/token",
        "https://graph.microsoft.com/v1.0/me",
        "User.Read",
    ),
    "github": (
        "https://github.com/login/oauth/authorize",
        "https://github.com/login/oauth/access_token",
        "https://api.github.com/user",
        "read:user user:email",
    ),
}


def available():
    return [
        p
        for p in PROVIDERS
        if all(
            os.getenv(p.upper() + suffix) for suffix in ("_CLIENT_ID", "_CLIENT_SECRET")
        )
    ]


def sid(request):
    return db.digest(request.cookies.get("cv", ""))


def gh_token(request):
    with db.engine.connect() as c:
        value = c.scalar(
            select(db.grants.c.secret).where(db.grants.c.session == sid(request))
        )
    if not value:
        return None
    try:
        return vault.decrypt(value.encode()).decode()
    except InvalidToken:
        return None


@router.delete("/github/access")
def disconnect(request: Request, tasks: BackgroundTasks):
    u = db.identity(request)
    with db.engine.begin() as c:
        c.execute(delete(db.grants).where(db.grants.c.session == sid(request)))
    tasks.add_task(
        mail.notify,
        u.id,
        "GitHub disconnected",
        "The GitHub repository token was removed from this session.",
        True,
    )
    return {"ok": True}


def callback_url(provider):
    return ROOT + "/api/oauth/" + provider + "/callback"


@router.get("/oauth/{provider}/start")
def start(provider: str, request: Request, private: bool = False):
    if provider not in available():
        raise HTTPException(503, "Sign-in provider is not configured.")
    if private:
        db.identity(request)
        if provider != "github":
            raise HTTPException(400)
    state = secrets.token_urlsafe(32)
    verifier = secrets.token_urlsafe(64)
    challenge64 = (
        base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
        .decode()
        .rstrip("=")
    )
    url, _, _, scope = PROVIDERS[provider]
    with db.engine.begin() as c:
        c.execute(delete(db.flows).where(db.flows.c.expires < time.time()))
        c.execute(
            db.flows.insert().values(
                state=db.digest(state),
                provider=provider,
                verifier=verifier,
                binding=sid(request) if private else "",
                expires=int(time.time()) + 600,
            )
        )
    params = dict(
        response_type="code",
        client_id=os.environ[provider.upper() + "_CLIENT_ID"],
        redirect_uri=callback_url(provider),
        scope="repo read:user" if private else scope,
        state=state,
        code_challenge=challenge64,
        code_challenge_method="S256",
    )
    resp = RedirectResponse(url + "?" + urlencode(params), 303)
    resp.set_cookie(
        "cv_oauth", state, httponly=True, samesite="lax", max_age=600, secure=SECURE
    )
    return resp


def exchange(provider, code, verifier, private):
    _, endpoint, profile, _ = PROVIDERS[provider]
    with httpx.Client(
        headers={"Accept": "application/json"}, timeout=15, follow_redirects=False
    ) as client:
        res = (
            client.post(
                endpoint,
                data=dict(
                    grant_type="authorization_code",
                    client_id=os.environ[provider.upper() + "_CLIENT_ID"],
                    client_secret=os.environ[provider.upper() + "_CLIENT_SECRET"],
                    code=code,
                    redirect_uri=callback_url(provider),
                    code_verifier=verifier,
                ),
            )
            .raise_for_status()
            .json()
        )
        token = res["access_token"]
        auth = {"Authorization": "Bearer " + token}
        info = client.get(profile, headers=auth).raise_for_status().json()
        if private:
            if "repo" not in res.get("scope", "").replace(",", " ").split():
                raise ValueError()
            return info["login"], token
        if provider == "github":
            emails = (
                client.get("https://api.github.com/user/emails", headers=auth)
                .raise_for_status()
                .json()
            )
            email = next(
                (x["email"] for x in emails if x.get("primary") and x.get("verified")),
                "",
            )
        else:
            email = (
                info.get("email") or info.get("mail") or info.get("userPrincipalName")
            )
        subject = info.get("sub") or info.get("id")
        if not subject or not email:
            raise ValueError()
        return dict(
            subject=provider + ":" + str(subject),
            provider=provider,
            email=email_address(email),
            name=(info.get("displayName") or info.get("name") or email.split("@")[0])[
                :80
            ],
        )


@router.get("/oauth/{provider}/callback")
def callback(
    provider: str,
    request: Request,
    tasks: BackgroundTasks,
    code: str = "",
    state: str = "",
):
    fail = RedirectResponse(ROOT + "/#login/error", 303)
    if (
        not code
        or provider not in available()
        or not state
        or state != request.cookies.get("cv_oauth")
    ):
        return fail
    with db.engine.begin() as c:
        flow = c.execute(
            delete(db.flows)
            .where(
                db.flows.c.state == db.digest(state),
                db.flows.c.provider == provider,
                db.flows.c.expires > time.time(),
            )
            .returning(db.flows)
        ).first()
    if not flow:
        return fail
    resp = RedirectResponse(ROOT + ("/#app" if flow.binding else "/#desk"), 303)
    resp.delete_cookie("cv_oauth")
    try:
        if flow.binding:
            user = db.identity(request)
            if flow.binding != sid(request):
                return fail
            name, token = exchange(provider, code, flow.verifier, True)
            with db.engine.begin() as c:
                c.execute(delete(db.grants).where(db.grants.c.session == flow.binding))
                c.execute(
                    db.grants.insert().values(
                        session=flow.binding,
                        login=name,
                        secret=vault.encrypt(token.encode()).decode(),
                    )
                )
            tasks.add_task(
                mail.notify,
                user.id,
                "GitHub connected",
                "GitHub repository access was connected for this session.",
                True,
            )
            return resp
        info = exchange(provider, code, flow.verifier, False)
        with db.engine.connect() as c:
            owner = c.scalar(
                select(db.social.c.owner).where(db.social.c.subject == info["subject"])
            )
        if owner:
            from .security6 import require_factor

            if require_factor(owner, resp):
                resp.headers["location"] = ROOT + "/#factor"
                return resp
            db.start_session(owner, request, resp)
            tasks.add_task(
                mail.notify,
                owner,
                "New sign-in",
                "Signed in with " + provider + ".",
                True,
            )
        else:
            resp.headers["location"] = ROOT + "/#verify/link"
            challenge(info["email"], "link", info, resp)
        return resp
    except HTTPException as exc:
        if exc.status_code == 503:
            return RedirectResponse(ROOT + "/#login/mail", 303)
        return fail
    except (httpx.HTTPError, ValueError, TypeError, KeyError):
        return fail


def session_key(digest):
    return hmac.digest(SECRET.encode(), ("manage:" + digest).encode(), "sha256").hex()


@router.get("/sessions")
def list_sessions(request: Request):
    u = db.identity(request)
    S = db.sessions.c
    with db.engine.connect() as c:
        rows = c.execute(
            select(S.token, S.expires, db.devices.c.label)
            .outerjoin(db.devices)
            .where(S.owner == u.id, S.expires > time.time())
            .order_by(S.expires.desc())
        ).all()
    return [
        dict(
            id=session_key(r.token),
            current=r.token == sid(request),
            label=r.label or "Browser",
            created=r.expires - 604800,
            expires=r.expires,
        )
        for r in rows
    ]


@router.delete("/sessions/{key}")
def end_sessions(key: str, request: Request, tasks: BackgroundTasks):
    u = db.identity(request)
    S = db.sessions.c
    with db.engine.begin() as c:
        rows = c.scalars(
            select(S.token)
            .where(S.owner == u.id, S.token != sid(request), S.expires > time.time())
            .with_for_update()
        ).all()
        revoke_ids = [v for v in rows if key == "others" or session_key(v) == key]
        if not revoke_ids:
            raise HTTPException(404, "No matching session. Refresh the session list.")
        c.execute(delete(db.grants).where(db.grants.c.session.in_(revoke_ids)))
        c.execute(delete(db.devices).where(db.devices.c.session.in_(revoke_ids)))
        c.execute(delete(db.sessions).where(S.owner == u.id, S.token.in_(revoke_ids)))
    tasks.add_task(
        mail.notify,
        u.id,
        "Sessions signed out",
        f"{len(revoke_ids)} other session(s) were signed out from your account.",
        True,
    )
    return dict(removed=len(revoke_ids))
