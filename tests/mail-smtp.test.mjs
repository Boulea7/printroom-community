import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSecureContext, TLSSocket } from 'node:tls'
import Fastify from 'fastify'
import nodemailer from 'nodemailer'
import register, { transportFromEnv } from '../server/mail.mjs'

const loopback = '127.0.0.1'
const sender = 'printer@example.test'
const recipient = 'member@example.test'
function environment(port) {
  return {
    PRINTROOM_SMTP_HOST: loopback,
    PRINTROOM_SMTP_PORT: String(port),
    PRINTROOM_SMTP_USER: 'mailer',
    PRINTROOM_SMTP_PASS: randomUUID(),
    PRINTROOM_SMTP_FROM: sender,
  }
}

test('Missing SMTP options, unsupported ports and invalid senders keep email off', () => {
  for (const options of [
    {},
    environment(25),
    { ...environment(465), PRINTROOM_SMTP_FROM: 'invalid' },
    { ...environment(587), PRINTROOM_SMTP_PASS: '' },
  ])
    assert.equal(transportFromEnv(options), null)
})

// One temporary leaf, trusted only by this test transport, never the system store.
function identity(t) {
  const dir = mkdtempSync(join(tmpdir(), 'printroom-mail-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  writeFileSync(
    join(dir, 'request.cnf'),
    [
      '[req]',
      'prompt=no',
      'distinguished_name=dn',
      'x509_extensions=server',
      '[dn]',
      'CN=smtp.example.test',
      '[server]',
      'subjectAltName=DNS:smtp.example.test',
    ].join('\n') + '\n',
  )
  const generated = spawnSync(
    'openssl',
    [
      'req',
      '-new',
      '-x509',
      '-nodes',
      '-newkey',
      'rsa:2048',
      '-days',
      '1',
      '-config',
      'request.cnf',
      '-keyout',
      'key.pem',
    ],
    { cwd: dir, timeout: 12000, env: { PATH: process.env.PATH, HOME: dir } },
  )
  if (generated.error?.code === 'ENOENT') return null
  assert.equal(generated.status, 0, 'OpenSSL could not create a temporary certificate')
  return { key: readFileSync(join(dir, 'key.pem')), cert: generated.stdout }
}

// Minimal receiving endpoint. No relay, persistent mailbox, SMTP command log or credentials on disk.
async function mailbox(t, env, credentials) {
  const secureContext = credentials && createSecureContext(credentials)
  const expected = Buffer.from('\0mailer\0' + env.PRINTROOM_SMTP_PASS).toString('base64')
  const implicit = env.PRINTROOM_SMTP_PORT === '465'
  const inbox = []
  const clients = new Set()
  const wrap = (socket) => new TLSSocket(socket, { isServer: true, secureContext })
  const server = createServer((raw) => {
    clients.add(raw)
    raw.on('close', () => clients.delete(raw))
    let socket = implicit ? wrap(raw) : raw
    let buffer = '',
      data = null,
      authenticated = false,
      addressed = false
    const reply = (line) => socket.write(line + '\r\n')
    function read(chunk) {
      buffer += chunk.toString('utf8')
      while (buffer.includes('\r\n')) {
        const at = buffer.indexOf('\r\n')
        const line = buffer.slice(0, at)
        buffer = buffer.slice(at + 2)
        if (data) {
          if (line !== '.') data.push(line)
          else {
            inbox.push(data.join('\r\n'))
            data = null
            reply('250 Accepted')
          }
        } else if (line === 'EHLO [127.0.0.1]') {
          reply('250-mailbox\r\n250 ' + (socket.encrypted ? 'AUTH PLAIN' : 'STARTTLS'))
        } else if (!socket.encrypted && line === 'STARTTLS') {
          if (!credentials) {
            reply('454 TLS unavailable')
            continue
          }
          raw.off('data', read)
          reply('220 Begin TLS')
          socket = wrap(raw)
          socket.on('data', read)
          return
        } else if (!socket.encrypted) {
          assert.fail('Unexpected plaintext operation')
        } else if (line === 'AUTH PLAIN ' + expected) {
          authenticated = true
          reply('235 Authenticated')
        } else if (authenticated && line === 'MAIL FROM:<' + sender + '>') reply('250 OK')
        else if (authenticated && line === 'RCPT TO:<' + recipient + '>') {
          addressed = true
          reply('250 OK')
        } else if (addressed && line === 'DATA') {
          data = []
          reply('354 Start mail')
        } else if (line === 'QUIT') socket.end('221 Bye\r\n')
        else reply('550 Rejected')
      }
    }
    socket.on('data', read)
    reply('220 Test mailbox')
  })
  server.listen(0, loopback)
  await once(server, 'listening')
  t.after(() => {
    for (const client of clients) client.destroy()
    return new Promise((resolve) => server.close(resolve))
  })
  const create = nodemailer.createTransport
  t.mock.method(nodemailer, 'createTransport', (options) => {
    assert.equal(options.host, loopback)
    assert.equal(options.secure, implicit)
    assert.equal(options.requireTLS, true)
    assert.equal(options.port, Number(env.PRINTROOM_SMTP_PORT))
    return create({
      ...options,
      port: server.address().port,
      tls: { ca: credentials?.cert, servername: 'smtp.example.test', rejectUnauthorized: true },
    })
  })
  return inbox
}

test('STARTTLS refusal aborts delivery', { timeout: 12000 }, async (t) => {
  const env = environment(587)
  const inbox = await mailbox(t, env, null)
  await assert.rejects(transportFromEnv(env)({ to: recipient, subject: 'Test', text: 'Test' }), {
    code: 'ETLS',
  })
  assert.equal(inbox.length, 0)
})

function body(message) {
  const [headers, ...chunks] = message.split('\r\n\r\n')
  const raw = chunks.join('\r\n\r\n')
  assert.match(headers, /Content-Type: text\/plain/i)
  if (/Content-Transfer-Encoding: base64/i.test(headers)) return Buffer.from(raw, 'base64').toString('utf8')
  assert.match(headers, /Content-Transfer-Encoding: quoted-printable/i)
  return Buffer.from(
    raw.replace(/=\r\n/g, '').replace(/=([A-F\d]{2})/gi, (_, n) => String.fromCharCode(parseInt(n, 16))),
    'latin1',
  ).toString('utf8')
}

for (const port of [465, 587])
  test(
    'Local SMTP verification and private queue notice via ' + (port === 465 ? 'TLS' : 'STARTTLS'),
    { timeout: 25000 },
    async (t) => {
      const credentials = identity(t)
      if (!credentials) return t.skip('OpenSSL is required for this loopback SMTP test')
      const env = environment(port)
      const inbox = await mailbox(t, env, credentials)
      const db = new DatabaseSync(':memory:')
      const app = Fastify({ logger: false })
      t.after(async () => {
        await app.close()
        db.close()
      })
      db.exec('CREATE TABLE users(id INTEGER PRIMARY KEY,email TEXT,notify INTEGER,disabled INTEGER)')
      db.prepare('INSERT INTO users VALUES(1,?,1,0)').run(recipient)
      app.addHook('preHandler', async (req) => {
        req.user = { id: 1 }
      })
      const ctx = { db, config: { manualMail: true, mailSend: transportFromEnv(env) } }
      await register(app, ctx)
      const post = (suffix, payload = {}) =>
        app.inject({ method: 'POST', url: '/api/notifications/verify' + suffix, payload })
      ctx.notify(1, 'queued', { jobId: 'unverified' })
      await ctx.flushMail()
      assert.equal(inbox.length, 0)
      assert.equal((await post('/request')).statusCode, 200)
      assert.equal(inbox.length, 1)
      const code = body(inbox[0]).match(/验证码为 (\d{6})/)?.[1]
      assert.ok(code)
      assert.equal((await post('', { code })).statusCode, 200)
      const job = {
        jobId: 'private-prefix-01number',
        waitMin: 12.4,
        title: 'private-title',
        notes: 'private-note',
        address: 'private-address',
      }
      ctx.notify(1, 'queued', job)
      await ctx.flushMail()
      ctx.notify(1, 'awaiting_clear', job)
      ctx.notify(1, 'awaiting_pickup', job)
      await ctx.flushMail()
      assert.equal(inbox.length, 3)
      assert.match(body(inbox[1]), /任务尾号 01number。预计等待 13 分钟/)
      assert.match(body(inbox[2]), /等待自取/)
      for (const message of inbox.slice(1)) {
        assert.doesNotMatch(body(message), /private-|等待清台/)
        assert.doesNotMatch(message, /multipart|attachment/i)
        assert.match(message, /Message-ID: <[a-f\d-]+@printroom\.local>/i)
      }
      assert.deepEqual(
        db
          .prepare('SELECT status FROM mail_outbox ORDER BY id')
          .all()
          .map((row) => row.status),
        ['sent', 'superseded', 'sent'],
      )
    },
  )
