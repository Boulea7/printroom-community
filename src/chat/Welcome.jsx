import { useMemo, useState } from 'react'
import { Flexbox } from '@lobehub/ui/es/Flex/index'
import Button from '@lobehub/ui/es/Button/Button'
import List from '@lobehub/ui/es/List/List'
import Text from '@lobehub/ui/es/Text/Text'
import Tag from '@lobehub/ui/es/Tag/Tag'
import ActionIcon from '@lobehub/ui/es/ActionIcon/ActionIcon'
import { ArrowUpRight, ChevronLeft, ChevronRight, CornerDownLeft, LayoutGrid } from 'lucide-react'
import PrintMark from '../ui/PrintMark'
import './Welcome.css'

// Lobe UI 6.32.0 (MIT) renders the complete layout, briefing controls and topic list.
// Project the print workspace onto the public LobeHub Home dashboard composition.
const states = { idle: '空闲', printing: '打印中', paused: '已暂停', error: '需要检查', offline: '离线' }
const pending = new Set(['ready', 'queued', 'printing', 'paused', 'awaiting_clear'])

function greeting() {
  const hour = new Date().getHours()
  if (hour < 5 || hour >= 18) return '晚上好'
  return hour < 12 ? '早上好' : hour < 14 ? '中午好' : '下午好'
}

function Brief({ data, go }) {
  const [index, setIndex] = useState(0)
  const { printer, catalog, materials = [], jobs = [], waitMin } = data
  const name = catalog?.active?.model || printer?.model || '打印机'
  const state = printer?.connected
    ? states[printer.state] || '状态待核'
    : import.meta.env?.VITE_PRINTROOM_PENDING?.trim() || '离线'
  const count = jobs.filter((j) => pending.has(j.status)).length
  const duration =
    Number.isFinite(waitMin) && waitMin > 0 ? '，预计工作量 ' + Math.ceil(waitMin) + ' 分钟' : ''
  const verified = materials.filter((m) => m.verified && m.available && m.grams > 0)
  const loaded = materials.filter((m) => m.loaded?.length)
  const briefs = [
    [
      '打印简报',
      name + ' · ' + state,
      (count ? '队列中有 ' + count + ' 项任务' + duration : '当前没有排队任务') +
        (printer?.connected ? '。' : '，开打时间待机主确认。'),
      'queue',
    ],
    [
      '耗材简报',
      '库存 ' + materials.length + ' 款',
      '已核对可用 ' +
        verified.length +
        ' 款，' +
        (printer?.connected && loaded.length ? '已装载 ' + loaded.length + ' 款。' : '实际装载待确认。'),
      'materials',
    ],
  ]
  const [title, summary, detail, route] = briefs[index]
  return (
    <Flexbox as="section" gap={8} className="pw-brief" aria-label="工作台简报">
      <Flexbox horizontal align="center" justify="space-between">
        <Flexbox horizontal align="center" gap={8} allowShrink aria-live="polite" aria-atomic="true">
          <Text as="h2" weight={600} fontSize={13}>
            {title}
          </Text>
          <Text as="span" fontSize={13} ellipsis>
            · {summary}
          </Text>
        </Flexbox>
        <Flexbox horizontal>
          <ActionIcon
            icon={ChevronLeft}
            aria-label="上一条简报"
            disabled={index === 0}
            onClick={() => setIndex(0)}
          />
          <ActionIcon
            icon={ChevronRight}
            aria-label="下一条简报"
            disabled={index === 1}
            onClick={() => setIndex(1)}
          />
        </Flexbox>
      </Flexbox>
      <Button variant="text" onClick={() => go(route)} icon={<ArrowUpRight size={14} />} iconPosition="end">
        {detail}
      </Button>
    </Flexbox>
  )
}

const stamp = new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric' })
const clock = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
function timestamp(value) {
  const date = new Date(value)
  if (!Number.isFinite(date.valueOf())) return null
  return (date.toDateString() === new Date().toDateString() ? clock : stamp).format(date)
}

function topics(rows, choose, previews) {
  return rows.map((row) => ({
    key: row.id,
    label: row.title,
    description: [row.project, previews.get(row.id) || row.count + ' 条消息'].filter(Boolean).join(' · '),
    avatar: <PrintMark size={23} animated={false} />,
    extra: timestamp(row.updatedAt),
    onClick: () => choose(row.id),
  }))
}

function starters(chat, attached) {
  const prompts = attached
    ? [
        [chat.choices[0][0], '调整模型', '把模型等比缩放到宽 48 mm，保留原件。'],
        [chat.choices[2][0], '精细打印', '层高 0.16 mm，帮我检查支撑和填充比例。'],
        [chat.choices[3][0], '快速试样', '先试打 1 份，层高 0.20 mm，填充 15%，请估算时间。'],
      ]
    : [
        [chat.choices[0][0], '桌面收纳盒', '做一个 80 × 60 × 32 mm 的开口收纳盒，壁厚 2 mm。'],
        ...chat.choices.slice(1),
      ]
  return prompts.map(([Icon, label, prompt], i) => ({
    key: label,
    label,
    description: prompt,
    avatar:
      !attached && i === 3 && chat.data.catalog?.active?.id === 'h3c' ? (
        <img width={24} height={24} src="/h3c-studio.webp" alt="" />
      ) : !attached && i === 1 ? (
        <img width={25} height={25} src="/spool-white.png" alt="" />
      ) : (
        <Icon size={21} className={'pw-symbol pw-symbol-' + i} />
      ),
    extra: <CornerDownLeft size={15} aria-hidden />,
    onClick: () => chat.pick(prompt),
  }))
}

export function Welcome({ chat, children }) {
  const { temporary, file, model, rows, choose, navigate, data, store } = chat
  const attached = Boolean(file || model)
  const recents = !attached && !temporary && rows.length > 0
  // Resolve only the visible topic excerpts, once per history change, not on every keystroke.
  const visible = useMemo(
    () => (recents ? [...rows].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 8) : []),
    [rows, recents],
  )
  const previews = useMemo(
    () =>
      new Map(
        visible.map(({ id }) => {
          const last = store?.get(id)?.messages.at(-1)
          return [id, last?.content?.slice(0, 168).replace(/\s+/g, ' ').trim()]
        }),
      ),
    [visible, store],
  )
  const items = recents ? topics(visible, choose, previews) : starters(chat, attached)
  return (
    <Flexbox className="pw-home" allowShrink>
      <Flexbox as="header" horizontal align="end" justify="space-between" className="pw-hello">
        <Flexbox className="pw-name" allowShrink>
          <Flexbox horizontal align="center" gap={10}>
            <PrintMark size={24} aria-hidden />
            <Text as="span" fontSize={14} weight={600}>
              {temporary ? '临时对话' : '打印助手'}
            </Text>
          </Flexbox>
          <Text as="h1" weight={600}>
            {attached ? '想怎么调整模型？' : temporary ? '这次想试试什么？' : greeting()}
          </Text>
        </Flexbox>
        <Flexbox horizontal className="pw-friend" align="center">
          <Text as="span" className="pw-speech" fontSize={14}>
            {attached
              ? '可以调尺寸，也可以换配色。'
              : temporary
                ? '这次对话不会保存到历史。'
                : '今天想打印点什么？'}
          </Text>
          <img
            className="pw-portrait"
            src="/workshop/printmark.webp"
            alt=""
            width={660}
            height={560}
            draggable={false}
          />
        </Flexbox>
      </Flexbox>
      {children}
      {!temporary && <Brief data={data} go={navigate} />}
      <Flexbox className="pw-topics" as="section" aria-labelledby="pw-heading" gap={8}>
        <Flexbox horizontal align="center" justify="space-between">
          <Flexbox horizontal align="center" gap={8}>
            <Text as="h2" id="pw-heading" fontSize={13} weight={600}>
              {recents ? '最近对话' : '试试这些'}
            </Text>
            <Tag size="small" variant="filled">
              {recents ? rows.length : items.length}
            </Tag>
          </Flexbox>
          <Button
            variant="ghost"
            size="small"
            icon={<LayoutGrid size={15} />}
            onClick={() => navigate('workshop')}
          >
            创意工坊
          </Button>
        </Flexbox>
        <List
          items={items}
          classNames={{
            item: 'pw-item',
            label: 'pw-title',
            description: 'pw-description',
            extra: 'pw-extra',
            marker: 'pw-leading',
          }}
          extraPlacement="label"
        />
        {recents && rows.length > items.length && (
          <Button variant="ghost" onClick={() => chat.setAction({ kind: 'search' })}>
            查看全部对话
          </Button>
        )}
      </Flexbox>
    </Flexbox>
  )
}
