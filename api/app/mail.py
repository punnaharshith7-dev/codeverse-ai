"""Transactional mail. In development use a private SMTP catcher, never a code in the API."""

from contextlib import contextmanager
import base64
import logging
from html import escape
import os
import smtplib
import ssl
import time
from email.message import EmailMessage
from email.utils import formatdate, make_msgid

import httpx
from sqlalchemy import select

from . import db


LOCAL = {"localhost", "127.0.0.1", "mailpit"}


class GmailSettingsError(ValueError):
    pass


def gmail_api():
    return bool(
        os.getenv("GMAIL_REFRESH_TOKEN", "").strip()
        and os.getenv("GOOGLE_CLIENT_ID", "").strip()
        and os.getenv("GOOGLE_CLIENT_SECRET", "").strip()
    )


def mode():
    if gmail_api():
        return "smtp"
    host = os.getenv("SMTP_HOST", "").strip().lower()
    if not host:
        return "missing"
    if host in LOCAL and os.getenv("SMTP_SECURITY", "").lower() == "plain":
        return "local"
    return "smtp"


def configured():
    return mode() != "missing"


def failure(exc):
    # Do not surface provider responses, addresses, codes or credentials.
    if isinstance(exc, GmailSettingsError):
        return (
            str(exc)
            or "Gmail needs the full sender address and a 16-character Google App Password."
        )
    if isinstance(exc, httpx.HTTPStatusError):
        return "Gmail API rejected the request. Check the OAuth token, sender address and Gmail API status."
    if isinstance(exc, httpx.HTTPError):
        return "Could not reach the Gmail API. Check network availability."
    if isinstance(exc, smtplib.SMTPAuthenticationError):
        return "SMTP authentication failed. Check the SMTP username and password."
    if isinstance(exc, smtplib.SMTPSenderRefused):
        return "SMTP rejected the sender. Check the authorized From address."
    if isinstance(exc, smtplib.SMTPRecipientsRefused):
        return "SMTP rejected the destination. Check the email address."
    if isinstance(exc, (ssl.SSLError, smtplib.SMTPNotSupportedError)):
        return (
            "SMTP TLS negotiation failed. Check the port, encryption and certificate."
        )
    if isinstance(exc, (ValueError, KeyError, OverflowError)):
        return "Invalid SMTP configuration. Check the host, port, encryption, sender and credentials."
    if isinstance(exc, smtplib.SMTPResponseException):
        return "The SMTP provider rejected the message. Check sending permissions and limits."
    return "Could not reach the SMTP server. Check the host, port and service availability."


def sender():
    value = os.getenv("SMTP_FROM", "Codeverse <accounts@codeverse.local>").strip()
    msg = EmailMessage()
    if (
        gmail_api()
        or os.getenv("SMTP_HOST", "").strip().lower() == "smtp.gmail.com"
    ) and value in (
        "",
        "Codeverse <accounts@codeverse.local>",
    ):
        value = "Codeverse <" + os.getenv("SMTP_USER", "").strip() + ">"
    msg["From"] = value
    header = msg["From"]
    if header.defects or len(header.addresses) != 1 or not header.addresses[0].domain:
        raise ValueError("Invalid sender")
    if mode() == "smtp" and header.addresses[0].domain.lower().endswith(".local"):
        raise ValueError("Set a provider-authorized SMTP_FROM")
    return value


@contextmanager
def connection():
    host = os.getenv("SMTP_HOST", "").strip().lower()
    transport = os.getenv("SMTP_SECURITY", "starttls").strip().lower()
    port = int(os.getenv("SMTP_PORT", "465" if transport == "ssl" else "587"))
    user = os.getenv("SMTP_USER", "").strip()
    password = os.getenv("SMTP_PASSWORD", "")
    if host == "smtp.gmail.com":
        password = "".join(password.split())
        if not user or len(password) != 16:
            raise GmailSettingsError()
    if not host or not 1 <= port <= 65535 or bool(user) != bool(password):
        raise ValueError("Invalid SMTP settings")
    if transport == "plain" and (host not in LOCAL or user):
        raise ValueError("Plain SMTP is for a local catcher only")
    if transport not in ("plain", "starttls", "ssl") or (
        port == 465 and transport != "ssl"
    ):
        raise ValueError("Invalid SMTP transport")
    sender()
    context = ssl.create_default_context()
    client = (
        smtplib.SMTP_SSL(host, port, timeout=8, context=context)
        if transport == "ssl"
        else smtplib.SMTP(host, port, timeout=8)
    )
    try:
        if transport == "starttls":
            client.starttls(context=context)
        if user:
            client.login(user, password)
        yield client
    finally:
        # A disconnect during QUIT must not invalidate an already accepted code.
        try:
            client.quit()
        except OSError:
            pass
        finally:
            client.close()


def gmail_token():
    resp = httpx.post(
        "https://oauth2.googleapis.com/token",
        data={
            "client_id": os.getenv("GOOGLE_CLIENT_ID", "").strip(),
            "client_secret": os.getenv("GOOGLE_CLIENT_SECRET", "").strip(),
            "refresh_token": os.getenv("GMAIL_REFRESH_TOKEN", "").strip(),
            "grant_type": "refresh_token",
        },
        timeout=10,
    )
    resp.raise_for_status()
    token = resp.json().get("access_token")
    if not token:
        raise GmailSettingsError("Gmail API did not return an access token.")
    return token


def build(to, title, text):
    msg = EmailMessage()
    msg["From"] = sender()
    msg["To"] = to
    msg["Subject"] = "Codeverse · " + title
    msg["Date"] = formatdate(localtime=False)
    msg["Message-ID"] = make_msgid(domain=msg["From"].addresses[0].domain)
    msg.set_content(
        "CODEVERSE\nSee Beyond the Code.\n\n"
        + text
        + "\n\nIf this was unexpected, check your account and contact your administrator. Never share a sign-in code."
    )
    content = escape(text).replace("\n", "<br>")
    msg.add_alternative(
        f'<div style="background:#100b20;color:#f6f1ff;padding:32px;font:16px/1.6 Arial"><strong style="color:#bc99ff;letter-spacing:3px">CODEVERSE</strong><h2>{escape(title)}</h2><p>{content}</p><small>Never share sign-in codes. Contact your administrator about unexpected activity.</small></div>',
        subtype="html",
    )
    return msg


def probe():
    """Check the same transport, credentials and TLS without sending a message."""
    if gmail_api():
        sender()
        gmail_token()
        return
    with connection() as client:
        status, _ = client.noop()
        if status != 250:
            raise smtplib.SMTPResponseException(status, b"SMTP check failed")


def send(to, title, text):
    msg = build(to, title, text)
    if gmail_api():
        token = gmail_token()
        raw = base64.urlsafe_b64encode(msg.as_bytes()).decode("ascii")
        resp = httpx.post(
            "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
            headers={"Authorization": "Bearer " + token},
            json={"raw": raw},
            timeout=10,
        )
        resp.raise_for_status()
        return
    with connection() as client:
        client.send_message(msg)


def deliver(to, title, text):
    for attempt in range(2):
        try:
            send(to, title, text)
            return
        except Exception as exc:
            if attempt:
                logging.warning("SMTP delivery failed (%s)", type(exc).__name__)
            else:
                time.sleep(0.4)


def notify(owner, title, text, security=False):
    from .v6db import alert

    with db.engine.begin() as c:
        email = c.scalar(select(db.users.c.email).where(db.users.c.id == owner))
        enabled = c.scalar(
            select(db.profiles.c.activity).where(db.profiles.c.owner == owner)
        )
        if email:
            alert(c, owner, title, text)
    if email and (security or enabled != 0):
        deliver(email, title, text)


if __name__ == "__main__":
    try:
        probe()
    except Exception as exc:
        raise SystemExit(failure(exc)) from None
    if mode() == "local":
        print(
            "Connected to the local SMTP catcher. Check Mailpit on port 8025. No message sent."
        )
    else:
        print("SMTP connection and configured authentication passed. No message sent.")
