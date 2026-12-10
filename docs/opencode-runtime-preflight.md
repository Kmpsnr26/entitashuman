# OpenCode runtime preflight

Run this from the HumanALE repository root after the OpenCode assets have been imported:

\`\`\`powershell
npm run opencode:preflight
\`\`\`

The command checks the project asset manifest and its referenced files, then runs these documented OpenCode CLI inventory/status commands:

- \`opencode --version\`
- \`opencode service status\`
- \`opencode debug agents\`
- \`opencode auth list --format json\`
- \`opencode mcp list\`

For a machine-readable report:

\`\`\`powershell
npm run opencode:preflight -- --json
\`\`\`

To validate only the repository assets without starting or contacting the OpenCode runtime:

\`\`\`powershell
npm run opencode:preflight -- --assets-only
\`\`\`

## What this check proves

It reports whether the CLI responds to its version command, whether the status/inventory commands return successfully, and whether the files listed in the project manifest are present as regular files under the approved project directories.

The report deliberately suppresses raw command output, stderr, provider account labels, endpoint addresses, and credential material. It does not export or modify credentials, edit OpenCode configuration, submit a model prompt, execute an agent task, or claim that a provider is authenticated. A successful \`auth list\` command only proves that the inventory command ran. A successful \`mcp list\` command is not treated as proof that every MCP server is connected.

The normal OpenCode service and configured MCP processes may start or connect while status/inventory commands run. Use this diagnostic only in a trusted local project directory. No project files or OpenCode settings are modified by the script.

## HumanALE Agent Hub runtime adapter

HumanALE's Agent Hub exposes OpenCode as an **analysis-only** executor. It launches:

`opencode run --standalone --pure --agent <per-run-humanale-readonly-id> --format json`

The per-run agent profile is injected by `OPENCODE_CONFIG_CONTENT` and is a primary-capable agent whose permission rules deny every action by default and allow only `read` and `glob`. `grep` is deliberately disabled because its permission resource is the search expression, not the target file path, so it cannot be reliably scoped away from secrets. Each invocation uses `--standalone` so a pre-existing shared OpenCode server cannot ignore the per-run profile, and `--pure` plus project-config/skill opt-out environment flags to suppress external project behavior. Before launch, HumanALE rejects a checkout containing `.opencode/plugin(s)` or a project OpenCode config that declares `plugin`/`plugins`; these plugins can execute in the server outside agent tool permissions. HumanALE does not pass OpenCode's `--auto` or other auto-approval flags. OpenCode is not eligible as a Mode Kerja worker or a member of the write-capable Planner/Worker/Reviewer maintenance pipeline.

Every task requires a fresh, unchecked consent box because the prompt and files read by OpenCode may be sent to the currently configured provider/model. HumanALE deliberately does not send its separate memory-context packet to OpenCode. A run may create a session in the local OpenCode session store; the output is not copied into HumanALE's raw conversation memory. CLI discovery and the consent checkbox do not prove provider authentication or a successful model round-trip.

## Required manual acceptance test

After the preflight report, select a non-confidential sample Git project in HumanALE Developer agents, choose **OpenCode**, and explicitly check the one-task data-sharing consent. Run a short read-only analysis. Confirm the per-run HumanALE read-only agent, active model/provider, project directory, non-empty response, and process cancellation. Verify the worktree remains unchanged. Inspect the resulting OpenCode session locally. Do not submit customer records, personal information, private keys, tokens, or confidential source to trial/free model endpoints.

The preflight output always leaves \`agentExecutionVerified\` false because it does not execute an agent. Runtime acceptance must be recorded separately from static asset presence and successful CLI inventory commands.
