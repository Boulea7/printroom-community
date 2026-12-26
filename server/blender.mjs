import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, writeFile, readFile, rm, open } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'

const run = promisify(execFile)
const script = fileURLToPath(new URL('../scripts/blender-worker.py', import.meta.url))
// Only these curated messages may leave the server. Never forward the subprocess error.
export class ModelingError extends Error {
  constructor(statusCode, message) {
    super(message)
    this.statusCode = statusCode
  }
}
const fail = (statusCode, message) => {
  throw new ModelingError(statusCode, message)
}
const limits = {
  tag: { width: [40, 12, 330], depth: [18, 8, 320], height: [2, 0.8, 325], hole: [4, 1, 20] },
  box: { width: [80, 8, 330], depth: [60, 8, 320], height: [32, 3, 325], wall: [2, 0.8, 20] },
  pad: { diameter: [24, 4, 320], height: [3, 0.8, 325] },
  edit: {
    scale: [1, 0.01, 100],
    faces: [null, 4, 200000],
    width: [null, 0.1, 330],
    depth: [null, 0.1, 320],
    height: [null, 0.1, 325],
  },
}
const labels = {
  width: '宽度',
  depth: '深度',
  height: '高度',
  hole: '孔径',
  wall: '壁厚',
  diameter: '直径',
  scale: '缩放倍数',
  faces: '目标面数',
}
function validate(spec) {
  const kind = spec?.kind
  if (typeof kind !== 'string' || !Object.hasOwn(limits, kind))
    fail(400, '请选择标签、收纳盒、圆垫或调整 STL')
  const cfg = { kind }
  for (const key of Object.keys(spec)) {
    if (key !== 'kind' && !(key === 'rotate' && kind === 'edit') && !Object.hasOwn(limits[kind], key))
      fail(400, '包含不支持的建模参数')
  }
  for (const [key, [defaultValue, min, max]] of Object.entries(limits[kind])) {
    if (!Object.hasOwn(spec, key) && defaultValue === null) continue
    const v = Object.hasOwn(spec, key) ? spec[key] : defaultValue
    if (!Number.isFinite(v) || v < min || v > max || (key === 'faces' && !Number.isInteger(v)))
      fail(400, labels[key] + '范围为 ' + min + '–' + max)
    cfg[key] = v
  }
  if (kind === 'edit') {
    if (Object.hasOwn(spec, 'scale') && ['width', 'depth', 'height'].some((key) => Object.hasOwn(cfg, key)))
      fail(400, '外尺寸和缩放比例只能选一种，请分两次调整')
    const a = Object.hasOwn(spec, 'rotate') ? spec.rotate : [0, 0, 0]
    if (
      !Array.isArray(a) ||
      a.length !== 3 ||
      !Array.from(a).every((v) => Number.isFinite(v) && Math.abs(v) <= 360)
    )
      fail(400, '请分别填写 X、Y、Z 的角度，每轴 -360° 到 360°')
    cfg.rotate = [...a]
  }
  if (kind === 'tag' && Math.min(cfg.width, cfg.depth) < cfg.hole + 4) fail(400, '挂孔边缘至少保留 2 mm')
  if (kind === 'box' && (Math.min(cfg.width, cfg.depth) < cfg.wall * 2 + 2 || cfg.height < cfg.wall + 1))
    fail(400, '壁厚过大，无法保留盒内空间')
  return cfg
}

let working = false
export async function transform(inputPath, spec) {
  const cfg = validate(spec)
  if (cfg.kind === 'edit' ? typeof inputPath !== 'string' || !/\.stl$/i.test(inputPath) : inputPath != null)
    fail(400, '调整模型仅支持已上传的 STL，新建模型请勿附带文件')
  if (working) fail(429, '建模工作台正忙，请稍后重试')
  working = true
  let cwd
  try {
    cwd = await mkdtemp(join(tmpdir(), 'printroom-mesh-'))
    if (inputPath) {
      const f = await open(inputPath, 'r')
      try {
        const stat = await f.stat()
        if (!stat.isFile() || stat.size > 20 * 1024 * 1024) fail(422, '仅支持 20 MiB 以内的 STL 调整')
        await writeFile(join(cwd, 'in.stl'), await f.readFile(), { mode: 0o600 })
      } finally {
        await f.close()
      }
    }
    await writeFile(join(cwd, 'spec.json'), JSON.stringify(cfg), { mode: 0o600 })
    await run(
      process.env.PRINTROOM_BLENDER || 'blender',
      [
        '--background',
        '--factory-startup',
        '--disable-autoexec',
        '--threads',
        '2',
        '--offline-mode',
        '--python-exit-code',
        '3',
        '--python',
        script,
      ],
      {
        cwd,
        timeout: 60_000,
        killSignal: 'SIGKILL',
        maxBuffer: 128 * 1024,
        env: {
          PATH: process.env.PATH,
          HOME: cwd,
          TMPDIR: cwd,
          BLENDER_USER_RESOURCES: cwd,
          OMP_NUM_THREADS: '2',
        },
      },
    )
    const buffer = await readFile(join(cwd, 'out.stl'))
    if (
      buffer.length < 134 ||
      buffer.length > 10000084 ||
      buffer.length !== 84 + 50 * buffer.readUInt32LE(80)
    )
      fail(422, '建模结果异常，请调整参数')
    return { filename: 'printroom-' + cfg.kind + '.stl', buffer }
  } catch (e) {
    if (e.statusCode) throw e
    if (e.killed) fail(504, '建模超过 60 秒，已停止。请稍后重试，大模型可以先减少面数。')
    if (e.code === 'ENOENT' && e.syscall?.startsWith('spawn'))
      fail(503, '建模服务未就绪，请联系机主检查 Blender。')
    if (e.stdout?.includes('FLAT_AXIS')) fail(422, '目标方向没有可缩放的厚度，请选其他轴或先修改原模型')
    if (e.stdout?.includes('SCALE_RANGE')) fail(422, '目标尺寸需要的缩放倍数超出 0.01–100，请复核单位')
    if (e.stdout?.includes('OVER_SIZE')) fail(422, '超出建模成型空间 330 × 320 × 325 mm，请缩小或重新摆放')
    fail(422, '建模失败，请检查 STL 网格与尺寸，输入限 20 万三角面')
  } finally {
    working = false
    if (cwd) await rm(cwd, { recursive: true }).catch(() => console.warn('Printroom 建模临时目录未能清理'))
  }
}
