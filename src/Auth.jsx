import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
// MIT sources in src/upstream and src/ui/LICENSE.*
// Split layout and fields: shadcn/login-02 and Primer FormControl (see upstream/login).
// coss p-input-9; Beautiful UI CredentialSetup; Arc PasswordStrength; affectUI IconButton.
import { Button } from './upstream/coss/ui/button'
import { Alert, AlertDescription } from './upstream/coss/ui/alert'
// shadcn/login-03 card slots, rendered by coss (MIT). Keep login-02's split layout.
import {
  Card,
  CardFrame,
  CardFrameFooter,
  CardHeader,
  CardTitle,
  CardDescription,
  CardPanel,
} from './upstream/coss/ui/card'
import { Checkbox } from './upstream/coss/ui/checkbox'
import { Field, FieldLabel, FieldDescription } from './upstream/coss/ui/field'
import { Form } from './upstream/coss/ui/form'
import { Input } from './upstream/coss/ui/input'
import { InputGroup, InputGroupAddon, InputGroupInput } from './upstream/coss/ui/input-group'
import { Label } from './upstream/coss/ui/label'
import {
  Select,
  SelectGroup,
  SelectGroupLabel,
  SelectTrigger,
  SelectPopup,
  SelectItem,
  SelectValue,
} from './upstream/coss/ui/select'
import { Separator } from './upstream/coss/ui/separator'
import { SegmentedControl } from './ui/SegmentedControl'
import { Spinner } from './upstream/coss/ui/spinner'
import { Tooltip, TooltipPopup, TooltipTrigger } from './upstream/coss/ui/tooltip'
import { Button as CredentialButton } from './upstream/beautiful/raw/components/atoms/Button'
import { Shimmer } from './upstream/beautiful/raw/components/atoms/Shimmer'
import { IconButton } from './upstream/affect/icon-button'
import { PasswordStrength } from './upstream/arc/password-strength'
import { defaultCatalog } from './catalog.mjs'
import {
  ArrowLeft,
  ArrowRight,
  Boxes,
  Link2,
  FolderOpen,
  ListOrdered,
  Palette,
  ChartColumn,
  Settings,
  BookOpen,
  Upload,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Eye,
  EyeOff,
  UserRound,
  LockKeyhole,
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
// Arc UI SignIn, 8302b52, registry/blocks/sign-in/sign-in.tsx (MIT, LICENSE.arc).
// Preserve the local part exactly and require an explicit click for every correction.
const domainFixes = {
  'gmial.com': 'gmail.com',
  'gamil.com': 'gmail.com',
  'gmai.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'hotmial.com': 'hotmail.com',
  'outlok.com': 'outlook.com',
  'iclod.com': 'icloud.com',
  'icoud.com': 'icloud.com',
  'yaho.com': 'yahoo.com',
  'qq.con': 'qq.com',
  '163.con': '163.com',
  '126.con': '126.com',
}
function suggestionFor(value) {
  const [local, domain, extra] = value.trim().split('@')
  const key = domain?.toLowerCase()
  return local && key && extra === undefined && Object.hasOwn(domainFixes, key)
    ? local + '@' + domainFixes[key]
    : ''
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

// CredentialSetup's folding region. Keep the original inert boundary and easing.
// This site only checks user input through its own auth API. No demo credentials or timers.
const EASE = 'cubic-bezier(0.23,1,0.32,1)'
function Fold({ open, ms = 260, children }) {
  return (
    <div
      inert={!open}
      className="pr-auth-fold grid"
      style={{
        gridTemplateRows: open ? '1fr' : '0fr',
        opacity: open ? 1 : 0,
        transition:
          'grid-template-rows ' + ms + 'ms ' + EASE + ', opacity ' + (open ? ms : 120) + 'ms ease-out',
      }}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  )
}
const countCharacters = (value) => value.length
const passwordRules = [
  {
    id: 'length',
    label: '至少 12 个字符',
    test: (v) => v.length >= 12,
    remaining: (v) => Math.max(0, 12 - v.length),
  },
  { id: 'distinct', label: '至少两种字符', test: (v) => !!v.trim() && new Set(v).size >= 2 },
  { id: 'long', label: '建议 16 位以上', test: (v) => v.length >= 16 && new Set(v).size >= 6 },
  {
    id: 'variety',
    label: '建议混合字母、数字等',
    test: (v) =>
      new Set(v).size >= 6 && [/\p{L}/u, /\p{N}/u, /[^\p{N}\p{L}\s]/u].filter((re) => re.test(v)).length >= 2,
  },
]
const messages = {
  levels: { tooShort: '过短', weak: '较弱', fair: '一般', good: '良好', strong: '较强' },
  showPassword: '显示密码',
  meterLabel: '密码强度参考',
  noPassword: '未输入密码',
  rulesLabel: '密码要求和建议',
  ruleMet: '，已满足',
  ruleNotMet: '，未满足',
  remainingPrefix: '还差',
  remainingSuffix: '位',
  summary: ({ label, met, total }) => '密码强度' + label + '，满足 ' + met + ' / ' + total + ' 项',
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
        <span title={profile.brand}>{profile.brand}</span>
        {multiple ? (
          <Select
            items={catalog.models.map((p) => ({ value: p.id, label: p.brand + ' ' + p.model }))}
            value={profile.id}
            onValueChange={(id) => {
              if (id) setSelection(id)
            }}
          >
            <SelectTrigger className="pr-auth-model" aria-label={'选择展示机型，当前为 ' + profile.model}>
              <SelectValue>
                <strong title={profile.model} className={profile.model.length > 5 ? 'pr-auth-wide' : ''}>
                  {profile.model}
                  <span>.</span>
                </strong>
              </SelectValue>
            </SelectTrigger>
            <SelectPopup className="pr-auth-models" alignItemWithTrigger={false} sideOffset={8}>
              {catalog.models.map((p) => (
                <SelectItem key={p.id} value={p.id} label={p.brand + ' ' + p.model}>
                  {p.brand} {p.model}
                  <span className="pr-auth-model-flag">{p.id === catalog.activeId ? '本机' : '仅展示'}</span>
                </SelectItem>
              ))}
            </SelectPopup>
            <small>{profile.id === catalog.activeId ? '本机' : '仅展示'}</small>
          </Select>
        ) : (
          <strong title={profile.model} className={profile.model.length > 5 ? 'pr-auth-wide' : ''}>
            {profile.model}
            <span>.</span>
          </strong>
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
          <IconButton label="上一款机型" icon={<ChevronLeft />} onClick={() => step(-1)} />
          <span>
            {index + 1} / {total}
          </span>
          <IconButton label="下一款机型" icon={<ChevronRight />} onClick={() => step(1)} />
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

// Lobe UI src/Input/pressEnter.ts
const isPressEnter = (event) =>
  event.key === 'Enter' && !event.nativeEvent.isComposing && event.keyCode !== 229

function SignInInput({ prefix: Prefix, suffix, ...props }) {
  return (
    <InputGroup
      role="presentation"
      className={suffix ? 'pr-auth-login-input pr-auth-password' : 'pr-auth-login-input'}
    >
      <InputGroupAddon align="inline-start" aria-hidden="true">
        <Prefix size={17} strokeWidth={1.8} />
      </InputGroupAddon>
      <InputGroupInput nativeInput {...props} />
      {suffix && <InputGroupAddon align="inline-end">{suffix}</InputGroupAddon>}
    </InputGroup>
  )
}

// Lobe UI src/Input/InputPassword.tsx
function InputPassword({ visible, setVisible, ...props }) {
  const toggleLabel = visible ? '隐藏密码' : '显示密码'
  return (
    <SignInInput
      {...props}
      prefix={LockKeyhole}
      type={visible ? 'text' : 'password'}
      suffix={
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                aria-label={toggleLabel}
                aria-controls={props.id}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setVisible((v) => !v)}
                size="icon-xs"
                variant="ghost"
              />
            }
          >
            {visible ? <EyeOff size={16} /> : <Eye size={16} />}
          </TooltipTrigger>
          <TooltipPopup>{toggleLabel}</TooltipPopup>
        </Tooltip>
      }
    />
  )
}

// Primer's FormControl, simplified to explicit slots for the coss native input and password group.
// A single control owns the label, validation and optional caption IDs across both flows.
function FormControl({ name, label, action, validation, caption, hint, children, after }) {
  const id = 'pr-auth-' + name
  const validationMessageId = validation ? id + '-validationMessage' : undefined
  const captionId = caption ? id + '-caption' : undefined
  const labelId = id + '-label'
  const hintId = hint ? id + '-hint' : undefined
  const describedBy = [validationMessageId, captionId, hintId].filter(Boolean).join(' ') || undefined
  return (
    <Field data-component="FormControl" data-has-label="" className="pr-auth-field" invalid={!!validation}>
      <div className="pr-auth-row flex items-center">
        <FieldLabel htmlFor={id} id={labelId}>
          {label}
        </FieldLabel>
        {hint && (
          <small className="pr-auth-rule" id={hintId}>
            {hint}
          </small>
        )}
        {action}
      </div>
      {children({
        name,
        id,
        'aria-labelledby': labelId,
        'aria-describedby': describedBy,
        'aria-invalid': validation ? true : undefined,
      })}
      {validation && (
        <small
          role="alert"
          className="pr-auth-inline-error"
          data-component="FormControl.Validation"
          id={validationMessageId}
        >
          <CircleAlert size={14} aria-hidden="true" />
          {validation}
        </small>
      )}
      {caption && (
        <FieldDescription data-component="FormControl.Caption" id={captionId}>
          {caption}
        </FieldDescription>
      )}
      {after}
    </Field>
  )
}

// Lobe UI src/internal/MobileSheet/useKeyboardArea.ts
// The login form scrolls in the document. Only collapse the preview when the
// visual viewport loses keyboard-sized space, never on pinch zoom or focus alone.
function useKeyboardArea(formNode, invalid, registering) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const update = () => {
      const hidden = document.documentElement.clientHeight - viewport.height
      setOpen(viewport.scale <= 1 && hidden >= 120)
    }
    update()
    viewport.addEventListener('resize', update)
    return () => viewport.removeEventListener('resize', update)
  }, [])
  useEffect(() => {
    if (!open) return
    const form = formNode.current
    let frame
    const reveal = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const active = document.activeElement
        if (!form?.contains(active) || !active.matches('input:not([type="checkbox"])')) return
        const viewport = window.visualViewport
        const field = active.closest('.pr-auth-field, .pr-auth-create-password') || active
        const bounds = field.getBoundingClientRect()
        if (
          bounds.top < viewport.offsetTop + 10 ||
          bounds.bottom > viewport.offsetTop + viewport.height - 10
        ) {
          const target = bounds.height < viewport.height - 24 ? field : active
          target.scrollIntoView({ block: 'center', behavior: 'instant' })
        }
      })
    }
    reveal()
    form?.addEventListener('focusin', reveal)
    window.visualViewport.addEventListener('resize', reveal)
    return () => {
      cancelAnimationFrame(frame)
      form?.removeEventListener('focusin', reveal)
      window.visualViewport.removeEventListener('resize', reveal)
    }
  }, [formNode, open, invalid, registering])
  return open
}

const entryPoints = [
  { value: 'home', label: '工作台', icon: LayoutGrid, purpose: '上传模型，选择耗材，跟进打印进度。' },
  { value: 'chat', label: '对话', icon: MessageCircle, purpose: '向打印助手描述想法，或上传模型继续调整。' },
  {
    value: 'workshop',
    label: '创意工坊',
    icon: Boxes,
    purpose: '挑选工坊模型，预览后再设置打印参数。',
  },
  { value: 'models', label: '模型库', icon: FolderOpen, purpose: '查看保存的模型，继续上一次修改。' },
  { value: 'submit', label: '新建任务', icon: Upload, purpose: '上传模型或选择已有文件，设置打印参数。' },
  { value: 'queue', label: '打印队列', icon: ListOrdered, purpose: '查看排队顺序、预计等待时间和取件进度。' },
  { value: 'materials', label: '耗材库', icon: Palette, purpose: '查看可选材料、库存和设备料槽。' },
  { value: 'metrics', label: '打印统计', icon: ChartColumn, purpose: '核对打印耗时、耗材用量和费用。' },
  { value: 'guide', label: '使用指南', icon: BookOpen, purpose: '了解如何上传模型和提交打印任务。' },
  { value: 'settings', label: '设置', icon: Settings, purpose: '管理账号、通知和登录方式。' },
]

// Contextual only: do not offer a share destination without a link, or copy its key into form state.
const sharedEntry = {
  value: 'shared',
  label: '对话分享',
  icon: Link2,
  purpose: '仅限持有链接的本站成员查看分享的对话文字。',
}

// As in the coss model picker, keep the selected route visible while the form stays mounted.
function EntryPicker({ current, disabled }) {
  const Icon = current.icon
  const choices = entryPoints.includes(current) ? entryPoints : [current, ...entryPoints]
  return (
    <Select
      items={choices}
      value={current.value}
      disabled={disabled}
      onValueChange={(value) => {
        if (value !== current.value && entryPoints.some((item) => item.value === value))
          window.location.hash = value
      }}
    >
      <SelectTrigger className="pr-auth-destination" aria-label={'登录后进入' + current.label}>
        <span className="pr-auth-entry-label" aria-hidden="true">
          登录后进入
        </span>
        <Icon aria-hidden="true" />
        <SelectValue />
      </SelectTrigger>
      <SelectPopup align="start" alignItemWithTrigger={false} sideOffset={8} className="pr-auth-entries">
        <SelectGroup>
          <SelectGroupLabel>登录后进入</SelectGroupLabel>
          {choices.map(({ value, label, icon: EntryIcon }) => (
            <SelectItem key={value} value={value} label={label}>
              <span className="flex items-center gap-2">
                <EntryIcon aria-hidden="true" />
                {label}
              </span>
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectPopup>
    </Select>
  )
}

export default function Auth({ api, onLogin, toggleTheme, catalog, destination = 'home', destinationLabel }) {
  const entry =
    destination === 'shared'
      ? sharedEntry
      : entryPoints.find((item) => item.value === destination) || {
          value: destination,
          label: destinationLabel || '原页面',
          icon: ArrowRight,
          purpose: '登录后继续前往' + (destinationLabel || '原页面') + '。',
        }
  const [callback] = useState(() => new URLSearchParams(window.location.search).get('googleError'))
  const [registering, setRegistering] = useState(callback === 'invite' || callback === 'taken')
  const [google, setGoogle] = useState('loading')
  const [retry, setRetry] = useState(0)
  const [invalid, setInvalid] = useState('')

  const formNode = useRef(null)
  const keyboardOpen = useKeyboardArea(formNode, invalid, registering)
  const retryField = useRef(null)
  const titleNode = useRef(null)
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
  const [email, setEmail] = useState('')
  const [notify, setNotify] = useState(false)
  const [googleJoin, setGoogleJoin] = useState(registering)
  const googleOnly = registering && google === 'on' && googleJoin
  const suggestion = suggestionFor(email)
  const [caps, setCaps] = useState(false)
  const [forgot, setForgot] = useState(false)
  const [restored, setRestored] = useState({ username: '', remember: false })
  const changingMode = useRef(false)
  const errorNode = useRef(null)
  useEffect(() => {
    function conceal() {
      if (document.hidden) {
        setVisible(false)
        setCaps(false)
      }
    }
    document.addEventListener('visibilitychange', conceal)
    return () => document.removeEventListener('visibilitychange', conceal)
  }, [])

  useEffect(() => {
    if (!changingMode.current) return
    changingMode.current = false
    if (window.matchMedia('(pointer: coarse), (max-width: 820px)').matches) {
      titleNode.current?.focus({ preventScroll: true })
      titleNode.current?.scrollIntoView({ block: 'nearest' })
    } else {
      formNode.current?.elements.namedItem(registering ? 'invite' : 'username')?.focus()
    }
  }, [registering])
  useEffect(() => {
    if (error && !invalid) errorNode.current?.focus()
  }, [error, invalid])
  // A response can arrive before the next frame. Wait for React to re-enable
  // the fieldset and mount the error description before returning focus.
  useLayoutEffect(() => {
    if (busy || !invalid || retryField.current !== invalid) return
    retryField.current = null
    const field = formNode.current?.elements.namedItem(invalid)
    field?.focus()
    field?.select()
  }, [busy, invalid])

  function switchMode() {
    const fields = formNode.current.elements
    setRestored({
      username: fields.namedItem('username').value,
      remember: new FormData(formNode.current).has('remember'),
    })
    changingMode.current = true
    clearError()
    setEmail('')
    setNotify(false)
    setForgot(false)
    setGoogleJoin(false)
    setCaps(false)
    setVisible(false)
    setRegistering(!registering)
  }

  function switchMethod(method) {
    if (lock.current || googleOnly === (method === 'Google')) return
    clearError()
    setVisible(false)
    setCaps(false)
    setGoogleJoin(method === 'Google')
  }

  function clearError() {
    retryField.current = null
    setError('')
    setInvalid('')
  }
  function problem(name, message) {
    setInvalid(name)
    setError(message)
    formNode.current?.elements.namedItem(name)?.focus()
  }
  function validation(name) {
    return invalid === name ? error : null
  }
  function nextInput(event) {
    if (!isPressEnter(event)) return
    const { name, form, value } = event.currentTarget
    if (!value.trim() && !(googleOnly && name === 'username')) {
      event.preventDefault()
      return problem(name, name === 'invite' ? '请填写邀请码。' : '请输入用户名。')
    }
    if (googleOnly && name === 'username') return
    const next = name === 'invite' ? 'username' : 'password'
    if (name === 'invite' || !form?.elements.namedItem(next)?.value) {
      event.preventDefault()
      form?.elements.namedItem(next)?.focus()
    }
  }
  async function submit(event, withGoogle = false) {
    event.preventDefault()
    if (lock.current || (withGoogle && google !== 'on')) return
    setVisible(false)
    const form = new FormData(formNode.current)
    const body = { remember: form.has('remember') }
    if (registering) {
      body.invite = form.get('invite').trim()
      if (!body.invite) return problem('invite', '请先填写管理员提供的邀请码。')
    }
    const name = form.get('username').trim().normalize('NFKC')
    if (!withGoogle && !name) return problem('username', '请输入用户名。')
    if ((!withGoogle || registering) && name && !/^[\p{Script=Han}a-zA-Z0-9._-]{2,32}$/u.test(name)) {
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
      const message = err.message || '暂时无法连接工作台，请稍后重试。'
      let fieldName
      if (!withGoogle && !registering && err.status === 401) fieldName = 'password'
      else if (registering && message.includes('邀请码')) fieldName = 'invite'
      else if (registering && !withGoogle && message.includes('邮箱')) fieldName = 'email'
      else if ((!withGoogle || registering) && message.includes('用户名')) fieldName = 'username'
      if (fieldName) {
        retryField.current = fieldName
        setInvalid(fieldName)
      }
      setError(message)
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

  const UsernameInput = registering ? Input : SignInInput
  const googleButton = (
    <Button
      variant="outline"
      type={googleOnly ? 'submit' : 'button'}
      className="pr-auth-google"
      aria-describedby={destination === 'shared' ? 'pr-auth-shared-help' : undefined}
      disabled={!!busy}
      onClick={googleOnly ? undefined : (event) => submit(event, true)}
    >
      {busy === 'google' ? <Spinner size={18} /> : <GoogleMark />}
      {busy === 'google' ? '正在前往 Google' : registering ? '使用 Google 注册' : '使用 Google 登录'}
    </Button>
  )
  return (
    <main
      data-keyboard={keyboardOpen || undefined}
      className={'pr-auth grid min-h-svh lg:grid-cols-2' + (registering ? ' pr-auth-join' : '')}
    >
      <div className="pr-auth-column flex flex-col gap-4 p-6 md:p-10">
        <header className="pr-auth-header flex items-center gap-2 md:justify-start">
          <EntryPicker current={entry} disabled={!!busy} />
          {toggleTheme && (
            <IconButton
              className="pr-auth-theme"
              label="切换深浅色"
              onClick={toggleTheme}
              icon={
                <>
                  <Sun />
                  <Moon />
                </>
              }
            />
          )}
        </header>
        <div className="pr-auth-main flex flex-1 items-center justify-center">
          <CardFrame className="pr-auth-box bui-theme" render={<section aria-labelledby="pr-auth-title" />}>
            <Card>
              <CardHeader className="pr-auth-heading">
                <img className="pr-auth-brand" alt="" width="42" height="42" src="/mark.svg" />
                <CardTitle
                  render={<h1 id="pr-auth-title" ref={titleNode} tabIndex={-1} aria-live="polite" />}
                >
                  {registering ? '加入 Printroom' : '登录 Printroom'}
                </CardTitle>
                <CardDescription render={<p id="pr-auth-purpose" aria-live="polite" />}>
                  {registering
                    ? google === 'on'
                      ? '两种注册方式都需要管理员提供的邀请码。'
                      : '输入管理员提供的邀请码，创建共享打印账号。'
                    : entry.purpose}
                </CardDescription>
              </CardHeader>
              <CardPanel>
                <Form
                  className="flex flex-col gap-6"
                  key={registering ? 'signup' : 'signin'}
                  ref={formNode}
                  aria-labelledby="pr-auth-title"
                  aria-describedby="pr-auth-purpose"
                  onSubmit={(event) => submit(event, googleOnly)}
                  method="post"
                  autoComplete="on"
                  aria-busy={!!busy}
                  onInput={(e) => {
                    if (
                      error &&
                      (!invalid ||
                        invalid === e.target.name ||
                        (invalid === 'password' && !registering && e.target.name === 'username'))
                    )
                      clearError()
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                      setVisible(false)
                      setForgot(false)
                    }
                  }}
                >
                  <fieldset disabled={!!busy}>
                    {registering && google === 'on' && (
                      <SegmentedControl
                        options={['账号密码', 'Google']}
                        label="注册方式"
                        className="pr-auth-method"
                        disabled={!!busy}
                        value={googleOnly ? 'Google' : '账号密码'}
                        onChange={switchMethod}
                      />
                    )}
                    {registering && (
                      <FormControl name="invite" label="邀请码" validation={validation('invite')}>
                        {(control) => (
                          <Input
                            nativeInput
                            {...control}
                            required
                            autoComplete="off"
                            autoCapitalize="none"
                            autoCorrect="off"
                            spellCheck={false}
                            maxLength={128}
                            placeholder="粘贴邀请码"
                            enterKeyHint="next"
                            onKeyDown={nextInput}
                          />
                        )}
                      </FormControl>
                    )}
                    <FormControl
                      name="username"
                      label={
                        googleOnly ? (
                          <>
                            用户名 <small>选填</small>
                          </>
                        ) : (
                          '用户名'
                        )
                      }
                      validation={validation('username')}
                      hint={registering ? '2–32 位中英文、数字或 . _ -' : undefined}
                      caption={
                        googleOnly ? '留空会自动生成用户名。通知邮箱使用 Google 验证的邮箱。' : undefined
                      }
                    >
                      {(control) => (
                        <UsernameInput
                          {...(registering ? { nativeInput: true } : { prefix: UserRound })}
                          required={!googleOnly}
                          {...control}
                          defaultValue={restored.username}
                          autoComplete="username"
                          autoCapitalize="none"
                          autoCorrect="off"
                          spellCheck={false}
                          maxLength={32}
                          placeholder={googleOnly ? '自动生成' : registering ? '设置用户名' : '输入用户名'}
                          enterKeyHint={googleOnly ? 'go' : 'next'}
                          onKeyDown={nextInput}
                        />
                      )}
                    </FormControl>
                    {googleOnly ? null : registering ? (
                      <div className="pr-auth-create-password">
                        <PasswordStrength
                          name="password"
                          label="密码"
                          id="pr-auth-password"
                          autoComplete="new-password"
                          placeholder="设置密码"
                          aria-describedby="pr-auth-password-hint"
                          required
                          minLength={12}
                          maxLength={128}
                          shortLength={12}
                          countCharacters={countCharacters}
                          rules={passwordRules}
                          messages={messages}
                          revealed={visible}
                          onRevealedChange={setVisible}
                          error={invalid === 'password' ? error : undefined}
                          onKeyDown={checkCaps}
                          onKeyUp={checkCaps}
                          onBlur={() => setCaps(false)}
                        />
                        <small className="pr-auth-rule" id="pr-auth-password-hint">
                          12–128 个字符，不能全部相同
                        </small>
                        {caps && <small role="status">大写锁定已开启</small>}
                      </div>
                    ) : (
                      <FormControl
                        name="password"
                        label="密码"
                        validation={validation('password')}
                        action={
                          <Button
                            variant="link"
                            className="pr-auth-help ml-auto text-sm underline-offset-4 hover:underline"
                            type="button"
                            aria-controls="pr-auth-reset"
                            aria-expanded={forgot}
                            onClick={() => setForgot(!forgot)}
                          >
                            {forgot ? '收起说明' : '忘记密码？'}
                          </Button>
                        }
                        after={
                          <>
                            {caps && <small role="status">大写锁定已开启</small>}
                            <div id="pr-auth-reset">
                              <Fold open={forgot}>
                                <FieldDescription role="status">
                                  <strong>请联系管理员重置密码</strong>
                                  <span>登录后，在「设置 → 我的账号」中修改密码。</span>
                                  {google === 'on' && (
                                    <span>已绑定 Google 的账号也可直接使用 Google 登录。</span>
                                  )}
                                  {google === 'off' && <span>本站暂未启用 Google 登录。</span>}
                                </FieldDescription>
                              </Fold>
                            </div>
                          </>
                        }
                      >
                        {(control) => (
                          <InputPassword
                            visible={visible}
                            setVisible={setVisible}
                            {...control}
                            enterKeyHint="go"
                            required
                            autoComplete="current-password"
                            placeholder="输入密码"
                            maxLength={128}
                            spellCheck={false}
                            autoCapitalize="none"
                            autoCorrect="off"
                            onKeyDown={checkCaps}
                            onKeyUp={checkCaps}
                            onBlur={() => setCaps(false)}
                          />
                        )}
                      </FormControl>
                    )}
                    {registering && !googleOnly && (
                      <>
                        <FormControl
                          name="email"
                          label={
                            <>
                              邮箱 <small>选填</small>
                            </>
                          }
                          validation={validation('email')}
                          caption="可稍后添加。邮件提醒需站点启用发信并验证邮箱。"
                          after={
                            suggestion && (
                              <div className="pr-auth-suggestion" role="status">
                                <Button
                                  type="button"
                                  variant="link"
                                  onClick={() => {
                                    setEmail(suggestion)
                                    if (invalid === 'email') clearError()
                                    formNode.current?.elements.namedItem('email')?.focus()
                                  }}
                                >
                                  改用 {suggestion}？
                                </Button>
                              </div>
                            )
                          }
                        >
                          {(control) => (
                            <Input
                              nativeInput
                              {...control}
                              type="email"
                              inputMode="email"
                              enterKeyHint="go"
                              maxLength={254}
                              spellCheck={false}
                              autoComplete="email"
                              autoCapitalize="none"
                              autoCorrect="off"
                              value={email}
                              onChange={(e) => {
                                setEmail(e.currentTarget.value)
                                if (!e.currentTarget.value.trim()) setNotify(false)
                              }}
                              placeholder="name@example.com"
                            />
                          )}
                        </FormControl>
                        {!!email.trim() && (
                          <Label
                            className="pr-auth-remember"
                            data-component="FormControl"
                            data-layout="horizontal"
                          >
                            <Checkbox
                              name="notify"
                              checked={notify}
                              onCheckedChange={setNotify}
                              disabled={!!busy}
                            />{' '}
                            站点启用发信、邮箱验证后接收进度邮件
                          </Label>
                        )}
                      </>
                    )}
                    <Label className="pr-auth-remember" data-component="FormControl" data-layout="horizontal">
                      <Checkbox name="remember" disabled={!!busy} defaultChecked={restored.remember} />
                      在此设备上保持登录 30 天
                    </Label>
                    {error && !invalid && (
                      <Alert
                        id="pr-auth-error"
                        variant="error"
                        role="alert"
                        className="pr-auth-error"
                        ref={errorNode}
                        tabIndex={-1}
                      >
                        <CircleAlert />
                        <AlertDescription>{error}</AlertDescription>
                      </Alert>
                    )}
                    {googleOnly ? (
                      googleButton
                    ) : (
                      <CredentialButton
                        variant="primary"
                        type="submit"
                        className="pr-auth-submit w-full"
                        disabled={!!busy}
                      >
                        {busy === 'password' ? (
                          <>
                            <Spinner size={18} />
                            <Shimmer>{registering ? '正在注册' : '正在登录'}</Shimmer>
                          </>
                        ) : (
                          <>
                            {registering
                              ? '创建账号'
                              : entry.value === 'home'
                                ? '登录'
                                : '登录并进入' + entry.label}
                            <ArrowRight />
                          </>
                        )}
                      </CredentialButton>
                    )}
                    {!registering && google === 'on' && (
                      <div className="pr-auth-social">
                        <div className="pr-auth-or">
                          <Separator />
                          <span>或</span>
                          <Separator />
                        </div>
                        {googleButton}
                      </div>
                    )}
                  </fieldset>
                </Form>
                {destination === 'shared' && google === 'on' && (!registering || googleOnly) && (
                  <p id="pr-auth-shared-help" className="pr-auth-shared-help">
                    用 Google 登录后，请重新打开原分享链接。
                  </p>
                )}
              </CardPanel>
            </Card>
            <CardFrameFooter className="pr-auth-footer" render={<footer />}>
              <div className="pr-auth-switch text-center">
                {!registering && '还没有账号？'}
                <Button variant="link" type="button" onClick={switchMode} disabled={!!busy}>
                  {registering ? (
                    <>
                      <ArrowLeft />
                      返回登录
                    </>
                  ) : (
                    '使用邀请码注册'
                  )}
                </Button>
              </div>
              {google === 'error' && (
                <div className="pr-auth-provider" role="status">
                  未能检查 Google 登录状态。
                  <Button variant="link" type="button" onClick={() => setRetry((n) => n + 1)}>
                    重试
                  </Button>
                </div>
              )}
            </CardFrameFooter>
          </CardFrame>
        </div>
      </div>
      <Exhibit catalog={catalog || defaultCatalog} />
    </main>
  )
}
