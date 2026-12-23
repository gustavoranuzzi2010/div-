import { initializeApp } from 'firebase/app'
import { getAuth, connectAuthEmulator, signOut } from 'firebase/auth'
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator, waitForPendingWrites, terminate, clearIndexedDbPersistence } from 'firebase/firestore'
import { firebaseConfig } from './config.js'

// Modo de teste local (só usado no desenvolvimento, nunca no site publicado).
const EMU = import.meta.env.VITE_EMU === '1'
const cfg = EMU ? { apiKey: 'demo', authDomain: 'demo-diva.firebaseapp.com', projectId: 'demo-diva', appId: 'demo' } : firebaseConfig

export const configured = EMU || !String(firebaseConfig.apiKey).startsWith('COLE')
export const app = configured ? initializeApp(cfg) : null
export const auth = configured ? getAuth(app) : null
export const db = configured
  ? initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) })
  : null
if (EMU) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
}

// Apaga os dados guardados no aparelho. Se outra aba estiver usando, tenta de novo na próxima abertura.
const LIMPAR = 'diva-limpar'
if (db && localStorage.getItem(LIMPAR)) clearIndexedDbPersistence(db).then(() => localStorage.removeItem(LIMPAR)).catch(() => {})

// Sai da conta e limpa o aparelho. Devolve false, sem sair, se há mudança que ainda não chegou ao servidor.
export async function sairDaConta(forcar) {
  if (!forcar) {
    const enviado = await Promise.race([waitForPendingWrites(db).then(() => true, () => false), new Promise((r) => { setTimeout(() => r(false), 4000) })])
    if (!enviado) return false
  }
  localStorage.setItem(LIMPAR, '1')
  localStorage.removeItem('diva-bloqueio')
  await signOut(auth)
  try { await terminate(db); await clearIndexedDbPersistence(db); localStorage.removeItem(LIMPAR) } catch { /* fica para a próxima abertura */ }
  location.reload()
  return true
}
