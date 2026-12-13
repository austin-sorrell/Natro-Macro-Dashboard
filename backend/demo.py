"""Optional preview fixture, kept in a separate database from incoming telemetry."""

import math
import random
import time

from storage import connect, insert_event
from telemetry import ACCOUNTS, NECTARS

FIELDS = (
    "Pine Tree Forest",
    "Bamboo Field",
    "Pepper Patch",
    "Coconut Field",
    "Blue Flower Field",
)


async def populate(path):
    db = await connect(path)
    try:
        existing = await db.execute_fetchall("SELECT 1 FROM events LIMIT 1")
        if existing:
            return
        now = int(time.time())
        rng = random.Random(571)
        hourly = []
        for hour in range(30 * 24 - 48):
            hourly.append((now - (720 - hour) * 3600, 0.9 + 0.2 * math.sin(hour / 12)))
        # Higher resolution for the recent sample window.
        anchors = [
            0.43,
            0.46,
            0.38,
            0.54,
            0.51,
            0.61,
            0.67,
            0.62,
            0.74,
            0.70,
            0.57,
            0.69,
            0.76,
            0.83,
            0.76,
            0.93,
            0.86,
            0.96,
            0.88,
            1.0,
        ]
        for point in range(289):
            position = (
                (point / 144 % 1) * (len(anchors) - 1)
                if point < 288
                else len(anchors) - 1
            )
            i = int(position)
            level = anchors[i] + (
                anchors[min(i + 1, len(anchors) - 1)] - anchors[i]
            ) * (position - i)
            noise = rng.uniform(-0.055, 0.055) + 0.018 * math.sin(point * 1.8)
            hourly.append(
                (
                    now - (288 - point) * 600 - 75,
                    (level + noise) * (0.85 if point < 144 else 1),
                )
            )
        for i, a in enumerate(ACCOUNTS):
            rate = [1.42e9, 0.82e9, 0.68e9, 0.54e9, 0.38e9][i]
            total = [1.05e12, 0.50e12, 0.38e12, 0.30e12, 0.21e12][i]
            session = [12.35e9, 9.34e9, 6.21e9, 5.43e9, 3.12e9][i]
            for j, (ts, level) in enumerate(hourly):
                age = now - ts
                ts -= i * 4
                hph = rate * level * (1 + 0.035 * math.sin(j / 7 + i))
                if j == len(hourly) - 1:
                    hph = rate
                uptime = (16 * 3600 + 42 * 60 - age) % 86400
                metrics = {
                    "hph": round(hph),
                    "session": round(session * uptime / 60120),
                    "total": round(total - age * rate * 0.72 / 3600),
                    "uptime": uptime,
                    "task": "Gathering: " + FIELDS[i],
                }
                metrics.update(
                    {n: v + i - 2 for n, v in zip(NECTARS, (92, 78, 85, 64, 96))}
                )
                report = j % 6 == 0 or j == len(hourly) - 1
                kind = "Hourly report" if report else "Status update"
                title = (
                    "Hourly report received" if report else "Gathering in " + FIELDS[i]
                )
                payload = {
                    "embeds": [
                        {
                            "title": title,
                            "fields": [
                                {"name": "Honey / Hour", "value": f"{hph / 1e9:.3f}B"},
                                {"name": "Status", "value": metrics["task"]},
                            ],
                        }
                    ]
                }
                images = (
                    [("sample.png", "hourly-honey-report.png", "Hourly report")]
                    if report
                    else []
                )
                await insert_event(db, a, ts, ts, title, kind, payload, metrics, images)
        await db.commit()
    finally:
        await db.close()


def sample_overview(ids):
    """Sample breakdowns for the overview cards in demo mode only."""
    n = len(ids)
    return {
        "balloon_honey": sum([6.48e9, 4.66e9, 3.12e9, 2.94e9, 1.6e9][i]
                             for i, slot in enumerate(ACCOUNTS) if slot in ids),
        "balloons": 24 * n, "sessions": 4 * n, "ended": 3 * n,
        "time": 60045 * n, "Gathering": 38940 * n, "Converting": 14460 * n,
        "planter_time": 1440 * n, "combat": 2280 * n, "Other": 2925 * n,
        "Disconnects": n, "Total Planters": 18 * n,
    }
