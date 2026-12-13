# Natro Macro Dashboard

A self-hosted dashboard for one Main account and four RDP alts running Natro Macro for Bee Swarm Simulator. Five webhook URLs feed one SQLite database. A Next.js dashboard on port 3000 displays account comparisons, honey production, nectar levels, events and hourly report images.

The [native iPhone client](ios/README.md) uses SwiftUI and connects to the same Windows installation. For a browser installation, follow [Install Dashboard on an iPhone](#install-dashboard-on-an-iphone).

## Start the website on Windows

1. Install Python 3.11 or newer with the Windows Python launcher and Node.js LTS 22 or newer with npm. Extract the dashboard into the folder you plan to keep.
2. Double-click **initalize.bat**. The wizard checks for updates, installs dependencies and builds the site. Successful setup removes the initializer and the previous package’s unmodified launchers. If setup fails, retry from the wizard or reopen the initializer.
3. Set a private `DASHBOARD_PASSWORD` in `backend/.env` before starting the server. Double-click **start.bat** to start the website, collector and Live Capture together and open the dashboard in your browser. Minimize the session window while collecting telemetry. Closing it asks whether to stop the services it started.

### Install Dashboard on an iPhone

1. Start the dashboard on your PC and connect both devices to the same Tailscale network.
2. On the PC, run `tailscale serve --bg --https=8443 http://127.0.0.1:3000` once. Follow Tailscale’s setup link if prompted. This enables private HTTPS access for devices allowed by your tailnet policy.
3. In iPhone Safari, open the HTTPS address printed by Tailscale, including port 8443. Tap Share → Add to Home Screen, enable Open as Web App if shown, then tap Add.
4. Launch **Dashboard**. The bottom tabs open Overview, Analytics, Graphs and Live. More lists every page. The service worker caches public assets and an offline retry page. Live information requires a connection to your PC.

To remove this HTTPS route later, run `tailscale serve --https=8443 off` on the PC.

### Dashboard updates

For a local update, put the trusted release ZIP at `updates/natro-analytics.zip` inside the installation folder. To check GitHub releases, set `NATRO_DASHBOARD_RELEASE_REPO` to the trusted public repository’s `owner/repository`. Online updates require a versioned release and a `natro-analytics.zip` asset with a GitHub SHA-256 digest. There is no preconfigured online feed.

After the first setup, stop the running session, restore initalize.bat from this ZIP and run it. The updater stages a newer release in `.session/releases` and selects it after setup succeeds. Keep the installation folder to preserve settings, data and the selected release.

In **Macro Accounts** open the account’s **…** menu and choose **Add picture** to set an account photo shared across your devices. **My Analytics** counts explicit collection messages and shows reported quest starts, balloon refreshes, cooldown notices and hourly buff readings. Collection counts measure collection events, not individual tokens. Cooldown notices show when the macro saw them. Critical event outlines flag errors, disconnects, frozen Roblox and numbered reset attempts from the fifth retry. Report timestamps use 12-hour EST. The greeting uses the viewing device’s local clock.

## Live screenshots

1. Run **start.bat** in each Windows session that hosts Roblox. On the first launch, choose that session’s account slot. The launcher remembers it for that Windows user and installation. To change it, close the session window and run `start.bat --choose-slot`. Keep the dashboard session window open. Each Windows user needs read/write access to the shared database directory.
2. Keep the Roblox game window open and restored. In **Analytics → Live**, select that account and choose **Take screenshot**. You can do this from your laptop over Tailscale.
3. The helper checks for a request every four seconds and captures only the Roblox window on demand. It saves a JPEG up to 1280 × 720. A minimized window, locked session, or unavailable graphics surface may prevent capture. Ending the session in its launcher stops the helper it started.
4. Screenshots, uploaded account pictures and the main-account preference are in the existing `telemetry.sqlite3` database. Keeping that database when updating preserves them. Changing the main account changes the default selection and preserves each slot’s webhook URL. Deleting a macro account also removes its gallery.

The latest successful capture appears at the top of Live. Select any image to enlarge or save it. Capture errors appear in the bottom right for five seconds and stay in the notification bell beside Appearance. Macro warnings and errors also appear there.

## Hardware

Open **Dashboard → Hardware** on the PC or laptop. The collector reads the home PC about every ten seconds while the view is open. Drag the tower to rotate it and scroll or pinch to zoom. The four illuminated case fans represent the installed layout. The self-hosted assembly includes six attributed models. The GPU and cooler are representative meshes. [Model sources and credits](frontend/public/models/CREDITS.md)

The Power supply card uses measured input watts when a PSU sensor exposes them. Otherwise it estimates wall draw with available component power readings, load estimates, 40 W for remaining components and 87% efficiency. The card flags estimates that exclude the GPU. Set DASHBOARD_CPU_LOAD_WATTS and DASHBOARD_GPU_LOAD_WATTS to adjust the default 65 W CPU and 170 W GPU load assumptions.

Windows supplies the CPU name, CPU load, RAM and uptime. The RTX 3060 readings use the NVIDIA driver’s `nvidia-smi`. For CPU temperature, run Libre Hardware Monitor on the home PC with access to its CPU package sensor. Missing readings display a dash or “Temperature unavailable”. Temperatures display in Fahrenheit. The component label and line turn amber above 176 °F (80 °C) or 85% RAM usage. The account count uses the dashboard’s existing recent-report status. [Libre Hardware Monitor](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor)

**Restart Roblox** and **Restart PC** are under **System uptime**. Both require the restart PIN and in-app confirmation. The server checks the PIN and temporarily locks attempts after five incorrect entries. Enable these controls by setting `DASHBOARD_RESTART_PIN` to a private four-digit value in `backend/.env`, then restart the dashboard services.

Restart Roblox uses Natro Macro v1.1.2’s reconnect command in the Windows session where the dashboard is running. Start Natro in that session and keep it actively macroing so it can rejoin with its configured server settings. Restart PC interrupts all Windows sessions. If you use the Startup shortcut, the dashboard starts again when you sign in.


## Open the dashboard on your laptop over Tailscale

1. **Both devices** — Install Tailscale and sign in with the same account on the home PC and the laptop. Check that both show **Connected**. [Download Tailscale](https://tailscale.com/download)
2. **Home PC** — Install Python 3.11 or newer with the Windows Python launcher, and Node.js LTS 22 or newer with npm. Extract the dashboard ZIP, then double-click `initalize.bat`. Leave the window open during the first setup. It installs the Python dependencies, runs `npm ci` and `npm run build`, and completes setup. Run `start.bat` to start both services. [Python for Windows](https://www.python.org/downloads/windows/) · [Node.js](https://nodejs.org/en/download)
3. **Laptop** — Open `laptop-link.txt` on the **home PC** to find the exact address. Type that address into the laptop browser and bookmark it. It works from another Wi-Fi network while both devices are connected to Tailscale and the PC is awake. The laptop needs only Tailscale and a browser.
4. **Connect your macros** — Once you see the dashboard, follow **Connect Natro Macro** below on the home PC. A new installation shows zero macro accounts. The first webhook registers its slot automatically, or you can add and name a slot in **Macro Accounts**.

### Start automatically at sign-in

1. In File Explorer, right-click `start.bat` and choose **Copy**.
2. Press **Win+R**, enter `shell:startup`, and press **Enter**. Right-click an empty spot in that folder and choose **Paste shortcut**. On Windows 11, this option may appear under **Show more options**.
3. Set this up once in the Windows account that will stay signed in. All five RDP sessions on the same PC share the collector on port 8000.

The wizard runs the telemetry collector and Next.js in the background. **View log** opens the session’s setup and service output. Close the old service windows once when switching from an older launcher.

For a 30-day collection period, keep the PC powered, awake and signed in. You can disconnect the RDP client and leave the Windows session running. After a reboot, the shortcut runs at the next sign-in. Reports sent while the collector is down may be missed.

## Connect Natro Macro

1. Open **Macro Accounts** and create a profile, or send its first webhook to register the slot automatically. Expand **Webhook connection** for its URL. Renaming a profile preserves its URL and history. Deleting a profile asks for confirmation and removes its telemetry and images. Its slot ignores incoming webhooks until added again.
2. If your Natro build requires a Discord domain, follow **Natro builds that only accept Discord URLs** below first. In each macro instance, open **Status → Change Discord Settings**, select webhook mode, enable status reporting, and paste the corresponding address in **Discord Webhook URL**. Enable hourly reports and Natro's honey detection/OCR for numerical production readings.
3. Use the account's own Natro folder and configuration for each RDP session. Start the macro and check **Event Logs** for the first message. The dashboard refreshes every 10 seconds.

| Slot | Local webhook URL |
| --- | --- |
| Main | `http://localhost:8000/api/webhook?account=Main` |
| Alt 1 | `http://localhost:8000/api/webhook?account=Alt1` |
| Alt 2 | `http://localhost:8000/api/webhook?account=Alt2` |
| Alt 3 | `http://localhost:8000/api/webhook?account=Alt3` |
| Alt 4 | `http://localhost:8000/api/webhook?account=Alt4` |

### Natro builds that only accept Discord URLs

Upstream Natro checks for a Discord domain in its clipboard and hourly-report settings. Its stock hourly webhook carries an image, with the numerical readings drawn into that image. For the supported source layout, use the included compatibility helper before pasting the local URL. Close the macro you plan to copy, then run this from the dashboard project folder, substituting your actual paths:

```bat
py -3 backend\prepare_natro.py "C:\Macros\Natro-Main" "C:\Macros\Natro-Main-Telemetry"
```

The helper creates a **new sibling copy** of that Natro installation. It adds the five exact localhost destinations to webhook mode and includes Natro's own reported honey rate, session honey, balance, uptime and nectar readings as text in its local hourly messages. The live adapter reads Natro’s active session clock and samples honey on StatMonitor’s six-second loop while Roblox is in the foreground. F2 pauses the clock and keeps the last valid honey readings. The preparation helper can also upgrade a v1.5.13 telemetry copy into a new sibling folder. Enable Natro’s honey updates to show its honey/pollen image in My Analytics. My Analytics checks for new HUD frames and live readings every two seconds. Start Natro from the new folder and use the webhook settings above. Repeat for each distinct installation as needed.

The helper checks for known source fragments before copying. If a newer build has changed those fragments, it exits with an unsupported-layout message. Repeat the preparation on a fresh upstream copy after upgrading Natro. The adapter was checked against upstream revision [094f9c7](https://github.com/NatroTeam/NatroMacro/tree/094f9c7b97e27f05e23f04beebecb7396bff5fd9). A fork that accepts local URLs and sends structured readings can use the receiver directly.

## If the laptop cannot open the link

1. On the PC, open `http://localhost:3000`. If it fails, run `start.bat` and choose **View log** for error details.
2. Confirm Tailscale shows both devices online in the same account. Run the launcher again to refresh `laptop-link.txt`. You can also run `tailscale ip -4` **on the PC** and open `http://<home-pc-tailscale-ip>:3000` on the laptop.
3. If the local dashboard opens and the laptop still times out, check that incoming connections are enabled in Tailscale on the PC and that the tailnet and Windows Firewall allow TCP 3000 from the laptop over Tailscale. The webhook URLs on port 8000 stay local to the PC.

## Optional settings

Edit `backend/.env` and restart the collector after changes.

| Variable | Purpose |
| --- | --- |
| `DASHBOARD_PASSWORD` | Shared dashboard password. Protects analytics, event payloads, report images and proxied submissions. Browser sessions last up to seven days and expire on collector restart. |
| `DISCORD_WEBHOOK_MAIN` | Optional Discord forwarding destination for Main. |
| `DISCORD_WEBHOOK_ALT1` through `DISCORD_WEBHOOK_ALT4` | Optional forwarding destination for each alt. |

Forwarding runs after the local transaction commits. The original request body, attachments, multipart boundary and content type go to the configured destination. A delivery failure is logged locally. The collector keeps the original telemetry. Forwarding is best-effort and has no persistent retry queue.

## Dashboard pages

- **Overview** shows the selected account's honey, activity, session totals and connection status. A fresh installation has no registered accounts. A heartbeat less than 65 minutes old is shown as online.
- **My Analytics** shows reported production, nectar percentages, planters and session activity. Unreported values appear as a dash. **Fleet Activity** and **Event Logs** keep the incoming messages and original payloads.
- **Graphs** shows hourly honey, minute-level honey per second, backpack fill, active planters, timed buffs and available abilities. Use Previous hour or Next hour to navigate captured reports. The report gallery also keeps the original images. All timestamps and date filters use fixed EST (UTC−05:00).
- Detailed graphs require the updated **prepare_natro.py** adapter above. It adds a JSON attachment alongside the image using the readings already in StatMonitor. Graphs update when the hourly report arrives. Upstream records Pop Star activity. Shower Star, Diamond Drain, Bubble Bloat ability activations, and Petal Storm activation counts are unavailable in this source version. Bubble Bloat's reported buff multiplier is shown separately. Existing image-only reports stay in the gallery.
- **Releases** reads the official NatroTeam/NatroMacro GitHub release history, including publication dates, stable releases and prereleases. A saved copy is available when GitHub is offline.
- Drag the sidebar edge to resize it, or focus the edge and press the arrow keys. The appearance button offers System, Dark and Light. Both preferences are saved in your browser.

### Discord profile

Create an application in the Discord Developer Portal and add the exact dashboard callback address under OAuth2 redirects. For local testing use `http://localhost:3000/api/discord/callback`. For laptop sign-in, use a Discord-supported HTTPS origin on your tailnet and open the dashboard through that same origin. Set `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` and `DISCORD_REDIRECT_URI` in `backend/.env`, then restart the collector. Choose **Linked Accounts → Sign in with Discord**. Only the identify scope is requested. The bottom-left profile belongs to the signed-in browser. Discord is optional for Tailscale viewing and the dashboard password still controls access.

The logo comes from the official Natro Macro Discord community. Effect icons come from NatroTeam's StatMonitor assets. The honey drop is the Bee Swarm Simulator honey icon.

## Storage, API and troubleshooting

Telemetry is stored in `backend/telemetry.sqlite3` with SQLite WAL mode. Uploaded images use generated filenames under `backend/uploads/<account>/`. To back up the workspace, stop the collector and copy its SQLite files and uploads folder together. Keep the database and optional Discord URLs private. Raw webhooks can include account names and other content from Natro.

| Method and path | Purpose |
| --- | --- |
| `POST /api/webhook?account=Main` | Discord-style JSON or multipart telemetry, up to 32 MiB per request. With `wait=true`, returns a local message ID. |
| `GET /api/analytics?account=all&range=24h` | Summary, account states, time series, nectar, latest hourly report and recent events. |
| `GET /api/events?account=all&range=30d&offset=0` | Paginated webhook events. |
| `GET /api/events/{id}` | Original JSON payload. |
| `GET /api/reports?account=all&date=YYYY-MM-DD&offset=0` | Paginated images. Omit the date to include all days. |
| `GET /uploads/{account}/{filename}` | Stored PNG, JPEG, GIF or WebP. |

Use `Main`, `Alt1`, `Alt2`, `Alt3` or `Alt4` for an individual slot. Analytics supports `12h`, `24h`, `7d` and `30d`. The parser uses embed titles, descriptions, field names and values, footers and timestamps. Additional unrecognized content remains accessible in **Event Logs**.

To test the collector, the following PowerShell command writes one **real test event** to Main:

```powershell
$sample = @{ embeds = @(@{ title = "Collector test"; description = "Status: Gathering: Pine Tree Forest`nHoney / Hour: 1.25B`nSession Honey: 4.2B`nComforting: 85%" }) } | ConvertTo-Json -Depth 5
Invoke-RestMethod -Method Post -Uri 'http://localhost:8000/api/webhook?account=Main' -ContentType 'application/json' -Body $sample
```

If a port is occupied, the launcher prints its port number. Inspect the session log or use `netstat -ano` to identify the listener. For a production build to pick up a changed backend origin, set `NATRO_BACKEND_ORIGIN` before running `npm run build`. The default origin is the Windows collector on port 8000.

For development, run `backend\.venv\Scripts\python.exe -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8000` from the project root and `npm run dev` from `frontend` in another terminal. The frontend includes its own font files.

The optional `NATRO_DEMO=1` collector setting displays a separate, labeled sample database while the live database is empty. The sample clock stays anchored to its example reports. Adding an account or receiving the first real webhook switches the dashboard to live storage. Omit this setting for a fresh, empty installation. `NATRO_DATA_DIR` can relocate the databases and uploads together.
