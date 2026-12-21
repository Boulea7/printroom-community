import { readFileSync, lstatSync } from 'node:fs'
import { buildApp } from './app.mjs'

function readAdmin(file) {
  if (!file) return { adminUser: process.env.PRINTROOM_ADMIN, adminPassword: process.env.PRINTROOM_PASSWORD }
  const info = lstatSync(file)
  if (
    !info.isFile() ||
    info.size > 4096 ||
    (process.platform !== 'win32' && ((info.mode & 0o077) !== 0 || info.uid !== process.getuid()))
  )
    throw Error('首次初始化文件请使用本用户专有的普通文件，权限设为 0600')
  const { username, password } = JSON.parse(readFileSync(file, 'utf8'))
  if (!username || !password) throw Error('初始化文件缺少用户名或密码')
  return { adminUser: username, adminPassword: password }
}

async function main() {
  process.umask(0o077)
  const admin = readAdmin(process.env.PRINTROOM_BOOTSTRAP_FILE)
  delete process.env.PRINTROOM_PASSWORD
  delete process.env.PRINTROOM_ADMIN
  delete process.env.PRINTROOM_BOOTSTRAP_FILE
  const host = process.env.HOST || '127.0.0.1'
  const port = Number(process.env.PORT || 38164)
  const trustProxy = process.env.PRINTROOM_TRUST_PROXY === '1'
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('端口无效')
  if (!['127.0.0.1', 'localhost', '::1'].includes(host) && !process.env.PRINTROOM_ORIGIN)
    throw Error('非本机监听必须指定公开站点')
  const app = await buildApp({ ...admin, trustProxy })
  delete admin.adminPassword
  const close = async () => {
    await app.close()
  }
  process.once('SIGINT', close)
  process.once('SIGTERM', close)
  const url = await app.listen({ port, host })
  console.log('Printroom 已启动', url)
}

main().catch((err) => {
  console.error('Printroom 启动失败，请核对端口、目录权限和初始化配置。', err.code || err.name)
  process.exit(1)
})
