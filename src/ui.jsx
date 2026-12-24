import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { iniciais, payInfo } from './regras.js'
import freud from './freud.svg'

// Peças de tela usadas em todo o app.

// ---------- ícones (traço fino, no estilo dos símbolos do iPhone) ----------
export const Svg = ({ size = 22, sw = 2, children, ...r }) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" {...r}>{children}</svg>
)
export const Voltar = () => <Svg size={26} sw={2.4}><path d="M15 5l-7 7 7 7" /></Svg>
export const Seta = ({ dir = 'l' }) => <Svg size={20} sw={2.4}><path d={dir === 'l' ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'} /></Svg>
export const Chev = () => <Svg size={16} sw={2.6} className="chev"><path d="M9 5l7 7-7 7" /></Svg>
export const Mais = ({ size = 24 }) => <Svg size={size} sw={2.2}><path d="M12 5v14M5 12h14" /></Svg>
export const Lupa = () => <Svg size={18} sw={2.2}><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" /></Svg>
export const Certo = () => <Svg size={20} sw={2.6} className="check"><path d="M5 12.5l4.5 4.5L19 7.5" /></Svg>
export const IcoConta = () => <Svg size={25} sw={1.9}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="10" r="3" /><path d="M6.3 18.8c1-2.6 3.1-3.9 5.7-3.9s4.7 1.3 5.7 3.9" /></Svg>
export const IcoAgenda = ({ on }) => (
  <Svg size={26} sw={1.8}>
    <rect x="3.5" y="5" width="17" height="15.5" rx="3.5" fill={on ? 'currentColor' : 'none'} fillOpacity={on ? 0.16 : 0} />
    <path d="M3.5 10h17M8 3v4M16 3v4" />
    {on && <path d="M8 14h3M8 17h6" />}
  </Svg>
)
export const IcoPacientes = ({ on }) => (
  <Svg size={26} sw={1.8}>
    <circle cx="9" cy="8.5" r="3.5" fill={on ? 'currentColor' : 'none'} fillOpacity={on ? 0.16 : 0} />
    <path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5" />
    <path d="M15.5 5.3a3.3 3.3 0 010 6.4M17.5 14.8c2.2.6 3.6 2.4 4 5.2" />
  </Svg>
)
export const IcoPagamentos = ({ on }) => (
  <Svg size={26} sw={1.8}>
    <rect x="2.5" y="6" width="19" height="13" rx="3" fill={on ? 'currentColor' : 'none'} fillOpacity={on ? 0.16 : 0} />
    <circle cx="12" cy="12.5" r="2.6" />
    <path d="M6 9.5v6M18 9.5v6" />
  </Svg>
)

export const Badge = ({ s, agora }) => {
  const p = payInfo(s, agora)
  const st = p.c === 'tint' ? { background: 'var(--tint)', color: 'var(--accent)' } : { background: `var(--${p.c}-bg)`, color: `var(--${p.c}-fg)` }
  return <span className="badge" style={st}>{p.t}</span>
}

export const Avatar = ({ nome, cor, grande }) => <span className={`avatar cor-${cor ?? 0}${grande ? ' grande' : ''}`} aria-hidden="true">{iniciais(nome)}</span>
export const Freud = () => <img className="freud" src={freud} alt="" width="116" height="112" />

// Controle segmentado do iOS: a "pílula" branca desliza até a opção escolhida.
export function Seg({ options, value, onChange, label, big }) {
  const i = options.findIndex(([v]) => v === value)
  return (
    <div className={'seg' + (big ? ' big' : '')} role="group" aria-label={label} style={{ '--n': options.length, '--i': Math.max(i, 0) }}>
      {i >= 0 && <span className="seg-thumb" aria-hidden="true" />}
      {options.map(([v, l]) => <button key={String(v)} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{l}</button>)}
    </div>
  )
}

// Folha de confirmação que sobe de baixo da tela. Fecha tocando fora, no "Voltar"
// ou puxando para baixo (pela barrinha ou pelo texto), como no iPhone.
// actions: [{ t: texto, fn, danger }]
export function Sheet({ title, text, actions, cancel = 'Voltar', onClose }) {
  const [closing, setClosing] = useState(false)
  const [dy, setDy] = useState(0)
  const [arrastando, setArrastando] = useState(false)
  const drag = useRef(null)
  const dragged = useRef(false)
  const close = (fn) => { setClosing(true); setTimeout(() => { onClose(); if (fn) fn() }, 190) }
  useEffect(() => { const k = (e) => e.key === 'Escape' && close(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) })
  const down = (e) => { if (e.button === 0) drag.current = { y: e.clientY, t: e.timeStamp, moved: false } }
  const move = (e) => {
    const g = drag.current
    if (!g) return
    const d = e.clientY - g.y
    if (!g.moved && Math.abs(d) > 6) { g.moved = true; setArrastando(true); e.currentTarget.setPointerCapture?.(e.pointerId) }
    if (g.moved) setDy(d > 0 ? d : d / 4) // para cima só cede um pouquinho, como um elástico
  }
  const up = (e) => {
    const g = drag.current
    drag.current = null
    if (!g?.moved) return
    setArrastando(false)
    dragged.current = true
    setTimeout(() => { dragged.current = false }, 0)
    const d = e.clientY - g.y
    const vel = d / Math.max(1, e.timeStamp - g.t)
    if (d > 90 || (d > 20 && vel > 0.5)) close(); else setDy(0)
  }
  return createPortal(
    <div className={'sheet-back' + (closing ? ' closing' : '')} style={dy > 0 && !closing ? { backgroundColor: `rgba(15, 10, 25, ${0.35 * Math.max(0, 1 - dy / 400)})` } : undefined} onClick={(e) => e.target === e.currentTarget && close()}>
      <div
        className={'sheet-card' + (arrastando ? ' dragging' : '')}
        role="dialog" aria-modal="true" aria-label={title}
        style={dy ? { transform: `translateY(${dy}px)` } : undefined}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onClickCapture={(e) => { if (dragged.current) { e.stopPropagation(); e.preventDefault() } }}
      >
        <div className="grabber" aria-hidden="true" />
        <div className="group">
          <div className="sheet-msg"><b>{title}</b>{text}</div>
          {actions.map((a) => <button key={a.t} className={'row' + (a.danger ? ' danger' : '')} onClick={() => close(a.fn)}>{a.t}</button>)}
        </div>
        <div className="group"><button className="row bold" onClick={() => close()} autoFocus>{cancel}</button></div>
      </div>
    </div>,
    document.body,
  )
}

export const Section = ({ head, right, foot, children }) => (
  <section className="section">
    {head && <div className="section-head"><span>{head}</span>{right}</div>}
    {children}
    {foot && <div className="section-foot">{foot}</div>}
  </section>
)

// Aviso rápido no rodapé com "Desfazer" (no lugar de perguntar "Tem certeza?").
export function Desfazer({ undo, onClose }) {
  useEffect(() => { if (!undo) return; const t = setTimeout(onClose, 5000); return () => clearTimeout(t) }, [undo, onClose])
  if (!undo) return null
  return (
    <div key={undo.k} className="undo" role="status">
      {undo.ok && <CheckAnim size={28} />}
      <span className="undo-text">{undo.text}</span>
      <button onClick={() => { undo.fn(); onClose() }}>Desfazer</button>
    </div>
  )
}

// Número que "sobe" até o valor novo (ex.: Recebido depois de marcar pago).
export const semAnimacao = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
export function Contador({ value, fmt }) {
  const [shown, setShown] = useState(value)
  const atual = useRef(value)
  useEffect(() => {
    const a = atual.current, b = value
    if (a === b) return
    if (semAnimacao()) { atual.current = b; setShown(b); return }
    let raf, t0
    const step = (t) => {
      t0 ??= t
      const k = Math.min(1, (t - t0) / 800)
      const v = a + (b - a) * (1 - Math.pow(1 - k, 3))
      atual.current = k < 1 ? v : b
      setShown(atual.current)
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [value])
  return fmt(shown)
}

// Certinho "feito à mão" que se desenha sozinho (combina com a abertura escrita à mão).
export const CheckAnim = ({ size = 22, grande }) => (
  <svg className={'check-mao' + (grande ? ' grande' : '')} aria-hidden="true" width={size} height={size} viewBox="0 0 72 72">
    <path className="volta" pathLength="1" d="M38 6C19 5 6 19 7 37c1 18 15 29 32 27 17-2 27-16 26-32C63 16 51 6 31 8" />
    <path className="risco" pathLength="1" d="M20 37c4 3 8 8 12 13 6-12 14-23 24-31" />
  </svg>
)

// Confirmação no meio da tela: o certinho se desenha e some sozinho.
export function Feito({ feito, onClose }) {
  useEffect(() => { if (!feito) return; const t = setTimeout(onClose, 1500); return () => clearTimeout(t) }, [feito, onClose])
  if (!feito) return null
  return (
    <div key={feito.k} className="feito" role="status">
      <CheckAnim size={84} grande />
      <span>{feito.text}</span>
    </div>
  )
}

// Esqueleto cinza com o formato da tela, enquanto os dados chegam.
export function Esqueleto({ sc }) {
  const linha = (i, avatar) => (
    <div key={i} className="row sk-row">
      {avatar ? <span className="sk sk-circle" /> : <span className="sk" style={{ width: 42, height: 14 }} />}
      <span className="row-main" style={{ gap: 8 }}>
        <span className="sk" style={{ width: `${[58, 44, 66, 50, 38, 60][i % 6]}%`, height: 15 }} />
        <span className="sk" style={{ width: `${[34, 48, 28, 40, 52, 30][i % 6]}%`, height: 11 }} />
      </span>
    </div>
  )
  return (
    <div className="skeleton" aria-busy="true" aria-label="Carregando seus dados">
      {sc === 'agenda' && <div className="sk-week">{Array.from({ length: 7 }, (_, i) => <span key={i} className="sk sk-circle" />)}</div>}
      {sc === 'pagamentos' && <div className="stats"><span className="sk sk-stat" /><span className="sk sk-stat" /></div>}
      <div className="group">{Array.from({ length: sc === 'pagamentos' ? 3 : 6 }, (_, i) => linha(i, sc === 'pacientes'))}</div>
    </div>
  )
}
