"""Start the Windows dashboard from the active installation."""
import json
import os
import socket
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

from session_updates import candidate, package_version, version

ROOT = Path(os.environ.get("NATRO_INSTALL_ROOT", Path(__file__).resolve().parents[1]))
STATE = ROOT / ".session"


def write(path, value):
    temp = path.with_suffix(".tmp")
    temp.write_text(value, encoding="utf-8")
    temp.replace(path)


def listening(port):
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=.5):
            return True
    except OSError:
        return False


def wait_ready():
    for _ in range(40):
        try:
            for port in (8000,3000):
                with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/session-ready",timeout=2) as r:
                    if json.load(r).get("service") != "natro-dashboard":
                        raise ValueError("Unexpected service")
            return
        except (OSError, ValueError):
            time.sleep(.5)
    raise RuntimeError("Dashboard did not become ready on ports 8000 and 3000. Check the service log for startup errors. Close any old dashboard service windows before upgrading.")


def active_release():
    pointer = STATE / "active.txt"
    if pointer.exists():
        tag = pointer.read_text(encoding="utf-8").strip()
        if version(tag) > package_version(ROOT):
            app = STATE/"releases"/tag
            if package_version(app) == version(tag):
                return app
    return ROOT


def launch(initialize, start):
    import msvcrt

    STATE.mkdir(exist_ok=True)
    with (STATE / "launch.lock").open("a+b") as lock:
        lock.seek(0)
        msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        app = active_release()
        env = {**os.environ, "NATRO_INSTALL_ROOT": str(ROOT)}
        if initialize:
            update = candidate(ROOT, app)
            if update:
                if any(listening(port) for port in (3000, 8000)):
                    raise RuntimeError("Stop the running dashboard services and retry the update.")
                app = update

        start(app, env)
        if initialize and app != ROOT:
            write(STATE / "active.txt", app.name)
