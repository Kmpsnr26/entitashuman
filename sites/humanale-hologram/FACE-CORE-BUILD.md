# HumanALE Face Core

HumanALE Face Core is intentionally limited to two visible components:

1. **Procedural Face** — the original code-generated holographic face.
2. **Conversation Panel** — a small chat interface prepared for a future local OpenCode connection.

No raster face image is used as the face geometry. The renderer continues to use the original procedural source:

- \`dist/face-rig.js\`: face anatomy, depth, and deformation.
- \`dist/neural-core.js\`: connected neural graph used by the renderer.
- \`dist/avatar.js\`: original procedural face renderer and animation.
- \`dist/index.html\`, \`dist/style.css\`, and \`dist/site.js\`: the two-part Face + Conversation Interface.

The previous NARA sensor, project-memory, context-bridge, connection-inspector, and cognitive-dashboard panels are not loaded by this slim interface.

## OpenCode integration status

OpenCode is **not connected yet**. The page exposes \`window.HumanALEInterface\` as a small adapter contract. See \`OPENCODE-INTEGRATION.md\`.

Until an adapter is installed, a submitted message is displayed locally and the UI explicitly reports that it was not sent to an AI service.

## Build targets

- Windows: Electron x64 installer.
- Android: Capacitor debug APK for testing; not a production-signed release.

GitHub Actions workflow: \`.github/workflows/build-face-core.yml\`.

## Local development

From this directory:

\`\`\`sh
npm install
npm run desktop
\`\`\`

For Android, use a machine with Android SDK and Java 21:

\`\`\`sh
npx cap add android
npx cap sync android
cd android
./gradlew assembleDebug
\`\`\`
