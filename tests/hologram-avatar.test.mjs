import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const read=path=>readFile(new URL('../'+path,import.meta.url),'utf8');

test('main HumanALE renderer uses the exact procedural NARA avatar engine from the HumanALE Site',async()=>{
  const [app,adapter,avatar,index]=await Promise.all([
    read('public/app.js'),
    read('public/humanale-avatar.js'),
    read('sites/humanale-hologram/dist/avatar.js'),
    read('public/index.html')
  ]);
  assert.match(app,/import \{HumanALEAvatar\} from '\.\/humanale-avatar\.js'/);
  assert.match(app,/new HumanALEAvatar\(\$\('#avatar'\),\{popup,panelOnly\}\)/);
  assert.doesNotMatch(app,/reference-face\.png|referenceSrc\s*:/);
  assert.match(adapter,/class HumanALEAvatar extends BaseAvatar/);
  assert.match(adapter,/drawAudioSensors/);
  assert.match(avatar,/class NeuralAvatar/);
  assert.match(avatar,/buildFallback\(\)/);
  assert.doesNotMatch(avatar,/loadReference|referencePromise|referencePoints|referenceSrc|new Image/);
  assert.match(avatar,/setBackdrop\(grid\)/);
  assert.match(avatar,/Math\.PI\/6/);
  assert.match(index,/Wajah holografik NARA dari karakter biner yang bergerak/);
  for(const script of ['face-rig.js','neural-core.js','avatar.js'])assert.match(index,new RegExp('/humanale/'+script.replace('.', '\\.')));
});

test('hologram public control API supports state, audio, emotion, theme, pulse and glitch',async()=>{
  const [app,hologram]=await Promise.all([read('public/app.js'),read('public/webgl-avatar.js')]);
  for(const method of ['setState','setTheme','setTalking','setAudioLevel','setEmotion','pulse','triggerGlitch']){
    assert.match(hologram,new RegExp(method+'\\('),method);
  }
  for(const api of ['setAvatarState','setAvatarAudioLevel','setAvatarEmotion','setAvatarTheme','pulseAvatar','triggerAvatarGlitch','showAssistantPopup','hideAssistantPopup','toggleAssistantPopup']){
    assert.match(app,new RegExp(api),api);
  }
  for(const state of ['idle','listening','thinking','speaking','processing','error'])assert.match(hologram,new RegExp("'"+state+"'"));
});

test('assistant popup is interactive, adaptive and connected to desktop terminal',async()=>{
  const [html,css,popup,app,main,preload]=await Promise.all([
    read('public/index.html'),read('public/style.css'),read('public/dudidam-popup.js'),
    read('public/app.js'),read('desktop/main.cjs'),read('desktop/preload.cjs')
  ]);
  for(const action of ['terminal','voice','settings','collapse','close'])assert.match(html,new RegExp('data-popup-action="'+action+'"'));
  assert.match(css,/body\[data-dudidam-theme="dark"\]/);
  assert.match(css,/body\[data-dudidam-theme="light"\]/);
  assert.match(css,/backdrop-filter:blur/);
  assert.match(popup,/toggleVisibility/);
  assert.match(app,/prefers-color-scheme: light/);
  assert.match(main,/dudidam:terminal-open/);
  assert.match(preload,/openTerminal/);
});

test('hologram includes responsive theme-aware motion and audio-reactive facial systems',async()=>{
  const hologram=await read('public/webgl-avatar.js');
  for(const feature of ['drawBackground','drawCubes','drawOverlay','buildOverlay','stateEnergy','resolvedTheme','lowPowerUntil']){
    assert.match(hologram,new RegExp(feature),feature);
  }
  assert.match(hologram,/prefers-color-scheme: light/);
  assert.match(hologram,/pointer: coarse/);
  assert.match(hologram,/this\.audioLevel/);
  assert.match(hologram,/this\.nextBlink/);
  assert.match(hologram,/drawArraysInstanced/);
  assert.match(hologram,/this\.glitchUntil/);
});


test('HumanALE WebGL face geometry preserves human proportions, facial depth and reactive features',async()=>{
  const webgl=await read('public/webgl-avatar.js');
  assert.match(webgl,/export class WebGLAvatar/);
  assert.match(webgl,/getContext\('webgl2'/);
  assert.match(webgl,/function faceHalfWidth\(y\)/);
  assert.match(webgl,/function faceDepth\(nx,ny\)/);
  for(const feature of ['const nose=','const cheeks=','const eyes=','const upperLip=','const lowerLip=','const jaw=','const chin='])assert.ok(webgl.includes(feature),feature);
  assert.match(webgl,/buildFaceTiles\(\)/);
  assert.match(webgl,/buildEarVoxels\(\)/);
  assert.match(webgl,/setEarSpectrum\(value=\{\}\)/);
  assert.match(webgl,/const bands=\[this\.earSpectrum\.low,this\.earSpectrum\.mid,this\.earSpectrum\.high\]/);
  assert.match(webgl,/drawEarContour/);
  assert.match(webgl,/const gazeX=/);
  assert.match(webgl,/const gazeY=/);
  assert.match(webgl,/circle\(gazeX,gazeY/);
});

test('HumanALE WebGL bust and head structure remain connected and animated',async()=>{
  const webgl=await read('public/webgl-avatar.js');
  assert.match(webgl,/buildNeckAndShoulders\(\)/);
  assert.match(webgl,/const nRows=this\.androidLite\?12:20,nCols=this\.androidLite\?18:30/);
  assert.match(webgl,/const y=-1\.12-t\*\.82/);
  assert.match(webgl,/const half=\.205\*scale/);
  assert.match(webgl,/this\.rotation=\{x:0,y:0\}/);
  assert.match(webgl,/this\.rotation\.x/);
  assert.match(webgl,/this\.rotation\.y/);
  assert.match(webgl,/this\.earSpectrum\.low/);
  assert.match(webgl,/this\.earSpectrum\.mid/);
  assert.match(webgl,/this\.earSpectrum\.high/);
  assert.match(webgl,/gl\.drawArraysInstanced\(gl\.TRIANGLES,0,36,this\.instances\.length\/11\)/);
  assert.match(webgl,/gl\.drawArrays\(gl\.TRIANGLES,0,data\.triangles\.length\/7\)/);
});
