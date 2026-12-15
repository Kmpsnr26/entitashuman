# HumanALE Face Core

Face Core packages the existing procedural NARA/HumanALE holographic face from this directory's `dist/` source. It does not replace or modify the root HumanALE desktop application.

## Source of truth

- `dist/face-rig.js`: procedural face anatomy and deformation.
- `dist/neural-core.js`: neural structure and face rendering support.
- `dist/avatar.js`: original procedural avatar renderer and animation.
- `dist/site.js`: face controls, interaction, and browser voice behavior.
- `dist/index.html` and stylesheets: standalone face interface.

The face is generated from code; no raster face image is used as its geometry.

## Build targets

- Windows: Electron installer, x64.
- Android: Capacitor debug APK.

GitHub Actions workflow: `.github/workflows/build-face-core.yml` at repository root.

Run the workflow from **Actions → Build HumanALE Face Core → Run workflow**. Both platform jobs upload separate artifacts. The Android output is a debug APK for testing, not a production-signed release.

## Local development

From this directory:

```sh
npm install
npm run desktop
```

For Android, use a machine with Android SDK and Java 21:

```sh
npx cap add android
npx cap sync android
cd android
./gradlew assembleDebug
```

The first build is considered complete only after the Windows installer and APK have both been generated and their respective runtime checks have passed.
