import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../extracted/humanale-face/', import.meta.url);
const read = path => readFile(new URL(path, root), 'utf8');

test('extracted WebGL renderer is a real WebGL2/GLSL implementation with fallback', async () => {
  const source = await read('webgl/webgl-avatar.js');
  assert.match(source, /getContext\('webgl2'/);
  assert.match(source, /#version 300 es/);
  assert.match(source, /drawArraysInstanced/);
  assert.match(source, /getContext\('2d'/);
  assert.match(source, /export class WebGLAvatar/);
});

test('Canvas face rig and neural visualization expose their browser globals', async () => {
  const [rig, avatar, neural] = await Promise.all([
    read('canvas-site/face-rig.js'),
    read('canvas-site/avatar.js'),
    read('canvas-site/neural-core.js')
  ]);
  assert.match(rig, /global\.FaceRig/);
  assert.match(avatar, /global\.NeuralAvatar/);
  assert.match(avatar, /getContext\('2d'/);
  assert.match(neural, /global\.NeuralCore/);
});

test('adapter imports local studio profile and requires NeuralAvatar base class', async () => {
  const [adapter, profile] = await Promise.all([
    read('adapter/humanale-avatar.js'),
    read('adapter/avatar-studio-profile.js')
  ]);
  assert.match(adapter, /from '\.\/avatar-studio-profile\.js'/);
  assert.match(adapter, /window\.NeuralAvatar/);
  assert.match(profile, /AVATAR_STUDIO_DEFAULTS/);
});

test('copied Canvas site loads all local supporting runtime scripts', async () => {
  const html = await read('canvas-site/index.html');
  for (const file of [
    'face-rig.js','neural-core.js','nara-runtime.js','nara-data-spine.js',
    'nara-cognition.js','nara-memory.js','nara-context-bridge.js',
    'nara-connections.js','nara-sensors.js','avatar.js','site.js'
  ]) assert.ok(html.includes(file), 'missing script reference: '+file);
});
