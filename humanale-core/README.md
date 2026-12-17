# HumanALE Autonomous Core

Independent reasoning and task runtime for the original HumanALE Face. The original WebGL avatar and conversation interface remain in `public/`; the Windows Electron shell connects to this Core through a trusted main-process IPC bridge. This package owns conversation runtime, local memory, agent registry, task planner, permission engine and project workspace. OpenCode is an optional execution adapter, not the HumanALE brain.

## Requirements
- Node.js 20+
- Optional OpenAI-compatible chat-completions endpoint for model-assisted reasoning and code drafting. Core and deterministic local agents start without one.

## Windows desktop integration
The Electron main process initializes the Core in the app's private user-data directory:
- Memory: `<Electron userData>/humanale-core/memory/conversations.jsonl`
- Projects: `<Electron userData>/humanale-core/projects`
- Renderer access is exposed through the preload methods `coreStatus()`, `coreChat({ message, sessionId })`, `coreAgents()`, and `coreProjects()`.
- These IPC methods require the existing trusted Creator/Owner session. Provider credentials remain in the main process environment and are never returned to the renderer.
- The existing `public/webgl-avatar.js` and `public/app.js` are preserved; the Face controls now offer a conversation-engine selector for the existing external provider flow or HumanALE Autonomous Core.
- Core chat is opt-in and uses local fallback when no model endpoint is configured; it does not silently replace the existing provider flow.
- Image input remains on the existing provider path; Core chat is text-only in this milestone.

## Standalone API mode
Run:
```sh
cd humanale-core
npm start
```
Default API: `http://127.0.0.1:4317`

Pair a standalone Face client on the same host:
```sh
npm run pair
```
The token is stored at `~/.humanale/secrets/bridge.token` with owner-only permissions where supported. Keep it private. All API routes except `GET /health` require `Authorization: Bearer <token>`.

## Configuration
- `HUMANALE_HOST` (default `127.0.0.1`; do not expose publicly)
- `HUMANALE_PORT` (default `4317`)
- `HUMANALE_HOME` (default `~/.humanale`, standalone API mode)
- `HUMANALE_WORKSPACE` (default `~/.humanale/projects`, standalone API mode)
- `HUMANALE_LLM_ENDPOINT` (base URL of OpenAI-compatible API)
- `HUMANALE_LLM_MODEL`
- `HUMANALE_LLM_API_KEY`

## API
All routes below except `GET /health` require the paired bearer token.
- `GET /health` runtime status, provider mode, agents and tools
- `POST /chat` JSON: `{"message":"Halo","sessionId":"desktop"}`
- `GET /agents` registered agents
- `POST /agents/task-agent` JSON: `{"input":{"action":"plan","request":"Tampilkan daftar proyek"}}`
- `POST /agents/coding-agent` draft code: `{"input":{"action":"generate","project":"demo","path":"src/index.js","task":"Buat modul hello"}}`
- Apply a reviewed coding draft: `{"input":{"action":"apply","draft":{...},"confirm":true}}`
- `GET /tools` allowlisted tools and risk classes
- `POST /tasks/plan` JSON: `{"request":"Buat proyek demo : contoh proyek"}`
- `POST /tasks/execute` JSON: `{"plan":{...}}`
- For write plans, repeat execution with `"confirm":true` after reviewing the plan
- `GET /projects`
- `GET /memory?limit=30`

## Current built-in capabilities
- Persistent local conversation memory and memory search
- List projects in the HumanALE workspace
- Create project folders and README files after explicit confirmation
- List and read files inside a project
- Generate a code-file draft using the configured model
- Apply a generated or supplied file only after explicit confirmation
- Plan supported requests into allowlisted tools
- Read-only tools can run directly; write tools return a confirmation request
- Paired bearer-token authentication for standalone Face-to-Core API calls

## Safety boundary
The first milestone does not execute shell commands, arbitrary model-generated commands, network commands or unrestricted filesystem operations. File operations are confined to the configured project workspace, file paths reject traversal, file size is limited to 1 MB, and write tools require explicit confirmation. The standalone HTTP listener binds to loopback by default. Do not expose it to a network until TLS, origin policy and device-specific pairing are implemented. Never expose an API key or pairing token to untrusted web content.

## Remaining integration work
- Connect the conversation UI to the new Core as a selectable/default chat engine.
- Add the compact transparent Face widget behavior and verify resizing/dragging.
- Implement Android bridge and secure credential storage.
- Add OpenCode as a separately permissioned execution adapter.
- Build and smoke-test signed Windows and Android packages.
