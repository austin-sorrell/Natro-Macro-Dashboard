"""Windows setup and session manager for the dashboard."""
import hashlib
import os
from pathlib import Path
import queue
import subprocess
import sys
import threading
import tkinter as tk
from tkinter import messagebox, ttk
import webbrowser

ROOT = Path(__file__).resolve().parents[1]
from start_session import STATE, launch, listening, wait_ready

URL = "http://localhost:3000"
BG = "#101824"
FG = "#f4f7fb"
MUTED = "#aab9c9"
ACCENT = "#ffcd66"
SLOTS = ("Main", "Alt1", "Alt2", "Alt3", "Alt4")


# Only remove unmodified launchers shipped in the previous download.
def remove_old_launchers():
    fingerprints = {
        "backend/capture.bat": "d52fad5323942bf1b48f034c513c0cc65cddeb70c31e3b078b474f3bd9612d71",
        "start-session.bat": "58dd1242e2b5b0d9426a84a0f372a391bd696b80bfdcf2abab0c16833ea7e03a",
        "start-live-capture.bat": "6b26753d64b00280183ae1dc5063cfd72aaf208f66d68cd0ded68843a1894830",
        "start-dashboard.bat": "f052da852b4e7bf5815f18d71d44afea1676b497e5a8431bc7fbe57e868d7d72",
        "startsession.bat": "2737824ed900245ed326bee56d95290c9175b24ba840d912fa2807273fa783b4",
        "Natro Dashboard.pyw": "9eb9e02c66d20ae87d1d0d7c22638c37dcda48e43403bebe094e51e746a7990e",
    }
    for name, digest in fingerprints.items():
        path = ROOT / name
        if path.is_file() and hashlib.sha256(path.read_bytes()).hexdigest() == digest:
            path.unlink()


class Wizard:
    def __init__(self, window):
        self.window = window
        self.events = queue.Queue()
        self.processes = []
        self.busy = False
        self.log = STATE / f"wizard-{os.getpid()}.log"
        self.setup = "--setup" in sys.argv
        window.title("Natro Dashboard")
        window.configure(bg=BG)
        window.minsize(560, 330)
        panel = tk.Frame(window, bg=BG, padx=32, pady=26)
        panel.pack(fill="both", expand=True)
        self.label(panel, "NATRO  /  ANALYTICS", 10, ACCENT).pack(anchor="w")
        self.heading = self.label(panel, "", 23, FG)
        self.heading.pack(anchor="w", pady=(19, 8))
        self.description = self.label(panel, "", 11, MUTED)
        self.description.pack(anchor="w", fill="x")
        self.bar = ttk.Progressbar(panel, mode="indeterminate")
        self.bar.pack(fill="x", pady=22)
        actions = tk.Frame(panel, bg=BG)
        actions.pack(anchor="w")
        self.primary = tk.Button(actions, bg=ACCENT, fg=BG, relief="flat", padx=16, pady=7)
        self.primary.pack(side="left")
        self.secondary = ttk.Button(actions)
        self.secondary.pack(side="left", padx=12)
        self.home()
        self.capture_status = ""
        install_key = hashlib.sha256(str(ROOT).casefold().encode()).hexdigest()[:16]
        self.preference = Path(os.environ["LOCALAPPDATA"]) / "NatroDashboard" / install_key / "capture-slot.txt"
        self.slot = ""
        if self.preference.is_file():
            self.slot = self.preference.read_text(encoding="utf-8").strip()
        if not self.setup and (self.slot not in SLOTS or "--choose-slot" in sys.argv):
            self.heading.config(text="Live Capture account")
            self.description.config(text="Choose the account that runs Roblox in this Windows session.")
            choice = ttk.Combobox(panel, values=SLOTS, state="readonly", width=12)
            choice.set(self.slot if self.slot in SLOTS else "Main")
            choice.pack(before=self.bar, anchor="w", pady=(10, 0))

            def select_slot():
                self.slot = choice.get()
                try:
                    self.preference.parent.mkdir(parents=True, exist_ok=True)
                    self.preference.write_text(self.slot, encoding="utf-8")
                except OSError as exc:
                    messagebox.showerror("Save account", str(exc))
                    return
                choice.destroy()
                self.begin(False)

            self.primary.config(text="Start session", state="normal", command=select_slot)
        else:
            window.after_idle(lambda: self.begin(self.setup))
        window.protocol("WM_DELETE_WINDOW", self.close)
        window.after(120, self.poll)

    def label(self, parent, value, size, color):
        return tk.Label(parent, text=value, font=("Segoe UI", size), bg=BG,
                        fg=color, anchor="w", justify="left", wraplength=485)

    def home(self):
        self.primary.config(text="Working…", state="disabled")
        self.secondary.config(text="View log", command=self.show_log)

    def begin(self, update):
        self.last_update = update
        self.busy = True
        self.primary.config(state="disabled")

        self.heading.config(text="Setting up your dashboard" if update else "Starting your dashboard")
        self.description.config(text="Checking dashboard releases…" if update else "Checking the installation…")
        self.bar.start(12)
        threading.Thread(target=self.work, args=(update,), daemon=True).start()

    def start_services(self, app, env):
        hidden = dict(cwd=app, env=env, creationflags=subprocess.CREATE_NO_WINDOW,
                      stdin=subprocess.DEVNULL)
        cmd = [env["COMSPEC"], "/d", "/c", r"backend\services.bat" if (app / "backend/services.bat").is_file() else "start-dashboard.bat"]
        with self.log.open("w", encoding="utf-8") as log:
            output = dict(stdout=log, stderr=subprocess.STDOUT)
            if self.setup:
                self.events.put(("status", "Installing dependencies and building the website. This may take several minutes."))
                subprocess.run(cmd + ["prepare"], **hidden, **output, check=True)
                return
            if (ROOT / "initalize.bat").exists():
                raise RuntimeError("Run initalize.bat to finish setup, then reopen start.bat.")
            self.events.put(("status", "Starting the services and checking both dashboard connections…"))
            for role, port in (("collector", 8000), ("dashboard", 3000)):
                if not listening(port):
                    self.processes.append(subprocess.Popen(cmd + [role], **hidden, **output))
            wait_ready()
            python = app / "backend/.venv/Scripts/python.exe"
            subprocess.run([str(python), "backend/laptop_link.py"], **hidden, **output, check=True)

            # A second Windows session still needs its own worker when the HTTP services already exist.
            try:
                worker = subprocess.Popen(
                    [str(python), str(ROOT / "backend/live_capture.py"), self.slot],
                    **hidden, stdout=subprocess.PIPE, stderr=log, text=True,
                )
                self.processes.append(worker)
                with worker.stdout as pipe:
                    status = pipe.readline().strip()
                if status in ("ready", "already running"):
                    self.capture_status = f"Live Capture is ready for {self.slot}."
                elif status == "slot in use":
                    self.capture_status = f"{self.slot} is assigned to another running session."
                else:
                    self.capture_status = "Live Capture could not start. Open View log for details."
            except OSError as exc:
                self.capture_status = f"Live Capture could not start: {exc}"

    def stop_owned(self):
        for proc in self.processes[:]:
            if proc.poll() is None:
                result = subprocess.run(["taskkill", "/PID", str(proc.pid), "/T", "/F"],
                                        capture_output=True, creationflags=subprocess.CREATE_NO_WINDOW)
                if result.returncode and proc.poll() is None:
                    raise RuntimeError("Windows could not stop a dashboard service. Please retry.")
                proc.wait(timeout=10)
            self.processes.remove(proc)

    def work(self, update):
        try:
            launch(update, start=self.start_services)
            if self.setup:
                remove_old_launchers()
                (ROOT / "initalize.bat").unlink(missing_ok=True)
                self.events.put(("installed", ""))
            else:
                self.events.put(("ready", ""))
        except Exception as exc:
            try:
                self.stop_owned()
            except Exception as cleanup:
                exc = RuntimeError(f"{exc}\n{cleanup}")
            self.events.put(("error", str(exc)))

    def poll(self):
        while not self.events.empty():
            event, message = self.events.get()
            if event == "status":
                self.description.config(text=message)
                continue
            self.busy = False
            self.bar.stop()
            if event == "installed":
                messagebox.showinfo("Setup complete", "Double-click start.bat to open your dashboard.")
                self.window.destroy()
                return
            if event == "ready":
                webbrowser.open(URL)
                self.heading.config(text="Your dashboard is ready")
                self.description.config(text=self.capture_status + " Keep this window open while using the dashboard.")
                self.primary.config(text="Open dashboard", command=lambda: webbrowser.open(URL), state="normal")
                self.secondary.config(text="View log", command=self.show_log, state="normal")
            else:
                self.home()
                self.heading.config(text="Setup needs attention")
                self.description.config(text=message)
                self.primary.config(text="Retry", state="normal", command=lambda: self.begin(self.last_update))
                self.secondary.config(text="View log", command=self.show_log, state="normal")
        self.window.after(120, self.poll)

    def show_log(self):
        if self.log.exists():
            subprocess.Popen(["notepad.exe", str(self.log)])
        else:
            messagebox.showinfo("Setup log", "Setup stopped before the service log was created.")

    def close(self):
        if self.busy:
            messagebox.showinfo("Setup in progress", "Setup is running. You can minimize this window while it finishes.")
            return
        if self.processes:
            if not messagebox.askyesno("End session?", "Stop the dashboard services started by this window?"):
                return
            try:
                self.stop_owned()
            except Exception as exc:
                messagebox.showerror("End session", str(exc))
                return
        self.window.destroy()


if __name__ == "__main__":
    window = tk.Tk()
    Wizard(window)
    window.mainloop()
