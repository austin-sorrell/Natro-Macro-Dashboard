# Natro Macro Dashboard

I use this dashboard to monitor Bee Swarm Simulator across several Windows desktops on one PC. It brings my main account and RDP alts into one view so I can check which macros are reporting, how much honey each session earned and what happened when production dropped.

<p align="center"><img src="docs/laptop.png" width="96%" alt="The desktop Overview on a black laptop, showing honey, time, sessions, activity and five account statuses" /></p>

## What I track

**Overview** shows the current balance alongside honey earned in the active session. The time breakdown separates gathering, converting, planter work, combat and travel. Each account has its own last report time, so a stale feed is visible even when the other accounts are still sending data.

**My Analytics** follows an individual account. Honey per hour, nectar levels, upcoming planter harvests and the in-game honey and pollen bars help explain changes in production. **Fleet Activity** compares the accounts over the same time range.

**Graphs** keeps the original hourly reports. I can zoom into the backpack and buff timelines, then check **Event Logs** for disconnects, resets or changes in activity. **Live** requests a screenshot from a specific Windows session.

## On iPhone

<p align="center">
  <img src="docs/overview.png" width="35%" alt="Dashboard for iPhone with the account switcher above Overview" />
  &nbsp;&nbsp;&nbsp;
  <img src="docs/graphs.png" width="35%" alt="Graphs on iPhone showing the hourly honey, backpack and buff charts" />
</p>
<p align="center"><sub>Overview and Graphs in iOS Simulator with sample accounts. <a href="backend/sample-report.png">View the full sample report</a></sub></p>

The iPhone client displays the same dashboard in a shared WebKit view. SwiftUI provides the Liquid Glass account switcher and bottom navigation. Dragging across the accounts previews the selection and releasing loads that account. Overview, Analytics, Live and Graphs stay within thumb reach. More opens the remaining pages in a sheet.

I can also use the web version in Safari or as a Home Screen app. Both clients read from the PC over a private Tailscale connection.

## How it works

Each Windows session sends Natro Macro events and reports to a local Python collector. It stores readings, event history and images in SQLite. The Next.js interface reads from that database through the collector’s API. The capture helper runs in each Roblox session so it can access the correct window.

The Hardware page combines sensor readings with a 3D model of my PC. Restarting Roblox or the PC requires a separate PIN and confirmation.

This repository documents my own setup. The hardware model, account layout and telemetry adapter reflect the machine and macro builds I use. The public files contain sample data. My live dashboard, credentials and account history stay on my PC.

[Project history](https://github.com/im-mp3/Natro-Macro-Dashboard/releases) · [Windows notes](docs/setup.md) · [iPhone notes](ios/README.md) · [Natro Macro](https://github.com/NatroTeam/NatroMacro)
