# HumanALE Face installers

This package wraps only the extracted WebGL Face renderer.

## Outputs

- Windows: NSIS installer `.exe` (Windows 10/11 x64 build runner).
- Android: debug APK (installable for testing; it is not Play Store-signed).

## Build locally

Requires Node.js 22. Windows desktop build also requires a Windows host.

```sh
cd installers/humanale-face
npm install
npm run desktop:build
```

For Android, install Android Studio and its SDK first:

```sh
npm install
npm run build
npx cap add android
npx cap sync android
cd android
./gradlew assembleDebug
```

The APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`.

## Automated builds

Open GitHub Actions → **Build HumanALE Face installers** → **Run workflow**.
Download the Windows and Android artifacts from the completed run.

The Android debug APK is suitable for sideload testing. A release APK/AAB needs a signing key and a protected signing configuration; no signing secrets are stored in this repository.
