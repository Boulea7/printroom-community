import { searchText } from './search-terms.mjs'
import HotendGuide from './guides/HotendGuide'
import { h3cOnly, h3cName, hotendPath, hotendRoute } from './h3c-materials.mjs'
import GuideCard from '@lobehub/ui/es/GuideCard/GuideCard'
import ActionIcon from '@lobehub/ui/es/ActionIcon/ActionIcon'
import { useEffect, useRef, useState } from 'react'
import { IconButton } from './upstream/affect/icon-button'
import { useCopyFeedback } from './upstream/arc/use-copy-feedback'
import {
  ArrowRight,
  SlidersHorizontal,
  ArrowUpRight,
  Check,
  ChevronRight,
  CircleHelp,
  ClipboardCheck,
  Compass,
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
  Upload,
  MessageCircle,
} from 'lucide-react'
import { Button } from './upstream/beautiful/raw/components/atoms/Button'
import GlideMenu from './upstream/beautiful/raw/components/primitives/GlideMenu'
import { Select, SelectTrigger, SelectValue, SelectPopup, SelectItem } from './upstream/coss/ui/select'
import { Checkbox } from './upstream/coss/ui/checkbox'
import { Progress } from './upstream/arc/progress'
import { EmptyState } from './upstream/affect/empty-state'
import { SearchField } from './guides/SearchField'
import RecommendationCard from './guides/RecommendationCard'
import { guideTopics } from './guides/topics.mjs'
import { h3c } from './catalog.mjs'
import QuickPick, { findFilaments } from './guides/QuickPick'
import './Guide.css'

const symbols = {
  start: ClipboardCheck,
  workshop: Compass,
  handoff: PackageCheck,
  filament: Palette,
  hotends: SlidersHorizontal,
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
        t.list,
        ...(t.checks || []),
        ...(t.sections || []).flat(),
        ...(t.commands || []),
        t.prompt,
        ...(t.links || []).map((l) => l[0]),
      ].join(' '),
    ),
  )

// coss Select keeps focus on the trigger when closed. Include every topic even during a search.
function TopicPicker({ topics, topic, matches, term, checked, onSelect }) {
  const items = topics.map((t) => ({ value: t.id, label: t.title }))
  return (
    <div className="guide-picker">
      <Select
        items={items}
        value={topic?.id ?? null}
        onValueChange={(id) => {
          if (id !== null) onSelect(id)
        }}
      >
        <SelectTrigger aria-label="全部指南主题">
          <span className="guide-picker-count">全部主题</span>
          <SelectValue placeholder="选择主题" />
        </SelectTrigger>
        <SelectPopup alignItemWithTrigger={false} className="guide-picker-list">
          {topics.map((t) => {
            const Icon = symbols[t.id]
            const done = t.checks && checked(t)
            return (
              <SelectItem value={t.id} key={t.id}>
                <span className="guide-picker-option">
                  <Icon aria-hidden="true" />
                  {t.title}
                  {term && matches.includes(t) && <small>匹配</small>}
                  {done && <Check aria-label="清单已完成" />}
                </span>
              </SelectItem>
            )
          })}
        </SelectPopup>
      </Select>
      {term && <small role="status">找到 {matches.length} 个匹配主题。选择其他主题会清空搜索。</small>}
    </div>
  )
}

// The workspace state setter is stable across routes. Keep only the first-upload checklist
// in this app instance, never operator checks or anything in persistent browser storage.
const uploadChecks = new WeakMap()
function Steps({ topic, steps, onChange, onUpload }) {
  const { list, checks } = topic
  return (
    <section className="guide-steps">
      <div className="guide-heading">
        <h3 id={'guide-check-' + topic.id}>{list}</h3>
        <span aria-live="polite">
          {steps.length} / {checks.length}
        </span>
        <ActionIcon
          title="重置本清单"
          aria-label="重置本清单"
          size={{ size: 16, blockSize: 36 }}
          disabled={!steps.length}
          onClick={() => onChange([])}
          icon={RotateCcw}
        />
      </div>
      <Progress
        className="guide-progress"
        aria-labelledby={'guide-check-' + topic.id}
        value={steps.length}
        max={checks.length}
      />
      {checks.map((line, i) => (
        <label key={line} data-done={steps.includes(i)}>
          <Checkbox
            checked={steps.includes(i)}
            onCheckedChange={(v) => onChange(v ? [...steps, i] : steps.filter((x) => x !== i))}
            aria-label={line}
          />
          <span>{line}</span>
        </label>
      ))}
      <div className="guide-check-footer">
        <small>
          {steps.length === checks.length ? '自查完成。' : ''}
          {topic.id === 'start' ? '切换页面会保留勾选，刷新后重置。' : '勾选仅供自查，不会操作设备或队列。'}
        </small>
        {onUpload && (
          <Button variant="primary" className="btn primary" onClick={onUpload}>
            <Upload />
            上传模型
          </Button>
        )}
      </div>
    </section>
  )
}

export default function Guide({ user, navigate, initial, setInitial, notify, data }) {
  const device = data?.catalog?.active ?? h3c
  const topics = guideTopics(device)
  const index = indexOfTopics(topics)
  const panel = useRef(null)
  const [query, setQuery] = useState('')
  const incoming = () => h3cOnly(device) && hotendRoute(globalThis.location?.hash)
  const [active, setActive] = useState(incoming()?.topic || initial?.guideTopic || 'start')
  const [material, setMaterial] = useState(incoming()?.material)
  useEffect(() => {
    const visit = () => {
      const link = incoming()
      if (!link) return
      setQuery('')
      setActive(link.topic)
      setMaterial(link.material)
    }
    globalThis.addEventListener('hashchange', visit)
    return () => globalThis.removeEventListener('hashchange', visit)
  }, [device])
  function changeTopic(id) {
    setActive(id)
    if (id === 'hotends') history.replaceState(history.state, '', hotendPath(material))
    else if (incoming()) history.replaceState(history.state, '', '#guide')
  }
  function showMaterial(name) {
    setMaterial(name)
    history.replaceState(history.state, '', hotendPath(name))
  }
  const [checked, setChecked] = useState(() => uploadChecks.get(setInitial) ?? {})
  function updateChecks(t, steps) {
    const key = device.id + t.id
    setChecked((prev) => ({ ...prev, [key]: steps }))
    if (t.id === 'start' && setInitial)
      uploadChecks.set(setInitial, {
        ...uploadChecks.get(setInitial),
        [key]: steps,
      })
  }
  const term = searchText(query)
  const terms = term.split(/[，,、\s]+/).filter(Boolean)
  const matches = topics.filter(
    (topic, i) =>
      terms.every((word) => index[i].includes(word)) ||
      (topic.id === 'filament' && findFilaments(term).length) ||
      (topic.id === 'hotends' && h3cName(term)),
  )
  const topic = matches.find((t) => t.id === active) || matches[0]
  const TopicIcon = symbols[topic?.id] || ClipboardCheck
  const heading = useRef(null)
  const completed = (t) => t.checks && checked[device.id + t.id]?.length === t.checks.length
  function openTopic(id) {
    setQuery('')
    changeTopic(id)
    panel.current?.scrollIntoView({ block: 'start' })
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
  }
  const nextTopic = () => openTopic(user?.role === 'admin' ? 'operator' : 'handoff')
  const go = ([, route, state]) => {
    if (state) setInitial((prev) => ({ ...prev, ...state }))
    navigate(route)
  }
  const clipboard = useCopyFeedback()
  const copy = async (line) => {
    const ok = await clipboard.copy(line, line)
    notify(ok ? '已复制命令' : '请手动选择命令并复制', ok ? undefined : 'error')
  }
  return (
    <div className="pr-guide bui-theme" ref={panel}>
      <div className="page-heading">
        <h1>打印指南</h1>
        <SearchField
          className="guide-search"
          onSearch={() => heading.current?.focus()}
          labels={{
            ariaLabel: '搜索指南',
            placeholder: '搜索首层、取件、TPU…',
          }}
          maxLength={180}
          query={query}
          setQuery={(text) => {
            setQuery(text)
            const key = searchText(text).replace(/\s/g, '')
            const exact = key && topics.find((t) => normalize(t.title).includes(key))
            if (exact) changeTopic(exact.id)
            const material = h3cName(text)
            if (material && h3cOnly(device)) {
              setActive('hotends')
              showMaterial(material)
            }
          }}
        />
      </div>
      <div className="guide-layout">
        <TopicPicker
          topics={topics}
          topic={topic}
          matches={matches}
          term={term}
          checked={completed}
          onSelect={(id) => {
            if (!matches.some((t) => t.id === id)) setQuery('')
            changeTopic(id)
          }}
        />
        <nav aria-label="指南主题">
          <span aria-live="polite" className="guide-index">
            {term ? matches.length + ' 个结果' : '主题索引'}
          </span>
          <GlideMenu className="guide-menu" highlightClassName="inset-x-0 rounded-[10px] bg-hover">
            {matches.map((t) => {
              const Icon = symbols[t.id]
              return (
                <Button
                  key={t.id}
                  data-menu-row
                  variant="quiet"
                  aria-current={topic.id === t.id ? 'page' : undefined}
                  onClick={() => changeTopic(t.id)}
                >
                  <Icon />
                  {t.title}
                  {completed(t) ? <Check /> : <ChevronRight />}
                </Button>
              )
            })}
          </GlideMenu>
          {term && (
            <Button variant="quiet" className="guide-reset" onClick={() => setQuery('')}>
              <RotateCcw />
              全部主题
            </Button>
          )}
        </nav>
        {!topic ? (
          <article className="guide-empty">
            <EmptyState
              bare
              icon={<Search />}
              title="没有找到相关内容"
              text="试试「卡料」「支撑」或「隐私」。"
              action={
                <>
                  <Button className="btn" onClick={() => setQuery('')}>
                    浏览全部主题
                  </Button>
                  <Button
                    className="btn"
                    onClick={() => go(['', 'chat', { chatDraft: { text: query.trim() } }])}
                  >
                    在对话中提问 <ArrowRight />
                  </Button>
                </>
              }
            />
          </article>
        ) : (
          <article key={topic.id}>
            <GuideCard
              className="guide-card"
              closable={false}
              title={
                <h2 ref={heading} tabIndex={-1}>
                  <span className="guide-card-cover" aria-hidden="true">
                    <TopicIcon />
                  </span>
                  {topic.heading}
                </h2>
              }
              desc={<div className="guide-card-desc">{topic.intro}</div>}
            />
            {topic.id === 'hotends' && (
              <HotendGuide device={device} initialMaterial={material} onSelect={showMaterial} />
            )}
            {topic.id === 'filament' && <QuickPick data={data} term={term} go={go} device={device} />}
            {topic.checks && (
              <Steps
                topic={topic}
                steps={checked[device.id + topic.id] || []}
                onChange={(v) => updateChecks(topic, v)}
                onUpload={topic.action?.[1] === 'submit' ? () => go(topic.action) : undefined}
              />
            )}
            {topic.id === 'start' && (
              <RecommendationCard
                options={['filament', 'design', 'handoff'].map((key) => {
                  const t = topics.find((x) => x.id === key)
                  return {
                    key,
                    body: t.intro,
                    short: t.heading,
                    Icon: symbols[key],
                    label: t.title,
                    cta: '查看指南',
                  }
                })}
                onAction={openTopic}
              />
            )}
            {topic.commands && (
              <div className="guide-commands">
                {topic.commands.map((line) => (
                  <div key={line}>
                    <code>{line}</code>
                    <IconButton
                      size="sm"
                      icon={
                        clipboard.activeKey === line && clipboard.state === 'copied' ? <Check /> : <Copy />
                      }
                      label={
                        clipboard.activeKey === line && clipboard.state === 'copied'
                          ? '已复制命令'
                          : '复制 ' + line
                      }
                      onClick={() => copy(line)}
                    />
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
              <GuideCard
                variant="outlined"
                className="guide-card"
                closable
                closeIconProps={{
                  'aria-label': '关闭提示',
                  title: '关闭提示',
                  size: { size: 16, blockSize: 36 },
                }}
                afterClose={() => heading.current?.focus({ preventScroll: true })}
                title={
                  <div className="guide-card-title">
                    <MessageCircle size={18} aria-hidden />
                    向助手提问
                  </div>
                }
                desc={
                  <>
                    <div className="guide-card-desc">{topic.prompt}</div>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="guide-question"
                      onClick={() => go(['', 'chat', { chatDraft: { text: topic.prompt } }])}
                    >
                      用这个示例提问 <ArrowRight size={14} />
                    </Button>
                  </>
                }
              />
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
              {topic.action && topic.action[1] !== 'submit' && (
                <Button variant="primary" className="btn primary" onClick={() => go(topic.action)}>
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
