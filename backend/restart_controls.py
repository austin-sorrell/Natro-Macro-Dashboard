"""Fixed Windows actions exposed by the Hardware page."""
import ctypes
import os
import re
import secrets
import subprocess
import time
from collections import deque
from ctypes import wintypes
from threading import Lock
from typing import Literal

from fastapi import Depends, HTTPException, Request
from pydantic import BaseModel, Field, StrictBool


class RestartRequest(BaseModel):
    pin: str = Field(pattern=r"^[0-9]{4}$")
    confirmed: StrictBool


def restart_roblox():
    """Use Natro's reconnect handler in the collector's Windows session."""
    user = ctypes.WinDLL("user32", use_last_error=True)
    user.GetClassNameW.argtypes = (wintypes.HWND, wintypes.LPWSTR, ctypes.c_int)
    user.GetWindowTextW.argtypes = user.GetClassNameW.argtypes
    user.PostMessageW.argtypes = (wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM)
    user.PostMessageW.restype = wintypes.BOOL
    callback = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    user.EnumWindows.argtypes = (callback, wintypes.LPARAM)
    matches = []

    @callback
    def visit(hwnd, _):
        kind = ctypes.create_unicode_buffer(64)
        user.GetClassNameW(hwnd, kind, len(kind))
        if kind.value == "AutoHotkey":
            title = ctypes.create_unicode_buffer(2048)
            user.GetWindowTextW(hwnd, title, len(title))
            if re.search(r"\\natro_macro\.ahk(?: - AutoHotkey|$)", title.value, re.I):
                matches.append(hwnd)
        return True

    user.EnumWindows(visit, 0)
    if len(matches) != 1:
        raise HTTPException(409, "Start one Natro Macro instance in the dashboard’s Windows session.")
    # Natro v1.1.2 ForceReconnect closes Roblox so the running macro can rejoin.
    if not user.PostMessageW(matches[0], 0x5557, 0, 0):
        raise ctypes.WinError(ctypes.get_last_error())


def restart_pc():
    shutdown = os.path.join(os.environ["SystemRoot"], "System32", "shutdown.exe")
    subprocess.run([shutdown, "/r", "/t", "0"], check=True, timeout=8,
                   capture_output=True, creationflags=subprocess.CREATE_NO_WINDOW)


def register_restart_controls(app, authorized, demo):
    pin = os.getenv("DASHBOARD_RESTART_PIN", "")
    failures = deque()
    lock = Lock()
    last_restart = -float("inf")

    @app.post("/api/hardware/restart/{target}", dependencies=[Depends(authorized)])
    def restart(target: Literal["roblox", "pc"], body: RestartRequest, request: Request):
        nonlocal last_restart
        if request.headers.get("sec-fetch-site") not in (None, "same-origin"):
            raise HTTPException(403, "Open the dashboard directly to use restart controls.")
        if not re.fullmatch(r"[0-9]{4}", pin):
            raise HTTPException(409, "Set a four-digit DASHBOARD_RESTART_PIN in backend/.env and restart the dashboard.")
        if not body.confirmed:
            raise HTTPException(400, "Confirm the restart first.")
        if demo or os.name != "nt":
            raise HTTPException(409, "Restart controls are available on the Windows dashboard host.")
        with lock:
            now = time.monotonic()
            while failures and now - failures[0] >= 300:
                failures.popleft()
            if len(failures) >= 5:
                raise HTTPException(429, "Too many incorrect PINs. Try again in five minutes.")
            if not secrets.compare_digest(body.pin.encode(), pin.encode()):
                failures.append(now)
                raise HTTPException(403, "Incorrect restart PIN.")
            if now - last_restart < 30:
                raise HTTPException(429, "A restart was recently requested. Wait 30 seconds.")
            try:
                (restart_roblox if target == "roblox" else restart_pc)()
            except (OSError, subprocess.SubprocessError):
                raise HTTPException(503, "Windows could not accept the restart request.") from None
            last_restart = time.monotonic()
            return {"accepted": True}
