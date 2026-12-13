import json
import os
import secrets
import time
from pathlib import Path
from typing import Literal
from urllib.parse import urlencode

import httpx
from fastapi import Depends, HTTPException, Request
from fastapi.responses import RedirectResponse, JSONResponse, Response
from itsdangerous import BadSignature
from pydantic import BaseModel, Field
from storage import NOTICE_FILTER, connect, rows
from telemetry import ACCOUNTS

Slot = Literal["Main", "Alt1", "Alt2", "Alt3", "Alt4"]


class AccountEdit(BaseModel):
    name: str = Field(min_length=1, max_length=48)
    slot: Slot | None = None


def install_routes(app, db_path, data_dir, authorized, signer):
    from fastapi import APIRouter

    router = APIRouter(prefix="/api", dependencies=[Depends(authorized)])

    async def edit_db():
        db = await connect(db_path)
        try:
            await db.execute("BEGIN IMMEDIATE")
            yield db
        finally:
            await db.close()

    def display_name(body):
        name = body.name.strip()
        if not name:
            raise HTTPException(422, "Enter an account name")
        return name

    @router.post("/accounts", status_code=201)
    async def add(body: AccountEdit, db=Depends(edit_db)):
        taken = {
            r["id"] for r in await rows(db, "SELECT id FROM accounts WHERE active=1")
        }
        slot = body.slot or next((a for a in ACCOUNTS if a not in taken), None)
        if not slot or slot in taken:
            raise HTTPException(
                409, "This slot is occupied or all five slots are in use"
            )
        await db.execute(
            "INSERT INTO accounts VALUES (?,?,1) ON CONFLICT(id) DO UPDATE SET active=1,name=excluded.name",
            (slot, display_name(body)),
        )
        await db.commit()
        return {"id": slot}

    @router.patch("/accounts/{slot}")
    async def rename(slot: Slot, body: AccountEdit, db=Depends(edit_db)):
        result = await db.execute(
            "UPDATE accounts SET name=? WHERE id=? AND active=1",
            (display_name(body), slot),
        )
        if not result.rowcount:
            raise HTTPException(404, "Account no longer exists")
        await db.commit()
        return {"id": slot}

    @router.get("/accounts/{slot}/picture")
    async def picture(slot: Slot):
        db = await connect(db_path)
        try:
            result = await db.execute_fetchall("SELECT png FROM avatars WHERE account=?", (slot,))
            if not result:
                raise HTTPException(404, "No picture")
            return Response(result[0][0], media_type="image/png", headers={"Cache-Control": "private, no-cache"})
        finally:
            await db.close()

    @router.put("/accounts/{slot}/picture")
    async def set_picture(slot: Slot, request: Request, db=Depends(edit_db)):
        if not await db.execute_fetchall("SELECT id FROM accounts WHERE id=? AND active=1", (slot,)):
            raise HTTPException(404, "Account no longer exists")
        png = bytearray()
        async for chunk in request.stream():
            if len(png) + len(chunk) > 65536:
                raise HTTPException(413, "Picture too large")
            png.extend(chunk)
        if png:
            if (png[:8] != bytes.fromhex("89504e470d0a1a0a") or png[12:16] != b"IHDR"
                    or png[16:24] != bytes.fromhex("0000006000000060")):
                raise HTTPException(422, "Expected a 96 by 96 PNG")
            await db.execute("INSERT OR REPLACE INTO avatars VALUES (?,?,?)", (slot, bytes(png), secrets.token_hex(8)))
        else:
            await db.execute("DELETE FROM avatars WHERE account=?", (slot,))
        await db.commit()
        return Response(status_code=204)

    @router.delete("/accounts/{slot}")
    async def delete(slot: Slot, db=Depends(edit_db)):
        result = await db.execute(
            "UPDATE accounts SET active=0 WHERE id=? AND active=1", (slot,)
        )
        if not result.rowcount:
            raise HTTPException(404, "Account no longer exists")
        files = await rows(db, "SELECT filename FROM images WHERE account=?", (slot,))
        for table in ("honey_frames", "images", "metrics", "events", "hourly", "avatars", "captures", "preferred", "workers"):
            await db.execute(f"DELETE FROM {table} WHERE account=?", (slot,))
        await db.commit()
        for file in files:
            (data_dir / "uploads" / slot / file["filename"]).unlink(missing_ok=True)
        return {"id": slot}

    @router.get("/hours")
    async def hours(account: Slot, end: int | None = None):
        db = await connect(db_path)
        try:
            selected = await rows(
                db,
                "SELECT end,payload FROM hourly WHERE account=? AND (? IS NULL OR end=?) ORDER BY end DESC LIMIT 1",
                (account, end, end),
            )
            if not selected:
                return {"report": None}
            at = selected[0]["end"]
            adjacent = (
                await rows(
                    db,
                    "SELECT max(CASE WHEN end<? THEN end END) AS prev,min(CASE WHEN end>? THEN end END) AS next FROM hourly WHERE account=?",
                    (at, at, account),
                )
            )[0]
            trend = await rows(
                db,
                "SELECT end,json_extract(payload,'$.honey') AS honey FROM hourly WHERE account=? AND end>? AND end<=? ORDER BY end",
                (account, at - 86400, at),
            )
            return {
                "report": json.loads(selected[0]["payload"]),
                "trend": trend,
                **adjacent,
            }
        finally:
            await db.close()

    cached = {}

    @router.get("/releases")
    async def releases(request: Request, refresh: bool = False):
        now = time.monotonic()
        if cached and now - cached["at"] < (15 if refresh else 1800):
            return {"items": cached["items"]}
        try:
            items = []
            page = 1
            while True:
                res = await request.app.state.client.get(
                    "https://api.github.com/repos/NatroTeam/NatroMacro/releases",
                    params={"page": page, "per_page": 100},
                )
                res.raise_for_status()
                for release in res.json():
                    if not release["draft"]:
                        items.append(
                            {
                                **{
                                    k: release[k]
                                    for k in (
                                        "tag_name",
                                        "name",
                                        "html_url",
                                        "published_at",
                                        "prerelease",
                                    )
                                },
                                "files": len(release["assets"]),
                            }
                        )
                if "next" not in res.links:
                    break
                page += 1
            items.sort(key=lambda r: r["published_at"], reverse=True)
            cached.update(at=now, items=items)
            return {"items": items}
        except httpx.HTTPError:
            if cached:
                return {"items": cached["items"], "cached": True}
            return {
                **json.loads(
                    Path(__file__)
                    .with_name("releases.json")
                    .read_text(encoding="utf-8")
                ),
                "cached": True,
            }

    client_id = os.getenv("DISCORD_CLIENT_ID")
    secret = os.getenv("DISCORD_CLIENT_SECRET")
    redirect = os.getenv("DISCORD_REDIRECT_URI")
    configured = bool(client_id and secret and redirect)

    async def profile_signer():
        from itsdangerous import URLSafeTimedSerializer
        db = await connect(db_path)
        try:
            result = await db.execute_fetchall("SELECT value FROM app_settings WHERE key='profile_key'")
            if not result:
                await db.execute("INSERT OR IGNORE INTO app_settings VALUES ('profile_key',?)",(secrets.token_hex(32),))
                await db.commit()
                result = await db.execute_fetchall("SELECT value FROM app_settings WHERE key='profile_key'")
            return URLSafeTimedSerializer(result[0][0])
        finally:
            await db.close()

    def cookie(request, key, age, signing=signer):
        try:
            return signing.loads(request.cookies.get(key, ""), salt=key, max_age=age)
        except BadSignature:
            return None

    @router.get("/discord/profile")
    async def profile(request: Request):
        return JSONResponse(
            {"configured": configured, "user": cookie(request, "discord_user", 31536000, await profile_signer())},
            headers={"Cache-Control": "no-store"},
        )

    @router.get("/discord/login")
    async def discord_login():
        if not configured:
            raise HTTPException(503, "Configure Discord sign-in in backend/.env")
        state = secrets.token_urlsafe(32)
        params = urlencode(
            {
                "client_id": client_id,
                "redirect_uri": redirect,
                "response_type": "code",
                "scope": "identify",
                "state": state,
            }
        )
        res = RedirectResponse("https://discord.com/oauth2/authorize?" + params)
        res.set_cookie(
            "discord_state",
            signer.dumps(state, salt="discord_state"),
            max_age=600,
            httponly=True,
            samesite="lax",
            secure=redirect.startswith("https:"),
        )
        return res

    # OAuth returns from discord.com. Validate the browser-bound state even when
    # the optional Strict dashboard-password cookie is absent on this redirect.
    @app.get("/api/discord/callback")
    async def callback(request: Request, state: str = "", code: str = ""):
        saved = cookie(request, "discord_state", 600)
        if (
            not configured
            or not saved
            or not secrets.compare_digest(saved.encode(), state.encode())
            or not code
        ):
            raise HTTPException(
                400,
                "Discord sign-in was cancelled or expired. Return to Linked Accounts and try again.",
            )
        try:
            client = request.app.state.client
            token = await client.post(
                "https://discord.com/api/oauth2/token",
                data={
                    "grant_type": "authorization_code",
                    "code": code,
                    "client_id": client_id,
                    "client_secret": secret,
                    "redirect_uri": redirect,
                },
            )
            token.raise_for_status()
            me = await client.get(
                "https://discord.com/api/users/@me",
                headers={"Authorization": "Bearer " + token.json()["access_token"]},
            )
            me.raise_for_status()
        except httpx.HTTPError:
            raise HTTPException(
                502, "Discord sign-in failed. Return to Linked Accounts to retry."
            )
        user = me.json()
        profile = {
            "id": user["id"],
            "name": user.get("global_name") or user["username"],
            "username": user["username"],
            "avatar": (f"https://cdn.discordapp.com/avatars/{user['id']}/{user['avatar']}.png?size=64" if user.get("avatar")
                       else f"https://cdn.discordapp.com/embed/avatars/{(int(user['id']) >> 22) % 6}.png"),
        }
        response = RedirectResponse("/#linked-accounts", status_code=303)
        response.delete_cookie("discord_state")
        response.set_cookie(
            "discord_user",
            (await profile_signer()).dumps(profile, salt="discord_user"),
            max_age=31536000,
            httponly=True,
            samesite="lax",
            secure=redirect.startswith("https:"),
        )
        return response

    @router.post("/discord/logout")
    async def logout():
        res = JSONResponse({"ok": True})
        res.delete_cookie("discord_user")
        return res

    @router.get("/notifications")
    async def notifications():
        db = await connect(db_path)
        try:
            events = await rows(db, f"""SELECT 'macro-' || e.id || '-' || e.ts AS key,
                e.ts,e.received,e.summary,a.name FROM events e JOIN accounts a ON a.id=e.account
                WHERE {NOTICE_FILTER} ORDER BY e.id DESC LIMIT 100""")
            captures = await rows(db, """SELECT 'capture-' || c.account || '-' || c.id AS key,
                c.requested AS ts, c.requested AS received, coalesce(c.error,'Capture timed out.') AS summary,
                a.name FROM captures c JOIN accounts a ON a.id=c.account
                WHERE c.state='failed' OR (c.state IN ('working','pending') AND c.requested<?)
                ORDER BY c.id DESC LIMIT 100""", (int(time.time())-45,))
            return sorted(events + captures, key=lambda item: item["received"], reverse=True)[:100]
        finally:
            await db.close()

    from live import register
    register(router, db_path, edit_db)
    app.include_router(router)
