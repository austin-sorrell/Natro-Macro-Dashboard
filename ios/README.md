# Dashboard for iPhone

Dashboard uses SwiftUI for navigation and loads the pages from your Windows PC. The native app requires iOS 26 or later. For an installation without signing, use the [Safari web app](../docs/setup.md#install-dashboard-on-an-iphone).

## Install from Windows

1. [Set up AltServer and AltStore Classic](https://faq.altstore.io/altstore-classic/how-to-install-altstore-windows) on the PC and iPhone. Enable Wi-Fi sync when pairing the phone.
2. Download [Dashboard.ipa](https://github.com/im-mp3/Natro-Macro-Dashboard/releases/latest/download/Dashboard.ipa) to Files on the iPhone.
3. Open **AltStore Classic → My Apps → +** and select the IPA. Follow any prompts to trust your developer profile and enable Developer Mode.
4. Run **start.bat** on Windows. [Connect through Tailscale](../docs/setup.md#install-dashboard-on-an-iphone) and enter the full HTTPS address, including port 8443, in Dashboard. The app remembers the address on this device. Use **More → Change server** to replace it.

## Automatic refresh

Free Apple signing lasts seven days. AltStore Classic can refresh Dashboard and itself in the background. You can reuse the same IPA across renewals.

- Keep AltServer running on the PC and allow it to launch at sign-in. Leave the PC awake when you expect a refresh. Connect the iPhone and PC to the same local network. A Tailscale connection alone may not provide AltServer discovery.
- On iPhone, allow **Settings → General → Background App Refresh** for AltStore. Enable **Background Refresh** in AltStore settings if available. Low Power Mode pauses background app refresh.
- Test the connection with **AltStore → My Apps → Refresh All**. Check that both apps show seven days remaining.

For a scheduled attempt, use **Add to Siri** in [AltStore settings](https://faq.altstore.io/altstore-classic/your-altstore) if shown. Open **Shortcuts → Automation → + → Time of Day**. Pick a daily time when the PC is awake and the phone is home. Choose **Run Immediately**, create a blank automation and add AltStore’s **Refresh All Apps** action if available. Save and test it.

iOS can delay background tasks. Scheduling a daily attempt leaves time to retry if the PC is asleep or unreachable. Check **My Apps** before expiry and use **Refresh All** if needed. Dashboard cannot renew its own signature.

## Build from source

Run **Actions → Build Dashboard → Run workflow** on GitHub. Extract Dashboard.ipa from the Dashboard-iPhone artifact within seven days. The [release downloads](https://github.com/im-mp3/Natro-Macro-Dashboard/releases/latest) remain available separately.

On a Mac with Xcode 26 or later, run `bash ios/build.sh` from the repository root. The output is `ios/Dashboard.ipa`.

The icon uses the Natro Macro community logo.
