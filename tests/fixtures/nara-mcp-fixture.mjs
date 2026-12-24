import { createInterface } from 'node:readline';

const lines = createInterface({ input: process.stdin });
for await (const line of lines) {
  const message = JSON.parse(line);
  if (message.id === undefined) continue;
  let result;
  if (message.method === 'initialize') result = {
    protocolVersion: '2025-11-25', capabilities: { tools: {} }, serverInfo: { name: 'fixture', version: '1' }
  };
  else if (message.method === 'tools/list') result = { tools: [{
    name: 'echo', description: 'Echo text', inputSchema: {
      type: 'object', properties: { text: { type: 'string' } }, required: ['text']
    }
  }] };
  else if (message.method === 'tools/call') result = {
    content: [{ type: 'text', text: message.params.arguments.text }]
  };
  else result = {};
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: message.id, result }) + '\n');
}
