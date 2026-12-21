import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { buildApp } from '../server/app.mjs'

const cliPath = fileURLToPath(new URL('../cli/printroom.mjs', import.meta.url))
const part = 'v 0 0 0\nv 10 0 0\nv 0 8 0\nv 0 0 4\nf 1 3 2\nf 1 2 4\nf 1 4 3\nf 2 3 4\n'

function cli(dir, args, input = '') {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cliPath, ...args, '--json'], {
      cwd: dir,
      env: { HOME: dir, USERPROFILE: dir, XDG_CONFIG_HOME: dir, PATH: process.env.PATH },
    })
    let out = ''
    child.stdout.on('data', (b) => {
      out += b
    })
    child.stderr.resume()
    child.on('error', reject)
    child.on('close', (status) => {
      if (status !== 0) return reject(new Error('CLI exited ' + status + ' on ' + args[0]))
      try {
        resolve(JSON.parse(out))
      } catch {
        reject(new Error('Invalid CLI response for ' + args[0]))
      }
    })
    child.stdin.end(input)
  })
}

test('real HTTP: two members, CLI, Studio ticket, bed clearance, delivery and restart', async (t) => {
  const dataDir = await mkdtemp(join(tmpdir(), 'printroom-journey-'))
  const inventoryFile = join(dataDir, 'inventory.json')
  const owner = { username: 'operator', password: randomUUID() }
  const options = {
    dataDir,
    inventoryFile,
    origin: '',
    secureCookie: false,
    printerFile: '',
    haFile: '',
    agentEnv: {},
    mailSend: null,
    manualMail: true,
    distDir: join(dataDir, 'empty'),
    adminUser: owner.username,
    adminPassword: owner.password,
  }
  let app, site
  t.after(async () => {
    await app?.close()
    await rm(dataDir, { recursive: true, force: true })
  })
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
          id: 'A1',
          brand: 'Example',
          material: 'PLA Basic',
          color: '灰',
          hex: '#989898',
          diameter: 1.75,
          pack: '带盘',
          netG: 1000,
          verified: true,
          code: '',
        },
      ],
    }),
  )
  await writeFile(join(dataDir, 'part.obj'), part)
  async function start(port = 0) {
    app = await buildApp(options)
    site = await app.listen({ host: '127.0.0.1', port })
  }
  await start()
  function browser() {
    let cookie
    return async (path, body, method = body ? 'POST' : 'GET', code = 200) => {
      const headers = { Origin: site }
      if (cookie) headers.Cookie = cookie
      if (body && !(body instanceof FormData)) {
        headers['Content-Type'] = 'application/json'
        body = JSON.stringify(body)
      }
      const res = await fetch(site + '/api/' + path, { method, headers, body })
      assert.equal(res.status, code, method + ' ' + path + ' returned ' + res.status)
      const set = res.headers.get('set-cookie')
      if (set) cookie = set.split(';')[0]
      return res.headers.get('content-type')?.includes('json')
        ? res.json()
        : Buffer.from(await res.arrayBuffer())
    }
  }
  const admin = browser(),
    alice = browser(),
    bob = browser()
  const run = (...args) => cli(dataDir, args)
  assert.equal((await admin('login', { ...owner, remember: true })).user.role, 'admin')
  const one = await admin('admin/invites', { label: 'One member', limit: 1 })
  const many = await admin('admin/invites', { label: 'Multiple', limit: null })
  const member = { username: 'Alice', password: randomUUID() }
  await alice('register', { ...member, invite: one.code, remember: true })
  await bob('register', { username: 'Bob', password: randomUUID(), invite: many.code })
  assert.deepEqual(
    (await admin('admin/invites')).invites.map((i) => i.used),
    [1, 1],
  )
  await admin('admin/invites/' + many.invite.id + '/revoke', {})
  const contact = await alice('me', { email: 'alice@example.org', notify: true }, 'PATCH')
  assert.equal(contact.user.notify, true)
  assert.equal((await alice('notifications')).emailEnabled, false)
  const login = await cli(
    dataDir,
    ['login', member.username, '--site', site, '--password-stdin'],
    member.password + '\n',
  )
  assert.equal(login.role, 'member')
  assert.equal((await run('status')).state, 'offline')
  const material = (await run('assets')).materials[0]
  const slots = [{ slot: 1, materialId: material.id }]
  await admin('admin/slots', { slots }, 'PUT')
  const viewed = await run('slots')
  assert.deepEqual(viewed.manualSlots, slots)
  assert.deepEqual(viewed.slots, [])
  const { model } = await run('upload', 'part.obj')
  assert.deepEqual(model.dimensions, [10, 8, 4])
  const mesh = await alice('models/' + model.id + '/preview')
  assert.equal(mesh.length, 84 + 4 * 50)
  assert.equal(mesh.readUInt32LE(80), 4)
  await run('download', model.id, '--out', 'copy.obj')
  assert.equal(await readFile(join(dataDir, 'copy.obj'), 'utf8'), part)
  const request = [model.id, '--materials', material.id, '--title', 'Private corner', '--private']
  assert.equal((await run('preview', ...request)).submitted, false)
  assert.equal((await bob('jobs')).jobs.length, 0)
  const { job } = await run('submit', ...request)
  const published = (await bob('jobs')).jobs[0]
  assert.equal(published.title, '私密任务')
  assert.equal(published.modelId, undefined)
  assert.equal(published.owner, undefined)
  assert.equal(published.settings, undefined)
  assert.equal((await bob('models')).models.length, 0)
  const file = new FormData()
  file.append('file', new Blob([part]), 'bob.obj')
  const secondModel = (await bob('models', file)).model
  const other = (
    await bob('jobs', {
      title: 'Second',
      modelId: secondModel.id,
      settings: job.settings,
      private: false,
      delivery: 'shipping',
    })
  ).job
  assert.equal(other.position, 2)
  assert.ok(other.waitMin >= job.durationMin)
  assert.equal((await run('wait')).own[0].position, 1)
  const act = (id, action, code = 200) =>
    admin('jobs/' + id + '/action', { action, confirmed: true }, 'POST', code)
  await act(job.id, 'approve')
  await act(other.id, 'approve')
  const { handoff } = await act(job.id, 'handoff')
  assert.equal(handoff.dispatched, false)
  const ticket = JSON.parse(await readFile(join(dataDir, 'handoffs', handoff.handoffId + '.json'), 'utf8'))
  assert.equal(ticket.jobId, job.id)
  assert.equal(ticket.materials[0].id, material.id)
  assert.equal(await readFile(join(dataDir, ticket.modelPath), 'utf8'), part)
  await act(job.id, 'start')
  await act(job.id, 'pause')
  await act(job.id, 'resume')
  assert.equal((await act(job.id, 'finish')).job.status, 'awaiting_clear')
  const port = Number(new URL(site).port)
  await app.close()
  await start(port)
  assert.equal((await run('queue', '--mine')).jobs[0].status, 'awaiting_clear')
  assert.deepEqual((await bob('assets')).manualSlots, slots)
  await act(other.id, 'start', 409)
  assert.equal((await act(job.id, 'clear')).job.deliveryStatus, 'awaiting_pickup')
  assert.equal((await act(job.id, 'deliver')).job.deliveryStatus, 'delivered')
  assert.equal((await act(other.id, 'start')).job.status, 'printing')
  await act(other.id, 'finish')
  assert.equal((await act(other.id, 'clear')).job.deliveryStatus, 'awaiting_shipping')
  await act(other.id, 'deliver')
  assert.equal((await run('wait')).waitMin, 0)
  const messages = (await run('notifications')).notifications
  assert.ok(messages.length >= 3 && messages.some((m) => !m.read))
  await alice('notifications/read', {})
  assert.ok((await run('notifications')).notifications.every((m) => m.read))
  assert.equal((await run('chat', '现在有什么材料', '--provider', 'local')).provider, 'local')
  const binary = process.env.PRINTROOM_BLENDER || 'blender'
  await t.test('local assistant creates a downloadable Blender draft without enqueuing it', async (t) => {
    if (spawnSync(binary, ['-b', '--version'], { timeout: 10000 }).status !== 0)
      return t.skip('Blender not installed')
    const draft = await run('chat', '做一个 40×18×2 mm 的灰色标签，孔径 4 mm', '--provider', 'local')
    assert.deepEqual(draft.model.dimensions, [40, 18, 2])
    assert.ok(draft.model.triangles > 4)
    assert.equal((await alice('models/' + draft.model.id + '/download')).length, draft.model.size)
    assert.equal((await run('wait')).own.length, 0)
  })
  await run('logout')
  assert.equal((await alice('me')).user.username, member.username)
  for (const account of [alice, bob, admin]) {
    await account('logout', {})
    assert.equal((await account('me')).user, null)
  }
})
