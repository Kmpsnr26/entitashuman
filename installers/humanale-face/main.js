import { WebGLAvatar } from '../../extracted/humanale-webgl-face/webgl-avatar.js';

const canvas = document.querySelector('#avatar');
const status = document.querySelector('#status');
try {
  const avatar = new WebGLAvatar(canvas);
  status.textContent = avatar.webglActive
    ? 'WebGL2 aktif'
    : 'WebGL2 tidak tersedia — fallback Canvas 2D aktif';
  window.humanALEFace = avatar;
} catch (error) {
  status.textContent = 'Renderer gagal dimulai: ' + (error?.message || String(error));
  console.error(error);
}
