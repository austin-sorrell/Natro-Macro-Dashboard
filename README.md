# Natro Macro Dashboard

Natro Macro Dashboard monitors Bee Swarm Simulator accounts running in separate Windows sessions on one PC. It shows which macros are reporting and how much honey each session has earned across the main account and up to four Remote Desktop alts.

<p align="center"><img src="docs/laptop.png" width="96%" alt="The desktop Overview on a black laptop, showing honey, time, sessions, activity and five account statuses" /></p>

## Account monitoring

**Overview** shows the current balance alongside honey earned in the active session. The time breakdown separates gathering, converting, planter work, combat and travel. Each account has its own last report time, so a stale feed is visible even when the other accounts are still sending data.

**Account analytics** track honey per hour, nectar levels, upcoming planter harvests and the in-game honey and pollen bars for a single account. **Fleet Activity** compares accounts over the same time range.

**Graphs** stores the original hourly reports and supports zooming into the backpack and buff timelines. **Event Logs** records disconnects, resets and changes in activity that may explain drops in production. **Live** requests a screenshot from a specific Windows session.

## On iPhone

<p align="center">
  <img src="docs/overview.png" width="35%" alt="Dashboard for iPhone with the account switcher above Overview" />
  &nbsp;&nbsp;&nbsp;
  <img src="docs/graphs.png" width="35%" alt="Graphs on iPhone showing the hourly honey, backpack and buff charts" />
</p>
<p align="center"><sub>Overview and Graphs in iOS Simulator with sample accounts. <a href="backend/sample-report.png">View the full sample report</a></sub></p>

The iPhone client displays the same dashboard in a shared WebKit view. SwiftUI provides the Liquid Glass account switcher and bottom navigation. The account name shares the top bar with notifications and appearance controls. A tap opens the account list. A horizontal drag previews accounts and switches on release. Overview, Analytics, Live and Graphs stay within thumb reach. More opens the remaining pages in a sheet.

The web version runs in Safari or as a Home Screen app. Both the native app and the web version connect to the PC through a private Tailscale network.

## How it works

Each Windows session sends Natro Macro events and reports to a local Python collector. It stores readings, event history and images in SQLite. The Next.js interface reads from that database through the collector’s API. The capture helper runs in each Roblox session so it can access the correct window.

The Hardware page combines sensor readings with a 3D model of the host PC. Restarting Roblox or the PC requires a separate PIN and confirmation.

This personal project is tailored to a specific PC, account layout and set of Natro Macro builds. The public repository contains sample data. Credentials and account history stay on the host PC.

[Project history](https://github.com/im-mp3/Natro-Macro-Dashboard/releases) · [Windows notes](docs/setup.md) · [iPhone notes](ios/README.md) · [Natro Macro](https://github.com/NatroTeam/NatroMacro)
