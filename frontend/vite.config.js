import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Mehfooz — Safety, within reach',
        short_name: 'Mehfooz',
        description: 'Private emergency alerts for you and your trusted contacts.',
        theme_color: '#122638',
        background_color: '#f5f7f8',
        display: 'standalone',
        icons: [{ src: '/shield.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
      },
    }),
  ],
})
