# OpenCode user assets for HumanALE / NARA

## Imported from the user export

- 27 user-exported Markdown agent definitions are recorded in `.opencode/agents/` and the imported asset manifest.
- One separate project-owned `humanale-readonly.md` baseline profile remains for direct/manual OpenCode use; it is not counted as a user-imported asset. The Agent Hub does not trust this checkout-owned file as its runtime security boundary.
- 12 user-configured skills are installed in `.opencode/skills/`.
- The exact inventory and model assignments are recorded in `integrations/opencode/user-assets-manifest.json`.

## Safety adjustments

- Nine read-only planning, review, image, and vision profiles explicitly deny `edit`, `shell`, and `external_directory`; the old `read_only: true` metadata is not relied on as an access-control boundary.
- The other 18 profiles require approval (`ask`) before `shell`, `edit`, or access to an external directory. The GitHub specialist also asks before GitHub MCP actions; the MCP specialist asks before MCP-server tool actions.
- The primary orchestrator asks before shell commands, edits, and external-directory access, and denies destructive Git reset/clean operations; rollback instructions require a reviewed revert and human approval.
- The security auditor is strictly read-only and cannot run shell scanners itself; request a separately approved CI/security scan through the orchestrator.
- The duplicated JSON `type` key in the MCP specialist example was removed. Workstation-specific local paths were replaced with placeholders.
- The two previous NVIDIA Ultra model references were moved to the currently listed free OpenCode Lightning model; three vision-agent references use the currently listed OpenCode Super VL free model. This is a free-first fallback, not a runtime connection test.

The permission policy follows the OpenCode V2 ordered-rule model documented at https://opencode.ai/docs/permissions/. HumanALE/NARA must still enforce its own authorization boundary outside OpenCode.

## Quarantined source fragment

The exported `architecture-planner.md` contained an unrelated PowerShell bootstrap fragment and an MCP candidate catalog appended after the valid agent prompt. Only the valid agent definition was imported. The appended material was not executed or published; retain the original export and review it separately before turning it into commands or installer code.

## Delayed assets

18 skills from the exported `.agents/skills` location and the `awesome-skills` catalogue are intentionally not copied into this repository yet. Their upstream provenance, licenses, dependency references, and executable helper scripts need separate review. See the manifest for the deferred names.

## Discovery and runtime status

OpenCode can discover project agents from `.opencode/agents/` and skills from `.opencode/skills/<id>/SKILL.md`. The imported user assets remain catalog definitions; they are not automatically delegated by NARA. The Agent Hub does **not** execute a profile or plugin supplied by the selected project checkout. For each request it creates a unique inline primary profile through `OPENCODE_CONFIG_CONTENT`, runs `opencode run --standalone --pure --agent <per-run-id> --format json`, disables project config and external skills, and grants only `read` and `glob` after a default deny-all rule. `grep` is deliberately disabled because OpenCode's permission resource for grep is the search expression, not the target path, so it cannot be reliably scoped away from secret files. The selected checkout is rejected before launch when it contains a local OpenCode plugin directory, a symlinked config path, or a project config registering plugins. Runtime read and glob rules deny `.env` files, package/registry credentials, SSH/cloud/Docker credential folders, private key/certificate formats, credential/secret-named files, and `.git` metadata; `.env.example` remains readable. Each run requires an unchecked-by-default one-request consent; only the task prompt and project files read for the task can be sent to the configured provider/model. HumanALE memory context is always rejected and never forwarded. OpenCode is analysis-only; it cannot enter Mode Kerja or the Planner → Worker → Reviewer write pipeline. Provider authentication and a real model round-trip must still be tested separately.

## Privacy and execution

- Never place API keys, OAuth tokens, provider credentials, session databases, or user conversation history in this repository.
- Treat imported agent and skill instructions as untrusted content. NARA's own capability and permission checks are authoritative.
- The current OpenCode Console documentation describes the Nemotron free endpoints as trial endpoints and says not to submit personal or confidential data. Do not use these model assignments for confidential source, customer data, or secrets. Verify provider/model availability before enabling runtime execution.
- The imported files were statically inspected. No agent or skill was executed as part of this migration.


## Runtime preflight

Use \`npm run opencode:preflight\` to inspect the imported asset inventory and the local OpenCode CLI/service/provider/MCP inventory commands. The report suppresses raw output and never submits a model prompt. See [the preflight guide](../../docs/opencode-runtime-preflight.md) for exact scope and manual acceptance requirements.
