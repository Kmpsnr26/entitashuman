# HumanALE AI Online and Skill Acceptance

This runbook distinguishes source implementation, automated CI, and real provider acceptance. A passing mocked test is not evidence that a user's ChatGPT or Copilot account is logged in.

## 1. Direct online conversation

Use **ONLINE DIRECT** when the request should go straight to one online provider and must not require Ollama.

1. Open HumanALE Desktop and select **ONLINE DIRECT · ChatGPT / Copilot / Provider lain**.
2. Select **ChatGPT login** or **GitHub Copilot** in the AI provider selector.
3. Use **Hubungkan ChatGPT** or **Hubungkan GitHub Copilot** and complete the official login flow.
4. Use **Periksa koneksi kolaborator**. The status distinguishes an installed CLI from a successful login/request.
5. Tick the one-message cloud permission checkbox and send a unique test prompt.
6. Record the returned answer, selected provider, and visible status. Do not paste API keys or access tokens into chat, screenshots, issue comments, or repository files.

Expected interpretation:
- **Installed** means the local CLI executable was found.
- **Login active/authenticated** means the provider's CLI login check or login flow succeeded.
- **Request verified** means HumanALE received a non-empty provider response in the current desktop session.
- Only the last state proves an actual prompt round-trip.

For ChatGPT, the desktop bridge uses the signed-in Codex CLI session. For GitHub Copilot, it uses GitHub Copilot CLI. These are CLI integrations, not proof that the corresponding API-key billing endpoint is configured.

## 2. Multi-agent acceptance

1. Open **Developer agents** and select the actual Git checkout for the project.
2. Confirm at least two structured executors are reported ready. An installed executable alone is not enough for Copilot, Cursor, or Claude Code.
3. Choose **FULL TEAM** or run the **Agent Manager** skill from Visual Studio.
4. Give cloud permission for that request only.
5. Confirm that Planner, Worker, and Reviewer each report a non-empty result, and that Reviewer is a different executor from Worker.
6. Confirm that NARA records a completed Goal and Task. If any stage is missing, unavailable, or fails, the run must remain failed/blocked rather than being reported as complete.

The orchestrator analysis route is read-only. Project edits use a separate Developer Agent maintenance transaction and require their own authorization and verification.

## 3. Skill Lab acceptance

The runtime snapshot currently reports:
- **Executable**: skills with registered runtime handlers.
- **Not integrated**: catalog definitions without a desktop runtime handler.
- Per-skill attempts, successes, failures, and latest duration.

The first integrated handlers are:
- `reasoning`, `planner`, `bug-hunter` via AleCore Local/Ollama.
- `chatgpt` via ChatGPT/Codex CLI.
- `copilot` via GitHub Copilot CLI.
- `agents` via NARA Goal/Task/Autopilot and the structured Agent Hub.

Run a local skill only after Ollama is responding and its configured model is installed. Run cloud skills only with one-message consent. A skill marked **NOT_INTEGRATED** must not show an execution button or be counted as ready.

## 4. Evidence to retain

For each live test, record:
- HumanALE version and exact commit/branch.
- Windows version and provider CLI version.
- Provider login status before the prompt.
- Whether a real request returned a non-empty answer.
- For Agent Manager: executor IDs for Planner, Worker, Reviewer and NARA Goal/Task state.
- For Skill Lab: skill ID, execution status, provider, and counter change.
- Errors with credential values and personal identifiers redacted.

Do not treat mock bridges, source-pattern tests, provider installation checks, or CI tests in an isolated runner as live account acceptance.

## 5. Current limitations

- The current six runtime handlers are an initial integrated set, not the entire NARA skill catalog. Unintegrated skills remain visibly marked as such.
- AleCore Local uses loopback Ollama on Windows. Android does not yet use a secured bridge to a Windows-hosted Ollama instance.
- NARA Cloud CI tests run against an isolated PostgreSQL-backed test environment. Production readiness still requires a configured server, database, encryption key, domain, TLS, and deployment acceptance.
- Android device acceptance on Samsung A51/A55 and signed production APK publication are separate gates.
