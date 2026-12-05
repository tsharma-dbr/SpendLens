# SpendLens for Android

Version 1.1.0 opens the HTTPS SpendLens workspace in the device browser. Tap **Open SpendLens**, sign in, then open **Mobile analysis**. The workbench supports spend filters, anomaly review, emissions scenarios and a session-local CSV import. It needs internet access and the web and backend changes in this release.

## Install or build

Install the preview APK on an Android 8.0 or later device with an HTTPS browser. If an older preview with a different signing identity is installed, uninstall the old preview first.

Open the project in Android Studio with SDK 36 and JDK 17. Run `./gradlew assembleDebug` or `./gradlew bundleRelease` (on Windows use `gradlew.bat`). Gradle writes files under `app/build/outputs`. The unsigned release bundle uses `org.zenitho.spendlens.offline`, version code 2. The preview uses the existing `.preview` suffix. The browser handles Clerk sign-in. The launcher contains no workspace dataset.
