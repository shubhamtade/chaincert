"""Project knowledge base: load + chunk the product doc once, BM25-lite retrieval."""
from __future__ import annotations

import logging
import math
import re
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path

from app.config import settings

log = logging.getLogger("chaincert.knowledge")

MAX_CHUNK_CHARS = 1800
_STOP = set("a an the and or of to in on for with is are was be it this that as at by from your you we i can do does how what should not no if then than into so".split())
_TOKEN = re.compile(r"[a-z0-9_]+")


def _stem(t: str) -> str:
    for suf in ("ing", "ed", "es", "s"):
        if len(t) > len(suf) + 3 and t.endswith(suf):
            return t[: -len(suf)]
    return t


def tokenize(text: str) -> list[str]:
    return [_stem(t) for t in _TOKEN.findall(text.lower()) if t not in _STOP and len(t) > 1]


@dataclass
class Chunk:
    idx: int
    section: str  # top-level section number, e.g. "5" ("" for preamble)
    heading: str  # "5. Smart contract design > Functions"
    text: str
    tokens: Counter = field(default_factory=Counter)
    length: int = 0


_chunks: list[Chunk] | None = None
_df: Counter = Counter()
_avg_len = 1.0


def _split_long(text: str) -> list[str]:
    if len(text) <= MAX_CHUNK_CHARS:
        return [text]
    parts, cur = [], ""
    for para in re.split(r"\n\s*\n", text):
        if cur and len(cur) + len(para) > MAX_CHUNK_CHARS:
            parts.append(cur)
            cur = ""
        if len(para) > MAX_CHUNK_CHARS:  # huge block (code): cut on lines
            if cur:
                parts.append(cur)
                cur = ""
            buf = ""
            for ln in para.split(chr(10)):
                ln = ln[:MAX_CHUNK_CHARS]
                if len(buf) + len(ln) + 1 > MAX_CHUNK_CHARS and buf:
                    parts.append(buf)
                    buf = ""
                buf += ln + chr(10)
            para = buf
        cur += ("\n\n" if cur else "") + para
    if cur.strip():
        parts.append(cur)
    return [p.strip() for p in parts if p.strip()]


def load() -> list[Chunk]:
    global _chunks, _df, _avg_len
    if _chunks is not None:
        return _chunks
    chunks: list[Chunk] = []
    try:
        raw = Path(settings.PROJECT_DOC_PATH).read_text(encoding="utf-8")
    except Exception as e:
        log.warning("project doc not readable (%s); knowledge base empty", e)
        _chunks = []
        return _chunks
    # walk lines, tracking headings (ignore '#' inside code fences)
    h2 = h3 = ""
    sec = ""
    buf: list[str] = []
    in_code = False

    def flush():
        body = "\n".join(buf).strip()
        buf.clear()
        if not body:
            return
        heading = " > ".join(x for x in (h2, h3) if x) or "Preamble"
        for part in _split_long(body):
            chunks.append(Chunk(len(chunks), sec, heading, part))

    for line in raw.splitlines():
        if line.lstrip().startswith("```"):
            in_code = not in_code
        m = None if in_code else re.match(r"^(#{2,3})\s+(.*)", line)
        if m:
            flush()
            title = m.group(2).strip()
            if m.group(1) == "##":
                h2, h3 = title, ""
                n = re.match(r"(\d+)\.", title)
                sec = n.group(1) if n else ""
            else:
                h3 = title
            continue
        buf.append(line)
    flush()
    for c in chunks:
        c.tokens = Counter(tokenize(c.heading + " " + c.text))
        c.tokens.update(tokenize(c.heading))  # heading words count double
        c.length = sum(c.tokens.values())
        for t in c.tokens:
            _df[t] += 1
    _avg_len = (sum(c.length for c in chunks) / len(chunks)) if chunks else 1.0
    _chunks = chunks
    log.info("knowledge base loaded: %d chunks", len(chunks))
    return chunks


def retrieve(query: str, k: int = 4, prefer_sections: list[str] | None = None, boost: float = 1.4) -> list[Chunk]:
    chunks = load()
    if not chunks:
        return []
    q = tokenize(query)
    if not q:
        return []
    n = len(chunks)
    k1, b = 1.5, 0.75
    scored: list[tuple[float, Chunk]] = []
    for c in chunks:
        s = 0.0
        for t in set(q):
            f = c.tokens.get(t, 0)
            if not f:
                continue
            idf = math.log(1 + (n - _df[t] + 0.5) / (_df[t] + 0.5))
            s += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * c.length / _avg_len))
        if s > 0 and prefer_sections and c.section in prefer_sections:
            s *= boost
        if s > 0:
            scored.append((s, c))
    scored.sort(key=lambda x: -x[0])
    return [c for _, c in scored[:k]]


def sections_for(agent_id: str) -> list[Chunk]:
    """All chunks in the agent's preferred sections (document order)."""
    from app.ai.agents import AGENTS

    ag = AGENTS.get(agent_id)
    if not ag:
        return []
    secs = set(ag["sections"])
    return [c for c in load() if c.section in secs]


def format_chunks(chunks: list[Chunk], max_chars: int = 5500) -> str:
    out, total = [], 0
    for c in chunks:
        piece = f"[{c.heading}]\n{c.text}"
        if total + len(piece) > max_chars and out:
            break
        out.append(piece)
        total += len(piece)
    return "\n\n---\n\n".join(out)


# ---------------------------------------------------------------------------
# Codebase map: a compact, auto-generated index of the REAL source files so the
# agents reference actual files/functions instead of inventing them.
# ---------------------------------------------------------------------------
import re as _re
import time as _time
from pathlib import Path as _Path

_MAP_CACHE: dict = {"t": 0.0, "text": ""}
_PROJECT_ROOT = _Path(__file__).resolve().parents[3]
_MAP_SOURCES = [
    ("contracts/contracts", (".sol",), _re.compile(r"^\s*(?:function|event|error|struct|enum|modifier)\s+(\w+)", _re.M)),
    ("backend/app", (".py",), _re.compile(r"^(?:async\s+def|def|class)\s+(\w+)", _re.M)),
    ("frontend/src", (".jsx", ".js"), _re.compile(r"^(?:export\s+(?:default\s+)?)?(?:async\s+)?function\s+(\w+)", _re.M)),
    ("contracts/scripts", (".js",), None),
    ("contracts/test", (".js",), None),
]


def codebase_map(max_chars: int = 7000) -> str:
    """Return a cached (5 min) listing: file path -> top-level functions/classes."""
    if _MAP_CACHE["text"] and _time.time() - _MAP_CACHE["t"] < 300:
        return _MAP_CACHE["text"]
    lines: list[str] = []
    for rel, exts, rx in _MAP_SOURCES:
        base = _PROJECT_ROOT / rel
        if not base.exists():
            continue
        for p in sorted(base.rglob("*")):
            if p.suffix not in exts or "__pycache__" in p.parts or "node_modules" in p.parts:
                continue
            try:
                src = p.read_text(encoding="utf-8", errors="ignore")
            except OSError:
                continue
            names = []
            if rx is not None:
                names = [n for n in rx.findall(src) if not n.startswith("__")]
                names = list(dict.fromkeys(names))[:14]
            path = p.relative_to(_PROJECT_ROOT).as_posix()
            lines.append(f"- {path}" + (f": {', '.join(names)}" if names else ""))
    text = "\n".join(lines)
    if len(text) > max_chars:
        text = text[:max_chars].rsplit("\n", 1)[0] + "\n- ... (truncated)"
    _MAP_CACHE.update(t=_time.time(), text=text)
    return text
