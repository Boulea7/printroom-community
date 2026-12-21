import { lazy, Suspense, Component, useCallback, useEffect, useRef, useState, useLayoutEffect } from 'react'
import { Bell, ChartNoAxesColumn, CircleCheck, CircleAlert, Moon, RefreshCw, Sun, X } from 'lucide-react'
import { Button, Spinner } from './ui/coss'
import { defaultCatalog } from './catalog.mjs'
import { api as request } from './api.mjs'

const Auth = lazy(() => import('./Auth'))
const pages = {
  home: [lazy(() => import('./Home')), '工作台'],
  queue: [lazy(() => import('./Queue')), '打印队列'],
  materials: [lazy(() => import('./Materials')), '耗材库'],
  chat: [lazy(() => import('./Chat')), '打印助手'],
  guide: [lazy(() => import('./Guide')), '使用指南'],
  submit: [lazy(() => import('./Submit')), '新建任务'],
  metrics: [lazy(() => import('./Metrics')), '打印统计'],
  settings: [lazy(() => import('./Settings')), '设置'],
}
const path = () => (Object.hasOwn(pages, location.hash.slice(1)) ? location.hash.slice(1) : 'home')
const visible = () => document.visibilityState === 'visible'
const channelName = 'printroom:session'
const systemTheme = window.matchMedia('(prefers-color-scheme: dark)')
function preference() {
  try {
    return localStorage.getItem('printroom:theme')
  } catch {
    return null
  }
}
function useTheme() {
  const [theme, setTheme] = useState(() => preference() || (systemTheme.matches ? 'dark' : 'light'))
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name=theme-color]').content = theme === 'dark' ? '#101113' : '#fafafa'
  }, [theme])
  useEffect(() => {
    const sync = () => setTheme(preference() || (systemTheme.matches ? 'dark' : 'light'))
    window.addEventListener('storage', sync)
    systemTheme.addEventListener('change', sync)
    return () => {
      window.removeEventListener('storage', sync)
      systemTheme.removeEventListener('change', sync)
    }
  }, [])
  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    try {
      localStorage.setItem('printroom:theme', next)
    } catch {
      /* session only */
    }
  }
  return { theme, toggleTheme }
}
function Loading() {
  return (
    <div role="status" className="shell-wait">
      <Spinner aria-hidden="true" />
      正在加载
    </div>
  )
}
function Retry({ error, retry }) {
  return (
    <div className="shell-wait" role="alert">
      <CircleAlert />
      {error}
      <Button className="btn sm" onClick={retry}>
        <RefreshCw />
        重试
      </Button>
    </div>
  )
}
class Boundary extends Component {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (
      <Retry error="页面未能加载，请重新打开。" retry={() => location.reload()} />
    ) : (
      this.props.children
    )
  }
}
function Header({ page, user, unread, theme, toggleTheme, openSettings }) {
  const label = theme === 'dark' ? '切换到浅色' : '切换到深色'
  return (
    <header className="shell-header">
      <a
        className="shell-skip"
        href="#content"
        onClick={(e) => {
          e.preventDefault()
          document.getElementById('content')?.focus()
        }}
      >
        跳到内容
      </a>
      <div className="shell-width shell-navbar">
        <a href="#home" className="shell-brand">
          <img src="/mark.svg" width="30" height="30" alt="" />
          Printroom
        </a>
        <nav aria-label="主导航">
          {['home', 'queue', 'materials', 'chat', 'guide'].map((id) => (
            <a href={'#' + id} key={id} aria-current={page === id ? 'page' : undefined}>
              {pages[id][1]}
            </a>
          ))}
        </nav>
        <div className="shell-actions">
          <a
            href="#metrics"
            aria-current={page === 'metrics' ? 'page' : undefined}
            className="shell-metrics"
            aria-label="打印统计"
          >
            <ChartNoAxesColumn aria-hidden="true" />
            统计
          </a>
          <Button className="icon-btn shell-theme" onClick={toggleTheme} aria-label={label} title={label}>
            {theme === 'dark' ? <Sun /> : <Moon />}
          </Button>
          <Button
            className="icon-btn shell-bell"
            onClick={() => openSettings('notifications')}
            aria-label={'通知，' + unread + ' 条未读'}
            title="通知"
          >
            <Bell />
            {unread > 0 && <span />}
          </Button>
          <Button
            className="shell-avatar"
            aria-current={page === 'settings' ? 'page' : undefined}
            onClick={() => openSettings('profile')}
            title={user.username + ' · 账号设置'}
            aria-label="账号设置"
          >
            {Array.from(user.username)[0].toUpperCase()}
          </Button>
        </div>
      </div>
    </header>
  )
}
function Workspace({ catalog, session, onLogout, replaceSession, theme, toggleTheme }) {
  const [page, setPage] = useState(path)
  const [initial, setInitial] = useState({})
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [toast, setToast] = useState(null)
  const [user, setUser] = useState(session)
  const [ctrl] = useState(() => new AbortController())
  const current = useRef()
  const main = useRef()
  const modelCache = useRef({ models: [], syncedAt: 0 })
  const scope = page === 'queue' ? 'queue' : ['chat', 'submit'].includes(page) ? 'models' : 'active'
  const navigate = useCallback((id) => {
    if (Object.hasOwn(pages, id)) location.hash = id
  }, [])
  const notify = useCallback((message, type = 'success') => setToast({ message, type }), [])
  const api = useCallback(
    async (url, opt = {}) => {
      const signal = ctrl.signal
      try {
        return await request(url, {
          ...opt,
          signal: opt.signal ? AbortSignal.any([signal, opt.signal]) : signal,
        })
      } catch (e) {
        if (!signal.aborted && e.status === 401 && opt.method !== 'PATCH') replaceSession(null)
        throw e
      }
    },
    [replaceSession, ctrl],
  )
  const refresh = useCallback(
    async ({ poll = false } = {}) => {
      // An explicit refresh after a mutation takes precedence over any open poll.
      current.current?.abort()
      const run = new AbortController()
      current.current = run
      const read = (resource) => api('/api/' + resource, { signal: run.signal })
      try {
        const { user: fresh } = await read('me')
        if (run.signal.aborted) return
        if (fresh?.id !== session.id || fresh.role !== session.role) {
          replaceSession(fresh)
          return
        }
        // Only the queue renders history. Fetch the model library on demand and
        // refresh immediately after mutations, independently of telemetry polling.
        const readModels =
          scope !== 'active' && (!poll || Date.now() - modelCache.current.syncedAt > 180000)
        const [jobs, printer, assets, notifications, library] = await Promise.all([
          read(scope === 'queue' ? 'jobs' : 'jobs?active=1'),
          read('printer'),
          read('assets'),
          read('notifications'),
          readModels ? read('models') : null,
        ])
        if (run.signal.aborted) return
        if (library) modelCache.current = { models: library.models, syncedAt: Date.now() }
        setUser((old) => (JSON.stringify(old) === JSON.stringify(fresh) ? old : fresh))
        const next = {
          ...jobs,
          printer,
          ...assets,
          ...notifications,
          models: modelCache.current.models,
          catalog,
        }
        setData((old) => {
          if (!old) return next
          // Preserve references for independent panels even when the other
          // resources (for instance progress) change on every tick.
          let changed = false
          for (const key of Object.keys(next)) {
            if (old[key] === next[key] || JSON.stringify(next[key]) === JSON.stringify(old[key]))
              next[key] = old[key]
            else changed = true
          }
          return changed ? next : old
        })
        setError('')
      } catch (e) {
        if (run.signal.aborted || ctrl.signal.aborted) return
        setError(e.message)
        throw e
      } finally {
        if (current.current === run) current.current = null
      }
    },
    [api, session, replaceSession, ctrl, scope, catalog],
  )
  useEffect(() => {
    if (visible()) refresh({ poll: true }).catch(() => {})
  }, [refresh])
  const busyPrinter = data?.printer.connected || data?.jobs.some((j) => j.position != null)
  const pollDelay = !data || error ? 30000 : busyPrinter ? 12000 : 45000
  useEffect(() => {
    const update = () => {
      if (visible() && !current.current) refresh({ poll: true }).catch(() => {})
    }
    const timer = setInterval(update, pollDelay)
    document.addEventListener('visibilitychange', update)
    window.addEventListener('online', update)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', update)
      window.removeEventListener('online', update)
    }
  }, [refresh, pollDelay])
  useEffect(() => {
    const sync = () => setPage(path())
    window.addEventListener('hashchange', sync)
    return () => {
      window.removeEventListener('hashchange', sync)
      ctrl.abort()
    }
  }, [ctrl])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), toast.type === 'error' ? 6500 : 3500)
    return () => clearTimeout(timer)
  }, [toast])
  useLayoutEffect(() => {
    document.title = pages[page][1] + ' · Printroom'
    window.scrollTo(0, 0)
    main.current?.focus({ preventScroll: true })
  }, [page])
  const openSettings = (settingsTab) => {
    setInitial((prev) => ({ ...prev, settingsTab, settingsRevision: (prev?.settingsRevision || 0) + 1 }))
    navigate('settings')
  }
  const Page = pages[page][0]
  const props = {
    api,
    user,
    data,
    notify,
    navigate,
    refresh,
    onLogout,
    initial,
    setInitial,
    theme,
    toggleTheme,
  }
  return (
    <>
      <Header
        {...{ page, user, theme, toggleTheme, openSettings }}
        unread={data?.notifications.filter((n) => !n.read).length || 0}
      />
      <main id="content" className="shell-width shell-main" tabIndex={-1} ref={main}>
        {error && (
          <div className={data ? 'shell-stale' : ''}>
            <Retry
              error={(data ? '正在显示上次同步的内容。' : '') + error}
              retry={() => refresh().catch(() => {})}
            />
          </div>
        )}
        {data ? (
          <Boundary key={page}>
            <Suspense fallback={<Loading />}>
              <div className="shell-entry">
                <Page {...props} />
              </div>
            </Suspense>
          </Boundary>
        ) : (
          !error && <Loading />
        )}
      </main>
      {toast && (
        <div className="shell-toast" role={toast.type === 'error' ? 'alert' : 'status'}>
          {toast.type === 'error' ? <CircleAlert /> : <CircleCheck />}
          {toast.message}
          <Button className="icon-btn" aria-label="关闭提示" onClick={() => setToast(null)}>
            <X />
          </Button>
        </div>
      )}
    </>
  )
}

export default function App() {
  const theme = useTheme()
  const [catalog, setCatalog] = useState(defaultCatalog)
  const [session, setSession] = useState(undefined)
  const [problem, setProblem] = useState('')
  const version = useRef(0)
  const channel = useRef(null)
  const replaceSession = useCallback((user) => {
    version.current++
    setSession(user)
    setProblem('')
    if (!user) document.title = 'Printroom · 共享打印'
  }, [])
  const check = useCallback(async () => {
    const n = ++version.current
    setProblem('')
    setSession(undefined)
    try {
      const [{ user }, publicCatalog] = await Promise.all([
        request('/api/me'),
        request('/api/catalog').catch((e) => {
          if (e.status === 404) return defaultCatalog
          throw e
        }),
      ])
      if (version.current === n) {
        setCatalog(publicCatalog)
        replaceSession(user)
      }
    } catch (e) {
      if (version.current === n) setProblem(e.message)
    }
  }, [replaceSession])
  useEffect(() => {
    if ('BroadcastChannel' in window) {
      channel.current = new BroadcastChannel(channelName)
      channel.current.onmessage = check
    }
    const restore = (e) => {
      if (e.persisted) check()
    }
    window.addEventListener('pageshow', restore)
    check()
    return () => {
      channel.current?.close()
      window.removeEventListener('pageshow', restore)
    }
  }, [check])
  function onLogin(user) {
    replaceSession(user)
    channel.current?.postMessage('changed')
  }
  async function onLogout() {
    await request('/api/logout', { method: 'POST', body: {} })
    history.replaceState(null, '', location.pathname)
    onLogin(null)
  }
  return (
    <Boundary>
      <Suspense fallback={<Loading />}>
        {problem ? (
          <Retry error={problem} retry={check} />
        ) : session === undefined ? (
          <Loading />
        ) : session ? (
          <Workspace
            key={session.id}
            catalog={catalog}
            session={session}
            onLogout={onLogout}
            replaceSession={replaceSession}
            {...theme}
          />
        ) : (
          <Auth catalog={catalog} api={request} onLogin={onLogin} toggleTheme={theme.toggleTheme} />
        )}
      </Suspense>
    </Boundary>
  )
}
