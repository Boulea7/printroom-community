import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { buildApp } from '../server/app.mjs'
import { localModels } from '../src/workshop/catalog.mjs'
import { makerModels } from '../src/workshop/makerworld.mjs'

async function setup(t) {
  const dataDir = await mkdtemp(join(tmpdir(), 'pr-workshop-'))
  const owner = { username: 'owner', password: randomUUID() }
  const origin = 'https://print.example.com'
  const app = await buildApp({
    dataDir,
    origin,
    adminUser: owner.username,
    adminPassword: owner.password,
    agentEnv: {},
    google: false,
    mailSend: null,
  })
  t.after(async () => {
    await app.close()
    await rm(dataDir, { recursive: true })
  })
  const request = (url, payload, cookie, method) =>
    app.inject({
      url,
      headers: { host: 'print.example.com', origin, ...(cookie ? { cookie } : {}) },
      method: method ?? (payload === undefined ? 'GET' : 'POST'),
      payload,
    })
  const login = async (credentials) => {
    const result = await request('/api/login', credentials)
    assert.equal(result.statusCode, 200)
    return result.headers['set-cookie'].split(';')[0]
  }
  const cookie = await login(owner)
  return { request, cookie, login }
}

test('站内选件支持登录后按来源、中文和最大边查询，筛选对缺少尺寸的作品不作推断', async (t) => {
  const { request, cookie } = await setup(t)
  assert.equal((await request('/api/workshop')).statusCode, 401)
  const read = (query) => request('/api/workshop' + query, undefined, cookie)
  const all = (await read('')).json().items
  assert.equal(all.length, localModels.length + makerModels.length)
  assert.ok(all.some((m) => m.kind === 'makerworld' && m.region === 'cn'))
  const q = encodeURIComponent('随手盘')
  assert.ok((await read('?source=local&q=' + q + '&maxEdge=128')).json().items.some((m) => m.id === 'duo'))
  assert.ok(!(await read('?maxEdge=127')).json().items.some((m) => m.id === 'duo' || m.kind === 'makerworld'))
  for (const query of ['?maxEdge=', '?maxEdge=0', '?q=a&q=b', '?source=wrong'])
    assert.equal((await read(query)).statusCode, 400)
})

test('导入只接受站内条目，导入去重并保存本人来源，不生成任务', async (t) => {
  const { request, cookie } = await setup(t)
  const url = '/api/workshop/import'
  assert.equal((await request(url, { id: 'duo' })).statusCode, 401)
  for (const item of [{ id: makerModels[0].id }, { id: 'duo', url: makerModels[0].url }, {}])
    assert.ok([400, 404].includes((await request(url, item, cookie)).statusCode))
  const result = await request(url, { id: 'duo' }, cookie)
  assert.equal(result.statusCode, 200, result.body)
  const model = result.json().model
  assert.deepEqual(model.source, { kind: 'local', id: 'duo' })
  assert.deepEqual(model.dimensions, [128, 76, 19])
  assert.equal((await request(url, { id: 'duo' }, cookie)).json().model.id, model.id)
  const path = '/api/models/' + model.id
  const write = (source) => request(path + '/source', source, cookie)
  assert.deepEqual((await write(model.source)).json().source, model.source)
  assert.equal((await write({ kind: 'makerworld', url: makerModels[0].url })).statusCode, 409)
  assert.equal((await write({ ...model.source, notes: 'private' })).statusCode, 400)
  const list = async () => (await request('/api/models', undefined, cookie)).json().models
  assert.equal((await list()).length, 1)
  assert.deepEqual((await list())[0].source, model.source)
  assert.equal((await request('/api/jobs', undefined, cookie)).json().jobs.length, 0)
  assert.equal((await request(path, { confirmId: model.id }, cookie, 'DELETE')).statusCode, 200)
  assert.deepEqual(await list(), [])
})
