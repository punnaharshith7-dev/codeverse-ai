"""Test authenticated SMTP over both encrypted transports using a loopback-only server."""

import datetime as dt
import ipaddress
import secrets
import smtplib
import socket
import ssl
from email import message_from_bytes, policy

import pytest
from aiosmtpd.controller import Controller
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID

from app import mail


def test_no_plaintext_credentials(monkeypatch):
    monkeypatch.setenv("SMTP_HOST", "127.0.0.1")
    monkeypatch.setenv("SMTP_SECURITY", "plain")
    monkeypatch.setenv("SMTP_USER", "sender@example.org")
    monkeypatch.setenv("SMTP_PASSWORD", "local-test")
    with pytest.raises(ValueError):
        mail.probe()


def test_gmail_settings(monkeypatch):
    monkeypatch.setenv("SMTP_HOST", "smtp.gmail.com")
    monkeypatch.setenv("SMTP_SECURITY", "starttls")
    monkeypatch.setenv("SMTP_PORT", "587")
    monkeypatch.setenv("SMTP_USER", "sender@gmail.com")
    monkeypatch.setenv("SMTP_FROM", "Codeverse <sender@gmail.com>")
    monkeypatch.setenv("SMTP_PASSWORD", "abcd efgh ijkl mnop")
    calls = []

    class Fake:
        def __init__(self, host, port, **kw):
            calls.append((host, port))

        def starttls(self, context):
            assert context.check_hostname
            calls.append("tls")

        def login(self, user, password):
            assert password == "abcdefghijklmnop"
            calls.append(user)

        def quit(self):
            pass

        def close(self):
            pass

        def noop(self):
            return (250, b"OK")

    monkeypatch.setattr(smtplib, "SMTP", Fake)
    mail.probe()
    assert calls == [("smtp.gmail.com", 587), "tls", "sender@gmail.com"]


def local_tls(tmp_path, monkeypatch):
    now = dt.datetime.now(dt.timezone.utc)
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "localhost")])
    cert = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - dt.timedelta(minutes=1))
        .not_valid_after(now + dt.timedelta(hours=1))
        .add_extension(
            x509.SubjectAlternativeName(
                [x509.IPAddress(ipaddress.ip_address("127.0.0.1"))]
            ),
            critical=False,
        )
        .add_extension(x509.BasicConstraints(ca=True, path_length=None), critical=True)
        .sign(key, hashes.SHA256())
    )
    ca = tmp_path / "test.pem"
    ca.write_bytes(cert.public_bytes(serialization.Encoding.PEM))
    secret = tmp_path / "test.key"
    secret.write_bytes(
        key.private_bytes(
            serialization.Encoding.PEM,
            serialization.PrivateFormat.PKCS8,
            serialization.NoEncryption(),
        )
    )
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(ca, secret)
    monkeypatch.setenv("SSL_CERT_FILE", str(ca))
    return ctx


@pytest.mark.parametrize("mode", ["starttls", "ssl"])
def test_authenticated_local_smtp(mode, tmp_path, monkeypatch):
    ctx = local_tls(tmp_path, monkeypatch)
    inbox = []
    user = "sender@example.org"
    password = secrets.token_urlsafe(16)

    class Inbox:
        async def handle_DATA(self, server, session, envelope):
            inbox.append(message_from_bytes(envelope.content, policy=policy.default))
            return "250 accepted"

    def auth(mechanism, login, secret):
        return login == user.encode() and secret == password.encode()

    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    config = (
        {"tls_context": ctx, "require_starttls": True}
        if mode == "starttls"
        else {"ssl_context": ctx}
    )
    relay = Controller(
        Inbox(),
        hostname="127.0.0.1",
        port=port,
        auth_callback=auth,
        auth_required=True,
        auth_require_tls=(
            mode == "starttls"
        ),  # Implicit TLS encrypts the listener itself.
        **config,
    )
    for key, val in dict(
        HOST="127.0.0.1",
        PORT=str(port),
        SECURITY=mode,
        USER=user,
        PASSWORD=password,
        FROM="Codeverse <" + user + ">",
    ).items():
        monkeypatch.setenv("SMTP_" + key, val)
    relay.start()
    try:
        mail.probe()
        assert inbox == []
        mail.send("test@example.org", "Verify your email", "Your code is 000123")
        assert len(inbox) == 1
        assert inbox[0]["From"].addresses[0].addr_spec == user
        assert "Your code is 000123" in inbox[0].get_body(preferencelist=("plain",)).get_content()
        monkeypatch.setenv("SMTP_PASSWORD", "wrong")
        with pytest.raises(smtplib.SMTPAuthenticationError):
            mail.probe()
    finally:
        relay.stop()
