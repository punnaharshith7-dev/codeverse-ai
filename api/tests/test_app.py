from io import BytesIO
import os, zipfile, stat, tempfile
import pytest
from fastapi.testclient import TestClient

tmp = tempfile.TemporaryDirectory()
os.environ["DATABASE_URL"] = "sqlite:///" + tmp.name + "/test.db"
os.environ["COOKIE_SECURE"] = "false"
from app.main import app
from app.analysis import analyze, impact
from app.ingest import extract, Invalid


import re
from app import mail


@pytest.fixture(autouse=True)
def outbox(monkeypatch):
    monkeypatch.setenv("SMTP_HOST", "localhost")
    monkeypatch.setattr(mail, "probe", lambda: None)
    messages = []
    monkeypatch.setattr(mail, "send", lambda *args: messages.append(args))
    return messages


def otp(outbox):
    return re.search(r"code is (\d{6})", outbox[-1][2])[1]


def signup(c, creds, outbox):
    r = c.post("/api/auth/register", json=dict(name="Orbit", **creds))
    assert r.is_success, r.text
    return c.post("/api/auth/verify/register", json={"code": otp(outbox)})


def archive(files):
    buf = BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for path, code in files.items():
            z.writestr(path, code)
    return buf.getvalue()


def test_graph():
    g = analyze(
        {
            "a.ts": "export * from './b.js'",
            "b.ts": "import './lib'; import('./a')",
            "lib/index.ts": "const x = require('../c')",
            "c.js": "if(a && b) test()",
            "d.jsx": '// require("./a")',
        }
    )
    assert g["cycles"] == [["a.ts", "b.ts"]]
    assert impact(g, "c.js") == {
        "distance": {"c.js": 0, "lib/index.ts": 1, "b.ts": 2, "a.ts": 3},
        "direct": 1,
        "indirect": 2,
        "depth": 3,
    }
    assert next(n["complexity"] for n in g["nodes"] if n["id"] == "c.js") == 3
    assert impact(g, "a.ts")["direct"] == 1


def test_self_loop_and_parse_error():
    g = analyze({"src/a.tsx": "import '@/a'; import './gone'; const x = <p>"})
    assert (
        g["cycles"] == [["src/a.tsx"]]
        and g["unresolved"][0]["line"] == 1
        and g["nodes"][0]["syntaxError"]
    )


@pytest.mark.parametrize(
    "name",
    ["../file.ts", "/file.ts", "a/../../evil.js", "C:/evil.js", "a\\b.ts", "a//b.ts"],
)
def test_unsafe(name):
    data = archive({name: "x"})
    # ZipInfo normalizes backslashes on Windows, so restore the literal ZIP
    # filename bytes to exercise the server's backslash-path rejection.
    if name == "a\\b.ts":
        data = data.replace(b"a/b.ts", b"a\\b.ts")
    with pytest.raises(Invalid):
        extract(data)


def test_link():
    info = zipfile.ZipInfo("file.ts")
    info.external_attr = (stat.S_IFLNK | 0o777) << 16
    with pytest.raises(Invalid):
        extract(archive({info: "foo"}))


def test_ignore():
    s, skipped = extract(
        archive(
            {
                "repo/node_modules/a.js": "",
                "repo/.env": "",
                "repo/a.ts": "ok",
                "repo/a.min.js": "x",
            }
        )
    )
    assert s == {"a.ts": "ok"} and skipped == 1


@pytest.mark.parametrize(
    "url", ["http://localhost/a", "https://github.com.evil.org/a/b", "a/..", "foo/b?x"]
)
def test_invalid_repo(url):
    with pytest.raises(Invalid):
        remote.slug(url)


def test_session_and_project(monkeypatch, outbox):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    h = {"X-Codeverse": "1"}
    creds = {"email": "orbit@example.org", "password": "passphrase-12345"}
    with TestClient(app) as c:
        assert c.get("/api/health").json()["ok"]
        assert c.post("/api/upload").status_code == 403
        c.headers.update(h)
        assert c.post("/api/upload").status_code == 401
        assert signup(c, creds, outbox).status_code == 200
        assert c.post("/api/upload", content=b"corrupt").status_code == 422
        data = c.post(
            "/api/upload",
            content=archive({"a.ts": "import './b'", "b.js": "export const x = 0"}),
        ).json()
        url = "/api/projects/" + data["id"]
        assert c.post(url + "/impact", json={"path": "b.js"}).json()["direct"] == 1
        q = {"path": "b.js", "query": "what imports b?"}
        assert c.post(url + "/ask", json=q).json()["refs"][0]["path"] == "b.js"
        assert c.post(url + "/ask", json={**q, "generate": True}).status_code == 503
        assert not c.post(url + "/edit", json={"path": "a.ts", "source": ""}).json()[
            "report"
        ]["edges"]
        assert len(c.get(url).json()["report"]["edges"]) == 1
        assert c.post("/api/logout").is_success
        assert c.get(url).status_code == 401
        signup(c, {**creds, "email": "other@example.org"}, outbox)
        assert c.get(url).status_code == 404 and c.delete(url).status_code == 404
        assert c.post("/api/auth/login", json=creds).status_code == 200
        assert c.delete(url).status_code == 200
        assert len(c.get("/api/session").json()["projects"]) == 1


def test_demo():
    with TestClient(app) as c:
        assert c.get("/api/projects/demo").json()["report"]["cycles"]


def test_commit_snapshot_and_history(monkeypatch):
    import httpx

    client = httpx.Client
    log = []

    def handle(req):
        log.append(req.url.host)
        if req.url.host == "api.github.com":
            assert req.headers["Authorization"] == "Bearer fixture"
            if "/zipball/" in req.url.path:
                return httpx.Response(
                    302,
                    headers={
                        "Location": "https://codeload.github.com/example/repo/zip/"
                        + ("a" * 40)
                        + "?token=signed"
                    },
                )
            assert req.url.params["per_page"] == "40"
            return httpx.Response(
                200,
                json=[
                    {
                        "sha": char * 40,
                        "commit": {
                            "author": {"name": "Test", "date": "2026-01-01T00:00:00Z"},
                            "message": char,
                        },
                    }
                    for char in "ab"
                ],
            )
        assert "Authorization" not in req.headers
        assert req.url.params["token"] == "signed"
        assert req.url.path.endswith("a" * 40)
        return httpx.Response(
            200, stream=httpx.ByteStream(archive({"repo-a/a.ts": "export const a=1"}))
        )

    monkeypatch.setattr(
        remote.httpx,
        "Client",
        lambda **kw: client(**kw, transport=httpx.MockTransport(handle)),
    )
    name = remote.slug("https://github.com/example/repo.git")
    commits = remote.commits(name, "fixture")
    files, skipped = remote.archive(name, commits[-1]["sha"], "fixture")
    assert name == "example/repo" and skipped == 0 and "a.ts" in files
    assert [c["message"] for c in commits] == ["b", "a"]
    assert log == ["api.github.com", "api.github.com", "codeload.github.com"]


def test_assistant_opt_in(monkeypatch):
    import httpx
    from app import assistant
    from app.main import sample

    calls = []

    def generate(url, headers, json, timeout):
        assert headers["x-goog-api-key"] == "fixture"
        calls.append(json)
        return httpx.Response(
            200,
            request=httpx.Request("POST", url),
            json={"candidates": [{"content": {"parts": [{"text": "See [1]"}]}}]},
        )

    monkeypatch.setattr(assistant.httpx, "post", generate)
    monkeypatch.setenv("GEMINI_API_KEY", "fixture")
    args = (sample(), "What does checkout do?", "services/checkout.ts")
    local = assistant.answer(*args, False)
    assert not calls and local["explanation"] is None
    generated = assistant.answer(*args, True)
    assert len(calls) == 1 and generated["explanation"] == "See [1]"
    assert generated["facts"] == local["facts"]
    for ref in generated["refs"]:
        assert ref["text"] in args[0]["sources"][ref["path"]]
        assert 1 <= ref["line"] <= ref["end"]


def test_no_execution_and_limits(tmp_path):
    mark = tmp_path / "never"
    code = f"require('fs').writeFileSync('{mark}', 'danger')"
    analyze(extract(archive({"x.js": code}))[0])
    assert not mark.exists()
    with pytest.raises(Invalid):
        extract(archive({str(i) + ".ts": "" for i in range(601)}))
    with pytest.raises(Invalid):
        extract(b"x" * (15 * 1024**2 + 1))


def test_review_api():
    with TestClient(app) as c:
        assert not c.get("/api/projects/reference").json()["report"]["cycles"]
        result = c.get("/api/projects/demo/quality").json()
        assert result["reach"]["core/types.ts"] == 8 and len(result["components"]) == 1
        assert result["checks"][1]["value"] == 1
        assert c.get("/api/projects/private/quality").status_code == 401


def test_batch_edit(outbox):
    with TestClient(app) as c:
        c.headers.update({"X-Codeverse": "1"})
        signup(c, dict(email="edit@example.org", password="test-password"), outbox)
        url = "/api/projects/demo/edits"
        assert (
            c.post(url, json={"changes": {"main.ts": "", "new.ts": ""}}).status_code
            == 422
        )
        assert not c.get("/api/session").json()["projects"]
        p = c.post(url, json={"changes": {"main.ts": "", "core/events.ts": ""}}).json()
        assert not p["sources"]["main.ts"] and not p["report"]["cycles"]
        assert c.get("/api/projects/demo").json()["report"]["cycles"]


def test_quality():
    from app.quality import inspect_graph

    files = {
        "a.ts": "import './b'",
        "b.ts": "",
        "c.ts": "// blah" * 18,
        "d.ts": "// blah" * 18,
    }
    q = inspect_graph(analyze(files), files)
    assert q["entries"] == ["a.ts"] and q["isolated"] == ["c.ts", "d.ts"]
    assert len(q["components"]) == 3 and q["duplicateGroups"] == [["c.ts", "d.ts"]]


def test_check_command(tmp_path, capsys):
    from app.check import main

    f = tmp_path / "repo.zip"
    f.write_bytes(archive({"a.ts": "import './b'", "b.ts": "import './a'"}))
    assert main([str(f), "--json"]) == 1
    assert '"passed": false' in capsys.readouterr().out
    assert main([str(f), "--allow-cycles", "1"]) == 0
    f.write_bytes(b"bad")
    assert main([str(f)]) == 2


from app import accounts, db, remote, intelligence
from app.main import limits, sample
from urllib.parse import urlsplit, parse_qs
from sqlalchemy import update
import json, hashlib, hmac


@pytest.fixture(autouse=True)
def clear_limits():
    limits.clear()


def client():
    return TestClient(app, headers={"x-codeverse": "1"}, follow_redirects=False)


def test_email_flow(outbox):
    creds = dict(
        email="secure@example.org", password="long-original-password", name="Orbit"
    )
    with client() as c, client() as stranger:
        r = c.post("/api/auth/register", json=creds)
        code = otp(outbox)
        assert r.json() == {"pending": True}
        assert c.get("/api/session").json()["email"] is None
        assert c.post("/api/auth/login", json=creds).status_code == 401
        assert (
            stranger.post("/api/auth/verify/register", json={"code": code}).status_code
            == 400
        )
        assert (
            c.post(
                "/api/auth/verify/reset",
                json={"code": code, "password": "new-password"},
            ).status_code
            == 400
        )
        assert c.post("/api/auth/resend", json={}).status_code == 429
        assert c.post("/api/auth/verify/register", json={"code": code}).is_success
        assert c.get("/api/session").json()["name"] == "Orbit"
        assert (
            c.post("/api/auth/verify/register", json={"code": code}).status_code == 400
        )
        assert stranger.post(
            "/api/auth/forgot", json={"email": creds["email"]}
        ).is_success
        assert stranger.post(
            "/api/auth/verify/reset",
            json={"code": otp(outbox), "password": "updated-password"},
        ).is_success
        assert c.get("/api/session").json()["email"] is None
        assert c.post("/api/auth/login", json=creds).status_code == 401
        assert c.post(
            "/api/auth/login", json={**creds, "password": "updated-password"}
        ).is_success
        assert c.post("/api/preferences", json={"activity": False}).is_success
        assert not c.get("/api/session").json()["activity"]


def test_otp_expiry_attempts(outbox):
    creds = dict(email="code@example.org", name="Limit", password="a-secure-string")
    with client() as c:
        c.post("/api/auth/register", json=creds)
        good = otp(outbox)
        bad = "000001" if good == "000000" else "000000"
        for i in range(5):
            assert (
                c.post("/api/auth/verify/register", json={"code": bad}).status_code
                == 400
            )
        assert (
            c.post("/api/auth/verify/register", json={"code": good}).status_code == 400
        )
        with db.engine.begin() as d:
            d.execute(update(db.challenges).values(created=0))
        assert c.post("/api/auth/resend", json={}).status_code == 410
        assert c.post("/api/auth/register", json=creds).is_success
        code = otp(outbox)
        with db.engine.begin() as d:
            d.execute(update(db.challenges).values(created=0))
        assert (
            c.post("/api/auth/verify/register", json={"code": code}).status_code == 400
        )


@pytest.mark.parametrize("provider", ["google", "microsoft", "github"])
def test_oauth_binding(provider, outbox, monkeypatch):
    for suffix in ["CLIENT_ID", "CLIENT_SECRET"]:
        monkeypatch.setenv(provider.upper() + "_" + suffix, "fixture")
    mail = provider + "@example.org"
    monkeypatch.setattr(
        accounts,
        "exchange",
        lambda name, code, v, private: (
            ("octocat", "fake-token")
            if private
            else dict(subject=name + ":123", name="Example", email=mail, provider=name)
        ),
    )
    with client() as c:

        def begin(private=False):
            r = c.get("/api/oauth/" + provider + "/start", params={"private": private})
            query = parse_qs(urlsplit(r.headers["location"]).query)
            assert query["code_challenge_method"] == ["S256"]
            return (
                "/api/oauth/"
                + provider
                + "/callback?code=fake&state="
                + query["state"][0]
            )

        cb = begin()
        assert c.get(cb + "wrong").headers["location"].endswith("error")
        assert c.get(cb).headers["location"].endswith("verify/link")
        assert c.get(cb).headers["location"].endswith("error")
        assert c.post("/api/auth/verify/link", json={"code": otp(outbox)}).is_success
        c.post("/api/logout", json={})
        assert c.get(begin()).headers["location"].endswith("#desk")
        assert c.get("/api/session").json()["email"] == mail
        if provider == "github":
            assert c.get(begin(True)).headers["location"].endswith("#app")
            assert c.get("/api/session").json()["github"] == "octocat"
            assert c.delete("/api/github/access").is_success
            assert c.get("/api/session").json()["github"] is None


def test_invites(outbox):
    with client() as a, client() as b:
        signup(a, dict(email="a@example.org", password="test-password"), outbox)
        signup(b, dict(email="b@example.org", password="test-password"), outbox)
        p = a.post("/api/upload", content=archive({"a.py": "print(1)"})).json()
        root = "/api/projects/" + p["id"]
        body = dict(path="a.py", mode="2D", message="Review here")
        assert b.post(root + "/live", json=body).status_code == 404
        assert a.post(root + "/members", json={"email": "b@example.org"}).is_success
        assert b.get(root).json()["shared"]
        assert (
            b.post(root + "/edits", json={"changes": {"a.py": ""}}).status_code == 403
        )
        assert b.post(root + "/live", json=body).is_success
        result = a.post(root + "/live", json={**body, "message": ""}).json()
        assert (
            len(result["people"]) == 2 and result["chat"][0]["content"] == "Review here"
        )
        assert a.post(
            root + "/members?remove=true", json={"email": "b@example.org"}
        ).is_success
        assert b.get(root).status_code == 404


def test_languages():
    files = {
        "lib/a.py": "from .b import run\ndef demo(x):\n if x:\n  return run()",
        "lib/b.py": "def run(): return 3",
        "src/view/Main.java": "package view; import domain.User; class Main {}",
        "src/domain/User.java": "package domain; public class User {}",
        "main.cpp": '#include "math.hpp"\nint main(){ return two(); }',
        "include/math.hpp": "int two(){return 2;}",
    }
    g = analyze(extract(archive(files))[0])
    assert {(e["source"], e["target"]) for e in g["edges"]} == {
        ("lib/a.py", "lib/b.py"),
        ("main.cpp", "include/math.hpp"),
        ("src/view/Main.java", "src/domain/User.java"),
    }
    assert not any(n["syntaxError"] for n in g["nodes"])
    assert {"demo", "run", "User", "Main", "two", "main"} <= {
        s["name"] for n in g["nodes"] for s in n["symbols"]
    }


def test_frames_and_webhook(monkeypatch, outbox):
    sha = "a" * 40
    monkeypatch.setattr(remote, "commits", lambda *a, **k: [{"sha": sha}])
    monkeypatch.setattr(remote, "archive", lambda *a: ({"a.ts": "const x=0"}, 0))
    with client() as c:
        signup(c, dict(email="git@example.org", password="test-password"), outbox)
        assert (
            c.post("/api/github", json={"url": "foo/bar", "private": True}).status_code
            == 403
        )
        root = (
            "/api/projects/"
            + c.post("/api/github", json={"url": "foo/bar"}).json()["id"]
        )
        assert c.get(root + "/history?page=2").json()[0]["sha"] == sha
        assert c.get(root + "/frame/" + sha).json()["sources"]["a.ts"] == "const x=0"
        hook = c.post(root + "/hook", json={}).json()
        path = urlsplit(hook["url"]).path
        raw = json.dumps(
            {
                "repository": {"full_name": "foo/bar"},
                "ref": "refs/heads/main",
                "after": sha,
            }
        ).encode()
        sig = (
            "sha256="
            + hmac.new(hook["secret"].encode(), raw, hashlib.sha256).hexdigest()
        )
        headers = {
            "X-GitHub-Delivery": "event1",
            "X-GitHub-Event": "push",
            "X-Hub-Signature-256": sig,
        }
        c.headers.pop("x-codeverse")
        assert c.post(path, content=raw + b"x", headers=headers).status_code == 403
        assert c.post(path, content=raw, headers=headers).json()["accepted"]
        assert c.post(path, content=raw, headers=headers).json()["duplicate"]
        assert len(c.get(root + "/hook").json()["events"]) == 1


def test_ai_draft(monkeypatch):
    p = sample()
    monkeypatch.setattr(
        intelligence,
        "generate",
        lambda *args: {"source": "const =", "summary": "test", "test": "review"},
    )
    with pytest.raises(Invalid):
        intelligence.run(p, "fix", "main.ts", "")
    monkeypatch.setattr(
        intelligence,
        "generate",
        lambda *args: {
            "source": "export const v=3",
            "summary": "test",
            "test": "review",
        },
    )
    assert intelligence.run(p, "fix", "main.ts", "")["syntaxChecked"]
    assert "export const v" not in p["sources"]["main.ts"]
    monkeypatch.setattr(intelligence, "generate", lambda *args: "example")
    for kind in ("guide", "debt", "pr"):
        assert (
            intelligence.run(p, kind, "", "", [{"path": "main.ts", "partial": True}])[
                "text"
            ]
            == "example"
        )


def test_demo_history():
    p = sample()
    frames = [remote.demo_frame(p, r["sha"]) for r in p["history"]]
    assert [len(f["sources"]) for f in frames] == list(range(1, 13))
    assert frames[-1]["report"] == p["report"]


def test_private_import_and_studio_workflow(monkeypatch, outbox):
    from app import db

    monkeypatch.setenv("GEMINI_API_KEY", "fixture")
    sha = "c" * 40
    seen = []

    def fetch(repo, resource, token, params=None, archive=False):
        assert repo == "owner/sample" and token == "session-fixture"
        seen.append(resource)
        if resource == "commits":
            assert params["sha"] == "feature/add"
            return [
                {
                    "sha": sha,
                    "commit": {
                        "author": {"name": "Author", "date": "2026-01-01"},
                        "message": "Add file",
                    },
                }
            ]
        if resource == "zipball/" + sha:
            return zipdata
        assert resource == "pulls/17/files"
        return [
            dict(
                filename="service.py",
                patch="@@\n- wrong\n+ right",
                additions=1,
                deletions=1,
            )
        ]

    zipdata = archive({"demo/service.py": "def add(a,b): return a-b"})
    monkeypatch.setattr(remote, "fetch", fetch)

    def generate(task, data, structured=False):
        if structured:
            return {
                "source": "def add(a,b): return a+b",
                "summary": "Repair addition",
                "test": "add(2,1) == 3",
            }
        if isinstance(data, list):
            assert "right" in data[0]["patch"]
        return "Report"

    monkeypatch.setattr(intelligence, "generate", generate)
    with client() as c:
        signup(
            c, dict(email="private-work@example.org", password="test-password"), outbox
        )
        with db.engine.begin() as conn:
            conn.execute(
                db.grants.insert().values(
                    session=db.digest(c.cookies["cv"]),
                    login="fixture",
                    secret=accounts.vault.encrypt(b"session-fixture").decode(),
                )
            )
        snap = c.post(
            "/api/github",
            json=dict(url="owner/sample", private=True, ref="feature/add"),
        ).json()
        root = "/api/projects/" + snap["id"]
        for kind in ("pr", "debt", "guide", "fix"):
            result = c.post(
                root + "/generate", json=dict(kind=kind, number=17, path="service.py")
            ).json()
            assert result["refs"] == ["service.py"]
            if kind == "pr":
                assert result["coverage"] == [dict(path="service.py", partial=False)]
        assert seen == ["commits", "zipball/" + sha, "pulls/17/files"]
        assert result["syntaxChecked"]
        draft = c.post(
            root + "/edits", json={"changes": {"service.py": result["replacement"]}}
        ).json()
        assert "a+b" in draft["sources"]["service.py"]
        assert "a-b" in c.get(root).json()["sources"]["service.py"]
        assert c.delete("/api/github/access").is_success
        assert (
            c.post(root + "/generate", json=dict(kind="pr", number=17)).status_code
            == 403
        )


def test_preference_keeps_security_alerts(outbox):
    with client() as c:
        creds = dict(email="alerts@example.org", password="test-password")
        signup(c, creds, outbox)
        assert c.post("/api/preferences", json={"activity": False}).is_success
        outbox.clear()
        assert c.post(
            "/api/upload",
            content=archive({"app.py": "print(0)"}),
            headers={"content-type": "application/zip"},
        ).is_success
        assert not outbox
        assert c.post("/api/logout", json={}).is_success
        assert c.post("/api/auth/login", json=creds).is_success
        assert outbox[-1][1] == "New sign-in"


def test_disallow_untrusted_archive_redirect(monkeypatch):
    import httpx

    def deny(req):
        assert req.url.host == "api.github.com"
        return httpx.Response(302, headers={"Location": "https://example.org/repo.zip"})

    with httpx.Client(transport=httpx.MockTransport(deny)) as http:
        with pytest.raises(Invalid):
            remote.read(
                http,
                "https://api.github.com/repos/example/repo/zipball",
                {},
                1024,
                archive=True,
            )


def test_email_signin_and_revocation(outbox):
    creds = dict(email="orbit4@example.org", password="password-v4-01")
    with client() as owner, client() as second, client() as stranger:
        signup(owner, creds, outbox)
        outbox.clear()
        assert second.post(
            "/api/auth/code", json={"email": "unknown-v4@example.org"}
        ).json() == {"pending": True}
        assert not outbox
        assert second.post("/api/auth/code", json={"email": creds["email"]}).is_success
        code = otp(outbox)
        assert (
            stranger.post("/api/auth/verify/signin", json={"code": code}).status_code
            == 400
        )
        assert second.post(
            "/api/auth/verify/signin",
            json={"code": code},
            headers={"user-agent": "Chrome/115 Windows"},
        ).is_success
        assert (
            second.post("/api/auth/verify/signin", json={"code": code}).status_code
            == 400
        )
        sessions = owner.get("/api/sessions").json()
        assert len(sessions) == 2
        current = next(row["id"] for row in sessions if row["current"])
        other = next(row for row in sessions if not row["current"])
        assert other["label"] == "Chrome on Windows"
        assert owner.delete("/api/sessions/" + current).status_code == 404
        signup(
            stranger,
            dict(email="orbit-elsewhere@example.org", password=creds["password"]),
            outbox,
        )
        assert stranger.delete("/api/sessions/" + other["id"]).status_code == 404
        assert owner.delete("/api/sessions/" + other["id"]).json() == {"removed": 1}
        assert second.get("/api/sessions").status_code == 401
        assert second.post("/api/auth/login", json=creds).is_success
        assert owner.delete("/api/sessions/others").json()["removed"] == 1
        assert second.get("/api/session").json()["email"] is None
        assert owner.get("/api/session").json()["email"] == creds["email"]


def test_recovery_invalidates_pending_login(outbox):
    creds = dict(email="reset-4@example.org", password="password-v4-01")
    with client() as a, client() as b:
        signup(a, creds, outbox)
        b.post("/api/auth/code", json={"email": creds["email"]})
        stale = otp(outbox)
        a.post("/api/auth/forgot", json={"email": creds["email"]})
        assert a.post(
            "/api/auth/verify/reset",
            json={"code": otp(outbox), "password": "updated-again"},
        ).is_success
        assert (
            b.post("/api/auth/verify/signin", json={"code": stale}).status_code == 400
        )


def test_failed_smtp_does_not_lock_out_signup(outbox, monkeypatch, caplog):
    import smtplib

    creds = dict(
        name="Test", email="unavailable@example.org", password="testing-mail-6"
    )

    def down(*args):
        raise smtplib.SMTPAuthenticationError(535, b"private-provider-diagnostic")

    with client() as c:
        with monkeypatch.context() as patch:
            patch.setattr(mail, "send", down)
            result = c.post("/api/auth/register", json=creds)
            assert result.status_code == 503
            assert "private-provider-diagnostic" not in result.text + caplog.text
            assert "cv_verify" not in result.cookies
            assert c.get("/api/auth/pending").json() == {"purpose": None}
        assert signup(
            c, dict(email=creds["email"], password=creds["password"]), outbox
        ).is_success
        assert c.get("/api/session").json()["email"] == creds["email"]


def test_pending_code_is_browser_bound_and_failed_resend_preserves_code(
    outbox, monkeypatch
):
    creds = dict(name="Test", email="resend@example.org", password="testing-mail-6")
    with client() as c, client() as other:
        assert c.post("/api/auth/register", json=creds).is_success
        code = otp(outbox)
        pending = c.get("/api/auth/pending").json()
        assert pending["purpose"] == "register" and 0 < pending["expiresIn"] <= 600
        assert code not in str(pending) and creds["email"] not in str(pending)
        assert other.get("/api/auth/pending").json() == {"purpose": None}
        with db.engine.begin() as conn:
            conn.execute(
                update(db.challenges)
                .where(db.challenges.c.email == creds["email"])
                .values(created=db.challenges.c.created - 66)
            )

        def offline(*args):
            raise ConnectionRefusedError()

        with monkeypatch.context() as patch:
            patch.setattr(mail, "send", offline)
            assert c.post("/api/auth/resend", json={}).status_code == 503
        ok = c.post("/api/auth/verify/register", json={"code": code})
        assert ok.is_success
        assert (
            len([v for v in ok.headers.get_list("set-cookie") if v.startswith("cv=")])
            == 1
        )
        assert c.get("/api/auth/pending").json() == {"purpose": None}


def test_new_desks(outbox):
    with client() as c, client() as other:
        assert c.get("/api/desk").status_code == 401
        for account, prefix in [(c, "desk"), (other, "otherdesk")]:
            assert signup(
                account,
                dict(email=prefix + "@example.org", password="very-long-secret"),
                outbox,
            ).is_success
        body = dict(
            handle="nova",
            fields=dict(name="Nova", phone="9999999999", skills="Git", bio="Hello"),
            visible=["name", "projects"],
        )
        assert c.post("/api/desk/profile", json=body).is_success
        assert other.get("/api/portfolio/nova").status_code == 404
        assert other.post("/api/desk/profile", json=body).status_code == 409
        body.update(publish=True)
        assert (
            c.post("/api/desk/profile", json={**body, "visible": ["phone"]}).status_code
            == 422
        )
        assert c.post("/api/desk/profile", json=body).is_success
        assert c.get("/api/portfolio/nova/qr").content.startswith(b"\x89PNG")
        source = "\n".join("export const answer%d = %d;" % (i, i) for i in range(8))
        snap = c.post(
            "/api/upload",
            content=archive(
                {
                    "a.ts": source,
                    "b.ts": source,
                    "package.json": '{"dependencies":{"react":"^19.0.0"}}',
                }
            ),
        ).json()
        key = snap["id"]
        desk = c.get("/api/desk").json()
        assert desk["rows"][0]["stats"]["duplicates"] == 1
        assert desk["rows"][0]["stats"]["versions"]["react"]["declared"] == "^19.0.0"
        changes = dict(
            ids=[key], changes=dict(notes="secret", alias="Example", showcase=True)
        )
        assert other.post("/api/desk/library", json=changes).status_code == 404
        assert c.post("/api/desk/library", json=changes).is_success
        public = other.get("/api/portfolio/nova").json()
        assert public["fields"] == dict(name="Nova")
        assert public["projects"][0]["name"] == "Example"
        assert "secret" not in str(public) and key not in str(public)
        assert c.post("/api/desk/clones", json=dict(ids=[key])).json()["groups"]
        args = dict(project=key, track="Viva", level="Advanced")
        assert other.post("/api/desk/practice", json=args).status_code == 404
        q = c.post("/api/desk/practice", json=args).json()
        assert q["evidence"]["path"] in snap["sources"] and not q["ai"]
        path = "/api/desk/practice/" + q["id"]
        answer = dict(answer="I would test answer1 because of the risk.")
        assert not other.post(path, json=answer).is_success
        assert c.post(path, json=answer).json()["checks"]["Names a source term"]
        assert not c.post(path, json=answer).is_success
        assert c.post("/api/desk/read", json={}).is_success
        assert all(a["seen"] for a in c.get("/api/desk").json()["alerts"])
        assert c.post("/api/desk/profile", json={**body, "publish": False}).is_success
        assert other.get("/api/portfolio/nova").status_code == 404


def test_authenticator_challenge(monkeypatch, outbox):
    import pyotp

    monkeypatch.setenv("APP_SECRET", "test-only" * 8)
    with client() as c:
        creds = dict(email="test2fa@example.org", password="test-2fa-password")
        assert signup(c, creds, outbox).is_success
        secret = c.post("/api/auth/security/setup", json=creds).json()["secret"]
        live = pyotp.TOTP(secret).now()
        codes = c.post("/api/auth/security/activate", json=dict(code=live)).json()[
            "codes"
        ]
        for i in range(2):
            c.post("/api/logout", json={})
            assert c.post("/api/auth/login", json=creds).json()["factor"]
            assert c.get("/api/session").json()["email"] is None
            if i:
                assert not c.post(
                    "/api/auth/factor", json=dict(code=codes[0])
                ).is_success
            assert c.post("/api/auth/factor", json=dict(code=codes[i])).is_success
            assert c.get("/api/session").json()["email"] == creds["email"]


def test_email_change_media_and_removal(outbox):
    from PIL import Image

    creds = dict(email="switch@example.org", password="newtestcredentials")
    path = "/api/auth/security/"
    with client() as c, client() as other:
        assert signup(c, creds, outbox).is_success
        assert (
            c.post("/api/desk/media/avatar", content=b"not an image").status_code == 422
        )
        image = BytesIO()
        Image.new("RGB", (440, 420)).save(image, "PNG")
        assert c.post("/api/desk/media/avatar", content=image.getvalue()).is_success
        assert c.get("/api/desk/media/avatar").headers["content-type"] == "image/jpeg"
        assert other.get("/api/desk/media/avatar").status_code == 401
        assert c.post("/api/desk/media/resume", content=b"%PDF-fake").status_code == 422
        assert c.post(path + "export", json=creds).json()["media"]["avatar"]
        assert (
            c.post(
                path + "delete", json={**creds, "email": "other@example.org"}
            ).status_code
            == 422
        )
        new = {**creds, "email": "updated-account@example.org"}
        assert c.post(path + "email", json=new).json()["pending"]
        code = otp(outbox)
        assert c.post(path + "email", json={**new, "code": code}).json()["signedOut"]
        assert c.get("/api/session").json()["email"] is None
        assert c.post("/api/auth/login", json=new).is_success
        assert c.post(
            path + "password", json={**new, "newPassword": "replacementPassword"}
        ).json()["signedOut"]
        new["password"] = "replacementPassword"
        assert c.post("/api/auth/login", json=new).is_success
        assert c.post(path + "delete", json=new).json()["signedOut"]
        assert c.post("/api/auth/login", json=new).status_code == 401
