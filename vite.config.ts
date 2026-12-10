import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('/node_modules/')) return
          if (/\/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react-vendor'
          if (/\/node_modules\/(react-router|react-router-dom|@remix-run\/router)\//.test(id)) return 'router-vendor'
          if (id.includes('/node_modules/@supabase/')) return 'supabase-vendor'
          if (id.includes('/node_modules/@livekit/') || id.includes('/node_modules/livekit-client/')) return 'livekit-vendor'
          if (id.includes('/node_modules/lucide-react/')) return 'icons-vendor'
        },
      },
    },
  },
})
