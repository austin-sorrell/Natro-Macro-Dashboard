; Read the current macro instance's active seconds and pause bit in one message.
dashboardClock() {
    if A_Args.Length < 2
        return 0
    DetectHiddenWindows true
    try return SendMessage(0x55A1, 0, 0,, "ahk_id " A_Args[2],,,, 250)
    return 0
}

dashboardSample(endpoint, clock, balance) {
    static last := 0, baselineTime := -1, gained := 0, pending := 0, wasRunning := false
    if !clock
        return
    active := (clock >> 1) - 1, running := clock & 1
    msg := "Uptime: " active "s"
    if !running || !wasRunning {
        ; A resumed session gets a fresh balance baseline. Keep its earned honey.
        last := pending := 0
    }
    wasRunning := running
    if running && balance > 0 {
        ; Confirm the first reading and large discontinuities on another frame.
        jump := !last || balance < last * 0.8 || balance > last * 1.25
        if jump && (!pending || Abs(balance - pending) > Max(1, pending * 0.02)) {
            pending := balance
        } else {
            if baselineTime < 0
                baselineTime := active
            if last
                gained += Max(0, balance - last)
            last := balance, pending := 0
            msg .= "`nCurrent Honey: " balance
            if active > baselineTime
                msg .= "`nSession Honey: " gained "`nHoney / Hour: " Round(gained * 3600 / (active - baselineTime))
        }
    }
    try {
        req := ComObject("WinHttp.WinHttpRequest.5.1")
        req.Open("POST", endpoint "&sample=1", false)
        req.SetTimeouts(500, 500, 1000, 1000)
        req.SetRequestHeader("Content-Type", "application/json")
        req.Send(JSON.stringify(Map("content", msg, "dashboard_running", running)))
    }
}
