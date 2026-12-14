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
          if (id.includes('/node_modules/@livekit/components-react/')) return 'livekit-components'
          if (id.includes('/node_modules/@livekit/components-core/')) return 'livekit-core'
          if (id.includes('/node_modules/@livekit/components-styles/')) return 'livekit-styles'
          if (id.includes('/node_modules/livekit-client/') || id.includes('/node_modules/@livekit/protocol/') || id.includes('/node_modules/@livekit/mutex/')) return 'livekit-client'
          if (id.includes('/node_modules/lucide-react/')) return 'icons-vendor'
        },
      },
    },
  },
})
