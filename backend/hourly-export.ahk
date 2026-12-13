        dashboardTotals := Map("Gathering", gather_time, "Converting", convert_time, "Other", other_time)
        for item in stats
            dashboardTotals[item[1]] := item[2]
        dashboardPlanters := []
        Loop 3
        {
            if PlanterName%A_Index% && PlanterName%A_Index% != "None"
                dashboardPlanters.Push(Map("name", PlanterName%A_Index%, "field", PlanterField%A_Index%, "nectar", PlanterNectar%A_Index%, "harvest", PlanterHarvestTime%A_Index%))
        }
        dashboardSeries := Map()
        for effect, values in buff_values
        {
            dashboardSeries[effect] := Map()
            for sample, value in values
                if IsNumber(value)
                    dashboardSeries[effect][String(sample)] := Number(value)
        }
        dashboardBackpack := Map(), dashboardActivity := Map()
        for sample, value in backpack_values
            if IsNumber(value)
                dashboardBackpack[String(sample)] := Number(value)
        for sample, value in status_changes
            dashboardActivity[String(sample)] := Number(value)
        dashboardEnd := DateDiff(A_NowUTC, "19700101000000", "Seconds") - A_Min * 60 - A_Sec
        dashboardHour := Map("session_id", String(start_time), "end", dashboardEnd, "uptime", session_time, "projected", dashboardProjected, "nectars", dashboardCurrent, "pollen", dashboardBackpack, "buffs", dashboardSeries, "activity", dashboardActivity, "totals", dashboardTotals, "planters", dashboardPlanters)
        if ocr_enabled && current_honey > 0
        {
            dashboardHour["honey"] := honey_earned
            dashboardHour["honey_sec"] := Map()
            for sample, value in honey_gradients
                if IsNumber(value) && sample >= 1 && sample <= 60
                    dashboardHour["honey_sec"][String(sample)] := Number(value)
        }
