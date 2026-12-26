import test from 'node:test'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import assert from 'node:assert/strict'
import { filaments } from '../src/filaments.mjs'
import { h3c } from '../src/catalog.mjs'

test('选材参考用实际卡片核对规格、非空库存和验收状态', async () => {
  const view = await createServer({
    root: import.meta.dirname + '/..',
    mode: 'test',
    appType: 'custom',
    logLevel: 'silent',
    server: { middlewareMode: true, watch: null, ws: false, hmr: false },
    optimizeDeps: { noDiscovery: true, include: [] },
  })
  try {
    const { default: QuickPick } = await view.ssrLoadModule('/src/guides/QuickPick.jsx')
    const sample = {
      material: 'PLA Basic',
      color: '黑',
      diameter: 1.75,
      available: true,
      grams: 180,
      verified: true,
    }
    const mixed = [
      { ...sample, material: 'ＰＬＡ basic', color: '白' },
      { ...sample, color: '蓝', verified: false },
      { ...sample, diameter: 2.85 },
      { ...sample, available: false },
      { ...sample, grams: 0 },
      { ...sample, material: 'PLA CF' },
    ]
    const render = (term, materials = mixed) => {
      const props = { term, data: { connected: true, materials }, device: h3c, go: () => {} }
      return renderToStaticMarkup(createElement(QuickPick, props))
        .replace(/<style[^>]*>[\s\S]*?<\/style>/g, '')
        .replace(/<[^>]*>/g, ' ')
        .replace(/\s+/g, ' ')
    }
    const standard = render('1.75 mm')
    assert.ok(
      standard.includes('找到 ' + filaments.filter((f) => f.diameter === 1.75).length + ' 项相关参考'),
    )
    assert.doesNotMatch(standard, /TPU 75A/)
    assert.match(standard, /查看 2 款 · 含待核对/)
    assert.match(render('PLA-CF'), /查看 1 款在库/)
    assert.match(render(''), /查看 2 款 · 含待核对/)
    assert.match(render('PLA Basic', []), /暂无匹配库存/)
    assert.match(render('TPU 七五 A'), /找到 1 项相关参考.*TPU 75A.*暂无匹配库存/)
    assert.doesNotMatch(render('非 PLA'), /查看 2 款/)
  } finally {
    await view.close()
  }
})
