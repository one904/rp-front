import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// 部署到 GitHub Pages 这种子路径时，用 VITE_BASE=/rp-front/ 构建
const base = process.env.VITE_BASE || '/'

export default defineConfig({
  base,
  plugins: [react()],
  server: { port: 5173, host: '0.0.0.0' },
})
