import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp, writeFile, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync, brotliDecompressSync } from 'node:zlib'
import { compressAssets } from '../scripts/compress-assets.mjs'
import { buildApp } from '../server/app.mjs'
import { filaments, filamentTiers } from '../src/filaments.mjs'

const origin = 'https://print.example.org:9443'
const headers = { host: 'print.example.org:9443', origin }
async function setup(t, google = false, catalog = null) {
  const dataDir = await mkdtemp(join(tmpdir(), 'printroom-api-'))
  const inventoryFile = join(dataDir, 'inventory.json')
  const catalogFile = catalog ? join(dataDir, 'machines.json') : ''
  if (catalog) await writeFile(catalogFile, JSON.stringify(catalog))
  const bundleDir = join(dataDir, 'bundles')
  const distDir = join(dataDir, 'dist')
  await mkdir(bundleDir)
  await mkdir(distDir)
  await writeFile(join(bundleDir, 'printroom.tgz'), 'offline-fixture')
  await writeFile(join(distDir, 'index.html'), '<main>Printroom</main>')
  await writeFile(
    inventoryFile,
    JSON.stringify({
      version: 1,
      assets: [],
      prints: [],
      adjustments: [],
      orders: [],
      rolls: [
        {
          id: 'G1',
          brand: 'Example',
          material: 'PLA Basic',
          color: '灰',
          hex: '#999999',
          diameter: 1.75,
          pack: '带盘',
          verified: true,
          netG: 1000,
          code: '',
          location: 'local storage',
        },
      ],
    }),
  )
  const admin = { username: 'owner', password: randomUUID() }
  const options = {
    dataDir,
    origin,
    inventoryFile,
    catalogFile,
    bundleDir,
    distDir,
    printerFile: '',
    haFile: '',
    mailSend: null,
    agentEnv: {},
    google,
    trustProxy: true,
    adminUser: admin.username,
    adminPassword: admin.password,
  }
  let app = await buildApp(options)
  t.after(async () => {
    await app.close()
    await rm(dataDir, { recursive: true, force: true })
  })
  const request = async (path, payload, cookie, more = {}, code = 200) => {
    const res = await app.inject({
      url: path,
      method: payload === undefined ? 'GET' : 'POST',
      headers: Object.fromEntries(
        Object.entries({ ...headers, ...(cookie ? { cookie } : {}), ...more }).filter(
          ([, v]) => v !== undefined,
        ),
      ),
      payload,
    })
    assert.equal(
      res.statusCode,
      code,
      path + ' (' + res.statusCode + ') ' + (res.statusCode >= 400 ? res.body : ''),
    )
    return res
  }
  return {
    request,
    admin,
    distDir,
    restart: async () => {
      await app.close()
      app = await buildApp(options)
    },
  }
}

test('static JS and geometry accept Brotli, gzip and uncompressed requests independently of account data', async (t) => {
  const { request, distDir } = await setup(t)
  const bytes = Buffer.from('export const name = "Printroom";\n'.repeat(512))
  await mkdir(join(distDir, 'assets'))
  await writeFile(join(distDir, 'assets/demo-hash.js'), bytes)
  await writeFile(join(distDir, 'device.glb'), bytes)
  const sizes = compressAssets(distDir)
  assert.equal(sizes.files, 2)
  assert.ok(sizes.br < sizes.identity && sizes.gzip < sizes.identity)
  for (const [accept, encoding, decode] of [
    ['br', 'br', brotliDecompressSync],
    ['gzip', 'gzip', gunzipSync],
    ['br;q=0, gzip;q=1', 'gzip', gunzipSync],
    ['identity', undefined, (x) => x],
    ['gzip;q=0, br;q=0', undefined, (x) => x],
  ]) {
    for (const name of ['/assets/demo-hash.js', '/device.glb']) {
      const result = await request(name, undefined, null, { 'accept-encoding': accept })
      assert.equal(result.headers['content-encoding'], encoding)
      assert.match(result.headers.vary, /accept-encoding/i)
      assert.equal(+result.headers['content-length'], result.rawPayload.length)
      assert.deepEqual(decode(result.rawPayload), bytes)
      if (name.endsWith('.js')) {
        assert.match(result.headers['content-type'], /javascript/)
        assert.match(result.headers['cache-control'], /immutable/)
      } else assert.equal(result.headers['cache-control'], 'no-cache')
    }
  }
  assert.equal(
    (await request('/', undefined, null, { 'accept-encoding': 'gzip' })).headers['content-encoding'],
    undefined,
  )
  assert.equal(
    (await request('/api/catalog', undefined, null, { 'accept-encoding': 'br' })).headers['content-encoding'],
    undefined,
  )
})

function session(response) {
  const cookie = response.cookies.find((c) => c.name === 'printroom')
  assert.ok(cookie.httpOnly && cookie.secure)
  return 'printroom=' + cookie.value
}

test('HTTPS origin, browser cookies, CLI and downloads share one account boundary', async (t) => {
  const { request, admin } = await setup(t)
  const home = await request('/')
  assert.ok(home.headers['content-security-policy'].includes("frame-ancestors 'none'"))
  assert.match(home.body, /Printroom/)
  assert.equal((await request('/api/google/status')).json().enabled, false)
  await request('/api/google/start', { mode: 'login' }, null, {}, 503)
  await request('/api/google/unlink', {}, null, {}, 401)
  const catalog = (await request('/api/catalog')).json()
  assert.equal(catalog.activeId, 'h3c')
  assert.deepEqual(catalog.models, [catalog.active])
  assert.equal(catalog.active.model, 'H3C')
  assert.ok(!('state' in catalog.active || 'connected' in catalog.active || 'url' in catalog.active))
  for (const path of [
    'jobs',
    'metrics',
    'filaments',
    'assets',
    'printer',
    'models',
    'chat',
    'notifications',
    'admin/invites',
    'downloads/printroom.tgz',
  ]) {
    await request('/api/' + path, undefined, null, {}, 401)
  }
  await request('/api/login', admin, null, { origin: 'https://other.example.org' }, 403)
  const login = await request('/api/login', { ...admin, remember: true })
  const owner = session(login)
  assert.equal(login.cookies[0].maxAge, 2592000)
  const pack = await request('/api/downloads/printroom.tgz', undefined, owner)
  assert.equal(pack.body, 'offline-fixture')
  assert.match(pack.headers['cache-control'], /no-store/)
  await request('/api/downloads/printroom-skill.zip', undefined, owner, {}, 404)
  const cli = { 'x-printroom-cli': '1', origin: undefined }
  const { token } = (await request('/api/login', { ...admin, cli: true }, null, cli)).json()
  assert.ok(token)
  const logged = { ...cli, authorization: 'Bearer ' + token }
  assert.equal((await request('/api/me', undefined, null, logged)).json().user.role, 'admin')
  assert.deepEqual((await request('/api/filaments', undefined, null, logged)).json(), {
    filaments,
    filamentTiers,
  })
  await request('/api/logout', {}, null, logged)
  assert.equal((await request('/api/me', undefined, null, logged)).json().user, null)
  await request('/api/logout', {}, owner)
  await request('/api/jobs', undefined, owner, {}, 401)
})

test('invite, model, private job, local chat, notifications and restart', async (t) => {
  const { request, admin, restart } = await setup(t)
  const owner = session(await request('/api/login', admin))
  const { code } = (await request('/api/admin/invites', { label: 'test', limit: 2 }, owner)).json()
  const register = async (username) =>
    session(await request('/api/register', { username, password: randomUUID(), invite: code }))
  const alice = await register('alice')
  const bob = await register('bob')
  await request('/api/admin/users', undefined, alice, {}, 403)
  const guide = await request('/api/filaments', undefined, alice)
  assert.deepEqual(guide.json(), { filaments, filamentTiers })
  assert.match(guide.headers['cache-control'], /no-store/)
  const inv = await request('/api/assets', undefined, alice)
  assert.equal(inv.json().materials.length, 1)
  assert.ok(filaments.length > inv.json().materials.length)
  assert.ok(!inv.body.includes('local storage'))
  const material = inv.json().materials[0]
  assert.equal(material.grams, 1000)
  const payload = [
    '--print',
    'Content-Disposition: form-data; name="file"; filename="piece.obj"',
    'Content-Type: application/octet-stream',
    '',
    'v 0 0 0',
    'v 1 0 0',
    'v 1 2 1',
    'v 0 2 1',
    'f -4 -3 -2 -1',
    '--print--',
    '',
  ].join('\r\n')
  const { model } = (
    await request('/api/models', payload, alice, { 'content-type': 'multipart/form-data; boundary=print' })
  ).json()
  assert.equal(model.triangles, 2)
  assert.equal((await request('/api/models', undefined, bob)).json().models.length, 0)
  const job = {
    title: 'sample-order',
    private: true,
    modelId: model.id,
    durationMin: 40,
    settings: {
      materialIds: [material.id],
      layerHeight: 0.2,
      nozzle: 0.4,
      walls: 2,
      infill: 15,
      scale: 100,
      copies: 1,
      supports: false,
    },
  }
  const { job: created } = (await request('/api/jobs', job, alice)).json()
  const endpoint = '/api/admin/metrics/' + created.id
  await request(endpoint, {}, alice, {}, 403)
  await request('/api/admin/metrics/rates', {}, bob, {}, 403)
  const { rates } = (
    await request(
      '/api/admin/metrics/rates',
      {
        materialPerKg: 44,
        electricityPerKwh: 0.5,
        laborPerHour: 15,
        machinePerHour: 4,
        shareEstimate: false,
        version: 0,
      },
      owner,
    )
  ).json()
  assert.equal(rates.materialPerKg, 44)
  const estimate = {
    kind: 'estimate',
    grams: 220,
    materialCost: null,
    energyKwh: 0.3,
    laborMin: 12,
    machineMin: 40,
    shipping: 10,
    other: 0,
    compensation: 0,
    wasteG: 5,
    note: 'operator-only',
    version: 0,
  }
  await request(endpoint, estimate, owner)
  const publicView = await request('/api/jobs', undefined, bob)
  assert.ok(!publicView.body.includes(job.title) && !publicView.body.includes(model.id))
  const chat = await request('/api/chat', { message: '现在排队要多久', provider: 'local' }, bob)
  assert.equal(chat.json().provider, 'local')
  assert.ok(!chat.body.includes(job.title))
  await restart()
  assert.equal((await request('/api/jobs', undefined, alice)).json().jobs[0].id, created.id)
  const operatorView = await request('/api/metrics', undefined, owner)
  assert.equal(operatorView.json().admin, true)
  assert.equal(operatorView.json().rates.materialPerKg, 44)
  assert.ok(operatorView.body.includes('operator-only'))
  const ownStats = await request('/api/metrics', undefined, alice)
  assert.equal(ownStats.json().jobs.length, 1)
  assert.equal(ownStats.json().admin, false)
  assert.ok(!ownStats.body.includes('operator-only') && !ownStats.body.includes('materialPerKg'))
  const otherStats = await request('/api/metrics', undefined, bob)
  assert.deepEqual(otherStats.json().jobs, [])
  assert.ok(!otherStats.body.includes(job.title) && !otherStats.body.includes(created.id))
  assert.ok((await request('/api/notifications', undefined, alice)).json().notifications.length > 0)
  await request('/api/jobs/' + created.id + '/action', { action: 'approve' }, owner)
  await request('/api/jobs/' + created.id + '/action', { action: 'start', confirmed: true }, owner)
  await request('/api/jobs/' + created.id + '/action', { action: 'finish' }, owner)
  await request('/api/jobs/' + created.id + '/action', { action: 'clear', confirmed: true }, owner)
  const final = await request('/api/jobs', undefined, alice)
  assert.equal(final.json().jobs[0].status, 'completed')
})

test('bootstraps with an owner-only file, serves on loopback, persists after file is retired', async (t) => {
  const { spawn } = await import('node:child_process')
  const { createServer } = await import('node:net')
  const { once } = await import('node:events')
  const { fileURLToPath } = await import('node:url')
  const dir = await mkdtemp(join(tmpdir(), 'pr-server-'))
  const bootstrap = join(dir, 'bootstrap.json')
  const admin = { username: 'owner', password: randomUUID() }
  await writeFile(bootstrap, JSON.stringify(admin), { mode: 0o600 })
  t.after(() => rm(dir, { recursive: true, force: true }))
  async function launch(seed) {
    const listener = createServer()
    listener.listen(0, '127.0.0.1')
    await once(listener, 'listening')
    const port = listener.address().port
    await new Promise((resolve) => listener.close(resolve))
    const env = {
      PORT: String(port),
      PRINTROOM_DATA: dir,
      ...(seed ? { PRINTROOM_BOOTSTRAP_FILE: bootstrap } : {}),
    }
    const child = spawn(process.execPath, [fileURLToPath(new URL('../server/start.mjs', import.meta.url))], {
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    const done = once(child, 'exit')
    try {
      const ready = await Promise.race([once(child.stdout, 'data'), done.then(() => null)])
      assert.ok(ready)
      const url = 'http://127.0.0.1:' + port
      const response = await fetch(url + '/api/login', {
        method: 'POST',
        headers: { Origin: url, 'Content-Type': 'application/json' },
        body: JSON.stringify(admin),
      })
      assert.equal(response.status, 200)
      assert.equal((await response.json()).user.role, 'admin')
    } finally {
      child.kill('SIGTERM')
      await done
    }
  }
  await launch(true)
  await rm(bootstrap)
  await launch(false)
})

test('Google browser login generates authorization URL locally, requires same-origin start and accepts cancellation', async (t) => {
  const { request } = await setup(t, {
    clientId: 'example.apps.googleusercontent.com',
    clientSecret: randomUUID(),
    redirectUri: origin + '/api/google/callback',
  })
  assert.equal((await request('/api/google/status')).json().enabled, true)
  await request('/api/google/start', { mode: 'login' }, null, { origin: undefined }, 403)
  await request('/api/google/start', { mode: 'register', invite: randomUUID() }, null, {}, 400)
  const begin = await request('/api/google/start', { mode: 'login' })
  const authorization = new URL(begin.json().url)
  assert.equal(authorization.hostname, 'accounts.google.com')
  assert.equal(authorization.searchParams.get('code_challenge_method'), 'S256')
  const cookie = begin.cookies[0]
  assert.ok(cookie.httpOnly && cookie.secure)
  const query = new URLSearchParams({
    state: authorization.searchParams.get('state'),
    error: 'access_denied',
  })
  const finish = await request(
    '/api/google/callback?' + query,
    undefined,
    cookie.name + '=' + cookie.value,
    { origin: undefined },
    302,
  )
  assert.equal(finish.headers.location, '/?googleError=cancelled')
  assert.equal((await request('/api/me')).json().user, null)
})

test('active machine is reflected in public catalog, member view and chat while inventory writes stay restricted', async (t) => {
  const { request, admin } = await setup(t, false, { activeId: 'p2s', models: ['p2s', 'h3c'] })
  const catalog = (await request('/api/catalog')).json()
  assert.equal(catalog.activeId, 'p2s')
  assert.equal(catalog.models[1].support, 'display')
  const owner = session(await request('/api/login', admin))
  const { code } = (await request('/api/admin/invites', { label: 'temporary', limit: 1 }, owner)).json()
  const member = session(
    await request('/api/register', { username: 'member', password: randomUUID(), invite: code }),
  )
  const printer = (await request('/api/printer', undefined, member)).json()
  assert.equal(printer.printerId, 'p2s')
  assert.equal(printer.connected, false)
  const answer = (
    await request('/api/chat', { provider: 'local', message: '打印机的成型范围和料槽？' }, member)
  ).json()
  assert.match(answer.reply, /P2S/)
  assert.doesNotMatch(answer.reply, /H3C|AMS 3H/)
  await request('/api/admin/inventory', undefined, member, {}, 403)
  await request('/api/admin/inventory', {}, member, {}, 403)
})
