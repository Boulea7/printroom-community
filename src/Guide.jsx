import { useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  CircleHelp,
  ClipboardCheck,
  Copy,
  Cuboid,
  Handshake,
  LockKeyhole,
  PackageCheck,
  Palette,
  Printer,
  RotateCcw,
  Search,
  Terminal,
  Wrench,
  X,
} from 'lucide-react'
import { Button } from '@base-ui/react/button'
import { guideTopics } from './guides/topics.mjs'
import { h3c } from './catalog.mjs'
import QuickPick, { findFilaments } from './guides/QuickPick'
import './Guide.css'

const symbols = {
  start: ClipboardCheck,
  handoff: PackageCheck,
  filament: Palette,
  design: Cuboid,
  privacy: LockKeyhole,
  operator: Printer,
  clear: Handshake,
  faults: CircleHelp,
  tools: Wrench,
  cli: Terminal,
}
const normalize = (text) => text.normalize('NFKC').toLowerCase().replace(/\s+/g, '')
const indexOfTopics = (topics) =>
  topics.map((t) =>
    normalize(
      [
        t.title,
        t.heading,
        t.intro,
        ...(t.checks || []),
        ...(t.sections || []).flat(),
        ...(t.commands || []),
        t.prompt,
        ...(t.links || []).map((l) => l[0]),
      ].join(' '),
    ),
  )

function Steps({ topic, steps, onChange }) {
  const { list, checks } = topic
  return (
    <section className="guide-steps">
      <div className="guide-heading">
        <h3>{list}</h3>
        <span aria-live="polite">
          {steps.length} / {checks.length}
        </span>
        <Button
          className="icon-btn"
          aria-label="重置本清单"
          title="重置本清单"
          disabled={!steps.length}
          onClick={() => onChange([])}
        >
          <RotateCcw />
        </Button>
      </div>
      <div className="guide-progress">
        <div style={{ width: (100 * steps.length) / checks.length + '%' }} />
      </div>
      {checks.map((line, i) => (
        <label key={line}>
          <input
            type="checkbox"
            checked={steps.includes(i)}
            onChange={(e) => onChange(e.target.checked ? [...steps, i] : steps.filter((x) => x !== i))}
          />
          <span className="guide-check">
            <Check />
          </span>
          <span>{line}</span>
        </label>
      ))}
      <small>仅供本页自查，离开页面会重置，不会操作设备或队列。</small>
    </section>
  )
}

export default function Guide({ user, navigate, initial, setInitial, notify, data }) {
  const device = data?.catalog?.active ?? h3c
  const topics = guideTopics(device)
  const index = indexOfTopics(topics)
  const panel = useRef(null)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(initial?.guideTopic || 'start')
  const [checked, setChecked] = useState({})
  const term = normalize(query)
  const matches = topics.filter(
    (topic, i) => index[i].includes(term) || (topic.id === 'filament' && findFilaments(term).length),
  )
  const topic = matches.find((t) => t.id === active) || matches[0]
  const nextTopic = () => {
    setQuery('')
    setActive(user?.role === 'admin' ? 'operator' : 'handoff')
    panel.current?.scrollIntoView({ block: 'start' })
  }
  const go = ([, route, state]) => {
    if (state) setInitial((prev) => ({ ...prev, ...state }))
    navigate(route)
  }
  const copy = async (line) => {
    try {
      await navigator.clipboard.writeText(line)
      notify('已复制命令')
    } catch {
      notify('请手动选择命令并复制', 'error')
    }
  }
  return (
    <div className="pr-guide" ref={panel}>
      <div className="page-heading">
        <h1>打印指南</h1>
        <div className="guide-search">
          <Search aria-hidden="true" />
          <input
            aria-label="搜索指南"
            type="search"
            value={query}
            placeholder="搜索首层、取件、TPU…"
            maxLength={180}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setQuery('')
            }}
          />
          {query && (
            <Button className="icon-btn" aria-label="清空搜索" onClick={() => setQuery('')}>
              <X />
            </Button>
          )}
        </div>
      </div>
      <div className="guide-layout">
        <nav aria-label="指南主题">
          <span aria-live="polite" className="guide-index">
            {term ? matches.length + ' 个结果' : '主题索引'}
          </span>
          {matches.map((t) => {
            const Icon = symbols[t.id]
            return (
              <Button
                key={t.id}
                aria-current={topic.id === t.id ? 'page' : undefined}
                onClick={() => setActive(t.id)}
              >
                <Icon />
                {t.title}
                {t.checks && checked[device.id + t.id]?.length === t.checks.length ? (
                  <Check />
                ) : (
                  <ChevronRight />
                )}
              </Button>
            )
          })}
          {term && (
            <Button className="guide-reset" onClick={() => setQuery('')}>
              <RotateCcw />
              全部主题
            </Button>
          )}
        </nav>
        {!topic ? (
          <article className="guide-empty">
            <Search />
            <h2>没有找到相关内容</h2>
            <p>试试「卡料」「支撑」或「隐私」。</p>
            <Button className="btn" onClick={() => setQuery('')}>
              浏览全部主题
            </Button>
            <Button className="btn" onClick={() => go(['', 'chat', { chatDraft: { text: query.trim() } }])}>
              在对话中提问 <ArrowRight />
            </Button>
          </article>
        ) : (
          <article key={topic.id}>
            <div className="guide-label">
              {topic.title} <span /> {String(topics.indexOf(topic) + 1).padStart(2, '0')} / {topics.length}
            </div>
            <h2>{topic.heading}</h2>
            <p className="guide-intro">{topic.intro}</p>
            {topic.id === 'filament' && <QuickPick data={data} term={term} go={go} device={device} />}
            {topic.checks && (
              <Steps
                topic={topic}
                steps={checked[device.id + topic.id] || []}
                onChange={(v) => setChecked((c) => ({ ...c, [device.id + topic.id]: v }))}
              />
            )}
            {topic.commands && (
              <div className="guide-commands">
                {topic.commands.map((line) => (
                  <div key={line}>
                    <code>{line}</code>
                    <Button className="icon-btn" aria-label={'复制 ' + line} onClick={() => copy(line)}>
                      <Copy />
                    </Button>
                  </div>
                ))}
              </div>
            )}
            {topic.sections?.map(([title, body]) => (
              <section key={title} className="guide-section">
                <h3>{title}</h3>
                <p>{body}</p>
              </section>
            ))}
            {topic.prompt && (
              <Button
                className="guide-prompt"
                onClick={() => go(['', 'chat', { chatDraft: { text: topic.prompt } }])}
              >
                <span>{topic.prompt}</span>
                <strong>
                  用这个示例提问 <ArrowRight />
                </strong>
              </Button>
            )}
            {topic.links && (
              <div className="guide-links">
                {topic.links.map(([label, url]) => (
                  <a key={label} target="_blank" rel="noopener noreferrer" href={url}>
                    {label}
                    <ArrowUpRight />
                  </a>
                ))}
              </div>
            )}
            <footer>
              {topic.action && (
                <Button className="btn primary" onClick={() => go(topic.action)}>
                  {topic.action[0]}
                  <ArrowRight />
                </Button>
              )}
              {topic.id === 'start' && (
                <Button className="btn" onClick={nextTopic}>
                  {user?.role === 'admin' ? '机主首打' : '排队与取件'}
                </Button>
              )}
            </footer>
          </article>
        )}
      </div>
    </div>
  )
}
