#!/usr/bin/env node
// Interactive operator utility, not imported by the web process. No send/start command.
import { DatabaseSync } from 'node:sqlite'
import { isDeepStrictEqual } from 'node:util'
import { saveStudioReceipt, wallRetryWarning } from '../server/studio-receipt.mjs'
import { combinePlate } from './studio-project.mjs'
import { inspect } from '../server/models.mjs'
import { studioPlan } from '../src/studio-settings.mjs'
import { loadCatalog } from '../server/catalog.mjs'
import { readFileSync, realpathSync, existsSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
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
        `SELECT j.*,m.format,m.digest,u.disabled FROM jobs j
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
      (row.settings === undefined || JSON.stringify(ticket.settings) === row.settings) &&
      ['stl', 'obj', '3mf', 'step', 'stp'].includes(row.format),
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
  check(ticket.format === 'stl', '切片器只接收已提取的 STL 几何')
  const plan = studioPlan(s, ticket.materials, ticket.format)
  check(!plan.reason, plan.reason)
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
  check(
    filament.filament_type?.[0] === plan.family &&
      Number(filament.filament_diameter?.[0]) === plan.diameter &&
      (filament.name || filament.filament_settings_id?.[0]) === plan.filament &&
      (!filament.filament_id || filament.filament_id === plan.filamentId) &&
      (!filament.compatible_printers || filament.compatible_printers.includes(plan.machine)) &&
      (!machine.name || machine.name === plan.machine) &&
      (!processProfile.name || processProfile.name === plan.process) &&
      (!processProfile.compatible_printers || processProfile.compatible_printers.includes(plan.machine)),
    '材料或工艺预设与当前机型不符，请在 Studio 核对',
  )
  check(
    Number.isFinite(s.layerHeight) &&
      s.layerHeight >= Number(machine.min_layer_height?.[0] ?? 0.04) &&
      s.layerHeight <= Number(machine.max_layer_height?.[0] ?? 0.48) &&
      s.layerHeight <= s.nozzle * 0.8 + 1e-6 &&
      Number.isFinite(s.infill) &&
      s.infill >= 0 &&
      s.infill <= 100 &&
      Number.isInteger(s.walls) &&
      s.walls > 0 &&
      s.walls <= 20 &&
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
    // Studio rejects the default Grid pattern at 100%. Its CLI name for Rectilinear is zig-zag.
    ...(s.infill === 100 ? { sparse_infill_pattern: 'zig-zag' } : {}),
    wall_loops: String(s.walls),
    enable_support: s.supports ? '1' : '0',
  }
}

function run(command, args, cwd) {
  const result = spawnSync(command, args, { shell: false, cwd, timeout: 300000, stdio: 'ignore' })
  check(!result.error && result.status === 0, 'Studio 未能完成，请检查本机安装、机型及完整配置文件')
}

async function main() {
  const dir = resolve(process.env.PRINTROOM_DATA || fileURLToPath(new URL('../.data/', import.meta.url)))
  const mode = process.argv[2] || 'inspect'
  check(
    ['inspect', 'open', 'slice', 'prepare'].includes(mode),
    '用法：node scripts/printer-studio.mjs inspect | open 交接编号 | slice 交接编号 | prepare 交接编号',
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
    const studio =
      device.support === 'h3c' ? studioPlan(ticket.settings, ticket.materials, ticket.format) : undefined
    console.log(JSON.stringify({ ...ticket, modelPath: undefined, studio }, null, 2))
    return
  }
  check(process.argv[3] === ticket.handoffId, '请先 inspect 并确认交接编号')
  requireH3C(ticket)
  const app = findApp()
  if (mode === 'open') {
    check(!['step', 'stp'].includes(ticket.format), 'STEP 请在本机手动核对并导入。文件位置 ' + path)
    check(ticket.format !== '3mf', '3MF 请在 Studio 内选择仅导入几何，勿直接执行外来切片。文件位置 ' + path)
    run('/usr/bin/open', ['-a', app, path], dir)
    console.log('已请求打开模型。请核对 H3C、板面、材料映射和切片参数，未发送打印。')
    return
  }
  const result = await sliceEstimate(ticket, path, digest, mode === 'prepare')
  const latest = loadTicket(dir)
  check(
    latest.digest === digest && JSON.stringify(latest.ticket) === JSON.stringify(ticket),
    '交接发生变更，请重新预切',
  )
  if (mode === 'prepare') {
    const folder = join(realpathSync(dir), 'handoffs')
    check(realpathSync(folder) === folder, '请核对本地交接目录')
    const target = join(folder, ticket.handoffId + '.stl')
    try {
      writeFileSync(target, result.mesh, { flag: 'wx', mode: 0o600 })
    } catch (error) {
      if (error.code === 'EEXIST') throw new Error('该编号的几何文件已存在，未覆盖。请核对 ' + target)
      throw error
    }
    console.log(target)
    console.log(JSON.stringify(result.applied, null, 2))
    if (result.warning) console.log(result.warning)
    console.log(
      '已合并所有份数和缩放。请在 Studio 按毫米导入 1 件、缩放 100%，手动设置材料与工艺并重新切片。未改队列，未发送打印。',
    )
    return
  }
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
const plateType = 'Textured PEI Plate'
const close = (a, b, precision = 1e-5) => Number.isFinite(a) && Math.abs(a - b) < precision
const round = (v) => Math.round(v * 1000) / 1000

// Read the effective profile and the actual plate report separately. For example,
// Studio may accept a 2.85 mm filament file while silently keeping a Standard nozzle.
export function verifySlice(ticket, report, used, geometry) {
  const s = ticket.settings
  const plan = studioPlan(s, ticket.materials, ticket.format)
  check(!plan.reason, plan.reason)
  const plate = report.sliced_plates?.[0]
  const spool = plate?.filaments?.[0]
  check(
    report.return_code === 0 &&
      report.sliced_plates?.length === 1 &&
      plate?.filaments?.length === 1 &&
      plate.total_predication > 0 &&
      spool?.total_used_g > 0,
    '未得到单盘、单色的完整切片结果，请在 Studio 核对排版和分盘',
  )
  const one = (key) => (Array.isArray(used[key]) && used[key].length === 1 ? used[key][0] : undefined)
  const color = one('filament_colour')?.toUpperCase()
  check(
    used.printer_settings_id === plan.machine &&
      used.printer_model === 'Bambu Lab H3C' &&
      used.curr_bed_type === plateType &&
      used.print_settings_id === plan.process &&
      Number(one('nozzle_diameter')) === s.nozzle &&
      one('nozzle_volume_type') === plan.type &&
      one('extruder_nozzle_volume_type') === plan.type &&
      Number(one('extruder_nozzle_diameter')) === s.nozzle &&
      Number(one('filament_diameter_map')) === s.nozzle &&
      Number(one('filament_volume_map')) === (plan.type === 'TPU285' ? 4 : 0) &&
      used.filament_extruder_variant?.includes('Direct Drive ' + plan.type) &&
      one('filament_settings_id') === plan.filament &&
      one('filament_type') === plan.family &&
      one('filament_ids') === plan.filamentId &&
      spool.filament_id === plan.filamentId &&
      Number(one('filament_diameter')) === plan.diameter &&
      (!plan.hex || color === plan.hex),
    'Studio 回读的机型、板材、喷头或耗材与交接单不符，请手工核对',
  )
  const layerHeight = Number(used.layer_height)
  const infill =
    typeof used.sparse_infill_density === 'string' && used.sparse_infill_density.endsWith('%')
      ? Number(used.sparse_infill_density.slice(0, -1))
      : NaN
  const walls = Number(used.wall_loops)
  const supports = used.enable_support === '1'
  check(
    close(report.layer_height, s.layerHeight) &&
      close(layerHeight, s.layerHeight) &&
      close(infill, s.infill) &&
      (s.infill !== 100 || used.sparse_infill_pattern === 'zig-zag') &&
      walls === s.walls &&
      ['0', '1'].includes(used.enable_support) &&
      supports === s.supports &&
      Number(used.initial_layer_print_height) > 0,
    'Studio 回读的层高、填充、墙圈或支撑与交接单不符，请手工核对',
  )
  const objects = plate.objects
  check(Array.isArray(objects) && objects.length === s.copies, '切片件数与申请不符，请核对排版')
  const dimensions = geometry.dimensions.map((v) => (v * s.scale) / 100)
  // The input dimensions are rounded to 0.001 mm, with a maximum 10x scale.
  for (const { bbox, triangle_count } of objects) {
    check(
      triangle_count === geometry.triangles &&
        close(bbox?.z, 0, 0.001) &&
        [bbox.width, bbox.depth, bbox.height].every((v, i) => close(v, dimensions[i], 0.01)),
      '预切尺寸、面数或贴板位置异常，请在 Studio 核对朝向、缩放和底面',
    )
  }
  const { width, depth, height } = objects[0].bbox
  return {
    layerHeight,
    initialLayer: Number(used.initial_layer_print_height),
    nozzle: Number(one('nozzle_diameter')),
    walls,
    supports,
    infill,
    copies: objects.length,
    dimensions: [width, depth, height].map(round),
    material: plan.material,
    diameter: Number(one('filament_diameter')),
    type: one('nozzle_volume_type'),
    filamentId: spool.filament_id,
    hex: plan.hex ? color : null,
    bed: used.curr_bed_type,
  }
}

export async function sliceEstimate(ticket, path, digest, prepare = false) {
  requireH3C(ticket)
  check(process.platform === 'darwin', '离线预估仅支持 Mac')
  const plan = studioPlan(ticket.settings, ticket.materials, ticket.format)
  check(!plan.reason, plan.reason)
  const app = findApp()
  const machine = preset(app, 'machine', plan.machine)
  const filament = preset(app, 'filament', plan.filament)
  if (plan.hex) filament.filament_colour = [plan.hex]
  const profile = buildProcess(
    { ...ticket, format: 'stl' },
    machine,
    preset(app, 'process', plan.process),
    filament,
  )
  // Never give an uploaded project or its settings to Studio. Use precisely
  // the geometry shown on the website, including unit and transform handling.
  const source = readFileSync(path)
  if (digest) check(createHash('sha256').update(source).digest('hex') === digest, '预切模型已变化')
  const geometry = await inspect(ticket.format, source)
  check(geometry.triangles * ticket.settings.copies <= 2_000_000, '本次总面数过多，请先减面或减少份数')
  const mesh = await inspect(ticket.format, source, geometry.triangles)
  const inputs = { ticket, app, machine, profile, filament, mesh, plan, geometry, prepare }
  const first = runOffline(inputs)
  if (!first.retry) return first
  return runOffline(inputs, first.retry)
}

// A successful exit code alone is insufficient. Never accept a plate that logged
// this clipping error. A clean second slice may use another native wall generator.
export function checkDiagnostics(diagnostics, plate, used, plan, nozzle, retry) {
  check(
    !/could not found extruder|incompatible|conflict.*detected/i.test(diagnostics),
    'Studio 报告预设或挤出机冲突，请在桌面端复查',
  )
  const errors = diagnostics.split(/\r?\n/).filter((line) => /\[(?:error|fatal)\]/i.test(line))
  check(
    !errors.some((line) => (line.match(/\[(?:error|fatal)\]/gi) ?? []).length > 1),
    'Studio 同时报告多项错误，请在桌面端复查',
  )
  const unexpected = errors.filter(
    (line) =>
      !/\[error\]\s+\[GCodeProcessor\.cpp:\d+ process_T\] Invalid T command \(T65535\)\.\s*$/.test(line),
  )
  const fail = 'Studio 报告切片错误，请在桌面端复查'
  if (!unexpected.length && !retry) return false
  check(!plate.warning_message && !/\[warning\]/i.test(diagnostics), fail)
  if (retry) {
    check(!unexpected.length && isDeepStrictEqual(used, { ...retry.used, wall_generator: 'arachne' }), fail)
    return false
  }
  check(
    unexpected.every((line) =>
      /\[error\]\s+\[FillFloatingConcentric\.cpp:487 detect_floating_line\] ZFiller: encounter idx from clip: \d+\s*$/.test(
        line,
      ),
    ) &&
      plan.material === 'PLA Basic' &&
      [0.4, 0.6].includes(nozzle) &&
      used.wall_generator === 'classic' &&
      used.detect_floating_vertical_shell === '1' &&
      used.detect_overhang_wall === '1' &&
      used.detect_narrow_internal_solid_infill === '1' &&
      used.ensure_vertical_shell_thickness === 'enabled',
    fail,
  )
  return true
}

function runOffline(inputs, retry) {
  const { ticket, app, machine, profile, filament, mesh, plan, geometry, prepare } = inputs
  const out = mkdtempSync('/private/tmp/printroom-preview-')
  try {
    const processProfile = retry ? { ...profile, wall_generator: 'arachne' } : profile
    for (const [key, obj] of Object.entries({ machine, process: processProfile, filament }))
      writeFileSync(join(out, key + '.json'), JSON.stringify(obj), { mode: 0o600, flag: 'wx' })
    writeFileSync(join(out, 'model.stl'), mesh, { mode: 0o600, flag: 'wx' })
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
        '--allow-rotations=0',
        '--ensure-on-bed',
        '--clone-objects',
        String(ticket.settings.copies),
        '--check-preset',
        '--curr-bed-type',
        plateType,
        '--nozzle-volume-type',
        plan.type,
        '--extruder-nozzle-count',
        '1',
        '--extruder-nozzle-volume-type',
        plan.type,
        '--extruder-nozzle-diameter',
        String(ticket.settings.nozzle),
        // NozzleVolumeType in Studio 2.9.2.65 PrintConfig.hpp. Verify the
        // effective mapping and variant before accepting a single-color result.
        '--filament-volume-map',
        plan.type === 'TPU285' ? '4' : '0',
        '--filament-diameter-map',
        String(ticket.settings.nozzle),
        '--export-settings',
        join(out, 'used.json'),
        '--load-settings',
        join(out, 'machine.json') + ';' + join(out, 'process.json'),
        '--load-filaments',
        join(out, 'filament.json'),
        '--slice',
        '0',
        ...(prepare ? ['--export-stl'] : []),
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
    const used = json(join(out, 'used.json'))
    const applied = verifySlice(ticket, report, used, geometry)
    const plate = report.sliced_plates[0]
    const diagnostics = result.stdout + '\n' + result.stderr
    const tCode = /T65535/.test(diagnostics)
    if (checkDiagnostics(diagnostics, plate, used, plan, ticket.settings.nozzle, retry))
      return { retry: { used, tCode } }
    if (retry) applied.retriedWith = 'arachne'
    return {
      ...(prepare ? { mesh: combinePlate(join(out, 'stl'), plate.objects) } : {}),
      applied,
      durationMin: Math.ceil(plate.total_predication / 60),
      seconds: Math.ceil(plate.total_predication),
      grams: Math.round(plate.filaments[0].total_used_g * 1000) / 1000,
      warning: retry
        ? wallRetryWarning(tCode || retry.tCode)
        : tCode
          ? 'Studio 报告 T65535，请在桌面端核对切片'
          : plate.warning_message || /\[error\]|\[warning\]/i.test(diagnostics)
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
    await main()
  } catch (error) {
    console.error(
      error.code || error instanceof SyntaxError ? '请检查本机服务数据、文件权限和配置格式' : error.message,
    )
    process.exitCode = 1
  }
}
