import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  build: {rollupOptions: {input: {launcher:'index.html',whiteboard:'booth/whiteboard.html'}}},
  plugins: [react(), tailwindcss()],
  server: {
    port: 5100,
    strictPort: true,
    host: true,
  },
})
