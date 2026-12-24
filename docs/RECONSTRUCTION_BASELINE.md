# Reconstruction baseline

Baseline source was commit `00b1c9a388a19afbbdae664a8bbf824aec517668` (package version 2.5.1). Checks ran on Windows with Node 26.13.1 and npm 11.20.0. This records the initial source and functional checks. It does not certify the reconstructed application.

## Startup and components

| Component | Initial finding | Evidence |
| --- | --- | --- |
| Desktop startup | PARTIAL | `desktop/main.cjs` created a loopback HTTP server on an assigned port, then loaded the UI with `loadURL`. The packaged desktop app was not launched. |
| Web development | PASS for source discovery | `npm run dev` runs `server.mjs`, which listens on 127.0.0.1:4177. It was not started during this baseline. |
| NARA studio | PARTIAL | `npm run nara:studio` runs `nara-core/studio/server.mjs`; its default is 127.0.0.1:4178 and its transport is HTTP plus server-sent events. Live studio was not started. |
| Conversation | PASS for selected automated tests | `desktop/nara-conversation-runtime.mjs`, `desktop/nara-model-adapter.mjs`, `desktop/nara-agent-coordinator.mjs` and the conversation stage tests provide the tested path. Live provider replies remain untested. |
| NARA | PASS for selected automated tests | The `nara-core` modules include brain, decision, execution, integration, learning, memory, persistence, runtime, simulation, skills, studio, supervisor, verification, voice and workflow. Selected memory, decision, workflow and voice tests passed. |
| Skills | PARTIAL | `nara-core/skills/registry.js` declares 22 default skills, including reasoning, planning, memory, agent management, program execution and verification. A registration alone does not demonstrate an operational external tool. |
| Agents and providers | PARTIAL | `desktop/agent-hub.mjs` declares 27 entries. Runtime entries include OpenAI API, Claude, DeepSeek, Grok and Gemini. The list also includes GitHub Copilot, Codex, Continue, Cody, Cursor and several external or IDE entries. Declared entries do not establish successful invocation. The desktop directory includes provider bridge files for OpenAI, Claude, DeepSeek, Gemini, Grok, AskCodi and Copilot. |
| MCP and plugins | NOT TESTED | Several agent descriptions mention MCP. No live MCP server, plugin installation or external tool call was exercised. The initial hub does not declare a distinct OpenCode or NVIDIA entry. |

## Reproducible checks

| Check | Result | Evidence |
| --- | --- | --- |
| `npm ci --no-audit --no-fund` | PASS | Exit 0, 18 packages installed in about 3 seconds. npm warned that optional `node-pty` install scripts were not covered by its install-script settings. Eight `.node` files were present in the installed package. Native terminal operation was not tested. |
| `npm run build` | PASS | Exit 0. Reported `Built dist/client and dist/server.` |
| Selected functional tests | PASS | `node --test tests/conversation-stage.test.mjs tests/nara-conversation-runtime.test.mjs tests/nara-model-adapter.test.mjs tests/nara-agent-coordinator-v3.test.mjs tests/nara-memory-manager.test.mjs tests/nara-decision-engine.test.mjs tests/nara-workflow.test.mjs tests/nara-voice.test.mjs tests/robot-voice.test.mjs tests/web-build-assets.test.mjs` reported 65 passed, 0 failed, 0 skipped, 2.20 seconds. This is a selected subset. |
| `npm run package:desktop` | PASS for packaging only | Exit 0 using the unique temporary output name `HumanALE-God-Engine-Desktop-Baseline`. The executable existed and was 246,495,744 bytes. The portable app was not launched. |
| Full test suite and installer | NOT TESTED | No full-suite or installer result is claimed. |
| Live providers, desktop interaction and device control | NOT TESTED | No live provider calls or desktop sessions were used. |

The generated temporary portable package remained untracked after the cleanup command was blocked by automatic tool policy. It must be excluded from source commits. Generated build output and dependencies are not evidence of successful desktop startup.
