import { constants, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { basename, dirname, isAbsolute, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, normalizePath } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Adapted components are vendored source, outside Vite's npm license inventory.
const componentLicenses = {
  name: 'printroom-component-licenses',
  apply: 'build',
  generateBundle() {
    const licenses = {
      coss: 'ui/LICENSE.coss',
      'beautiful-ui': 'ui/LICENSE.beautiful-ui',
      affect: 'ui/LICENSE.affect',
      arc: 'ui/LICENSE.arc',
      'assistant-ui': 'ui/LICENSE.assistant-ui',
      'flowbite-icons': 'ui/LICENSE.flowbite-icons',
      'horizon-ui': 'chat/Thread.Horizon.LICENSE',
      shadcn: 'upstream/login/LICENSE.shadcn',
      primer: 'upstream/login/LICENSE.primer',
      lobe: 'upstream/lobe/LICENSE',
      'lobe-editor': 'chat/Composer.Editor.LICENSE',
    }
    for (const [name, path] of Object.entries(licenses)) {
      const source = readFileSync(new URL(`./src/${path}`, import.meta.url))
      const text = source.toString('utf8')
      if (
        !text.startsWith('MIT License') ||
        !text.includes('Copyright (c)') ||
        !text.trimEnd().endsWith('SOFTWARE.')
      )
        this.error(`请核对 ${name} 的 MIT 许可和版权声明`)
      this.emitFile({ type: 'asset', fileName: `LICENSE.${name}.txt`, source })
    }
  },
}

const root = fileURLToPath(new URL('.', import.meta.url))
const uiSources = {
  name: 'printroom-ui-imports',
  enforce: 'pre',
  resolveId(source, importer) {
    // ChatItem's renderMessage delegates to the existing assistant-ui renderer
    // and inline editor. Avoid pulling in a second Markdown and code stack.
    if (
      source === '../../EditableMessage/EditableMessage.mjs' &&
      importer?.endsWith('/@lobehub/ui/es/chat/ChatItem/components/MessageContent.mjs')
    ) {
      return resolve(root, 'src/ui/LobeMessageFallback.jsx')
    }
    if (!importer || !source.startsWith('@/')) return
    const path = normalizePath(relative(root, importer))
    if (!path.startsWith('src/')) return
    if (source === '@/lib/utils') return resolve(root, 'src/upstream/coss/lib/utils.ts')
    // Only these two paths map to Beautiful. Other libraries retain their own aliases.
    if (source.startsWith('@/components/atoms/') || source.startsWith('@/components/primitives/')) {
      return this.resolve(resolve(root, 'src/upstream/beautiful/raw', source.slice(2)), importer, {
        skipSelf: true,
      })
    }
  },
}

// Check the UI foundations that survive tree shaking in both entry and lazy
// chunks. Update this list when intentionally replacing a component family.
function missingUi(modules, dependencies) {
  const paths = new Set(modules.map((m) => m.path))
  const missing = ['@lobehub/ui', '@assistant-ui/react', '@assistant-ui/react-markdown'].filter(
    (name) => !dependencies.has(name),
  )
  for (const file of ['beautiful/Chat.tsx', 'coss/ui/button.tsx', 'coss/ui/menu.tsx']) {
    if (!paths.has('src/upstream/' + file)) missing.push(file)
  }
  for (const family of ['affect', 'arc']) {
    // CSS, hooks and theme constants alone do not count as UI components.
    if (
      !modules.some(({ path }) => path.startsWith('src/upstream/' + family + '/') && /\.[jt]sx$/.test(path))
    ) {
      missing.push(family + ' 组件')
    }
  }
  return missing
}

// Validation always runs. Only the optional diagnostic report touches disk.
function uiAudit(file) {
  // Resolve parent symlinks and reject a symlink at the final write.
  const outside = (dir, path) => normalizePath(relative(dir, path)).startsWith('../')
  const target = file && resolve(realpathSync(dirname(file)), basename(file))
  if (file && (!isAbsolute(file) || !outside(root, file) || !outside(root, target))) {
    throw new Error('PRINTROOM_UI_AUDIT_FILE 需是项目外部的绝对路径')
  }
  return {
    name: 'printroom-ui-audit',
    apply: 'build',
    generateBundle(options, bundle) {
      const output = options.dir && resolve(options.dir)
      if (file && output && (!outside(output, file) || !outside(output, target))) {
        this.error('PRINTROOM_UI_AUDIT_FILE 不可写入构建产物目录')
      }
      const modules = []
      const dependencies = new Map()
      const local = (id) => normalizePath(relative(root, id.split('?')[0]))
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk') continue
        for (const [id, mod] of Object.entries(chunk.modules)) {
          if (!mod.renderedLength || !isAbsolute(id)) continue
          const path = local(id)
          if (path.startsWith('src/')) {
            if (!file) {
              modules.push({ path })
              continue
            }
            const info = this.getModuleInfo(id)
            const importers = [...info.importers, ...info.dynamicImporters]
              .map(local)
              .filter((path) => path.startsWith('src/'))
              .sort()
            modules.push({
              path,
              chunk: chunk.fileName,
              renderedLength: mod.renderedLength,
              exports: mod.renderedExports,
              importers,
            })
          } else if (path.includes('/node_modules/') || path.startsWith('node_modules/')) {
            if (!/\.[cm]?[jt]sx?$/.test(path)) continue
            const [name, sub] = normalizePath(id).split('/node_modules/').at(-1).split('/')
            const key = name.startsWith('@') ? name + '/' + sub : name
            dependencies.set(key, (dependencies.get(key) || 0) + mod.renderedLength)
          }
        }
      }
      if (file) {
        modules.sort((a, b) => a.path.localeCompare(b.path))
        const report = { modules, packages: Object.fromEntries([...dependencies].sort()) }
        writeFileSync(file, JSON.stringify(report, null, 2) + '\n', {
          mode: 0o600,
          flag: constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | constants.O_NOFOLLOW,
        })
      }
      const missing = missingUi(modules, dependencies)
      if (missing.length) {
        this.error(
          '构建产物缺少实际使用的 UI 模块：' +
            missing.join('、') +
            '。请检查页面是否仍在使用这些组件。若已主动更换组件库，请同步更新 missingUi。',
        )
      }
    },
  }
}

export default defineConfig({
  plugins: [
    uiSources,
    react(),
    tailwindcss(),
    componentLicenses,
    uiAudit(process.env.PRINTROOM_UI_AUDIT_FILE),
  ],
  optimizeDeps: { exclude: ['@lobehub/ui'] },
  server: { host: '127.0.0.1', proxy: { '/api': 'http://127.0.0.1:38164' } },
  build: {
    target: 'es2022',
    license: { fileName: 'THIRD-PARTY-NOTICES.txt' },
    rollupOptions: {
      output: {
        // Keep the chat runtime lazy, without pulling shared React into it.
        onlyExplicitManualChunks: true,
        // Merge tiny shared primitives, keeping the login path free of chat and Three.js.
        experimentalMinChunkSize: 3600,
        manualChunks(id) {
          if (id.includes('/node_modules/@assistant-ui/')) return 'chat-runtime'
          if (id.includes('commonjsHelpers') || /\/node_modules\/(?:react|react-dom|scheduler)\//.test(id))
            return 'react'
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
