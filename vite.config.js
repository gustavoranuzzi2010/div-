import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: './',
  plugins: [
    react(),
    // Guarda o app no aparelho para ele abrir mesmo sem internet.
    // Os dados (pacientes e sessões) ficam guardados pelo próprio Firebase.
    VitePWA({
      registerType: 'autoUpdate', // versão nova entra sozinha na próxima vez que o app abrir
      injectRegister: 'script',
      manifest: false, // usa o public/manifest.webmanifest que já existe
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,webmanifest}'],
        ignoreURLParametersMatching: [/^v$/, /^utm_/],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
})
