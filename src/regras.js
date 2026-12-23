// Regras do app sem nada de tela: datas, horários, choque de agenda, valores e pagamentos.

export const WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
export const WDL = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
export const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const MES3 = MES.map((m) => m.slice(0, 3))
export const pad = (n) => String(n).padStart(2, '0')
export const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m }
export const fromMin = (n) => `${pad(Math.floor(n / 60))}:${pad(n % 60)}`

// Sessões de 50 minutos, uma atrás da outra: manhã a partir de 7h20, pausa ao meio-dia, tarde a partir de 13h30.
export const DURACAO = 50
function grade(inicio, ultimoInicio) {
  const out = []
  for (let t = toMin(inicio); t <= toMin(ultimoInicio); t += DURACAO) out.push(fromMin(t))
  return out
}
export const HORAS = [...grade('07:20', '11:30'), ...grade('13:30', '19:20')]

export const faltam = (n) => (n < 60 ? `em ${n} min` : `em ${Math.floor(n / 60)}h${n % 60 ? pad(n % 60) : ''}`)
export const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const parse = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d) }
export const addDays = (k, n) => { const d = parse(k); d.setDate(d.getDate() + n); return key(d) }
export const diasEntre = (a, b) => Math.round((parse(b) - parse(a)) / 86400000)
export const monday = (k) => addDays(k, -((parse(k).getDay() + 6) % 7))
export const wd = (k) => WD[parse(k).getDay()]
export const curto = (k) => { const d = parse(k); return `${d.getDate()} ${MES3[d.getMonth()]}` }
export const longo = (k) => { const d = parse(k); return `${wd(k)}, ${d.getDate()} de ${MES[d.getMonth()]}` }
export const ym = (k) => k.slice(0, 7)
export const ymAdd = (s, n) => { const [y, m] = s.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}` }
export const ymNome = (s) => { const [y, m] = s.split('-').map(Number); return `${MES[m - 1][0].toUpperCase()}${MES[m - 1].slice(1)} de ${y}` }
export const byTime = (a, b) => (a.date + a.time).localeCompare(b.date + b.time)
export const minutos = (agora) => agora.getHours() * 60 + agora.getMinutes()

// ---------- texto e valores ----------
export const primeiro = (nome) => (nome || '').trim().split(/\s+/)[0]
export const iniciais = (nome) => (nome || '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('')
export const semAcento = (t) => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
export const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`
export const brl = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
// Entende "200", "200,50", "1.200,00", "1.200" e "R$ 200". Vazio vale 0; texto que não é valor devolve null.
export function lerValor(txt) {
  let t = String(txt ?? '').replace(/R\$|\s/g, '')
  if (!t) return 0
  if (t.includes(',')) {
    if (!/^(\d+|\d{1,3}(\.\d{3})+),\d{0,2}$/.test(t)) return null
    t = t.replace(/\./g, '').replace(',', '.')
  } else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '')
  return /^\d+(\.\d{0,2})?$/.test(t) ? Number(t) : null
}
export const mostrarValor = (v) => (Number.isInteger(Number(v)) ? String(Number(v)) : Number(v).toFixed(2).replace('.', ','))
// Primeiro nome; quando há outro paciente com o mesmo, mostra o nome inteiro.
export const rotulo = (p, todos) => (todos.some((x) => x.id !== p.id && semAcento(primeiro(x.name)) === semAcento(primeiro(p.name))) ? p.name : primeiro(p.name))

// ---------- presença ----------
// Sem status = ainda não registrado (depois da hora, conta como se tivesse vindo). 'veio', 'faltou' (só é cobrada
// se charge = true) e 'desmarcou' (nunca é cobrada, e o horário fica livre).
export const presente = (s) => !s.status || s.status === 'veio'
export const cobravel = (s) => presente(s) || (s.status === 'faltou' && s.charge === true)
export const ativa = (s) => s.status !== 'desmarcou'

export const terminou = (s, agora) => { const h = key(agora); return s.date < h || (s.date === h && toMin(s.time) + DURACAO <= minutos(agora)) }
export const comecou = (s, agora) => { const h = key(agora); return s.date < h || (s.date === h && toMin(s.time) <= minutos(agora)) }

// ---------- pagamentos ----------
export const devida = (s, agora) => cobravel(s) && !s.paid && terminou(s, agora)
// Pago, mas a sessão não aconteceu nem é cobrada: o dinheiro fica de crédito até ser devolvido.
export const credito = (s) => !!s.paid && !cobravel(s)
// Pagamentos antigos não têm data; nesses vale o dia da sessão.
export const diaPago = (s) => s.paidAt || s.date

export function payInfo(s, agora) {
  if (credito(s)) return { t: 'Crédito', c: 'ok' }
  if (s.status === 'desmarcou') return { t: 'Desmarcou', c: 'mute' }
  if (s.status === 'faltou' && !s.charge) return { t: 'Faltou', c: 'bad' }
  if (s.paid) return { t: s.status === 'faltou' ? 'Falta paga' : 'Pago', c: 'ok' }
  if (s.status === 'faltou') return { t: 'Falta a pagar', c: 'warn' }
  if (terminou(s, agora)) return { t: 'Pendente', c: 'warn' }
  return { t: 'Agendada', c: 'tint' }
}

// ---------- agenda ----------
export const chocam = (a, b) => Math.abs(toMin(a) - toMin(b)) < DURACAO
// Sessões que ocupam o horário naquele dia (desmarcadas não contam).
export const choques = (sessions, date, time, ignorar = []) => sessions.filter((s) => s.date === date && ativa(s) && !ignorar.includes(s.id) && chocam(s.time, time))

// As próximas da mesma repetição, fora as que já têm pagamento ou anotação. Sessões antigas não guardam a série:
// nelas vale o mesmo paciente, no mesmo dia da semana e horário.
export const proximasDaSerie = (s, sessions) => sessions.filter((x) => x.id !== s.id && x.date > s.date && !x.status && !x.paid && !x.note &&
  (s.serie ? x.serie === s.serie : !x.serie && x.pid === s.pid && x.time === s.time && wd(x.date) === wd(s.date)))
