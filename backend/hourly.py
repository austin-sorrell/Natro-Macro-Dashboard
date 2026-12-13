"""Structured hourly readings emitted by the optional StatMonitor adapter."""

import json
from pydantic import BaseModel, Field, FiniteFloat
from storage import rows


class Planter(BaseModel):
    name: str = Field(max_length=100)
    field: str = Field(max_length=100)
    nectar: str = Field(max_length=100)
    harvest: int


class Hour(BaseModel):
    session_id: str = Field(max_length=64)
    end: int = Field(gt=0)
    uptime: int = Field(ge=0)
    honey: FiniteFloat | None = None
    honey_sec: dict[int, FiniteFloat] = {}
    pollen: dict[int, FiniteFloat] = {}
    buffs: dict[str, dict[int, FiniteFloat]] = {}
    projected: dict[str, FiniteFloat] = {}
    nectars: dict[str, FiniteFloat] = {}
    activity: dict[int, int] = {}
    totals: dict[str, FiniteFloat] = {}
    planters: list[Planter] = Field(default_factory=list, max_length=3)


async def overview_stats(db, ids):
    slots = ",".join("?" for _ in ids)
    latest = await rows(
        db,
        f"""WITH ranked AS (SELECT account, uptime, totals,
        row_number() OVER(PARTITION BY account,session_id ORDER BY end DESC) AS rn
        FROM hourly WHERE account IN ({slots})) SELECT uptime,totals FROM ranked WHERE rn=1""",
        ids,
    )
    totals = {}
    for row in latest:
        for key, val in json.loads(row["totals"]).items():
            totals[key] = totals.get(key, 0) + val
    markers = (
        await rows(
            db,
            f"""SELECT
        sum(CASE WHEN summary LIKE 'Begin: Macro%' THEN 1 ELSE 0 END) AS started,
        sum(CASE WHEN summary LIKE 'End: Macro%' THEN 1 ELSE 0 END) AS ended,
        sum(CASE WHEN summary LIKE 'Converting: Balloon Refreshed%Time:%' THEN 1 ELSE 0 END) AS balloons
        FROM events WHERE account IN ({slots})""",
            ids,
        )
    )[0]
    return {
        "sessions": max(len(latest), markers["started"] or 0) or None,
        "ended": markers["ended"],
        "balloons": markers["balloons"],
        "time": sum(row["uptime"] for row in latest) if latest else None,
        **totals,
    }
