import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Adapted components are vendored source, outside Vite's npm license inventory.
const componentLicenses = {
  name: 'printroom-component-licenses',
  apply: 'build',
  generateBundle() {
    for (const name of ['coss', 'beautiful-ui', 'affect', 'arc']) {
      const source = readFileSync(new URL(`./src/ui/LICENSE.${name}`, import.meta.url), 'utf8')
      if (
        !source.startsWith('MIT License') ||
        !source.includes('Copyright (c)') ||
        !source.trimEnd().endsWith('SOFTWARE.')
      )
        this.error(`请核对 ${name} 的 MIT 许可和版权声明`)
      this.emitFile({ type: 'asset', fileName: `LICENSE.${name}.txt`, source })
    }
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
