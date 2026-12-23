// Cópia de segurança: baixar tudo num arquivo, baixar uma planilha e ler o arquivo de volta.
import { brl, credito, diaPago } from './regras.js'

const LIMPAR = ({ createdAt: _criada, ...resto }) => resto // a data de criação do servidor não vai para o arquivo

export function gerarCopia(patients, sessions, dia) {
  return new File([JSON.stringify({ app: 'diva', versao: 1, dia, patients: patients.map(LIMPAR), sessions: sessions.map(LIMPAR) }, null, 1)], `diva-copia-${dia}.json`, { type: 'application/json' })
}

export function gerarPlanilha(sessions, pName, dia) {
  // Texto que começa com = + - @ viraria fórmula na planilha; a aspa simples evita.
  const cel = (v) => { let t = String(v ?? ''); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return `"${t.replace(/"/g, '""')}"` }
  const presenca = { veio: 'Veio', faltou: 'Faltou', desmarcou: 'Desmarcou' }
  const linhas = sessions.map((s) => [s.date.split('-').reverse().join('/'), s.time, pName(s.pid), s.mode, presenca[s.status] || '', brl(s.price), credito(s) ? 'Crédito' : s.paid ? 'Pago' : '', s.paid ? diaPago(s).split('-').reverse().join('/') : '', s.note])
  const csv = [['Data', 'Hora', 'Paciente', 'Modalidade', 'Presença', 'Valor', 'Pagamento', 'Pago em', 'Anotação'], ...linhas].map((l) => l.map(cel).join(';')).join('\r\n')
  return new File(['\ufeff' + csv], `diva-sessoes-${dia}.csv`, { type: 'text/csv' })
}

// No celular abre o menu de compartilhar (Arquivos, e-mail…); no computador baixa direto.
export async function entregar(file) {
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true } catch (e) { if (e?.name === 'AbortError') return false }
  }
  const url = URL.createObjectURL(file)
  const a = Object.assign(document.createElement('a'), { href: url, download: file.name })
  document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
  return true
}

const texto = (v) => typeof v === 'string'
const idOk = (v) => texto(v) && v.length > 0 && !v.includes('/')
// Devolve null quando o arquivo não é uma cópia do Divã ou está estragado.
export function lerCopia(json) {
  let d
  try { d = JSON.parse(json) } catch { return null }
  if (d?.app !== 'diva' || !Array.isArray(d.patients) || !Array.isArray(d.sessions)) return null
  const ok = d.patients.every((p) => idOk(p?.id) && texto(p.name)) &&
    d.sessions.every((s) => idOk(s?.id) && idOk(s.pid) && /^\d{4}-\d\d-\d\d$/.test(s.date) && /^\d\d:\d\d$/.test(s.time))
  return ok ? { patients: d.patients, sessions: d.sessions } : null
}
