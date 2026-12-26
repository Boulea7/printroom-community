import Fastify from 'fastify'
import cookie from '@fastify/cookie'
import helmet from '@fastify/helmet'
import rateLimit from '@fastify/rate-limit'
import multipart from '@fastify/multipart'
import serveStatic from '@fastify/static'
import { DatabaseSync } from 'node:sqlite'
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import auth from './auth.mjs'
import catalog from './catalog.mjs'
import assets from './assets.mjs'
import jobs from './jobs.mjs'
import metrics from './metrics.mjs'
import { filaments, filamentTiers } from '../src/filaments.mjs'
import printer from './printer.mjs'
import workshop from './workshop.mjs'
import models from './models.mjs'
import mail from './mail.mjs'
import agent from './agent.mjs'
import sharedConversations from './shared-conversations.mjs'
import conversations from './conversations.mjs'
import openCatalog from './open-catalog.mjs'
import { transform, ModelingError } from './blender.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const loopback = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::[0-9]{1,5})?$/
const anonymous = new Set([
  'GET /api/health',
  'GET /api/catalog',
  'GET /api/google/status',
  'POST /api/google/start',
  'GET /api/google/callback',
  'GET /api/me',
  'POST /api/register',
  'POST /api/login',
  'POST /api/logout',
])
const packages = ['printroom.tgz', 'printroom-mcp.tgz', 'printroom-skill.zip']

function validateOrigin(raw) {
  if (!raw) return null
  const url = new URL(raw)
  if (
    url.origin !== raw.replace(/\/$/, '') ||
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback.test(url.host)))
  )
    throw new Error('请提供 HTTPS 根地址或本机地址')
  return url
}

function boundary(app, origin) {
  app.addHook('onRequest', async (req, reply) => {
    const host = req.headers.host
    const deny = (status, error) => reply.code(status).send({ error })
    if (!loopback.test(host) && !(origin && host === origin.host)) return deny(400, '请求地址不匹配')
    if (!req.routeOptions.url?.startsWith('/api/')) return
    reply.header('Cache-Control', 'private, no-store')
    const sent = req.headers.origin
    const expected = origin?.origin || 'http://' + host
    // Browser redirects complete OIDC via a GET authenticated by one-use state and nonce.
    if (req.method === 'GET' && req.routeOptions.url === '/api/google/callback') return
    if (sent && sent !== expected) return deny(403, '请从本站打开工作台')
    if (['GET', 'HEAD'].includes(req.method)) return
    const cli = req.headers['x-printroom-cli'] === '1' && req.routeOptions.url !== '/api/google/start'
    const token = req.headers.authorization?.startsWith('Bearer ')
    if (!sent && !(cli && !req.headers.cookie && (token || req.routeOptions.url === '/api/login'))) {
      return deny(403, '请从本站登录，或使用 Printroom CLI')
    }
    const type = req.headers['content-type']?.split(';')[0].toLowerCase().trim()
    if (
      req.routeOptions.url === '/api/models' ? type !== 'multipart/form-data' : type !== 'application/json'
    ) {
      return deny(415, '请求格式不正确')
    }
  })
}

async function api(app, ctx) {
  // Register the identity hook first. All subsequent modules inherit it.
  await auth(app, ctx)
  delete ctx.config.adminPassword
  app.addHook('preHandler', async (req, reply) => {
    const path = req.routeOptions.url
    if (!path?.startsWith('/api/')) return
    const method = req.method === 'HEAD' ? 'GET' : req.method
    if (anonymous.has(method + ' ' + path)) return
    if (!req.user) return reply.code(401).send({ error: '请先登录' })
    if (path.startsWith('/api/admin/') && req.user.role !== 'admin')
      return reply.code(403).send({ error: '需要管理员权限' })
  })
  app.get('/api/health', async () => ({ ok: true }))
  app.get('/api/filaments', async () => ({ filaments, filamentTiers }))
  for (const register of [
    catalog,
    assets,
    mail,
    printer,
    models,
    workshop,
    jobs,
    metrics,
    agent,
    conversations,
    sharedConversations,
    openCatalog,
  ])
    await register(app, ctx)
  for (const filename of packages) {
    app.get('/api/downloads/' + filename, async (_, reply) => {
      const file = join(ctx.config.bundleDir || join(root, '.data/bundles'), filename)
      const info = statSync(file, { throwIfNoEntry: false })
      if (!info?.isFile()) return reply.code(404).send({ error: '下载包尚未构建，请联系管理员' })
      return reply
        .header('Content-Disposition', 'attachment; filename="' + filename + '"')
        .header('Content-Length', info.size)
        .type(filename.endsWith('.zip') ? 'application/zip' : 'application/gzip')
        .send(createReadStream(file))
    })
  }
}

export async function buildApp(options = {}) {
  const origin = validateOrigin(options.origin ?? process.env.PRINTROOM_ORIGIN)
  const dataDir = resolve(options.dataDir || process.env.PRINTROOM_DATA || join(root, '.data'))
  const config = {
    ...options,
    origin: origin?.origin,
    secureCookie: options.secureCookie ?? origin?.protocol === 'https:',
  }
  const app = Fastify({
    logger: false,
    bodyLimit: 2 * 1024 * 1024,
    requestTimeout: 180000,
    connectionTimeout: 190000,
    trustProxy: config.trustProxy === true ? 1 : config.trustProxy || false,
    routerOptions: { maxParamLength: 200 },
  })
  mkdirSync(dataDir, { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(join(dataDir, 'printroom.sqlite'))
  app.addHook('onClose', async () => db.close())
  try {
    db.exec(
      'PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL',
    )
    app.setErrorHandler((error, _, reply) => {
      const code = error.statusCode || 500
      const known = { 413: '文件或请求过大', 415: '请求格式不正确', 429: '请求过于频繁，请稍后再试' }
      const message =
        (error instanceof ModelingError && error.message) ||
        known[code] ||
        (code >= 500 ? '服务暂不可用，请稍后重试' : error.code ? '请求格式不正确' : error.message)
      return reply.code(code).send({ error: message })
    })
    await app.register(helmet, {
      strictTransportSecurity:
        origin?.protocol === 'https:' ? { maxAge: 15552000, includeSubDomains: false } : false,
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          workerSrc: ["'self'", 'blob:'],
          imgSrc: ["'self'", 'data:', 'blob:'],
          fontSrc: ["'self'", 'data:'],
          connectSrc: ["'self'", 'blob:', 'data:'],
          frameAncestors: ["'none'"],
          objectSrc: ["'none'"],
          baseUri: ["'none'"],
          formAction: ["'self'"],
        },
      },
    })
    boundary(app, origin)
    await app.register(cookie)
    await app.register(rateLimit, { max: 600, timeWindow: 60000, global: true })
    await app.register(multipart, { limits: { fileSize: 80 * 1024 * 1024, files: 1, fields: 0, parts: 2 } })
    await api(app, { config, db, dataDir, transform: options.transform ?? transform })
    const dist = resolve(options.distDir || join(root, 'dist'))
    if (existsSync(join(dist, 'index.html'))) {
      await app.register(serveStatic, {
        root: dist,
        preCompressed: true,
        dotfiles: 'deny',
        setHeaders: (res, path) => {
          res.header(
            'Cache-Control',
            path.startsWith(join(dist, 'assets') + '/') ? 'public, max-age=31536000, immutable' : 'no-cache',
          )
        },
      })
    }
    app.setNotFoundHandler((req, reply) => {
      if (
        req.method === 'GET' &&
        !req.url.startsWith('/api/') &&
        req.headers.accept?.includes('text/html') &&
        reply.sendFile
      ) {
        return reply.sendFile('index.html')
      }
      return reply.code(404).send({ error: '未找到资源' })
    })
    await app.ready()
    return app
  } catch (error) {
    await app.close().catch(() => {})
    throw error
  }
}
