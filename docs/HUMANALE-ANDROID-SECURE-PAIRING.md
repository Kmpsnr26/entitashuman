# HumanALE Android ↔ Core Secure Pairing Design

Status: design proposal for the next implementation stage  
Scope: Android Face on a local device connecting to a separately running HumanALE Core on Windows.

## Current verified baseline

- The Core server currently binds to `127.0.0.1` by default and uses Node's plain HTTP server.
- The current bridge credential is a single long-lived bearer token stored in the Core owner's private data directory.
- The Android Capacitor project is generated during the build.
- Android now has a native `HumanALESecureStore` plugin that encrypts the allowed bridge-token value using AES-GCM with a non-exportable Android Keystore key.
- Android must not use `127.0.0.1` to reach the Windows host; on Android that address refers to the phone itself.
- CORS currently allows only `http://127.0.0.1`; this is not a secure remote-transport mechanism.

## Security requirements

1. Never send a Core bearer credential over plain HTTP or expose it in a QR code, URL, log, clipboard, or browser localStorage.
2. Do not expose the existing owner bridge token to Android. Issue a separate, revocable credential for each paired device.
3. Require authenticated, encrypted transport for every remote Core request. Prefer HTTPS with explicit certificate validation and certificate/public-key pinning in the Android native networking layer.
4. Pairing must be initiated and approved by the owner on the Windows Core host. Use a short-lived, single-use pairing challenge; expire it quickly and rate-limit attempts.
5. Display the device identity and requested permissions to the owner before approval. Default to least privilege and allow the owner to revoke a device.
6. Store the resulting device credential only through Android Keystore-backed secure storage. Keep secrets out of WebView storage and logs.
7. Keep Core loopback-only by default. Remote listening must be an explicit owner action with clear network/firewall guidance.
8. Keep the Face/Core bridge API narrow. Android must not gain shell access or unrestricted filesystem access through pairing.

## Proposed implementation sequence

### A. Transport foundation
- Add an opt-in TLS listener configuration to Core; do not change the safe loopback default.
- Validate certificate/key paths, file permissions, and startup errors.
- Add strict origin/request validation, but do not treat CORS as authentication.
- Define certificate fingerprint provisioning and pin verification for the Android native bridge.

### B. Device pairing
- Add owner-authorized, short-lived pairing challenges.
- Bind each approved device to a unique device ID, credential, and permission set.
- Add list/revoke operations for paired devices.
- Ensure challenge tokens are single-use, time-limited, and never logged.

### C. Android native bridge
- Add a Capacitor native networking plugin that performs HTTPS requests and enforces the configured certificate pin.
- Keep bearer credentials inside native code; expose only typed operations to the WebView.
- Use the existing Keystore plugin for encrypted persistence, with safe handling for key invalidation and device restore.

### D. UI and validation
- Add a compact Face connection screen: scan/enter pairing challenge, show host identity, approve result, connection status, and disconnect/revoke guidance.
- Test invalid certificates, wrong pins, expired challenges, replayed challenges, revoked devices, and network interruption.
- Validate on an Android emulator and the physical Samsung SM-A515F before calling the Android connection complete.

## Explicit non-goals for this stage

- No public internet exposure, cloud relay, or port-forwarding.
- No disabling TLS verification or enabling cleartext traffic.
- No automatic pairing or silent permission grants.
- No floating overlay implementation in this transport stage; overlay permission and UX remain a separate feature.
- No HumanALE ↔ Nara Core integration.

## Completion criteria

The Android Face is considered securely paired only when a physical-device test proves that the owner approves a one-time challenge, the Android client validates the pinned TLS identity, the device receives its own revocable credential, and Core rejects expired, replayed, invalid, or revoked credentials.
