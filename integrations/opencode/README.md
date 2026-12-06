# OpenCode user assets for HumanALE / NARA

## Imported from the user export

- 27 user-exported Markdown agent definitions are recorded in `.opencode/agents/` and the imported asset manifest.
- 1 separate project-owned `humanale-readonly` primary profile powers the HumanALE Agent Hub bridge; it is not counted as a user-imported asset.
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

OpenCode can discover project agents from `.opencode/agents/` and skills from `.opencode/skills/<id>/SKILL.md`. The imported user assets remain catalog definitions; they are not automatically delegated by NARA. HumanALE includes a separate project-owned `humanale-readonly` primary profile for a bounded Agent Hub analysis route. The profile denies actions by default and then allows only repository reads, globbing, and grep; shell, edits, external directories, subagents, MCP, web tools, and Code Mode remain denied. Agent Hub invokes it with `opencode run --standalone --agent humanale-readonly` and requires an explicit one-request consent checkbox before the prompt or repository file content read for the task can leave the desktop process. OpenCode is analysis-only in this integration; it is not an executor for project edits and is not included in the Planner → Worker → Reviewer work pipeline. Provider authentication and a real model round-trip must still be tested separately.

## Privacy and execution

- Never place API keys, OAuth tokens, provider credentials, session databases, or user conversation history in this repository.
- Treat imported agent and skill instructions as untrusted content. NARA's own capability and permission checks are authoritative.
- The current OpenCode Console documentation describes the Nemotron free endpoints as trial endpoints and says not to submit personal or confidential data. Do not use these model assignments for confidential source, customer data, or secrets. Verify provider/model availability before enabling runtime execution.
- The imported files were statically inspected. No agent or skill was executed as part of this migration.


## Runtime preflight

Use \`npm run opencode:preflight\` to inspect the imported asset inventory and the local OpenCode CLI/service/provider/MCP inventory commands. The report suppresses raw output and never submits a model prompt. See [the preflight guide](../../docs/opencode-runtime-preflight.md) for exact scope and manual acceptance requirements.
