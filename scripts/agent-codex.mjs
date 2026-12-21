// Local macOS adapter. Do not invoke a login shell, consult a project or expose a browser session.
import { createServer } from 'node:http'
import { connect } from 'node:net'
import { execFile } from 'node:child_process'
import { mkdtemp, writeFile, rm, realpath } from 'node:fs/promises'
import { existsSync, statSync, lstatSync, realpathSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, isAbsolute } from 'node:path'

// Refuse user instructions, hooks, MCP config or custom skill trees in a service home.
// The home may contain only the CLI's own runtime state. Unknown names fail closed.
const runtimeFiles =
  /^(?:auth\.json|auth\.lock|version\.json|installation_id|models_cache\.json|session_index\.jsonl|\.(?:personality_migration|DS_Store)|(?:state|logs|goals|memories|queue|thread_history|turn_metadata)_\d+\.sqlite(?:-wal|-shm|-journal)?)$/
const runtimeDirs = new Set([
  'tmp',
  'sessions',
  'log',
  'logs',
  'sqlite',
  'shell_snapshots',
  'archived_sessions',
])
function isolated(home) {
  return readdirSync(home, { withFileTypes: true }).every((entry) =>
    entry.isDirectory() ? runtimeDirs.has(entry.name) : entry.isFile() && runtimeFiles.test(entry.name),
  )
}

export const disabledFeatures = [
  'hooks',
  'apps',
  'shell_tool',
  'unified_exec',
  'shell_snapshot',
  'in_app_browser',
  'enable_mcp_apps',
  'mcp_connection_sharing',
  'multi_agent_v2',
  'multi_agent',
  'plugins',
  'memories',
  'external_agent_memory_import',
  'host_skills_read',
  'browser_use',
  'browser_use_external',
  'browser_use_full_cdp_access',
  'js_repl',
]
function config(env) {
  const bin = realpathSync(env.PRINTROOM_CODEX_BIN)
  const home = realpathSync(env.PRINTROOM_CODEX_HOME)
  const current = process.env.HOME
  if (
    process.platform !== 'darwin' ||
    !existsSync('/usr/bin/sandbox-exec') ||
    !isAbsolute(env.PRINTROOM_CODEX_BIN) ||
    !isAbsolute(env.PRINTROOM_CODEX_HOME) ||
    !statSync(bin).isFile() ||
    !statSync(home).isDirectory() ||
    home === current ||
    home === join(current, '.codex') ||
    home === process.env.CODEX_HOME ||
    !home.endsWith('/printroom-codex') ||
    statSync(home).mode & 0o077 ||
    statSync(home).uid !== process.getuid() ||
    !lstatSync(join(home, 'auth.json')).isFile() ||
    lstatSync(join(home, 'auth.json')).uid !== process.getuid() ||
    lstatSync(join(home, 'auth.json')).nlink !== 1 ||
    !isolated(home)
  )
    throw Error('Dedicated login is unavailable')
  return { bin, home }
}
export function cliAvailable(env) {
  try {
    config(env)
    return true
  } catch {
    return false
  }
}

// TLS stays end-to-end. Only the official provider endpoints can be reached.
async function tunnel() {
  const proxy = createServer((req, res) => {
    res.writeHead(403)
    res.end()
  })
  const sockets = new Set()
  const watch = (s) => {
    sockets.add(s)
    s.on('close', () => sockets.delete(s))
    s.on('error', () => s.destroy())
    s.setTimeout(50000, () => s.destroy())
    return s
  }
  proxy.on('connection', watch)
  proxy.on('connect', (req, client, head) => {
    if (!['chatgpt.com:443', 'api.openai.com:443', 'auth.openai.com:443'].includes(req.url))
      return client.destroy()
    const provider = watch(connect(443, req.url.split(':')[0]))
    provider.once('connect', () => {
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      if (head.length) provider.write(head)
      provider.pipe(client).pipe(provider)
    })
    client.on('close', () => provider.destroy())
    provider.on('close', () => client.destroy())
  })
  await new Promise((resolve, reject) => proxy.once('error', reject).listen(0, '127.0.0.1', resolve))
  return {
    port: proxy.address().port,
    close: () => {
      for (const s of sockets) s.destroy()
      proxy.close()
    },
  }
}

const profile = (port) =>
  [
    '(version 1)',
    '(allow default)',
    '(deny process-fork process-exec network* file-write*)',
    '(deny file-read* (subpath "/Users") (subpath "/Volumes") (subpath "/private/var/folders") (subpath "/private/var/root") (subpath "/private/tmp") (subpath "/private/var/tmp") (subpath "/opt") (subpath "/Library"))',
    '(deny mach-lookup (global-name "com.apple.authd") (global-name "com.apple.securityd") (global-name "com.apple.coreservices.launchservicesd"))',
    '(allow process-exec (literal (param "BIN")))',
    '(allow file-read* (literal (param "BIN")) (subpath (param "SESSION")) (subpath (param "WORK")))',
    '(allow file-write* (subpath (param "WORK")) (subpath (param "SESSION")) (literal "/dev/null"))',
    '(allow network-outbound (remote ip "localhost:' + port + '"))',
  ].join('\n')

export async function codexExec(env, prompt, schema) {
  const { bin, home } = config(env)
  const cwd = await realpath(await mkdtemp(join(tmpdir(), 'printroom-ask-')))
  let proxy
  try {
    proxy = await tunnel()
    const proxyUrl = 'http://127.0.0.1:' + proxy.port
    await writeFile(join(cwd, 'schema.json'), JSON.stringify(schema), { mode: 0o600 })
    const args = [
      '-D',
      'BIN=' + bin,
      '-D',
      'SESSION=' + home,
      '-D',
      'WORK=' + cwd,
      '-p',
      profile(proxy.port),
      bin,
      'exec',
      '--ephemeral',
      '--ignore-user-config',
      '--ignore-rules',
      '--skip-git-repo-check',
      '--no-subagents',
      '--sandbox',
      'read-only',
      '-c',
      'approval_policy="never"',
      '-c',
      'web_search="disabled"',
      '-c',
      'analytics.enabled=false',
      '-c',
      'feedback.enabled=false',
      ...disabledFeatures.flatMap((name) => ['--disable', name]),
      '--output-schema',
      join(cwd, 'schema.json'),
      '--color',
      'never',
      '-',
    ]
    const stdout = await new Promise((resolve, reject) => {
      const child = execFile(
        '/usr/bin/sandbox-exec',
        args,
        {
          cwd,
          timeout: 60000,
          killSignal: 'SIGKILL',
          maxBuffer: 256 * 1024,
          env: {
            HOME: cwd,
            TMPDIR: cwd,
            CODEX_HOME: home,
            PATH: '/usr/bin:/bin',
            LANG: 'en_US.UTF-8',
            HTTPS_PROXY: proxyUrl,
            HTTP_PROXY: proxyUrl,
            https_proxy: proxyUrl,
            http_proxy: proxyUrl,
          },
        },
        (err, out) => (err ? reject(Error('Codex unavailable')) : resolve(out)),
      )
      child.stdin.on('error', () => {})
      child.stdin.end(prompt)
    })
    return JSON.parse(stdout)
  } finally {
    proxy?.close()
    await rm(cwd, { recursive: true, force: true })
  }
}
