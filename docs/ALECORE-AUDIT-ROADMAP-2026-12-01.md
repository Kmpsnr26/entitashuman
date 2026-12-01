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
- The source `desktop/alecore-local.mjs` hard-codes Ollama to `http://127.0.0.1:11434`; this is a deliberate desktop loopback boundary.
- The Android runtime smoke test explicitly requires the Android persona `ALECORE AI · MODE WEB` and a provider status that identifies desktop-only model availability. Therefore this PR does not make Android an independent local-model client or connect Android to a Windows Ollama host.
- The workflow builds/verifies a debug APK for PRs. Signed artifact build is a separate manual workflow from `main` requiring four Android signing secrets; it is not equivalent to the PR debug APK.

### PR #251 — OpenCode Phase 2 migration
- State: open, draft; head `2c9a5588f032d48d8ca3402959186d3058a4fb3b`, based on current `main` SHA `741045aa5925dd27058499a1daadf16a606ad9aa`.
- Adds 27 OpenCode agent definitions, 12 project skills, manifest/bundle, safe user-assets materializer, and regression tests.
- Audit compared changed paths in #251 and #274: all 45 paths overlap exactly. The materializer and manifest contents are byte-identical on both heads.
- The #251 test file is larger and includes additional policy assertions: shell/edit/external-directory permission boundaries for imported agents, unverified skill-inventory labeling, security-auditor permission documentation, and GitHub/MCP tool approval rules. Both versions include symlink-parent rejection and exclusive temporary-file creation tests.
- #251 check runs on its inspected head: 7 succeeded and 2 were skipped (`Publish verified Windows release`, `Safe branch and Draft PR fallback`). This is successful CI evidence for the checks that ran, not evidence of a published signed Windows release.
- Branch comparison shows #274 is 113 commits behind the #251 branch and has 6 unique commits since their merge base. Keep #251 as the canonical candidate for OpenCode assets, subject to final review; do not merge #274 alongside it. Preserve #274's unique commits until each is audited.

### PR #274 — audit of all 6 unique commits beyond the merge base
The six commits unique to `codex/neon-cloud-integration` were enumerated and inspected individually:

1. `7c9eb60` — imports the curated 27-agent / 12-skill OpenCode asset set and its initial integration files.
2. `9ee7d16` — hardens the materializer against symlinked/non-directory parent paths, uses exclusive temporary-file creation, random temporary names, restrictive file mode, fsync, and rename.
3. `0b3b513` — adds regression coverage for symlink-parent rejection and exclusive temporary-file creation.
4. `c200dd7` — corrects descriptor cleanup so a failed write/close/rename closes the descriptor where possible and removes the temporary file.
5. `1b03336` — adds a branch-specific NARA Cloud workflow.
6. `a386ebb` — removes that same workflow because its test environment was incomplete.

**Net result:** the six-commit series has one substantive imported OpenCode asset set, two installer-hardening/fix commits, and a regression-test commit. The temporary branch-specific cloud workflow is added and then removed, so it is not a surviving feature of the PR head. The OpenCode assets and installer hardening are already represented in PR #251; no separate non-duplicate application feature was identified in this six-commit series.

**Test coverage comparison:** the inspected PR #251 test file contains 14 tests; the PR #274 test file contains 9. The five additional PR #251 tests verify (a) approval requirements for system/package agents, (b) unverified status of the exported community skill catalogue, (c) truthful shell-permission documentation for the security auditor, (d) explicit shell/edit/external-directory policy for every imported agent, and (e) approval requirements for GitHub/MCP specialist tools. These are useful policy checks and should be retained.

**Review outcome:** preserve PR #251 as the canonical OpenCode-assets candidate. PR #274's six unique commits do not currently justify a second parallel integration of the same assets. Keep PR #274 open until its owner decides how to retire or repurpose it; do not delete its branch or discard its history. No merge was performed by this audit.

### PR #272 — initial Multi-AI coordinator source audit
- Inspected head: `c5f67a7449e93b0f0b45454a80a6786af124db4b`; PR remains open and Draft, based on the AleCore Local provider branch.
- The changed-file set includes the coordinator, Copilot bridge, desktop IPC, startup status, renderer UI, and focused tests.
- `tests/multi-ai-coordinator.test.mjs` contains 19 tests covering ordinary-request routing, per-message cloud consent, AUTO/FULL TEAM/LOCAL ONLY/manual modes, image-local behavior, local-provider fail-closed behavior, busy/overlap handling, specialist prerequisites, and Copilot login state.
- Static source inspection confirms that the reviewer prompts are bounded, raw history/memory/image are not passed to AUTO/FULL TEAM cloud reviewers, images are kept local in those modes, and the specialist route is requested in `analyze` mode with explicit read-only constraints.
- Main-process IPC repeats the cloud-consent check for manual cloud providers and for explicit project work; renderer checkbox state is reset after each submission.
- The inspected GitHub head returned no commit status checks or PR-triggered workflow runs. This is **not** a passing test result.
- No concrete code defect is confirmed by this source-only pass. The 19 focused tests and full verification still need to run on the exact head, followed by Windows runtime tests with real local/Copilot/ChatGPT providers. The UI/IPC regex test is a source-shape guard, not a substitute for an end-to-end privacy test.

## Current blockers / acceptance criteria

1. **Branch/PR reconciliation:** #251 and #274 have identical 45 changed paths. #251 has broader permission-policy test coverage and is based on current `main`; treat it as the canonical candidate. #274 is 113 commits behind with 6 unique commits from the merge base; do not merge both, and inspect/preserve those unique commits before retiring the duplicate.
2. **OpenCode runtime proof:** validate OpenCode version, trusted project scope, configured agents/skills, MCP connectivity, and a real read-only task in the repository. Record logs/results without exposing tokens.
3. **Copilot runtime proof:** validate CLI presence, authenticated status, and a real prompt. Treat installed/authenticated/responding as separate states.
4. **Multi-AI integration:** PR #272 source audit found 19 focused tests but no CI checks on its inspected head. Run:
   - `node --test tests/multi-ai-coordinator.test.mjs`
   - `node --test tests/assistant.test.mjs tests/alecore-local-provider.test.mjs tests/multi-ai-coordinator.test.mjs`
   - `npm run verify`
   against the exact proposed merge candidate. Confirm consent, provider failure, busy state, no silent cloud fallback, and accurate participant reporting.
5. **Local model verification:** run Ollama on loopback, verify the configured model is installed, and exercise a real conversation on the target Windows PC. Do not expose port 11434 to LAN.
6. **Authenticated mobile bridge:** design and implement a separate authenticated, TLS-protected mobile-to-cloud/host bridge. Define owner authentication, authorization, rate limits, request size/time limits, secret handling, and revocation. Never expose raw Ollama API publicly.
7. **Android release evidence:** run the Android workflow on the intended release source; verify APK signature, package ID/version, install/launch, API connectivity, and collect device/runtime evidence. Keep signing secrets in GitHub Actions secrets only.
8. **Production deployment:** verify the actual hosting target, environment variables/secrets, health endpoint, TLS, logs, and rollback. A green CI run alone is not deployment evidence.

## Recommended integration order

1. Keep #251 as the canonical OpenCode-assets candidate; the six unique #274 commits have been audited and no distinct surviving application feature was identified. Preserve #274 history until an explicit retirement decision.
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
