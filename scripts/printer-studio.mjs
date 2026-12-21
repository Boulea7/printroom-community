#!/usr/bin/env node
// Interactive operator utility, not imported by the web process. No send/start command.
import { DatabaseSync } from 'node:sqlite'
import { saveStudioReceipt } from '../server/studio-receipt.mjs'
import { loadCatalog } from '../server/catalog.mjs'
import {
  readFileSync,
  realpathSync,
  existsSync,
  writeFileSync,
  mkdtempSync,
  copyFileSync,
  rmSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'

function check(ok, message) {
  if (!ok) throw new Error(message)
}
const json = (path) => JSON.parse(readFileSync(path, 'utf8'))
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i
export function loadTicket(dataDir) {
  const db = new DatabaseSync(join(dataDir, 'printroom.sqlite'), { readOnly: true })
  let row
  try {
    row = db
      .prepare(
        `SELECT j.id,j.printer_id,j.handoff_id,j.status,j.model_id,j.handoff_lock,m.format,m.digest,u.disabled FROM jobs j
      LEFT JOIN users u ON u.id=j.user_id
      LEFT JOIN models m ON m.id=j.model_id
      WHERE j.status IN ('queued','ready','printing','paused','awaiting_clear')
      ORDER BY CASE WHEN j.status IN ('queued','ready') THEN 1 ELSE 0 END, j.rank, j.rowid LIMIT 1`,
      )
      .get()
  } finally {
    db.close()
  }
  check(
    row?.status === 'ready' && row.disabled === 0 && !row.handoff_lock && uuid.test(row.handoff_id),
    '请先在队列确认清台，审核并交接队首任务',
  )
  const ticket = json(join(dataDir, 'handoffs', row.handoff_id + '.json'))
  check(
    ticket.handoffId === row.handoff_id &&
      ticket.printerId === row.printer_id &&
      ticket.jobId === row.id &&
      row.model_id === ticket.modelId &&
      uuid.test(row.model_id) &&
      row.format === ticket.format &&
      ['stl', 'obj', '3mf'].includes(row.format),
    '交接已失效',
  )
  const path = join(realpathSync(dataDir), 'models', row.model_id + '.' + row.format)
  check(
    realpathSync(path) === path &&
      createHash('sha256').update(readFileSync(path)).digest('hex') === row.digest,
    '模型文件已变动，请重新提交',
  )
  return { ticket, path, digest: row.digest }
}

function requireH3C(ticket) {
  check(
    ticket.printerId === 'h3c' && ticket.support === 'h3c' && ticket.printerModel === 'H3C',
    '该交接单不适用 H3C，请在对应机型的软件中手动操作',
  )
}

export function buildProcess(ticket, machine, processProfile, filament) {
  requireH3C(ticket)
  const s = ticket.settings
  check(
    ticket.format === 'stl' && s.copies === 1 && s.materialIds.length === 1,
    '自动预切仅限单份、单色的 STL。请在 Studio 手动配置其他任务',
  )
  check(
    ![machine, processProfile, filament].some(
      (p) => p.inherits || (p.from === 'system' && Object.keys(p).length < 20),
    ),
    '需从可信 Studio 提供完整配置，不能直接传入带继承的资源片段',
  )
  check(
    machine.printer_model === 'Bambu Lab H3C' &&
      Array.isArray(machine.nozzle_diameter) &&
      machine.nozzle_diameter.every((d) => Number(d) === s.nozzle) &&
      machine.nozzle_diameter.length > 0,
    '请使用匹配喷嘴的 H3C 完整机型配置',
  )
  const spool = ticket.materials[0]
  check(
    spool?.id === s.materialIds[0] &&
      spool.diameter === 1.75 &&
      spool.material === 'PLA Basic' &&
      filament.filament_type?.[0] === 'PLA' &&
      Number(filament.filament_diameter?.[0]) === 1.75 &&
      /PLA Basic/i.test(String(filament.name || filament.filament_settings_id)),
    '自动预切仅限匹配的 PLA Basic 1.75 mm，其他耗材请在 Studio 中配置',
  )
  check(
    Number.isFinite(s.layerHeight) &&
      s.layerHeight > 0 &&
      s.layerHeight <= s.nozzle * 0.8 + 1e-6 &&
      Number.isFinite(s.infill) &&
      s.infill >= 0 &&
      s.infill <= 100 &&
      Number.isInteger(s.walls) &&
      s.walls > 0 &&
      typeof s.supports === 'boolean' &&
      Number.isFinite(s.scale) &&
      s.scale >= 1 &&
      s.scale <= 1000,
    '请复核参数范围',
  )
  return {
    ...processProfile,
    layer_height: String(s.layerHeight),
    sparse_infill_density: s.infill + '%',
    wall_loops: String(s.walls),
    enable_support: s.supports ? '1' : '0',
  }
}

function run(command, args, cwd) {
  const result = spawnSync(command, args, { shell: false, cwd, timeout: 300000, stdio: 'ignore' })
  check(!result.error && result.status === 0, 'Studio 未能完成，请检查本机安装、机型及完整配置文件')
}

function main() {
  const dir = resolve(process.env.PRINTROOM_DATA || fileURLToPath(new URL('../.data/', import.meta.url)))
  const mode = process.argv[2] || 'inspect'
  check(
    ['inspect', 'open', 'slice'].includes(mode),
    '用法：node scripts/printer-studio.mjs inspect | open 交接编号 | slice 交接编号',
  )
  const { ticket, path, digest } = loadTicket(dir)
  const device = loadCatalog().active
  check(
    ticket.printerId === device.id &&
      ticket.printerModel === device.model &&
      ticket.support === device.support,
    '当前目录与交接单的机型不一致，请先核实 PRINTROOM_CATALOG_FILE',
  )
  if (mode === 'inspect') {
    console.log(JSON.stringify({ ...ticket, modelPath: undefined }, null, 2))
    return
  }
  check(process.argv[3] === ticket.handoffId, '请先 inspect 并确认交接编号')
  requireH3C(ticket)
  const app = findApp()
  if (mode === 'open') {
    check(ticket.format !== '3mf', '3MF 请在 Studio 内选择仅导入几何，勿直接执行外来切片。文件位置 ' + path)
    run('/usr/bin/open', ['-a', app, path], dir)
    console.log('已请求打开模型。请核对 H3C、板面、材料映射和切片参数，未发送打印。')
    return
  }
  const result = sliceEstimate(ticket, path, digest)
  const latest = loadTicket(dir)
  check(
    latest.digest === digest && JSON.stringify(latest.ticket) === JSON.stringify(ticket),
    '交接发生变更，请重新预切',
  )
  const db = new DatabaseSync(join(dir, 'printroom.sqlite'))
  try {
    db.exec('PRAGMA busy_timeout=5000')
    saveStudioReceipt(db, ticket, digest, result)
  } finally {
    db.close()
  }
  console.log(JSON.stringify(result, null, 2))
  console.log('预切回执已保存，在队列详情刷新并复核后可采用预计时长。')
  console.log('仅供估算。请在 Studio 重新切片并核对结果，未发送打印。')
}

function findApp() {
  const local = join(homedir(), 'Applications/BambuStudio.app')
  return realpathSync(
    process.env.PRINTROOM_STUDIO_APP || (existsSync(local) ? local : '/Applications/BambuStudio.app'),
  )
}

// Resolve the app's own profiles, including its machine templates. No inherited
// fragments or third-party G-code are taken from the user's upload.
function preset(app, kind, name, depth = 0) {
  check(depth < 12 && !name.includes('/'), '无法展开本机预设层级')
  const data = json(join(app, 'Contents/Resources/profiles/BBL', kind, name + '.json'))
  const { inherits, include = [], ...fields } = data
  const result = inherits ? preset(app, kind, inherits, depth + 1) : {}
  for (const part of include) Object.assign(result, preset(app, kind, part, depth + 1))
  return Object.assign(result, fields)
}
export function sliceEstimate(ticket, path, digest) {
  requireH3C(ticket)
  const app = findApp()
  check(
    process.platform === 'darwin' && ticket.settings.nozzle === 0.4,
    '离线预估仅支持 Mac 与出厂 0.4 mm 喷嘴',
  )
  const machine = preset(app, 'machine', 'Bambu Lab H3C 0.4 nozzle')
  const filament = preset(app, 'filament', 'Bambu PLA Basic @BBL H3C')
  const profile = buildProcess(ticket, machine, preset(app, 'process', '0.20mm Standard @BBL H3C'), filament)
  const out = mkdtempSync('/private/tmp/printroom-preview-')
  try {
    for (const [key, obj] of Object.entries({ machine, process: profile, filament }))
      writeFileSync(join(out, key + '.json'), JSON.stringify(obj), { mode: 0o600, flag: 'wx' })
    copyFileSync(path, join(out, 'model.stl'))
    if (digest)
      check(
        createHash('sha256')
          .update(readFileSync(join(out, 'model.stl')))
          .digest('hex') === digest,
        '预切模型已变化',
      )
    const sandbox = [
      '(version 1)',
      '(allow default)',
      '(deny network*)',
      '(deny file-read* (subpath "/Users"))',
      '(allow file-read* (subpath ' + JSON.stringify(app) + '))',
      '(allow file-read-metadata (literal "/Users") (literal ' +
        JSON.stringify(homedir()) +
        ') (literal ' +
        JSON.stringify(join(homedir(), 'Applications')) +
        '))',
      '(deny file-write*)',
      '(allow file-write* (subpath "' + out + '") (literal "/dev/null"))',
      '(deny mach-lookup (global-name "com.apple.authd") (global-name "com.apple.coreservices.launchservicesd") (global-name "com.apple.windowserver.active") (global-name "com.apple.pasteboard.1"))',
    ].join('\n')
    const result = spawnSync(
      '/usr/bin/sandbox-exec',
      [
        '-p',
        sandbox,
        join(app, 'Contents/MacOS/BambuStudio'),
        '--datadir',
        out,
        '--scale',
        String(ticket.settings.scale / 100),
        '--arrange',
        '1',
        '--curr-bed-type',
        'Textured PEI Plate',
        '--load-settings',
        join(out, 'machine.json') + ';' + join(out, 'process.json'),
        '--load-filaments',
        join(out, 'filament.json'),
        '--slice',
        '0',
        join(out, 'model.stl'),
      ],
      {
        shell: false,
        cwd: out,
        timeout: 180000,
        encoding: 'utf8',
        maxBuffer: 1048576,
        env: { PATH: '/usr/bin:/bin', HOME: out, CFFIXED_USER_HOME: out, TMPDIR: out },
      },
    )
    check(!result.error && result.status === 0, 'Studio 预估未完成，请在本机手动切片')
    const report = json(join(out, 'result.json'))
    const plate = report.sliced_plates?.[0]
    check(
      report.return_code === 0 &&
        report.sliced_plates?.length === 1 &&
        plate.total_predication > 0 &&
        plate.filaments?.[0]?.total_used_g > 0,
      '未得到单盘切片结果',
    )
    return {
      durationMin: Math.ceil(plate.total_predication / 60),
      seconds: Math.ceil(plate.total_predication),
      grams: Math.round(plate.filaments[0].total_used_g * 1000) / 1000,
      warning: /T65535/.test(result.stdout + result.stderr)
        ? 'Studio 报告 T65535，请在桌面端核对切片'
        : plate.warning_message || /\[error\]|\[warning\]/i.test(result.stdout + result.stderr)
          ? 'Studio 输出诊断，请在桌面端核对'
          : '',
      dispatched: false,
    }
  } finally {
    rmSync(out, { recursive: true })
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    main()
  } catch (error) {
    console.error(
      error.code || error instanceof SyntaxError ? '请检查本机服务数据、文件权限和配置格式' : error.message,
    )
    process.exitCode = 1
  }
}
