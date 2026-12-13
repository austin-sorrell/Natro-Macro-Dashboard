"""Durable on-demand captures, one outstanding request per account."""
import time
from fastapi import Depends, HTTPException
from fastapi.responses import Response
from storage import connect, rows

SCHEMA = """
CREATE TABLE IF NOT EXISTS captures (
 id INTEGER PRIMARY KEY AUTOINCREMENT, account TEXT NOT NULL, requested INTEGER NOT NULL,
 state TEXT NOT NULL, jpeg BLOB, error TEXT
);
CREATE INDEX IF NOT EXISTS captures_by_account ON captures(account,id);
CREATE INDEX IF NOT EXISTS capture_alerts ON captures(state,id) WHERE state IN ('failed','working','pending');
CREATE TABLE IF NOT EXISTS workers (account TEXT PRIMARY KEY, seen INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS preferred (account TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY,value TEXT NOT NULL);
"""


def register(router, db_path, edit_db):
    from dashboard_api import Slot

    @router.put("/accounts/{slot}/main")
    async def prefer(slot: Slot, db=Depends(edit_db)):
        if not await db.execute_fetchall("SELECT id FROM accounts WHERE active=1 AND id=?", (slot,)):
            raise HTTPException(404, "Account unavailable")
        await db.execute("DELETE FROM preferred")
        await db.execute("INSERT INTO preferred VALUES (?)", (slot,))
        await db.commit()
        return {"ok": True}

    @router.post("/live/{slot}")
    async def request_capture(slot: Slot, db=Depends(edit_db)):
        now = int(time.time())
        if not await db.execute_fetchall("SELECT 1 FROM accounts WHERE active=1 AND id=?", (slot,)):
            raise HTTPException(404, "Account unavailable")
        if not await db.execute_fetchall("SELECT 1 FROM workers WHERE account=? AND seen>=?", (slot, now-30)):
            raise HTTPException(409, "Open start.bat in the Windows session running Roblox for this account.")
        recent = await db.execute_fetchall("SELECT id,requested,state FROM captures WHERE account=? ORDER BY id DESC LIMIT 1", (slot,))
        if recent and ((recent[0]["state"] in ("pending","working") and recent[0]["requested"] > now-45) or recent[0]["requested"] > now-4):
            return {"id": recent[0]["id"]}
        cur = await db.execute("INSERT INTO captures(account,requested,state) VALUES (?,?,'pending')",(slot,now))
        await db.commit()
        return {"id": cur.lastrowid}

    @router.get("/live/{slot}")
    async def gallery(slot: Slot, before: int = 0):
        db = await connect(db_path)
        try:
            latest = await rows(db,"SELECT id,requested,state FROM captures WHERE account=? AND state='ready' ORDER BY id DESC LIMIT 1",(slot,))
            result = await rows(db,"SELECT id,requested,state,error FROM captures WHERE account=? AND state='ready' AND id<? AND (?=0 OR id<?) ORDER BY id DESC LIMIT 25",(slot,latest[0]["id"] if latest else 0,before,before))
            status = await rows(db,"SELECT id,requested,state,error FROM captures WHERE account=? ORDER BY id DESC LIMIT 1",(slot,))
            for item in status:
                if item["state"] in ("working","pending") and time.time()-item["requested"] > 45:
                    item.update(state="failed",error="Capture timed out.")
            return {"latest": next(iter(latest),None),"status": next(iter(status),None),"items": result[:24],"more": len(result)>24}
        finally:
            await db.close()

    @router.get("/live/{slot}/{capture_id}")
    async def shot(slot: Slot, capture_id: int):
        db = await connect(db_path)
        try:
            item = await db.execute_fetchall("SELECT jpeg FROM captures WHERE account=? AND id=? AND state='ready'",(slot,capture_id))
            if not item:
                raise HTTPException(404)
            return Response(item[0][0],media_type="image/jpeg",headers={"Cache-Control":"private, no-cache"})
        finally:
            await db.close()
