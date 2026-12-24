const React = require('react')
const h = React.createElement
const { useEffect, useRef, useState } = React

const STYLE_ID = 'dsh-pet-ale-style'
const STYLE_TEXT = \`
.pet-ale-layer{position:fixed;right:18px;bottom:18px;z-index:2147482500;pointer-events:none;font-family:inherit;color:var(--dsw-alias-text,#eaf6ff)}
.pet-ale-card{box-sizing:border-box;width:248px;border:1px solid var(--dsw-alias-border,rgba(120,190,220,.35));border-radius:20px;overflow:hidden;background:var(--dsw-alias-surface,rgba(8,18,28,.94));color:var(--dsw-alias-text,#eaf6ff);box-shadow:0 16px 48px rgba(0,0,0,.28);backdrop-filter:blur(16px);pointer-events:auto;transition:width .2s ease,opacity .18s ease,transform .18s ease}
.pet-ale-card.is-collapsed{width:164px}
.pet-ale-card.is-hidden{opacity:0;visibility:hidden;transform:translateY(12px);pointer-events:none}
.pet-ale-head{display:flex;align-items:center;gap:8px;padding:10px 11px;border-bottom:1px solid var(--dsw-alias-border,rgba(120,190,220,.2))}
.pet-ale-brand{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}
.pet-ale-brand strong{font-size:12px;letter-spacing:.12em;font-weight:800}
.pet-ale-brand small{font-size:9px;opacity:.66;letter-spacing:.08em}
.pet-ale-icon{width:8px;height:8px;border-radius:50%;background:#54e2bd;box-shadow:0 0 12px #54e2bd}
.pet-ale-head button,.pet-ale-controls button,.pet-ale-launch{font:inherit;color:inherit;border:1px solid var(--dsw-alias-border,rgba(120,190,220,.28));background:var(--dsw-alias-control,rgba(120,190,220,.09));border-radius:9px;cursor:pointer}
.pet-ale-head button{width:26px;height:26px;display:grid;place-items:center;font-size:15px;padding:0}
.pet-ale-canvas-wrap{height:224px;position:relative;overflow:hidden;background:radial-gradient(ellipse at 50% 50%,rgba(18,78,95,.2),transparent 68%)}
.pet-ale-canvas-wrap canvas{display:block;width:100%;height:100%;touch-action:pan-y}
.pet-ale-card.is-collapsed .pet-ale-canvas-wrap{height:126px}
.pet-ale-controls{display:flex;flex-wrap:wrap;gap:6px;padding:9px 10px 7px}
.pet-ale-controls button{padding:6px 9px;font-size:11px}
.pet-ale-controls button:hover,.pet-ale-head button:hover,.pet-ale-launch:hover{background:var(--dsw-alias-control-hover,rgba(120,190,220,.18))}
.pet-ale-hint{margin:0;padding:0 11px 10px;font-size:10px;line-height:1.4;opacity:.72;min-height:14px}
.pet-ale-launch{pointer-events:auto;position:fixed;right:18px;bottom:18px;padding:10px 14px;border-radius:999px;font-size:12px;font-weight:800;letter-spacing:.08em;box-shadow:0 10px 28px rgba(0,0,0,.25)}
@media(prefers-reduced-motion:reduce){.pet-ale-card{transition:none}}
\`

function PetALE() {
  const canvasRef = useRef(null)
  const avatarRef = useRef(null)
  const [visible, setVisible] = useState(true)
  const [collapsed, setCollapsed] = useState(false)
  const [hint, setHint] = useState('ALE siap menemani di Harness.')
  const [emotion, setEmotion] = useState('neutral')

  useEffect(() => {
    if (!canvasRef.current) return
    const avatar = new BinaryAvatar(canvasRef.current)
    avatar.activateAllEffects(true)
    avatar.setEmotion('neutral')
    avatar.awaken(2200)
    avatarRef.current = avatar
    return () => {
      avatar.dispose?.()
      avatarRef.current = null
    }
  }, [])

  useEffect(() => {
    avatarRef.current?.setPaused(!visible)
  }, [visible])

  function action(kind, text) {
    avatarRef.current?.trigger(kind)
    setHint(text)
  }
  function changeEmotion(value) {
    setEmotion(value)
    avatarRef.current?.setEmotion(value)
    setHint('Ekspresi ALE: ' + value + '.')
  }

  const head = h('div', { className: 'pet-ale-head' },
    h('span', { className: 'pet-ale-icon', 'aria-hidden': true }),
    h('div', { className: 'pet-ale-brand' },
      h('strong', null, 'PET ALE'),
      h('small', null, 'HUMANALE • GOD ENGINE')),
    h('button', { type: 'button', title: 'Ciutkan / perluas', 'aria-label': 'Ciutkan / perluas', onClick: () => setCollapsed(value => !value) }, collapsed ? '▢' : '−'),
    h('button', { type: 'button', title: 'Sembunyikan Pet ALE', 'aria-label': 'Sembunyikan Pet ALE', onClick: () => setVisible(false) }, '×')
  )

  const controls = h('div', { className: 'pet-ale-controls' },
    h('button', { type: 'button', onClick: () => action('blink', 'ALE berkedip.') }, 'Kedip'),
    h('button', { type: 'button', onClick: () => action('nod', 'ALE mengangguk.') }, 'Angguk'),
    h('button', { type: 'button', onClick: () => action('shake', 'ALE menggeleng.') }, 'Geleng'),
    h('button', { type: 'button', onClick: () => {
      avatarRef.current?.setEvolving(true)
      setHint('ALE sedang berevolusi.')
      window.setTimeout(() => avatarRef.current?.completeEvolution(), 1600)
    } }, 'Evolusi')
  )

  const emotions = h('div', { className: 'pet-ale-controls' },
    ...['neutral','happy','sad','angry'].map(value =>
      h('button', { key: value, type: 'button', 'aria-pressed': emotion === value, onClick: () => changeEmotion(value) },
        ({neutral:'Netral',happy:'Senang',sad:'Sedih',angry:'Marah'})[value])
    )
  )

  return h('div', { className: 'pet-ale-layer' },
    h('section', {
      className: 'pet-ale-card' + (collapsed ? ' is-collapsed' : '') + (!visible ? ' is-hidden' : ''),
      'aria-label': 'Pet ALE HumanALE'
    },
      head,
      h('div', { className: 'pet-ale-canvas-wrap' },
        h('canvas', { ref: canvasRef, 'aria-label': 'Avatar wajah biner Pet ALE' })
      ),
      !collapsed ? controls : null,
      !collapsed ? emotions : null,
      !collapsed ? h('p', { className: 'pet-ale-hint', 'aria-live': 'polite' }, hint) : null
    ),
    !visible ? h('button', {
      className: 'pet-ale-launch',
      type: 'button',
      onClick: () => { setVisible(true); setHint('ALE kembali hadir.') },
      'aria-label': 'Tampilkan Pet ALE'
    }, '✦ PET ALE') : null
  )
}

export const inject = ['slots']

export function apply(ctx) {
  ctx.effect(() => {
    const existing = document.getElementById(STYLE_ID)
    if (existing) return
    const style = document.createElement('style')
    style.id = STYLE_ID
    style.textContent = STYLE_TEXT
    document.head.appendChild(style)
    return () => style.remove()
  }, 'pet-ale: overlay styles')

  ctx.slots.inject('shell.overlay', () => ctx.slots.register({
    name: 'shell.overlay',
    id: 'pet-ale-floating-avatar',
    order: 700
  }, PetALE))
}

module.exports = { inject, apply }
