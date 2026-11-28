# Micro Drift (`com.microdrift.controller`)

Lightweight native Android Bluetooth Low Energy (BLE) controller for `HB TOYS64` compatible micro drift RC cars, built for Google Play Store distribution (`minSdk 23`, `targetSdk 35`, zero ads, offline-only).

## Features

- **Real-Time 9-Byte BLE Control (`55 ms` loop):** Dual multi-touch Stick mode (`Throttle` + `Steering`, swappable sides) and `Mode: Gyro` (`▲ FWD` / `▼ REV` hold pedals + phone tilt steering).
- **Live Top-Down Drift Cockpit:**
  - Dynamic steering-curved asphalt `<canvas>` with center dashed lane lines.
  - 7 selectable car finishes (`Apex GT Silver`, `Apex GT Blue`, `Skyline Coupe Blue`, `Skyline Coupe Silver`, `Muscle V8 Red`, `Muscle V8 Gold`, `Muscle V8 Green`) in **Tune**.
  - Steerable front wheels when stationary, plus drift body yaw + rear-wheel tire smoke & skid streaks when driving forward into turns.
  - 5-step light cycling (`All` → `Blink` fast strobe → `Tail` → `Head` → `Off`) plus brighter reverse brake/tail glow, 3-speed limiter (`LOW` / `MED` / `HIGH`), and `Cruise` toggle.
- **Play Store Privacy & Permissions:**
  - Zero `INTERNET`, storage, or ad SDK dependencies.
  - Android 12+: uses `BLUETOOTH_SCAN` (`neverForLocation`) + `BLUETOOTH_CONNECT` with no Location/GPS permission prompt.
  - Android 6–11: scopes `ACCESS_FINE_LOCATION` to `maxSdkVersion="30"`.

## Repository Structure

- `android-app/` — Native Android Gradle project (`MainActivity.java`, `BleBridge.java`, WebView UI assets, adaptive launcher icons).
- `docs/privacy-policy.html` — Static Privacy Policy page ready to host on GitHub Pages.
- `release/` — Play Store icon (`512×512`), `PLAY_STORE_CHECKLIST.md`, and local-only ignored `.aab`/`.apk`/keystore files.
- `BACKEND_FLOW.md` — Documented 9-byte BLE packet & GATT discovery specification.

## Build Instructions

1. Ensure **JDK 17** and Android SDK (`compileSdk 36`, `build-tools 35.0.0`) are installed.
2. Point Gradle to your Android SDK via `android-app/local.properties` (automatically created by Android Studio or `sdk.dir=C:\\Users\\<you>\\AppData\\Local\\Android\\Sdk`).
3. *(Optional for signed release builds)* Create `android-app/keystore.properties`:
   ```properties
   storeFile=../release/your-upload-keystore.jks
   storePassword=YOUR_STORE_PASSWORD
   keyAlias=your_alias
   keyPassword=YOUR_KEY_PASSWORD
   ```
4. Build APK or Play Store App Bundle:
   ```powershell
   cd android-app
   .\gradlew.bat assembleRelease bundleRelease
   ```
   Outputs:
   - `android-app/app/build/outputs/bundle/release/app-release.aab`
   - `android-app/app/build/outputs/apk/release/app-release.apk`

## GitHub Pages Privacy Policy Setup

In GitHub **Settings → Pages**, deploy from branch **`main`** and folder **`/docs`** to serve `privacy-policy.html` over HTTPS for Google Play Console.
