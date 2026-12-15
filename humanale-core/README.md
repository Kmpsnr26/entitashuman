# HumanALE Autonomous Core

Independent runtime for HumanALE. The Face widget is a client; this package owns conversation runtime, local memory, agent registry and project workspace. OpenCode is optional and can later be registered as an execution adapter, not the primary brain.

## Requirements
- Node.js 20+
- Optional OpenAI-compatible chat-completions endpoint for full language reasoning. The core and local agents can start without one.

## Run
```sh
cd humanale-core
npm start
```

Default API: `http://127.0.0.1:4317`

## Configuration
- `HUMANALE_HOST` (default `127.0.0.1`; keep loopback for local use)
- `HUMANALE_PORT` (default `4317`)
- `HUMANALE_HOME` (default `~/.humanale`)
- `HUMANALE_WORKSPACE` (default `~/.humanale/projects`)
- `HUMANALE_LLM_ENDPOINT` (base URL of OpenAI-compatible API)
- `HUMANALE_LLM_MODEL`
- `HUMANALE_LLM_API_KEY`

## API
- `GET /health` runtime status and provider mode
- `POST /chat` JSON: `{"message":"Halo","sessionId":"desktop"}`
- `GET /agents` registered agents
- `POST /agents/project-manager` JSON input: `{"input":{"action":"list"}}`
- `POST /agents/project-manager` create preview: `{"input":{"action":"create","name":"demo"}}`
- Confirm project creation: add `"confirm":true` to the input
- `GET /projects`
- `GET /memory?limit=30`

## Safety boundary
The first milestone deliberately does not execute shell commands or arbitrary model-generated code. Project creation is confined to the configured workspace and requires explicit confirmation. Keep the HTTP listener on loopback until authenticated pairing and transport security are implemented for remote/mobile clients. Never expose an API key to the Face renderer.
