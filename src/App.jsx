import { useEffect, useMemo, useRef, useState } from 'react'
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail } from 'firebase/auth'
import { collection, onSnapshot, addDoc, updateDoc, deleteDoc, doc, writeBatch, serverTimestamp } from 'firebase/firestore'
import { auth, db, configured } from './firebase.js'

// ---------- cores e estilos ----------
const ROXO = '#7C5CBF'
const CLARO = '#EFEAF8'
const ESCURO = '#4A3A75'
const CINZA = '#6E6485'
const BORDA = '#E6DEF4'

const card = { background: '#fff', border: `1px solid ${BORDA}`, borderRadius: 16 }
const label = { fontSize: 14, fontWeight: 600 }
const input = { height: 48, border: '1px solid #D9D0EC', borderRadius: 12, padding: '0 14px', fontSize: 16, background: '#fff', width: '100%' }
const btnMain = (on = true) => ({ height: 52, border: 0, borderRadius: 14, background: on ? ROXO : '#BDB3D1', color: '#fff', fontSize: 16, fontWeight: 600, width: '100%' })
const pill = (on) => ({ minHeight: 44, border: 0, borderRadius: 99, padding: '0 16px', fontSize: 14, background: on ? ROXO : CLARO, color: on ? '#fff' : ESCURO })
const iconBtn = { width: 44, height: 44, borderRadius: 12, background: '#fff', border: `1px solid ${BORDA}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }
const col = (gap = 14) => ({ display: 'flex', flexDirection: 'column', gap })

// ---------- datas ----------
const WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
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

// ---------- ícones ----------
const Seta = ({ dir = 'l' }) => (
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={ESCURO} strokeWidth="2.2" strokeLinecap="round">
    <path d={dir === 'l' ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'} />
  </svg>
)
const Mais = () => (
  <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
)

// Presença: sem status = compareceu. 'faltou' só é cobrada se charge = true. 'desmarcou' nunca é cobrada.
const cobravel = (s) => !s.status || (s.status === 'faltou' && s.charge === true)
const ativa = (s) => s.status !== 'desmarcou'
function payInfo(s, hoje) {
  if (s.status === 'desmarcou') return { t: 'Desmarcou', bg: '#EEECF1', fg: '#5B5468' }
  if (s.status === 'faltou' && !s.charge) return { t: 'Faltou', bg: '#F6E3E3', fg: '#8E2A2A' }
  if (s.paid) return { t: s.status === 'faltou' ? 'Falta paga' : 'Pago', bg: '#E3F1E5', fg: '#2F6B3A' }
  if (s.status === 'faltou') return { t: 'Falta a pagar', bg: '#FCEBD9', fg: '#9A4A06' }
  if (s.date <= hoje) return { t: 'Pendente', bg: '#FCEBD9', fg: '#9A4A06' }
  return { t: 'Agendada', bg: CLARO, fg: ESCURO }
}
const Badge = ({ s, hoje }) => { const p = payInfo(s, hoje); return <span style={{ fontSize: 12, fontWeight: 600, padding: '5px 10px', borderRadius: 99, background: p.bg, color: p.fg, whiteSpace: 'nowrap' }}>{p.t}</span> }

// =====================================================
export default function App() {
  const [user, setUser] = useState(undefined)
  useEffect(() => (configured ? onAuthStateChanged(auth, setUser) : setUser(null)), [])
  if (!configured) return <Shell><Aviso texto="O app ainda não foi ligado ao Firebase. Falta colar a configuração no arquivo src/config.js." /></Shell>
  if (user === undefined) return <Shell><Aviso texto="Carregando…" /></Shell>
  if (!user) return <Shell><Login /></Shell>
  return <Shell><Main uid={user.uid} /></Shell>
}

function Shell({ children }) {
  return <div style={{ maxWidth: 520, margin: '0 auto', height: '100dvh', background: '#FAF8FD', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', boxShadow: '0 0 0 1px #E6DEF4' }}>{children}</div>
}
const Aviso = ({ texto }) => <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 32, textAlign: 'center', color: CINZA }}>{texto}</div>

// ---------- login ----------
function Login() {
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  async function entrar(e) {
    e.preventDefault(); setBusy(true); setMsg('')
    try { await signInWithEmailAndPassword(auth, email.trim(), senha) } catch { setMsg('E-mail ou senha incorretos. Confira e tente de novo.') }
    setBusy(false)
  }
  async function esqueci() {
    if (!email.trim()) { setMsg('Digite seu e-mail acima e toque de novo em "Esqueci minha senha".'); return }
    try { await sendPasswordResetEmail(auth, email.trim()); setMsg('Enviamos um e-mail com o link para criar uma senha nova.') } catch { setMsg('Não foi possível enviar o e-mail. Confira o endereço.') }
  }
  return (
    <form onSubmit={entrar} style={{ flex: 1, ...col(20), justifyContent: 'center', padding: '40px 32px' }}>
      <div style={{ fontFamily: 'Fraunces, serif', fontSize: 56, color: ROXO, lineHeight: 1 }}>Divã</div>
      <p style={{ margin: 0, fontSize: 17, color: '#5B5170', lineHeight: 1.5 }}>Sua agenda de consultório: sessões, anotações e pagamentos num só lugar.</p>
      <label style={{ ...col(6), ...label }}>E-mail<input style={input} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
      <label style={{ ...col(6), ...label }}>Senha<input style={input} type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} required /></label>
      {msg && <p role="status" style={{ margin: 0, fontSize: 14, color: ESCURO }}>{msg}</p>}
      <button type="submit" disabled={busy} style={btnMain(!busy)}>{busy ? 'Entrando…' : 'Entrar'}</button>
      <button type="button" onClick={esqueci} style={{ border: 0, background: 'transparent', color: '#5E3FA0', fontSize: 14, fontWeight: 600, minHeight: 44, textDecoration: 'underline' }}>Esqueci minha senha</button>
    </form>
  )
}

// ---------- app principal ----------
function Main({ uid }) {
  const [patients, setPatients] = useState([])
  const [sessions, setSessions] = useState([])
  const [nav, setNav] = useState({ screen: 'agenda' })
  const [stack, setStack] = useState([])
  const [day, setDay] = useState(todayKey())
  const [payMonth, setPayMonth] = useState(ym(todayKey()))
  const [erro, setErro] = useState('')
  const [loaded, setLoaded] = useState({ p: false, s: false })
  const mainRef = useRef(null)
  const hoje = todayKey()
  useEffect(() => { if (mainRef.current) mainRef.current.scrollTop = 0 }, [nav])

  useEffect(() => {
    const fail = () => setErro('Sem conexão com o servidor. O que você fizer fica guardado e é enviado quando a internet voltar.')
    const u1 = onSnapshot(collection(db, 'users', uid, 'patients'), (s) => { setPatients(s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))); setLoaded((l) => ({ ...l, p: true })) }, fail)
    const u2 = onSnapshot(collection(db, 'users', uid, 'sessions'), (s) => { setSessions(s.docs.map((d) => ({ id: d.id, ...d.data() })).sort(byTime)); setLoaded((l) => ({ ...l, s: true })) }, fail)
    return () => { u1(); u2() }
  }, [uid])

  const pat = useMemo(() => Object.fromEntries(patients.map((p) => [p.id, p])), [patients])
  const pName = (id) => pat[id]?.name || 'Paciente removido'
  const pRef = (id) => doc(db, 'users', uid, 'patients', id)
  const sRef = (id) => doc(db, 'users', uid, 'sessions', id)
  const safe = (p) => p.catch(() => setErro('Não foi possível salvar. Tente de novo.'))

  const go = (screen, extra = {}) => { setStack((s) => [...s, nav]); setNav({ screen, ...extra }) }
  const back = () => { setStack((s) => { const n = [...s]; const prev = n.pop() || { screen: 'agenda' }; setNav(prev); return n }) }
  const tab = (screen) => { setStack([]); setNav({ screen }) }

  const api = {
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
    deleteSession: (id) => safe(deleteDoc(sRef(id))),
    payMany: (ids) => { const b = writeBatch(db); ids.forEach((id) => b.update(sRef(id), { paid: true })); return safe(b.commit()) },
  }

  const sc = nav.screen
  const cur = sessions.find((s) => s.id === nav.sid)
  const titles = {
    agenda: [ymNome(ym(day)), day === hoje ? 'Hoje' : `${wd(day)}, ${curto(day)}`],
    nova: ['Agenda', nav.replaces ? 'Remarcar sessão' : 'Nova sessão'],
    detalhe: ['Sessão', cur ? pName(cur.pid).split(' ')[0] : ''],
    pacientes: ['Consultório', 'Pacientes'],
    pacienteForm: ['Pacientes', nav.pid ? 'Editar paciente' : 'Novo paciente'],
    ficha: ['Paciente', pat[nav.pid]?.name || ''],
    pagamentos: ['Consultório', 'Pagamentos'],
  }
  const [sub, title] = titles[sc] || ['', '']
  const showBack = ['nova', 'detalhe', 'pacienteForm', 'ficha'].includes(sc)
  const activeTab = { nova: 'agenda', detalhe: stack.some((s) => s.screen === 'ficha') ? 'pacientes' : 'agenda', pacienteForm: 'pacientes', ficha: 'pacientes' }[sc] || sc

  return (
    <>
      <header style={{ padding: 'calc(14px + env(safe-area-inset-top)) 20px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#fff', borderBottom: '1px solid #EEE8F7', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          {showBack && <button onClick={back} aria-label="Voltar" style={{ ...iconBtn, background: '#F3EFFA', border: 0 }}><Seta /></button>}
          <div style={{ ...col(0), minWidth: 0 }}>
            <span style={{ fontSize: 13, color: CINZA }}>{sub}</span>
            <span style={{ fontSize: 22, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{title}</span>
          </div>
        </div>
        <span style={{ fontFamily: 'Fraunces, serif', fontSize: 22, color: ROXO }}>Divã</span>
      </header>

      {erro && <div role="alert" style={{ background: '#FCEBD9', color: '#7A3A05', fontSize: 14, padding: '10px 20px', display: 'flex', gap: 10, alignItems: 'center' }}><span style={{ flex: 1 }}>{erro}</span><button onClick={() => setErro('')} style={{ border: 0, background: 'transparent', color: '#7A3A05', fontWeight: 700, minHeight: 36 }}>OK</button></div>}

      <main ref={mainRef} style={{ flex: 1, overflowY: 'auto', padding: '16px 20px 110px', ...col(14) }}>
        {!(loaded.p && loaded.s) && <p style={{ margin: 0, color: CINZA, fontSize: 14 }}>Carregando seus dados…</p>}
        {sc === 'agenda' && <Agenda {...{ day, setDay, hoje, sessions, pName, go }} />}
        {sc === 'nova' && <Nova key={nav.k || 'n'} {...{ nav, hoje, sessions, patients, api, go, back, setDay, tab }} />}
        {sc === 'detalhe' && <Detalhe key={nav.sid} {...{ cur, pat, hoje, api, go, back }} />}
        {sc === 'pacientes' && <Pacientes {...{ patients, sessions, hoje, go, uid }} />}
        {sc === 'pacienteForm' && <PacienteForm {...{ nav, pat, api, setNav, back, sessions, hoje, setStack }} />}
        {sc === 'ficha' && <Ficha {...{ p: pat[nav.pid], sessions, hoje, go }} />}
        {sc === 'pagamentos' && <Pagamentos {...{ payMonth, setPayMonth, sessions, pat, pName, hoje, api }} />}
      </main>

      {sc === 'agenda' && (
        <button onClick={() => go('nova', { day: day < hoje ? hoje : day, k: Date.now() })} aria-label="Nova sessão" style={{ position: 'absolute', right: 20, bottom: 'calc(92px + env(safe-area-inset-bottom))', width: 60, height: 60, border: 0, borderRadius: 20, background: ROXO, boxShadow: '0 6px 18px rgba(124,92,191,.35)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Mais /></button>
      )}

      <nav style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', background: '#fff', borderTop: '1px solid #EEE8F7', padding: '6px 8px calc(10px + env(safe-area-inset-bottom))' }}>
        {[['agenda', 'Agenda'], ['pacientes', 'Pacientes'], ['pagamentos', 'Pagamentos']].map(([k, l]) => {
          const on = activeTab === k
          return (
            <button key={k} onClick={() => tab(k)} aria-current={on ? 'page' : undefined} style={{ height: 56, border: 0, background: 'transparent', ...col(4), alignItems: 'center', justifyContent: 'center', color: on ? ROXO : CINZA, fontSize: 12, fontWeight: 600 }}>
              <span style={{ width: 28, height: 4, borderRadius: 4, background: on ? ROXO : 'transparent' }} />{l}
            </button>
          )
        })}
      </nav>
    </>
  )
}

// ---------- agenda ----------
function Agenda({ day, setDay, hoje, sessions, pName, go }) {
  const ws = monday(day)
  const week = Array.from({ length: 7 }, (_, i) => addDays(ws, i))
  const doDia = sessions.filter((s) => s.date === day)
  const times = [...new Set([...HORAS, ...doDia.map((s) => s.time)])].sort()
  const moveWeek = (n) => setDay(addDays(day, 7 * n))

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
  const Agora = () => (
    <div aria-label={`Agora, ${nowTxt}`} style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '-4px 0' }}>
      <span style={{ fontSize: 12, fontWeight: 700, color: '#fff', background: '#C2410C', borderRadius: 99, padding: '3px 9px' }}>agora {nowTxt}</span>
      <span style={{ flex: 1, height: 2, background: '#C2410C', borderRadius: 2 }} />
    </div>
  )
  return (
    <>
      {isHoje && (
        <div style={{ background: ROXO, color: '#fff', borderRadius: 18, padding: 16, ...col(8) }}>
          {emAndamento ? (
            <>
              <span style={{ fontSize: 13, opacity: 0.9 }}>Em atendimento agora · até {fromMin(toMin(emAndamento.time) + DURACAO)}</span>
              <span style={{ fontSize: 22, fontWeight: 700 }}>{pName(emAndamento.pid)}</span>
              {proxima && <span style={{ fontSize: 14 }}>Depois: {pName(proxima.pid).split(' ')[0]} às {proxima.time}</span>}
              <button onClick={() => go('detalhe', { sid: emAndamento.id })} style={{ alignSelf: 'flex-start', minHeight: 44, border: 0, borderRadius: 12, padding: '0 16px', background: '#fff', color: ESCURO, fontSize: 14, fontWeight: 600 }}>Abrir anotação</button>
            </>
          ) : proxima ? (
            <>
              <span style={{ fontSize: 13, opacity: 0.9 }}>Próxima sessão · {faltam(toMin(proxima.time) - nowMin)}</span>
              <span style={{ fontSize: 22, fontWeight: 700 }}>{proxima.time} · {pName(proxima.pid)}</span>
              <span style={{ fontSize: 14 }}>{proxima.mode} · {restantes} {restantes === 1 ? 'sessão' : 'sessões'} ainda hoje</span>
              <button onClick={() => go('detalhe', { sid: proxima.id })} style={{ alignSelf: 'flex-start', minHeight: 44, border: 0, borderRadius: 12, padding: '0 16px', background: '#fff', color: ESCURO, fontSize: 14, fontWeight: 600 }}>Ver sessão</button>
            </>
          ) : (
            <>
              <span style={{ fontSize: 13, opacity: 0.9 }}>Hoje</span>
              <span style={{ fontSize: 20, fontWeight: 700 }}>{doDiaAtivas.length ? 'Sem mais sessões hoje' : 'Nenhuma sessão marcada hoje'}</span>
              {doDiaAtivas.length > 0 && <span style={{ fontSize: 14 }}>{doDiaAtivas.length} {doDiaAtivas.length === 1 ? 'sessão' : 'sessões'} no dia · {doDiaAtivas.filter((s) => !s.note && !s.status).length} sem anotação</span>}
            </>
          )}
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <button onClick={() => moveWeek(-1)} aria-label="Semana anterior" style={iconBtn}><Seta /></button>
        <span style={{ ...col(2), alignItems: 'center' }}>
          <span style={{ fontSize: 15, fontWeight: 600 }}>Semana de {curto(week[0])} a {curto(week[6])}</span>
          {monday(hoje) !== ws && <button onClick={() => setDay(hoje)} style={{ border: 0, background: 'transparent', color: '#5E3FA0', fontSize: 13, fontWeight: 600, minHeight: 28, textDecoration: 'underline' }}>voltar para hoje</button>}
        </span>
        <button onClick={() => moveWeek(1)} aria-label="Próxima semana" style={iconBtn}><Seta dir="r" /></button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 5 }}>
        {week.map((d) => {
          const on = d === day
          const c = sessions.filter((s) => s.date === d && ativa(s)).length
          return (
            <button key={d} onClick={() => setDay(d)} aria-pressed={on} style={{ height: 66, border: 0, borderRadius: 14, ...col(2), alignItems: 'center', justifyContent: 'center', background: on ? ROXO : d === hoje ? '#E2D8F5' : '#fff', color: on ? '#fff' : ESCURO, padding: 0 }}>
              <span style={{ fontSize: 12 }}>{wd(d)}</span>
              <span style={{ fontSize: 18, fontWeight: 700 }}>{parse(d).getDate()}</span>
              <span style={{ fontSize: 10 }}>{c ? `${c} sess.` : '–'}</span>
            </button>
          )
        })}
      </div>
      {times.map((t) => {
        const list = doDia.filter((s) => s.time === t)
        const passou = isHoje && toMin(t) + DURACAO <= nowMin
        const eAgora = t === atual
        const marca = t === antesDe ? <Agora key={'agora-' + t} /> : eAgora ? <Agora key={'agora-' + t} /> : null
        if (!list.length) {
          return [marca, (
            <button key={t} onClick={() => go('nova', { day, time: t, k: Date.now() })} style={{ display: 'flex', gap: 14, alignItems: 'center', textAlign: 'left', background: 'transparent', border: '1.5px dashed #CFC2EA', borderRadius: 16, padding: '12px 14px', minHeight: 52, color: CINZA, opacity: passou ? 0.5 : 1 }}>
              <span style={{ fontSize: 15, fontWeight: 600, width: 48 }}>{t}</span><span style={{ fontSize: 14 }}>Horário livre · tocar para marcar</span>
            </button>
          )]
        }
        const livre = list.every((s) => s.status === 'desmarcou')
        const encaixe = livre ? (
          <button key={t + '-livre'} onClick={() => go('nova', { day, time: t, k: Date.now() })} style={{ display: 'flex', gap: 14, alignItems: 'center', textAlign: 'left', background: 'transparent', border: '1.5px dashed #CFC2EA', borderRadius: 16, padding: '12px 14px', minHeight: 52, color: CINZA, opacity: passou ? 0.5 : 1 }}>
            <span style={{ fontSize: 15, fontWeight: 600, width: 48 }}>{t}</span><span style={{ fontSize: 14 }}>Horário livre · tocar para encaixar</span>
          </button>
        ) : null
        return [marca, encaixe, ...list.map((s) => (
          <button key={s.id} onClick={() => go('detalhe', { sid: s.id })} style={{ ...card, display: 'flex', gap: 14, alignItems: 'center', textAlign: 'left', padding: 14, minHeight: 72, opacity: s.status === 'desmarcou' ? 0.6 : passou ? 0.75 : 1, ...(eAgora ? { border: `2px solid ${ROXO}`, background: '#F6F2FD' } : {}) }}>
            <span style={{ fontSize: 15, fontWeight: 700, color: ESCURO, width: 48 }}>{s.time}</span>
            <span style={{ flex: 1, ...col(4), minWidth: 0 }}>
              <span style={{ fontSize: 16, fontWeight: 600, color: '#2A2238' }}>{pName(s.pid)}</span>
              <span style={{ fontSize: 13, color: CINZA }}>{s.status === 'desmarcou' ? 'Desmarcou · horário livre para encaixe' : s.status === 'faltou' ? 'Faltou' : `${s.mode} · ${s.note ? 'com anotação' : 'sem anotação'}`}</span>
            </span>
            <Badge s={s} hoje={hoje} />
          </button>
        ))]
      })}
      {isHoje && !atual && !antesDe && <Agora />}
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
  return (
    <div style={{ ...card, padding: 12, ...col(8) }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <button onClick={() => setMonth(ymAdd(month, -1))} aria-label="Mês anterior" style={iconBtn}><Seta /></button>
        <span style={{ fontSize: 16, fontWeight: 700 }}>{ymNome(month)}</span>
        <button onClick={() => setMonth(ymAdd(month, 1))} aria-label="Próximo mês" style={iconBtn}><Seta dir="r" /></button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 4, textAlign: 'center', fontSize: 12, color: CINZA, fontWeight: 600 }}>
        {['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'].map((d) => <span key={d}>{d}</span>)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 4 }}>
        {cells.map((d, i) => {
          if (!d) return <span key={'b' + i} />
          const on = selected.includes(d)
          const past = d < hoje
          return (
            <button key={d} onClick={() => onPick(d)} aria-pressed={on} aria-label={longo(d)} style={{ height: 44, border: 0, borderRadius: 99, fontSize: 15, fontWeight: 600, position: 'relative', background: on ? ROXO : d === hoje ? '#E2D8F5' : 'transparent', color: on ? '#fff' : past ? '#A49DB0' : ESCURO, padding: 0 }}>
              {parse(d).getDate()}
              {busy.has(d) && !on && <span aria-hidden="true" style={{ position: 'absolute', bottom: 5, left: '50%', marginLeft: -2, width: 4, height: 4, borderRadius: 4, background: '#B9A8E0' }} />}
            </button>
          )
        })}
      </div>
    </div>
  )
}

// ---------- nova sessão / remarcar ----------
function Nova({ nav, hoje, sessions, patients, api, go, back, setDay, tab }) {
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
    setDay(finalDays[0])
    tab('agenda')
  }

  return (
    <>
      <div style={label}>Paciente</div>
      {patients.length === 0 && <p style={{ margin: 0, fontSize: 14, color: CINZA }}>Nenhum paciente cadastrado ainda. Toque em "+ Novo" para cadastrar o primeiro.</p>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {patients.map((x) => <button key={x.id} onClick={() => setPid(x.id)} aria-pressed={pid === x.id} style={pill(pid === x.id)}>{x.name.split(' ')[0]}{patients.some((y) => y !== x && y.name.split(' ')[0] === x.name.split(' ')[0]) ? ' ' + (x.name.split(' ')[1] || '')[0] + '.' : ''}</button>)}
        <button onClick={() => go('pacienteForm', { fromNova: true })} style={{ ...pill(false), background: '#fff', border: '1.5px dashed #B9A8E0', color: '#5E3FA0' }}>+ Novo</button>
      </div>
      {!nav.replaces && (
        <>
          <div style={label}>Repetição</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {[['none', 'Só uma vez'], ['weekly', 'Toda semana'], ['biweekly', 'A cada 15 dias'], ['custom', 'Escolher dias']].map(([k, l]) => (
              <button key={k} onClick={() => { setRep(k); setDays([days[0]]) }} aria-pressed={rep === k} style={pill(rep === k)}>{l}</button>
            ))}
          </div>
        </>
      )}
      <div style={label}>{rep === 'custom' ? 'Dias (toque em quantos quiser)' : 'Dia'}</div>
      <Calendario {...{ month, setMonth, selected: days, onPick: pick, hoje, sessions }} />
      <div style={label}>Horário</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 6 }}>
        {HORAS.map((h) => {
          const b = ocupados.has(h)
          const on = time === h
          return <button key={h} disabled={b} onClick={() => setTime(h)} aria-pressed={on} style={{ height: 44, border: 0, borderRadius: 12, fontSize: 14, background: b ? '#F1EFF4' : on ? ROXO : CLARO, color: b ? '#A49DB0' : on ? '#fff' : ESCURO, textDecoration: b ? 'line-through' : 'none' }}>{h}</button>
        })}
      </div>
      <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, color: CINZA }}>
        Outro horário:
        <input type="time" value={time && !HORAS.includes(time) ? time : ''} onChange={(e) => e.target.value && setTime(e.target.value)} style={{ ...input, width: 140, height: 44 }} />
      </label>
      <div style={label}>Modalidade</div>
      <div style={{ display: 'flex', gap: 8 }}>
        {['Presencial', 'Online'].map((m) => <button key={m} onClick={() => setMode(m)} aria-pressed={mode === m} style={{ ...pill(mode === m), flex: 1 }}>{m}</button>)}
      </div>
      <p style={{ margin: 0, fontSize: 14, color: CINZA, lineHeight: 1.5 }}>
        {pid && time ? `${p?.name.split(' ')[0]}, ${time}, ${finalDays.length === 1 ? 'no dia' : `${finalDays.length} sessões, nos dias`} ${finalDays.map(curto).join(', ')}.` : 'Escolha o paciente e o horário.'}
        {(rep === 'weekly' || rep === 'biweekly') && ' A repetição vai até o fim do mês seguinte; depois é só marcar de novo.'}
      </p>
      <button onClick={salvar} disabled={!ok} style={btnMain(ok)}>{saving ? 'Salvando…' : nav.replaces ? 'Salvar nova data' : 'Salvar sessão'}</button>
      {nav.replaces && <button onClick={back} style={{ ...btnMain(false), background: '#fff', color: ESCURO, border: '1px solid #CFC2EA' }}>Desistir</button>}
    </>
  )
}

// ---------- detalhe da sessão ----------
function Detalhe({ cur, pat, hoje, api, go, back }) {
  const [note, setNote] = useState(cur?.note || '')
  const [saved, setSaved] = useState(true)
  const [confirm, setConfirm] = useState(false)
  useEffect(() => {
    if (saved || !cur) return
    const t = setTimeout(() => { api.updateSession(cur.id, { note }); setSaved(true) }, 700)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note, saved])
  if (!cur) return <p style={{ color: CINZA }}>Esta sessão não existe mais.</p>
  const p = pat[cur.pid]
  return (
    <>
      <div style={{ ...card, padding: 16, ...col(6) }}>
        <span style={{ fontSize: 20, fontWeight: 700 }}>{p?.name || 'Paciente removido'}</span>
        <span style={{ fontSize: 15, color: '#5B5170' }}>{longo(cur.date)}, {cur.time} · {cur.mode}</span>
        <span style={{ fontSize: 15, color: '#5B5170' }}>Valor: {brl(cur.price ?? p?.price)}</span>
        {p && <button onClick={() => go('ficha', { pid: p.id })} style={{ alignSelf: 'flex-start', border: 0, background: 'transparent', padding: 0, color: '#5E3FA0', fontSize: 14, fontWeight: 600, minHeight: 32, textDecoration: 'underline' }}>Ver ficha do paciente</button>}
      </div>
      <div style={label}>Presença</div>
      <div style={{ display: 'flex', gap: 8 }}>
        {[['Veio', null], ['Faltou', 'faltou'], ['Desmarcou', 'desmarcou']].map(([l, v]) => {
          const on = (cur.status || null) === v
          return <button key={l} onClick={() => api.updateSession(cur.id, v === 'faltou' ? { status: v, charge: cur.charge ?? false } : { status: v, charge: null })} aria-pressed={on} style={{ ...pill(on), flex: 1, padding: '0 8px', fontSize: 15, fontWeight: 600 }}>{l}</button>
        })}
      </div>
      {cur.status === 'faltou' && (
        <div style={{ ...card, padding: 14, ...col(10) }}>
          <span style={{ fontSize: 15, fontWeight: 600 }}>Cobrar esta falta?</span>
          <div style={{ display: 'flex', gap: 8 }}>
            {[['Não cobrar', false], ['Cobrar', true]].map(([l, v]) => <button key={l} onClick={() => api.updateSession(cur.id, { charge: v })} aria-pressed={!!cur.charge === v} style={{ ...pill(!!cur.charge === v), flex: 1 }}>{l}</button>)}
          </div>
        </div>
      )}
      {cur.status === 'desmarcou' && <p style={{ margin: 0, fontSize: 14, color: CINZA, lineHeight: 1.5 }}>Sessão desmarcada não é cobrada e o horário fica livre para encaixar outra pessoa. Se for remarcar, use o botão "Remarcar" abaixo.</p>}
      {cobravel(cur) && (
        <>
          <div style={label}>Pagamento</div>
          <div style={{ display: 'flex', gap: 8 }}>
            {[['Pendente', false], ['Pago', true]].map(([l, v]) => <button key={l} onClick={() => api.updateSession(cur.id, { paid: v })} aria-pressed={!!cur.paid === v} style={{ ...pill(!!cur.paid === v), flex: 1, fontSize: 15, fontWeight: 600 }}>{l}</button>)}
          </div>
        </>
      )}
      <label style={{ ...col(6), ...label }}>
        <span style={{ display: 'flex', justifyContent: 'space-between' }}>Como foi a sessão<span style={{ fontWeight: 400, color: CINZA, fontSize: 13 }}>{saved ? 'Salvo' : 'Salvando…'}</span></span>
        <textarea value={note} onChange={(e) => { setNote(e.target.value); setSaved(false) }} onBlur={() => { if (!saved) { api.updateSession(cur.id, { note }); setSaved(true) } }} placeholder="Escreva aqui suas anotações…" style={{ minHeight: 170, border: '1px solid #D9D0EC', borderRadius: 14, padding: 12, fontSize: 16, lineHeight: 1.5, resize: 'vertical', background: '#fff', fontWeight: 400 }} />
      </label>
      {!confirm ? (
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={() => go('nova', { replaces: cur.id, pid: cur.pid, day: cur.date >= hoje ? cur.date : hoje, k: Date.now() })} style={{ flex: 1, height: 48, border: '1px solid #CFC2EA', borderRadius: 14, background: '#fff', color: ESCURO, fontSize: 15, fontWeight: 600 }}>Remarcar</button>
          <button onClick={() => setConfirm(true)} style={{ flex: 1, height: 48, border: '1px solid #E7C3C3', borderRadius: 14, background: '#fff', color: '#9B2C2C', fontSize: 15, fontWeight: 600 }}>Cancelar sessão</button>
        </div>
      ) : (
        <div style={{ ...card, padding: 14, ...col(10), borderColor: '#E7C3C3' }}>
          <span style={{ fontSize: 15 }}>Apagar esta sessão da agenda? A anotação dela também será apagada.</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={() => setConfirm(false)} style={{ flex: 1, height: 44, border: '1px solid #CFC2EA', borderRadius: 12, background: '#fff', color: ESCURO, fontWeight: 600 }}>Não</button>
            <button onClick={async () => { await api.deleteSession(cur.id); back() }} style={{ flex: 1, height: 44, border: 0, borderRadius: 12, background: '#9B2C2C', color: '#fff', fontWeight: 600 }}>Sim, apagar</button>
          </div>
        </div>
      )}
    </>
  )
}

// ---------- pacientes ----------
function Pacientes({ patients, sessions, hoje, go }) {
  const [q, setQ] = useState('')
  const list = patients.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <>
      <button onClick={() => go('pacienteForm', {})} style={{ minHeight: 48, border: '1.5px dashed #B9A8E0', borderRadius: 14, background: '#fff', color: '#5E3FA0', fontSize: 15, fontWeight: 600 }}>+ Novo paciente</button>
      {patients.length > 5 && <input aria-label="Buscar paciente" placeholder="Buscar paciente…" value={q} onChange={(e) => setQ(e.target.value)} style={input} />}
      {patients.length === 0 && <p style={{ margin: 0, color: CINZA, fontSize: 15, lineHeight: 1.5 }}>Nenhum paciente ainda. Cadastre o primeiro no botão acima.</p>}
      {list.map((p) => {
        const prox = sessions.find((s) => s.pid === p.id && s.date >= hoje)
        return (
          <button key={p.id} onClick={() => go('ficha', { pid: p.id })} style={{ ...card, display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: 14, minHeight: 64 }}>
            <span style={{ width: 40, height: 40, borderRadius: 99, background: CLARO, color: '#5E3FA0', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{p.name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('')}</span>
            <span style={{ flex: 1, ...col(2) }}>
              <span style={{ fontSize: 16, fontWeight: 600, color: '#2A2238' }}>{p.name}</span>
              <span style={{ fontSize: 13, color: CINZA }}>{p.freq}{prox ? ` · próxima: ${curto(prox.date)}, ${prox.time}` : ''}</span>
            </span>
          </button>
        )
      })}
    </>
  )
}

function PacienteForm({ nav, pat, api, setNav, back, sessions, hoje, setStack }) {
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
    if (old) { await api.updatePatient(old.id, data); back(); return }
    const id = await api.addPatient(data).catch(() => null)
    if (!id) { setSaving(false); return }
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
      <label style={{ ...col(6), ...label }}>Nome do paciente<input style={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Ana Costa" autoComplete="off" /></label>
      <label style={{ ...col(6), ...label }}>Telefone<input style={input} type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(11) 99999-9999" /></label>
      <label style={{ ...col(6), ...label }}>Valor da sessão (R$)<input style={input} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="200" /></label>
      <div style={label}>Frequência</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {['toda semana', 'a cada 15 dias', '3 vezes por mês', 'sem frequência fixa'].map((f) => <button key={f} onClick={() => setFreq(f)} aria-pressed={freq === f} style={pill(freq === f)}>{f}</button>)}
      </div>
      <button onClick={salvar} disabled={!ok} style={btnMain(ok)}>{saving ? 'Salvando…' : 'Salvar paciente'}</button>
      {old && !confirm && <button onClick={() => setConfirm(true)} style={{ height: 48, border: '1px solid #E7C3C3', borderRadius: 14, background: '#fff', color: '#9B2C2C', fontSize: 15, fontWeight: 600 }}>Excluir paciente</button>}
      {old && confirm && (
        <div style={{ ...card, padding: 14, ...col(10), borderColor: '#E7C3C3' }}>
          <span style={{ fontSize: 15, lineHeight: 1.5 }}>Excluir {old.name}? {futuras ? `As ${futuras} sessões futuras dela(e) saem da agenda. ` : ''}As sessões passadas continuam no histórico de pagamentos.</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={() => setConfirm(false)} style={{ flex: 1, height: 44, border: '1px solid #CFC2EA', borderRadius: 12, background: '#fff', color: ESCURO, fontWeight: 600 }}>Não</button>
            <button onClick={async () => { await api.deletePatient(old.id); setStack([]); setNav({ screen: 'pacientes' }) }} style={{ flex: 1, height: 44, border: 0, borderRadius: 12, background: '#9B2C2C', color: '#fff', fontWeight: 600 }}>Sim, excluir</button>
          </div>
        </div>
      )}
    </>
  )
}

function Ficha({ p, sessions, hoje, go }) {
  if (!p) return <p style={{ color: CINZA }}>Paciente não encontrado.</p>
  const hist = sessions.filter((s) => s.pid === p.id).slice().reverse()
  const devendo = hist.filter((s) => cobravel(s) && !s.paid && s.date <= hoje)
  return (
    <>
      <div style={{ ...card, padding: 16, ...col(4) }}>
        <span style={{ fontSize: 15, color: '#5B5170' }}>{p.phone || 'Sem telefone'}</span>
        <span style={{ fontSize: 15, color: '#5B5170' }}>{brl(p.price)} por sessão · {p.freq}</span>
        {devendo.length > 0 && <span style={{ fontSize: 15, color: '#9A4A06', fontWeight: 600 }}>Pendente: {devendo.length} {devendo.length > 1 ? 'sessões' : 'sessão'} ({brl(devendo.length * (p.price || 0))})</span>}
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <button onClick={() => go('nova', { pid: p.id, day: hoje, k: Date.now() })} style={{ ...pill(true), flex: 1 }}>Marcar sessão</button>
          <button onClick={() => go('pacienteForm', { pid: p.id })} style={{ ...pill(false), flex: 1 }}>Editar</button>
        </div>
      </div>
      <div style={label}>Sessões</div>
      {hist.length === 0 && <p style={{ margin: 0, color: CINZA, fontSize: 14 }}>Nenhuma sessão marcada ainda.</p>}
      {hist.map((s) => (
        <button key={s.id} onClick={() => go('detalhe', { sid: s.id })} style={{ ...card, borderRadius: 14, ...col(4), textAlign: 'left', padding: '12px 14px' }}>
          <span style={{ display: 'flex', justifyContent: 'space-between', width: '100%', gap: 8, fontSize: 15, fontWeight: 600, color: '#2A2238' }}>{wd(s.date)}, {curto(s.date)} · {s.time}<Badge s={s} hoje={hoje} /></span>
          <span style={{ fontSize: 13, color: CINZA, lineHeight: 1.4, whiteSpace: 'pre-line', overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical' }}>{s.note || (s.date > hoje ? 'Sessão futura' : 'Sem anotação')}</span>
        </button>
      ))}
    </>
  )
}

// ---------- pagamentos ----------
function Pagamentos({ payMonth, setPayMonth, sessions, pat, pName, hoje, api }) {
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
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <button onClick={() => setPayMonth(ymAdd(payMonth, -1))} aria-label="Mês anterior" style={iconBtn}><Seta /></button>
        <span style={{ fontSize: 17, fontWeight: 700 }}>{ymNome(payMonth)}</span>
        <button onClick={() => setPayMonth(ymAdd(payMonth, 1))} aria-label="Próximo mês" style={iconBtn}><Seta dir="r" /></button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
        <div style={{ background: ROXO, color: '#fff', borderRadius: 16, padding: 16, ...col(4) }}><span style={{ fontSize: 13 }}>Recebido</span><span style={{ fontSize: 22, fontWeight: 700 }}>{brl(rec)}</span></div>
        <div style={{ ...card, padding: 16, ...col(4) }}><span style={{ fontSize: 13, color: CINZA }}>A receber</span><span style={{ fontSize: 22, fontWeight: 700, color: '#9A4A06' }}>{brl(pen)}</span></div>
      </div>
      <p style={{ margin: 0, fontSize: 14, color: CINZA }}>
        {feitas.length} {feitas.length === 1 ? 'sessão cobrada' : 'sessões cobradas'} até hoje{futuras.length ? ` e ${futuras.length} ainda agendadas (previsão de mais ${brl(prev)}).` : '.'}{nFaltas || nDesm ? ` No mês: ${nFaltas} ${nFaltas === 1 ? 'falta' : 'faltas'} e ${nDesm} ${nDesm === 1 ? 'desmarcação' : 'desmarcações'}.` : ''}
      </p>
      <div style={label}>Quem está devendo</div>
      {Object.keys(porP).map((pid) => {
        const l = porP[pid]
        return (
          <div key={pid} style={{ ...card, borderRadius: 14, display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px' }}>
            <span style={{ flex: 1, ...col(2) }}>
              <span style={{ fontSize: 15, fontWeight: 600 }}>{pName(pid)}</span>
              <span style={{ fontSize: 13, color: CINZA }}>{l.length} {l.length > 1 ? 'sessões' : 'sessão'} ({l.map((s) => curto(s.date)).join(', ')}) · {brl(l.reduce((t, s) => t + price(s), 0))}</span>
            </span>
            <button onClick={() => api.payMany(l.map((s) => s.id))} style={{ minHeight: 44, border: 0, borderRadius: 12, padding: '0 12px', background: CLARO, color: ESCURO, fontSize: 13, fontWeight: 600 }}>Marcar pago</button>
          </div>
        )
      })}
      {Object.keys(porP).length === 0 && <p style={{ margin: 0, fontSize: 15, color: feitas.length ? '#2F6B3A' : CINZA }}>{feitas.length ? 'Tudo em dia neste mês.' : 'Nenhuma sessão realizada neste mês ainda.'}</p>}
      <button onClick={() => signOut(auth)} style={{ marginTop: 24, minHeight: 44, border: '1px solid #CFC2EA', borderRadius: 12, background: '#fff', color: ESCURO, fontSize: 14, fontWeight: 600 }}>Sair da conta</button>
    </>
  )
}
