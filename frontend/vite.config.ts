import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
// base 必须与 GitHub Pages 仓库子路径一致：https://<user>.github.io/kaidan-creator/
export default defineConfig({
  base: '/kaidan-creator/',
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      // 开发期把 /api 转发到本地 FastAPI，避免 CORS
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
})
