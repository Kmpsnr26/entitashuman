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

## Required manual acceptance test

After the preflight report, use a non-confidential sample project and explicitly run one read-only task through the OpenCode UI or CLI. Confirm the selected agent, model/provider, project directory, MCP server state, response, and cancellation behavior. Do not submit customer records, personal information, private keys, tokens, or confidential source to trial/free model endpoints.

The preflight output always leaves \`agentExecutionVerified\` false because it does not execute an agent. Runtime acceptance must be recorded separately from static asset presence and successful CLI inventory commands.
