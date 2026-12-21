import { memo, useEffect, useRef, useState } from 'react'
import { Button, Input, Separator, Spinner } from './ui/coss'
import { Meter as MeterPrimitive } from '@base-ui/react/meter'
import { defaultCatalog } from './catalog.mjs'
import {
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Eye,
  EyeOff,
  Moon,
  MessageCircle,
  LayoutGrid,
  Sun,
} from 'lucide-react'
import Printer3D from './Printer3D'
import './Auth.css'

// Google Inc. (2016). Google sign-in artwork from the Firebase UI brand assets.
// https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg
function GoogleMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 118 120" aria-hidden="true">
      <path
        d="M117.6,61.3636364 C117.6,57.1090909 117.218182,53.0181818 116.509091,49.0909091 L60,49.0909091 L60,72.3 L92.2909091,72.3 C90.9,79.8 86.6727273,86.1545455 80.3181818,90.4090909 L80.3181818,105.463636 L99.7090909,105.463636 C111.054545,95.0181818 117.6,79.6363636 117.6,61.3636364 L117.6,61.3636364 Z"
        fill="#4285F4"
      />
      <path
        d="M60,120 C76.2,120 89.7818182,114.627273 99.7090909,105.463636 L80.3181818,90.4090909 C74.9454545,94.0090909 68.0727273,96.1363636 60,96.1363636 C44.3727273,96.1363636 31.1454545,85.5818182 26.4272727,71.4 L6.38181818,71.4 L6.38181818,86.9454545 C16.2545455,106.554545 36.5454545,120 60,120 L60,120 Z"
        fill="#34A853"
      />
      <path
        d="M26.4272727,71.4 C25.2272727,67.8 24.5454545,63.9545455 24.5454545,60 C24.5454545,56.0454545 25.2272727,52.2 26.4272727,48.6 L26.4272727,33.0545455 L6.38181818,33.0545455 C2.31818182,41.1545455 0,50.3181818 0,60 C0,69.6818182 2.31818182,78.8454545 6.38181818,86.9454545 L26.4272727,71.4 L26.4272727,71.4 Z"
        fill="#FBBC05"
      />
      <path
        d="M60,23.8636364 C68.8090909,23.8636364 76.7181818,26.8909091 82.9363636,32.8363636 L100.145455,15.6272727 C89.7545455,5.94545455 76.1727273,0 60,0 C36.5454545,0 16.2545455,13.4454545 6.38181818,33.0545455 L26.4272727,48.6 C31.1454545,34.4181818 44.3727273,23.8636364 60,23.8636364 L60,23.8636364 Z"
        fill="#EA4335"
      />
    </svg>
  )
}
const googleMessages = {
  invite: '首次使用 Google 需凭邀请码注册。已有账号请用密码登录，再到设置中绑定 Google。',
  taken: '用户名已被占用，请更换用户名后重试。',
  linked: '此 Google 账号已关联其他账号，请使用原账号登录。',
  cancelled: '已取消 Google 授权，你可以重试或使用密码登录。',
  failed: 'Google 登录未完成，请重试或使用密码登录。',
  account: '该账号暂不可用，请联系管理员。',
  expired: '授权请求已过期，请重新登录。',
}

function strength(value) {
  if (!value) return null
  if (value.length < 12) return { score: 1, label: '至少还需 ' + (12 - value.length) + ' 个字符' }
  if (new Set(value).size < 6 || /^(?:123456|qwerty|password)/i.test(value))
    return { score: 1, label: '较弱，建议使用不重复的长口令' }
  return value.length < 16
    ? { score: 2, label: '中等，增加长度更好' }
    : { score: 3, label: '较强，避免与其他网站共用' }
}

// Adapted from coss ui registry/default/ui/meter.tsx (MIT, ui/LICENSE.coss).
function PasswordMeter({ meter }) {
  return (
    <MeterPrimitive.Root
      className="pr-auth-strength"
      data-score={meter.score}
      value={meter.score}
      max={3}
      aria-label="密码强度参考"
      aria-valuetext={meter.label}
    >
      <MeterPrimitive.Track data-slot="meter-track">
        <MeterPrimitive.Indicator data-slot="meter-indicator" />
      </MeterPrimitive.Track>
      <span role="status">{meter.label}</span>
    </MeterPrimitive.Root>
  )
}

// A product illustration, independent of account, inventory and telemetry.
const Exhibit = memo(function Exhibit({ catalog }) {
  const [selection, setSelection] = useState('')
  const profile = catalog.models.find((p) => p.id === selection) || catalog.active
  const total = catalog.models.length
  const multiple = total > 1
  const index = catalog.models.findIndex((p) => p.id === profile.id)
  function step(direction) {
    setSelection(catalog.models[(index + direction + total) % total].id)
  }

  const examplePrinter = { connected: false, model: profile.model, state: 'offline', slots: [] }
  const axes = profile.volume?.map((size, i) => 'XYZ'[i] + ' ' + size) || []
  return (
    <figure className="pr-auth-showcase" aria-label={profile.brand + ' ' + profile.model + ' 设备展示'}>
      <div className="pr-auth-mesh" aria-hidden="true" />
      <div className="pr-auth-streams" aria-hidden="true">
        {axes.map((axis, i) => (
          <span key={axis} style={{ '--i': i }}>
            {axis} · {axis} · {axis}
          </span>
        ))}
      </div>
      <div className="pr-auth-caption" aria-live="polite">
        <span>{profile.brand}</span>
        <strong className={profile.model.length > 5 ? 'pr-auth-wide' : ''}>
          {profile.model}
          <span>.</span>
          {multiple && <ChevronDown aria-hidden="true" />}
        </strong>
        {multiple && (
          <>
            <small>{profile.id === catalog.activeId ? '本机' : '仅展示'}</small>
            <select
              aria-label="选择展示机型"
              value={profile.id}
              onChange={(e) => setSelection(e.target.value)}
            >
              {catalog.models.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.brand} {p.model}
                  {p.id === catalog.activeId ? ' · 本机' : ' · 仅展示'}
                </option>
              ))}
            </select>
          </>
        )}
      </div>
      {multiple && (
        <div
          className="pr-auth-pager"
          role="group"
          aria-label="浏览机型"
          onKeyDown={(event) => {
            if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
              event.preventDefault()
              step(event.key === 'ArrowRight' ? 1 : -1)
            }
          }}
        >
          <Button type="button" aria-label="上一款机型" onClick={() => step(-1)}>
            <ChevronLeft />
          </Button>
          <span>
            {index + 1} / {total}
          </span>
          <Button type="button" aria-label="下一款机型" onClick={() => step(1)}>
            <ChevronRight />
          </Button>
        </div>
      )}
      <div className="pr-auth-device">
        <Printer3D key={profile.id} printer={examplePrinter} profile={profile} />
      </div>
      <figcaption>
        <span>打印尺寸</span>
        <span>{axes.length ? profile.volume.join(' × ') + ' mm' : '待确认'}</span>
      </figcaption>
    </figure>
  )
})

export default function Auth({ api, onLogin, toggleTheme, catalog, destination }) {
  const toChat = destination === 'chat'
  const [callback] = useState(() => new URLSearchParams(window.location.search).get('googleError'))
  const [registering, setRegistering] = useState(callback === 'invite' || callback === 'taken')
  const [google, setGoogle] = useState('loading')
  const [retry, setRetry] = useState(0)
  const [invalid, setInvalid] = useState('')
  const [meter, setMeter] = useState(null)
  const formNode = useRef(null)
  const lock = useRef(false)
  useEffect(() => {
    if (callback) {
      const url = new URL(window.location.href)
      url.searchParams.delete('googleError')
      window.history.replaceState(window.history.state, '', url.toString())
    }
    const restore = (event) => {
      if (event.persisted) {
        setBusy(false)
        lock.current = false
        setVisible(false)
      }
    }
    window.addEventListener('pageshow', restore)
    return () => window.removeEventListener('pageshow', restore)
  }, [callback])
  useEffect(() => {
    const controller = new AbortController()
    setGoogle('loading')
    api('/api/google/status', { signal: controller.signal })
      .then((status) => {
        if (!controller.signal.aborted) setGoogle(status.enabled ? 'on' : 'off')
      })
      .catch(() => {
        if (!controller.signal.aborted) setGoogle('error')
      })
    return () => controller.abort()
  }, [api, retry])
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(
    callback
      ? Object.hasOwn(googleMessages, callback)
        ? googleMessages[callback]
        : googleMessages.failed
      : '',
  )
  const [hasEmail, setHasEmail] = useState(false)
  const [caps, setCaps] = useState(false)
  const [forgot, setForgot] = useState(false)
  const [restored, setRestored] = useState({ username: '', remember: false })
  const changingMode = useRef(false)
  const errorNode = useRef(null)

  useEffect(() => {
    if (changingMode.current)
      formNode.current?.elements.namedItem(registering ? 'invite' : 'username')?.focus()
  }, [registering])
  useEffect(() => {
    if (error && !invalid) errorNode.current?.focus()
  }, [error, invalid])

  function switchMode() {
    const fields = formNode.current.elements
    setRestored({
      username: fields.namedItem('username').value,
      remember: fields.namedItem('remember').checked,
    })
    changingMode.current = true
    setInvalid('')
    setMeter(null)
    setError('')
    setForgot(false)
    setHasEmail(false)
    setCaps(false)
    setVisible(false)
    setRegistering(!registering)
  }

  function clearError() {
    setError('')
    setInvalid('')
  }
  function problem(name, message) {
    setInvalid(name)
    setError(message)
    formNode.current?.elements.namedItem(name)?.focus()
  }
  function field(name) {
    return {
      name,
      'aria-invalid': invalid === name || undefined,
      'aria-describedby': invalid === name ? 'pr-auth-error' : undefined,
    }
  }
  function fieldError(name) {
    return invalid === name && error ? (
      <small role="alert" className="pr-auth-inline-error" id="pr-auth-error">
        {error}
      </small>
    ) : null
  }
  async function submit(event, withGoogle = false) {
    event.preventDefault()
    if (lock.current || (withGoogle && google !== 'on')) return
    const form = new FormData(formNode.current)
    const body = { remember: form.has('remember') }
    if (registering) {
      body.invite = form.get('invite').trim()
      if (!body.invite) return problem('invite', '请先填写管理员提供的邀请码。')
    }
    const name = form.get('username').trim().normalize('NFKC')
    if (!withGoogle && !name) return problem('username', '请输入用户名。')
    if (registering && name && !/^[\p{Script=Han}a-zA-Z0-9._-]{2,32}$/u.test(name)) {
      return problem('username', '用户名限 2–32 位，可用中文、英文、数字和 . _ -')
    }
    if (withGoogle) {
      body.mode = registering ? 'register' : 'login'
      if (registering && name) body.username = name
    } else {
      body.username = name
      body.password = form.get('password')
      if (!body.password) return problem('password', '请输入密码。')
      if (registering) {
        if (body.password.length < 12 || !body.password.trim() || new Set(body.password).size === 1)
          return problem('password', '密码应至少有 12 个字符，请勿只用空格或重复同一个字符。')
        const email = form.get('email').trim()
        if (email) {
          if (
            !formNode.current.elements.namedItem('email').validity.valid ||
            !email.includes('.', email.lastIndexOf('@'))
          )
            return problem('email', '请检查邮箱地址，或留空后在设置中添加。')
          body.email = email
          body.notify = form.has('notify')
        }
      }
    }
    lock.current = true
    setVisible(false)
    setBusy(withGoogle ? 'google' : 'password')
    clearError()
    let redirect = false
    try {
      if (withGoogle) {
        const { url } = await api('/api/google/start', { method: 'POST', body })
        const destination = new URL(url)
        if (destination.origin !== 'https://accounts.google.com')
          throw Error('Google 登录地址不可用，请联系管理员。')
        window.location.assign(destination.href)
        redirect = true
      } else {
        const { user } = await api(registering ? '/api/register' : '/api/login', { method: 'POST', body })
        await onLogin(user)
      }
    } catch (err) {
      if (registering && /邀请码|用户名/.test(err.message)) {
        const fieldName = err.message.includes('邀请码') ? 'invite' : 'username'
        setInvalid(fieldName)
        requestAnimationFrame(() => formNode.current?.elements.namedItem(fieldName)?.focus())
      }
      setError(err.message || '暂时无法连接工作台，请稍后重试。')
    } finally {
      if (!redirect) {
        lock.current = false
        setBusy(false)
        setVisible(false)
      }
    }
  }

  function checkCaps(e) {
    setCaps(e.getModifierState('CapsLock'))
  }

  return (
    <main className={registering ? 'pr-auth pr-auth-join' : 'pr-auth'}>
      <header className="pr-auth-header">
        <span className="pr-auth-brand">
          <img alt="" src="/mark.svg" />
          Printroom
        </span>
        <a
          className="pr-auth-destination"
          href={toChat ? '#home' : '#chat'}
          aria-label={toChat ? '登录后打开工作台' : '登录后进入对话'}
        >
          {toChat ? <LayoutGrid aria-hidden="true" /> : <MessageCircle aria-hidden="true" />}
          {toChat ? '工作台' : '进入对话'}
        </a>
        {toggleTheme && (
          <Button className="pr-auth-theme" aria-label="切换深浅色" onClick={toggleTheme}>
            <Sun />
            <Moon />
          </Button>
        )}
      </header>
      <Exhibit catalog={catalog || defaultCatalog} />
      <div className="pr-auth-main">
        <section className="pr-auth-box" aria-labelledby="pr-auth-title">
          <form
            key={registering ? 'signup' : 'signin'}
            noValidate
            ref={formNode}
            onSubmit={submit}
            method="post"
            autoComplete="on"
            aria-busy={!!busy}
            onInput={(e) => {
              if (error && (!invalid || invalid === e.target.name)) clearError()
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setVisible(false)
                setForgot(false)
              }
            }}
          >
            <div className="pr-auth-heading">
              <h1 id="pr-auth-title" aria-live="polite">
                {registering
                  ? toChat
                    ? '注册后进入对话'
                    : '加入打印工作台'
                  : toChat
                    ? '登录后进入对话'
                    : '登录工作台'}
              </h1>
              <p>
                {registering
                  ? '使用管理员提供的邀请码创建账号。'
                  : toChat
                    ? '描述想法或上传模型，与助手一起调整打印方案。'
                    : '上传模型，选择耗材，跟进打印进度。'}
              </p>
            </div>
            <fieldset disabled={!!busy}>
              {registering && (
                <label className="pr-auth-field">
                  <span>邀请码</span>
                  <Input
                    nativeInput
                    {...field('invite')}
                    required
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    maxLength={128}
                    placeholder="粘贴邀请码"
                  />
                  {fieldError('invite')}
                </label>
              )}
              {google === 'on' && (
                <div className="pr-auth-social">
                  <Button
                    type="button"
                    className="pr-auth-google"
                    disabled={!!busy}
                    onClick={(event) => submit(event, true)}
                  >
                    {busy === 'google' ? <Spinner size={18} /> : <GoogleMark />}
                    {busy === 'google'
                      ? '正在前往 Google'
                      : registering
                        ? '使用 Google 注册'
                        : '使用 Google 登录'}
                  </Button>
                  <div className="pr-auth-or">
                    <Separator orientation="horizontal" />
                    <span>或</span>
                    <Separator orientation="horizontal" />
                  </div>
                </div>
              )}
              <label className="pr-auth-field">
                <span>用户名</span>
                <Input
                  nativeInput
                  required
                  defaultValue={restored.username}
                  {...field('username')}
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={32}
                  placeholder={registering ? '2–32 位中英文、数字或 . _ -' : '输入用户名'}
                />
                {fieldError('username')}
              </label>
              <div className="pr-auth-field">
                <div className="pr-auth-row">
                  <label htmlFor="pr-auth-password">密码</label>
                  {!registering && (
                    <Button
                      className="pr-auth-help"
                      type="button"
                      aria-controls="pr-auth-reset"
                      aria-expanded={forgot}
                      onClick={() => setForgot(!forgot)}
                    >
                      {forgot ? '收起说明' : '忘记密码？'}
                    </Button>
                  )}
                </div>
                <div className="pr-auth-password">
                  <Input
                    nativeInput
                    id="pr-auth-password"
                    {...field('password')}
                    required
                    type={visible ? 'text' : 'password'}
                    autoComplete={registering ? 'new-password' : 'current-password'}
                    placeholder={registering ? '12–128 个字符' : '输入密码'}
                    minLength={registering ? 12 : undefined}
                    maxLength={128}
                    spellCheck={false}
                    autoCapitalize="none"
                    autoCorrect="off"
                    onInput={registering ? (e) => setMeter(strength(e.currentTarget.value)) : undefined}
                    onKeyDown={checkCaps}
                    onKeyUp={checkCaps}
                    onBlur={() => setCaps(false)}
                  />
                  <Button
                    type="button"
                    aria-controls="pr-auth-password"
                    aria-label={visible ? '隐藏密码' : '显示密码'}
                    onClick={() => setVisible(!visible)}
                  >
                    {visible ? <EyeOff /> : <Eye />}
                  </Button>
                </div>
                {fieldError('password')}
                {registering && meter && !invalid && <PasswordMeter meter={meter} />}
                {caps && <small role="status">大写锁定已开启</small>}
                {!registering && (
                  <p id="pr-auth-reset" hidden={!forgot} role="status">
                    请联系管理员重置密码。登录后，前往「设置 → 我的账号」修改密码。
                    {google === 'on' && '已绑定 Google 的账号也可直接使用 Google 登录。'}
                  </p>
                )}
              </div>
              {registering && (
                <>
                  <label className="pr-auth-field">
                    <span>
                      邮箱 <small>选填</small>
                    </span>
                    <Input
                      nativeInput
                      {...field('email')}
                      type="email"
                      maxLength={254}
                      spellCheck={false}
                      autoComplete="email"
                      onChange={(e) => setHasEmail(!!e.currentTarget.value.trim())}
                      placeholder="name@example.com"
                    />
                    {fieldError('email')}
                    <small>可稍后添加。邮件提醒需站点开启发信并验证邮箱。</small>
                  </label>
                  {hasEmail && (
                    <label className="pr-auth-remember">
                      <input name="notify" type="checkbox" /> 验证后接收打印进度邮件
                    </label>
                  )}
                </>
              )}
              <label className="pr-auth-remember">
                <input name="remember" type="checkbox" defaultChecked={restored.remember} />
                在此设备上保持登录 30 天
              </label>
              {error && !invalid && (
                <p id="pr-auth-error" className="pr-auth-error" role="alert" ref={errorNode} tabIndex={-1}>
                  <CircleAlert />
                  {error}
                </p>
              )}
              <Button type="submit" className="pr-auth-submit" disabled={!!busy}>
                {busy === 'password' ? (
                  <>
                    <Spinner size={18} />
                    {registering ? '正在注册' : '正在登录'}
                  </>
                ) : (
                  <>
                    {registering ? '创建账号' : '登录'}
                    <ArrowRight />
                  </>
                )}
              </Button>
            </fieldset>
          </form>
          <div className="pr-auth-switch">
            {registering ? '已有账号？' : '还没有账号？'}
            <Button type="button" onClick={switchMode} disabled={!!busy}>
              {registering ? '返回登录' : '使用邀请码注册'}
            </Button>
          </div>
          {google !== 'on' && (
            <div className="pr-auth-provider" role="status">
              {google === 'loading' ? (
                '正在检查登录方式…'
              ) : google === 'off' ? (
                '此工作台尚未启用 Google 登录。'
              ) : (
                <>
                  未能检查 Google 登录状态。
                  <Button type="button" onClick={() => setRetry((n) => n + 1)}>
                    重试
                  </Button>
                </>
              )}
            </div>
          )}
        </section>
      </div>
    </main>
  )
}
