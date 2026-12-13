import json
import logging
import os
import secrets
import time
from collections import deque
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from email import policy
from email.parser import BytesParser
from pathlib import Path
from typing import Annotated, Literal
from uuid import uuid4

import aiosqlite
import httpx
from hardware import system_health
from restart_controls import register_restart_controls
from session_paths import DATA
from fastapi import (
    BackgroundTasks,
    Depends,
    FastAPI,
    HTTPException,
    Query,
    Request,
    Response,
)
from fastapi.responses import FileResponse, JSONResponse
from itsdangerous import BadSignature, URLSafeTimedSerializer
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile
from hourly import Hour
from dashboard_api import install_routes
from storage import (
    InactiveAccount,
    analytics,
    as_of,
    connect,
    encode_images,
    initialize,
    insert_event,
    rows,
)
from telemetry import ACCOUNTS, parse_payload

ROOT = Path(__file__).resolve().parent
DB = DATA / "telemetry.sqlite3"
DEMO = os.getenv("NATRO_DEMO", "0") == "1"
DEMO_DB = DATA / "sample.sqlite3"
PASSWORD = os.getenv("DASHBOARD_PASSWORD", "")
signer = URLSafeTimedSerializer(secrets.token_hex(32))
failed_logins = deque(maxlen=20)
Account = Literal["all", "Main", "Alt1", "Alt2", "Alt3", "Alt4"]
logger = logging.getLogger(__name__)
MAX_BODY = 32 * 1024 * 1024


@asynccontextmanager
async def lifespan(app):
    DATA.mkdir(parents=True, exist_ok=True)
    await initialize(DB)
    if DEMO:
        from demo import populate

        await initialize(DEMO_DB)
        await populate(DEMO_DB)
    async with httpx.AsyncClient(timeout=12) as client:
        app.state.client = client
        yield


app = FastAPI(
    title="Natro Macro Dashboard",
    lifespan=lifespan,
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)


@app.get("/api/session-ready")
async def session_ready():
    return {"service": "natro-dashboard"}


def authorized(request: Request):
    if not PASSWORD:
        return
    try:
        if (
            signer.loads(request.cookies.get("natro_session", ""), max_age=7 * 86400)
            == "viewer"
        ):
            return
    except BadSignature:
        pass
    raise HTTPException(401, "Dashboard password required")


@app.post("/api/login")
async def login(request: Request):
    now = time.monotonic()
    while failed_logins and failed_logins[0] < now - 60:
        failed_logins.popleft()
    if len(failed_logins) >= 20:
        raise HTTPException(429, "Too many attempts. Try again in a minute.")
    try:
        body = await request.json()
        password = body["password"]
        if not isinstance(password, str):
            raise TypeError()
    except (ValueError, KeyError, TypeError):
        raise HTTPException(400, "Enter your dashboard password")
    if not secrets.compare_digest(password.encode(), PASSWORD.encode()):
        failed_logins.append(now)
        raise HTTPException(401, "Incorrect password")
    response = JSONResponse({"ok": True})
    response.set_cookie(
        "natro_session",
        signer.dumps("viewer"),
        httponly=True,
        samesite="strict",
        max_age=7 * 86400,
        secure=request.headers.get("x-forwarded-proto") == "https"
        or request.url.scheme == "https",
    )
    return response


async def reading_db():
    db = await connect(DB)
    try:
        await db.execute("BEGIN")
        if DEMO and not await db.execute_fetchall("SELECT id FROM accounts LIMIT 1"):
            await db.close()
            db = await connect(DEMO_DB)
            await db.execute("BEGIN")
            yield db, True
        else:
            yield db, False
    finally:
        await db.close()


Source = Annotated[tuple[aiosqlite.Connection, bool], Depends(reading_db)]


async def forward(client, url, raw, ctype):
    try:
        result = await client.post(url, content=raw, headers={"Content-Type": ctype})
        if result.status_code >= 400:
            logger.warning("Discord forwarding returned HTTP %s", result.status_code)
    except httpx.HTTPError:
        logger.warning("Discord forwarding failed. Local telemetry was saved.")


def image_suffix(data):
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if data.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if data.startswith((b"GIF87a", b"GIF89a")):
        return ".gif"
    if data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        return ".webp"
    return None


def parse_hour(content):
    try:
        return Hour.model_validate_json(content)
    except ValueError:
        logger.warning("Invalid natro-hour.json attachment; saving the available report metrics and image.")
        return None


def parse_natro_multipart(raw, ctype):
    """Some AHK senders use LF-delimited MIME headers and mix LF and CRLF parts."""
    if "\r" in ctype or "\n" in ctype:
        raise ValueError("Invalid content type")
    message = BytesParser(policy=policy.default).parsebytes(
        b"Content-Type: " + ctype.encode("latin1") + b"\r\n\r\n" + raw
    )
    if not message.is_multipart():
        raise ValueError("Malformed multipart body")
    payload, attached, detail = {}, [], None
    for part in message.iter_parts():
        content = part.get_payload(decode=True)
        if part.get_param("name", header="content-disposition") == "payload_json":
            payload = json.loads(content)
        elif part.get_filename() == "natro-hour.json":
            detail = parse_hour(content)
        elif part.get_filename() and (ext := image_suffix(content)):
            attached.append((Path(part.get_filename()).name[:180], ext, content))
    return payload, attached, detail


def sample_time(payload, received):
    embeds = payload.get("embeds")
    for embed in embeds if isinstance(embeds, list) else []:
        if not isinstance(embed, dict):
            continue
        try:
            value = datetime.fromisoformat(str(embed["timestamp"]))
            if value.tzinfo is None:
                value = value.replace(tzinfo=UTC)
            ts = int(value.timestamp())
            if 0 < ts <= received + 60:
                return min(ts, received)
        except (ValueError, KeyError, OverflowError, OSError):
            continue
    return received


@app.post("/api/webhook", status_code=204)
async def webhook(
    request: Request,
    background: BackgroundTasks,
    account: Literal["Main", "Alt1", "Alt2", "Alt3", "Alt4"] = "Main",
):
    # Remote submissions through the dashboard proxy use the same viewer gate.
    if request.headers.get("x-forwarded-host"):
        authorized(request)
    ctype = request.headers.get("content-type", "")
    buffer = bytearray()
    async for chunk in request.stream():
        if len(buffer) + len(chunk) > MAX_BODY:
            raise HTTPException(413, "Report exceeds 32 MB")
        buffer.extend(chunk)
    raw = bytes(buffer)
    attached = []
    detail = None
    try:
        if ctype.lower().startswith("multipart/form-data"):
            first_line = raw.lstrip(b"\r\n").partition(b"\n")[0]
            if not first_line.endswith(b"\r"):
                payload, attached, detail = await run_in_threadpool(
                    parse_natro_multipart, raw, ctype
                )
            else:

                async def receive():
                    return {"type": "http.request", "body": raw, "more_body": False}

                copy = Request(request.scope, receive)
                async with copy.form(
                    max_files=12, max_fields=100, max_part_size=MAX_BODY
                ) as form:
                    payload = json.loads(form.get("payload_json", "{}"))
                    for _, v in form.multi_items():
                        if isinstance(v, UploadFile):
                            filedata = await v.read()
                            if v.filename == "natro-hour.json":
                                detail = parse_hour(filedata)
                                continue
                            ext = image_suffix(filedata)
                            if ext:
                                attached.append(
                                    (
                                        Path(v.filename or "report").name[:180],
                                        ext,
                                        filedata,
                                    )
                                )
        elif ctype.lower().startswith("application/json"):
            payload = json.loads(raw)
        else:
            raise HTTPException(415, "Use application/json or multipart/form-data")
        if not isinstance(payload, dict):
            raise TypeError()
    except (ValueError, TypeError, UnicodeError):
        raise HTTPException(400, "Invalid Discord payload")
    metrics, summary = parse_payload(payload)
    running = payload.get("dashboard_running")
    if request.query_params.get("sample") == "1" and running in (0, 1) and "uptime" in metrics:
        if not running:
            for key in ("balance", "hph", "session"):
                metrics.pop(key, None)
        metrics["clock"] = [metrics["uptime"], bool(running)]
        for field in ("balance", "hph"):
            if field in metrics:
                metrics["live_" + field] = metrics[field]
    received = int(time.time())
    ts = sample_time(payload, received)
    frame = next((item for item in attached if item[0].lower() == "honey.png"), None)
    if frame and "current honey/pollen" in summary.lower():
        db = await connect(DB)
        try:
            await db.execute("INSERT OR IGNORE INTO accounts(id,name) VALUES (?,?)", (account, account.replace("Alt", "Alt ")))
            if not (await db.execute_fetchall("SELECT active FROM accounts WHERE id=?", (account,)))[0][0]:
                raise HTTPException(409, "Account is inactive")
            await db.execute("""INSERT INTO honey_frames VALUES (?,?,1,?,?)
                ON CONFLICT(account) DO UPDATE SET received=excluded.received,version=version+1,
                image=excluded.image,mime=excluded.mime""",
                (account, received, frame[2], "image/" + frame[1][1:].replace("jpg", "jpeg")))
            await db.commit()
        finally:
            await db.close()
        destination = os.getenv("DISCORD_WEBHOOK_" + account.upper())
        if destination and request.query_params.get("hud") != "1":
            background.add_task(forward, request.app.state.client, destination, raw, ctype)
        # Natro expects a numeric Discord message ID so it can refresh this same image.
        return JSONResponse({"id": "1"}) if request.query_params.get("wait") == "true" else Response(status_code=204)
    report = any(
        k
        in (
            summary + " " + json.dumps(payload) + " " + " ".join(a[0] for a in attached)
        ).lower()
        for k in ("hourly", "hour report", "honey graph", "honeygraph")
    )
    if detail:
        report = True
        metrics.setdefault("uptime", detail.uptime)
        if detail.honey is not None:
            metrics.setdefault("hph", detail.honey)
    kind = (
        "Hourly report"
        if report
        else "Screenshot"
        if attached
        else "Status update"
        if metrics
        else "Webhook"
    )
    images, paths = [], []
    db = await connect(DB)
    try:
        for name, ext, contents in attached:
            folder = DATA / "uploads" / account
            folder.mkdir(parents=True, exist_ok=True)
            file = folder / (uuid4().hex + ext)
            paths.append(file)
            await run_in_threadpool(file.write_bytes, contents)
            images.append((file.name, name, kind))
        event_id = await insert_event(
            db, account, ts, received, summary, kind, payload, metrics, images
        )
        if detail:
            await db.execute(
                "INSERT OR REPLACE INTO hourly VALUES (?,?,?,?,?,?)",
                (
                    account,
                    detail.end,
                    detail.session_id,
                    detail.uptime,
                    json.dumps(detail.totals),
                    detail.model_dump_json(),
                ),
            )
        await db.commit()
    except Exception as exc:
        await db.rollback()
        for file in paths:
            file.unlink(missing_ok=True)
        if isinstance(exc, InactiveAccount):
            raise HTTPException(
                409, "Add this slot again in Macro Accounts before sending telemetry"
            ) from exc
        raise
    finally:
        await db.close()
    url = os.getenv("DISCORD_WEBHOOK_" + account.upper())
    if url and request.query_params.get("sample") != "1":
        background.add_task(forward, request.app.state.client, url, raw, ctype)
    if request.query_params.get("wait") == "true":
        return JSONResponse({"id": str(event_id)})
    return Response(status_code=204)


@app.get("/api/live-readings", dependencies=[Depends(authorized)])
async def live_readings(source: Source, account: Account = "all"):
    db, demo = source
    now = await as_of(db, demo)
    args = () if account == "all" else (account,)
    selection = "a.active=1" + (" AND a.id=?" if args else "")
    values = await rows(db, f"""SELECT m.account,m.name,m.value,m.ts FROM metrics m
        JOIN accounts a ON a.id=m.account WHERE {selection} AND m.name IN
        ('clock','live_balance','live_hph','balance','total','hph','session','uptime')""", args)
    accounts = {}
    for row in values:
        entry = accounts.setdefault(row["account"], {})
        entry[row["name"]] = json.loads(row["value"])
        if row["name"] == "clock":
            entry["as_of"] = row["ts"]
    frames = await rows(db, f"""SELECT account,received,version FROM honey_frames
        JOIN accounts a ON a.id=account WHERE {selection} ORDER BY account""", args)
    return JSONResponse({"now": now, "accounts": list(accounts.values()), "frames": frames},
                        headers={"Cache-Control": "no-store"})


@app.get("/api/honey-frame/{slot}", dependencies=[Depends(authorized)])
async def honey_frame(slot: Literal["Main", "Alt1", "Alt2", "Alt3", "Alt4"], source: Source):
    frames = await source[0].execute_fetchall("SELECT image,mime FROM honey_frames WHERE account=?", (slot,))
    if not frames:
        raise HTTPException(404, "Waiting for a honey and pollen image")
    return Response(frames[0]["image"], media_type=frames[0]["mime"], headers={"Cache-Control": "private, no-store"})


@app.get("/api/analytics", dependencies=[Depends(authorized)])
async def get_analytics(
    source: Source,
    account: Account = "all",
    range: Literal["12h", "24h", "7d", "30d"] = "24h",
):
    db, demo = source
    return JSONResponse(
        await analytics(db, account, range, demo), headers={"Cache-Control": "no-store"}
    )


@app.get("/api/events/{event_id}", dependencies=[Depends(authorized)])
async def event(event_id: int, source: Source):
    records = await rows(source[0], "SELECT raw FROM events WHERE id=?", (event_id,))
    if not records:
        raise HTTPException(404, "Event not found")
    return json.loads(records[0]["raw"])


@app.get("/api/events", dependencies=[Depends(authorized)])
async def event_page(
    source: Source,
    account: Account = "all",
    range: Literal["12h", "24h", "7d", "30d"] = "30d",
    offset: int = Query(0, ge=0),
):
    start = (
        await as_of(*source)
        - {"12h": 43200, "24h": 86400, "7d": 604800, "30d": 2592000}[range]
    )
    result = await rows(
        source[0],
        """SELECT id,ts,account,summary,kind FROM events
        WHERE (?='all' OR account=?) AND ts>=? ORDER BY ts DESC,id DESC LIMIT 51 OFFSET ?""",
        (account, account, start, offset),
    )
    return {"items": result[:50], "more": len(result) > 50}


@app.get("/api/reports", dependencies=[Depends(authorized)])
async def report_page(
    source: Source,
    account: Account = "all",
    date: str = "",
    offset: int = Query(0, ge=0),
):
    start, end = 0, 2**40
    if date:
        try:
            start = int(
                datetime.strptime(date, "%Y-%m-%d").replace(tzinfo=UTC).timestamp()
            )
        except ValueError:
            raise HTTPException(422, "Use YYYY-MM-DD")
        start += 5 * 3600  # Calendar dates in the dashboard use fixed EST.
        end = start + 86400
    result = await rows(
        source[0],
        """SELECT * FROM images WHERE kind='Hourly report' AND (?='all' OR account=?) AND ts>=? AND ts<?
        ORDER BY ts DESC,id DESC LIMIT 25 OFFSET ?""",
        (account, account, start, end, offset),
    )
    return {"items": encode_images(result[:24], source[1]), "more": len(result) > 24}


@app.delete("/api/reports/{report_id}", dependencies=[Depends(authorized)])
async def delete_report(report_id: int, request: Request):
    if request.headers.get("sec-fetch-site") not in (None, "same-origin"):
        raise HTTPException(403, "Open the dashboard directly to delete reports.")
    db = await connect(DB)
    try:
        deleted = await rows(
            db, "DELETE FROM images WHERE id=? AND kind='Hourly report' RETURNING account, filename",
            (report_id,),
        )
        if not deleted:
            raise HTTPException(404, "This report was already removed or is sample data.")
        await db.commit()
    finally:
        await db.close()
    account, filename = deleted[0]["account"], deleted[0]["filename"]
    if account in ACCOUNTS and Path(filename).name == filename:
        try:
            await run_in_threadpool((DATA / "uploads" / account / filename).unlink, missing_ok=True)
        except OSError:
            logger.exception("Could not remove file for deleted report %s", report_id)
    return {"deleted": True}


@app.get("/api/sample-report.png", dependencies=[Depends(authorized)])
async def sample_report():
    if not DEMO:
        raise HTTPException(404)
    return FileResponse(ROOT / "sample-report.png")


@app.get("/uploads/{account}/{filename}", dependencies=[Depends(authorized)])
async def get_file(account: str, filename: str):
    import re

    if account not in ACCOUNTS or not re.fullmatch(
        r"[a-f0-9]{32}\.(png|jpg|gif|webp)", filename
    ):
        raise HTTPException(404)
    path = DATA / "uploads" / account / filename
    if not path.is_file():
        raise HTTPException(404)
    return FileResponse(
        path,
        headers={
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
        },
    )


install_routes(app, DB, DATA, authorized, signer)

app.get("/api/system-health", dependencies=[Depends(authorized)])(system_health)

register_restart_controls(app, authorized, DEMO)
