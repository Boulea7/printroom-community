import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Adapted components are vendored source, outside Vite's npm license inventory.
const componentLicenses = {
  name: 'printroom-component-licenses',
  apply: 'build',
  generateBundle() {
    const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
    const notice = read('./src/Chat.jsx').match(/\/\*! (Adapted from Beautiful UI[^]*?)\*\//)?.[1]
    if (!notice?.includes('MIT License')) this.error('缺少 Beautiful UI 授权声明')
    this.emitFile({ type: 'asset', fileName: 'LICENSE.coss.txt', source: read('./src/ui/LICENSE.coss') })
    this.emitFile({ type: 'asset', fileName: 'LICENSE.beautiful-ui.txt', source: notice })
  },
}

export default defineConfig({
  plugins: [react(), tailwindcss(), componentLicenses],
  server: { host: '127.0.0.1', proxy: { '/api': 'http://127.0.0.1:38164' } },
  build: {
    target: 'es2022',
    license: { fileName: 'THIRD-PARTY-NOTICES.txt' },
    rollupOptions: {
      output: {
        manualChunks(id) {
          // Group small icon chunks instead of issuing a request per shared glyph.
          if (id.includes('/node_modules/lucide-react/')) return 'icons'
          // Keep renderer code shared between the printer and model viewer.
          if (id.includes('/node_modules/three/build/three.core.')) return 'three-core'
          if (id.includes('/node_modules/three/build/three.module.')) return 'three-renderer'
        },
      },
    },
  },
})
