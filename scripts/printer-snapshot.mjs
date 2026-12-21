// For a trusted local adapter, not a web endpoint. Never manufacture a timestamp.
import { writeFileSync, renameSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { isAbsolute } from 'node:path'
import { projectPrinter } from '../server/printer.mjs'
import { loadCatalog } from '../server/catalog.mjs'

const path = process.env.PRINTROOM_PRINTER_FILE
if (!path || !isAbsolute(path)) throw Error('PRINTROOM_PRINTER_FILE 需设置为本机绝对路径')
let text = ''
process.stdin.setEncoding('utf8')
for await (const chunk of process.stdin) {
  text += chunk
  if (text.length > 32768) throw Error('状态快照过大')
}
const active = loadCatalog().active
let snapshot
try {
  snapshot = projectPrinter(JSON.parse(text), 'file', active)
} catch {
  throw Error('无法解析状态快照')
}
const tmp = path + '.' + randomUUID()
writeFileSync(tmp, JSON.stringify(snapshot) + '\n', { flag: 'wx', mode: 0o600 })
renameSync(tmp, path)
console.log(snapshot.connected ? '已同步设备快照' : '设备离线或快照无效')
