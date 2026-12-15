# HumanALE Autonomous Core

Independent runtime for HumanALE. The Face widget is a client; this package owns the conversation runtime, local memory, agent registry, task planner, permission engine and project workspace. OpenCode is optional and can later be registered as an execution adapter, not the primary brain.

## Requirements
- Node.js 20+
- Optional OpenAI-compatible chat-completions endpoint for model-assisted reasoning and code drafting. Core and deterministic local agents start without one.

## Run
```sh
cd humanale-core
npm start
```

Default API: `http://127.0.0.1:4317`

## Pair the Face
Run this once on the machine hosting the Core:
```sh
npm run pair
```
Copy the printed token into the trusted Face client's connection settings. The token is stored at `~/.humanale/secrets/bridge.token` with owner-only permissions where supported. Keep it private. All API routes except `GET /health` require `Authorization: Bearer <token>`.

## Configuration
- `HUMANALE_HOST` (default `127.0.0.1`; do not expose publicly)
- `HUMANALE_PORT` (default `4317`)
- `HUMANALE_HOME` (default `~/.humanale`)
- `HUMANALE_WORKSPACE` (default `~/.humanale/projects`)
- `HUMANALE_LLM_ENDPOINT` (base URL of OpenAI-compatible API)
- `HUMANALE_LLM_MODEL`
- `HUMANALE_LLM_API_KEY`

## API
All routes below except `GET /health` require the paired bearer token.
- `GET /health` runtime status, provider mode, agents and tools
- `POST /chat` JSON: `{"message":"Halo","sessionId":"desktop"}`
- `GET /agents` registered agents
- `POST /agents/task-agent` JSON: `{"input":{"action":"plan","request":"Tampilkan daftar proyek"}} `
- `POST /agents/coding-agent` draft code: `{"input":{"action":"generate","project":"demo","path":"src/index.js","task":"Buat modul hello"}} `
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
- Paired bearer-token authentication for Face-to-Core API calls

## Safety boundary
The first milestone does not execute shell commands, arbitrary model-generated commands, network commands or unrestricted filesystem operations. File operations are confined to the configured project workspace, file paths reject traversal, file size is limited to 1 MB, and write tools require explicit confirmation. The HTTP listener binds to loopback by default. Do not expose it to a network until TLS, origin policy and device-specific pairing are implemented. Never expose an API key or pairing token to untrusted web content.

## Next integration milestone
Build the compact transparent Face widget for Windows/Android, with secure token storage in the native shell and an authenticated bridge to this Core. OpenCode and other execution backends should be explicit adapters with separate permissions.
