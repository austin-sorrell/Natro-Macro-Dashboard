import json
import time

import aiosqlite
from telemetry import ACCOUNTS, NECTARS, parse_payload

METRICS = ("hph", "session", "total", "balance", "uptime", "task", *NECTARS)
# Shared by the partial index and the bell query. This keeps polling bounded on long sessions.
NOTICE_FILTER = """(
    lower(summary) GLOB 'error:*' OR lower(summary) GLOB 'warning:*'
    OR lower(summary) GLOB 'failed:*' OR lower(summary) GLOB 'disconnected:*'
    OR lower(summary) GLOB 'aborting:*' OR lower(summary) GLOB 'detected: roblox game frozen*'
    OR lower(summary) GLOB 'resetting: character [5-90]*'
    OR lower(summary) GLOB 'resetting: character [1-9][0-9]*'
)"""
SCHEMA = f"""
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS honey_frames (account TEXT PRIMARY KEY, received INTEGER NOT NULL, version INTEGER NOT NULL, image BLOB NOT NULL, mime TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS hourly (account TEXT, end INTEGER, session_id TEXT, uptime INTEGER, totals TEXT, payload TEXT, PRIMARY KEY(account,end));
CREATE TABLE IF NOT EXISTS avatars (account TEXT PRIMARY KEY, png BLOB NOT NULL, version TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY, account TEXT NOT NULL, ts INTEGER NOT NULL,
    received INTEGER NOT NULL, summary TEXT NOT NULL, kind TEXT NOT NULL,
    raw TEXT NOT NULL, hph REAL, session REAL, total REAL, uptime REAL
);
CREATE INDEX IF NOT EXISTS account_ts ON events(account, ts);
CREATE INDEX IF NOT EXISTS events_ts ON events(ts);
CREATE INDEX IF NOT EXISTS notification_events ON events(id) WHERE {NOTICE_FILTER};
CREATE TABLE IF NOT EXISTS metrics (
    account TEXT NOT NULL, name TEXT NOT NULL, value TEXT NOT NULL, ts INTEGER NOT NULL,
    PRIMARY KEY(account,name)
);
CREATE TABLE IF NOT EXISTS images (
    id INTEGER PRIMARY KEY, event_id INTEGER NOT NULL REFERENCES events(id),
    account TEXT NOT NULL, ts INTEGER NOT NULL, filename TEXT NOT NULL,
    original TEXT NOT NULL, kind TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS image_ts ON images(ts);
"""


async def connect(path):
    db = await aiosqlite.connect(path, timeout=15)
    db.row_factory = aiosqlite.Row
    return db


async def initialize(path):
    db = await connect(path)
    try:
        from live import SCHEMA as live_schema
        await db.executescript(SCHEMA + live_schema)
        await db.execute(
            "INSERT OR IGNORE INTO accounts(id,name) SELECT DISTINCT account,replace(account,'Alt','Alt ') FROM events"
        )
        columns = await db.execute_fetchall("PRAGMA table_info(events)")
        if "uptime" not in {column["name"] for column in columns}:
            await db.execute("ALTER TABLE events ADD COLUMN uptime REAL")
        if (await db.execute_fetchall("PRAGMA user_version"))[0][0] == 0:
            await repair_legacy_samples(db)
            await db.execute("PRAGMA user_version=1")
        await db.commit()
    finally:
        await db.close()


async def repair_legacy_samples(db):
    # Older local samples put every field on the Uptime line. Replay those
    # rows once, preserving their raw payloads and unrelated webhook history.
    repaired = {}
    async with db.execute("""SELECT id,account,ts,raw FROM events
            WHERE summary LIKE 'Uptime:%' ORDER BY ts,id""") as cursor:
        async for event in cursor:
            payload = json.loads(event["raw"])
            content = payload.get("content")
            if not isinstance(content, str) or not content.startswith("Uptime:"):
                continue
            metrics, _ = parse_payload(payload)
            if "uptime" not in metrics:
                continue
            await db.execute("UPDATE events SET uptime=?,hph=?,session=? WHERE id=?",
                             (metrics["uptime"], metrics.get("hph"), metrics.get("session"), event["id"]))
            for key in ("uptime", "hph", "session", "balance"):
                if key in metrics:
                    repaired[event["account"], key] = metrics[key]
                if key in metrics or ("Current Honey:" in content and key != "uptime"):
                    # Only replace the current value if this event supplied it.
                    value = repaired.get((event["account"], key))
                    await db.execute("UPDATE metrics SET value=? WHERE account=? AND name=? AND ts=?",
                                     (json.dumps(value), event["account"], key, event["ts"]))


class InactiveAccount(Exception):
    pass


async def insert_event(db, account, ts, received, summary, kind, raw, metrics, images):
    await db.execute(
        "INSERT OR IGNORE INTO accounts(id,name) VALUES (?,?)",
        (account, account.replace("Alt", "Alt ")),
    )
    if not (
        await db.execute_fetchall("SELECT active FROM accounts WHERE id=?", (account,))
    )[0][0]:
        raise InactiveAccount(account)
    if "clock" in metrics:
        last = await db.execute_fetchall("SELECT ts FROM metrics WHERE account=? AND name='archived_sample'", (account,))
        archive = not last or ts - last[0][0] >= 60
        if archive:
            await db.execute("INSERT OR REPLACE INTO metrics VALUES (?, 'archived_sample', '0', ?)", (account, ts))
    await db.executemany(
        """INSERT INTO metrics VALUES (?,?,?,?) ON CONFLICT(account,name) DO UPDATE
        SET value=excluded.value,ts=excluded.ts WHERE excluded.ts>=metrics.ts""",
        [(account, k, json.dumps(v), ts) for k, v in metrics.items() if k in (*METRICS, "clock", "live_balance", "live_hph")],
    )
    if "clock" in metrics and not archive:
        return None
    cursor = await db.execute(
        "INSERT INTO events(account,ts,received,summary,kind,raw,hph,session,total,uptime) VALUES (?,?,?,?,?,?,?,?,?,?)",
        (
            account,
            ts,
            received,
            summary,
            kind,
            json.dumps(raw, ensure_ascii=False),
            *(metrics.get(k) for k in ("hph", "session", "total", "uptime")),
        ),
    )
    await db.executemany(
        "INSERT INTO images(event_id,account,ts,filename,original,kind) VALUES (?,?,?,?,?,?)",
        [(cursor.lastrowid, account, ts, *image) for image in images],
    )
    return cursor.lastrowid


async def rows(db, sql, args=()):
    async with db.execute(sql, args) as cur:
        return [dict(r) async for r in cur]


def total_of(values):
    known = [x for x in values if x is not None]
    return sum(known) if known else None


def mean(values):
    known = [x for x in values if x is not None]
    return sum(known) / len(known) if known else None


async def account_states(db, now):
    stats = {
        r["account"]: r
        for r in await rows(
            db,
            """
        SELECT account, count(*) AS events,max(received) AS last FROM events GROUP BY account""",
        )
    }
    recent = {
        r["account"]: r
        for r in await rows(
            db,
            """
        SELECT account, avg(CASE WHEN ts>=? THEN hph END) AS avg,
        avg(CASE WHEN ts<? THEN hph END) AS previous_avg FROM events WHERE ts>=? GROUP BY account""",
            (now - 86400, now - 86400, now - 172800),
        )
    }
    names = {
        r["id"]: r["name"]
        for r in await rows(db, "SELECT id,name FROM accounts WHERE active=1")
    }
    pictures = {r["account"]: r["version"] for r in await rows(db, "SELECT account,version FROM avatars")}
    states = {
        a: {
            "id": a,
            "name": names[a],
            "avatar": f"/api/accounts/{a}/picture?v={pictures[a]}" if a in pictures else None,
            "events": 0,
            "last": None,
            "avg": None,
            "previous_avg": None,
            **{k: None for k in METRICS},
            **stats.get(a, {}),
            **recent.get(a, {}),
        }
        for a in ACCOUNTS
        if a in names
    }
    preferred = await db.execute_fetchall("SELECT account FROM preferred")
    primary = preferred[0][0] if preferred and preferred[0][0] in states else next(iter(states), None)
    for a in states.values():
        a["primary"] = a["id"] == primary
    live_values = {}
    for r in await rows(db, "SELECT * FROM metrics"):
        if r["name"] == "clock":
            states[r["account"]]["last"] = max(states[r["account"]]["last"] or 0, r["ts"])
        elif r["name"] in ("live_balance", "live_hph"):
            live_values[r["account"], r["name"][5:]] = json.loads(r["value"])
        elif r["name"] in METRICS:
            states[r["account"]][r["name"]] = json.loads(r["value"])
    for (account, name), value in live_values.items():
        states[account][name] = value
    for frame in await rows(db, "SELECT account,received FROM honey_frames"):
        account = states.get(frame["account"])
        if account:
            account["last"] = max(account["last"] or 0, frame["received"])
    for a in states.values():
        age = now - a["last"] if a["last"] is not None else None
        a["health"] = "Waiting" if age is None else "Online" if age <= 3900 else "Stale"
    return list(states.values())


def encode_images(results, demo=False):
    for r in results:
        r["url"] = (
            "/api/sample-report.png"
            if demo
            else f"/uploads/{r['account']}/{r['filename']}"
        )
    return results


async def as_of(db, demo):
    if demo:
        sample = await db.execute_fetchall("SELECT max(received) FROM events")
        return sample[0][0] + 75
    return int(time.time())


async def analytics(db, account, period, demo):
    now = await as_of(db, demo)
    seconds = {"12h": 43200, "24h": 86400, "7d": 604800, "30d": 2592000}[period]
    start = now - seconds
    accounts = await account_states(db, now)
    selected = [a for a in accounts if account in ("all", a["id"])]
    ids = [a["id"] for a in selected]
    slots = ",".join("?" * len(ids))
    condition = f"account IN ({slots})"
    # Assign each sample to a time bucket. Average reports within each account before summing the fleet.
    width = max(60, seconds // 144)
    samples = await rows(
        db,
        f"""SELECT CAST((ts-?)/? AS INTEGER) AS bucket, account, avg(hph) AS rate
        FROM events WHERE {condition} AND ts BETWEEN ? AND ? AND hph IS NOT NULL GROUP BY bucket,account
        ORDER BY bucket""",
        (start, width, *ids, start, now),
    )
    buckets = {}
    for r in samples:
        buckets.setdefault(r["bucket"], {})[r["account"]] = r["rate"]
    series = []
    latest = {}
    for bucket in range(1 + seconds // width):
        ts = start + bucket * width
        for a, v in buckets.get(bucket, {}).items():
            latest[a] = (ts, v)
        values = {a: v for a, (seen, v) in latest.items() if ts - seen < 3900}
        series.append({"ts": ts, **values, "hph": total_of(values.values())})
    period_rates = [p["hph"] for p in series if p["hph"] is not None]
    # A reset starts a new session. Require at least two readings for a measured gain.
    gains = await rows(
        db,
        f"""WITH deltas AS (
          SELECT session, uptime, lag(session) OVER samples AS prev,
                 lag(uptime) OVER samples AS prev_uptime
          FROM events WHERE {condition} AND ts>=? AND session IS NOT NULL
          WINDOW samples AS (PARTITION BY account ORDER BY ts,id))
        SELECT sum(CASE
          WHEN uptime < prev_uptime THEN session
          WHEN (uptime IS NULL OR prev_uptime IS NULL) AND session < prev THEN session
          ELSE session - prev END) AS gain
        FROM deltas WHERE prev IS NOT NULL""",
        (*ids, now - 2592000),
    )
    events = await rows(
        db,
        f"""SELECT id,account,ts,summary,kind FROM events
        WHERE {condition} AND ts>=? ORDER BY ts DESC,id DESC LIMIT 75""",
        (*ids, start),
    )
    reports = await rows(
        db,
        f"SELECT * FROM images WHERE {condition} AND kind='Hourly report' ORDER BY ts DESC,id DESC LIMIT 1",
        ids,
    )
    from hourly import overview_stats

    overview = await overview_stats(db, ids)
    if demo:
        from demo import sample_overview
        overview.update(sample_overview(ids))
    collections = await rows(db, f"""SELECT substr(summary,12) AS name,count(*) AS count
        FROM events WHERE {condition} AND summary LIKE 'Collected: %'
        GROUP BY name ORDER BY count DESC,name""", ids)
    cooldowns = await rows(db, f"""SELECT account,summary,max(ts) AS ts FROM events
        WHERE {condition} AND summary LIKE '%cooldown%' GROUP BY account,summary
        ORDER BY ts DESC LIMIT 10""", ids)
    recent_activity = await rows(db, f"""SELECT account,summary,ts FROM events WHERE {condition}
        AND (summary LIKE 'Starting: %Quest:%' OR summary LIKE 'Converting: Balloon Refreshed%Time:%')
        ORDER BY ts DESC,id DESC LIMIT 12""", ids)
    effects = []
    projected_by_account = {}
    incoming_planters = []
    for row in await rows(db, f"""SELECT h.account,h.end,h.payload FROM hourly h JOIN
        (SELECT account,max(end) AS end FROM hourly WHERE {condition} GROUP BY account) latest
        USING(account,end)""", ids):
        report = json.loads(row["payload"])
        buffs = report.get("buffs", {})
        if now - 3900 <= row["end"] <= now:
            projected_by_account[row["account"]] = report.get("projected", {})
            for planter in report.get("planters", []):
                incoming_planters.append({**planter, "account": row["account"], "reported": row["end"]})
        samples = {name: points[max(points, key=int)] for name, points in buffs.items()
                   if points and name in ("blessing","mondo","clock","bloat","tideblessing")}
        effects.append({"account": row["account"], "end": row["end"], "buffs": samples})
    harvests = await rows(
        db,
        f"""SELECT summary, count(*) AS count FROM events
        WHERE {condition} AND summary LIKE 'Harvested: %' GROUP BY summary""",
        ids,
    )
    planters = {"by_type": {}, "by_field": {}}
    for row in harvests:
        name, split, field = row["summary"][len("Harvested: "):].rpartition(" (")
        if split and field.endswith(")"):
            for group, key in (("by_type", name), ("by_field", field[:-1])):
                planters[group][key] = planters[group].get(key, 0) + row["count"]
    avg = total_of(a["avg"] for a in selected)

    def summed(key):
        return total_of(a[key] for a in selected)

    return {
        "demo": demo,
        "empty": not any(a["last"] is not None for a in selected),
        "honey_frames": await rows(db, f"SELECT account,received,version FROM honey_frames WHERE {condition} ORDER BY account", ids),
        "now": now,
        "accounts": accounts,
        "overview": overview,
        "recent_activity": recent_activity, "collections": collections, "cooldowns": cooldowns, "effects": effects,
        "planters": planters,
        "summary": {
            "hph": summed("hph"),
            "avg": avg,
            "previous_avg": summed("previous_avg"),
            "session": summed("session"),
            "total": summed("total"),
            "balance": summed("balance"),
            "month": gains[0]["gain"],
            "uptime": max(
                (a["uptime"] for a in selected if a["uptime"] is not None), default=None
            ),
            "peak": max(period_rates, default=None),
            "period_avg": mean(period_rates),
        },
        "incoming_planters": incoming_planters,
        "incoming_nectar": {
            n: mean(min(100 - min(100, max(0, a[n])), max(0, projected_by_account.get(a["id"], {}).get(n.lower(), 0)))
                    for a in selected if a[n] is not None)
            for n in NECTARS
        },
        "nectars": {n: mean(a[n] for a in selected) for n in NECTARS},
        "series": series,
        "events": events,
        "reports": encode_images(reports, demo),
    }
