# DSH Pet ALE

Pet ALE is a floating visual companion for DeepSeek Harness, powered by the original HumanALE God Engine binary-avatar renderer.

## Features

- Mounts into DSH's additive `shell.overlay` slot; it does not replace the Harness root or conversation UI.
- Reuses the original `BinaryAvatar` procedural face engine from HumanALE's `public/avatar.js`.
- Provides blink, nod, shake, evolution, and emotion controls.
- Supports minimize/restore and hide/show.
- Uses the Harness web UI and its existing conversation workflow. It does not create an AI provider, copy credentials, add a local HTTP server, or ask for an API key.

## Install from Git

Use the exact commit-pinned command shown by the plugin index. The general form is:

```powershell
dsh plugin --profile desktop add "github:Kmpsnr26/entitashuman#<commit-sha>&path:/dsh-plugin-pet-ale"
```

Inspect the profile composition and restart Harness:

```powershell
dsh --profile desktop --dump-config
```

The bundle row is `pet-ale`. To remove it:

```powershell
dsh plugin --profile desktop remove dsh-pet-ale
```

## Add to Discover

Add the published JSON index at `market/pet-ale/index.json` as a Custom Plugin Index source.

## Build

The build uses Node built-ins only and generates `lib/client.js` from the vendored avatar engine and Client source:

```powershell
node scripts/build.mjs
```

## Compatibility

- DSH: `>=0.2.0 <0.4.0`
- Node: `>=22.12.0`

The plugin is a browser-side visual companion. It does not run the HumanALE Electron desktop runtime inside DSH.

## License

MIT. The original HumanALE avatar source is retained under its repository license; see `LICENSE`.
