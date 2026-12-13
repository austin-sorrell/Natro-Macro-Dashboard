"""Run in the Windows session that hosts the selected Roblox account."""
import argparse
import ctypes
import io
import os
from pathlib import Path
from ctypes import wintypes
import sqlite3
import time

from session_paths import DATA
import hashlib
from PIL import ImageGrab


def capture():
    user = ctypes.windll.user32
    # Match the actual player process in this desktop session. Window titles and
    # class names can change between Roblox releases.
    kernel = ctypes.windll.kernel32
    kernel.OpenProcess.restype = wintypes.HANDLE
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    kernel.QueryFullProcessImageNameW.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)]
    windows = []

    @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    def visit(hwnd, _):
        if not user.IsWindowVisible(hwnd) or not user.GetWindowTextLengthW(hwnd):
            return True
        pid = wintypes.DWORD()
        user.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        handle = kernel.OpenProcess(0x1000, False, pid.value)
        if handle:
            try:
                path = ctypes.create_unicode_buffer(1024)
                length = wintypes.DWORD(len(path))
                if kernel.QueryFullProcessImageNameW(handle, 0, path, ctypes.byref(length)):
                    if Path(path.value).name.casefold() == "robloxplayerbeta.exe":
                        windows.append(hwnd)
                        return False
            finally:
                kernel.CloseHandle(handle)
        return True

    user.EnumWindows(visit, 0)
    hwnd = windows[0] if windows else None
    if not hwnd or user.IsIconic(hwnd):
        raise ValueError("Open the Roblox game window in this account’s session.")
    image = ImageGrab.grab(window=hwnd).convert("RGB")
    image.thumbnail((1280, 720))
    if max(high for _, high in image.getextrema()) == 0:
        raise ValueError("Roblox returned a blank frame. Restore the game window.")
    output = io.BytesIO()
    image.save(output, format="JPEG", quality=78)
    return output.getvalue()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("slot", choices=["Main", "Alt1", "Alt2", "Alt3", "Alt4"])
    slot = parser.parse_args().slot
    path = DATA / "telemetry.sqlite3"
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.CreateMutexW.argtypes = [wintypes.LPVOID, wintypes.BOOL, wintypes.LPCWSTR]
    kernel.CreateMutexW.restype = wintypes.HANDLE
    key = hashlib.sha256(str(path.resolve()).casefold().encode()).hexdigest()[:16]
    mutex = kernel.CreateMutexW(None, False, f"Local\\NatroCapture-{key}-{slot}")
    if not mutex:
        raise ctypes.WinError(ctypes.get_last_error())
    if ctypes.get_last_error() == 183:
        print("already running", flush=True)
        return
    if not path.is_file():
        raise SystemExit("Start the dashboard first.")
    # A slot belongs to one interactive session, even when multiple users share the installation.
    import msvcrt
    slot_lock = (DATA / f".capture-{slot}.lock").open("a+b")
    slot_lock.seek(0)
    try:
        msvcrt.locking(slot_lock.fileno(), msvcrt.LK_NBLCK, 1)
    except OSError:
        print("slot in use", flush=True)
        return
    db = sqlite3.connect(path, timeout=15)
    heartbeat = 0
    while True:
        now = int(time.time())
        if now - heartbeat >= 15:
            with db:
                db.execute("INSERT OR REPLACE INTO workers VALUES (?,?)", (slot, now))
            if heartbeat == 0:
                print("ready", flush=True)
            heartbeat = now
        task = db.execute("SELECT id FROM captures WHERE account=? AND state='pending' AND requested>? ORDER BY id LIMIT 1", (slot, now-45)).fetchone()
        if task:
            with db:
                claimed = db.execute("UPDATE captures SET state='working' WHERE id=? AND state='pending'", task)
                if not claimed.rowcount:
                    task = None
        if task:
            try:
                image = capture()
                result = ("ready", image, None)
            except Exception as exc:
                result = ("failed", None, str(exc)[:200])
            with db:
                db.execute("UPDATE captures SET state=?,jpeg=?,error=? WHERE id=?", (*result,*task))
        time.sleep(4)


if __name__ == "__main__":
    main()
