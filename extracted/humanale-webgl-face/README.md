# HumanALE Face Source Extraction

This directory is a source-preserving extraction from `Kmpsnr26/entitashuman` at base commit `56f31443b9fde6b0bd3fd8175a48b96e17df0308` (2026-12-01). No original files were moved or overwritten.

## Two distinct renderers

1. **WebGL2 renderer** — `webgl/webgl-avatar.js` exports `WebGLAvatar`, `HologramAvatar`, and `BinaryAvatar`. It requests a WebGL2 context, uses GLSL ES 3.00 shaders and instanced drawing, and falls back to Canvas 2D when WebGL2 is unavailable. Open `webgl-demo.html` through a local HTTP server to preview it.
2. **Procedural Canvas 2D face engine** — `canvas-site/avatar.js` exposes `window.NeuralAvatar`; `face-rig.js` supplies the facial geometry/animation primitives and `neural-core.js` supplies the network visualization. This is not WebGL.

## Adapter and integration

`adapter/humanale-avatar.js` extends `window.NeuralAvatar` and imports `avatar-studio-profile.js`. Load the Canvas engine before the adapter module. The copied `canvas-site/index.html` is the original site entrypoint and loads its supporting NARA runtime scripts in order. The adapter is an application integration layer, not a standalone renderer.

## Run locally

From the repository root:

```sh
python -m http.server 4174 --directory extracted/humanale-face/canvas-site
```

Open `http://127.0.0.1:4174/` for the original Canvas site. For the WebGL preview, serve the extraction root and open `webgl-demo.html`.

Run source checks from the repository root:

```sh
node --test tests/hologram-avatar.test.mjs tests/humanale-face-extraction.test.mjs
node --check extracted/humanale-face/webgl/webgl-avatar.js
node --check extracted/humanale-face/canvas-site/avatar.js
node --check extracted/humanale-face/canvas-site/face-rig.js
node --check extracted/humanale-face/canvas-site/neural-core.js
```

These are source/static checks. A real browser/GPU smoke test is still required to certify WebGL2 rendering, fallback behavior, audio/camera permissions, responsiveness, and performance on target devices.

## Dependency audit

- The WebGL renderer is native browser WebGL2/GLSL and has no npm import in its source.
- The Canvas face engine and FaceRig/NeuralCore files are classic browser scripts and use browser APIs; no third-party JS import is declared in these files.
- The original site includes the NARA runtime modules copied into `canvas-site/`; they are kept together because `site.js` expects their globals.
- `humanale-avatar.js` imports only the local `avatar-studio-profile.js` module and expects `window.NeuralAvatar` to exist first.
- This extraction intentionally does not copy the full desktop app, server, secrets, build outputs, or unrelated application modules.

## License and provenance

The source repository's root MIT license is copied as `LICENSE`. Keep the copyright and license notice with redistributed copies. The original source files are copied byte-for-byte; `SOURCE-MANIFEST.json` records their source paths and Git blob SHAs. This does not grant rights to any third-party content that may be loaded externally by a deployment.

## Integration boundaries

The WebGL renderer and the Canvas engine are separate implementations with different APIs. Do not wire the WebGL class into the Canvas adapter by assuming API compatibility. Keep this extraction isolated from NARA Core services until a separate, reviewed integration contract is approved. Do not add API keys, tokens, cookies, or personal media to this directory.
