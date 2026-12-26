import {
  lazy,
  Suspense,
  Component,
  useCallback,
  useSyncExternalStore,
  useEffect,
  useRef,
  useState,
  useLayoutEffect,
} from 'react'
import { CircleAlert, RefreshCw, X } from 'lucide-react'
import { Button } from './upstream/coss/ui/button'
import { useMediaQuery } from './upstream/coss/hooks/use-media-query'
import { ToastProvider, toastManager } from './upstream/coss/ui/toast'
import { Spinner } from './upstream/affect/spinner'
import { defaultCatalog } from './catalog.mjs'
import { workspaceTransition } from './chat/draft.mjs'
import { clearChatSession } from './chat-history.mjs'
import { createModelCache, watchModelLibrary } from './model-updates.mjs'
import { api as request } from './api.mjs'

const LobeRoot = lazy(() => import('./ui/LobeRoot'))
const RoomShell = lazy(() => import('./RoomShell'))
const Auth = lazy(() => import('./Auth'))
const pages = {
  home: [lazy(() => import('./Home')), '工作台'],
  workshop: [lazy(() => import('./Workshop')), '创意工坊'],
  models: [lazy(() => import('./ui/ModelLibrary')), '模型库'],
  queue: [lazy(() => import('./Queue')), '打印队列'],
  materials: [lazy(() => import('./Materials')), '耗材库'],
  shared: [lazy(() => import('./chat/SharedConversation')), '对话分享'],
  chat: [lazy(() => import('./Chat')), '对话'],
  guide: [lazy(() => import('./Guide')), '使用指南'],
  submit: [lazy(() => import('./Submit')), '提交打印'],
  metrics: [lazy(() => import('./Metrics')), '打印统计'],
  settings: [lazy(() => import('./Settings')), '设置'],
}
function path() {
  const route = location.hash.slice(1)
  if (route.startsWith('shared?key=')) return 'shared'
  if (route.startsWith('guide?hotend=')) return 'guide'
  if (route.startsWith('workshop?')) return 'workshop'
  return Object.hasOwn(pages, route) ? route : 'home'
}
function subscribeRoute(update) {
  window.addEventListener('hashchange', update)
  return () => window.removeEventListener('hashchange', update)
}

// Google returns to / without the original fragment. Save a page or published catalog ID,
// never prompts, files, form fields, search strings or arbitrary return URLs.
const targetKey = 'printroom:google-target'
async function authRequest(url, options) {
  const response = await request(url, options)
  if (url === '/api/google/start' && new URL(response.url).origin === 'https://accounts.google.com') {
    try {
      const saved = { page: path(), until: Date.now() + 600000 }
      if (saved.page === 'workshop') {
        const { publishedSelection } = await import('./workshop/search.mjs')
        saved.selection = await publishedSelection(location.hash)
      }
      sessionStorage.setItem(targetKey, JSON.stringify(saved))
    } catch {
      /* A disabled session store still permits normal sign-in. */
    }
  }
  return response
}

function restoreTarget(user) {
  try {
    const raw = sessionStorage.getItem(targetKey)
    if (!raw) return
    sessionStorage.removeItem(targetKey)
    const failed = new URLSearchParams(location.search).has('googleError')
    if (location.hash || (!user && !failed)) return
    const { page, until, selection } = JSON.parse(raw)
    if (typeof page !== 'string' || !Object.hasOwn(pages, page) || !(until > Date.now())) return
    if (page !== 'home') {
      const suffix =
        page === 'workshop' &&
        typeof selection === 'string' &&
        /^(?:id=[A-Za-z0-9_-]{1,96}|source=(?:local|makerworld|open))$/.test(selection)
          ? '?' + selection
          : ''
      history.replaceState(history.state, '', location.pathname + location.search + '#' + page + suffix)
    }
    return Boolean(user) && !failed
  } catch {
    /* Stale or unavailable browser storage. */
  }
}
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
    document.querySelector('meta[name=theme-color]').content = theme === 'dark' ? '#0e0e0e' : '#ffffff'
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
      <Spinner size={16} />
      正在加载
    </div>
  )
}
function Retry({ error, retry, label = '重试' }) {
  return (
    <div className="shell-wait" role="alert">
      <CircleAlert />
      {error}
      <Button size="sm" variant="outline" onClick={retry}>
        <RefreshCw />
        {label}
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
      <Retry
        error="页面加载失败，可能已有新版本。刷新后，未保存的草稿和附件可能会丢失。"
        label="刷新页面"
        retry={() => location.reload()}
      />
    ) : (
      this.props.children
    )
  }
}
function Workspace({ catalog, session, onLogout, replaceSession, theme, toggleTheme }) {
  // Keep the chat mounted until an external Back/Forward transition has been resolved.
  const [route, setRoute] = useState(() => ({ page: path(), initial: {} }))
  const { page, initial } = route
  const exitGuard = useRef(null)
  const setInitial = useCallback((value) => {
    setRoute((prev) => ({
      ...prev,
      chatEntry: undefined,
      initial: typeof value === 'function' ? value(prev.initial) : value,
    }))
  }, [])
  useLayoutEffect(
    () =>
      subscribeRoute(() => {
        const target = path()
        if (target === page) return exitGuard.current?.(null)
        const commit = () => {
          if (path() === target) setRoute((prev) => workspaceTransition(prev, target))
        }
        if (!exitGuard.current) return commit()
        exitGuard.current(commit, () => {
          if (path() !== page) history.pushState(null, '', '#' + page)
        })
      }),
    [page],
  )
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [user, setUser] = useState(session)
  const [ctrl] = useState(() => new AbortController())
  const current = useRef()
  const main = useRef()
  const [modelCache] = useState(createModelCache)
  const modelEvents = useRef(null)
  const scope =
    page === 'queue' ? 'queue' : ['chat', 'submit', 'models', 'workshop'].includes(page) ? 'models' : 'active'
  const navigate = useCallback((id) => {
    const target = typeof id === 'string' && id.startsWith('workshop?') ? 'workshop' : id
    if (typeof target !== 'string' || !Object.hasOwn(pages, target)) return
    // In-app exits have already passed the conversation's discard dialog.
    location.hash = id
    setRoute((prev) => workspaceTransition(prev, target))
  }, [])
  const notify = useCallback(
    (message, type = 'success') => {
      if (ctrl.signal.aborted) return
      const id = toastManager.add({
        type,
        title: message,
        timeout: type === 'error' ? 6500 : 3500,
        actionProps: {
          'aria-label': '关闭提示',
          children: <X aria-hidden="true" />,
          onClick: () => toastManager.close(id),
        },
      })
    },
    [ctrl],
  )
  const api = useCallback(
    async (url, opt = {}) => {
      const signal = ctrl.signal
      try {
        const result = await request(url, {
          ...opt,
          signal: opt.signal ? AbortSignal.any([signal, opt.signal]) : signal,
        })
        if (!signal.aborted && opt.method) {
          const models = modelCache.record(url, opt.method, result)
          if (models) setData((old) => (old ? { ...old, models } : old))
          modelEvents.current?.saved(url, opt.method, result)
        }
        return result
      } catch (e) {
        if (!signal.aborted && e.status === 401 && opt.method !== 'PATCH') replaceSession(null)
        throw e
      }
    },
    [replaceSession, ctrl, modelCache],
  )
  const refresh = useCallback(
    async ({ poll = false } = {}) => {
      // An explicit refresh after a mutation takes precedence over any open poll.
      current.current?.abort()
      const run = new AbortController()
      current.current = run
      const snapshot = modelCache.begin(scope, poll)
      let sameUser = false
      const read = (resource) => api('/api/' + resource, { signal: run.signal })
      try {
        const { user: fresh } = await read('me')
        if (run.signal.aborted) return
        if (
          fresh?.id !== session.id ||
          fresh.historyId !== session.historyId ||
          fresh.role !== session.role
        ) {
          replaceSession(fresh)
          return
        }
        sameUser = true
        // Only the queue renders history. Fetch the model library on demand and
        // refresh immediately after mutations, independently of telemetry polling.
        const [jobs, printer, assets, notifications, library] = await Promise.all([
          read(scope === 'queue' ? 'jobs' : 'jobs?active=1'),
          read('printer'),
          read('assets'),
          read('notifications'),
          snapshot.read ? read('models') : null,
        ])
        if (run.signal.aborted) return
        const cache = snapshot.accept(library)
        setUser((old) => (JSON.stringify(old) === JSON.stringify(fresh) ? old : fresh))
        const next = {
          ...jobs,
          printer,
          ...assets,
          ...notifications,
          models: cache.models,
          modelLibraryReady: modelCache.ready,
          modelUsage: cache.usage,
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
        if (current.current === run) {
          current.current = null
          if (sameUser && snapshot.retry() && !ctrl.signal.aborted && visible())
            refresh({ poll: true }).catch(() => {})
        }
      }
    },
    [api, session, replaceSession, ctrl, scope, catalog, modelCache],
  )
  useEffect(() => {
    // Re-entering the model workspace may follow an upload on the dashboard.
    // The periodic poll below can still reuse a recent list.
    if (visible()) refresh({ poll: scope !== 'models' }).catch(() => {})
    else if (scope === 'models') modelCache.invalidate()
  }, [refresh, scope, modelCache])
  const busyPrinter = data?.printer.connected || data?.jobs.some((j) => j.position != null)
  const pollDelay = !data || error ? 30000 : busyPrinter ? 12000 : 45000
  useEffect(() => {
    const update = () => {
      if (visible() && !current.current) refresh({ poll: true }).catch(() => {})
    }
    const invalidate = () => {
      modelCache.invalidate()
      if (scope !== 'active') update()
    }
    const events = watchModelLibrary(invalidate)
    modelEvents.current = events
    const resume = () => {
      if (visible() && (scope === 'models' || !events)) modelCache.invalidate()
      update()
    }

    document.addEventListener('visibilitychange', resume)
    window.addEventListener('online', resume)
    return () => {
      modelEvents.current = null
      events?.close()

      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('online', resume)
    }
  }, [refresh, modelCache, scope])
  useEffect(() => {
    const timer = setInterval(() => {
      if (visible() && !current.current) refresh({ poll: true }).catch(() => {})
    }, pollDelay)
    return () => clearInterval(timer)
  }, [refresh, pollDelay])
  useEffect(() => () => ctrl.abort(), [ctrl])
  useLayoutEffect(() => {
    document.title = pages[page][1] + ' · Printroom'
    window.scrollTo(0, 0)
    if (!main.current?.contains(document.activeElement)) main.current?.focus({ preventScroll: true })
  }, [page])
  const openSettings = (settingsTab) => {
    setInitial((prev) => ({
      ...prev,
      settingsTab,
      settingsRevision: (prev?.settingsRevision || 0) + 1,
    }))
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
    initial: page === 'chat' ? route.chatEntry : initial,
    exitGuard,
    openSettings,
    setInitial,
    theme,
    toggleTheme,
  }
  const content = (
    <div
      id="content"
      data-page={page}
      className="shell-main"
      tabIndex={-1}
      ref={main}
      aria-label={pages[page][1]}
      role="region"
    >
      <span className="sr-only" role="status" aria-atomic="true">
        {pages[page][1]}
      </span>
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
    </div>
  )
  return page === 'chat' ? (
    <main>{content}</main>
  ) : (
    <RoomShell
      {...{ page, user, theme, toggleTheme, openSettings, onLogout, notify, navigate, data, api, setInitial }}
      unread={data?.notifications.filter((n) => !n.read).length || 0}
    >
      {content}
    </RoomShell>
  )
}

function Login({ catalog, onLogin, toggleTheme }) {
  const destination = useSyncExternalStore(subscribeRoute, path)
  const destinationLabel = pages[destination]?.[1] ?? pages.home[1]
  useLayoutEffect(() => {
    document.title =
      destination === 'home' ? 'Printroom · 共享打印' : '登录后进入' + destinationLabel + ' · Printroom'
  }, [destination, destinationLabel])
  return (
    <Auth
      catalog={catalog}
      destination={destination}
      destinationLabel={destinationLabel}
      api={authRequest}
      onLogin={onLogin}
      toggleTheme={toggleTheme}
    />
  )
}

export default function App() {
  useEffect(() => installGlobalFocusRing(), [])
  const theme = useTheme()
  const mobile = useMediaQuery('max-md')
  const [catalog, setCatalog] = useState(defaultCatalog)
  const [session, setSession] = useState(undefined)
  const [problem, setProblem] = useState('')
  const version = useRef(0)
  const channel = useRef(null)
  const lastIdentity = useRef(null)
  const replaceSession = useCallback((user) => {
    version.current++
    if (!user) clearChatSession()
    else if (lastIdentity.current != null && lastIdentity.current !== user.historyId)
      clearChatSession(lastIdentity.current)
    lastIdentity.current = user?.historyId
    setSession(user)
    setProblem('')
    if (!user) document.title = 'Printroom · 共享打印'
  }, [])
  const check = useCallback(
    async (fromBroadcast = false) => {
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
          const googleLogin = restoreTarget(user)
          setCatalog(publicCatalog)
          replaceSession(user)
          if (googleLogin && !fromBroadcast) channel.current?.postMessage('changed')
        }
      } catch (e) {
        if (version.current === n) setProblem(e.message)
      }
    },
    [replaceSession],
  )
  useEffect(() => {
    try {
      if ('BroadcastChannel' in window) {
        channel.current = new BroadcastChannel(channelName)
        channel.current.onmessage = () => check(true)
      }
    } catch {
      // Some restricted contexts expose the constructor but block its use.
      channel.current = null
    }
    const restore = (e) => {
      if (e.persisted) check()
    }
    window.addEventListener('pageshow', restore)
    check()
    return () => {
      channel.current?.close()
      channel.current = null
      window.removeEventListener('pageshow', restore)
    }
  }, [check])
  function onLogin(user) {
    replaceSession(user)
    channel.current?.postMessage('changed')
  }
  async function onLogout(options) {
    await request('/api/logout', { method: 'POST', body: options?.all === true ? { all: true } : {} })
    history.replaceState(null, '', location.pathname)
    onLogin(null)
  }
  return (
    <Boundary>
      <Suspense fallback={<Loading />}>
        {problem ? (
          <Retry error={problem} retry={() => check()} />
        ) : session === undefined ? (
          <Loading />
        ) : session ? (
          <ToastProvider
            key={session.historyId || session.id}
            position={mobile ? 'top-center' : 'bottom-center'}
            limit={3}
          >
            <LobeRoot>
              <Workspace
                catalog={catalog}
                session={session}
                onLogout={onLogout}
                replaceSession={replaceSession}
                {...theme}
              />
            </LobeRoot>
          </ToastProvider>
        ) : (
          <Login catalog={catalog} onLogin={onLogin} toggleTheme={theme.toggleTheme} />
        )}
      </Suspense>
    </Boundary>
  )
}

// Lobe UI src/GlobalFocusRing/index.ts · MIT, CSS in base.css, native fallback for unsupported engines.
const installations = new WeakMap()

/** Install once per document. The returned cleanup is safe for nested providers and Strict Mode. */
const installGlobalFocusRing = (doc = document) => {
  const existing = installations.get(doc)
  if (existing) {
    existing.users += 1
    let released = false
    return () => {
      if (released) return
      released = true
      if (--existing.users === 0) existing.dispose()
    }
  }

  const win = doc.defaultView
  if (
    !win ||
    !doc.body ||
    !win.CSS?.supports('top', 'anchor(top)') ||
    !(
      win.CSS.supports('position-visibility', 'anchor-visible') ||
      win.CSS.supports('position-visibility', 'anchors-visible')
    ) ||
    !('showPopover' in doc.createElement('div'))
  )
    return () => {}

  const ring = doc.createElement('div')
  ring.setAttribute('data-lobe-global-focus-ring', '')
  ring.setAttribute('aria-hidden', 'true')
  ring.setAttribute('popover', 'manual')

  doc.body.append(ring)

  let target
  let restoreTarget
  let frame = 0
  let disposed = false

  const clear = () => {
    if (ring.matches(':popover-open')) ring.hidePopover()
    restoreTarget?.()
    restoreTarget = undefined
    target = undefined
  }

  const sync = () => {
    if (disposed) return
    const next = doc.activeElement
    if (
      next === target &&
      next?.matches(':focus-visible') &&
      next.isConnected &&
      ring.matches(':popover-open')
    )
      return
    clear()
    // Shadow roots and fragmented inline text retain their own focus treatment.
    if (
      !next ||
      next === doc.body ||
      next.matches('.shell-main, [role="listbox"], [role="menu"], [role="dialog"], [role="alertdialog"]') ||
      next.namespaceURI !== 'http://www.w3.org/1999/xhtml' ||
      next.shadowRoot ||
      next.closest('[data-lobe-focus-ring="off"]') ||
      next.matches('[data-lobe-focus-ring="self-off"]') ||
      next.matches('textarea') ||
      next.isContentEditable ||
      (next.matches('input') &&
        !['button', 'submit', 'reset', 'image', 'checkbox', 'radio', 'range', 'color', 'file'].includes(
          next.type,
        )) ||
      !next.matches(':focus-visible')
    )
      return

    const element = next
    let scope = element.parentElement
    while (scope && win.getComputedStyle(scope).contain === 'none') scope = scope.parentElement
    // Anchor names do not cross CSS containment, while a popover still escapes its clipping.
    const ringParent = scope || doc.body
    const moved = ring.parentElement !== ringParent
    if (moved) ringParent.append(ring)

    const computed = win.getComputedStyle(element)
    const borderRadius = computed.borderRadius
    const color =
      computed.getPropertyValue('--lobe-focus-ring-color').trim() ||
      computed.getPropertyValue('--lobe-color-info').trim() ||
      '#1677ff'
    const styleChanged =
      ring.style.borderRadius !== borderRadius ||
      ring.style.getPropertyValue('--lobe-focus-ring-color') !== color
    if (styleChanged) {
      ring.style.borderRadius = borderRadius
      ring.style.setProperty('--lobe-focus-ring-color', color)
    }
    if (moved || styleChanged) {
      schedule()
      return
    }

    const saved = ['anchor-name', 'outline'].map((property) => ({
      priority: element.style.getPropertyPriority(property),
      property,
      value: element.style.getPropertyValue(property),
    }))
    const oldMarker = element.getAttribute('data-lobe-focus-ring')
    const anchor = computed.getPropertyValue('anchor-name').trim()
    const assignedAnchor =
      anchor && anchor !== 'none' ? `${anchor}, --lobe-global-focus` : '--lobe-global-focus'
    element.style.setProperty('anchor-name', assignedAnchor, 'important')

    restoreTarget = () => {
      for (const { property, value, priority } of saved) {
        const assigned = property === 'anchor-name' ? assignedAnchor : 'none'
        if (element.style.getPropertyValue(property) !== assigned) continue
        if (value) element.style.setProperty(property, value, priority)
        else element.style.removeProperty(property)
      }
      if (element.getAttribute('data-lobe-focus-ring') === 'managed') {
        if (oldMarker === null) element.removeAttribute('data-lobe-focus-ring')
        else element.setAttribute('data-lobe-focus-ring', oldMarker)
      }
    }
    const rect = element.getBoundingClientRect()
    if (
      element.getClientRects().length !== 1 ||
      !rect.width ||
      !rect.height ||
      computed.visibility !== 'visible'
    ) {
      clear()
      return
    }
    try {
      ring.showPopover()
      // Do not suppress a working native outline when an anchor cannot resolve.
      const bounds = ring.getBoundingClientRect()
      if (
        Math.max(...['top', 'right', 'bottom', 'left'].map((edge) => Math.abs(bounds[edge] - rect[edge]))) > 1
      ) {
        clear()
        return
      }
      element.style.setProperty('outline', 'none', 'important')
      element.setAttribute('data-lobe-focus-ring', 'managed')
      target = element
    } catch {
      clear()
    }
  }

  const schedule = () => {
    if (!frame)
      frame = win.requestAnimationFrame(() => {
        frame = 0
        sync()
      })
  }
  const focus = () => win.queueMicrotask(sync)
  const blur = () => {
    win.cancelAnimationFrame(frame)
    frame = 0
    if (ring.matches(':popover-open')) ring.hidePopover()
  }
  const observer = new MutationObserver(() => {
    if (target && !target.isConnected) clear()
  })
  observer.observe(doc.body, { childList: true, subtree: true })
  doc.addEventListener('focusin', focus, true)
  doc.addEventListener('focusout', schedule, true)
  doc.addEventListener('keydown', schedule, true)
  doc.addEventListener('pointerdown', schedule, true)
  win.addEventListener('blur', blur)
  win.addEventListener('focus', schedule)

  const installation = {
    dispose: () => {
      disposed = true
      win.cancelAnimationFrame(frame)
      observer.disconnect()
      doc.removeEventListener('focusin', focus, true)
      doc.removeEventListener('focusout', schedule, true)
      doc.removeEventListener('keydown', schedule, true)
      doc.removeEventListener('pointerdown', schedule, true)
      win.removeEventListener('blur', blur)
      win.removeEventListener('focus', schedule)
      clear()
      ring.remove()

      installations.delete(doc)
    },
    users: 0,
  }
  installations.set(doc, installation)
  sync()
  return installGlobalFocusRing(doc)
}
