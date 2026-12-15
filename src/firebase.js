import { initializeApp } from 'firebase/app'
import { getAuth, connectAuthEmulator } from 'firebase/auth'
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator } from 'firebase/firestore'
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
