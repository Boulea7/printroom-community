import { useState, useEffect, useRef, useLayoutEffect } from 'react'
import {
  Bell,
  UserRound,
  Ticket,
  Users,
  Terminal,
  Cable,
  LogOut,
  Mail,
  Check,
  CheckCheck,
  Copy,
  Download,
  ChevronDown,
  ShieldCheck,
  RefreshCw,
  LockKeyhole,
  Plus,
  X,
  Inbox,
  Printer,
  Layers,
  Server,
  LoaderCircle,
} from 'lucide-react'
import { Button, Input, Spinner } from './ui/coss'
import { SegmentedControl } from './ui/SegmentedControl'
import './Settings.css'

const personal = [
  ['profile', '我的账号', UserRound],
  ['notifications', '站内通知', Bell],
  ['connections', '连接状态', Cable],
  ['tools', 'CLI 与技能', Terminal],
]
const management = [
  ['invites', '邀请码', Ticket],
  ['users', '成员管理', Users],
]
const stamp = (time) =>
  time &&
  new Date(time).toLocaleString('zh-CN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
const post = (api, path, body = {}) => api('/api/' + path, { method: 'POST', body })

function useAction(notify) {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const lock = useRef(false)
  async function run(key, action, message) {
    if (lock.current) return
    lock.current = true
    setBusy(key)
    setError('')
    try {
      await action()
      if (message) notify(message)
    } catch (e) {
      setError(e.message || '操作未完成，请重试')
    } finally {
      lock.current = false
      setBusy('')
    }
  }
  return { busy, run, error, clearError: () => setError('') }
}

function ErrorText({ children }) {
  return children ? (
    <p className="st-error" role="alert">
      {children}
    </p>
  ) : null
}
function Card({ title, children, action, description }) {
  return (
    <section className="panel st-card">
      <header>
        <div>
          <h2>{title}</h2>
          {description && <p>{description}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  )
}
// Adapted from coss ui registry/default/hooks/use-copy-to-clipboard.ts (MIT, ui/LICENSE.coss).
function useCopyToClipboard(notify) {
  const [isCopied, setIsCopied] = useState(false)
  const timeoutIdRef = useRef(null)
  useEffect(() => () => clearTimeout(timeoutIdRef.current), [])
  async function copyToClipboard(value) {
    try {
      await navigator.clipboard.writeText(value)
      clearTimeout(timeoutIdRef.current)
      setIsCopied(true)
      notify('已复制')
      timeoutIdRef.current = setTimeout(() => setIsCopied(false), 2000)
    } catch {
      notify('无法访问剪贴板，请选中文字后复制', 'error')
    }
  }
  return { copyToClipboard, isCopied }
}
function CopyButton({ value, notify }) {
  const { copyToClipboard, isCopied } = useCopyToClipboard(notify)
  return (
    <Button
      className="icon-btn"
      type="button"
      title={isCopied ? '已复制' : '复制'}
      aria-label={isCopied ? '已复制' : '复制'}
      onClick={() => copyToClipboard(value)}
    >
      {isCopied ? <Check /> : <Copy />}
    </Button>
  )
}

// Based on Beautiful UI components/atoms/Switch.tsx (MIT, ui/LICENSE.beautiful-ui).
function Switch({ checked, onChange, label, disabled }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="st-toggle"
    >
      <span aria-hidden="true">
        <i
          style={{
            transform: checked ? 'translateX(16px)' : 'translateX(0)',
            transitionTimingFunction: 'cubic-bezier(0.23, 1, 0.32, 1)',
          }}
        />
      </span>
      {label}
    </button>
  )
}
function NewPassword() {
  return (
    <>
      <label className="field">
        新密码
        <Input
          nativeInput
          type="password"
          name="password"
          placeholder="12–128 个字符"
          minLength={12}
          maxLength={128}
          autoComplete="new-password"
          required
        />
      </label>
      <label className="field">
        确认新密码
        <Input
          nativeInput
          type="password"
          name="repeat"
          autoComplete="new-password"
          minLength={12}
          maxLength={128}
          required
        />
      </label>
    </>
  )
}
function newPassword(form) {
  const p = form.get('password')
  if (p !== form.get('repeat')) throw Error('两次输入的密码不同')
  if (!p.trim() || new Set(p).size < 2) throw Error('请避免全空格或重复使用同一个字符')
  return p
}
function Password({ user, api, onLogout, notify }) {
  const { run, busy, error } = useAction(notify)
  return (
    <details className="st-password">
      <summary>
        <LockKeyhole />
        更改密码 <ChevronDown />
      </summary>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          const form = new FormData(e.currentTarget)
          run('change', async () => {
            const password = newPassword(form)
            await api('/api/me', {
              method: 'PATCH',
              body: { currentPassword: form.get('current'), password },
            })
            notify('密码已更改，请重新登录')
            await onLogout()
          })
        }}
      >
        <Input nativeInput autoComplete="username" type="hidden" readOnly value={user.username} />
        <label className="field">
          当前密码
          <Input
            nativeInput
            type="password"
            name="current"
            autoComplete="current-password"
            maxLength={128}
            required
          />
        </label>
        <div className="st-pair">
          <NewPassword />
        </div>
        <ErrorText>{error}</ErrorText>
        <div className="st-between">
          <p>更改后，你的所有设备和 CLI 都需重新登录。</p>
          <Button type="submit" className="btn primary" disabled={!!busy}>
            {busy ? '正在保存…' : '更新密码'}
          </Button>
        </div>
      </form>
    </details>
  )
}
const googleErrors = new Map([
  ['account', '请选择当前账号绑定的 Google 账号。'],
  ['linked', '这个 Google 账号已绑定，请先核对账号。'],
  ['expired', '授权已过期，请重新开始。'],
  ['cancelled', '已取消 Google 授权，账号设置没有变化。'],
  ['failed', 'Google 授权未完成，请重试。'],
])

function SignInMethods(props) {
  const { api, user, notify } = props
  const [status, setStatus] = useState(null)
  const [failed, setFailed] = useState(false)
  const [retry, reload] = useState(0)
  const { run, busy, error } = useAction(notify)
  const [callback, setCallback] = useState(null)
  useEffect(() => {
    const url = new URL(window.location.href)
    const success = url.searchParams.get('googleSuccess')
    const failure = url.searchParams.get('googleError')
    if (!success && !failure) return
    setCallback({ success, failure })
    url.searchParams.delete('googleSuccess')
    url.searchParams.delete('googleError')
    history.replaceState(history.state, '', url.pathname + url.search + url.hash)
  }, [])
  useEffect(() => {
    let active = true
    setFailed(false)
    api('/api/google/status')
      .then((state) => {
        if (active) setStatus(state)
      })
      .catch(() => {
        if (active) setFailed(true)
      })
    return () => {
      active = false
    }
  }, [api, retry])
  if (failed)
    return (
      <div className="st-between">
        <p role="alert">暂时无法获取登录方式。</p>
        <Button className="btn sm" onClick={() => reload((n) => n + 1)}>
          重新加载
        </Button>
      </div>
    )
  if (!status)
    return (
      <p className="row">
        <Spinner />
        正在检查登录方式…
      </p>
    )
  const { hasPassword, linked, enabled, googleEmailMasked } = status
  const mode = !hasPassword ? 'set-password' : linked ? 'unlink' : 'link'
  const action = mode === 'set-password' ? '设置登录密码' : linked ? '解除绑定' : '绑定 Google'
  const allowed = mode === 'unlink' || (enabled && (linked || hasPassword))
  const hint =
    mode === 'set-password'
      ? '请使用已绑定的 Google 账号再次授权。设置密码后，即可用用户名和密码登录 CLI。'
      : linked
        ? '解绑后，请使用当前用户名和密码登录。'
        : '确认当前密码后，选择要绑定的 Google 账号。邮箱通知需单独验证。'
  const success =
    callback?.success === 'link' && linked
      ? 'Google 账号已绑定。'
      : callback?.success === 'set-password' && hasPassword
        ? '登录密码已设置，可以登录 CLI。'
        : null
  return (
    <>
      {callback?.failure ? (
        <ErrorText>{googleErrors.get(callback.failure) || googleErrors.get('failed')}</ErrorText>
      ) : (
        success && <p role="status">{success}</p>
      )}
      {hasPassword && <Password {...props} />}
      <div className="st-google">
        <div className="st-between">
          <strong>Google 登录</strong>
          <span className="st-chip">
            {linked ? (
              <>
                <ShieldCheck />
                已绑定
              </>
            ) : enabled ? (
              '未绑定'
            ) : (
              '未配置'
            )}
          </span>
        </div>
        {linked && googleEmailMasked && <p>{googleEmailMasked}</p>}
        {!enabled && (
          <p>本站未启用 Google 登录。{!hasPassword ? '请联系管理员恢复授权或重置登录密码。' : ''}</p>
        )}
        {allowed && (
          <details key={mode}>
            <summary>
              {action}
              <ChevronDown />
            </summary>
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault()
                const form = e.currentTarget
                run(mode, async () => {
                  const fields = new FormData(form)
                  const currentPassword = fields.get('current')
                  if (mode === 'unlink') {
                    await post(api, 'google/unlink', { currentPassword })
                    setCallback(null)
                    setStatus({ ...status, linked: false, googleEmailMasked: null })
                    notify('已解除 Google 绑定，其他设备需重新登录')
                    return
                  }
                  const body =
                    mode === 'link' ? { mode, currentPassword } : { mode, password: newPassword(fields) }
                  const result = await post(api, 'google/start', body)
                  const redirect = new URL(result.url)
                  if (redirect.origin !== 'https://accounts.google.com')
                    throw Error('Google 授权地址不可用，请联系管理员')
                  form.reset()
                  window.location.assign(redirect.href)
                })
              }}
            >
              <p>{hint}操作成功后，其他设备和 CLI 需重新登录。</p>
              <Input nativeInput autoComplete="username" type="hidden" readOnly value={user.username} />
              {mode === 'set-password' ? (
                <div className="st-pair">
                  <NewPassword />
                </div>
              ) : (
                <label className="field">
                  当前密码
                  <Input
                    type="password"
                    name="current"
                    required
                    maxLength={128}
                    autoComplete="current-password"
                  />
                </label>
              )}
              <ErrorText>{error}</ErrorText>
              <div>
                <Button
                  type="submit"
                  loading={!!busy}
                  className={'btn ' + (mode === 'unlink' ? 'danger' : 'primary')}
                >
                  {mode === 'unlink' ? '确认解除绑定' : '前往 Google 授权'}
                </Button>
              </div>
            </form>
          </details>
        )}
      </div>
    </>
  )
}

// Adapted from affectUI registry/otp-input/otp-input.tsx (MIT, ui/LICENSE.affect).
// One native input keeps autofill, paste, validation and screen reader navigation.
const cleanCode = (text) =>
  text
    .normalize('NFKC')
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/[^0-9]/g, '')
    .slice(0, 6)
function OtpInput({ busy, error, input, code, change }) {
  const [idx, setIdx] = useState(0)
  const boxes = useRef([])
  const active = Math.min(idx, code.length, 5)
  const commit = (next, caret) => {
    change(next)
    setIdx(Math.max(0, Math.min(caret, next.length, 5)))
  }
  const syncSelection = () => {
    const el = input.current
    if (el && document.activeElement === el) el.setSelectionRange(active, Math.min(active + 1, code.length))
  }
  useLayoutEffect(syncSelection)
  return (
    <label className="field">
      邮箱验证码
      <span className="st-otp" dir="ltr">
        {Array.from({ length: 6 }, (_, i) => (
          <span
            key={i}
            ref={(el) => {
              boxes.current[i] = el
            }}
            aria-hidden="true"
            data-active={active === i || undefined}
          >
            {code[i] && <span key={code[i]}>{code[i]}</span>}
          </span>
        ))}
        <input
          ref={input}
          type="text"
          name="code"
          autoComplete="one-time-code"
          inputMode="numeric"
          pattern="[0-9]{6}"
          required
          aria-label="六位邮箱验证码"
          aria-invalid={error || undefined}
          readOnly={busy}
          value={code}
          onFocus={syncSelection}
          onClick={(e) => {
            const i = boxes.current.findIndex((b) => b && e.clientX < b.getBoundingClientRect().right + 3)
            setIdx(i < 0 ? 5 : i)
            requestAnimationFrame(() => {
              if (input.current && input.current === document.activeElement)
                input.current.setSelectionRange(
                  Math.min(i < 0 ? 5 : i, code.length),
                  Math.min(i < 0 ? 6 : i + 1, code.length),
                )
            })
          }}
          onKeyDown={(e) => {
            const moves = { ArrowLeft: active - 1, ArrowRight: active + 1, Home: 0, End: 5 }
            if (Object.hasOwn(moves, e.key) && !e.shiftKey && !e.metaKey) {
              e.preventDefault()
              commit(code, moves[e.key])
            }
          }}
          onChange={(e) => {
            const el = e.currentTarget
            const next = cleanCode(el.value)
            const caret = cleanCode(el.value.slice(0, el.selectionStart ?? el.value.length)).length
            if (next === code) {
              el.value = code
              syncSelection()
              return
            }
            commit(next, caret)
          }}
          onPaste={(e) => {
            e.preventDefault()
            if (busy) return
            const text = cleanCode(e.clipboardData.getData('text'))
            if (!text) return
            if (text.length === 6) return commit(text, 5)
            commit(
              (code.slice(0, active) + text + code.slice(active + text.length)).slice(0, 6),
              active + text.length,
            )
          }}
        />
      </span>
    </label>
  )
}

function Verification({ api, notify, refresh }) {
  const { run, busy, error, clearError } = useAction(notify)
  const [remaining, setRemaining] = useState(0)
  const [code, setCode] = useState('')
  const input = useRef(null)
  const deadline = useRef(0)
  const counting = remaining > 0
  useEffect(() => {
    if (!counting) return
    const timer = setInterval(
      () => setRemaining(Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000))),
      1000,
    )
    return () => clearInterval(timer)
  }, [counting])
  return (
    <form
      className="st-verification"
      onSubmit={(e) => {
        e.preventDefault()
        const code = new FormData(e.currentTarget).get('code')
        run(
          'verify',
          async () => {
            await post(api, 'notifications/verify', { code })
            await refresh()
          },
          '邮箱已验证',
        )
      }}
    >
      <OtpInput
        code={code}
        change={(next) => {
          if (next !== code) clearError()
          setCode(next)
        }}
        busy={!!busy}
        error={!!error}
        input={input}
      />
      <Button
        className="btn"
        type="button"
        disabled={!!busy || !!remaining}
        onClick={() =>
          run('request', async () => {
            const result = await post(api, 'notifications/verify/request')
            if (result.emailVerified) await refresh()
            else {
              setCode('')
              deadline.current = Date.now() + 60000
              setRemaining(60)
              input.current?.focus()
              notify('验证码已发送，10 分钟内有效')
            }
          })
        }
      >
        {remaining ? remaining + ' 秒后重发' : busy === 'request' ? '发送中…' : '获取验证码'}
      </Button>
      <Button type="submit" className="btn primary" disabled={!!busy || code.length !== 6}>
        {busy === 'verify' ? '验证中…' : '验证'}
      </Button>
      <ErrorText>{error}</ErrorText>
    </form>
  )
}
function Profile(props) {
  const { api, notify, refresh, user, data, onLogout } = props
  const { run, busy, error } = useAction(notify)
  const [logoutAll, askLogoutAll] = useState(false)
  const [email, setEmail] = useState(user.email || '')
  const [enabled, setEnabled] = useState(user.notify)
  const changed = email.trim() !== (user.email || '')
  const opted = !!email.trim() && enabled
  const dirty = changed || opted !== user.notify
  const status = !data.emailEnabled
    ? '邮件服务尚未启用。可以预留邮箱和接收偏好，启用后需验证邮箱。目前仅发送站内通知。'
    : !user.email
      ? '保存邮箱并验证后，即可接收排队、开打和取件提醒。'
      : !data.emailVerified
        ? '请验证邮箱，验证前只会收到站内通知。'
        : user.notify
          ? '打印状态有变化时会同时发邮件。'
          : '你当前只接收站内通知。'
  return (
    <>
      <Card
        title="账号信息"
        action={
          <Button className="btn sm" disabled={!!busy} onClick={() => run('logout', onLogout)}>
            <LogOut />
            退出登录
          </Button>
        }
      >
        <div className="row st-identity">
          <span className="st-avatar">{Array.from(user.username)[0].toUpperCase()}</span>
          <div>
            <strong>{user.username}</strong>
            <p>{user.role === 'admin' ? '管理员' : '成员'}</p>
          </div>
        </div>
        <SignInMethods {...props} />
        <div className="st-between">
          <p>在其他设备上登录过？</p>
          <Button className="btn sm" disabled={!!busy} onClick={() => askLogoutAll(true)}>
            退出所有设备
          </Button>
        </div>
        {logoutAll && (
          <Confirm
            item={{ kind: 'logout', row: user }}
            close={() => askLogoutAll(false)}
            update={() => onLogout({ all: true })}
            notify={notify}
          />
        )}
      </Card>
      <Card
        title="邮件通知"
        description={status}
        action={
          user.email &&
          !changed && (
            <span className="st-chip">
              {data.emailVerified ? (
                <>
                  <ShieldCheck />
                  已验证
                </>
              ) : (
                '待验证'
              )}
            </span>
          )
        }
      >
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            run(
              'save',
              async () => {
                await api('/api/me', {
                  method: 'PATCH',
                  body: { email: email.trim() || null, notify: opted },
                })
                await refresh()
              },
              '通知偏好已保存',
            )
          }}
        >
          <label className="field">
            通知邮箱
            <Input
              nativeInput
              type="email"
              value={email}
              autoComplete="email"
              maxLength={254}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="填写邮箱，留空可解绑"
            />
          </label>
          {changed && user.email && (
            <p>{email.trim() ? '更新地址后需要重新验证。' : '保存后将解绑当前邮箱并关闭邮件通知。'}</p>
          )}
          <div className="st-between">
            <Switch
              checked={opted}
              onChange={setEnabled}
              label={data.emailEnabled ? '接收打印进度邮件' : '启用后接收进度邮件'}
              disabled={!email.trim() || !!busy}
            />
            <Button type="submit" className="btn primary" disabled={!dirty || !!busy}>
              {busy === 'save' ? '保存中…' : '保存更改'}
            </Button>
          </div>
        </form>
        {!changed && user.email && data.emailEnabled && !data.emailVerified && (
          <Verification api={api} notify={notify} refresh={refresh} />
        )}
        <ErrorText>{error}</ErrorText>
      </Card>
    </>
  )
}
function Notifications({ api, notify, data, refresh, open }) {
  const { busy, error, run } = useAction(notify)
  const [view, setView] = useState('全部')
  const items = data.notifications || []
  const unread = items.filter((item) => !item.read).length
  const mark = (id) =>
    run(id || 'all', async () => {
      await post(api, 'notifications/read', id ? { id } : {})
      await refresh()
    })
  return (
    <Card
      title="站内通知"
      description={unread ? '还有 ' + unread + ' 条未读' : '最近的打印动态'}
      action={
        <Button className="btn sm" disabled={!unread || !!busy} onClick={() => mark()}>
          <CheckCheck />
          全部已读
        </Button>
      }
    >
      <ErrorText>{error}</ErrorText>
      {items.length > 0 && (
        <SegmentedControl label="筛选站内通知" options={['全部', '未读']} value={view} onChange={setView} />
      )}
      {items.length > 0 && view === '未读' && !unread && (
        <div className="st-blank">
          <CheckCheck />
          <strong>消息已读完</strong>
          <Button className="btn sm" onClick={() => setView('全部')}>
            查看全部
          </Button>
        </div>
      )}
      {items.length === 0 && (
        <div className="st-blank">
          <Inbox />
          <strong>暂无通知</strong>
          <p>任务进入队列或状态变化时，会在这里提醒你。</p>
        </div>
      )}
      {items
        .filter((item) => view !== '未读' || !item.read)
        .map((item) => (
          <article className={'st-item st-inbox' + (item.read ? '' : ' fresh')} key={item.id}>
            <div>
              <strong>{item.title}</strong>
              <p>{item.body}</p>
              <time dateTime={item.createdAt}>{stamp(item.createdAt)}</time>
            </div>
            {!item.read && (
              <Button
                className="icon-btn"
                disabled={!!busy}
                aria-label={'标为已读 ' + item.title}
                title="标为已读"
                onClick={() => mark(item.id)}
              >
                <Check />
              </Button>
            )}
          </article>
        ))}
      <Button type="button" className="btn sm" onClick={() => open('profile')}>
        <Mail />
        管理邮件通知
      </Button>
    </Card>
  )
}
function Connections({ data, notify, refresh }) {
  const { run, busy, error } = useAction(notify)
  const p = data.printer || {}
  const active = data.catalog?.active
  const support = active?.support || 'h3c'
  const telemetry = support === 'h3c' && (!active?.model || !p.model || active.model === p.model)
  const hint =
    support === 'manual'
      ? '任务由机主在设备上执行并手动更新，本站不读取实时进度。'
      : support === 'display'
        ? '仅供查看设备资料，不能直接下发任务。'
        : !telemetry
          ? '当前机型与设备上报的型号不一致，请联系机主核对。'
          : p.updatedAt
            ? '最近上报 ' + stamp(p.updatedAt)
            : '等待打印机上报实时数据'
  const details = active?.volume?.length === 3 ? active.volume.join(' × ') + ' mm' : ''
  const nozzles = active?.nozzles?.length ? '喷嘴 ' + active.nozzles.join(' / ') + ' mm' : ''
  const statuses = {
    offline: '离线',
    idle: '空闲',
    printing: '打印中',
    paused: '暂停',
    error: '异常',
  }
  const items = [
    [
      Printer,
      active?.model || p.model || '打印机',
      telemetry && p.connected,
      support === 'manual'
        ? '手动交接'
        : support === 'display'
          ? '仅展示'
          : telemetry && p.connected
            ? statuses[p.state] || '在线'
            : '未连接',
      hint,
    ],
    [
      Layers,
      '耗材库存',
      data.connected,
      data.connected ? '已同步' : '未连接',
      data.updatedAt ? '库存更新于 ' + stamp(data.updatedAt) : '暂无同步记录',
    ],
    [
      Server,
      '邮件服务',
      data.emailEnabled,
      data.emailEnabled ? '已配置' : '未配置',
      data.emailEnabled ? '通过验证后，可在我的账号中开启进度邮件。' : '站内通知仍然可用。',
    ],
  ]
  return (
    <Card
      title="连接状态"
      description={[details, nozzles].filter(Boolean).join(' · ')}
      action={
        <Button className="btn sm" disabled={!!busy} onClick={() => run('refresh', refresh, '已刷新')}>
          <RefreshCw className={busy ? 'st-spin' : ''} />
          刷新
        </Button>
      }
    >
      <ErrorText>{error}</ErrorText>
      {items.map(([Icon, name, ok, state, hint]) => (
        <div className="st-item" key={name}>
          <div className="row">
            <Icon />
            <div>
              <strong>{name}</strong>
              <p>{hint}</p>
            </div>
          </div>
          <span className={'st-chip' + (ok ? ' live' : '')}>{state}</span>
        </div>
      ))}
    </Card>
  )
}
function Tools({ user, notify }) {
  const commands = [
    [
      '安装命令行工具',
      '在装有 Node.js 22.18 或更高版本的电脑上，进入下载包所在目录。',
      'npm install -g ./printroom.tgz',
    ],
    [
      '登录这台打印机',
      '仅通过 Google 登录的用户，请先在「我的账号」设置登录密码。按终端提示输入密码，密码不会回显。',
      'printroom login ' + user.username + ' --site ' + location.origin,
    ],
    [
      '检查连接',
      '先看设备状态和可用材料，确认连接到了目标站点。',
      'printroom status --json\nprintroom assets --json',
    ],
    [
      '安装 Agent 技能',
      '按你使用的客户端选择一行执行，再开启新对话。也可使用独立技能压缩包。',
      'printroom skill install codex\nprintroom skill install claude',
    ],
    [
      '接入 MCP（可选）',
      '已登录 CLI 后，先安装 MCP，再选择一条客户端命令。默认沿用 CLI 的站点。需要上传时，给 printroom-mcp 追加 --workspace 和专用模型目录的绝对路径。',
      'npm install -g ./printroom-mcp.tgz\ncodex mcp add printroom -- printroom-mcp\nclaude mcp add --transport stdio printroom -- printroom-mcp',
    ],
  ]
  return (
    <Card
      title="CLI 与技能"
      description="用自己的账号在电脑上查询余量、提交模型，或让 Codex 和 Claude Code 协助规划。"
    >
      <div className="st-actions">
        <a className="btn primary" download="printroom.tgz" href="/api/downloads/printroom.tgz">
          <Download />
          下载 CLI
        </a>
        <a className="btn" download="printroom-skill.zip" href="/api/downloads/printroom-skill.zip">
          <Download />
          下载技能
        </a>
        <a className="btn" download="printroom-mcp.tgz" href="/api/downloads/printroom-mcp.tgz">
          <Download />
          下载 MCP
        </a>
      </div>
      {commands.map(([title, desc, cmd], index) => (
        <div className="st-guide" key={title}>
          <strong>
            <span>{index + 1}</span>
            {title}
          </strong>
          <p>{desc}</p>
          {cmd.split('\n').map((line) => (
            <div key={line} className="st-code">
              <code>{line}</code>
              <CopyButton value={line} notify={notify} />
            </div>
          ))}
        </div>
      ))}
      <p>
        用 <code>printroom --help</code> 查看命令，用 <code>printroom logout</code>{' '}
        退出当前站点。仅在自己的设备上登录，不要向 Agent 提供密码或会话文件。
      </p>
    </Card>
  )
}
function Confirm({ item, close, api, update, notify }) {
  const ref = useRef(null)
  const { run, busy, error } = useAction(notify)
  const { kind, row } = item
  const reset = kind === 'reset'
  const revoke = kind === 'revoke'
  const logout = kind === 'logout'
  const title = logout
    ? '退出所有设备'
    : reset
      ? '重置成员密码'
      : revoke
        ? '撤销邀请码'
        : row.disabled
          ? '启用成员'
          : '禁用成员'
  const target = revoke ? row.label || '邀请码 #' + row.id : row.username
  const desc = logout
    ? '当前浏览器、其他设备和 CLI 均需重新登录。已提交的打印任务会保留。'
    : reset
      ? '成员的所有登录会话将失效。请通过私密渠道交付新密码，提醒对方登录后修改。'
      : revoke
        ? '撤销后该邀请码不能再使用，已注册的成员不受影响。'
        : row.disabled
          ? '这位成员将可以使用原账号重新登录。'
          : '这位成员将立即退出所有设备和 CLI，重新启用后才能登录。'
  useEffect(() => {
    const el = ref.current
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      className="st-confirm"
      aria-labelledby="st-confirm-title"
      aria-describedby="st-confirm-note"
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
    >
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          const form = new FormData(e.currentTarget)
          run(
            'submit',
            async () => {
              if (logout) return update()
              const result = revoke
                ? await post(api, 'admin/invites/' + row.id + '/revoke')
                : await post(
                    api,
                    'admin/users/' + row.id,
                    reset ? { resetPassword: newPassword(form) } : { disabled: !row.disabled },
                  )
              update(result.user || result.invite)
              close()
            },
            title + '成功',
          )
        }}
      >
        <div className="st-between">
          <h3 id="st-confirm-title">{title}</h3>
          <Button type="button" className="icon-btn" aria-label="关闭" disabled={!!busy} onClick={close}>
            <X />
          </Button>
        </div>
        <strong>{target}</strong>
        <p id="st-confirm-note">{desc}</p>
        {reset && (
          <>
            <Input nativeInput type="hidden" autoComplete="username" value={row.username} readOnly />
            <NewPassword />
          </>
        )}
        <ErrorText>{error}</ErrorText>
        <div className="st-actions">
          <Button type="button" className="btn" disabled={!!busy} onClick={close}>
            取消
          </Button>
          <Button
            type="submit"
            className={'btn ' + (!reset && row.disabled ? 'primary' : 'danger')}
            disabled={!!busy}
          >
            {busy ? '处理中…' : '确认' + title}
          </Button>
        </div>
      </form>
    </dialog>
  )
}
function CreateInvite({ api, notify, add, loading }) {
  const { busy, error, run } = useAction(notify)
  const [code, setCode] = useState('')
  const [unlimited, setUnlimited] = useState(false)
  return (
    <Card title="创建邀请码" description="每次成功注册占用一次名额。请只分享给你信任的人。">
      {code ? (
        <div className="stack">
          <p role="status">邀请码仅显示一次，离开本页后无法找回。请先复制保存。</p>
          <div className="st-code">
            <code>{code}</code>
            <CopyButton value={code} notify={notify} />
          </div>
          <div>
            <Button
              type="button"
              className="btn"
              onClick={() => {
                setCode('')
                setUnlimited(false)
              }}
            >
              <Check />
              已保存，收起邀请码
            </Button>
          </div>
        </div>
      ) : (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            const form = new FormData(e.currentTarget)
            run('add', async () => {
              const result = await post(api, 'admin/invites', {
                label: form.get('label').trim(),
                limit: unlimited ? null : Number(form.get('limit')),
              })
              add(result.invite)
              setCode(result.code)
            })
          }}
        >
          <div className="st-pair">
            <label className="field">
              备注
              <Input
                nativeInput
                name="label"
                autoComplete="off"
                maxLength={80}
                placeholder="给谁使用（可选）"
              />
            </label>
            <label className="field">
              可注册人数
              <Input
                nativeInput
                name="limit"
                type="number"
                defaultValue={1}
                disabled={unlimited}
                required
                min="1"
                max="9007199254740991"
                step="1"
              />
            </label>
          </div>
          {unlimited && <p role="status">撤销前，任何持有此码的人都能注册。建议仅在可信小组内分享。</p>}
          <div className="st-between">
            <Switch
              checked={unlimited}
              onChange={setUnlimited}
              label="不限次数"
              disabled={!!busy || loading}
            />
            <Button type="submit" className="btn primary" disabled={!!busy || loading}>
              <Plus />
              {busy ? '创建中…' : '创建邀请码'}
            </Button>
          </div>
          <ErrorText>{error}</ErrorText>
        </form>
      )}
    </Card>
  )
}
function inviteState(row) {
  return row.disabled ? '已撤销' : row.limit !== null && row.used >= row.limit ? '已用完' : '可使用'
}
function Admin({ tab, api, notify }) {
  const [state, selectState] = useState('全部')
  const invites = tab === 'invites'
  const [rows, setRows] = useState(null)
  const [pending, setPending] = useState(null)
  const [version, reload] = useState(0)
  const [loading, loadingNow] = useState(true)
  const [error, setError] = useState('')
  const [filter, search] = useState('')
  useEffect(() => {
    let active = true
    loadingNow(true)
    setError('')
    api('/api/admin/' + tab)
      .then((result) => {
        if (active) setRows(result[tab])
      })
      .catch((e) => {
        if (active) setError(e.message)
      })
      .finally(() => {
        if (active) loadingNow(false)
      })
    return () => {
      active = false
    }
  }, [api, tab, version])
  const filtered = (rows || [])
    .filter((r) => !invites || state === '全部' || inviteState(r) === state)
    .filter((r) =>
      [r.username, r.label, String(r.id)].some((s) => s?.toLowerCase().includes(filter.trim().toLowerCase())),
    )
  return (
    <>
      {invites && rows && (
        <CreateInvite
          api={api}
          notify={notify}
          loading={loading}
          add={(item) => {
            setRows((items) => [item, ...items])
            search('')
            selectState('全部')
          }}
        />
      )}
      <Card
        title={invites ? '邀请记录' : '成员管理'}
        description={rows ? rows.length + ' ' + (invites ? '条记录' : '名成员') : null}
        action={
          <Button className="btn sm" disabled={loading} onClick={() => reload((v) => v + 1)}>
            <RefreshCw className={loading ? 'st-spin' : ''} />
            刷新
          </Button>
        }
      >
        <ErrorText>{error}</ErrorText>
        {!rows && loading && (
          <div className="st-blank">
            <LoaderCircle className="st-spin" />
            载入中…
          </div>
        )}
        {invites && rows?.length > 0 && (
          <SegmentedControl
            label="筛选邀请记录"
            options={['全部', '可使用', '已用完', '已撤销']}
            value={state}
            onChange={selectState}
            className="st-invite-filter"
          />
        )}
        {rows?.length > 0 && (
          <Input
            nativeInput
            type="search"
            aria-label={invites ? '搜索邀请记录' : '搜索成员'}
            placeholder={invites ? '按备注或编号搜索' : '按用户名或编号搜索'}
            value={filter}
            onChange={(e) => search(e.target.value)}
          />
        )}
        {rows && !filtered.length && (
          <div className="st-blank">
            {filter || state !== '全部' ? (
              <>
                <span>没有匹配的记录</span>
                <Button
                  className="btn sm"
                  onClick={() => {
                    search('')
                    selectState('全部')
                  }}
                >
                  清除筛选
                </Button>
              </>
            ) : (
              '暂无记录'
            )}
          </div>
        )}
        {filtered.map((row) => {
          if (invites) {
            const exhausted = row.limit !== null && row.used >= row.limit
            const status = inviteState(row)
            return (
              <div key={row.id} className="st-item">
                <div>
                  <strong>{row.label || '邀请码 #' + row.id}</strong>
                  <p>
                    {row.used} 次注册 ·{' '}
                    {row.limit === null ? '不限次数' : '剩余 ' + Math.max(0, row.limit - row.used) + ' 次'}
                    {row.label ? ' · #' + row.id : ''}
                  </p>
                </div>
                <div className="st-actions">
                  <span className={status === '可使用' ? 'st-chip live' : 'st-chip'}>{status}</span>
                  {!row.disabled && !exhausted && (
                    <Button
                      className="btn sm"
                      type="button"
                      disabled={loading}
                      onClick={() => setPending({ kind: 'revoke', row })}
                    >
                      撤销
                    </Button>
                  )}
                </div>
              </div>
            )
          }
          return (
            <div key={row.id} className="st-item">
              <div>
                <strong>{row.username}</strong>
                <p>
                  #{row.id} · {row.role === 'admin' ? '管理员' : row.disabled ? '已禁用' : '成员'}
                </p>
              </div>
              {row.role === 'member' && (
                <div className="st-actions">
                  <Button
                    className="btn sm"
                    disabled={loading}
                    onClick={() => setPending({ kind: 'reset', row })}
                  >
                    重置密码
                  </Button>
                  <Button
                    className="btn sm"
                    disabled={loading}
                    onClick={() => setPending({ kind: 'access', row })}
                  >
                    {row.disabled ? '启用' : '禁用'}
                  </Button>
                </div>
              )}
            </div>
          )
        })}
      </Card>
      {pending && (
        <Confirm
          item={pending}
          close={() => setPending(null)}
          api={api}
          notify={notify}
          update={(record) => setRows((items) => items.map((r) => (r.id === record.id ? record : r)))}
        />
      )}
    </>
  )
}
export default function Settings(props) {
  const { user, data, initial } = props
  const admin = user.role === 'admin'
  const tabs = admin ? [...personal, ...management] : personal
  const target = initial?.settingsTab
  const [tab, open] = useState(() => (tabs.some(([id]) => id === target) ? target : 'profile'))
  useEffect(() => {
    if (target && tabs.some(([id]) => id === target)) open(target)
  }, [target, admin, initial?.settingsRevision])
  const nav = useRef(null)
  useEffect(() => {
    const element = nav.current
    const active = element?.querySelector('[aria-current="page"]')
    if (!active || element.scrollWidth <= element.clientWidth) return
    const container = element.getBoundingClientRect()
    const button = active.getBoundingClientRect()
    if (button.left < container.left || button.right > container.right) {
      element.scrollBy({
        left: button.left - container.left + (button.width - container.width) / 2,
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      })
    }
  }, [tab])
  const unread = data.notifications?.filter((n) => !n.read).length || 0
  return (
    <div className="st-settings">
      <div className="page-heading">
        <h1>设置</h1>
      </div>
      <div className="st-columns">
        <nav ref={nav} className="st-nav" aria-label="设置分区">
          {tabs.map(([id, title, Icon]) => (
            <Button
              key={id}
              type="button"
              aria-current={tab === id ? 'page' : undefined}
              onClick={() => open(id)}
            >
              <Icon />
              {title}
              {id === 'notifications' && unread > 0 && <span>{unread}</span>}
            </Button>
          ))}
        </nav>
        <div className="stack st-content" key={tab}>
          {tab === 'profile' && (
            <Profile {...props} key={JSON.stringify([user.id, user.email, user.notify])} />
          )}
          {tab === 'notifications' && <Notifications {...props} open={open} />}
          {tab === 'tools' && <Tools {...props} />}
          {tab === 'connections' && <Connections {...props} />}
          {admin && ['invites', 'users'].includes(tab) && <Admin {...props} tab={tab} />}
        </div>
      </div>
    </div>
  )
}
