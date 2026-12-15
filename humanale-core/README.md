# HumanALE Autonomous Core

Independent runtime for HumanALE. The Face widget is a client; this package owns the conversation runtime, local memory, agent registry, task planner, permission engine and project workspace. OpenCode is optional and can later be registered as an execution adapter, not the primary brain.

## Requirements
- Node.js 20+
- Optional OpenAI-compatible chat-completions endpoint for full language reasoning. Core and deterministic local agents start without one.

## Run
```sh
cd humanale-core
npm start
```

Default API: `http://127.0.0.1:4317`

## Configuration
- `HUMANALE_HOST` (default `127.0.0.1`; do not expose publicly)
- `HUMANALE_PORT` (default `4317`)
- `HUMANALE_HOME` (default `~/.humanale`)
- `HUMANALE_WORKSPACE` (default `~/.humanale/projects`)
- `HUMANALE_LLM_ENDPOINT` (base URL of OpenAI-compatible API)
- `HUMANALE_LLM_MODEL`
- `HUMANALE_LLM_API_KEY`

## API
- `GET /health` runtime status, provider mode, agents and tools
- `POST /chat` JSON: `{"message":"Halo","sessionId":"desktop"}`
- `GET /agents` registered agents
- `POST /agents/task-agent` JSON: `{"input":{"action":"plan","request":"Tampilkan daftar proyek"}} `
- `GET /tools` allowlisted tools and risk classes
- `POST /tasks/plan` JSON: `{"request":"Buat proyek demo : contoh proyek"}`
- `POST /tasks/execute` JSON: `{"plan":{...}}`
- For a write plan, repeat execution with `"confirm":true` after reviewing the plan
- `GET /projects`
- `GET /memory?limit=30`

## Current built-in capabilities
- Memory search and recent conversation history
- List projects in the HumanALE workspace
- Create a project folder and README after explicit confirmation
- Plan supported requests into allowlisted tools
- Read-only tools can run directly; write tools return a confirmation request

## Safety boundary
The first milestone does not execute shell commands, arbitrary model-generated code, network commands or unrestricted filesystem operations. Project creation is confined to the configured workspace and requires explicit confirmation. The HTTP listener binds to loopback by default. Keep it there until authenticated pairing and transport security are implemented for remote/mobile clients. Never expose an API key to the Face renderer.

## Next integration milestone
Add a signed local Face bridge, session pairing, richer planner using the configured model, and platform-specific Windows/Android shells. OpenCode and other execution backends should be explicit adapters with separate permissions.
