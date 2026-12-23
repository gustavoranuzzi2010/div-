import { useEffect, useRef, useState } from 'react'
import { Chev, Section, Sheet } from './ui.jsx'
import { key, plural } from './regras.js'
import { entregar, gerarCopia, gerarPlanilha, lerCopia } from './copia.js'
import { conferir, criarBloqueio, temBloqueio, tirarBloqueio } from './bloqueio.js'
import { sairDaConta } from './firebase.js'

// ---------- conta, bloqueio e cópia de segurança ----------
export function Ajustes({ patients, sessions, pName, api, agora }) {
  const [folha, setFolha] = useState(null)
  const [msg, setMsg] = useState('')
  const [bloqueio, setBloqueio] = useState(temBloqueio)
  const [criando, setCriando] = useState(false)
  const [saindo, setSaindo] = useState(false)
  const arquivo = useRef(null)
  const dia = key(agora)
  const sair = async (forcar) => {
    setSaindo(true)
    if (await sairDaConta(forcar)) return // a página recarrega sozinha
    setSaindo(false); setFolha('pendente')
  }
  const abrirArquivo = async (e) => {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    const copia = lerCopia(await file.text())
    if (!copia) { setMsg('Este arquivo não é uma cópia de segurança do Divã.'); return }
    const r = api.restaurar(copia)
    if (!r.ps && !r.ss) { setMsg('Tudo o que está nessa cópia já está no app.'); return }
    setMsg(''); setFolha(r)
  }
  return (
    <>
      <Section head="Cópia de segurança" foot={msg || 'A cópia completa serve para recuperar dados apagados. A planilha abre no Excel. As duas contêm nomes e anotações dos pacientes: guarde em lugar seguro.'}>
        <div className="group">
          <button className="row" onClick={() => entregar(gerarCopia(patients, sessions, dia))}><span className="row-main row-title">Baixar cópia completa</span><Chev /></button>
          <button className="row" onClick={() => entregar(gerarPlanilha(sessions, pName, dia))}><span className="row-main row-title">Baixar planilha</span><Chev /></button>
          <button className="row" onClick={() => arquivo.current.click()}><span className="row-main row-title">Recuperar de uma cópia</span><Chev /></button>
        </div>
        <input ref={arquivo} type="file" accept=".json,application/json" hidden onChange={abrirArquivo} />
      </Section>
      <Section head="Bloqueio" foot="Pede 4 números ao abrir o app e depois de 1 minuto fora dele. Vale só neste aparelho. Se esquecer, saia da conta e entre de novo com a senha.">
        {criando ? <CriarCodigo onFim={(ok) => { setCriando(false); setBloqueio(ok || temBloqueio()) }} /> : (
          <div className="group">
            {bloqueio
              ? <button className="row danger" onClick={() => { tirarBloqueio(); setBloqueio(false) }}>Desligar bloqueio</button>
              : <button className="row action" onClick={() => setCriando(true)}>Ligar bloqueio com código</button>}
          </div>
        )}
      </Section>
      <Section head="Conta" foot="Sair apaga deste aparelho os dados guardados. Eles continuam na sua conta.">
        <div className="group"><button className="row danger" disabled={saindo} onClick={() => setFolha('sair')}>{saindo ? 'Saindo…' : 'Sair da conta'}</button></div>
      </Section>
      {folha === 'sair' && <Sheet title="Sair da conta?" text="Para entrar de novo, vai precisar do e-mail e da senha." actions={[{ t: 'Sair', danger: true, fn: () => sair(false) }]} onClose={() => setFolha(null)} />}
      {folha === 'pendente' && <Sheet title="Há mudanças que ainda não foram enviadas" text="Conecte à internet e espere um pouco antes de sair. Se sair agora, essas mudanças se perdem." actions={[{ t: 'Sair e perder as mudanças', danger: true, fn: () => sair(true) }]} onClose={() => setFolha(null)} />}
      {folha?.aplicar && (
        <Sheet
          title="Recuperar da cópia?"
          text={`Voltam para o app ${plural(folha.ps, 'paciente', 'pacientes')} e ${plural(folha.ss, 'sessão', 'sessões')} que estão na cópia e não estão mais aqui. O que já existe não muda.`}
          actions={[{ t: 'Recuperar', fn: async () => { if (await folha.aplicar()) api.feito('Dados recuperados') } }]}
          onClose={() => setFolha(null)}
        />
      )}
    </>
  )
}

function CampoCodigo({ value, onChange, label, disabled }) {
  return <input className="codigo" type="password" inputMode="numeric" autoComplete="off" maxLength={4} aria-label={label} placeholder="••••" autoFocus disabled={disabled} value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 4))} />
}

function CriarCodigo({ onFim }) {
  const [primeiro, setPrimeiro] = useState(null)
  const [v, setV] = useState('')
  const [erro, setErro] = useState('')
  const mudar = async (t) => {
    setV(t)
    if (t.length < 4) return
    if (primeiro === null) { setPrimeiro(t); setV(''); setErro(''); return }
    if (primeiro !== t) { setPrimeiro(null); setV(''); setErro('Os códigos não bateram. Comece de novo.'); return }
    await criarBloqueio(t)
    onFim(true)
  }
  return (
    <div className="group codigo-caixa">
      <p className="msg">{erro || (primeiro === null ? 'Escolha 4 números' : 'Digite de novo para confirmar')}</p>
      <CampoCodigo key={primeiro === null ? 'a' : 'b'} label={primeiro === null ? 'Novo código' : 'Confirmar código'} value={v} onChange={mudar} />
      <button className="btn plain" onClick={() => onFim(false)}>Cancelar</button>
    </div>
  )
}

// Cobre o app até digitarem o código. O que estava aberto continua montado por baixo, sem poder ser tocado.
export function Bloqueio({ children }) {
  const [fechado, setFechado] = useState(temBloqueio)
  const [v, setV] = useState('')
  const [msg, setMsg] = useState('')
  const [sair, setSair] = useState(false)
  useEffect(() => {
    let saiu = 0
    const f = () => {
      if (document.visibilityState === 'hidden') saiu = Date.now()
      else if (saiu && Date.now() - saiu > 60000 && temBloqueio()) { setV(''); setMsg(''); setFechado(true) }
    }
    document.addEventListener('visibilitychange', f)
    return () => document.removeEventListener('visibilitychange', f)
  }, [])
  const mudar = async (t) => {
    setV(t)
    if (t.length < 4) return
    const r = await conferir(t)
    setV('')
    if (r.ok) { setFechado(false); setMsg('') } else setMsg(r.espera ? `Muitas tentativas. Espere ${r.espera} segundos.` : 'Código errado.')
  }
  return (
    <>
      <div className="coberto" inert={fechado} style={fechado ? { visibility: 'hidden' } : undefined}>{children}</div>
      {fechado && (
        <div className="tranca" role="dialog" aria-modal="true" aria-label="App bloqueado">
          <img src={`${import.meta.env.BASE_URL}freud-192.png`} alt="" width="72" height="72" />
          <p className="msg" role="status">{msg || 'Digite seu código'}</p>
          <CampoCodigo label="Código" value={v} onChange={mudar} />
          <button className="btn plain" onClick={() => setSair(true)}>Esqueci o código</button>
          {sair && <Sheet title="Esqueceu o código?" text="Saia da conta e entre de novo com seu e-mail e senha. Mudanças feitas sem internet e ainda não enviadas se perdem." actions={[{ t: 'Sair da conta', danger: true, fn: () => sairDaConta(true) }]} onClose={() => setSair(false)} />}
        </div>
      )}
    </>
  )
}
