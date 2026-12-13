"""Create a separate Natro Macro installation with local webhook telemetry enabled."""

import argparse
import re
import shutil
import tempfile
from pathlib import Path

DISCORD = r"https:\/\/(canary\.|ptb\.)?(discord|discordapp)\.com\/api\/webhooks\/([\d]+)\/([a-z0-9_-]+)"
LOCAL = r"http://localhost:8000/api/webhook\?account=(?:Main|Alt[1-4])"
EITHER = "(?:" + DISCORD + "|" + LOCAL + ")"


def replace_one(text, old, new):
    if text.count(old) != 1:
        raise ValueError(
            "This Natro source layout is unsupported. Expected a unique match for "
            + old[:70]
        )
    return text.replace(old, new, 1)


def base_adapter(main, status, discord, stats):
    for prefix, suffix in [
        ('RegExMatch(A_Clipboard, "i)', '"'),
        ('RegExMatch(webhook, "i)^', '$"'),
    ]:
        main = replace_one(main, prefix + DISCORD + suffix, prefix + EITHER + suffix)
    # Send confirmed harvests through the existing status queue in local webhook mode.
    # Keep the macro's current task and objective intact.
    hook = """
dashboardHarvest(name, field) {
    if IniRead("settings\\nm_config.ini", "Status", "discordMode", 0) != 0
        return
    if !RegExMatch(IniRead("settings\\nm_config.ini", "Status", "webhook", ""), "i)^""" + LOCAL + """$")
        return
    previous := A_DetectHiddenWindows
    DetectHiddenWindows 1
    try {
        if WinExist("Status.ahk ahk_class AutoHotkey")
            SendMessage 0xC2, 0, StrPtr("[" A_MM "/" A_DD "][" A_Hour ":" A_Min ":" A_Sec "] Harvested: " name " (" field ")")
    } finally {
        DetectHiddenWindows previous
    }
}
"""
    main += hook
    for flag, name, field in [
        ("GatherPlanterLoot", "planterName", "fieldName"),
        ("MGatherPlanterLoot", "MPlanterName", "MFieldName"),
    ]:
        anchor = '\t\t;gather loot\n\t\tif (' + flag + ' = 1)'
        main = replace_one(main, anchor, f'\t\ttry dashboardHarvest({name}, {field})\n' + anchor)
    marker = 'settings["webhook"] := '
    lines = status.splitlines(keepends=True)
    at = next(i for i, line in enumerate(lines) if line.startswith(marker))
    lines[at] = replace_one(lines[at], DISCORD, EITHER)
    status = "".join(lines)
    discord = replace_one(
        discord,
        '(webhook "?wait=true")',
        '(webhook (InStr(webhook, "?") ? "&wait=true" : "?wait=true"))',
    )
    edit_url = 'url := (discordMode = 0) ? (webhook "/messages/" id)'
    discord = replace_one(
        discord,
        edit_url,
        'if (discordMode = 0) && RegExMatch(webhook, "i)^' + LOCAL + '$")\n'
        "\t\t\treturn this.SendMessageAPI(postdata, contentType, , webhook)\n\t\t"
        + edit_url,
    )
    # Hourly report images contain numeric values which stock Natro omits from the webhook JSON.
    # Add the detected values only when the configured destination is the local collector.
    nectar_loop = 'for i,j in ["comforting","motivating","satisfying","refreshing","invigorating"]\n\t{\n\t\tcolor :='
    stats = replace_one(stats, nectar_loop, 'dashboardNectars := "", dashboardProjected := Map(), dashboardCurrent := Map()\n\t' + nectar_loop)
    stats = replace_one(
        stats,
        "\t\tprojected_value := 0\n",
        '\t\tdashboardNectars .= "\\n" j ": " Round(nectar_value) "%"\n\t\tprojected_value := 0\n',
    )
    projection = "projected_value := Max(Min(projected_value, 100-nectar_value), 0)"
    stats = replace_one(stats, projection, projection + "\n\t\tdashboardProjected[j] := Round(projected_value), dashboardCurrent[j] := nectar_value")
    marker = 'webhook := IniRead("settings\\nm_config.ini", "Status", "webhook")'
    stats = replace_one(
        stats,
        marker,
        marker
        + """
    dashboardMetrics := ""
    if RegExMatch(webhook, "i)^"""
        + LOCAL
        + """$") && (IniRead("settings\\nm_config.ini", "Status", "discordMode") = 0)
    {
        dashboardMetrics := "Uptime: " session_time "s" dashboardNectars
        if ocr_enabled && current_honey > 0
            dashboardMetrics .= "\\nHoney / Hour: " Round(honey_earned) "\\nSession Honey: " Round(session_total) "\\nCurrent Honey: " Round(current_honey)
    }""",
    )
    image = '"image": {"url": "attachment://file.png"}'
    stats = replace_one(
        stats,
        image,
        """' (dashboardMetrics ? ('"description": "' dashboardMetrics '",') : '') '
                """
        + image,
    )
    stats = replace_one(
        stats, '#Include "nowUnix.ahk"', '#Include "nowUnix.ahk"\n#Include "JSON.ahk"'
    )
    detail_code = (
        Path(__file__).with_name("hourly-export.ahk").read_text(encoding="utf-8")
    )
    stats = replace_one(
        stats,
        'dashboardMetrics := "Uptime: "',
        detail_code + '\n        dashboardMetrics := "Uptime: "',
    )
    marker = 'Content-Disposition: form-data; name="files[0]"; filename="file.png"'
    stats = replace_one(
        stats,
        marker,
        """' (dashboardMetrics ? ('Content-Disposition: form-data; name="files[1]"; filename="natro-hour.json"' Chr(13) Chr(10) 'Content-Type: application/json' Chr(13) Chr(10) Chr(13) Chr(10) JSON.stringify(dashboardHour, 0) Chr(13) Chr(10) '------------------------------' boundary Chr(13) Chr(10)) : '') '"""
        + marker,
    )
    return main, status, discord, stats


def patched_sources(source):
    filenames = (
        "submacros/natro_macro.ahk",
        "submacros/Status.ahk",
        "lib/Discord.ahk",
        "submacros/StatMonitor.ahk",
    )
    original = [(source / path).read_bytes() for path in filenames]
    main, status, discord, stats = [
        b.decode("utf-8-sig").replace("\r\n", "\n") for b in original
    ]
    if "dashboardHarvest(name, field) {" in main:
        if "dashboardClockReply(*)" in main:
            raise ValueError("This Natro copy already has the live analytics update.")
        if EITHER not in status or "natro-hour.json" not in stats or "&sample=1" not in stats:
            raise ValueError("Unrecognized older adapter. Use the original v1.1.2 folder.")
        start = stats.index("    if !IsSet(dashboardTick)")
        end = stats.index("    ; send report every hour", start)
        stats = stats[:start] + "\t" + stats[end:].lstrip(" ")
        stats = replace_one(stats, "\t\tdashboardBalance := DetectHoney()", "\t\tDetectHoney()")
    else:
        main, status, discord, stats = base_adapter(main, status, discord, stats)
    # Use the macro's own F2-aware clock, including while another window has focus.
    main = replace_one(main, 'OnMessage(0x5557, nm_ForceReconnect)', 'OnMessage(0x5557, nm_ForceReconnect)\nOnMessage(0x55A1, dashboardClockReply)')
    main += """
dashboardClockReply(*) {
    if !MacroState
        return 0
    seconds := SessionRuntime + ((MacroState = 2) ? Max(0, nowUnix() - MacroStartTime) : 0)
    return ((seconds + 1) << 1) | (MacroState = 2)
}
"""
    main += r'''
dashboardTransition(running) {
    if !discordCheck || discordMode || !RegExMatch(webhook, "i)^''' + LOCAL + r'''$")
        return
    seconds := (dashboardClockReply() >> 1) - 1
    if seconds < 0
        return
    try {
        req := ComObject("WinHttp.WinHttpRequest.5.1")
        req.Open("POST", webhook "&sample=1", false)
        req.SetTimeouts(300, 300, 500, 500)
        req.SetRequestHeader("Content-Type", "application/json")
        req.Send(JSON.stringify(Map("content", "Uptime: " seconds "s", "dashboard_running", running)))
    }
}
'''
    for marker, state in [('nm_setStatus("Paused", "Press " PauseHotkey', 0),
                          ('nm_setStatus(PauseState, PauseObjective)', 1),
                          ('stop(*){\n\tglobal\n', 0)]:
        if marker.startswith("stop"):
            main = replace_one(main, marker, marker + "\tdashboardTransition(0)\n")
        else:
            main = replace_one(main, marker, f"dashboardTransition({state})\n\t\t" + marker)
    marker = r"""\submacros\StatMonitor.ahk" "' VersionID '"'"""
    main = replace_one(main, marker, marker[:-1] + """ "' A_ScriptHwnd '"'""")
    marker = "start_honey := ocr_enabled ? DetectHoney() : 0"
    stats = replace_one(stats, marker, r'''dashboardEndpoint := IniRead("settings\nm_config.ini", "Status", "webhook", "")
dashboardLocal := !IniRead("settings\nm_config.ini", "Status", "discordMode", 0) && RegExMatch(dashboardEndpoint, "i)^''' + LOCAL + '$")\n' + marker)
    stats = replace_one(stats, "if ((ocr_enabled = 1) &&", "dashboardBalance := 0, dashboardState := dashboardLocal ? dashboardClock() : 0\n\tif dashboardLocal ? (ocr_enabled && (dashboardState & 1)) : ((ocr_enabled = 1) &&")
    stats = replace_one(stats, "\t\tDetectHoney()\n", "\t\tdashboardBalance := DetectHoney()\n")
    stats = replace_one(stats, "\t; send report every hour", "\tif dashboardLocal\n\t\tdashboardSample(dashboardEndpoint, dashboardClock(), dashboardBalance)\n\n\t; send report every hour")
    stats += "\n" + Path(__file__).with_name("dashboard-sample.ahk").read_text(encoding="utf-8")
    marker = "; initialise array to store detected values"
    stats = replace_one(stats, marker, 'if dashboardLocal && (!hwnd || !WinActive("ahk_id " hwnd) || !(dashboardClock() & 1))\n\t\treturn 0\n\t' + marker)
    # Cap the stock resize loop. A hotfix may already use its own OCR loop.
    # Leave customized implementations intact if this optimization doesn't fit.
    resize_loop = re.compile(
        r"(?im)(^[ \t]*; detect honey, enlarge image if necessary[^\n]*\n"
        r"[ \t]*Loop[ \t]+)(\d+)(?=[ \t]*(?:;[^\n]*)?\n)"
    )
    stats = resize_loop.sub(
        lambda match: match[1] + f"(dashboardLocal ? {min(6, int(match[2]))} : {match[2]})",
        stats, count=1,
    )
    marker = "; update honey values array"
    stats = replace_one(stats, marker, """if dashboardLocal {
        current_honey := votes := attempts := 0
        for k,v in detected {
            attempts += v[1]
            if k && v[1] > votes
                current_honey := k, votes := v[1]
        }
        if votes < 3 || votes * 2 <= attempts || !WinActive("ahk_id " hwnd) || !(dashboardClock() & 1)
            return 0
    }

    """ + marker)
    marker = "if HoneyUpdate\n"
    status = replace_one(status, marker, 'localHUD := (discordMode = 0) && RegExMatch(webhook, "i)^' + LOCAL + '$")\n\tif localHUD ? (discordCheck && ssCheck && MacroState = 2 && (hwnd := GetRobloxHWND()) && WinActive("ahk_id " hwnd)) : HoneyUpdate\n')
    marker = "try id ? discord.EditMessageAPI"
    status = replace_one(status, marker, 'if localHUD && !HoneyUpdate {\n\t\t\ttry discord.SendMessageAPI(postdata, contentType, , webhook "&hud=1")\n\t\t\treturn\n\t\t}\n\t\t' + marker)
    changes = {}
    for name, raw, modified in zip(filenames, original, (main, status, discord, stats)):
        if b"\r\n" in raw:
            modified = modified.replace("\n", "\r\n")
        changes[name] = modified.encode(
            "utf-8-sig" if raw.startswith(b"\xef\xbb\xbf") else "utf-8"
        )
    return changes


def prepare(source, target):
    source, target = source.resolve(), target.resolve()
    if target.exists() or target.is_relative_to(source) or not target.parent.is_dir():
        raise ValueError("Choose a new sibling directory with an existing parent.")
    changes = patched_sources(source)
    with tempfile.TemporaryDirectory(dir=target.parent) as staging:
        copy = Path(staging) / "macro"
        shutil.copytree(source, copy, ignore=shutil.ignore_patterns(".git"))
        for name, raw in changes.items():
            (copy / name).write_bytes(raw)
        copy.rename(target)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Existing Natro installation")
    parser.add_argument(
        "destination", type=Path, help="New directory for the telemetry-enabled copy"
    )
    args = parser.parse_args()
    try:
        prepare(args.source, args.destination)
    except (OSError, ValueError, StopIteration) as exc:
        parser.exit(1, f"Could not prepare the Natro copy: {exc}\n")
    print(
        f"Created {args.destination}. Open Natro from this copy and paste its local account URL."
    )
