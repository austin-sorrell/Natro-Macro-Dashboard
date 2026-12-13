"""Read host sensors only while the hardware monitor is requested."""
import csv
import json
import math
import os
import platform
import shutil
import subprocess
import threading
import time

import psutil

_lock = threading.Lock()
_last = 0
_sample = {}


def output(command, timeout=3):
    try:
        return subprocess.check_output(command, timeout=timeout, text=True, errors="replace",
                                      stderr=subprocess.DEVNULL, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)).strip()
    except (OSError, subprocess.SubprocessError):
        return ""


def number(value):
    try:
        return float(value)
    except (ValueError, TypeError):
        return None


def positive(value):
    watts = number(value)
    return watts if watts is not None and math.isfinite(watts) and watts > 0 else None


def sample():
    cpu_watts = gpu_watts = measured_watts = None
    memory = psutil.virtual_memory()
    roblox = 0
    for proc in psutil.process_iter(["name", "memory_info"]):
        item = proc.info
        if (item["name"] or "").lower() == "robloxplayerbeta.exe" and item["memory_info"]:
            roblox += item["memory_info"].rss
    result = dict(cpu_name=platform.processor() or platform.machine(), cpu_pct=psutil.cpu_percent(interval=.2),
                  cpu_c=None, gpu_name=None, gpu_pct=None, gpu_c=None, ram_total=memory.total,
                  ram_used=memory.total-memory.available, roblox_ram=roblox, uptime=int(time.time()-psutil.boot_time()))
    if os.name == "nt":
        import winreg
        try:
            with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r"HARDWARE\DESCRIPTION\System\CentralProcessor\0") as key:
                result["cpu_name"] = winreg.QueryValueEx(key, "ProcessorNameString")[0].strip()
        except OSError:
            pass
        # Windows has no universal CPU package temperature API. Use the sensor provider if running.
        script = """
        $sensors = @(Get-CimInstance -Namespace root/LibreHardwareMonitor -ClassName Sensor -ErrorAction SilentlyContinue)
        $s = $sensors |
             Where-Object { $_.SensorType -eq 'Temperature' -and $_.Identifier -match '/(intelcpu|amdcpu)/' -and $_.Name -match 'Package|Tctl|Tdie|Core Max' } |
             Measure-Object -Property Value -Maximum
        $g = Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Name -First 1
        $power = @($sensors |
                   Where-Object { $_.SensorType -eq 'Power' })
        $cpu = $power | Where-Object { $_.Name -match '^(CPU Package|Package Power|CPU PPT)$' } | Select-Object -First 1
        $psu = $power | Where-Object { $_.Name -match '^(?:(?:PSU|Total|AC) )*(?:Input Power|Power In)$' } | Select-Object -First 1
        @{temp=$s.Maximum;gpu=$g;cpuWatts=$cpu.Value;inputWatts=$psu.Value} | ConvertTo-Json -Compress
        """
        try:
            sensors = json.loads(output(["powershell.exe","-NoProfile","-NonInteractive","-Command",script],5))
            cpu_watts = positive(sensors.get("cpuWatts"))
            measured_watts = positive(sensors.get("inputWatts"))
            result.update(cpu_c=number(sensors.get("temp")),gpu_name=sensors.get("gpu"))
        except ValueError:
            pass
    else:
        for family, entries in getattr(psutil, "sensors_temperatures", lambda: {})().items():
            if family in ("coretemp","k10temp") and entries:
                result["cpu_c"] = max(e.current for e in entries)
    smi = shutil.which("nvidia-smi")
    if smi:
        data = output([smi,"--query-gpu=name,temperature.gpu,utilization.gpu,power.draw","--format=csv,noheader,nounits"])
        for row in csv.reader(data.splitlines(), skipinitialspace=True):
            if len(row) == 4:
                gpu_watts = positive(row[3])
                result.update(gpu_name=row[0],gpu_c=number(row[1]),gpu_pct=number(row[2]))
                break
    # EIA September 2026 Virginia residential average, in dollars per kWh.
    rate = positive(os.getenv("DASHBOARD_ELECTRICITY_RATE")) or 0.1774
    watts = measured_watts
    if watts is None:
        # Rough desktop load model. Prefer component wattage sensors whenever available.
        cpu_budget = positive(os.getenv("DASHBOARD_CPU_LOAD_WATTS")) or 65
        gpu_budget = positive(os.getenv("DASHBOARD_GPU_LOAD_WATTS")) or 170
        if cpu_watts is None:
            cpu_watts = 8 + max(0, cpu_budget - 8) * result["cpu_pct"] / 100
        if gpu_watts is None and result["gpu_pct"] is not None:
            gpu_watts = 12 + max(0, gpu_budget - 12) * result["gpu_pct"] / 100
        # When GPU telemetry is missing, report a visibly labeled partial estimate.
        result["power_partial"] = gpu_watts is None
        watts = (cpu_watts + (gpu_watts or 0) + 40) / 0.87
    result.update(power_watts=watts, power_estimated=watts is not None and measured_watts is None,
                  electricity_per_hour=watts * rate / 1000 if watts is not None else None)
    return result


def system_health():
    global _last, _sample
    with _lock:
        if not _sample or time.monotonic()-_last >= 8:
            _sample = sample()
            _last = time.monotonic()
        return _sample
