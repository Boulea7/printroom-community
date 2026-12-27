import { useContext, useMemo, useState } from 'react'
import { Flexbox } from '@lobehub/ui/es/Flex/index'
import Button from '@lobehub/ui/es/Button/Button'
import { ConfigContext } from '@lobehub/ui/es/ConfigProvider/index'
import List from '@lobehub/ui/es/List/List'
import Text from '@lobehub/ui/es/Text/Text'
import Tabs from '@lobehub/ui/es/Tabs/Tabs'
import ActionIcon from '@lobehub/ui/es/ActionIcon/ActionIcon'
import { ArrowUpRight, ChevronLeft, ChevronRight, CornerDownLeft, LayoutGrid } from 'lucide-react'
import { stockOf } from '../material-stock.mjs'
import { formatQueueTime } from '../queue-review.mjs'
import { localModels } from '../workshop/catalog.mjs'
import { workshopTab } from './picker.mjs'
import AssistantAvatar from './AssistantAvatar'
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
  const active = jobs.filter((j) => pending.has(j.status))
  const first = active[0]?.status
  const queue = active.length ? '队列中有 ' + active.length + ' 项任务' : '当前没有排队任务'
  const waiting = !printer?.connected || printer.state === 'offline'
  const external = printer?.state === 'printing' && first !== 'printing'
  const verified = materials.filter((m) => stockOf(m).verifiedG > 0)
  let detail
  if (first === 'awaiting_clear') detail = '上一件等待清台，完成后才能开始下一件。'
  else if (first === 'paused' || printer?.state === 'paused') detail = '打印已暂停，恢复后再估算等待时间。'
  else if (printer?.state === 'error') detail = '设备需要检查，开打时间待机主确认。'
  else if (external && !Number.isFinite(printer.remainingMin)) detail = '机器正在打印，剩余时间待确认。'
  else {
    const duration = Number.isFinite(waitMin) && waitMin > 0 ? '，工作量约 ' + formatQueueTime(waitMin) : ''
    detail = (external ? '机器正在打印' : queue) + duration + (waiting ? '，开打时间待机主确认。' : '。')
  }
  const loaded = materials.filter((m) => m.loaded?.length)
  const briefs = [
    ['打印简报', name + ' · ' + state, detail, 'queue'],
    [
      '耗材简报',
      '库存 ' + materials.length + ' 款',
      '有已验收余量的材料 ' +
        verified.length +
        ' 款，' +
        (!waiting && loaded.length ? '已装载 ' + loaded.length + ' 款。' : '实际装载待确认。'),
      'materials',
    ],
  ]
  const [title, summary, current, route] = briefs[index]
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
          {index === 1 && (
            <Flexbox horizontal className="pw-swatches" aria-hidden>
              {materials.slice(0, 8).map((m) => (
                <span key={m.id} style={{ backgroundColor: m.hex }} />
              ))}
            </Flexbox>
          )}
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
        {current}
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
    description: [row.project, previews.get(row.id)?.text || row.count + ' 条消息']
      .filter(Boolean)
      .join(' · '),
    avatar: <AssistantAvatar provider={previews.get(row.id)?.provider} size={23} />,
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
        <img width={24} height={24} src="/h3c-icon.webp" alt="" />
      ) : !attached && i === 1 ? (
        <img width={24} height={24} src="/spool-icon.webp" alt="" />
      ) : (
        <Icon size={21} className={'pw-symbol pw-symbol-' + i} />
      ),
    extra: <CornerDownLeft size={15} aria-hidden />,
    onClick: () => chat.pick(prompt),
  }))
}

// ListRow forwards href to the Lobe anchor. Limit this renderer to the
// workshop list so prompts and recent topics keep their button semantics.
function CatalogLink({ children, ...props }) {
  return (
    <a {...props} target="_blank" rel="noopener noreferrer">
      {children}
      <span className="sr-only">（在新标签页打开工坊）</span>
    </a>
  )
}
export function Welcome({ chat, children }) {
  const config = useContext(ConfigContext)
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
          return [
            id,
            { provider: last?.provider, text: last?.content?.slice(0, 168).replace(/\s+/g, ' ').trim() },
          ]
        }),
      ),
    [visible, store],
  )
  const list = (items) => (
    <List
      glide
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
  )
  const tabs = [
    ...(recents
      ? [
          {
            key: 'recent',
            label: '最近对话',
            children: (
              <>
                {list(topics(visible, choose, previews))}
                {rows.length > visible.length && (
                  <Button variant="ghost" onClick={() => chat.setAction({ kind: 'search' })}>
                    查看全部 {rows.length} 条对话
                  </Button>
                )}
              </>
            ),
          },
        ]
      : []),
    { key: 'prompts', label: '试试这些', children: list(starters(chat, attached)) },
    {
      key: 'catalog',
      label: '工坊精选',
      children: (
        <>
          <ConfigContext value={{ ...config, aAs: CatalogLink }}>
            {list(
              localModels.slice(0, 4).map((item) => ({
                key: item.id,
                label: item.title,
                avatar: (
                  <img className="pw-sample" width={52} height={44} loading="lazy" src={item.image} alt="" />
                ),
                description: item.dimensions.join(' × ') + ' mm · ' + item.material,
                extra: <ArrowUpRight size={15} aria-hidden />,
                href: workshopTab({ itemId: item.id }).href,
              })),
            )}
          </ConfigContext>
          <Button variant="ghost" icon={<LayoutGrid size={15} />} {...workshopTab()}>
            新标签页打开工坊
          </Button>
        </>
      ),
    },
  ]
  const ready = !chat.providerError && chat.providers.includes(chat.provider)

  return (
    <Flexbox className="pw-home" allowShrink>
      <Flexbox as="header" horizontal align="end" justify="space-between" className="pw-hello">
        <Flexbox className="pw-name" allowShrink>
          <Flexbox horizontal align="center" gap={10}>
            <AssistantAvatar size={24} provider={ready ? chat.provider : 'local'} />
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
      <section className="pw-topics" aria-label="开始对话">
        <Tabs
          key={tabs[0].key}
          variant="point"
          items={tabs}
          classNames={{ list: 'pw-tabs', tab: 'pw-tab', panel: 'pw-panel' }}
        />
      </section>
    </Flexbox>
  )
}
