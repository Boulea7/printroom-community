// Beautiful UI FilterTable · live tool counts and verification states · https://www.beautifului.dev/r/filter-table.json · MIT, see ../ui/LICENSE.beautiful-ui
import { useState } from 'react'
import { Button } from '../upstream/beautiful/raw/components/atoms/Button'
import { Badge } from '../upstream/affect/badge'
const labels = { columns: { task: '工具', date: '数量', status: '状态', owner: '用途或类别' } }
const PILLS = {
  todo: { label: '未登记', tone: 'neutral' },
  progress: { label: '待核对', tone: 'warning' },
  done: { label: '已核对', tone: 'success' },
}
export default function FilterTable({ rows }) {
  const [filter, setFilter] = useState('all')
  const FILTERS = [
    { key: 'all', label: '全部', count: rows.length },
    ...Object.entries(PILLS).map(([key, p]) => ({
      key,
      label: p.label,
      count: rows.filter((row) => row.status === key).length,
    })),
  ]
  return (
    <div className="mat-tools-table w-full">
      {/* filter chips */}
      <div
        className="-mx-1 mb-1 flex items-center gap-1 overflow-x-auto px-1 py-1"
        style={{ scrollbarWidth: 'none' }}
      >
        {FILTERS.map((f) => {
          const active = filter === f.key
          return (
            <Button
              variant="quiet"
              size="xs"
              key={f.key}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(f.key)}
              className={`flex h-6.5 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[12px]
                font-medium transition-[background-color,box-shadow,color] duration-200
                ${active ? 'bg-surface text-ink shadow-btn' : 'text-ink-2 hover:bg-hover'}`}
            >
              {f.label}
              <span
                className={`rounded-[4px] px-1 text-[10.5px] tabular-nums
                  ${active ? 'bg-field text-ink-2' : 'text-ink-3'}`}
              >
                {f.count}
              </span>
            </Button>
          )
        })}
      </div>

      {/* table */}
      <div
        aria-label="工具登记及补充建议"
        className="overflow-x-auto rounded-card bg-surface shadow-card"
        role="region"
        tabIndex={0}
        style={{ scrollbarWidth: 'none' }}
      >
        <div className="mat-tools-data min-w-[420px]">
          <div className="mat-tools-row grid grid-cols-[1.1fr_0.6fr_0.9fr_2fr] border-b border-[var(--grid-line)] text-[12.5px] font-medium text-ink-2">
            <span className="border-r border-[var(--grid-line)] px-3 py-2">{labels.columns.task}</span>
            <span className="border-r border-[var(--grid-line)] px-3 py-2">{labels.columns.date}</span>
            <span className="border-r border-[var(--grid-line)] px-3 py-2">{labels.columns.status}</span>
            <span className="px-3 py-2">{labels.columns.owner}</span>
          </div>
          {!FILTERS.find((f) => f.key === filter).count && (
            <p className="py-4 text-center muted">此状态下暂无工具</p>
          )}
          {rows.map((row) => {
            const shown = filter === 'all' || row.status === filter
            const pill = PILLS[row.status]
            return (
              <div
                key={row.id}
                aria-hidden={!shown}
                className="grid transition-[grid-template-rows,opacity] duration-300"
                style={{
                  gridTemplateRows: shown ? '1fr' : '0fr',
                  opacity: shown ? 1 : 0,
                  transitionTimingFunction: 'cubic-bezier(0.23, 1, 0.32, 1)',
                }}
              >
                <div className="overflow-hidden">
                  <div
                    className="mat-tools-row grid grid-cols-[1.1fr_0.6fr_0.9fr_2fr] border-b
                      border-[var(--grid-line)] text-[13px] transition-colors duration-100 hover:bg-hover"
                  >
                    <span className="flex min-w-0 items-center border-r border-[var(--grid-line)] px-3 py-2">
                      <span className="break-words font-medium text-ink">{row.task}</span>
                    </span>
                    <span className="flex items-center whitespace-nowrap border-r border-[var(--grid-line)] px-3 py-2 text-ink-2 tabular-nums">
                      {row.date}
                    </span>
                    <span className="flex items-center border-r border-[var(--grid-line)] px-3 py-2">
                      <Badge tone={pill.tone}>{pill.label}</Badge>
                    </span>
                    <span className="flex min-w-0 items-center px-3 py-2 text-ink-2">
                      <span className="break-words">{row.owner}</span>
                    </span>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
