#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
output="$(mktemp -d)"
trap 'rm -rf "$output"' EXIT
app="$output/Payload/Dashboard.app"
mkdir -p "$app"
sdk="$(xcrun --sdk iphoneos --show-sdk-path)"
xcrun --sdk iphoneos swiftc -parse-as-library -swift-version 5 -O -sdk "$sdk" \
  -target arm64-apple-ios26.0 -emit-executable -module-name Dashboard \
  -Xlinker -rpath -Xlinker @executable_path/Frameworks Dashboard.swift -o "$app/Dashboard"
xcrun actool Assets.xcassets --compile "$app" --platform iphoneos --target-device iphone \
  --minimum-deployment-target 26.0 --app-icon AppIcon --output-partial-info-plist "$output/icons.plist"
python3 - "$output/icons.plist" "$app/Info.plist" <<'PY'
import plistlib
import sys
with open(sys.argv[1], "rb") as icons:
    info = plistlib.load(icons)
info.update({
    "CFBundleDisplayName": "Dashboard",
    "CFBundleName": "Dashboard",
    "CFBundleExecutable": "Dashboard",
    "CFBundleIdentifier": "local.natro.personal.dashboard",
    "CFBundleInfoDictionaryVersion": "6.0",
    "CFBundleShortVersionString": "1.2",
    "CFBundleVersion": "3",
    "CFBundlePackageType": "APPL",
    "CFBundleSupportedPlatforms": ["iPhoneOS"],
    "LSRequiresIPhoneOS": True,
    "MinimumOSVersion": "26.0",
    "UIDeviceFamily": [1],
    "UILaunchScreen": {},
    "UISupportedInterfaceOrientations": [
        "UIInterfaceOrientationPortrait", "UIInterfaceOrientationLandscapeLeft", "UIInterfaceOrientationLandscapeRight"
    ]
})
with open(sys.argv[2], "wb") as output:
    plistlib.dump(info, output)
PY
plutil -lint "$app/Info.plist"
test -s "$app/Assets.car"
codesign --force --sign - "$app"
codesign --verify "$app"
archive="$PWD/Dashboard.ipa"
(cd "$output" && zip -qr "$output/Dashboard.ipa" Payload)
mv "$output/Dashboard.ipa" "$archive"
unzip -tq "$archive"
