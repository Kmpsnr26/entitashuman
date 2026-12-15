# HumanALE Face Core — Acrylic Widget

HumanALE Face Core is a compact floating widget with two visible areas:

1. **Large procedural holographic avatar**.
2. **Conversation panel directly below the avatar**.

The original procedural face renderer is retained:

- \`dist/face-rig.js\`
- \`dist/neural-core.js\`
- \`dist/avatar.js\`

## Desktop widget

The Windows/macOS desktop build opens as a frameless, movable, always-on-top widget. The top strip is draggable; minimize and close controls remain interactive.

- Windows 11 22H2 and newer: native Electron acrylic system backdrop.
- macOS: native HUD vibrancy.
- Older Windows versions and Linux: translucent glass-style CSS fallback.

Transparent Electron windows are fixed-size in this build to avoid platform-specific resizing/rendering problems.

## Android

The Android build uses the same larger-avatar and glass-style layout inside the app. It is not configured as a system-wide Android overlay above other apps; that requires a separate Android overlay permission and service implementation.

## OpenCode

OpenCode is not connected in this version. The conversation UI keeps the adapter contract in \`OPENCODE-INTEGRATION.md\`.

## Build targets

- Windows x64 Electron installer.
- Android Capacitor debug APK.
