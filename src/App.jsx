import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail } from 'firebase/auth'
import { collection, onSnapshot, addDoc, updateDoc, deleteDoc, setDoc, doc, writeBatch, serverTimestamp } from 'firebase/firestore'
import { auth, db, configured } from './firebase.js'
import freud from './freud.svg'

// O visual (cores, fontes, animações) fica em index.css.

// ---------- datas ----------
const WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const WDL = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const MES3 = MES.map((m) => m.slice(0, 3))
// Sessões de 50 minutos, uma atrás da outra: manhã a partir de 7h20, pausa ao meio-dia, tarde a partir de 13h30.
const DURACAO = 50
function grade(inicio, ultimoInicio) {
  const out = []
  const [h, m] = inicio.split(':').map(Number)
  const [uh, um] = ultimoInicio.split(':').map(Number)
  for (let t = h * 60 + m; t <= uh * 60 + um; t += DURACAO) out.push(`${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`)
  return out
}
const HORAS = [...grade('07:20', '11:30'), ...grade('13:30', '19:20')]
const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m }
const fromMin = (n) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`
const faltam = (n) => (n < 60 ? `em ${n} min` : `em ${Math.floor(n / 60)}h${n % 60 ? String(n % 60).padStart(2, '0') : ''}`)
const pad = (n) => String(n).padStart(2, '0')
const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const parse = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d) }
const addDays = (k, n) => { const d = parse(k); d.setDate(d.getDate() + n); return key(d) }
const monday = (k) => { const d = parse(k); return addDays(k, -((d.getDay() + 6) % 7)) }
const todayKey = () => key(new Date())
const wd = (k) => WD[parse(k).getDay()]
const curto = (k) => { const d = parse(k); return `${d.getDate()} ${MES3[d.getMonth()]}` }
const longo = (k) => { const d = parse(k); return `${wd(k)}, ${d.getDate()} de ${MES[d.getMonth()]}` }
const ym = (k) => k.slice(0, 7)
const ymAdd = (s, n) => { const [y, m] = s.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}` }
const ymNome = (s) => { const [y, m] = s.split('-').map(Number); return `${MES[m - 1][0].toUpperCase()}${MES[m - 1].slice(1)} de ${y}` }
const brl = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const byTime = (a, b) => (a.date + a.time).localeCompare(b.date + b.time)
const primeiro = (nome) => (nome || '').split(' ')[0]

// ---------- ícones (traço fino, no estilo dos símbolos do iPhone) ----------
const Svg = ({ size = 22, sw = 2, children, ...r }) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" {...r}>{children}</svg>
)
const Voltar = () => <Svg size={26} sw={2.4}><path d="M15 5l-7 7 7 7" /></Svg>
const Seta = ({ dir = 'l' }) => <Svg size={20} sw={2.4}><path d={dir === 'l' ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'} /></Svg>
const Chev = () => <Svg size={16} sw={2.6} className="chev"><path d="M9 5l7 7-7 7" /></Svg>
const Mais = ({ size = 24 }) => <Svg size={size} sw={2.2}><path d="M12 5v14M5 12h14" /></Svg>
const Lupa = () => <Svg size={18} sw={2.2}><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" /></Svg>
const Certo = () => <Svg size={20} sw={2.6} className="check"><path d="M5 12.5l4.5 4.5L19 7.5" /></Svg>
const IcoAgenda = ({ on }) => (
  <Svg size={26} sw={1.8}>
    <rect x="3.5" y="5" width="17" height="15.5" rx="3.5" fill={on ? 'currentColor' : 'none'} fillOpacity={on ? 0.16 : 0} />
    <path d="M3.5 10h17M8 3v4M16 3v4" />
    {on && <path d="M8 14h3M8 17h6" />}
  </Svg>
)
const IcoPacientes = ({ on }) => (
  <Svg size={26} sw={1.8}>
    <circle cx="9" cy="8.5" r="3.5" fill={on ? 'currentColor' : 'none'} fillOpacity={on ? 0.16 : 0} />
    <path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5" />
    <path d="M15.5 5.3a3.3 3.3 0 010 6.4M17.5 14.8c2.2.6 3.6 2.4 4 5.2" />
  </Svg>
)
const IcoPagamentos = ({ on }) => (
  <Svg size={26} sw={1.8}>
    <rect x="2.5" y="6" width="19" height="13" rx="3" fill={on ? 'currentColor' : 'none'} fillOpacity={on ? 0.16 : 0} />
    <circle cx="12" cy="12.5" r="2.6" />
    <path d="M6 9.5v6M18 9.5v6" />
  </Svg>
)

// Presença: sem status = compareceu. 'faltou' só é cobrada se charge = true. 'desmarcou' nunca é cobrada.
const cobravel = (s) => !s.status || (s.status === 'faltou' && s.charge === true)
const ativa = (s) => s.status !== 'desmarcou'
function payInfo(s, hoje) {
  if (s.status === 'desmarcou') return { t: 'Desmarcou', c: 'mute' }
  if (s.status === 'faltou' && !s.charge) return { t: 'Faltou', c: 'bad' }
  if (s.paid) return { t: s.status === 'faltou' ? 'Falta paga' : 'Pago', c: 'ok' }
  if (s.status === 'faltou') return { t: 'Falta a pagar', c: 'warn' }
  if (s.date <= hoje) return { t: 'Pendente', c: 'warn' }
  return { t: 'Agendada', c: 'tint' }
}
const Badge = ({ s, hoje }) => {
  const p = payInfo(s, hoje)
  const st = p.c === 'tint' ? { background: 'var(--tint)', color: 'var(--accent)' } : { background: `var(--${p.c}-bg)`, color: `var(--${p.c}-fg)` }
  return <span className="badge" style={st}>{p.t}</span>
}

// Cada paciente tem uma cor própria, dada pela ordem de cadastro (as 8 cores estão no index.css).
const criadoEm = (p) => p.createdAt?.seconds ?? Infinity
const coresDe = (patients) => Object.fromEntries([...patients].sort((a, b) => criadoEm(a) - criadoEm(b) || a.id.localeCompare(b.id)).map((p, i) => [p.id, i % 8]))
const iniciais = (nome) => (nome || '').split(' ').filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('')
const Avatar = ({ nome, cor, grande }) => <span className={`avatar cor-${cor ?? 0}${grande ? ' grande' : ''}`} aria-hidden="true">{iniciais(nome)}</span>
const Freud = () => <img className="freud" src={freud} alt="" width="116" height="112" />

// Controle segmentado do iOS: a "pílula" branca desliza até a opção escolhida.
function Seg({ options, value, onChange, label, big }) {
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
function Sheet({ title, text, action, onConfirm, onClose }) {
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
          <button className="row danger" onClick={() => close(onConfirm)} autoFocus>{action}</button>
        </div>
        <div className="group"><button className="row bold" onClick={() => close()}>Voltar</button></div>
      </div>
    </div>,
    document.body,
  )
}

const Section = ({ head, right, foot, children }) => (
  <section className="section">
    {head && <div className="section-head"><span>{head}</span>{right}</div>}
    {children}
    {foot && <div className="section-foot">{foot}</div>}
  </section>
)

// Aviso rápido no rodapé com "Desfazer" (no lugar de perguntar "Tem certeza?").
function Desfazer({ undo, onClose }) {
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
const semAnimacao = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
function Contador({ value, fmt }) {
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
const CheckAnim = ({ size = 22, grande }) => (
  <svg className={'check-mao' + (grande ? ' grande' : '')} aria-hidden="true" width={size} height={size} viewBox="0 0 72 72">
    <path className="volta" pathLength="1" d="M38 6C19 5 6 19 7 37c1 18 15 29 32 27 17-2 27-16 26-32C63 16 51 6 31 8" />
    <path className="risco" pathLength="1" d="M20 37c4 3 8 8 12 13 6-12 14-23 24-31" />
  </svg>
)

// Confirmação no meio da tela: o certinho se desenha e some sozinho.
function Feito({ feito, onClose }) {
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
function Esqueleto({ sc }) {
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

// =====================================================
export default function App() {
  const [user, setUser] = useState(undefined)
  useEffect(() => (configured ? onAuthStateChanged(auth, setUser) : setUser(null)), [])
  if (!configured) return <Shell><Aviso texto="O app ainda não foi ligado ao Firebase. Falta colar a configuração no arquivo src/config.js." /></Shell>
  if (user === undefined) return <Shell><Aviso texto="" /><Abertura /></Shell>
  if (!user) return <Shell><Login /><Abertura /></Shell>
  return <Shell><Main uid={user.uid} /><Abertura /></Shell>
}

const Shell = ({ children }) => <div className="shell">{children}</div>
const Aviso = ({ texto }) => <div className="center-note anim-fade">{texto}</div>

// Abertura "assinatura": "Divã" é escrito à mão, sobe e some; depois o app vai se montando parte por parte.
const ABERTURA_MS = 1450
function Abertura() {
  const [on, setOn] = useState(() => !semAnimacao())
  useEffect(() => { if (!on) return; const t = setTimeout(() => setOn(false), 2300); return () => clearTimeout(t) }, [on])
  if (!on) return null
  return (
    <div className="abertura" aria-hidden="true">
      <svg viewBox="0 0 300 130"><text x="150" y="105" textAnchor="middle">Divã</text></svg>
    </div>
  )
}

// ---------- login ----------
function Login() {
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  async function entrar(e) {
    e.preventDefault(); setBusy(true); setMsg('')
    try { await signInWithEmailAndPassword(auth, email.trim(), senha) } catch (err) { setMsg(err?.code === 'auth/network-request-failed' ? 'Sem internet. Conecte-se para entrar.' : 'E-mail ou senha incorretos. Confira e tente de novo.') }
    setBusy(false)
  }
  async function esqueci() {
    if (!email.trim()) { setMsg('Digite seu e-mail acima e toque de novo em "Esqueci minha senha".'); return }
    try { await sendPasswordResetEmail(auth, email.trim()); setMsg('Enviamos um e-mail com o link para criar uma senha nova.') } catch { setMsg('Não foi possível enviar o e-mail. Confira o endereço.') }
  }
  return (
    <form onSubmit={entrar} className="login">
      <div>
        <img className="logo" src={`${import.meta.env.BASE_URL}freud-192.png`} alt="" width="88" height="88" />
        <div className="wordmark">Divã</div>
        <p className="tagline">Sua agenda de consultório: sessões, anotações e pagamentos num só lugar.</p>
      </div>
      <div className="group">
        <label className="field"><span>E-mail</span><input type="email" autoComplete="username" inputMode="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label className="field"><span>Senha</span><input type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} required /></label>
      </div>
      {msg && <p role="status" className="msg">{msg}</p>}
      <div className="stack">
        <button type="submit" disabled={busy} className="btn primary">{busy ? 'Entrando…' : 'Entrar'}</button>
        <button type="button" onClick={esqueci} className="btn plain">Esqueci minha senha</button>
      </div>
    </form>
  )
}

// ---------- app principal ----------
function Main({ uid }) {
  const [patients, setPatients] = useState([])
  const [sessions, setSessions] = useState([])
  const [nav, setNav] = useState({ screen: 'agenda' })
  const [stack, setStack] = useState([])
  const [curTab, setCurTab] = useState('agenda')
  const salvo = useRef({}) // cada aba guarda sua tela, o caminho até ela e a rolagem
  const rolagem = useRef(0)
  const [undo, setUndo] = useState(null)
  const [online, setOnline] = useState(() => navigator.onLine !== false)
  const [cache, setCache] = useState({ p: false, s: false })
  const [anim, setAnim] = useState('fade')
  const [scrolled, setScrolled] = useState(false)
  const [day, setDay] = useState(todayKey())
  const [payMonth, setPayMonth] = useState(ym(todayKey()))
  const [erro, setErro] = useState('')
  const [loaded, setLoaded] = useState({ p: false, s: false })
  // Abertura: quando os dados chegam pela primeira vez, a tela vai se montando parte por parte.
  const [estreia, setEstreia] = useState(() => !semAnimacao())
  const [nomeSaiu, setNomeSaiu] = useState(() => semAnimacao())
  useEffect(() => { const t = setTimeout(() => setNomeSaiu(true), ABERTURA_MS); return () => clearTimeout(t) }, [])
  const pronto = loaded.p && loaded.s && nomeSaiu
  useEffect(() => { if (!pronto || !estreia) return; const t = setTimeout(() => setEstreia(false), 2200); return () => clearTimeout(t) }, [pronto, estreia])
  const mainRef = useRef(null)
  const touch = useRef(null)
  const hoje = todayKey()
  useLayoutEffect(() => {
    const y = rolagem.current
    rolagem.current = 0
    if (mainRef.current) mainRef.current.scrollTop = y
    setScrolled(y > 36)
  }, [nav])
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false)
    window.addEventListener('online', on); window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])
  // Sem conexão: avisa que os dados são os guardados no aparelho (espera um pouco para não piscar ao abrir).
  const desatualizado = !online || cache.p || cache.s
  const [semRede, setSemRede] = useState(false)
  useEffect(() => { const t = setTimeout(() => setSemRede(desatualizado), desatualizado ? 1500 : 0); return () => clearTimeout(t) }, [desatualizado])
  const fecharUndo = useMemo(() => () => setUndo(null), [])
  const [feito, setFeito] = useState(null)
  const fecharFeito = useMemo(() => () => setFeito(null), [])
  const mostrarUndo = (text, fn, ok) => setUndo({ text, fn, ok, k: Date.now() })

  useEffect(() => {
    const fail = () => setErro('Sem conexão com o servidor. O que você fizer fica guardado e é enviado quando a internet voltar.')
    const meta = { includeMetadataChanges: true }
    const u1 = onSnapshot(collection(db, 'users', uid, 'patients'), meta, (s) => { setPatients(s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))); setLoaded((l) => ({ ...l, p: true })); setCache((c) => ({ ...c, p: s.metadata.fromCache })) }, fail)
    const u2 = onSnapshot(collection(db, 'users', uid, 'sessions'), meta, (s) => { setSessions(s.docs.map((d) => ({ id: d.id, ...d.data() })).sort(byTime)); setLoaded((l) => ({ ...l, s: true })); setCache((c) => ({ ...c, s: s.metadata.fromCache })) }, fail)
    return () => { u1(); u2() }
  }, [uid])

  const pat = useMemo(() => Object.fromEntries(patients.map((p) => [p.id, p])), [patients])
  const pName = (id) => pat[id]?.name || 'Paciente removido'
  const cores = useMemo(() => coresDe(patients), [patients])
  const pRef = (id) => doc(db, 'users', uid, 'patients', id)
  const sRef = (id) => doc(db, 'users', uid, 'sessions', id)
  const safe = (p) => p.catch(() => setErro('Não foi possível salvar. Tente de novo.'))

  const go = (screen, extra = {}) => { setAnim('push'); setStack((s) => [...s, nav]); setNav({ screen, ...extra }) }
  const back = () => { setAnim('pop'); setStack((s) => { const n = [...s]; const prev = n.pop() || { screen: 'agenda' }; setNav(prev); return n }) }
  // Trocar de aba guarda onde a aba antiga estava e volta para onde a nova tinha ficado.
  // Tocar na aba que já está aberta volta ao início dela (como no iPhone).
  const tab = (k) => {
    if (k === curTab) {
      if (stack.length) { setAnim('pop'); setStack([]); setNav({ screen: k }) }
      else mainRef.current?.scrollTo({ top: 0, behavior: semAnimacao() ? 'auto' : 'smooth' })
      return
    }
    salvo.current[curTab] = { nav, stack, y: mainRef.current?.scrollTop || 0 }
    const s = salvo.current[k]
    setAnim('fade'); setCurTab(k)
    setStack(s?.stack || []); rolagem.current = s?.y || 0; setNav(s?.nav || { screen: k })
  }
  // Depois de salvar uma sessão nova: mostra a Agenda no dia marcado.
  const fimNova = () => {
    if (curTab !== 'agenda') salvo.current[curTab] = { nav: stack[stack.length - 1] || { screen: curTab }, stack: stack.slice(0, -1), y: 0 }
    setAnim(curTab === 'agenda' ? 'pop' : 'fade'); setCurTab('agenda'); setStack([]); setNav({ screen: 'agenda' })
  }

  const api = {
    feito: (text) => { navigator.vibrate?.(12); setFeito({ text, k: Date.now() }) },
    addPatient: async (p) => (await addDoc(collection(db, 'users', uid, 'patients'), { ...p, createdAt: serverTimestamp() })).id,
    updatePatient: (id, ch) => safe(updateDoc(pRef(id), ch)),
    deletePatient: (id) => {
      const b = writeBatch(db)
      sessions.filter((s) => s.pid === id && s.date > hoje).forEach((s) => b.delete(sRef(s.id)))
      b.delete(pRef(id))
      return safe(b.commit())
    },
    addSessions: (list, replaces) => {
      const b = writeBatch(db)
      list.forEach((s) => b.set(doc(collection(db, 'users', uid, 'sessions')), { ...s, paid: false, note: '', createdAt: serverTimestamp() }))
      if (replaces) b.delete(sRef(replaces))
      return safe(b.commit())
    },
    updateSession: (id, ch) => safe(updateDoc(sRef(id), ch)),
    deleteSession: (s) => {
      const { id, ...data } = s
      mostrarUndo('Sessão apagada', () => safe(setDoc(sRef(id), data)))
      return safe(deleteDoc(sRef(id)))
    },
    payMany: (ids, quem) => {
      const lote = (v) => { const b = writeBatch(db); ids.forEach((id) => b.update(sRef(id), { paid: v })); return safe(b.commit()) }
      navigator.vibrate?.(12)
      mostrarUndo(`${quem}: pago`, () => lote(false), true)
      return lote(true)
    },
  }

  const sc = nav.screen
  const cur = sessions.find((s) => s.id === nav.sid)
  const dDay = parse(day)
  const titles = {
    agenda: [ymNome(ym(day)), day === hoje ? 'Hoje' : `${WDL[dDay.getDay()]}, ${dDay.getDate()}`],
    nova: ['', nav.replaces ? 'Remarcar sessão' : 'Nova sessão'],
    detalhe: [cur ? `${longo(cur.date)} · ${cur.time}` : '', cur ? pName(cur.pid) : 'Sessão'],
    pacientes: ['', 'Pacientes'],
    pacienteForm: ['', nav.pid ? 'Editar paciente' : 'Novo paciente'],
    ficha: ['', pat[nav.pid]?.name || 'Paciente'],
    pagamentos: ['', 'Pagamentos'],
  }
  const [sub, title] = titles[sc] || ['', '']
  const showBack = ['nova', 'detalhe', 'pacienteForm', 'ficha'].includes(sc)
  const activeTab = curTab
  const prev = stack[stack.length - 1]
  const backLabel = prev ? ({ agenda: 'Agenda', pacientes: 'Pacientes', pagamentos: 'Pagamentos', detalhe: 'Sessão', nova: 'Voltar', pacienteForm: 'Voltar', ficha: primeiro(pat[prev.pid]?.name) || 'Paciente' }[prev.screen] || 'Voltar') : 'Voltar'
  const pageKey = `${sc}-${nav.sid || ''}-${nav.pid || ''}-${nav.k || ''}`

  // Arrastar da borda esquerda para a direita = voltar (como no iPhone).
  const onTouchStart = (e) => { const t = e.touches[0]; touch.current = t.clientX < 28 ? { x: t.clientX, y: t.clientY } : null }
  const onTouchEnd = (e) => {
    if (!touch.current || !showBack) return
    const t = e.changedTouches[0]
    if (t.clientX - touch.current.x > 70 && Math.abs(t.clientY - touch.current.y) < 60) back()
    touch.current = null
  }

  const tabs = [['agenda', 'Agenda', IcoAgenda], ['pacientes', 'Pacientes', IcoPacientes], ['pagamentos', 'Pagamentos', IcoPagamentos]]

  return (
    <>
      <div className="aurora" aria-hidden="true"><i /><i /><i /></div>
      <div className="scroller" ref={mainRef} onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 36)} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <header className={'navbar' + (scrolled ? ' scrolled' : '') + (estreia && !pronto ? ' oculta' : estreia ? ' estreia' : '')}>
          <div className="navbar-row">
            <div className="nav-left">
              {showBack && <button onClick={back} className="nav-btn back" aria-label={`Voltar para ${backLabel}`}><Voltar /><span>{backLabel}</span></button>}
            </div>
            <div className="navbar-title" aria-hidden="true">{title}</div>
            <div className="nav-right">
              {sc === 'agenda' && <button onClick={() => go('nova', { day: day < hoje ? hoje : day, k: Date.now() })} className="nav-btn" aria-label="Nova sessão"><Mais size={26} /></button>}
              {sc === 'pacientes' && <button onClick={() => go('pacienteForm', {})} className="nav-btn" aria-label="Novo paciente"><Mais size={26} /></button>}
            </div>
          </div>
        </header>

        {erro && <div role="alert" className="toast"><span style={{ flex: 1 }}>{erro}</span><button onClick={() => setErro('')}>OK</button></div>}
        {semRede && !erro && <div role="status" className="offline"><Svg size={16} sw={2.2}><path d="M2 8.5a15 15 0 0120 0M5.5 12a10 10 0 0113 0M9 15.5a5 5 0 016 0M3 3l18 18" /></Svg><span>Sem internet. Você está vendo o que ficou guardado neste aparelho. O que mudar será enviado quando a conexão voltar.</span></div>}

        <div key={pageKey} className={estreia ? `page${pronto ? ' estreia' : ' oculta'}` : `page anim-${anim}`}>
          <div className="large-title">
            {sub && sc === 'agenda' && <div className="eyebrow">{sub}</div>}
            {sc === 'ficha' && pat[nav.pid] && <Avatar nome={title} cor={cores[nav.pid]} grande />}
            <h1>{title}</h1>
            {sub && sc !== 'agenda' && <div className="sub">{sub}</div>}
          </div>
          {!(loaded.p && loaded.s) ? <Esqueleto sc={sc} /> : <>
          {sc === 'agenda' && <Agenda {...{ day, setDay, hoje, sessions, pName, cores, go }} />}
          {sc === 'nova' && <Nova key={nav.k || 'n'} {...{ nav, hoje, sessions, patients, api, go, back, setDay, fimNova }} />}
          {sc === 'detalhe' && <Detalhe key={nav.sid} {...{ cur, pat, hoje, api, go, back }} />}
          {sc === 'pacientes' && <Pacientes {...{ patients, sessions, hoje, go, cores }} />}
          {sc === 'pacienteForm' && <PacienteForm {...{ nav, pat, api, setNav, back, sessions, hoje, setStack, setAnim }} />}
          {sc === 'ficha' && <Ficha {...{ p: pat[nav.pid], sessions, hoje, go }} />}
          {sc === 'pagamentos' && <Pagamentos {...{ payMonth, setPayMonth, sessions, pat, pName, cores, hoje, api }} />}
          </>}
        </div>
      </div>

      <nav className={'tabbar macio' + (estreia ? ' estreia' : '') + (pronto ? ' pronto' : '')} aria-label="Seções">
        {tabs.map(([k, l, Ico]) => {
          const on = activeTab === k
          return <button key={k} className="tab" onClick={() => tab(k)} aria-current={on ? 'page' : undefined}><Ico on={on} />{l}</button>
        })}
      </nav>
      <Desfazer undo={undo} onClose={fecharUndo} />
      <Feito feito={feito} onClose={fecharFeito} />
    </>
  )
}

// ---------- agenda ----------
function Agenda({ day, setDay, hoje, sessions, pName, cores, go }) {
  const ws = monday(day)
  const week = Array.from({ length: 7 }, (_, i) => addDays(ws, i))
  const doDia = sessions.filter((s) => s.date === day)
  const times = [...new Set([...HORAS, ...doDia.map((s) => s.time)])].sort()
  const [weekAnim, setWeekAnim] = useState('')
  const moveWeek = (n) => { setWeekAnim(n > 0 ? 'slide-next' : 'slide-prev'); setDay(addDays(day, 7 * n)) }
  const swipe = useRef(null)

  // relógio: atualiza a cada 30 segundos
  const [agora, setAgora] = useState(() => new Date())
  useEffect(() => { const t = setInterval(() => setAgora(new Date()), 30000); return () => clearInterval(t) }, [])
  const isHoje = day === hoje
  const nowMin = agora.getHours() * 60 + agora.getMinutes()
  const nowTxt = `${pad(agora.getHours())}:${pad(agora.getMinutes())}`
  const doDiaAtivas = doDia.filter(ativa)
  const emAndamento = isHoje ? doDiaAtivas.find((s) => toMin(s.time) <= nowMin && nowMin < toMin(s.time) + DURACAO) : null
  const proxima = isHoje ? doDiaAtivas.find((s) => toMin(s.time) > nowMin) : null
  const restantes = isHoje ? doDiaAtivas.filter((s) => toMin(s.time) + DURACAO > nowMin).length : 0
  // onde desenhar a linha "agora": no horário em andamento, ou antes do próximo horário
  const atual = isHoje ? times.find((t) => toMin(t) <= nowMin && nowMin < toMin(t) + DURACAO) : null
  const antesDe = isHoje && !atual ? times.find((t) => toMin(t) > nowMin) : null
  const Agora = () => <div className="now-line" aria-label={`Agora, ${nowTxt}`}><span>{nowTxt}</span><i /></div>

  // Um período do dia: sessões viram blocos na cor do paciente; horários livres seguidos ficam juntos, em botões pequenos.
  const periodo = (lista) => {
    const out = []
    let livres = []
    const fechar = () => { if (livres.length) out.push(<div key={'livres-' + livres[0].key} className="livres">{livres}</div>); livres = [] }
    lista.forEach((t) => {
      const list = doDia.filter((s) => s.time === t)
      const passou = isHoje && toMin(t) + DURACAO <= nowMin
      if (t === antesDe || t === atual) { fechar(); out.push(<Agora key={'agora-' + t} />) }
      if (list.length) fechar()
      list.forEach((s) => out.push(
        <button key={s.id} onClick={() => go('detalhe', { sid: s.id })} className={`bloco cor-${cores[s.pid] ?? 0}` + (s.status === 'desmarcou' ? ' cancel' : passou ? ' past' : '') + (t === atual ? ' current' : '')}>
          <span className="slot-time">{s.time}</span>
          <span className="row-main">
            <span className="bloco-nome">{pName(s.pid)}</span>
            {s.status !== 'desmarcou' && <span className="bloco-sub">{s.status === 'faltou' ? 'Faltou' : `${s.mode} · ${s.note ? 'com anotação' : 'sem anotação'}`}</span>}
          </span>
          <Badge s={s} hoje={hoje} />
        </button>
      ))
      if (list.every((s) => s.status === 'desmarcou')) {
        livres.push(<button key={t} onClick={() => go('nova', { day, time: t, k: Date.now() })} className={'livre' + (passou ? ' past' : '')} aria-label={`Livre: marcar sessão às ${t}`}><Mais size={15} />{t}</button>)
      }
    })
    fechar()
    return <div className="blocos">{out}</div>
  }
  const manha = times.filter((t) => toMin(t) < 13 * 60)
  const tarde = times.filter((t) => toMin(t) >= 13 * 60)

  const pct = emAndamento ? Math.min(100, Math.max(0, ((nowMin - toMin(emAndamento.time)) / DURACAO) * 100)) : 0

  return (
    <>
      <div
        className="week"
        onTouchStart={(e) => { swipe.current = e.touches[0].clientX }}
        onTouchEnd={(e) => { if (swipe.current == null) return; const dx = e.changedTouches[0].clientX - swipe.current; if (Math.abs(dx) > 50) moveWeek(dx < 0 ? 1 : -1); swipe.current = null }}
      >
        <div className="week-head">
          <strong>{curto(week[0])} – {curto(week[6])}</strong>
          <div style={{ display: 'flex', alignItems: 'center' }}>
            {monday(hoje) !== ws && <button onClick={() => { setWeekAnim(ws > hoje ? 'slide-prev' : 'slide-next'); setDay(hoje) }} className="btn tinted small" style={{ marginRight: 4 }}>Hoje</button>}
            <button onClick={() => moveWeek(-1)} aria-label="Semana anterior" className="nav-btn"><Seta /></button>
            <button onClick={() => moveWeek(1)} aria-label="Próxima semana" className="nav-btn"><Seta dir="r" /></button>
          </div>
        </div>
        <div className={'week-days ' + weekAnim} key={ws}>
          {week.map((d) => {
            const c = sessions.filter((s) => s.date === d && ativa(s)).length
            return (
              <button key={d} onClick={() => setDay(d)} aria-pressed={d === day} aria-label={`${longo(d)}, ${c} ${c === 1 ? 'sessão' : 'sessões'}`} className={'wday' + (d === hoje ? ' today' : '')}>
                <small>{wd(d)}</small><b>{parse(d).getDate()}</b><i className={c ? 'on' : ''} style={{ width: 5 + Math.max(0, Math.min(c, 8) - 1) * 3 }} />
              </button>
            )
          })}
        </div>
      </div>

      {isHoje && (
        <div className={'hero' + (emAndamento || proxima ? '' : ' calmo')}>
          {!emAndamento && !proxima && <Freud />}
          {emAndamento ? (
            <>
              <span className="kicker">Em atendimento agora</span>
              <span className="who"><Avatar nome={pName(emAndamento.pid)} cor={cores[emAndamento.pid]} />{pName(emAndamento.pid)}</span>
              <div className="progress" role="progressbar" aria-label="Tempo da sessão" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}><div style={{ width: pct + '%' }} /></div>
              <div className="progress-legend"><span>{emAndamento.time}</span><span>faltam {toMin(emAndamento.time) + DURACAO - nowMin} min</span><span>{fromMin(toMin(emAndamento.time) + DURACAO)}</span></div>
              {proxima && <span className="meta">Depois: {primeiro(pName(proxima.pid))} às {proxima.time}</span>}
              <button onClick={() => go('detalhe', { sid: emAndamento.id })} className="btn tinted small">Abrir anotação</button>
            </>
          ) : proxima ? (
            <>
              <span className="kicker">Próxima sessão · {faltam(toMin(proxima.time) - nowMin)}</span>
              <span className="who"><Avatar nome={pName(proxima.pid)} cor={cores[proxima.pid]} />{pName(proxima.pid)}</span>
              <span className="meta">{proxima.time} · {proxima.mode} · {restantes} {restantes === 1 ? 'sessão' : 'sessões'} ainda hoje</span>
              <button onClick={() => go('detalhe', { sid: proxima.id })} className="btn tinted small">Ver sessão</button>
            </>
          ) : (
            <>
              <span className="kicker">Hoje</span>
              <span className="who" style={{ fontSize: 22 }}>{doDiaAtivas.length ? 'Sem mais sessões hoje' : 'Nenhuma sessão marcada hoje'}</span>
              {doDiaAtivas.length > 0 && <span className="meta">{doDiaAtivas.length} {doDiaAtivas.length === 1 ? 'sessão' : 'sessões'} no dia · {doDiaAtivas.filter((s) => !s.note && !s.status).length} sem anotação</span>}
            </>
          )}
        </div>
      )}

      <div key={day} className="anim-fade" style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
        {!isHoje && doDia.length === 0 && <div className="vazio"><Freud /><span><b>Dia livre</b>Toque num horário para marcar uma sessão.</span></div>}
        <Section head="Manhã">{periodo(manha)}</Section>
        <Section head="Tarde">{periodo(tarde)}{isHoje && !atual && !antesDe && <Agora />}</Section>
      </div>
    </>
  )
}

// ---------- calendário de mês ----------
function Calendario({ month, setMonth, selected, onPick, hoje, sessions }) {
  const [y, m] = month.split('-').map(Number)
  const first = new Date(y, m - 1, 1)
  const lead = (first.getDay() + 6) % 7
  const n = new Date(y, m, 0).getDate()
  const cells = [...Array(lead).fill(null), ...Array.from({ length: n }, (_, i) => key(new Date(y, m - 1, i + 1)))]
  const busy = new Set(sessions.map((s) => s.date))
  const [dir, setDir] = useState('')
  const mudar = (k) => { setDir(k > 0 ? 'slide-next' : 'slide-prev'); setMonth(ymAdd(month, k)) }
  return (
    <div className="cal">
      <div className="cal-head">
        <strong>{ymNome(month)}</strong>
        <div style={{ display: 'flex' }}>
          <button onClick={() => mudar(-1)} aria-label="Mês anterior" className="nav-btn"><Seta /></button>
          <button onClick={() => mudar(1)} aria-label="Próximo mês" className="nav-btn"><Seta dir="r" /></button>
        </div>
      </div>
      <div className="cal-grid">
        {['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'].map((d) => <span key={d} className="cal-wd">{d}</span>)}
      </div>
      <div className={'cal-grid ' + dir} key={month}>
        {cells.map((d, i) => {
          if (!d) return <span key={'b' + i} />
          const on = selected.includes(d)
          return (
            <button key={d} onClick={() => onPick(d)} aria-pressed={on} aria-label={longo(d)} className={'cal-day' + (d < hoje ? ' past' : '') + (d === hoje ? ' today' : '')}>
              <b>{parse(d).getDate()}</b>
              {busy.has(d) && !on && <i aria-hidden="true" />}
            </button>
          )
        })}
      </div>
    </div>
  )
}

// ---------- nova sessão / remarcar ----------
function Nova({ nav, hoje, sessions, patients, api, go, back, setDay, fimNova }) {
  const orig = nav.replaces ? sessions.find((s) => s.id === nav.replaces) : null
  const d0 = nav.day || orig?.date || hoje
  const [pid, setPid] = useState(nav.pid || orig?.pid || null)
  const [rep, setRep] = useState('none')
  const [days, setDays] = useState([d0])
  const [time, setTime] = useState(nav.time || null)
  const [mode, setMode] = useState(orig?.mode || 'Presencial')
  const [month, setMonth] = useState(ym(d0))
  const [saving, setSaving] = useState(false)

  useEffect(() => { if (nav.newPid) setPid(nav.newPid) }, [nav.newPid])

  const pick = (d) => {
    if (rep === 'custom') setDays((ds) => (ds.includes(d) ? (ds.length > 1 ? ds.filter((x) => x !== d) : ds) : [...ds, d].sort()))
    else setDays([d])
  }
  let finalDays = [...days].sort()
  if (rep === 'weekly' || rep === 'biweekly') {
    const step = rep === 'weekly' ? 7 : 14
    const limit = ymAdd(ym(finalDays[0]), 2) // até o fim do mês seguinte
    for (let k = addDays(finalDays[0], step); ym(k) < limit; k = addDays(k, step)) finalDays.push(k)
  }
  const ocupados = new Set(sessions.filter((s) => days.includes(s.date) && s.id !== nav.replaces && ativa(s)).map((s) => s.time))
  const ok = pid && time && !saving
  const p = patients.find((x) => x.id === pid)

  async function salvar() {
    if (!ok) return
    setSaving(true)
    await api.addSessions(finalDays.map((d) => ({ pid, date: d, time, mode, price: Number(p?.price) || 0 })), nav.replaces)
    api.feito(nav.replaces ? 'Sessão remarcada' : finalDays.length > 1 ? `${finalDays.length} sessões marcadas` : 'Sessão marcada')
    setDay(finalDays[0])
    fimNova()
  }

  return (
    <>
      <Section head="Paciente" foot={patients.length === 0 ? 'Nenhum paciente cadastrado ainda. Toque em "Novo" para cadastrar o primeiro.' : null}>
        <div className="chips">
          {patients.map((x) => <button key={x.id} onClick={() => setPid(x.id)} aria-pressed={pid === x.id} className="chip">{primeiro(x.name)}{patients.some((y) => y !== x && primeiro(y.name) === primeiro(x.name)) ? ' ' + (x.name.split(' ')[1] || '')[0] + '.' : ''}</button>)}
          <button onClick={() => go('pacienteForm', { fromNova: true })} className="chip add">+ Novo</button>
        </div>
      </Section>
      {!nav.replaces && (
        <Section head="Repetição">
          <Seg label="Repetição" value={rep} onChange={(k) => { setRep(k); setDays([days[0]]) }} options={[['none', 'Uma vez'], ['weekly', 'Semanal'], ['biweekly', 'Quinzenal'], ['custom', 'Vários dias']]} />
        </Section>
      )}
      <Section head={rep === 'custom' ? 'Dias (toque em quantos quiser)' : 'Dia'}>
        <Calendario {...{ month, setMonth, selected: days, onPick: pick, hoje, sessions }} />
      </Section>
      <Section head="Horário">
        <div className="times">
          {HORAS.map((h) => <button key={h} disabled={ocupados.has(h)} onClick={() => setTime(h)} aria-pressed={time === h} className="chip">{h}</button>)}
        </div>
        <div className="group" style={{ marginTop: 6 }}>
          <label className="row" style={{ justifyContent: 'space-between' }}>
            <span className="row-title">Outro horário</span>
            <input type="time" className="time-input" value={time && !HORAS.includes(time) ? time : ''} onChange={(e) => e.target.value && setTime(e.target.value)} />
          </label>
        </div>
      </Section>
      <Section head="Modalidade">
        <Seg big label="Modalidade" value={mode} onChange={setMode} options={[['Presencial', 'Presencial'], ['Online', 'Online']]} />
      </Section>
      <Section foot={<>
        {pid && time ? `${primeiro(p?.name)}, ${time}, ${finalDays.length === 1 ? 'no dia' : `${finalDays.length} sessões, nos dias`} ${finalDays.map(curto).join(', ')}.` : 'Escolha o paciente e o horário.'}
        {(rep === 'weekly' || rep === 'biweekly') && ' A repetição vai até o fim do mês seguinte; depois é só marcar de novo.'}
      </>}>
        <button onClick={salvar} disabled={!ok} className="btn primary">{saving ? 'Salvando…' : nav.replaces ? 'Salvar nova data' : 'Salvar sessão'}</button>
        {nav.replaces && <button onClick={back} className="btn plain">Desistir</button>}
      </Section>
    </>
  )
}

// ---------- detalhe da sessão ----------
function Detalhe({ cur, pat, hoje, api, go, back }) {
  const [note, setNote] = useState(cur?.note || '')
  const [saved, setSaved] = useState(true)
  const [festa, setFesta] = useState(0)
  useEffect(() => {
    if (saved || !cur) return
    const t = setTimeout(() => { api.updateSession(cur.id, { note }); setSaved(true) }, 700)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note, saved])
  if (!cur) return <p className="msg">Esta sessão não existe mais.</p>
  const p = pat[cur.pid]
  return (
    <>
      <div className="group">
        <div className="row"><span className="row-main row-title">Valor</span><span className="row-value num">{brl(cur.price ?? p?.price)}</span></div>
        <div className="row"><span className="row-main row-title">Modalidade</span><span className="row-value">{cur.mode}</span></div>
        {p && <button className="row" onClick={() => go('ficha', { pid: p.id })}><span className="row-main row-title" style={{ color: 'var(--accent)' }}>Ver ficha do paciente</span><Chev /></button>}
      </div>
      <Section head="Presença" foot={cur.status === 'desmarcou' ? 'Sessão desmarcada não é cobrada e o horário fica livre para encaixar outra pessoa. Se for remarcar, use "Remarcar" abaixo.' : null}>
        <Seg big label="Presença" value={cur.status || null} onChange={(v) => api.updateSession(cur.id, v === 'faltou' ? { status: v, charge: cur.charge ?? false } : { status: v, charge: null })} options={[[null, 'Veio'], ['faltou', 'Faltou'], ['desmarcou', 'Desmarcou']]} />
      </Section>
      {cur.status === 'faltou' && (
        <Section head="Cobrar esta falta?">
          <Seg big label="Cobrar esta falta?" value={!!cur.charge} onChange={(v) => api.updateSession(cur.id, { charge: v })} options={[[false, 'Não cobrar'], [true, 'Cobrar']]} />
        </Section>
      )}
      {cobravel(cur) && (
        <Section head="Pagamento">
          <Seg big label="Pagamento" value={!!cur.paid} onChange={(v) => { if (v && !cur.paid) { setFesta(Date.now()); navigator.vibrate?.(12) } api.updateSession(cur.id, { paid: v }) }} options={[[false, 'Pendente'], [true, 'Pago']]} />
          {festa > 0 && cur.paid && <div key={festa} className="pago-ok" role="status"><CheckAnim size={20} /> Pagamento registrado</div>}
        </Section>
      )}
      <Section head="Como foi a sessão" right={<span aria-live="polite" style={{ color: saved ? 'var(--text2)' : 'var(--accent)' }}>{saved ? 'Salvo' : 'Salvando…'}</span>}>
        <div className="group">
          <textarea className="note" aria-label="Como foi a sessão" value={note} onChange={(e) => { setNote(e.target.value); setSaved(false) }} onBlur={() => { if (!saved) { api.updateSession(cur.id, { note }); setSaved(true) } }} placeholder="Escreva aqui suas anotações…" />
        </div>
      </Section>
      <div className="group">
        <button className="row action" onClick={() => go('nova', { replaces: cur.id, pid: cur.pid, day: cur.date >= hoje ? cur.date : hoje, k: Date.now() })}>Remarcar</button>
        <button className="row danger" onClick={() => { api.deleteSession({ ...cur, note }); back() }}>Apagar sessão</button>
      </div>
    </>
  )
}

// ---------- pacientes ----------
function Pacientes({ patients, sessions, hoje, go, cores }) {
  const [q, setQ] = useState('')
  const list = patients.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <>
      {patients.length > 5 && <label className="search"><Lupa /><input aria-label="Buscar paciente" placeholder="Buscar" value={q} onChange={(e) => setQ(e.target.value)} /></label>}
      {patients.length === 0 ? (
        <div className="empty">
          <Freud />
          Nenhum paciente ainda. Cadastre o primeiro para começar a marcar sessões.
          <button onClick={() => go('pacienteForm', {})} className="btn tinted">Cadastrar paciente</button>
        </div>
      ) : (
        <div className="group">
          {list.map((p) => {
            const prox = sessions.find((s) => s.pid === p.id && s.date >= hoje)
            return (
              <button key={p.id} onClick={() => go('ficha', { pid: p.id })} className="row inset">
                <Avatar nome={p.name} cor={cores[p.id]} />
                <span className="row-main">
                  <span className="row-title">{p.name}</span>
                  <span className="row-sub">{p.freq}{prox ? ` · próxima: ${curto(prox.date)}, ${prox.time}` : ''}</span>
                </span>
                <Chev />
              </button>
            )
          })}
          <button onClick={() => go('pacienteForm', {})} className="row inset" style={{ color: 'var(--accent)' }}>
            <span className="avatar" style={{ background: 'transparent' }}><Mais /></span>
            <span className="row-title">Novo paciente</span>
          </button>
        </div>
      )}
    </>
  )
}

function PacienteForm({ nav, pat, api, setNav, back, sessions, hoje, setStack, setAnim }) {
  const old = nav.pid ? pat[nav.pid] : null
  const [name, setName] = useState(old?.name || '')
  const [phone, setPhone] = useState(old?.phone || '')
  const [price, setPrice] = useState(old ? String(old.price) : '')
  const [freq, setFreq] = useState(old?.freq || 'toda semana')
  const [saving, setSaving] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const ok = name.trim().length > 1 && !saving
  async function salvar() {
    if (!ok) return
    setSaving(true)
    const data = { name: name.trim(), phone: phone.trim(), price: Number(String(price).replace(',', '.')) || 0, freq }
    if (old) { await api.updatePatient(old.id, data); api.feito('Paciente salvo'); back(); return }
    const id = await api.addPatient(data).catch(() => null)
    if (!id) { setSaving(false); return }
    api.feito('Paciente cadastrado')
    setAnim('pop')
    if (nav.fromNova) {
      // volta para "Nova sessão" já com o paciente escolhido
      setStack((s) => { const n = [...s]; const prev = n.pop(); setNav({ ...prev, newPid: id }); return n })
    } else {
      setNav({ screen: 'ficha', pid: id })
    }
  }
  const futuras = old ? sessions.filter((s) => s.pid === old.id && s.date > hoje).length : 0
  return (
    <>
      <div className="group">
        <label className="field"><span>Nome do paciente</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Ana Costa" autoComplete="off" autoCapitalize="words" /></label>
        <label className="field"><span>Telefone</span><input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(11) 99999-9999" /></label>
        <label className="field"><span>Valor da sessão (R$)</span><input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="200" /></label>
      </div>
      <Section head="Frequência">
        <div className="group" role="radiogroup" aria-label="Frequência">
          {['toda semana', 'a cada 15 dias', '3 vezes por mês', 'sem frequência fixa'].map((f) => (
            <button key={f} role="radio" aria-checked={freq === f} onClick={() => setFreq(f)} className="row">
              <span className="row-title">{f[0].toUpperCase() + f.slice(1)}</span>{freq === f && <Certo />}
            </button>
          ))}
        </div>
      </Section>
      <button onClick={salvar} disabled={!ok} className="btn primary">{saving ? 'Salvando…' : 'Salvar paciente'}</button>
      {old && <div className="group"><button onClick={() => setConfirm(true)} className="row danger">Excluir paciente</button></div>}
      {old && confirm && (
        <Sheet
          title={`Excluir ${old.name}?`}
          text={`${futuras ? `As ${futuras} sessões futuras dela(e) saem da agenda. ` : ''}As sessões passadas continuam no histórico de pagamentos.`}
          action="Excluir paciente"
          onConfirm={async () => { await api.deletePatient(old.id); setAnim('fade'); setStack([]); setNav({ screen: 'pacientes' }) }}
          onClose={() => setConfirm(false)}
        />
      )}
    </>
  )
}

function Ficha({ p, sessions, hoje, go }) {
  if (!p) return <p className="msg">Paciente não encontrado.</p>
  const hist = sessions.filter((s) => s.pid === p.id).slice().reverse()
  const devendo = hist.filter((s) => cobravel(s) && !s.paid && s.date <= hoje)
  return (
    <>
      <div className="group">
        {p.phone
          ? <a className="row" href={`tel:${p.phone.replace(/[^\d+]/g, '')}`}><span className="row-main row-title">Telefone</span><span className="row-value" style={{ color: 'var(--accent)' }}>{p.phone}</span></a>
          : <div className="row"><span className="row-main row-title">Telefone</span><span className="row-value">Sem telefone</span></div>}
        <div className="row"><span className="row-main row-title">Valor por sessão</span><span className="row-value num">{brl(p.price)}</span></div>
        <div className="row"><span className="row-main row-title">Frequência</span><span className="row-value">{p.freq}</span></div>
        {devendo.length > 0 && <div className="row"><span className="row-main row-title">Pendente</span><span className="row-value num" style={{ color: 'var(--warn-fg)', fontWeight: 600 }}>{devendo.length} {devendo.length > 1 ? 'sessões' : 'sessão'} · {brl(devendo.length * (p.price || 0))}</span></div>}
      </div>
      <div className="btn-row">
        <button onClick={() => go('nova', { pid: p.id, day: hoje, k: Date.now() })} className="btn primary">Marcar sessão</button>
        <button onClick={() => go('pacienteForm', { pid: p.id })} className="btn tinted">Editar</button>
      </div>
      <Section head="Sessões">
        {hist.length === 0 ? <div className="group"><div className="row"><span className="row-sub">Nenhuma sessão marcada ainda.</span></div></div> : (
          <div className="group">
            {hist.map((s) => (
              <button key={s.id} onClick={() => go('detalhe', { sid: s.id })} className="row" style={{ alignItems: 'flex-start' }}>
                <span className="row-main">
                  <span className="row-title num" style={{ fontWeight: 600 }}>{wd(s.date)}, {curto(s.date)} · {s.time}</span>
                  <span className="row-sub" style={{ whiteSpace: 'pre-line', overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', lineHeight: 1.4 }}>{s.note || (s.date > hoje ? 'Sessão futura' : 'Sem anotação')}</span>
                </span>
                <Badge s={s} hoje={hoje} />
              </button>
            ))}
          </div>
        )}
      </Section>
    </>
  )
}

// ---------- pagamentos ----------
function Pagamentos({ payMonth, setPayMonth, sessions, pat, pName, cores, hoje, api }) {
  const doMes = sessions.filter((s) => ym(s.date) === payMonth)
  const passadas = doMes.filter((s) => s.date <= hoje)
  const feitas = passadas.filter(cobravel)
  const futuras = doMes.filter((s) => s.date > hoje && ativa(s))
  const nFaltas = passadas.filter((s) => s.status === 'faltou').length
  const nDesm = doMes.filter((s) => s.status === 'desmarcou').length
  const price = (s) => Number(s.price ?? pat[s.pid]?.price) || 0
  let rec = 0, pen = 0
  const porP = {}
  feitas.forEach((s) => { if (s.paid) rec += price(s); else { pen += price(s); (porP[s.pid] = porP[s.pid] || []).push(s) } })
  const prev = futuras.reduce((t, s) => t + price(s), 0)
  const [dir, setDir] = useState('')
  const mudar = (k) => { setDir(k > 0 ? 'slide-next' : 'slide-prev'); setPayMonth(ymAdd(payMonth, k)) }
  // Quem acabou de pagar fica um instante na lista com um check, e some deslizando.
  const [pagos, setPagos] = useState({})
  const [pulso, setPulso] = useState(0)
  const marcarPago = (pid, l) => {
    const total = l.reduce((t, s) => t + price(s), 0)
    setPagos((x) => ({ ...x, [pid]: { l, total } }))
    setPulso(Date.now())
    setTimeout(() => setPagos((x) => { const n = { ...x }; delete n[pid]; return n }), 1300)
    api.payMany(l.map((s) => s.id), primeiro(pName(pid)))
  }
  const quem = [...new Set([...Object.keys(porP), ...Object.keys(pagos)])].sort((a, b) => pName(a).localeCompare(pName(b), 'pt-BR'))
  return (
    <>
      <div className="week-head">
        <strong style={{ fontSize: 17 }}>{ymNome(payMonth)}</strong>
        <div style={{ display: 'flex' }}>
          <button onClick={() => mudar(-1)} aria-label="Mês anterior" className="nav-btn"><Seta /></button>
          <button onClick={() => mudar(1)} aria-label="Próximo mês" className="nav-btn"><Seta dir="r" /></button>
        </div>
      </div>
      <div key={payMonth} className={dir} style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
        <Section foot={<>
          {feitas.length} {feitas.length === 1 ? 'sessão cobrada' : 'sessões cobradas'} até hoje{futuras.length ? ` e ${futuras.length} ainda agendadas (previsão de mais ${brl(prev)}).` : '.'}{nFaltas || nDesm ? ` No mês: ${nFaltas} ${nFaltas === 1 ? 'falta' : 'faltas'} e ${nDesm} ${nDesm === 1 ? 'desmarcação' : 'desmarcações'}.` : ''}
        </>}>
          <div key={pulso} className={'caixa' + (pulso ? ' pulso' : '')}>
            <div className="caixa-nums">
              <span><small>Recebido</small><b><Contador value={rec} fmt={brl} /></b></span>
              <span><small>A receber</small><b><Contador value={pen} fmt={brl} /></b></span>
            </div>
            <div className="caixa-barra" aria-hidden="true"><i style={{ width: `${rec + pen ? (rec / (rec + pen)) * 100 : 0}%` }} /></div>
          </div>
        </Section>
        <Section head="Quem está devendo">
          <div className="group">
            {quem.map((pid) => {
              const pago = pagos[pid] && !porP[pid]
              const l = porP[pid] || pagos[pid].l
              return (
                <div key={pid} className={'row' + (pago ? ' saindo' : '')}>
                  <Avatar nome={pName(pid)} cor={cores[pid]} />
                  <span className="row-main">
                    <span className="row-title" style={{ fontWeight: 600 }}>{pName(pid)}</span>
                    <span className="row-sub">{l.length} {l.length > 1 ? 'sessões' : 'sessão'} ({l.map((s) => curto(s.date)).join(', ')}) · {brl(l.reduce((t, s) => t + price(s), 0))}</span>
                  </span>
                  {pago
                    ? <span className="pago-ok"><CheckAnim size={22} /> Pago</span>
                    : <button onClick={() => marcarPago(pid, l)} className="btn tinted small">Marcar pago</button>}
                </div>
              )
            })}
            {quem.length === 0 && <div className="row"><span className="row-title" style={{ color: feitas.length ? 'var(--ok-fg)' : 'var(--text2)', fontSize: 15 }}>{feitas.length ? 'Tudo em dia neste mês.' : 'Nenhuma sessão realizada neste mês ainda.'}</span></div>}
          </div>
        </Section>
      </div>
      <Section head="Conta">
        <div className="group"><button onClick={() => signOut(auth)} className="row action">Sair da conta</button></div>
      </Section>
    </>
  )
}
