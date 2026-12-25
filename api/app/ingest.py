"""Read bounded archives into memory. No checkout, disk extraction or package installation."""

import re
import json
import stat
import zlib
from io import BytesIO
from zipfile import ZIP_DEFLATED, ZIP_STORED, BadZipFile, ZipFile


from . import languages

MAX_UPLOAD = 15 * 1024**2
JS_EXTENSIONS = (".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts")
EXTENSIONS = JS_EXTENSIONS + tuple(languages.EXTENSIONS)
IGNORE = {
    ".venv",
    "venv",
    "__pycache__",
    "target",
    "cmake-build-debug",
    ".git",
    "node_modules",
    "dist",
    "build",
    "vendor",
    ".next",
    "coverage",
    "__MACOSX",
    "out",
    ".turbo",
    ".yarn",
}


class Invalid(ValueError):
    pass


class Sources(dict):
    """Carry only sanitized version declarations outside the analyzed source set."""

    def __init__(self, *args):
        super().__init__(*args)
        self.versions = {}


def extract(data: bytes):
    if len(data) > MAX_UPLOAD:
        raise Invalid("Archive exceeds 15 MiB.")
    sources = Sources()
    total = used = 0
    skipped = 0
    try:
        with ZipFile(BytesIO(data)) as archive:
            entries = archive.infolist()
            if len(entries) > 10000:
                raise Invalid("Limit of 10,000 archive entries exceeded.")
            for f in entries:
                name = f.orig_filename
                parts = name.removesuffix("/").split("/")
                if (
                    len(name) > 350
                    or re.search(r"[\\:\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]", name)
                    or any(p in ("", ".", "..") for p in parts)
                    or stat.S_IFMT(f.external_attr >> 16)
                    not in (0, stat.S_IFDIR, stat.S_IFREG)
                    or f.flag_bits & 1
                    or f.compress_type not in (ZIP_DEFLATED, ZIP_STORED)
                ):
                    raise Invalid(
                        "Unsupported or unsafe ZIP entry. Remove links, encrypted entries and unsafe paths."
                    )
                total += f.file_size
                if total > 100 * 1024**2 or f.file_size > max(
                    1024**2, 250 * f.compress_size
                ):
                    raise Invalid("Archive expansion limit exceeded.")
                if (
                    parts[-1] in ("package.json", "package-lock.json")
                    and len(parts) <= 2
                    and not set(parts) & IGNORE
                    and not f.is_dir()
                    and f.file_size <= 512000
                ):
                    try:
                        doc = json.loads(archive.read(f))
                        if not isinstance(doc, dict):
                            continue
                        locked = parts[-1] == "package-lock.json"
                        for kind in (
                            ["packages"]
                            if locked
                            else ["dependencies", "devDependencies"]
                        ):
                            values = doc.get(kind)
                            if not isinstance(values, dict):
                                continue
                            for module, version in values.items():
                                if locked:
                                    if not module.startswith(
                                        "node_modules/"
                                    ) or not isinstance(version, dict):
                                        continue
                                    module = module[13:]
                                    version = version.get("version")
                                if (
                                    len(sources.versions) >= 300
                                    and module not in sources.versions
                                ):
                                    continue
                                if (
                                    re.fullmatch(
                                        r"(?:@[a-z0-9_-]+/)?[a-z0-9_-][a-z0-9_.-]{0,110}",
                                        module,
                                    )
                                    and isinstance(version, str)
                                    and re.fullmatch(
                                        r"[a-zA-Z0-9_.*+~^|<>= -]{1,64}", version
                                    )
                                ):
                                    sources.versions.setdefault(module, {})[
                                        "locked" if locked else "declared"
                                    ] = version
                    except (ValueError, RecursionError):
                        pass
                    continue
                if f.is_dir() or set(parts) & IGNORE or not name.endswith(EXTENSIONS):
                    continue
                if (
                    name.endswith((".min.js", ".d.ts", ".bundle.js"))
                    or f.file_size > 256 * 1024
                ):
                    skipped += 1
                    continue
                used += f.file_size
                if used > 6 * 1024**2 or len(sources) >= 600:
                    raise Invalid(
                        "Use a smaller project (600 source files / 6 MiB maximum)."
                    )
                if name in sources:
                    raise Invalid("Duplicate source path.")
                raw = archive.read(f)
                try:
                    code = raw.decode("utf-8-sig")
                    if "\x00" in code:
                        raise UnicodeError
                except UnicodeError:
                    skipped += 1
                    continue
                sources[name] = code
    except (
        BadZipFile,
        EOFError,
        NotImplementedError,
        RuntimeError,
        zlib.error,
        UnicodeError,
        OverflowError,
    ) as e:
        raise Invalid("Invalid, damaged or unsupported ZIP file.") from e
    if not sources:
        raise Invalid("No supported JS, TS, Python, Java or C++ sources found.")
    roots = {p.split("/")[0] for p in sources}
    if (
        len(roots) == 1
        and all("/" in p for p in sources)
        and next(iter(roots)) not in ("src", "app", "lib", "packages")
    ):
        trimmed = Sources({p.split("/", 1)[1]: s for p, s in sources.items()})
        trimmed.versions = sources.versions
        sources = trimmed
    return sources, skipped
