"""Local Gmail SMTP setup, using only the Python standard library."""

import getpass
import os
import re
import secrets
import sys
import tempfile
from pathlib import Path


def configure(directory, address, app_password):
    address = address.strip()
    password = "".join(app_password.split())
    if not re.fullmatch(r"[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", address):
        raise ValueError("Enter the full Gmail or Google Workspace sender address.")
    if not re.fullmatch(r"[a-zA-Z0-9]{16}", password):
        raise ValueError(
            "Expected the 16-character Google App Password. Check the copied value."
        )
    target = directory / ".env"
    if target.is_symlink():
        raise ValueError("Please edit the linked .env file manually.")
    existing = target.is_file()
    text = (target if existing else directory / ".env.example").read_text(
        encoding="utf-8-sig"
    )
    values = {
        "SMTP_HOST": "smtp.gmail.com",
        "SMTP_PORT": "587",
        "SMTP_SECURITY": "starttls",
        "SMTP_FROM": f"Codeverse <{address}>",
        "SMTP_USER": address,
        "SMTP_PASSWORD": password,
    }
    if not existing:
        values["POSTGRES_PASSWORD"] = secrets.token_hex(32)
    if not re.search(
        r"(?m)^[ \t]*(?:export[ \t]+)?APP_SECRET[ \t]*=[ \t]*[^ \t#\r\n]", text
    ):
        values["APP_SECRET"] = secrets.token_urlsafe(48)
    lines = []
    for line in text.splitlines():
        field = re.match(r"^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=", line)
        if not field or field[1] not in values:
            lines.append(line)
    lines.extend(f"{name}={value}" for name, value in values.items())
    temp = None
    try:
        with tempfile.NamedTemporaryFile(
            "w", prefix=".env.", dir=directory, delete=False, encoding="utf-8"
        ) as f:
            temp = Path(f.name)
            f.write("\n".join(lines) + "\n")
        os.replace(temp, target)
    finally:
        if temp:
            temp.unlink(missing_ok=True)


def main():
    if not sys.stdin.isatty():
        raise SystemExit("Use an interactive terminal so the password stays hidden.")
    print("CODEVERSE | Gmail SMTP")
    print("Create an App Password at https://myaccount.google.com/apppasswords")
    print(
        "The sender and App Password will be stored in the local .env file. Keep it private."
    )
    print(
        "Existing SMTP settings will be replaced. Keep your current .env if upgrading."
    )
    try:
        address = input("Gmail sender address > ")
        password = getpass.getpass("Google App Password (hidden) > ")
        configure(Path(__file__).resolve().parent, address, password)
    except (KeyboardInterrupt, EOFError):
        raise SystemExit("Cancelled.") from None
    except (ValueError, OSError) as exc:
        raise SystemExit(str(exc)) from None
    print("Gmail settings saved. Restart the API to apply them.")


if __name__ == "__main__":
    main()
