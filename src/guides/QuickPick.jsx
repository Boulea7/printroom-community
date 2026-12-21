import { Collapsible, CollapsibleTrigger, CollapsiblePanel } from '../upstream/coss/ui/collapsible'
import { useState } from 'react'
import { Badge } from '../upstream/affect/badge'
import { Button } from '../upstream/beautiful/raw/components/atoms/Button'
import { ArrowRight, ArrowUpRight, ChevronRight, MessageCircle } from 'lucide-react'
import { SegmentedControl } from '../ui/SegmentedControl'
import { filaments, filamentTiers } from '../filaments.mjs'

const normalized = (text) => text.normalize('NFKC').toLowerCase().replace(/\s/g, '')
const index = filaments.map((f) =>
  normalized(
    [
      f.brand || '通用',
      f.material,
      f.family,
      f.tier,
      f.use,
      f.advice,
      f.keywords,
      f.compatibility,
      f.risk,
      f.diameter,
    ].join(' '),
  ),
)
export function findFilaments(q) {
  const excluded = []
  const term = normalized(q).replace(/(?:非|不含|排除|non-?)(pla|petg|tpu|abs|asa)/g, (_, family) => {
    excluded.push(family)
    return ''
  })
  return filaments.filter((f, i) => !excluded.includes(normalized(f.family)) && index[i].includes(term))
}
export default function QuickPick({ data, term, go, device }) {
  const [selected, select] = useState('常用')
  const choices = findFilaments(term)
  const filtered = !!term && choices.length > 0
  const current = filtered ? choices : filaments.filter((f) => f.tier === selected)
  return (
    <section className="guide-pick">
      <h3>常见耗材选型参考</h3>
      <small>PLA 与 PETG 是常见选择。以下是按用途整理的产品示例，未统计市场份额。库存另行标注。</small>
      {filtered ? (
        <div className="guide-match">找到 {choices.length} 项相关参考</div>
      ) : (
        <SegmentedControl
          className="guide-tabs"
          label="选材场景"
          options={filamentTiers}
          value={selected}
          onChange={select}
        />
      )}
      <div className="guide-picks">
        {current.map((f) => {
          const stock = (data?.materials || []).filter(
            (m) =>
              m.available &&
              m.grams > 0 &&
              m.diameter === f.diameter &&
              normalized(m.material) === normalized(f.material),
          )
          const direct = device.id === 'h3c' && device.support === 'h3c'
          const h3cOnly = f.id === 'tpu-75a' && !direct
          const supported =
            !h3cOnly && device.support !== 'display' && device.slotDiameters?.includes(f.diameter)
          return (
            <div key={f.id} className="guide-option">
              <Collapsible>
                <CollapsibleTrigger>
                  <ChevronRight />
                  <span>
                    <strong>
                      {f.brand || '通用'} {f.material}
                    </strong>{' '}
                    · {f.diameter} mm<small>{f.use}</small>
                  </span>
                </CollapsibleTrigger>
                <CollapsiblePanel keepMounted>
                  <div className="guide-info">
                    <p>{f.advice}</p>
                    <p>{h3cOnly ? '先向机主确认是否有专用打印头和适配进料路径。' : f.compatibility}</p>
                    <p>{f.risk}</p>
                    <Button
                      variant="quiet"
                      className="guide-ask"
                      aria-label={'问问 ' + f.material + ' 的用途'}
                      onClick={() =>
                        go([
                          '',
                          'chat',
                          { chatDraft: { text: f.material + ' 的用途有哪些？请说明进料要求和注意事项。' } },
                        ])
                      }
                    >
                      <MessageCircle />
                      问这种材料
                    </Button>
                    <a target="_blank" rel="noopener noreferrer" href={f.source}>
                      {h3cOnly ? 'H3C 机型参考' : '查阅材料资料'} <ArrowUpRight />
                    </a>
                  </div>
                </CollapsiblePanel>
              </Collapsible>
              {data?.connected && stock.length && supported ? (
                <Button
                  className="btn sm"
                  onClick={() =>
                    go([
                      '',
                      'materials',
                      { materialQuery: '', materialSeries: stock[0].material, materialDiameter: f.diameter },
                    ])
                  }
                >
                  查看 {stock.length} 款{stock.every((m) => m.verified) ? '在库' : ' · 含待核对'}
                  <ArrowRight />
                </Button>
              ) : (
                <Badge className="guide-stock" tone={!supported ? 'warning' : 'neutral'}>
                  {!supported ? '需确认机型' : data?.connected ? '暂无匹配库存' : '库存待确认'}
                </Badge>
              )}
            </div>
          )
        })}
      </div>
      <small>在库匹配依据系列名称与线径。不同品牌的配方可能不同，选用前核对卷标、进料路径和机型。</small>
    </section>
  )
}
