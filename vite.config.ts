import path from 'node:path'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Publicado em https://luizinnk.github.io/finora/
export default defineConfig({
  base: '/finora/',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'FINORA — gestão financeira pessoal',
        short_name: 'FINORA',
        description: 'Seu assistente financeiro pessoal.',
        lang: 'pt-BR',
        theme_color: '#0b0f0e',
        background_color: '#0b0f0e',
        display: 'standalone',
        start_url: '/finora/',
        scope: '/finora/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      // o perfil do iPhone precisa vir da rede (não pode ser trocado pela página do app)
      workbox: {
        navigateFallback: '/finora/index.html', navigateFallbackDenylist: [/\.mobileconfig$/, /\.shortcut$/], globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        importScripts: ['push-sw.js'], // lembretes do servidor (push)
      },
    }),
  ],
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
})
