// Geometry is a first-pass envelope, not a guaranteed printable area.
// Only the enabled deployment subset is returned by /api/catalog.
function preset(id, model, family, volume, note = '') {
  return {
    id,
    brand: 'Bambu Lab',
    model,
    family,
    volume,
    note,
    slotDiameters: [1.75],
    nozzles: [0.2, 0.4, 0.6, 0.8],
    support: 'manual',
  }
}

export const h3c = {
  ...preset('h3c', 'H3C', 'h3', [330, 320, 325], '8 号位为 2.85 mm 柔性线材直入口'),
  support: 'h3c',
  slotDiameters: [...Array(7).fill(1.75), 2.85, 1.75],
}
export const defaultCatalog = { activeId: h3c.id, active: h3c, models: [h3c] }

const dualNote = '单喷嘴范围。双喷嘴交集 300 × 320 × 325 mm'
const clipNote = '请在切片时核对切料避让区与可用高度'
export const presets = [
  h3c,
  preset('p3c', 'P3C', 'p3', [256, 256, 260], '不同套装的打印头和料槽配置不同'),
  preset('a2l', 'A2L', 'a2', [330, 320, 325]),
  preset('x2d', 'X2D', 'x2', [256, 256, 260], '主热端单喷嘴范围。双喷嘴交集 235.5 × 256 × 256 mm'),
  preset(
    'h2c',
    'H2C',
    'h2',
    [325, 320, 320],
    '左头单喷嘴范围。右头 305 × 320 × 325 mm，双头交集 300 × 320 × 320 mm',
  ),
  preset('h2d-pro', 'H2D Pro', 'h2', [325, 320, 325], dualNote),
  preset('h2d', 'H2D', 'h2', [325, 320, 325], dualNote),
  preset('h2s', 'H2S', 'h2', [340, 320, 340]),
  preset('p2s', 'P2S', 'p2', [256, 256, 256]),
  preset('a1', 'A1', 'a1', [256, 256, 256]),
  preset('a1-mini', 'A1 mini', 'a1', [180, 180, 180]),
  preset('p1s', 'P1S', 'p1', [256, 256, 256], clipNote),
  preset('p1p', 'P1P', 'p1', [256, 256, 256], clipNote),
  preset('x1c', 'X1 Carbon', 'x1', [256, 256, 256], clipNote),
  preset('x1e', 'X1E', 'x1', [256, 256, 256], clipNote),
  preset('x1', 'X1', 'x1', [256, 256, 256], clipNote),
]
