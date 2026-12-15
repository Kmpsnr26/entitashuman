# HumanALE WebGL Face

A focused extraction of only the HumanALE WebGL2 face renderer.

## Included
- `webgl-avatar.js`: original WebGL2 renderer, GLSL ES 3.00 shaders, instanced rendering, and Canvas 2D fallback.
- `demo.html`: minimal browser preview.
- `LICENSE`: original repository MIT license.
- `SOURCE-MANIFEST.json`: source path and original blob SHA.

## Run
Serve this directory with a local HTTP server (ES modules require HTTP):

```sh
python -m http.server 4174 --directory extracted/humanale-webgl-face
```

Open `http://127.0.0.1:4174/demo.html`.

## Runtime/dependency audit
The renderer has no npm imports. It uses browser APIs including WebGL2, GLSL ES 3.00, canvas, animation frame scheduling, and browser timing. It attempts a Canvas 2D fallback if WebGL2 is unavailable. No FaceRig, NeuralCore, NARA runtime, HumanALE Canvas adapter, or site CSS/HTML is required by this standalone renderer.

## Validation boundary
The source is preserved byte-for-byte from `public/webgl-avatar.js`. Static source checks and a manual browser/GPU smoke test are still required before production certification. Check WebGL2 availability, shader compilation/linking, resize/DPR behavior, fallback, context loss, and target-device performance.

## License/provenance
MIT license copied from repository root. Preserve its copyright and permission notice when redistributing. Manifest identifies the exact original source blob.
