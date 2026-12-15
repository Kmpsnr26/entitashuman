// HumanALE Face Interface
// The original procedural face renderer is retained. OpenCode is deliberately
// not connected in this build; the small public interface below is the future
// adapter contract for the local OpenCode bridge.

const canvas = document.querySelector('#avatar');
const faceStateNode = document.querySelector('#face-state');
const connectionNode = document.querySelector('#connection');
const connectionLabel = document.querySelector('#connection-label');
const chatLog = document.querySelector('#chat-log');
const chatForm = document.querySelector('#chat-form');
const messageInput = document.querySelector('#message-input');
const chatFootnote = document.querySelector('#chat-footnote');

if (!canvas || !window.FaceRig || !window.NeuralCore || !window.NeuralAvatar) {
  throw new Error('HumanALE Face Core gagal dimuat: renderer procedural tidak lengkap.');
}

const avatar = new window.NeuralAvatar(canvas, { bindPointer: false });
// Keep pointer-driven head movement, but disable the old wheel-to-neural-zoom
// gesture so this product remains a face-and-chat interface only.
canvas.addEventListener('pointermove', (event) => {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  avatar.setPointer((event.clientX - rect.left) / rect.width * 2 - 1,
    (event.clientY - rect.top) / rect.height * 2 - 1, true, true);
});
canvas.addEventListener('pointerleave', () => {
  avatar.pointer.magnet = false;
  avatar.pointer.active = false;
});
avatar.setEnvironment('dark');
avatar.setAccent('cyan');
avatar.setMaterial('hybrid');
window.humanALEAvatar = avatar;

const allowedFaceStates = new Set(['IDLE', 'LISTENING', 'THINKING', 'SPEAKING']);
let faceState = 'IDLE';
let connectionState = { connected: false, label: 'OpenCode belum tersambung' };
const userMessageHandlers = new Set();
let messageSequence = 0;

function setFaceState(nextState) {
  const normalized = String(nextState || 'IDLE').toUpperCase();
  faceState = allowedFaceStates.has(normalized) ? normalized : 'IDLE';
  faceStateNode.textContent = faceState;
  avatar.setEmotion(faceState === 'THINKING' ? 'thinking' : 'neutral');
  avatar.setSpeaking(faceState === 'SPEAKING');
}

function setConnectionState(connected, label = '') {
  connectionState = {
    connected: Boolean(connected),
    label: String(label || (connected ? 'OpenCode tersambung' : 'OpenCode belum tersambung')).slice(0, 80)
  };
  connectionNode.dataset.connected = String(connectionState.connected);
  connectionLabel.textContent = connectionState.label;
  chatFootnote.textContent = connectionState.connected
    ? 'Terhubung ke penghubung OpenCode lokal.'
    : 'Pesan belum dikirim ke AI. Koneksi OpenCode akan ditambahkan pada tahap berikutnya.';
}

function appendMessage(role, content) {
  const article = document.createElement('article');
  article.className = 'message ' + role;
  const author = document.createElement('span');
  author.className = 'message-author';
  author.textContent = role === 'user' ? 'ANDA' : role === 'system' ? 'STATUS' : 'HUMANALE';
  const paragraph = document.createElement('p');
  paragraph.textContent = String(content);
  article.append(author, paragraph);
  chatLog.append(article);
  chatLog.scrollTop = chatLog.scrollHeight;
  return article;
}

function receiveAssistantMessage(content) {
  const text = String(content ?? '').trim();
  if (!text) return false;
  appendMessage('assistant', text);
  setFaceState('IDLE');
  return true;
}

function addSystemMessage(content) {
  const text = String(content ?? '').trim();
  if (!text) return false;
  appendMessage('system', text);
  return true;
}

// Future OpenCode adapter API:
//   HumanALEInterface.onUserMessage(handler)
//   HumanALEInterface.setConnectionState(true)
//   HumanALEInterface.receiveAssistantMessage(reply)
//   HumanALEInterface.setFaceState('THINKING' | 'SPEAKING' | 'IDLE')
window.HumanALEInterface = Object.freeze({
  onUserMessage(handler) {
    if (typeof handler !== 'function') throw new TypeError('Handler harus berupa fungsi.');
    userMessageHandlers.add(handler);
    return () => userMessageHandlers.delete(handler);
  },
  setConnectionState,
  getConnectionState() {
    return { ...connectionState };
  },
  setFaceState,
  receiveAssistantMessage,
  addSystemMessage
});

function sendMessage(text) {
  const content = String(text ?? '').trim();
  if (!content) return;

  appendMessage('user', content);

  if (!connectionState.connected || userMessageHandlers.size === 0) {
    addSystemMessage('OpenCode belum tersambung. Pesan ini belum dikirim dan tidak diteruskan ke layanan AI.');
    setFaceState('IDLE');
    return;
  }

  const payload = Object.freeze({
    id: ++messageSequence,
    text: content,
    createdAt: new Date().toISOString()
  });

  setFaceState('THINKING');
  for (const handler of userMessageHandlers) {
    try {
      const result = handler(payload);
      if (result && typeof result.catch === 'function') {
        result.catch((error) => {
          addSystemMessage('Pengiriman ke OpenCode gagal: ' + String(error?.message || 'kesalahan tidak diketahui'));
          setFaceState('IDLE');
        });
      }
    } catch (error) {
      addSystemMessage('Pengiriman ke OpenCode gagal: ' + String(error?.message || 'kesalahan tidak diketahui'));
      setFaceState('IDLE');
    }
  }
}

chatForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const content = messageInput.value;
  if (!content.trim()) return;
  sendMessage(content);
  messageInput.value = '';
  messageInput.focus();
});

messageInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    chatForm.requestSubmit();
  }
});

messageInput.addEventListener('focus', () => {
  if (faceState === 'IDLE') setFaceState('LISTENING');
});
messageInput.addEventListener('blur', () => {
  if (faceState === 'LISTENING') setFaceState('IDLE');
});

canvas.addEventListener('click', () => {
  avatar.blinkStart = performance.now();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && faceState !== 'IDLE') setFaceState('IDLE');
});

window.addEventListener('pagehide', () => {
  avatar.destroy();
}, { once: true });

setConnectionState(false);
setFaceState('IDLE');
