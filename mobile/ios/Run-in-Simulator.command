#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
devices="$(xcrun simctl list devices available -j)"
udid="$(printf '%s' "$devices" | /usr/bin/python3 -c '
import json, sys
items = json.load(sys.stdin)["devices"]
phones = [d for runtime, devices in items.items() if ".iOS-" in runtime
          for d in devices if d.get("isAvailable") and d["name"].startswith("iPhone")]
if not phones:
    sys.exit("Install an iOS simulator runtime and create an iPhone in Xcode.")
chosen = next((d for d in phones if d["state"] == "Booted"), phones[-1])
print(chosen["udid"])
')"
xcodebuild -project SpendLens.xcodeproj -scheme SpendLens -configuration Debug \
    -destination "id=$udid" -derivedDataPath build CODE_SIGNING_ALLOWED=NO build
xcrun simctl bootstatus "$udid" -b
open -a Simulator
xcrun simctl install "$udid" build/Build/Products/Debug-iphonesimulator/SpendLens.app
xcrun simctl launch "$udid" org.zenitho.spendlens.offline
