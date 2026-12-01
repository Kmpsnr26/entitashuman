# HumanALE / AleCore AI — GitHub Audit & Roadmap
**Audit date:** 2026-12-01  
**Repository:** `Kmpsnr26/entitashuman`  
**Scope:** GitHub-visible branches, pull requests, commit checks, OpenCode assets, local AI, multi-AI orchestration, cloud and Android release evidence.

## Executive summary

The repository has substantial implementation work in progress. The latest inspected cloud-integration PR has successful Linux, Windows, app, WebGL and security checks. However, the project is **not yet proven production-ready**: key PRs remain open/draft, Android signed release publication was skipped, the Android-to-AleCore authenticated bridge is not implemented/verified in the inspected scope, and real-device testing on Samsung A51 has not been evidenced by these GitHub checks.

Do not merge all open PRs together. Review and integrate in dependency order, preserving separate feature branches.

## Evidence observed on GitHub

### PR #274 — Codex/neon cloud integration
- State: open, non-draft; head `a386ebbf750197510d9040397ae287f94659c3f5`.
- 45 changed files; 4,256 additions; the inspected file list primarily adds OpenCode agents, skills, and migration assets.
- Nine check runs on the inspected head: Linux quality gate, Windows runtime/package, HumanALE root, NARA Cloud Verify, Neural Space WebGL, triage, and JavaScript/workflow security succeeded.
- Windows release publication was skipped. A passing CI run is not evidence that a production installer was published or manually exercised.
- This PR provides repository evidence of OpenCode agent/skill configuration being added. It does **not** prove that an OpenCode process is currently running or autonomously executing tasks.

### PR #272 — AleCore Multi-AI collaboration
- State: open, draft; head `c5f67a7449e93b0f0b45454a80a6786af124db4b`.
- 12 changed files; 1,197 additions and 42 deletions.
- Adds a coordinator for AleCore Local, ChatGPT, Copilot, and the Specialist Agent Hub.
- Includes per-message cloud consent, local-only mode, bounded reviewer prompts, image-local handling, provider status reporting, and a read-only specialist analysis route.
- The inspected head had no check-runs returned by GitHub. Run its focused tests and full verification on the current head before considering it ready.
- Its design explicitly states that Android still needs a separate authenticated bridge and must not connect directly to Ollama's unauthenticated port.

### PR #262 — AleCore Local provider
- State: open, draft; branch `codex/alecore-ai-local-provider-20261124`, head `123a08ac24453d1fc28a534d3cdb33bf50340eac`.
- 19 changed files; 626 additions and 29 deletions.
- Adds an Ollama loopback-only local provider, setup documentation/script, provider UI/state, and Android workflow changes.
- On the inspected head, Windows runtime/package, Linux quality gate, HumanALE root, NARA Cloud Verify, Neural Space WebGL, security, and debug APK build/verification checks succeeded.
- Signed Android artifact build and Android release publication were skipped. The successful debug APK build does not establish a signed production APK.
- The documentation says the model weights are not bundled in the APK and Android does not yet connect to Windows-hosted Ollama.

### PR #251 — OpenCode Phase 2 migration
- State: open, draft at last inspection.
- Adds OpenCode agent/skill assets and a safe user-assets materializer.
- Reconcile this PR with #274 before merging to avoid duplicate or conflicting copies of the same agent/skill assets.

## Current blockers / acceptance criteria

1. **Branch/PR reconciliation:** identify overlap between #251 and #274; determine the canonical OpenCode assets branch and preserve unique work before any merge.
2. **OpenCode runtime proof:** validate OpenCode version, trusted project scope, configured agents/skills, MCP connectivity, and a real read-only task in the repository. Record logs/results without exposing tokens.
3. **Copilot runtime proof:** validate CLI presence, authenticated status, and a real prompt. Treat installed/authenticated/responding as separate states.
4. **Multi-AI integration:** run:
   - `node --test tests/multi-ai-coordinator.test.mjs`
   - `node --test tests/assistant.test.mjs tests/alecore-local-provider.test.mjs tests/multi-ai-coordinator.test.mjs`
   - `npm run verify`
   against the exact proposed merge candidate. Confirm consent, provider failure, busy state, no silent cloud fallback, and accurate participant reporting.
5. **Local model verification:** run Ollama on loopback, verify the configured model is installed, and exercise a real conversation on the target Windows PC. Do not expose port 11434 to LAN.
6. **Authenticated mobile bridge:** design and implement a separate authenticated, TLS-protected mobile-to-cloud/host bridge. Define owner authentication, authorization, rate limits, request size/time limits, secret handling, and revocation. Never expose raw Ollama API publicly.
7. **Android release evidence:** run the Android workflow on the intended release source; verify APK signature, package ID/version, install/launch, API connectivity, and collect device/runtime evidence. Keep signing secrets in GitHub Actions secrets only.
8. **Production deployment:** verify the actual hosting target, environment variables/secrets, health endpoint, TLS, logs, and rollback. A green CI run alone is not deployment evidence.

## Recommended integration order

1. Reconcile OpenCode migration assets (#251 and #274); select one canonical branch and close/retire duplicates only after unique changes are preserved.
2. Validate and integrate AleCore Local (#262) after focused tests and Windows runtime smoke test.
3. Validate and integrate Multi-AI collaboration (#272) after full test suite and consent/security review.
4. Implement and test the authenticated Android bridge as a separate PR.
5. Produce signed Android and Windows release artifacts from a verified main-branch commit.
6. Perform real-device acceptance tests and production deployment verification.

## Safety / change-control rules

- Do not force-push, reset, clean, delete branches, or merge draft PRs as a shortcut.
- Do not copy credentials, tokens, signing keys, private user data, or raw environment files into commits/issues/logs.
- Keep implementation work on dedicated branches and use PRs for review.
- A feature is complete only when code, tests, CI, packaging, and target-runtime evidence agree.
- Mark unavailable providers and skipped release jobs honestly; never describe them as completed.

## Current conclusion

**Development status: active integration / validation, not production-complete.**  
The next engineering milestone is a controlled merge candidate with OpenCode runtime verification, AleCore Local Windows smoke test, and Multi-AI tests all green. Android mobile connectivity and signed release acceptance remain separate blockers.
