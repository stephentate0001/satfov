import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// `npm run dev` serves on :5173 and forwards /api to the Python server on :8000.
// `npm run build` writes into the Python package so `uv run satfov-web` serves it.
export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': 'http://127.0.0.1:8000' } },
  base: process.env.GITHUB_PAGES === 'true' ? '/satfov/' : '/',
  build: { outDir: '../satfov/web_dist', emptyOutDir: true },
})
