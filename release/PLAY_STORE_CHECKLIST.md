# Micro Drift — Google Play Store Release Checklist

## Build Outputs (`release/` & `android-app/`)
- **Play Console Upload Bundle (`.aab`)**: `release/microdrift-release.aab`
- **Direct Test / Sideload APK (`.apk`)**: `release/microdrift-release.apk`
- **Play Store Hi-Res Icon (512×512 PNG)**: `release/play-store-icon-512.png`
- **Privacy Policy HTML (host on HTTPS)**: `release/privacy-policy.html`
- **Upload Keystore (KEEP SAFE & PRIVATE)**: `release/microdrift-upload.jks` + `release/KEYSTORE_CREDENTIALS.txt`

## Technical Compliance Summary
- `applicationId`: `com.microdrift.controller`
- `versionCode`: `120` (`versionName`: `1.2.0`)
- `minSdk`: `23` (Android 6.0) / `targetSdk`: `35` (Android 15) / `compileSdk`: `36`
- Native C++ `.so` count: **0** (100% 16 KB page-size compliant automatically)
- Permissions:
  - Android 12+: `BLUETOOTH_SCAN` (`neverForLocation`) + `BLUETOOTH_CONNECT` (no Location permission requested)
  - Android 11 & below: `BLUETOOTH`, `BLUETOOTH_ADMIN`, `ACCESS_FINE_LOCATION` (`maxSdkVersion="30"`)
  - No `INTERNET`, no `READ_EXTERNAL_STORAGE` / `WRITE_EXTERNAL_STORAGE`, `allowBackup="false"`, `usesCleartextTraffic="false"`
- Trademarks: App icon is original artwork; car labels use Play-safe names (`Apex GT`, `Skyline Coupe`, `Muscle V8`).

## Google Play Console Steps
1. **Host Privacy Policy**: Upload `release/privacy-policy.html` to GitHub Pages, Netlify, or your website so it has an `https://` URL, then paste that URL into **App content → Privacy policy**.
2. **Data Safety Form**:
   - *"Does your app collect or share any of the required user data types?"* → **No**
   - Permissions justification (if prompted): BLE Hardware Controller (`BLUETOOTH_SCAN` with `neverForLocation`; no background location).
3. **Store Listing Graphics You Still Need to Add in Play Console**:
   - Feature graphic (`1024 × 500` PNG/JPG)
   - At least 2 phone landscape screenshots (`16:9` or `20:9`, e.g., captured from `ZD222HD8RS`)
   - Short & full descriptions + support email address.
4. **Upload Bundle**: Upload `release/microdrift-release.aab` under **Testing → Internal testing** first (recommended before Production rollout) and enroll in **Play App Signing** using the same upload key (`release/microdrift-upload.jks`).
