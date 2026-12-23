// Código de 4 números que esconde o app neste aparelho. Protege de quem pega o celular desbloqueado;
// não embaralha os dados guardados. Quem esquecer o código sai da conta e entra de novo com a senha.
const CHAVE = 'diva-bloqueio'
const ler = () => { try { return JSON.parse(localStorage.getItem(CHAVE)) } catch { return null } }
const gravar = (v) => localStorage.setItem(CHAVE, JSON.stringify(v))
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
async function resumo(codigo, sal) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(codigo), 'PBKDF2', false, ['deriveBits'])
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(sal), iterations: 200000 }, k, 256))
}

export const temBloqueio = () => !!ler()?.hash
export const tirarBloqueio = () => localStorage.removeItem(CHAVE)
export async function criarBloqueio(codigo) {
  const sal = hex(crypto.getRandomValues(new Uint8Array(16)))
  gravar({ sal, hash: await resumo(codigo, sal), erros: 0, ate: 0 })
}
// Depois de 5 erros seguidos, espera 1 minuto a cada nova tentativa errada.
export async function conferir(codigo) {
  const b = ler()
  if (!b) return { ok: true }
  if (Date.now() < b.ate) return { ok: false, espera: Math.ceil((b.ate - Date.now()) / 1000) }
  if (await resumo(codigo, b.sal) === b.hash) { gravar({ ...b, erros: 0, ate: 0 }); return { ok: true } }
  const erros = b.erros + 1
  gravar({ ...b, erros, ate: erros >= 5 ? Date.now() + 60000 : 0 })
  return { ok: false, espera: erros >= 5 ? 60 : 0 }
}
