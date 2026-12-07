# ALECORE GOD ENGINEER and Agent AutoPilot

## Purpose

This phase adds two OpenCode primary agents to the HumanALE asset set:

- `orchestrator`: ALECORE GOD ENGINEER, the master engineering lead and multi-agent coordinator.
- `agent-autopilot`: an autonomous diagnose → implement → test → repair → independent-review workflow.

The two project-owned profiles are stored at `.opencode/agents/project/god-engineer.md` (`name: god-engineer`) and `.opencode/agents/project/agent-autopilot.md` (`name: agent-autopilot`). They do not collide with or alter the 27 user-imported root-level agents or the original imported orchestrator. The commands `/god` and `/autopilot` select these profiles directly in the OpenCode TUI. They do not require a new runtime adapter or a change to the existing consent-gated, read-only Agent Hub route.

## Use

- `/god <task>` — invoke the master orchestrator for broad engineering work.
- `/autopilot <task>` — execute the task through the complete AutoPilot cycle.
- A task is COMPLETE only when its acceptance criteria are evidenced, relevant checks pass, and an independent reviewer has no unresolved blocking finding.

## AutoPilot behavior

The agent must continue safe in-scope work after diagnosis and planning. It reproduces or traces the issue, compares hypotheses, delegates independent read-only investigation, assigns one writer per file, implements a root-cause fix, adds regression coverage, runs tests/build/security checks applicable to the change, repairs failures, and obtains independent review.

It can repeat meaningful repair cycles up to six times per root-cause cluster. It must not repeat an identical failure without a new hypothesis or code change. After two no-progress attempts it challenges the diagnosis and reports a blocker rather than spinning forever.

## Permission model

The repository-level `opencode.jsonc` applies a shared baseline to every OpenCode agent, including child agents. It requires approval for grep (because OpenCode matches grep permission against the search pattern rather than the file path), GitHub/MCP and other server-tool calls, web access, shell commands, and external directories unless a specific agent rule narrows that behavior. A hard-deny policy blocks reading or editing secret/credential paths and destructive Git/deploy commands even if an individual agent or saved approval would otherwise allow them. Only the curated 12 project skills are allowed.


The agent profiles explicitly allow ordinary in-workspace edits and routine, non-destructive inspection/test commands. They deny external-directory access and direct reads or edits of secrets/credentials, private keys, token files, and password files; safe `.env.example` templates remain readable. They require approval for dependency manifests, CI workflows, OpenCode configuration/agent/skill definitions, and non-allowlisted shell commands. Destructive Git commands, pushes, merges, releases, and deployments are denied.

The parent agent may launch only the named project specialist agents. Child agents retain their own permission rules; parent permissions do not widen child permissions. OpenCode permissions are ordered rules and the last matching rule wins. This project policy is an additional safety layer, not a replacement for HumanALE/NARA authorization.

## Self-improvement boundary

AutoPilot may derive general lessons from verified task outcomes and propose tests, reusable skills, or prompt improvements. It must never automatically rewrite its own prompt, permissions, tool inventory, MCP/plugin definitions, or project safety policy. New skills and agent changes require separate review and explicit owner approval. Learning notes must not contain secrets, credentials, customer records, raw private conversations, or unnecessary source excerpts.

## Known limitations

- "All capabilities" means all agents, skills, tools, and providers actually configured and available in the current OpenCode installation. It does not imply universal abilities or guaranteed provider access.
- Model and provider availability depends on the user's OpenCode configuration, account, network, quotas, and licensing. These files intentionally do not hard-code a trial model.
- Physical Android/Windows hardware tests, production integrations, and account actions cannot be inferred from local unit tests.
- This change defines the agent workflows and permission contracts; runtime behavior must still be validated with a real configured OpenCode provider and a non-confidential test project.

## Official OpenCode references

- Agents: https://opencode.ai/docs/agents/
- Tools and subagents: https://opencode.ai/docs/tools/
- Commands: https://opencode.ai/docs/commands/
- Permissions: https://opencode.ai/docs/permissions/
