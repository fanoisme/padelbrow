import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: '/padelbrow/',
  plugins: [
    vue(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'PADEL BROW',
        short_name: 'PADEL BROW',
        description: 'Organize padel meets, matches, and competitions with your club.',
        theme_color: '#FFAF03',
        background_color: '#FFFFFF',
        display: 'standalone',
        start_url: '/padelbrow/#/',
        scope: '/padelbrow/',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }
        ]
      }
    })
  ],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test-setup.js'],
    // Tests mock all network calls, but src/lib/supabase.js throws at import
    // time without credentials — fall back to placeholders so `npm test`
    // works on a fresh clone. Real values (e.g. CI secrets) take precedence.
    env: {
      VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL || 'https://placeholder-project.supabase.co',
      VITE_SUPABASE_ANON_KEY: process.env.VITE_SUPABASE_ANON_KEY || 'placeholder-anon-key'
    }
  }
})
