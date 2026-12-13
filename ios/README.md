# Dashboard for iPhone

This SwiftUI client uses Apple’s Liquid Glass navigation on iOS 26 or later. The pages are served by your Windows dashboard in a shared WKWebView. The client stores the Tailscale address locally. Downloaded reports open an iOS sharing prompt.

## Build the iPhone app

Open **Actions → Build Dashboard** in the public repository. Select a completed run or choose **Run workflow**. Under **Artifacts**, download **Dashboard-iPhone** and extract `Dashboard.ipa`. Artifacts expire after seven days. The workflow uses a standard macOS runner for public repositories.

To build locally on macOS with Xcode 26 or later, run `bash ios/build.sh` from the repository root. The output is `ios/Dashboard.ipa`.

## Install from Windows

1. Follow the official Windows guide at https://faq.altstore.io/altstore-classic/how-to-install-altstore-windows to set up **AltStore Classic** and AltServer. Use the free personal signing option. Enter Apple credentials only in the signing software on your devices.
2. Transfer Dashboard.ipa to your iPhone through iCloud Drive or another private file transfer. Open AltStore Classic → My Apps → + and select the IPA. Follow the device prompts to trust your developer profile and enable Developer Mode if requested.
3. Free personal provisioning expires every seven days. Run AltServer on the PC and refresh both AltStore and Dashboard in My Apps before they expire. Automatic refresh depends on connectivity. Apple account eligibility, device policies and successful signing are required.

## Connect privately

Run start.bat on your PC and connect both devices to the same Tailscale network. If you already have your HTTPS dashboard address, reuse it. Otherwise run this once on the PC and follow any Tailscale setup prompt.

    tailscale serve --bg --https=8443 http://127.0.0.1:3000

Open Dashboard on your iPhone and enter the HTTPS .ts.net address, including :8443. Sign in to your dashboard if prompted. More includes the additional pages, Reload and Change server. The PC and Tailscale connection are needed for live data.

The icon uses the Natro Macro community logo. This is an independent personal client.
