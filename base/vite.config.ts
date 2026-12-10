import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { vitePrivatePaths } from './scripts/vite-private-paths.mjs'

export default defineConfig({
  plugins: [vitePrivatePaths(), react()],
  server: { host: '127.0.0.1', proxy: { '/api': 'http://127.0.0.1:3001', '/uploads': 'http://127.0.0.1:3001' } },
  preview: { host: '127.0.0.1', proxy: { '/api': 'http://127.0.0.1:3001', '/uploads': 'http://127.0.0.1:3001' } },
})
