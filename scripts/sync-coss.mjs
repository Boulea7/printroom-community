// Usage: node scripts/sync-coss.mjs /absolute/path/to/coss.tar.gz
// Review the pinned upstream, license and project edits before changing this digest.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const commit = '30e2d2bc4fdfa71087dd9d14cb309323023e7fd2'
const sourceUrl = 'https://codeload.github.com/cosscom/ui/tar.gz/' + commit
const archive = 'bda7a4bece6d4cb47c27fbb2182624dbe658ea8f411400f729b1536faab35d2f'
const project = fileURLToPath(new URL('../src/upstream/coss/', import.meta.url))
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
if (!process.argv[2]) throw Error('Provide the pinned archive from ' + sourceUrl)
const bytes = readFileSync(resolve(process.argv[2]))
if (hash(bytes) !== archive) throw Error('Unexpected source archive')
const tar = (...args) => execFileSync('tar', args, { input: bytes, encoding: 'utf8' })
const prefix = 'ui-' + commit + '/'
if (tar('-xOzf', '-', prefix + 'LICENSE') !== readFileSync(project + '../../ui/LICENSE.coss', 'utf8'))
  throw Error('Check license')
const base = prefix + 'apps/ui/registry/default/'
const files = tar('-tzf', '-')
  .split('\n')
  .filter((p) => p.startsWith(base))
  .map((p) => p.slice(base.length))
  .filter((p) => /^(ui|lib|hooks)\/[a-z-]+\.tsx?$/.test(p))
if (files.length !== 64) throw Error('Unexpected registry contents')
for (const path of files) {
  mkdirSync(project + path.split('/')[0], { recursive: true })
  let text = tar('-xOzf', '-', base + path)
    .replaceAll('@/registry/default/', '../')
    .replaceAll('@/lib/utils', '../lib/utils')
  text = text
    .replaceAll('aria-label="Close"', 'aria-label="关闭"')
    .replaceAll('aria-label="Loading"', 'aria-label="加载中"')
  if (path === 'ui/sidebar.tsx') {
    text = text
      .replace(
        /const SIDEBAR_COOKIE_NAME:.*\nconst SIDEBAR_COOKIE_MAX_AGE:.*/,
        'const preferenceKey = "printroom:sidebar";',
      )
      .replace(
        'React.useState(defaultOpen)',
        `React.useState(() => {
    try {
      if (typeof window === "undefined") return defaultOpen;
      const value = localStorage.getItem(preferenceKey);
      return value === null ? defaultOpen : value === "true";
    } catch { return defaultOpen; }
  })`,
      )
      .replace('async (value: boolean', '(value: boolean')
      .replace(
        /\/\/ This sets the cookie[\s\S]*?\n      \}\);/,
        `try {
        localStorage.setItem(preferenceKey, String(openState));
      } catch { /* Storage may be unavailable. */ }`,
      )
      .replaceAll('Toggle Sidebar', '切换侧栏')
      .replace('>Sidebar<', '>侧栏<')
      .replace('Displays the mobile sidebar.', '工作空间导航')
      .replaceAll('hsl(var(--sidebar-border))', 'var(--line)')
      .replaceAll('hsl(var(--sidebar-accent))', 'var(--soft)')
  }
  if (path === 'ui/spinner.tsx') text = text.replace('animate-spin', 'motion-safe:animate-spin')
  if (path === 'hooks/use-copy-to-clipboard.ts')
    text = text
      .replace('!navigator.clipboard.writeText', '!navigator.clipboard?.writeText')
      .replace('}, console.error);', '}, () => setIsCopied(false));')
  writeFileSync(project + path, text)
}
const manifest = {
  commit,
  sourceUrl,
  license: 'MIT',
  archiveSha256: archive,
  files: [...files, 'theme.css'].sort().map((path) => ({ path, sha256: hash(readFileSync(project + path)) })),
}
writeFileSync(project + 'manifest.json', JSON.stringify(manifest, null, 2) + '\n')
