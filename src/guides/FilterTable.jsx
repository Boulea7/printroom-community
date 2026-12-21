// Beautiful UI FilterTable · live tool counts and verification states · https://www.beautifului.dev/r/filter-table.json · MIT, see ../ui/LICENSE.beautiful-ui
import { useState } from 'react'
import { Button } from '../upstream/beautiful/raw/components/atoms/Button'
import { Table, TableBody, TableRow, TableCell, TableHead, TableHeader } from '../upstream/coss/ui/table'
import { EmptyState } from '../upstream/affect/empty-state'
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
  const visible = rows.filter((row) => filter === 'all' || row.status === filter)
  return (
    <div className="mat-tools-table w-full">
      {/* filter chips */}
      <div
        role="group"
        aria-label="按工具登记状态筛选"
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

      <span className="sr-only" role="status">
        显示 {visible.length} 项
      </span>
      {visible.length ? (
        <Table className="mat-tools-data" aria-label="工具登记及补充建议">
          <TableHeader>
            <TableRow>
              {Object.entries(labels.columns).map(([key, title]) => (
                <TableHead scope="col" key={key}>
                  {title}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((row) => (
              <TableRow className="mat-tools-row" key={row.id}>
                <TableHead scope="row">{row.task}</TableHead>
                <TableCell>{row.date}</TableCell>
                <TableCell>
                  <Badge tone={PILLS[row.status].tone}>{PILLS[row.status].label}</Badge>
                </TableCell>
                <TableCell>{row.owner}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <EmptyState
          bare
          title={filter === 'todo' ? '建议工具均已登记' : '此状态下暂无工具'}
          icon={null}
          action={
            <Button size="sm" onClick={() => setFilter('all')}>
              查看全部工具
            </Button>
          }
        />
      )}
    </div>
  )
}
