import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { ElicitRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { buildApp } from '../../server/app.mjs'

const cliPath = fileURLToPath(new URL('../../cli/printroom.mjs', import.meta.url))
const mcpPath = fileURLToPath(new URL('../main.mjs', import.meta.url))

// Exercise both public clients against a real, temporary HTTP + SQLite service.
// No device, external model, mail provider or production credentials are used.
test('CLI and MCP share a workshop model, an approved private job and its cancellation', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'printroom-workflow-'))
  const inventoryFile = join(dir, 'demo.json')
  const rolls = [200, 200, 1000].map((netG, i) => ({
    id: 'demo-' + i,
    brand: 'Fixture',
    material: 'PLA Basic',
    color: '白色',
    hex: '#ffffff',
    diameter: 1.75,
    netG,
    pack: i === 2 ? '补充装' : '带盘',
    verified: i !== 2,
    code: '',
  }))
  const sample = JSON.stringify({ version: 1, rolls, prints: [], adjustments: [], orders: [], assets: [] })
  await writeFile(inventoryFile, sample)
  const password = randomUUID()
  const app = await buildApp({
    dataDir: dir,
    inventoryFile,
    origin: '',
    secureCookie: false,
    printerFile: '',
    haFile: '',
    agentEnv: {},
    mailSend: null,
    manualMail: true,
    distDir: join(dir, 'empty'),
    catalogFile: '',
    adminUser: 'Fixture',
    adminPassword: password,
  })
  const client = new Client(
    { name: 'workflow-test', version: '1.0.0' },
    { capabilities: { elicitation: { form: {} } } },
  )
  t.after(async () => {
    await client.close()
    await app.close()
    await rm(dir, { recursive: true })
  })
  const site = await app.listen({ port: 0, host: '127.0.0.1' })
  const env = { PATH: process.env.PATH, XDG_CONFIG_HOME: dir, HOME: dir, USERPROFILE: dir }
  const cli = (...args) =>
    new Promise((resolve, reject) => {
      const proc = spawn(process.execPath, [cliPath, ...args, '--site', site, '--json'], { env, cwd: dir })
      let output = ''
      proc.stdout.on('data', (part) => (output += part))
      proc.stderr.resume()
      proc.on('error', reject)
      proc.on('close', (code) => {
        if (code !== 0) return reject(Error('CLI exit ' + code + ' on ' + args[0]))
        try {
          resolve(JSON.parse(output))
        } catch {
          reject(Error('Invalid JSON on ' + args[0]))
        }
      })
      proc.stdin.end(args[0] === 'login' ? password + '\n' : '')
    })
  let approve = false
  client.setRequestHandler(ElicitRequestSchema, () => ({ action: 'accept', content: { approve } }))
  const invoke = async (name, args = {}, expectError = false) => {
    const result = await client.callTool({ name, arguments: args })
    assert.equal(!!result.isError, expectError, result.content[0].text)
    return expectError ? null : JSON.parse(result.content[0].text)
  }

  const profile = await cli('login', 'Fixture', '--password-stdin')
  await client.connect(
    new StdioClientTransport({ command: process.execPath, args: [mcpPath, '--site', site], env }),
  )
  assert.equal((await client.listTools()).tools.length, 18)
  assert.deepEqual(await invoke('whoami'), profile)
  const catalog = await cli('workshop', '随手盘', '--source', 'local', '--max-edge', '130')
  assert.equal(catalog.items[0].id, 'duo')
  assert.deepEqual(await invoke('workshop', { query: '随手盘', source: 'local', maxEdge: 130 }), catalog)
  assert.equal((await cli('import', 'duo')).imported, false)
  await invoke('import_workshop', { itemId: 'duo' }, true)
  assert.equal((await cli('models')).models.length, 0)
  approve = true
  const { nextModelId: modelId } = await invoke('import_workshop', { itemId: 'duo' })
  assert.equal((await cli('import', 'duo', '--confirm')).model.id, modelId)
  assert.equal((await cli('models', '128x76x19')).models[0].workshopId, 'duo')
  const list = await invoke('inventory', { query: 'PLA 白', grams: 350 })
  assert.deepEqual(list, await cli('assets', 'PLA 白', '--grams', '350'))
  const m = list.materials[0]
  assert.equal(m.maxVerifiedRollG, 200)
  assert.equal(m.verifiedG, 400)
  assert.equal(m.pendingG, 1000)
  assert.equal(m.singleRollEnough, false)
  const chat = await invoke('chat', {
    provider: 'local',
    modelId,
    message: '层高零点一六，做两份，填充百分之二十，白色 PLA Basic，不要支撑',
  })
  assert.equal(chat.nextModelId, modelId)
  assert.equal(chat.settings.copies, 2)
  assert.equal(chat.settings.layerHeight, 0.16)
  assert.equal(chat.settings.infill, 20)
  assert.equal(chat.settings.supports, false)
  assert.deepEqual(chat.settings.materialIds, [m.id])
  const {
    draftId,
    job: plan,
    printerConnected,
  } = await invoke('preview_job', { modelId, title: 'Demo', settings: chat.settings })
  assert.equal(plan.private, true)
  assert.equal(printerConnected, false)
  assert.equal((await cli('queue', '--mine')).jobs.length, 0)
  const result = await invoke('submit_job', { draftId })
  assert.equal(result.private, true)
  const { job } = await cli('job', result.id)
  assert.equal(job.modelId, modelId)
  assert.equal(job.status, 'queued')
  assert.equal(job.settings.copies, 2)
  await invoke('submit_job', { draftId }, true)
  assert.equal((await cli('queue', '--mine')).jobs.length, 1)
  const cancelled = await invoke('cancel_job', { jobId: result.id })
  assert.equal(cancelled.status, 'cancelled')
  assert.equal((await cli('job', result.id)).job.status, 'cancelled')
  assert.equal(await readFile(inventoryFile, 'utf8'), sample)
  assert.equal((await cli('logout')).loggedOut, true)
})
