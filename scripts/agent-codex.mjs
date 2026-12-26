// Local macOS adapter. Do not invoke a login shell, consult a project or expose a browser session.
import { createServer } from 'node:http'
import { connect } from 'node:net'
import { createInterface } from 'node:readline'
import { codexTurn } from './codex-stream.mjs'
import { execFile, execFileSync } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, writeFile, rm, realpath } from 'node:fs/promises'
import { existsSync, statSync, lstatSync, realpathSync, readdirSync } from 'node:fs'
import { tmpdir, userInfo } from 'node:os'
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
  if (env.PRINTROOM_CODEX_USE_OWNER_LOGIN === '1') {
    if (
      process.platform !== 'darwin' ||
      env.PRINTROOM_CODEX_HOME ||
      env.PRINTROOM_CODEX_BIN !== '/opt/homebrew/bin/codex' ||
      !/^[1-9][0-9]*$/.test(env.PRINTROOM_CODEX_OWNER_ID ?? '') ||
      !existsSync('/usr/bin/sandbox-exec')
    )
      throw Error('Owner CLI unavailable')
    const home = join(userInfo().homedir, '.codex')
    if (realpathSync(home) !== home || statSync(home).uid !== process.getuid())
      throw Error('Owner home unavailable')
    const id = lstatSync(join(home, 'installation_id'))
    if (!id.isFile() || id.nlink !== 1 || id.uid !== process.getuid() || id.mode & 0o022 || !id.size)
      throw Error('Owner runtime unavailable')
    return { bin, home, owner: true }
  }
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
const verifyArgs = (bin) => [
  '--verify',
  '--strict',
  '-R',
  '=anchor apple generic and identifier "codex" and certificate leaf[subject.OU] = "2DC432GLL2"',
  bin,
]
const verifyOptions = { timeout: 15_000, killSignal: 'SIGKILL', env: { PATH: '/usr/bin:/bin' } }
const run = promisify(execFile)
const verifySignature = (bin) => run('/usr/bin/codesign', verifyArgs(bin), verifyOptions)

// Retain the synchronous API only for standalone installers, never a request handler.
export function cliAvailable(env) {
  try {
    const { bin, owner } = config(env)
    if (owner) execFileSync('/usr/bin/codesign', verifyArgs(bin), { ...verifyOptions, stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

// Only the provider listing uses this cache. Each invocation still requires fresh verification.
export function createSignatureProbe(verify, clock = Date.now) {
  let cached
  return async (key, bin) => {
    if (cached?.key === key && (cached.pending || cached.until > clock())) return cached.result
    const entry = { key, pending: true }
    entry.result = Promise.resolve()
      .then(() => verify(bin))
      .then(
        () => {
          entry.pending = false
          entry.until = clock() + 300_000
          return true
        },
        () => {
          if (cached === entry) cached = undefined
          return false
        },
      )
    cached = entry
    return entry.result
  }
}
const signatureProbe = createSignatureProbe(verifySignature)
export async function cliReady(env) {
  try {
    const { bin, owner } = config(env)
    if (!owner) return true
    const stat = statSync(bin, { bigint: true })
    const key = [bin, stat.dev, stat.ino, stat.ctimeNs, stat.size].join(':')
    return await signatureProbe(key, bin)
  } catch {
    return false
  }
}

// TLS stays end-to-end. Only the official provider endpoints can be reached.
async function tunnel(proxyPort) {
  if (proxyPort !== undefined && (!/^[1-9][0-9]{0,4}$/.test(proxyPort) || Number(proxyPort) > 65535))
    throw Error('Invalid proxy port')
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
    const provider = watch(
      proxyPort ? connect(Number(proxyPort), '127.0.0.1') : connect(443, req.url.split(':')[0]),
    )
    provider.once('connect', () => {
      if (proxyPort) {
        // Recreate the CONNECT line for the approved destination. Never forward headers.
        provider.write('CONNECT ' + req.url + ' HTTP/1.1\r\nHost: ' + req.url + '\r\n\r\n')
      } else client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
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

const profile = (port, owner) =>
  [
    '(version 1)',
    '(allow default)',
    '(deny process-fork process-exec network* file-write*)',
    '(deny file-read* (subpath "/Users") (subpath "/Volumes") (subpath "/private/var/folders") (subpath "/private/var/root") (subpath "/private/tmp") (subpath "/private/var/tmp") (subpath "/opt") (subpath "/Library"))',
    '(deny mach-lookup (global-name "com.apple.authd") (global-name "com.apple.securityd") (global-name "com.apple.coreservices.launchservicesd"))',
    '(allow process-exec (literal (param "BIN")))',
    '(allow file-read* (literal (param "BIN")) (subpath (param "WORK")))',
    '(allow file-write* (subpath (param "WORK")) (literal "/dev/null"))',
    ...(owner
      ? [
          '(deny file-read* (subpath (param "SESSION")) (with errno ENOENT))',
          '(allow file-read-metadata (literal "/Users") (literal (param "PARENT")) (literal (param "SESSION")))',
          '(allow file-read-data file-read-metadata file-write-data (literal (string-append (param "SESSION") "/installation_id")))',
          '(allow file-read-data file-read-metadata (literal (string-append (param "SESSION") "/auth.json")))',
        ]
      : ['(allow file-read* file-write* (subpath (param "SESSION")))']),
    '(allow network-outbound (remote ip "localhost:' + port + '"))',
  ].join('\n')

export async function codexExec(env, prompt, schema, signal, onText, instructions) {
  signal?.throwIfAborted()
  const { bin, home, owner } = config(env)
  // SQLite checks every ancestor at startup. Only the owner's home has
  // metadata access in this profile. Never broaden it to macOS temp folders.
  const streaming = owner && typeof onText === 'function' && !!instructions
  const prefix = streaming ? join(userInfo().homedir, '.printroom-ask-') : join(tmpdir(), 'printroom-ask-')
  const cwd = await realpath(await mkdtemp(prefix))
  let proxy
  try {
    signal?.throwIfAborted()
    proxy = await tunnel(env.PRINTROOM_CODEX_HTTPS_PROXY_PORT)
    signal?.throwIfAborted()
    const proxyUrl = 'http://127.0.0.1:' + proxy.port
    // Only the verified owner binary runs the stdio protocol. Dedicated service
    // installations keep exec's --ignore-user-config and --ignore-rules flags.
    if (!streaming) await writeFile(join(cwd, 'schema.json'), JSON.stringify(schema), { mode: 0o600 })
    const args = [
      '-D',
      'BIN=' + bin,
      '-D',
      'SESSION=' + home,
      '-D',
      'PARENT=' + userInfo().homedir,
      '-D',
      'WORK=' + cwd,
      '-p',
      profile(proxy.port, owner),
      bin,
      ...(streaming
        ? ['app-server', '--stdio', '--log-dir', cwd]
        : [
            'exec',
            '--ephemeral',
            '--ignore-user-config',
            '--ignore-rules',
            '--skip-git-repo-check',
            '--no-subagents',
            '--sandbox',
            'read-only',
          ]),
      '-c',
      'approval_policy="never"',
      '-c',
      'web_search="disabled"',
      '-c',
      'analytics.enabled=false',
      '-c',
      'feedback.enabled=false',
      '-c',
      'history.persistence="none"',
      '-c',
      'mcp_servers={}',
      '-c',
      'project_doc_max_bytes=0',
      '-c',
      'sqlite_home=' + JSON.stringify(cwd),
      ...disabledFeatures.flatMap((name) => ['--disable', name]),
      ...(streaming
        ? [
            'computer_use',
            'chronicle',
            'remote_plugin',
            'image_generation',
            'daemon_auto_start',
            'daemon_updates',
          ].flatMap((name) => ['--disable', name])
        : [
            '-c',
            'log_dir=' + JSON.stringify(cwd),
            '--output-schema',
            join(cwd, 'schema.json'),
            '--color',
            'never',
            '-',
          ]),
    ]
    if (owner) {
      try {
        await verifySignature(bin)
      } catch {
        throw Object.assign(Error('Codex signature check failed'), { code: 'INIT' })
      }
    }
    signal?.throwIfAborted()
    const stdout = await new Promise((resolve, reject) => {
      let finalText, protocolError
      const child = execFile(
        '/usr/bin/sandbox-exec',
        args,
        {
          cwd,
          signal,
          timeout: 60000,
          killSignal: 'SIGKILL',
          maxBuffer: streaming ? 2 * 1024 * 1024 : 256 * 1024,
          env: {
            HOME: cwd,
            CODEX_INTERNAL_APP_SERVER_REMOTE_CONTROL_DISABLED: '1',
            // Use macOS public CA roots, without consulting the personal keychain.
            SSL_CERT_FILE: '/etc/ssl/cert.pem',
            CODEX_CA_CERTIFICATE: '/etc/ssl/cert.pem',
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
        (err, out, diagnostic) => {
          if (protocolError) return reject(protocolError)
          if (!err && (!streaming || finalText)) return resolve(streaming ? finalText : out)
          const code = err?.killed
            ? 'TIMEOUT'
            : /initialize in-process|Operation not permitted|Permission denied/i.test(diagnostic)
              ? 'INIT'
              : /not logged in|unauthorized|authentication failed|HTTP 401/i.test(diagnostic)
                ? 'AUTH'
                : /reconnecting|failed to connect|network|timed out/i.test(diagnostic)
                  ? 'NETWORK'
                  : 'UNAVAILABLE'
          reject(Object.assign(Error('Codex unavailable'), { code }))
        },
      )
      child.stdin.on('error', () => {})
      if (!streaming) return child.stdin.end((instructions ? instructions + '\n' : '') + prompt)
      const turn = codexTurn({
        cwd,
        schema,
        instructions,
        input: prompt,
        onText,
        send: (message) => child.stdin.write(JSON.stringify(message) + '\n'),
      })
      createInterface({ input: child.stdout }).on('line', (line) => {
        if (protocolError || finalText || signal?.aborted) return
        try {
          finalText = turn.accept(JSON.parse(line))
          if (finalText) child.stdin.end()
        } catch (error) {
          protocolError = error
          child.kill('SIGKILL')
        }
      })
      turn.start()
    })
    return JSON.parse(stdout)
  } finally {
    proxy?.close()
    await rm(cwd, { recursive: true, force: true })
  }
}
