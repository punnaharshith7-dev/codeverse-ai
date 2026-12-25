"""Read-only GitHub operations. Bearer tokens are only sent to api.github.com."""

import json
import re
import time
from urllib.parse import urlsplit

import httpx
from fastapi import HTTPException

from .analysis import analyze
from .ingest import MAX_UPLOAD, Invalid, extract


def slug(url):
    m = re.fullmatch(
        r"(?:https://github\.com/)?([a-zA-Z0-9][a-zA-Z0-9-]{0,38}/[a-zA-Z0-9_.-]{1,100})/?",
        url.strip(),
    )
    if not m or m[1].removesuffix(".git").split("/")[-1] in ("", ".", ".."):
        raise Invalid("Enter owner/repository or its github.com URL.")
    return m[1].removesuffix(".git")


def read(client, url, headers, limit, params=None, archive=False):
    start = time.monotonic()
    with client.stream(
        "GET", url, params=params, headers={**headers, "Accept-Encoding": "identity"}
    ) as r:
        if archive and r.status_code in (301, 302, 307, 308):
            location = r.headers.get("location", "")
            dest = urlsplit(location)
            if dest.scheme != "https" or dest.netloc != "codeload.github.com":
                raise Invalid("Untrusted GitHub download location.")
            return read(client, location, {}, limit)
        if r.status_code in (403, 429):
            raise Invalid(
                "GitHub access denied or quota exhausted. Check permissions or retry later."
            )
        r.raise_for_status()
        content = bytearray()
        for chunk in r.iter_bytes(65536):
            content.extend(chunk)
            if len(content) > limit or time.monotonic() - start > 35:
                raise Invalid("GitHub response exceeded the time or size limit.")
        return bytes(content)


def fetch(repo, resource, token, params=None, archive=False):
    headers = {"User-Agent": "Codeverse", "Accept": "application/vnd.github+json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    try:
        with httpx.Client(timeout=15, follow_redirects=False) as client:
            raw = read(
                client,
                "https://api.github.com/repos/" + slug(repo) + "/" + resource,
                headers,
                MAX_UPLOAD if archive else 8 * 1024**2,
                params,
                archive,
            )
        return raw if archive else json.loads(raw)
    except (httpx.HTTPError, json.JSONDecodeError, UnicodeError) as e:
        raise Invalid(
            "GitHub unavailable. Check repository access, branch and API limits."
        ) from e


def commits(repo, token, page=1, ref=""):
    params = {"page": page, "per_page": 40}
    if ref:
        params["sha"] = ref
    data = fetch(repo, "commits", token, params)
    return [
        dict(
            sha=r["sha"],
            date=r["commit"]["author"]["date"],
            author=r["commit"]["author"]["name"][:100],
            message=r["commit"]["message"].split("\n")[0][:150],
        )
        for r in reversed(data)
    ]


def archive(repo, sha, token):
    if not re.fullmatch("[0-9a-f]{40}", sha):
        raise Invalid("Invalid commit ID.")
    return extract(fetch(repo, "zipball/" + sha, token, archive=True))


def pull(repo, number, token):
    if number < 1:
        raise Invalid("Enter a pull request number.")
    data = fetch(repo, "pulls/" + str(number) + "/files", token, {"per_page": 30})
    if not data:
        raise Invalid("No changed files available.")
    files = []
    budget = 24000
    for f in data:
        diff = f.get("patch", "")[: min(6000, budget)]
        files.append(
            dict(
                path=f["filename"],
                patch=diff,
                added=f["additions"],
                removed=f["deletions"],
                partial=not diff or len(diff) < len(f.get("patch", "")),
            )
        )
        budget -= len(diff)
        if budget <= 0:
            break
    return files


def demo_frame(p, sha):
    files = {}
    for row in p["history"]:
        stem = row["message"].removeprefix("Add ").removesuffix(" module")
        for name, source in p["sources"].items():
            if name.rsplit(".", 1)[0] == stem:
                files[name] = source
        if row["sha"] == sha:
            return dict(sha=sha, report=analyze(files), sources=files, skipped=0)
    raise HTTPException(404, "No such sample revision.")
