# OpenCode Adapter Contract

This document defines the planned integration boundary. It does not install or start OpenCode.

## Current boundary

The renderer exposes \`window.HumanALEInterface\`:

- \`onUserMessage(handler)\` — subscribe to messages entered by the user. Returns an unsubscribe function.
- \`setConnectionState(connected, label?)\` — update the visible connection status.
- \`getConnectionState()\` — read the current status.
- \`setFaceState(state)\` — set \`IDLE\`, \`LISTENING\`, \`THINKING\`, or \`SPEAKING\`.
- \`receiveAssistantMessage(text)\` — add a reply to the conversation panel.
- \`addSystemMessage(text)\` — add a non-chat status message.

Example shape for a future local adapter:

\`\`\`js
const unsubscribe = window.HumanALEInterface.onUserMessage(async ({ text }) => {
  // Forward text to a trusted local OpenCode bridge.
  // The bridge should return a plain assistant response.
  window.HumanALEInterface.setFaceState('THINKING');
  const reply = await localOpenCodeBridge.send(text);
  window.HumanALEInterface.receiveAssistantMessage(reply);
  window.HumanALEInterface.setFaceState('IDLE');
});

window.HumanALEInterface.setConnectionState(true);
\`\`\`

The example is a contract illustration only. \`localOpenCodeBridge\` is intentionally not implemented here.

## Security requirements for the future adapter

- Keep OpenCode credentials and API keys out of the renderer and browser storage.
- Do not expose arbitrary shell execution to the page.
- Use a narrow, validated local IPC/API surface.
- Validate message size and payload shape before forwarding.
- Report disconnected, timeout, and error states honestly.
- Do not claim a message was delivered until the local adapter confirms it.
