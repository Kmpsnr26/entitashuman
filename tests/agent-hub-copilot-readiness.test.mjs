import test from 'node:test';
import assert from 'node:assert/strict';
import { copilotRuntimeReady } from '../desktop/agent-hub.mjs';

test('Copilot CLI installation alone is not authenticated executor readiness', () => {
  assert.equal(copilotRuntimeReady({
    installed: true,
    configured: true,
    authenticated: false,
    verified: false,
    busy: false
  }), false);
});

test('Copilot login or a successful request proves readiness only while the CLI is installed and idle', () => {
  assert.equal(copilotRuntimeReady({
    installed: true,
    authenticated: true,
    verified: false,
    busy: false
  }), true);
  assert.equal(copilotRuntimeReady({
    installed: true,
    authenticated: false,
    verified: true,
    busy: false
  }), true);
  assert.equal(copilotRuntimeReady({
    installed: true,
    authenticated: true,
    verified: true,
    busy: true
  }), false);
  assert.equal(copilotRuntimeReady({
    installed: false,
    authenticated: true,
    verified: true,
    busy: false
  }), false);
});
