import { mkdir, lstat, readFile, writeFile, rename, unlink } from 'node:fs/promises'
import { randomUUID, createHash } from 'node:crypto'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { createInterface, emitKeypressEvents } from 'node:readline'

const base = join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'printroom')
const current = join(base, 'current')

export function normalize(value) {
  let url
  try {
    url = new URL(value)
  } catch {
    throw Error('请指定有效的 --site https://域名')
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/' ||
    (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))
  )
    throw Error('只接受 HTTPS 站点根地址，本机回环地址可用 HTTP')
  return url.origin
}

function sessionPath(site) {
  return join(base, createHash('sha256').update(site).digest('hex') + '.json')
}
async function ensureDir() {
  await mkdir(base, { recursive: true, mode: 0o700 })
  const stat = await lstat(base)
  if (
    !stat.isDirectory() ||
    (process.platform !== 'win32' && (stat.uid !== process.getuid() || stat.mode & 0o077))
  )
    throw Error('请检查个人 printroom 配置目录的所有者及权限，目录应设为 0700')
}
async function save(path, content) {
  await ensureDir()
  const tmp = join(base, randomUUID() + '.tmp')
  await writeFile(tmp, content, { mode: 0o600, flag: 'wx' })
  try {
    await rename(tmp, path)
  } catch (e) {
    await unlink(tmp).catch(() => {})
    throw e
  }
}
export async function getSite(value) {
  const raw = value || process.env.PRINTROOM_SITE || (await readFile(current, 'utf8').catch(() => null))
  if (!raw) throw Error('请先运行 printroom login 用户名 --site https://域名')
  return normalize(raw)
}

async function tokenFor(site) {
  await ensureDir()
  const path = sessionPath(site)
  const stat = await lstat(path).catch(() => null)
  if (!stat) throw Error('尚未登录此站点')
  if (
    !stat.isFile() ||
    (process.platform !== 'win32' && (stat.uid !== process.getuid() || stat.mode & 0o077))
  )
    throw Error('请检查会话文件所有者及权限，文件应设为 0600')
  let record
  try {
    record = JSON.parse(await readFile(path, 'utf8'))
  } catch {
    throw Error('请重新登录')
  }
  if (record.site !== site || typeof record.token !== 'string' || !record.token)
    throw Error('请重新登录此站点')
  return record.token
}

async function readPassword(stdin, site) {
  const input = process.stdin
  if (stdin) {
    if (input.isTTY) throw Error('交互登录请省略 --password-stdin')
    const lines = createInterface({ input, crlfDelay: Infinity })
    for await (const line of lines) return line
    throw Error('标准输入未收到密码')
  }
  if (!input.isTTY || !process.stderr.isTTY) throw Error('请在交互终端登录，或使用 --password-stdin')
  const original = input.isRaw
  emitKeypressEvents(input)
  input.setRawMode(true)
  input.resume()
  let cleanup
  try {
    return await new Promise((resolve, reject) => {
      const chars = []
      function keypress(str, key) {
        if (key?.ctrl && ['c', 'd'].includes(key.name)) return reject(Error('已取消登录'))
        if (['return', 'enter'].includes(key?.name)) return resolve(chars.join(''))
        if (key?.name === 'backspace') chars.pop()
        else if (key?.ctrl && key.name === 'u') chars.length = 0
        else if (str && !key?.ctrl && !key?.meta && !/[\u0000-\u001f\u007f]/u.test(str)) chars.push(...str)
      }
      input.on('keypress', keypress)
      process.stderr.write(site + ' 登录密码（不回显） ')
      cleanup = () => input.off('keypress', keypress)
    })
  } finally {
    cleanup?.()
    input.setRawMode(original)
    input.pause()
    process.stderr.write('\n')
  }
}

export function client(site, { pinSession = false } = {}) {
  let initialToken

  async function request(path, body, options = {}) {
    const headers = { 'X-Printroom-CLI': '1', Accept: 'application/json' }
    if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey
    if (options.printerId) headers['X-Printroom-Printer'] = options.printerId
    if (!options.anonymous) {
      const token = await tokenFor(site)
      if (pinSession) {
        initialToken ??= token
        if (initialToken !== token) throw Error('登录用户或会话已切换，请重新开始本次操作')
      }
      headers.Authorization = 'Bearer ' + token
    }
    if (body !== undefined && !(body instanceof FormData)) {
      headers['Content-Type'] = 'application/json'
      body = JSON.stringify(body)
    }
    const method = body === undefined ? 'GET' : 'POST'
    let res
    try {
      res = await fetch(site + '/api/' + path, {
        method,
        body,
        headers,
        redirect: 'error',
        signal: AbortSignal.timeout(180000),
      })
    } catch {
      throw Error(
        method === 'GET' ? '无法访问站点，请检查地址与网络' : '请求未确认。请先查询最新状态，避免重复提交',
      )
    }
    if (res.ok && options.download) return res
    const result = await res.json().catch(() => null)
    if (!res.ok) {
      const hint = res.status === 401 ? '请检查登录信息或重新登录' : result?.error
      throw Object.assign(Error(typeof hint === 'string' ? hint : '请求失败 HTTP ' + res.status), {
        status: res.status,
      })
    }
    if (!result) throw Error('未收到预期的 JSON 响应')
    return result
  }
  return {
    request,
    async login(username, stdin) {
      await ensureDir()
      const password = await readPassword(stdin, site)
      if (!password) throw Error('密码不能为空')
      const { user, token } = await request(
        'login',
        { username, password, cli: true, remember: true },
        { anonymous: true },
      )
      if (!user || !token || typeof token !== 'string') throw Error('站点未签发 CLI 会话')
      await save(sessionPath(site), JSON.stringify({ site, token }) + '\n')
      await save(current, site)
      return { site, username: user.username, role: user.role }
    },
    async logout() {
      try {
        await request('logout', {})
      } catch (err) {
        if (err.status !== 401) throw err
      }
      await unlink(sessionPath(site)).catch((e) => {
        if (e.code !== 'ENOENT') throw e
      })
      return { site, loggedOut: true }
    },
  }
}
