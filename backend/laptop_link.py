"""Write the laptop's dashboard bookmark from the host PC's Tailscale status."""

import ipaddress
import json
import os
from pathlib import Path
import shutil
import subprocess


def dashboard_url(status):
    if status.get("BackendState") != "Running":
        return None
    for value in status.get("TailscaleIPs") or []:
        address = ipaddress.ip_address(value)
        if address.version == 4:
            return f"http://{address}:3000"
    return None


def main():
    cli = shutil.which("tailscale") or str(
        Path(os.environ.get("ProgramFiles", r"C:\Program Files"))
        / "Tailscale"
        / "tailscale.exe"
    )
    try:
        result = subprocess.run(
            [cli, "status", "--json"], capture_output=True, timeout=10, check=True
        )
        url = dashboard_url(json.loads(result.stdout))
    except (OSError, ValueError, subprocess.SubprocessError):
        url = None
    message = url or (
        "Connect Tailscale on this PC and run start.bat again to get your laptop link."
    )
    destination = Path(os.getenv("NATRO_INSTALL_ROOT", Path(__file__).resolve().parent.parent)) / "laptop-link.txt"
    destination.write_text(message + "\n", encoding="utf-8")
    print(message)
    print(f"Saved in {destination.name}")


if __name__ == "__main__":
    main()
