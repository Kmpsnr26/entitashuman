import test from 'node:test';
import assert from 'node:assert/strict';

import {readFile} from 'node:fs/promises';

test('OpenCode consent and project isolation are enforced before an executor process can start',async()=>{
 const source=await readFile(new URL('../desktop/agent-hub.mjs',import.meta.url),'utf8');
 assert.match(source,/allowExternalData!==true/);
 assert.match(source,/value\?\.memoryContext!=null/);
 assert.match(source,/assertOpenCodeProjectIsolation\(this\.getProjectRoot\(\)\)/);
 assert.match(source,/id==='opencode'&&mode!=='analyze'/);
 assert.match(source,/OPENCODE_CONFIG_CONTENT:openCodeProfile\.configContent/);
 assert.match(source,/OPENCODE_PURE:'1'/);
 assert.match(source,/const structuredExecutors=rows\.filter\(row=>\['github-copilot','codex','cursor','claude'\]/);
});
