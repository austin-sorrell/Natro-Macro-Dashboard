# Natro Macro Dashboard

Track honey production, compare accounts and read hourly reports from your PC or phone. The dashboard runs on the Windows PC where you run Natro Macro. One installation supports a main account and up to four alts.

[Download for Windows](https://github.com/im-mp3/Natro-Macro-Dashboard/releases/latest/download/natro-analytics.zip) · [Install on iPhone](ios/README.md) · [Release notes](https://github.com/im-mp3/Natro-Macro-Dashboard/releases/latest)

<p align="center">
  <img src="docs/overview.png" width="35%" alt="Overview showing session honey, total honey and time spent macroing" />
  &nbsp;&nbsp;&nbsp;
  <img src="docs/graphs.png" width="35%" alt="Graphs showing the latest hourly report and a gallery of past reports" />
</p>
<p align="center"><sub>Overview and Graphs in the mobile web app, shown with sample data.</sub></p>

## First run

Install [Python 3.11 or later](https://www.python.org/downloads/windows/) with the Windows launcher and [Node.js 22 LTS or later](https://nodejs.org/) with npm.

1. Extract **natro-analytics.zip** into a folder you plan to keep.
2. Run **initalize.bat** once. The setup wizard installs dependencies and removes the initializer when it finishes.
3. Run **start.bat** to launch the dashboard, collector and Live Capture. Leave the session window open.
4. Open [the dashboard](http://localhost:3000), go to **Macro Accounts** and copy the webhook URL for your account.
5. In Natro Macro, open **Status → Change Discord Settings**, enable webhook reporting and paste the URL. Start the macro and check **Event Logs** for the first message.

If Natro rejects the local URL, [prepare a compatible copy](docs/setup.md#natro-builds-that-only-accept-discord-urls). Enable hourly reports and honey detection in Natro for production graphs and session totals.

## On your phone

Keep the PC running and connect both devices to the same Tailscale network. [Set up private HTTPS access](docs/setup.md#install-dashboard-on-an-iphone) once, then choose how to open Dashboard.

- **Safari** — Use **Share → Add to Home Screen**. The web app needs no weekly signing.
- **Native iPhone app** — [Install Dashboard.ipa](ios/README.md) for Apple’s Liquid Glass navigation on iOS 26 or later. Free signing lasts seven days. [Set up automatic refresh](ios/README.md#automatic-refresh) before it expires.

## Running multiple accounts

Run **start.bat** from the shared installation in each Windows session. Choose a different slot for each account and use that slot’s webhook in its own copy of Natro. Each Windows user needs write access to the shared data folder.

See the [setup guide](docs/setup.md) for live screenshots, hardware controls, Discord, [updates](docs/setup.md#dashboard-updates) and troubleshooting. Keep passwords, webhooks and the restart PIN in your private configuration.

This independent project works with [Natro Macro](https://github.com/NatroTeam/NatroMacro). Install the macro separately.
