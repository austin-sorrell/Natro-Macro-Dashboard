"""Normalize text telemetry from Discord embeds, preserving unknown metrics as null."""

import re
from decimal import Decimal

ACCOUNTS = ("Main", "Alt1", "Alt2", "Alt3", "Alt4")
NECTARS = ("Comforting", "Motivating", "Satisfying", "Refreshing", "Invigorating")
NUMBER = r"(-?\d[\d,]{0,36}(?:\.\d{1,12})?)\s*([kmbtq]?)\b"
MULTIPLIER = dict(
    zip(("", "k", "m", "b", "t", "q"), (1, 10**3, 10**6, 10**9, 10**12, 10**15))
)
LABELS = {
    "hph": r"honey\s*(?:per|/|an?)\s*(?:hour|hr|h)\b|\bhph\b|hourly honey(?: rate)?",
    "session": r"session honey|honey (?:made|gained)(?: this session)?|honey this session",
    "total": r"(?:lifetime|total) honey|honey total",
    "balance": r"current honey|honey balance",
}


def parse_payload(payload):
    embeds = payload.get("embeds", [])
    if not isinstance(embeds, list):
        embeds = []
    parts = [str(payload.get("content") or "")]
    for embed in embeds:
        if not isinstance(embed, dict):
            continue
        parts.extend(
            str(embed.get(k) or "") for k in ("title", "description", "author_name")
        )
        fields = embed.get("fields")
        for field in fields if isinstance(fields, list) else []:
            if isinstance(field, dict):
                parts.append(f"{field.get('name', '')}: {field.get('value', '')}")
        footer = embed.get("footer")
        if isinstance(footer, dict):
            parts.append(str(footer.get("text", "")))
    clean = re.sub(r"<a?:\w+:\d+>|[\x60*_~]", "", "\n".join(parts))
    result = {}
    for key, pattern in LABELS.items():
        match = re.search(
            r"(?:" + pattern + r")\s*[:=|–\-]?\s*" + NUMBER, clean, re.IGNORECASE
        )
        if key == "hph" and not match:
            match = re.search(
                NUMBER + r"\s*(?:honey\s*)?(?:/|per)\s*(?:hour|hr|h)\b",
                clean,
                re.IGNORECASE,
            )
        if match:
            result[key] = float(
                Decimal(match[1].replace(",", "")) * MULTIPLIER[match[2].lower()]
            )
    # Older StatMonitor versions calculated a negative session/rate when
    # pause covered the HUD and OCR returned part of the balance.
    content = payload.get("content")
    if isinstance(content, str) and content.startswith("Uptime:") and result.get("session", 0) < 0:
        for key in ("balance", "session", "hph"):
            result.pop(key, None)
    for name in NECTARS:
        match = re.search(
            name + r"(?:\s+nectar)?\s*[:=|–\-]?\s*(\d+(?:\.\d+)?)\s*%",
            clean,
            re.IGNORECASE,
        )
        if match and 0 <= float(match[1]) <= 100:
            result[name] = float(match[1])
    uptime = re.search(
        r"(?:up\s*time|session (?:time|duration))\s*[:=\-]?\s*([^\n|]+)",
        clean,
        re.IGNORECASE,
    )
    if uptime:
        value = uptime[1].strip()
        clock = re.match(r"(\d+):(\d\d):(\d\d)", value)
        # Consume consecutive duration tokens only. A balance followed by
        # "Session Honey" on the same line is not a number of seconds.
        units = []
        unit = re.compile(r"(\d+)\s*(days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)(?![a-z])\s*", re.I)
        while match := unit.match(value):
            units.append((match[1], match[2][0]))
            value = re.sub(r"^(?:,\s*|and\s+)", "", value[match.end():], flags=re.I)
        if clock:
            result["uptime"] = sum(
                int(v) * m for v, m in zip(clock.groups(), (3600, 60, 1))
            )
        elif units:
            result["uptime"] = sum(
                int(v) * {"d": 86400, "h": 3600, "m": 60, "s": 1}[u.lower()]
                for v, u in units
            )
    status = re.search(
        r"(?:current\s+)?(?:status|task|activity)\s*[:=]\s*([^\n|]{1,100})",
        clean,
        re.IGNORECASE,
    )
    if not status:
        status = re.search(
            r"\b((?:gathering|collecting|farming)(?:\s*[:\-]|\s+in)?\s+[^\n|]{1,55}|converting(?: honey)?|planter check|reconnecting|idle)\b",
            clean,
            re.IGNORECASE,
        )
    if status:
        result["task"] = status[1].strip()
    title = next(
        (
            e["title"]
            for e in embeds
            if isinstance(e, dict) and isinstance(e.get("title"), str) and e["title"]
        ),
        "",
    )
    summary = str(
        title
        or next(
            (
                e.get("description")
                for e in embeds
                if isinstance(e, dict) and e.get("description")
            ),
            "",
        )
        or payload.get("content")
        or result.get("task")
        or "Webhook received"
    ).strip()[:160]
    summary = (
        re.sub(r"^[*\s]*\[\d{1,2}:\d{2}(?::\d{2})?\][*\s]*", "", summary)
        .replace("**", "")
        .strip()
    )
    return result, summary
