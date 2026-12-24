import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { onAuthStateChanged, signInWithEmailAndPassword, sendPasswordResetEmail } from 'firebase/auth'
import { collection, onSnapshot, updateDoc, setDoc, doc, writeBatch, serverTimestamp } from 'firebase/firestore'
import { auth, db, configured } from './firebase.js'
import { Ajustes, Bloqueio } from './Ajustes.jsx'
import {
  DURACAO, HORAS, WDL, addDays, ativa, brl, byTime, chocam, choques, cobravel, comecou, credito, curto, devida, diaPago, diasEntre, faltam, fromMin,
  key, lerValor, longo, minutos, monday, mostrarValor, parse, payInfo, plural, presente, primeiro, proximasDaSerie, rotulo, semAcento,
  terminou, toMin, wd, ym, ymAdd, ymNome,
} from './regras.js'
import { Avatar, Badge, Certo, CheckAnim, Chev, Contador, Desfazer, Esqueleto, Feito, Freud, IcoAgenda, IcoConta, IcoPacientes, IcoPagamentos, Lupa, Mais, Section, Seg, Seta, Sheet, Svg, Voltar, semAnimacao } from './ui.jsx'

// O visual (cores, fontes, animações) fica em index.css; as regras de agenda e pagamento, em regras.js.

// =====================================================
export default function App() {
  const [user, setUser] = useState(undefined)
  useEffect(() => (configured ? onAuthStateChanged(auth, setUser) : setUser(null)), [])
  if (!configured) return <Shell><Aviso texto="O app ainda não foi ligado ao Firebase. Falta colar a configuração no arquivo src/config.js." /></Shell>
  if (user === undefined) return <Shell><Aviso texto="" /><Abertura /></Shell>
  if (!user) return <Shell><Login /><Abertura /></Shell>
  return <Shell><Bloqueio><Main uid={user.uid} /></Bloqueio><Abertura /></Shell>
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
const ERROS_LOGIN = {
  'auth/network-request-failed': 'Sem internet. Conecte-se para entrar.',
  'auth/too-many-requests': 'Muitas tentativas seguidas. Espere alguns minutos ou use "Esqueci minha senha".',
  'auth/user-disabled': 'Esta conta está desativada.',
  'auth/invalid-email': 'Este e-mail não parece certo. Confira e tente de novo.',
}
function Login() {
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  async function entrar(e) {
    e.preventDefault(); setBusy(true); setMsg('')
    try { await signInWithEmailAndPassword(auth, email.trim(), senha) } catch (err) { setMsg(ERROS_LOGIN[err?.code] || 'E-mail ou senha incorretos. Confira e tente de novo.') }
    setBusy(false)
  }
  async function esqueci() {
    if (!email.trim()) { setMsg('Digite seu e-mail acima e toque de novo em "Esqueci minha senha".'); return }
    try { await sendPasswordResetEmail(auth, email.trim()); setMsg('Se este e-mail tiver uma conta, o link para criar uma senha nova chega em alguns minutos. Veja também no spam.') } catch (err) { setMsg(err?.code === 'auth/network-request-failed' ? 'Sem internet. Conecte-se e tente de novo.' : err?.code === 'auth/too-many-requests' ? ERROS_LOGIN[err.code] : 'Não foi possível enviar o e-mail. Confira o endereço.') }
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

// Cada paciente tem uma cor própria, guardada no cadastro (as 8 cores estão no index.css).
// Cadastros antigos, sem cor guardada, usam a da ordem de cadastro até ela ser gravada.
const criadoEm = (p) => p.createdAt?.seconds ?? Infinity
const coresDe = (patients) => Object.fromEntries([...patients].sort((a, b) => criadoEm(a) - criadoEm(b) || a.id.localeCompare(b.id)).map((p, i) => [p.id, p.cor ?? i % 8]))
// Paciente novo recebe a cor menos usada.
const corNova = (cores) => {
  const usos = Array(8).fill(0)
  Object.values(cores).forEach((c) => { usos[c]++ })
  return usos.indexOf(Math.min(...usos))
}

// ---------- app principal ----------
function useAgora() {
  // Relógio do app: anda a cada 30 segundos e acerta na hora em que o app volta para a tela
  // (o celular congela o app em segundo plano, às vezes de um dia para o outro).
  const [agora, setAgora] = useState(() => new Date())
  useEffect(() => {
    const tic = () => { if (document.visibilityState !== 'hidden') setAgora(new Date()) }
    const t = setInterval(tic, 30000)
    document.addEventListener('visibilitychange', tic)
    window.addEventListener('pageshow', tic); window.addEventListener('focus', tic)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', tic); window.removeEventListener('pageshow', tic); window.removeEventListener('focus', tic) }
  }, [])
  return agora
}

// Guarda o que está sendo preenchido, para não se perder ao trocar de aba ou abrir outra tela no meio.
function useRascunho(rascunhos, id, inicial) {
  const [v, setV] = useState(() => rascunhos[id] || inicial())
  useEffect(() => { rascunhos[id] = v }, [rascunhos, id, v])
  return [v, (ch) => setV((x) => ({ ...x, ...ch }))]
}

function Main({ uid }) {
  const [patients, setPatients] = useState([])
  const [sessions, setSessions] = useState([])
  const [nav, setNav] = useState({ screen: 'agenda' })
  const [stack, setStack] = useState([])
  const [curTab, setCurTab] = useState('agenda')
  const salvo = useRef({}) // cada aba guarda sua tela, o caminho até ela e a rolagem
  const [rascunhos] = useState(() => ({}))
  const rolagem = useRef(0)
  const [undo, setUndo] = useState(null)
  const [online, setOnline] = useState(() => navigator.onLine !== false)
  const [cache, setCache] = useState({ p: false, s: false })
  const [anim, setAnim] = useState('fade')
  const [scrolled, setScrolled] = useState(false)
  const agora = useAgora()
  const hoje = key(agora)
  const [day, setDay] = useState(hoje)
  const [payMonth, setPayMonth] = useState(ym(hoje))
  // Virou o dia com o app aberto: quem estava em "hoje" continua em "hoje".
  const [ultimoHoje, setUltimoHoje] = useState(hoje)
  if (ultimoHoje !== hoje) {
    setUltimoHoje(hoje)
    if (day === ultimoHoje) setDay(hoje)
    if (payMonth === ym(ultimoHoje)) setPayMonth(ym(hoje))
  }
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
    const fail = () => setErro('Não foi possível carregar os dados. Feche o app e abra de novo.')
    const meta = { includeMetadataChanges: true }
    const u1 = onSnapshot(collection(db, 'users', uid, 'patients'), meta, (s) => { setPatients(s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))); setLoaded((l) => ({ ...l, p: true })); setCache((c) => ({ ...c, p: s.metadata.fromCache })) }, fail)
    const u2 = onSnapshot(collection(db, 'users', uid, 'sessions'), meta, (s) => { setSessions(s.docs.map((d) => ({ id: d.id, ...d.data() })).sort(byTime)); setLoaded((l) => ({ ...l, s: true })); setCache((c) => ({ ...c, s: s.metadata.fromCache })) }, fail)
    return () => { u1(); u2() }
  }, [uid])

  const pat = useMemo(() => Object.fromEntries(patients.map((p) => [p.id, p])), [patients])
  const pName = (id) => pat[id]?.name || 'Paciente removido'
  const cores = useMemo(() => coresDe(patients), [patients])
  const pRef = (id) => doc(db, 'users', uid, 'patients', id)
  // Grava uma vez a cor de quem ainda não tem, para ela não mudar quando outro paciente for excluído.
  const corGravada = useRef(new Set())
  useEffect(() => {
    if (!loaded.p || cache.p) return // só com a lista completa do servidor
    const semCor = patients.filter((p) => p.cor == null && !corGravada.current.has(p.id))
    if (!semCor.length) return
    const b = writeBatch(db)
    semCor.forEach((p) => { corGravada.current.add(p.id); b.update(doc(db, 'users', uid, 'patients', p.id), { cor: cores[p.id] }) })
    b.commit().catch(() => {}) // se falhar, tenta de novo na próxima abertura
  }, [loaded.p, cache.p, patients, cores, uid])
  const sRef = (id) => doc(db, 'users', uid, 'sessions', id)

  const go = (screen, extra = {}) => { setAnim('push'); setStack((s) => [...s, nav]); setNav({ screen, k: Date.now(), ...extra }) }
  const back = () => { setAnim('pop'); setNav(stack[stack.length - 1] || { screen: curTab }); setStack(stack.slice(0, -1)) }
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

  // Botão "voltar" do Android: volta uma tela em vez de fechar o app. No iPhone o gesto já é tratado abaixo.
  const voltarRef = useRef(null)
  useEffect(() => { voltarRef.current = stack.length ? back : null })
  useEffect(() => {
    if (!/Android/i.test(navigator.userAgent)) return
    const pop = () => voltarRef.current?.()
    window.addEventListener('popstate', pop)
    return () => window.removeEventListener('popstate', pop)
  }, [])
  useEffect(() => {
    if (/Android/i.test(navigator.userAgent) && stack.length && !history.state?.diva) history.pushState({ diva: true }, '')
  }, [stack.length, nav])

  // Toda gravação passa por aqui. O Firebase guarda primeiro no aparelho e só confirma quando chega ao servidor;
  // sem internet essa confirmação não vem, então a tela não espera por ela. Devolve false só se o servidor recusou.
  const grava = (p) => Promise.race([
    p.then(() => true, () => { setErro('Não foi possível salvar. Tente de novo.'); return false }),
    new Promise((ok) => { setTimeout(() => ok(true), navigator.onLine === false ? 0 : 1200) }),
  ])
  // Várias mudanças de uma vez (o Firebase limita cada pacote; 400 fica com folga).
  const lote = (ops) => {
    const pacotes = []
    for (let i = 0; i < ops.length; i += 400) { const b = writeBatch(db); ops.slice(i, i + 400).forEach((f) => f(b)); pacotes.push(b.commit()) }
    return grava(Promise.all(pacotes))
  }
  const semId = ({ id: _id, ...dados }) => dados
  const repor = (list) => lote(list.map((s) => (b) => b.set(sRef(s.id), semId(s))))

  const api = {
    feito: (text) => { navigator.vibrate?.(12); setFeito({ text, k: Date.now() }) },
    addPatient: async (p) => {
      const ref = doc(collection(db, 'users', uid, 'patients'))
      return (await grava(setDoc(ref, { ...p, cor: corNova(cores), createdAt: serverTimestamp() }))) ? ref.id : null
    },
    // reajustar = sessões já marcadas que passam para o valor novo
    updatePatient: (id, ch, reajustar = []) => lote([(b) => b.update(pRef(id), ch), ...reajustar.map((s) => (b) => b.update(sRef(s.id), { price: ch.price }))]),
    // Arquivar guarda o nome e o histórico. As sessões que ainda não começaram saem da agenda;
    // as que já têm pagamento ou anotação ficam como desmarcadas, para nada sumir.
    archivePatient: (p) => {
      const futuras = sessions.filter((s) => s.pid === p.id && ativa(s) && !comecou(s, agora))
      mostrarUndo(`${primeiro(p.name)}: arquivado`, () => lote([(b) => b.update(pRef(p.id), { archived: false }), ...futuras.map((s) => (b) => b.set(sRef(s.id), semId(s)))]))
      return lote([(b) => b.update(pRef(p.id), { archived: true }), ...futuras.map((s) => (b) => (s.paid || s.note ? b.update(sRef(s.id), { status: 'desmarcou', charge: null }) : b.delete(sRef(s.id))))])
    },
    reactivatePatient: (id) => lote([(b) => b.update(pRef(id), { archived: false })]),
    deletePatient: (id) => lote([...sessions.filter((s) => s.pid === id).map((s) => (b) => b.delete(sRef(s.id))), (b) => b.delete(pRef(id))]),
    addSessions: (list) => {
      const refs = list.map(() => doc(collection(db, 'users', uid, 'sessions')))
      const serie = list.length > 1 ? { serie: refs[0].id } : {}
      return lote(list.map((s, i) => (b) => b.set(refs[i], { paid: false, note: '', ...s, ...serie, createdAt: serverTimestamp() })))
    },
    // Remarcar muda a própria sessão: anotação, valor e pagamento vão junto.
    // Se a pessoa faltou, a falta fica registrada e nasce uma sessão nova.
    moveSessions: async (moves) => {
      const antes = moves.map((m) => m.s)
      if (antes[0].status === 'faltou') {
        const [{ s, date, time, mode }] = moves
        const ref = doc(collection(db, 'users', uid, 'sessions'))
        const ok = await lote([(b) => b.set(ref, { pid: s.pid, date, time, mode, price: s.price ?? null, paid: false, note: '', createdAt: serverTimestamp() })])
        if (ok) mostrarUndo('Sessão remarcada', () => lote([(b) => b.delete(ref)]))
        return ok
      }
      const ok = await lote(moves.map(({ s, date, time, mode }) => (b) => b.update(sRef(s.id), { date, time, mode, status: null, charge: null })))
      if (ok) mostrarUndo(moves.length > 1 ? `${moves.length} sessões remarcadas` : 'Sessão remarcada', () => repor(antes))
      return ok
    },
    updateSession: (id, ch) => grava(updateDoc(sRef(id), ch)),
    deleteSessions: (list) => {
      mostrarUndo(list.length > 1 ? `${list.length} sessões apagadas` : 'Sessão apagada', () => repor(list))
      return lote(list.map((s) => (b) => b.delete(sRef(s.id))))
    },
    payMany: (ids, quem) => {
      const marca = (ch) => lote(ids.map((id) => (b) => b.update(sRef(id), ch)))
      navigator.vibrate?.(12)
      mostrarUndo(`${quem}: pago`, () => marca({ paid: false, paidAt: null }), true)
      return marca({ paid: true, paidAt: hoje })
    },
    // Traz de volta da cópia só o que não existe mais no app; o que existe fica como está.
    restaurar: (copia) => {
      const temP = new Set(patients.map((p) => p.id)), temS = new Set(sessions.map((s) => s.id))
      const ps = copia.patients.filter((p) => !temP.has(p.id)), ss = copia.sessions.filter((s) => !temS.has(s.id))
      return { ps: ps.length, ss: ss.length, aplicar: () => lote([...ps.map((p) => (b) => b.set(pRef(p.id), semId(p))), ...ss.map((s) => (b) => b.set(sRef(s.id), semId(s)))]) }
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
    ajustes: ['', 'Conta e segurança'],
  }
  const [sub, title] = titles[sc] || ['', '']
  const showBack = ['nova', 'detalhe', 'pacienteForm', 'ficha', 'ajustes'].includes(sc)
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
              {!showBack && <button onClick={() => go('ajustes')} className="nav-btn" aria-label="Conta e segurança"><IcoConta /></button>}
              {sc === 'agenda' && <button onClick={() => go('nova', { day: day < hoje ? hoje : day })} className="nav-btn" aria-label="Nova sessão"><Mais size={26} /></button>}
              {sc === 'pacientes' && <button onClick={() => go('pacienteForm')} className="nav-btn" aria-label="Novo paciente"><Mais size={26} /></button>}
            </div>
          </div>
        </header>

        {erro && <div role="alert" className="toast"><span style={{ flex: 1 }}>{erro}</span><button onClick={() => setErro('')}>OK</button></div>}
        {semRede && !erro && <div role="status" className="offline"><Svg size={16} sw={2.2}><path d="M2 8.5a15 15 0 0120 0M5.5 12a10 10 0 0113 0M9 15.5a5 5 0 016 0M3 3l18 18" /></Svg><span>Sem internet. Você está vendo o que ficou guardado neste aparelho. O que mudar será enviado quando a conexão voltar.</span></div>}

        <div key={pageKey} data-tela={sc} className={estreia ? `page${pronto ? ' estreia' : ' oculta'}` : `page anim-${anim}`}>
          <div className="large-title">
            {sub && sc === 'agenda' && <div className="eyebrow">{sub}</div>}
            {sc === 'ficha' && pat[nav.pid] && <Avatar nome={title} cor={cores[nav.pid]} grande />}
            <h1>{title}</h1>
            {sub && sc !== 'agenda' && <div className="sub">{sub}</div>}
          </div>
          {!(loaded.p && loaded.s) ? <Esqueleto sc={sc} /> : <>
          {sc === 'agenda' && <Agenda {...{ day, setDay, hoje, agora, sessions, pName, cores, go }} />}
          {sc === 'nova' && <Nova key={nav.k} {...{ nav, hoje, sessions, patients, pName, api, go, back, setDay, fimNova, rascunhos }} />}
          {sc === 'detalhe' && <Detalhe key={nav.sid} {...{ cur, pat, pName, hoje, agora, sessions, api, go, back }} />}
          {sc === 'pacientes' && <Pacientes {...{ patients, sessions, agora, go, cores }} />}
          {sc === 'pacienteForm' && <PacienteForm key={nav.k} {...{ nav, pat, api, setNav, back, sessions, agora, stack, setStack, setAnim, rascunhos }} />}
          {sc === 'ficha' && <Ficha {...{ p: pat[nav.pid], pat, sessions, agora, hoje, go, api, setNav, setStack, setAnim }} />}
          {sc === 'pagamentos' && <Pagamentos {...{ payMonth, setPayMonth, sessions, pat, pName, cores, hoje, agora, api, go }} />}
          {sc === 'ajustes' && <Ajustes {...{ patients, sessions, pName, api, agora }} />}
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
function useLargo() {
  const [largo, setLargo] = useState(() => matchMedia('(min-width: 900px)').matches)
  useEffect(() => { const m = matchMedia('(min-width: 900px)'); const f = () => setLargo(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, [])
  return largo
}

// Horários da grade que ainda fazem sentido no dia (os que batem numa sessão de horário diferente saem) e os das sessões.
const horariosDoDia = (doDia) => [...new Set([...HORAS.filter((h) => !doDia.some((s) => ativa(s) && s.time !== h && chocam(s.time, h))), ...doDia.map((s) => s.time)])].sort()

function LinhaAgora({ txt }) {
  return <div className="now-line" aria-label={`Agora, ${txt}`}><span>{txt}</span><i /></div>
}

function Agenda({ day, setDay, hoje, agora, sessions, pName, cores, go }) {
  const largo = useLargo()
  const ws = monday(day)
  const week = Array.from({ length: 7 }, (_, i) => addDays(ws, i))
  const doDia = sessions.filter((s) => s.date === day)
  const times = horariosDoDia(doDia)
  const [weekAnim, setWeekAnim] = useState('')
  const moveWeek = (n) => { setWeekAnim(n > 0 ? 'slide-next' : 'slide-prev'); setDay(addDays(day, 7 * n)) }
  const swipe = useRef(null)

  const isHoje = day === hoje
  const nowMin = minutos(agora)
  const nowTxt = fromMin(nowMin)
  const vem = doDia.filter(presente) // quem faltou ou desmarcou não entra em "agora" nem em "próxima"
  const emAndamento = isHoje ? vem.find((s) => toMin(s.time) <= nowMin && nowMin < toMin(s.time) + DURACAO) : null
  const proxima = isHoje ? vem.find((s) => toMin(s.time) > nowMin) : null
  const restantes = isHoje ? vem.filter((s) => toMin(s.time) + DURACAO > nowMin).length : 0
  // onde desenhar a linha "agora": no horário em andamento, ou antes do próximo horário
  const atual = isHoje ? times.find((t) => toMin(t) <= nowMin && nowMin < toMin(t) + DURACAO) : null
  const antesDe = isHoje && !atual ? times.find((t) => toMin(t) > nowMin) : null

  // Um período do dia: sessões viram blocos na cor do paciente; horários livres seguidos ficam juntos, em botões pequenos.
  const periodo = (lista) => {
    const out = []
    let livres = []
    const fechar = () => { if (livres.length) out.push(<div key={'livres-' + livres[0].key} className="livres">{livres}</div>); livres = [] }
    lista.forEach((t) => {
      const list = doDia.filter((s) => s.time === t)
      const passou = isHoje && toMin(t) + DURACAO <= nowMin
      if (t === antesDe || t === atual) { fechar(); out.push(<LinhaAgora key={'agora-' + t} txt={nowTxt} />) }
      if (list.length) fechar()
      list.forEach((s) => out.push(
        <button key={s.id} onClick={() => go('detalhe', { sid: s.id })} className={`bloco cor-${cores[s.pid] ?? 0}` + (!ativa(s) ? ' cancel' : passou ? ' past' : '') + (t === atual && ativa(s) ? ' current' : '')}>
          <span className="slot-time">{s.time}</span>
          <span className="row-main">
            <span className="bloco-nome">{pName(s.pid)}</span>
            {ativa(s) && <span className="bloco-sub">{s.status === 'faltou' ? 'Faltou' : `${s.mode} · ${s.note ? 'com anotação' : 'sem anotação'}`}</span>}
          </span>
          <Badge s={s} agora={agora} />
        </button>
      ))
      if (!choques(doDia, day, t).length) {
        livres.push(<button key={t} onClick={() => go('nova', { day, time: t })} className={'livre' + (passou ? ' past' : '')} aria-label={`Livre: marcar sessão às ${t}`}><Mais size={15} />{t}</button>)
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
              <button key={d} onClick={() => setDay(d)} aria-pressed={d === day} aria-label={`${longo(d)}, ${plural(c, 'sessão', 'sessões')}`} className={'wday' + (d === hoje ? ' today' : '')}>
                <small>{wd(d)}</small><b>{parse(d).getDate()}</b><i className={c ? 'on' : ''} style={{ width: 5 + Math.max(0, Math.min(c, 8) - 1) * 3 }} />
              </button>
            )
          })}
        </div>
      </div>

      {largo && <SemanaLarga {...{ week, day, hoje, agora, sessions, pName, cores, go }} />}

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
              <span className="meta">{proxima.time} · {proxima.mode} · {plural(restantes, 'sessão', 'sessões')} ainda hoje</span>
              <button onClick={() => go('detalhe', { sid: proxima.id })} className="btn tinted small">Ver sessão</button>
            </>
          ) : (
            <>
              <span className="kicker">Hoje</span>
              <span className="who" style={{ fontSize: 22 }}>{vem.length ? 'Sem mais sessões hoje' : 'Nenhuma sessão marcada hoje'}</span>
              {vem.length > 0 && <span className="meta">{plural(vem.length, 'sessão', 'sessões')} no dia · {vem.filter((s) => !s.note).length} sem anotação</span>}
            </>
          )}
        </div>
      )}

      {!largo && (
        <div key={day} className="anim-fade" style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          {!isHoje && doDia.length === 0 && <div className="vazio"><Freud /><span><b>Dia livre</b>Toque num horário para marcar uma sessão.</span></div>}
          <Section head="Manhã">{periodo(manha)}</Section>
          <Section head="Tarde">{periodo(tarde)}{isHoje && !atual && !antesDe && <LinhaAgora txt={nowTxt} />}</Section>
        </div>
      )}
    </>
  )
}

// No computador: a semana inteira de uma vez, um dia por coluna.
function SemanaLarga({ week, day, hoje, agora, sessions, pName, cores, go }) {
  const daSemana = sessions.filter((s) => week.includes(s.date))
  const times = [...new Set([...HORAS, ...daSemana.map((s) => s.time)])].sort()
  return (
    <div className="grade">
      {times.map((t) => (
        <div key={t} className="grade-linha">
          <span className="grade-hora">{t}</span>
          {week.map((d) => {
            const aqui = daSemana.filter((s) => s.date === d && s.time === t)
            const livre = HORAS.includes(t) && !choques(daSemana, d, t).length
            return (
              <div key={d} className={'grade-dia' + (d === day ? ' sel' : '') + (d === hoje ? ' hoje' : '')}>
                {aqui.map((s) => (
                  <button key={s.id} onClick={() => go('detalhe', { sid: s.id })} className={`grade-sessao cor-${cores[s.pid] ?? 0}` + (ativa(s) ? '' : ' cancel')} aria-label={`${pName(s.pid)}, ${longo(d)}, ${t}, ${payInfo(s, agora).t}`}>
                    <b>{pName(s.pid)}</b><small>{payInfo(s, agora).t}</small>
                  </button>
                ))}
                {livre && <button onClick={() => go('nova', { day: d, time: t })} className="grade-livre" aria-label={`Livre: marcar sessão, ${longo(d)}, ${t}`}><Mais size={16} /></button>}
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
}

// ---------- calendário de mês ----------
function Calendario({ month, setMonth, selected, onPick, hoje, sessions }) {
  const [y, m] = month.split('-').map(Number)
  const first = new Date(y, m - 1, 1)
  const lead = (first.getDay() + 6) % 7
  const n = new Date(y, m, 0).getDate()
  const cells = [...Array(lead).fill(null), ...Array.from({ length: n }, (_, i) => key(new Date(y, m - 1, i + 1)))]
  const busy = new Set(sessions.filter(ativa).map((s) => s.date))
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
const REPETE = { 'toda semana': 'weekly', 'a cada 15 dias': 'biweekly', '3 vezes por mês': 'custom' }
const NOME_REPETE = { weekly: 'semanal', biweekly: 'quinzenal', custom: 'vários dias' }

// Escolher paciente: com muitos cadastrados, mostra os atendidos mais recentemente e uma busca.
const POUCOS = 8
function EscolherPaciente({ patients, sessions, pid, onPick, onNovo }) {
  const [q, setQ] = useState('')
  const [todos, setTodos] = useState(false)
  const lista = patients.filter((p) => !p.archived || p.id === pid)
  const ultima = {}
  sessions.forEach((s) => { ultima[s.pid] = s.date + s.time })
  const muitos = lista.length > POUCOS
  let mostrar = lista
  if (q.trim()) mostrar = lista.filter((p) => semAcento(p.name).includes(semAcento(q)))
  else if (muitos && !todos) {
    const recentes = [...lista].sort((a, b) => (ultima[b.id] || '').localeCompare(ultima[a.id] || '')).slice(0, POUCOS)
    mostrar = lista.filter((p) => recentes.includes(p) || p.id === pid)
  }
  return (
    <>
      {muitos && <label className="search"><Lupa /><input aria-label="Buscar paciente" placeholder="Buscar" value={q} onChange={(e) => setQ(e.target.value)} /></label>}
      <div className="chips">
        {mostrar.map((x) => <button key={x.id} onClick={() => onPick(x.id)} aria-pressed={pid === x.id} className="chip">{rotulo(x, lista)}</button>)}
        {muitos && !q.trim() && !todos && <button onClick={() => setTodos(true)} className="chip add">Ver todos ({lista.length})</button>}
        <button onClick={onNovo} className="chip add">+ Novo</button>
      </div>
      {q.trim() && !mostrar.length && <p className="msg">Nenhum paciente encontrado.</p>}
    </>
  )
}

function Nova({ nav, hoje, sessions, patients, pName, api, go, back, setDay, fimNova, rascunhos }) {
  const orig = nav.replaces ? sessions.find((s) => s.id === nav.replaces) : null
  const d0 = nav.day || orig?.date || hoje
  const [f, set] = useRascunho(rascunhos, nav.k, () => ({
    pid: nav.pid || orig?.pid || null, rep: 'none', days: [d0], time: nav.time || orig?.time || null,
    mode: orig?.mode || 'Presencial', month: ym(d0), escopo: 'uma',
  }))
  const { pid, rep, days, time, mode, month, escopo } = f
  const [saving, setSaving] = useState(false)
  if (nav.replaces && !orig) return <p className="msg">Esta sessão não existe mais.</p>

  const pick = (d) => {
    if (rep === 'custom') set({ days: days.includes(d) ? (days.length > 1 ? days.filter((x) => x !== d) : days) : [...days, d].sort() })
    else set({ days: [d] })
  }
  const proximas = orig && orig.status !== 'faltou' ? proximasDaSerie(orig, sessions) : []
  const emSerie = escopo === 'serie' && proximas.length > 0
  const mudando = orig ? [orig, ...(emSerie ? proximas : [])] : []
  const ignorar = orig?.status === 'faltou' ? [] : mudando.map((s) => s.id)

  // Dias pedidos além do escolhido no calendário: os da repetição ou os da série que está mudando.
  let extras = []
  if (emSerie) { const n = diasEntre(orig.date, days[0]); extras = proximas.map((s) => ({ s, date: addDays(s.date, n) })) }
  else if (rep === 'weekly' || rep === 'biweekly') {
    const step = rep === 'weekly' ? 7 : 14
    const limit = ymAdd(ym(days[0]), 2) // até o fim do mês seguinte
    for (let k = addDays(days[0], step); ym(k) < limit; k = addDays(k, step)) extras.push({ date: k })
  }
  const ocupado = (d, h) => choques(sessions, d, h, ignorar)
  const choqueEscolhido = time ? days.flatMap((d) => ocupado(d, time)) : []
  const pulados = time ? extras.filter((x) => ocupado(x.date, time).length) : []
  const livres = extras.filter((x) => !pulados.includes(x))
  const finalDays = [...days, ...livres.map((x) => x.date)].sort()
  const p = patients.find((x) => x.id === pid)
  const nome = p ? rotulo(p, patients) : orig ? pName(orig.pid) : ''
  const ok = pid && time && !saving && !choqueEscolhido.length
  const sugestao = !orig && rep === 'none' ? REPETE[p?.freq] : null

  async function salvar() {
    if (!ok) return
    setSaving(true)
    const certo = orig
      ? await api.moveSessions([{ s: orig, date: days[0], time, mode }, ...livres.map((x) => ({ s: x.s, date: x.date, time, mode }))])
      : await api.addSessions(finalDays.map((d) => ({ pid, date: d, time, mode, price: Number(p?.price) || 0 })))
    if (!certo) { setSaving(false); return }
    api.feito(finalDays.length > 1 ? `${finalDays.length} sessões ${orig ? 'remarcadas' : 'marcadas'}` : orig ? 'Sessão remarcada' : 'Sessão marcada')
    setDay(days[0])
    fimNova()
  }

  return (
    <>
      {orig ? (
        <div className="group"><div className="row"><span className="row-main"><span className="row-title" style={{ fontWeight: 600 }}>{pName(orig.pid)}</span><span className="row-sub">Era {longo(orig.date)}, {orig.time}. {orig.status === 'faltou' ? 'A falta continua registrada nesse dia.' : 'Anotação, valor e pagamento vão junto.'}</span></span></div></div>
      ) : (
        <Section head="Paciente" foot={patients.length === 0 ? 'Nenhum paciente cadastrado ainda. Toque em "Novo" para cadastrar o primeiro.' : null}>
          <EscolherPaciente {...{ patients, sessions, pid }} onPick={(id) => set({ pid: id })} onNovo={() => go('pacienteForm', { fromNova: nav.k })} />
        </Section>
      )}
      {proximas.length > 0 && (
        <Section head="O que mudar">
          <Seg big label="O que mudar" value={escopo} onChange={(v) => set({ escopo: v })} options={[['uma', 'Só esta'], ['serie', `Esta e as próximas (${proximas.length})`]]} />
        </Section>
      )}
      {!orig && (
        <Section head="Repetição" foot={sugestao ? <>{nome}: {p.freq}. <button className="link" onClick={() => set({ rep: sugestao, days: [days[0]] })}>Usar repetição {NOME_REPETE[sugestao]}</button></> : null}>
          <Seg label="Repetição" value={rep} onChange={(k) => set({ rep: k, days: [days[0]] })} options={[['none', 'Uma vez'], ['weekly', 'Semanal'], ['biweekly', 'Quinzenal'], ['custom', 'Vários dias']]} />
        </Section>
      )}
      <Section head={rep === 'custom' ? 'Dias (toque em quantos quiser)' : 'Dia'}>
        <Calendario {...{ month, selected: days, onPick: pick, hoje, sessions }} setMonth={(m) => set({ month: m })} />
      </Section>
      <Section head="Horário">
        <div className="times">
          {HORAS.map((h) => <button key={h} disabled={days.some((d) => ocupado(d, h).length > 0)} onClick={() => set({ time: h })} aria-pressed={time === h} className="chip">{h}</button>)}
        </div>
        <div className="group" style={{ marginTop: 6 }}>
          <label className="row" style={{ justifyContent: 'space-between' }}>
            <span className="row-title">Outro horário</span>
            <input type="time" className="time-input" value={time && !HORAS.includes(time) ? time : ''} onChange={(e) => e.target.value && set({ time: e.target.value })} />
          </label>
        </div>
      </Section>
      <Section head="Modalidade">
        <Seg big label="Modalidade" value={mode} onChange={(v) => set({ mode: v })} options={[['Presencial', 'Presencial'], ['Online', 'Online']]} />
      </Section>
      {choqueEscolhido.length > 0 && <p role="alert" className="aviso-choque">Horário ocupado: {choqueEscolhido.map((s) => `${pName(s.pid)}, ${curto(s.date)} às ${s.time}`).join('; ')}. As sessões duram {DURACAO} minutos. Escolha outro dia ou horário.</p>}
      {!choqueEscolhido.length && pulados.length > 0 && <p role="alert" className="aviso-choque">{plural(pulados.length, 'dia já tem', 'dias já têm')} outro paciente nesse horário e {pulados.length > 1 ? 'vão ficar' : 'vai ficar'} {orig ? 'como estava' + (pulados.length > 1 ? 'm' : '') : 'de fora'}: {pulados.map((x) => curto(x.s?.date || x.date)).join(', ')}.</p>}
      <Section foot={<>
        {pid && time ? `${nome}, ${time}, ${finalDays.length === 1 ? 'no dia' : `${finalDays.length} sessões, nos dias`} ${finalDays.map(curto).join(', ')}.` : 'Escolha o paciente e o horário.'}
        {(rep === 'weekly' || rep === 'biweekly') && ' A repetição vai até o fim do mês seguinte; depois é só marcar de novo.'}
      </>}>
        <button onClick={salvar} disabled={!ok} className="btn primary">{saving ? 'Salvando…' : orig ? 'Salvar nova data' : finalDays.length > 1 ? `Salvar ${finalDays.length} sessões` : 'Salvar sessão'}</button>
        {orig && <button onClick={back} className="btn plain">Desistir</button>}
      </Section>
    </>
  )
}

// ---------- detalhe da sessão ----------
// Campo que salva sozinho: depois de uma pausa, ao sair do campo, ao trocar de tela e quando o app vai para segundo plano.
function useSalvarSozinho(valor, salvar) {
  const [texto, setTexto] = useState(valor)
  const [estado, setEstado] = useState('salvo')
  const pend = useRef(null)
  const salvarRef = useRef(salvar)
  useEffect(() => { salvarRef.current = salvar })
  const enviar = useRef(() => {
    if (pend.current == null) return
    const v = pend.current
    pend.current = null
    salvarRef.current(v).then((ok) => setEstado((e) => (pend.current != null ? e : ok ? 'salvo' : 'erro')))
  }).current
  // Mudou em outro aparelho e aqui não há nada por salvar: mostra o mais novo.
  useEffect(() => { if (pend.current == null) setTexto(valor) }, [valor])
  useEffect(() => { if (estado !== 'salvando') return; const t = setTimeout(enviar, 700); return () => clearTimeout(t) }, [texto, estado, enviar])
  useEffect(() => {
    const some = () => document.visibilityState === 'hidden' && enviar()
    document.addEventListener('visibilitychange', some); window.addEventListener('pagehide', enviar)
    return () => { document.removeEventListener('visibilitychange', some); window.removeEventListener('pagehide', enviar); enviar() }
  }, [enviar])
  return { texto, estado, enviar, mudar: (v) => { pend.current = v; setTexto(v); setEstado('salvando') } }
}

function CampoValor({ valor, onSalvar }) {
  const [txt, setTxt] = useState(() => mostrarValor(valor))
  const [visto, setVisto] = useState(valor)
  if (visto !== valor) { setVisto(valor); setTxt(mostrarValor(valor)) }
  const lido = lerValor(txt)
  const mudou = lido !== null && lido !== valor
  return (
    <>
      <label className="row"><span className="row-main row-title">Valor (R$)</span>
        <input className="valor-input num" inputMode="decimal" value={txt} aria-invalid={lido === null} onChange={(e) => setTxt(e.target.value)} onBlur={() => lido === null && setTxt(mostrarValor(valor))} />
        {mudou && <button type="button" className="btn tinted small" onPointerDown={(e) => e.preventDefault()} onClick={() => onSalvar(lido)}>Salvar</button>}
      </label>
      {lido === null && <div className="row"><span className="row-sub" role="alert" style={{ color: 'var(--danger)' }}>Digite só o valor, como 200 ou 200,50.</span></div>}
    </>
  )
}

function Detalhe({ cur, ...resto }) {
  return cur ? <DetalheSessao cur={cur} {...resto} /> : <p className="msg">Esta sessão não existe mais.</p>
}

function DetalheSessao({ cur, pat, pName, hoje, agora, sessions, api, go, back }) {
  const nota = useSalvarSozinho(cur.note || '', (note) => api.updateSession(cur.id, { note }))
  const [festa, setFesta] = useState(0)
  const [apagar, setApagar] = useState(false)
  const [ocupado, setOcupado] = useState(null)
  const p = pat[cur.pid]
  const valor = Number(cur.price ?? p?.price) || 0
  const proximas = proximasDaSerie(cur, sessions)
  const presenca = (v) => {
    // Voltar uma sessão desmarcada para a agenda só vale se ninguém foi encaixado no lugar.
    const outro = v !== 'desmarcou' && !ativa(cur) ? choques(sessions, cur.date, cur.time, [cur.id])[0] : null
    setOcupado(outro || null)
    if (outro) return
    api.updateSession(cur.id, { status: v, charge: v === 'faltou' ? cur.charge ?? !!cur.paid : null })
  }
  const pagar = (v) => {
    if (v && !cur.paid) { setFesta(Date.now()); navigator.vibrate?.(12) }
    if (v !== !!cur.paid) api.updateSession(cur.id, { paid: v, paidAt: v ? hoje : null })
  }
  const apagarLista = (list) => { nota.enviar(); api.deleteSessions(list.map((s) => (s.id === cur.id ? { ...cur, note: nota.texto } : s))); back() }
  const footPresenca = ocupado ? <span role="alert" style={{ color: 'var(--danger)' }}>O horário já foi ocupado por {pName(ocupado.pid)}. Use "Remarcar" para escolher outro.</span>
    : cur.status === 'desmarcou' ? 'Sessão desmarcada não é cobrada e o horário fica livre para encaixar outra pessoa. Se for remarcar, use "Remarcar" abaixo.'
      : !cur.status && terminou(cur, agora) ? 'Ainda sem registro. Enquanto isso, conta como se tivesse vindo.' : null
  return (
    <>
      <div className="group">
        <CampoValor valor={valor} onSalvar={(v) => { document.activeElement?.blur?.(); api.updateSession(cur.id, { price: v }) }} />
        <div className="row"><span className="row-main row-title">Modalidade</span><span className="row-value">{cur.mode}</span></div>
        {p && <button className="row" onClick={() => go('ficha', { pid: p.id })}><span className="row-main row-title" style={{ color: 'var(--accent)' }}>Ver ficha do paciente</span><Chev /></button>}
      </div>
      <Section head="Presença" foot={footPresenca}>
        <Seg big label="Presença" value={cur.status || null} onChange={presenca} options={[['veio', 'Veio'], ['faltou', 'Faltou'], ['desmarcou', 'Desmarcou']]} />
      </Section>
      {cur.status === 'faltou' && (
        <Section head="Cobrar esta falta?">
          <Seg big label="Cobrar esta falta?" value={!!cur.charge} onChange={(v) => api.updateSession(cur.id, { charge: v })} options={[[false, 'Não cobrar'], [true, 'Cobrar']]} />
        </Section>
      )}
      {(cobravel(cur) || cur.paid) && (
        <Section head="Pagamento" foot={credito(cur) ? 'Esta sessão foi paga, mas não será cobrada. O valor fica de crédito até você marcar como devolvido.' : null}>
          <Seg big label="Pagamento" value={!!cur.paid} onChange={pagar} options={credito(cur) ? [[true, 'Crédito'], [false, 'Devolvido']] : [[false, terminou(cur, agora) ? 'Pendente' : 'Ainda não pago'], [true, 'Pago']]} />
          {festa > 0 && cur.paid && <div key={festa} className="pago-ok" role="status"><CheckAnim size={20} /> Pagamento registrado</div>}
          {cur.paid && (
            <div className="group"><label className="row"><span className="row-main row-title">Pago em</span>
              <input type="date" className="time-input" value={diaPago(cur)} max={hoje} onChange={(e) => e.target.value && api.updateSession(cur.id, { paidAt: e.target.value })} />
            </label></div>
          )}
        </Section>
      )}
      <Section head="Como foi a sessão" right={<span aria-live="polite" style={{ color: nota.estado === 'salvo' ? 'var(--text2)' : nota.estado === 'erro' ? 'var(--danger)' : 'var(--accent)' }}>{{ salvo: 'Salvo', salvando: 'Salvando…', erro: 'Não salvou' }[nota.estado]}</span>}>
        <div className="group">
          <textarea className="note" aria-label="Como foi a sessão" value={nota.texto} onChange={(e) => nota.mudar(e.target.value)} onBlur={nota.enviar} placeholder="Escreva aqui suas anotações…" />
        </div>
      </Section>
      <div className="group">
        <button className="row action" onClick={() => go('nova', { replaces: cur.id, day: cur.date >= hoje ? cur.date : hoje })}>Remarcar</button>
        <button className="row danger" onClick={() => (proximas.length ? setApagar(true) : apagarLista([cur]))}>Apagar sessão</button>
      </div>
      {apagar && (
        <Sheet
          title="Apagar sessão"
          text={`Esta sessão se repete. Há mais ${plural(proximas.length, 'sessão marcada', 'sessões marcadas')} depois dela, sem pagamento nem anotação.`}
          actions={[{ t: 'Apagar só esta', danger: true, fn: () => apagarLista([cur]) }, { t: `Apagar esta e as próximas (${proximas.length})`, danger: true, fn: () => apagarLista([cur, ...proximas]) }]}
          onClose={() => setApagar(false)}
        />
      )}
    </>
  )
}

// ---------- pacientes ----------
function Pacientes({ patients, sessions, agora, go, cores }) {
  const [q, setQ] = useState('')
  const [verArquivados, setVerArquivados] = useState(false)
  const busca = semAcento(q)
  const achados = patients.filter((p) => semAcento(p.name).includes(busca))
  const list = achados.filter((p) => !p.archived)
  const arquivados = achados.filter((p) => p.archived)
  const linha = (p) => {
    const prox = p.archived ? null : sessions.find((s) => s.pid === p.id && presente(s) && !comecou(s, agora))
    return (
      <button key={p.id} onClick={() => go('ficha', { pid: p.id })} className="row inset">
        <Avatar nome={p.name} cor={cores[p.id]} />
        <span className="row-main">
          <span className="row-title">{p.name}</span>
          <span className="row-sub">{p.archived ? 'Arquivado' : p.freq}{prox ? ` · próxima: ${curto(prox.date)}, ${prox.time}` : ''}</span>
        </span>
        <Chev />
      </button>
    )
  }
  return (
    <>
      {patients.length > 5 && <label className="search"><Lupa /><input aria-label="Buscar paciente" placeholder="Buscar" value={q} onChange={(e) => setQ(e.target.value)} /></label>}
      {patients.length === 0 ? (
        <div className="empty">
          <Freud />
          Nenhum paciente ainda. Cadastre o primeiro para começar a marcar sessões.
          <button onClick={() => go('pacienteForm')} className="btn tinted">Cadastrar paciente</button>
        </div>
      ) : (
        <>
          {busca && !achados.length && <p className="msg" role="status">Nenhum paciente encontrado com "{q.trim()}".</p>}
          <div className="group">
            {list.map(linha)}
            <button onClick={() => go('pacienteForm')} className="row inset" style={{ color: 'var(--accent)' }}>
              <span className="avatar" style={{ background: 'transparent' }}><Mais /></span>
              <span className="row-title">Novo paciente</span>
            </button>
          </div>
          {arquivados.length > 0 && (
            <div className="group">
              <button className="row" aria-expanded={verArquivados || !!busca} onClick={() => setVerArquivados(!verArquivados)}><span className="row-main row-title">Arquivados</span><span className="row-value">{arquivados.length}</span></button>
              {(verArquivados || busca) && arquivados.map(linha)}
            </div>
          )}
        </>
      )}
    </>
  )
}

function PacienteForm({ nav, pat, api, setNav, back, sessions, agora, setStack, setAnim, rascunhos, stack }) {
  const old = nav.pid ? pat[nav.pid] : null
  const [f, set] = useRascunho(rascunhos, nav.k, () => ({ name: old?.name || '', phone: old?.phone || '', price: old ? mostrarValor(old.price) : '', freq: old?.freq || 'toda semana' }))
  const [saving, setSaving] = useState(false)
  const [reajuste, setReajuste] = useState(null)
  const valor = lerValor(f.price)
  const ok = f.name.trim().length > 1 && valor !== null && !saving
  const data = { name: f.name.trim(), phone: f.phone.trim(), price: valor, freq: f.freq }
  async function gravarVelho(lista) {
    setSaving(true)
    if (await api.updatePatient(old.id, data, lista)) { api.feito('Paciente salvo'); back() } else setSaving(false)
  }
  async function salvar() {
    if (!ok) return
    if (old) {
      const marcadas = valor === Number(old.price) ? [] : sessions.filter((s) => s.pid === old.id && ativa(s) && !s.paid && !comecou(s, agora) && Number(s.price) !== valor)
      if (marcadas.length) setReajuste(marcadas); else gravarVelho([])
      return
    }
    setSaving(true)
    const id = await api.addPatient(data)
    if (!id) { setSaving(false); return }
    api.feito('Paciente cadastrado')
    setAnim('pop')
    if (nav.fromNova) {
      // volta para "Nova sessão" do jeito que estava, já com o paciente escolhido
      if (rascunhos[nav.fromNova]) rascunhos[nav.fromNova] = { ...rascunhos[nav.fromNova], pid: id }
      setNav(stack[stack.length - 1]); setStack(stack.slice(0, -1))
    } else {
      setNav({ screen: 'ficha', pid: id })
    }
  }
  return (
    <>
      <div className="group">
        <label className="field"><span>Nome do paciente</span><input value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="Ex.: Ana Costa" autoComplete="off" autoCapitalize="words" /></label>
        <label className="field"><span>Telefone</span><input type="tel" value={f.phone} onChange={(e) => set({ phone: e.target.value })} placeholder="(11) 99999-9999" /></label>
        <label className="field"><span>Valor da sessão (R$)</span><input inputMode="decimal" value={f.price} onChange={(e) => set({ price: e.target.value })} placeholder="200" aria-invalid={valor === null} /></label>
      </div>
      {valor === null && <p role="alert" className="msg" style={{ color: 'var(--danger)' }}>Não entendi o valor. Digite como 200, 200,50 ou 1.200,00.</p>}
      <Section head="Frequência">
        <div className="group" role="radiogroup" aria-label="Frequência">
          {['toda semana', 'a cada 15 dias', '3 vezes por mês', 'sem frequência fixa'].map((x) => (
            <button key={x} role="radio" aria-checked={f.freq === x} onClick={() => set({ freq: x })} className="row">
              <span className="row-title">{x[0].toUpperCase() + x.slice(1)}</span>{f.freq === x && <Certo />}
            </button>
          ))}
        </div>
      </Section>
      <button onClick={salvar} disabled={!ok} className="btn primary">{saving ? 'Salvando…' : 'Salvar paciente'}</button>
      {reajuste && (
        <Sheet
          title={`Novo valor: ${brl(valor)}`}
          text={`${old.name} já tem ${plural(reajuste.length, 'sessão marcada', 'sessões marcadas')} com o valor antigo.`}
          actions={[{ t: `Mudar também ${reajuste.length > 1 ? 'nas marcadas' : 'na marcada'}`, fn: () => gravarVelho(reajuste) }, { t: 'Só nas que eu marcar depois', fn: () => gravarVelho([]) }]}
          onClose={() => setReajuste(null)}
        />
      )}
    </>
  )
}

function Ficha({ p, pat, sessions, agora, hoje, go, api, setNav, setStack, setAnim }) {
  const [folha, setFolha] = useState(null)
  if (!p) return <p className="msg">Paciente não encontrado.</p>
  const hist = sessions.filter((s) => s.pid === p.id).slice().reverse()
  const devendo = hist.filter((s) => devida(s, agora))
  const creditos = hist.filter(credito)
  const soma = (l) => brl(l.reduce((t, s) => t + valorDe(s, pat), 0))
  const futuras = hist.filter((s) => ativa(s) && !comecou(s, agora))
  const fechar = (fn) => () => { fn(); setAnim('fade'); setStack([]); setNav({ screen: 'pacientes' }) }
  return (
    <>
      <div className="group">
        {p.phone
          ? <a className="row" href={`tel:${p.phone.replace(/[^\d+]/g, '')}`}><span className="row-main row-title">Telefone</span><span className="row-value" style={{ color: 'var(--accent)' }}>{p.phone}</span></a>
          : <div className="row"><span className="row-main row-title">Telefone</span><span className="row-value">Sem telefone</span></div>}
        <div className="row"><span className="row-main row-title">Valor por sessão</span><span className="row-value num">{brl(p.price)}</span></div>
        <div className="row"><span className="row-main row-title">Frequência</span><span className="row-value">{p.freq}</span></div>
        {devendo.length > 0 && <div className="row"><span className="row-title">Pendente</span><span className="row-value num" style={{ color: 'var(--warn-fg)', fontWeight: 600, marginLeft: 'auto' }}>{plural(devendo.length, 'sessão', 'sessões')} · {soma(devendo)}</span></div>}
        {creditos.length > 0 && <div className="row"><span className="row-title">Crédito</span><span className="row-value num" style={{ color: 'var(--ok-fg)', fontWeight: 600, marginLeft: 'auto' }}>{plural(creditos.length, 'sessão', 'sessões')} · {soma(creditos)}</span></div>}
      </div>
      {p.archived
        ? <Section foot="Paciente arquivado: não aparece ao marcar sessão. O histórico continua guardado."><button onClick={() => api.reactivatePatient(p.id)} className="btn primary">Reativar paciente</button></Section>
        : <div className="btn-row">
          <button onClick={() => go('nova', { pid: p.id, day: hoje })} className="btn primary">Marcar sessão</button>
          <button onClick={() => go('pacienteForm', { pid: p.id })} className="btn tinted">Editar</button>
        </div>}
      <Section head="Sessões">
        {hist.length === 0 ? <div className="group"><div className="row"><span className="row-sub">Nenhuma sessão marcada ainda.</span></div></div> : (
          <div className="group">
            {hist.map((s) => (
              <button key={s.id} onClick={() => go('detalhe', { sid: s.id })} className="row" style={{ alignItems: 'flex-start' }}>
                <span className="row-main">
                  <span className="row-title num" style={{ fontWeight: 600 }}>{wd(s.date)}, {curto(s.date)} · {s.time}</span>
                  <span className="row-sub" style={{ whiteSpace: 'pre-line', overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', lineHeight: 1.4 }}>{s.note || (comecou(s, agora) ? 'Sem anotação' : 'Sessão futura')}</span>
                </span>
                <Badge s={s} agora={agora} />
              </button>
            ))}
          </div>
        )}
      </Section>
      <div className="group">
        {p.archived
          ? <button className="row danger" onClick={() => setFolha('excluir')}>Excluir de vez</button>
          : <button className="row action" onClick={() => setFolha('arquivar')}>Arquivar paciente</button>}
      </div>
      {folha === 'arquivar' && (
        <Sheet
          title={`Arquivar ${p.name}?`}
          text={`O nome, as anotações e os pagamentos continuam guardados.${futuras.length ? ` ${futuras.length > 1 ? `As ${futuras.length} sessões futuras saem` : 'A sessão futura sai'} da agenda.` : ''}`}
          actions={[{ t: 'Arquivar paciente', fn: fechar(() => api.archivePatient(p)) }]}
          onClose={() => setFolha(null)}
        />
      )}
      {folha === 'excluir' && (
        <Sheet
          title={`Excluir ${p.name} de vez?`}
          text={`${hist.length ? `Apaga também ${plural(hist.length, 'sessão', 'sessões')}, com anotações e pagamentos.` : 'Apaga o cadastro.'} Não dá para desfazer. O Conselho de Psicologia pede guardar os registros por pelo menos 5 anos.`}
          actions={[{ t: 'Excluir de vez', danger: true, fn: fechar(() => api.deletePatient(p.id)) }]}
          onClose={() => setFolha(null)}
        />
      )}
    </>
  )
}

// ---------- pagamentos ----------
const valorDe = (s, pat) => Number(s.price ?? pat[s.pid]?.price) || 0

function Pagamentos({ payMonth, setPayMonth, sessions, pat, pName, cores, hoje, agora, api, go }) {
  const doMes = sessions.filter((s) => ym(s.date) === payMonth)
  const feitas = doMes.filter((s) => cobravel(s) && terminou(s, agora))
  const futuras = doMes.filter((s) => presente(s) && !s.paid && !terminou(s, agora))
  const nFaltas = doMes.filter((s) => s.status === 'faltou').length
  const nDesm = doMes.filter((s) => s.status === 'desmarcou').length
  const soma = (l) => l.reduce((t, s) => t + valorDe(s, pat), 0)
  // Recebido é o dinheiro que entrou no mês; as dívidas são de todos os meses, para nenhuma ficar esquecida.
  const rec = soma(sessions.filter((s) => s.paid && ym(diaPago(s)) === payMonth))
  const dividas = sessions.filter((s) => devida(s, agora))
  const creditos = sessions.filter(credito)
  // A barra compara só as sessões do mês: quanto do que já aconteceu está pago.
  const parteRecebida = soma(feitas) ? soma(feitas.filter((s) => s.paid)) / soma(feitas) : 0
  const porP = {}
  dividas.forEach((s) => { (porP[s.pid] = porP[s.pid] || []).push(s) })
  const [dir, setDir] = useState('')
  const mudar = (k) => { setDir(k > 0 ? 'slide-next' : 'slide-prev'); setPayMonth(ymAdd(payMonth, k)) }
  const [aberto, setAberto] = useState(null)
  // Quem acabou de pagar fica um instante na lista com um check, e some deslizando.
  const [pagos, setPagos] = useState({})
  const [pulso, setPulso] = useState(0)
  const marcarPago = (pid, l) => {
    if (l.length === porP[pid].length) {
      setPagos((x) => ({ ...x, [pid]: { l } }))
      setTimeout(() => setPagos((x) => { const n = { ...x }; delete n[pid]; return n }), 1300)
    }
    setPulso(Date.now())
    api.payMany(l.map((s) => s.id), primeiro(pName(pid)))
  }
  const quem = [...new Set([...Object.keys(porP), ...Object.keys(pagos)])].sort((a, b) => pName(a).localeCompare(pName(b), 'pt-BR'))
  // Dívida de outro ano mostra o ano, para não confundir.
  const quando = (d) => curto(d) + (d.slice(0, 4) === hoje.slice(0, 4) ? '' : ` ${d.slice(0, 4)}`)
  return (
    <>
      <div className="week-head">
        <strong style={{ fontSize: 17 }}>{ymNome(payMonth)}</strong>
        <div style={{ display: 'flex' }}>
          <button onClick={() => mudar(-1)} aria-label="Mês anterior" className="nav-btn"><Seta /></button>
          <button onClick={() => mudar(1)} aria-label="Próximo mês" className="nav-btn"><Seta dir="r" /></button>
        </div>
      </div>
      <div key={payMonth} className={dir}>
        <Section foot={<>
          Recebido é o que foi pago neste mês. A receber soma todos os meses. {ymNome(payMonth).split(' ')[0]}: {plural(feitas.length, 'sessão realizada ou cobrada', 'sessões realizadas ou cobradas')}
          {futuras.length ? `, ${plural(futuras.length, 'ainda por vir', 'ainda por vir')} (mais ${brl(soma(futuras))})` : ''}{nFaltas ? `, ${plural(nFaltas, 'falta', 'faltas')}` : ''}{nDesm ? `, ${plural(nDesm, 'desmarcação', 'desmarcações')}` : ''}.
        </>}>
          <div key={pulso} className={'caixa' + (pulso ? ' pulso' : '')}>
            <div className="caixa-nums">
              <span><small>Recebido</small><b><Contador value={rec} fmt={brl} /></b></span>
              <span><small>A receber</small><b><Contador value={soma(dividas)} fmt={brl} /></b></span>
            </div>
            <div className="caixa-barra" aria-hidden="true"><i style={{ width: `${parteRecebida * 100}%` }} /></div>
          </div>
        </Section>
      </div>
      <Section head="Quem está devendo">
        <div className="group">
          {quem.map((pid) => {
            const pago = pagos[pid] && !porP[pid]
            const l = porP[pid] || pagos[pid].l
            const varias = l.length > 1 && !pago
            return (
              <Fragment key={pid}>
                <div className={'row' + (pago ? ' saindo' : '')}>
                  <Avatar nome={pName(pid)} cor={cores[pid]} />
                  <button className="row-main" style={{ textAlign: 'left' }} disabled={!varias} aria-expanded={varias ? aberto === pid : undefined} onClick={() => setAberto(aberto === pid ? null : pid)}>
                    <span className="row-title" style={{ fontWeight: 600 }}>{pName(pid)}</span>
                    <span className="row-sub">{plural(l.length, 'sessão', 'sessões')} ({l.map((s) => quando(s.date)).join(', ')}) · {brl(soma(l))}</span>
                    {varias && <span className="row-sub" style={{ color: 'var(--accent)' }}>{aberto === pid ? 'Fechar' : 'Pagou só uma parte?'}</span>}
                  </button>
                  {pago
                    ? <span className="pago-ok"><CheckAnim size={22} /> Pago</span>
                    : <button onClick={() => marcarPago(pid, l)} className="btn tinted small">{varias ? 'Pagou tudo' : 'Marcar pago'}</button>}
                </div>
                {varias && aberto === pid && l.map((s) => (
                  <div key={s.id} className="row sub-linha">
                    <span className="row-main row-sub num">{quando(s.date)}, {s.time} · {brl(valorDe(s, pat))}</span>
                    <button onClick={() => marcarPago(pid, [s])} className="btn tinted small" aria-label={`Marcar pago: ${pName(pid)}, ${quando(s.date)}`}>Pago</button>
                  </div>
                ))}
              </Fragment>
            )
          })}
          {quem.length === 0 && <div className="row"><span className="row-title" style={{ color: 'var(--ok-fg)', fontSize: 15 }}>Ninguém está devendo.</span></div>}
        </div>
      </Section>
      {creditos.length > 0 && (
        <Section head="Créditos" foot="Sessões pagas que foram desmarcadas ou não serão cobradas. Toque para marcar como devolvido.">
          <div className="group">
            {creditos.map((s) => <button key={s.id} className="row" onClick={() => go('detalhe', { sid: s.id })}><span className="row-main"><span className="row-title" style={{ fontWeight: 600 }}>{pName(s.pid)}</span><span className="row-sub">{quando(s.date)} · {brl(valorDe(s, pat))}</span></span><Chev /></button>)}
          </div>
        </Section>
      )}
    </>
  )
}
