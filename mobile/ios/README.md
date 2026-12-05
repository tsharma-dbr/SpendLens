# SpendLens for iPhone and iPad

Version 1.1.0 (build 2) opens the HTTPS SpendLens workspace in the device browser. Tap **Open SpendLens**, sign in, then open **Mobile analysis**. Spend filtering, anomalies, emissions scenarios and session-local CSV import require the matching backend and web release. Internet access is required.

Open SpendLens.xcodeproj on a Mac with Xcode and an installed iOS simulator. Choose the shared SpendLens scheme and click Run. You can also run `bash Run-in-Simulator.command`. The minimum target is iOS 16. For your own device, select your development team under Signing & Capabilities and choose the connected iPhone or iPad.

The separate Swift Playgrounds package has the same entry point. The Scriptable download opens the same workspace in Safari. All editions use the web account and its server-assigned permissions. The launcher contains no workspace dataset.
