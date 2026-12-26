// These are preset identifiers, not guesses from a material family or a color name.
// The installed edition and the slicer's own output must also agree with this map.
const materials = new Map([
  ['PLA Basic', 'GFA00'],
  ['PLA Palette', 'GFA20'],
  ['PLA Matte', 'GFA01'],
  ['PETG HF', 'GFG02'],
  ['TPU 75A', 'GFU06'],
])
const machines = new Map([
  [0.2, [0.04, 0.14, '0.10']],
  [0.4, [0.08, 0.28, '0.20']],
  [0.6, [0.12, 0.42, '0.30']],
  [0.8, [0.16, 0.56, '0.40']],
])

export function studioPlan(s, spools, format) {
  if (format && !['stl', 'obj', '3mf'].includes(format)) return { reason: '请在 Studio 中手动导入模型。' }
  if (s?.materialIds?.length !== 1)
    return { reason: '多色或多材料需要在 Studio 中手工指定各部件、支撑和换料。' }
  const spool = spools?.[0]
  const material = spool?.material
  const tpu = material === 'TPU 75A'
  const diameter = tpu ? 2.85 : 1.75
  if (!spool || spools.length !== 1 || !spool.id || spool.id !== s.materialIds[0])
    return { reason: '请先核对交接单的材料和库存。' }
  if (spool.brand && !/^(拓竹|bambu( ?lab)?)$/i.test(spool.brand.trim()))
    return { reason: '当前预切只使用拓竹原厂预设。其他品牌请在 Studio 选择对应配置。' }
  if (!materials.has(material) || spool.diameter !== diameter)
    return { reason: '该系列或线径尚未验证，请在 Studio 中手动选择材料。' }
  const machine = machines.get(s.nozzle)
  if (!machine || (tpu && s.nozzle === 0.2)) return { reason: '请重新核对喷嘴和专用热端。' }
  const [min, max, base] = machine
  if (!Number.isFinite(s.layerHeight) || s.layerHeight < min || s.layerHeight > max)
    return { reason: '当前 H3C ' + s.nozzle + ' mm 喷嘴预设的层高范围为 ' + min + '–' + max + ' mm。' }
  if (!Number.isInteger(s.copies) || s.copies < 1 || s.copies > 100) return { reason: '请核对打印份数。' }
  const suffix = s.nozzle === 0.4 ? '' : ' ' + s.nozzle + ' nozzle'
  return {
    material,
    diameter,
    family: material.split(' ')[0],
    type: tpu ? 'TPU285' : 'Standard',
    filamentId: materials.get(material),
    hex: /^#[\da-f]{6}$/i.test(spool.hex) ? spool.hex.toUpperCase() : null,
    machine: 'Bambu Lab H3C ' + s.nozzle + ' nozzle',
    filament: 'Bambu ' + material + (tpu ? '(2.85mm)' : '') + ' @BBL H3C' + suffix,
    process: base + 'mm Standard @BBL H3C' + suffix,
  }
}

export function matchesProfile(plan, applied) {
  return (
    !plan.reason &&
    ['material', 'diameter', 'type', 'filamentId', 'hex'].every((key) => applied[key] === plan[key])
  )
}
