import { useState, useEffect, useRef, useMemo } from 'react'
import { useCopyFeedback } from './upstream/arc/use-copy-feedback'
import {
  Bell,
  MessagesSquare,
  ChevronRight,
  Cloud,
  Cpu,
  MonitorSmartphone,
  Globe,
  SearchX,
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
  ArrowUp,
} from 'lucide-react'
import { Button } from './upstream/coss/ui/button'
import { Input } from './upstream/coss/ui/input'
import { Spinner } from './upstream/coss/ui/spinner'
import { Form } from './upstream/coss/ui/form'
import { Field, FieldLabel, FieldDescription, FieldError } from './upstream/coss/ui/field'
import { Alert, AlertDescription, AlertTitle } from './upstream/coss/ui/alert'
import { Avatar, AvatarFallback } from './upstream/coss/ui/avatar'
import { Select, SelectTrigger, SelectValue, SelectPopup, SelectItem } from './upstream/coss/ui/select'
import { Tabs, TabsList, TabsTab, TabsPanel } from './upstream/coss/ui/tabs'
import Empty from '@lobehub/ui/es/Empty/Empty'
import DeliveryNotice from '@lobehub/ui/es/Alert/Alert'
import {
  AlertDialog,
  AlertDialogPopup,
  AlertDialogTitle,
  AlertDialogDescription,
} from './upstream/coss/ui/alert-dialog'
import { Menu, MenuTrigger, MenuPopup, MenuRadioGroup, MenuRadioItem } from './upstream/coss/ui/menu'
import {
  Popover,
  PopoverTrigger,
  PopoverPopup,
  PopoverTitle,
  PopoverDescription,
  PopoverClose,
} from './upstream/coss/ui/popover'
import { Table, TableBody, TableRow, TableHeader, TableHead, TableCell } from './upstream/coss/ui/table'
import { Collapsible, CollapsibleTrigger, CollapsiblePanel } from './upstream/coss/ui/collapsible'
import { useMediaQuery } from './upstream/coss/hooks/use-media-query'
import { SegmentedControl, SegmentedControlItem } from './upstream/coss/ui/segmented-control'
import { OtpInput } from './upstream/affect/otp-input'
import { Switch as BeautifulSwitch } from '@/components/atoms/Switch'
import { EntityChip } from '@/components/atoms/EntityChip'
import { ValuePill } from '@/components/atoms/ValuePill'
import './Settings.css'

function Filter({ label, options, value, onChange }) {
  return (
    <SegmentedControl role="group" aria-label={label} className="st-filter">
      {options.map((option) => (
        <SegmentedControlItem
          key={option}
          aria-pressed={option === value}
          data-pressed={option === value ? '' : undefined}
          onClick={() => onChange(option)}
        >
          {option}
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  )
}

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
    <section className="st-card">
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
function CopyButton({ value, notify }) {
  const { state, copy } = useCopyFeedback(2000)
  const isCopied = state === 'copied'
  async function handleCopy() {
    if (await copy(value)) notify('已复制')
    else notify('无法访问剪贴板，请选中文字后复制', 'error')
  }
  return (
    <Button
      variant="ghost"
      size="icon"
      type="button"
      title={isCopied ? '已复制' : '复制'}
      aria-label={isCopied ? '已复制' : '复制'}
      onClick={handleCopy}
    >
      {isCopied ? <Check /> : <Copy />}
    </Button>
  )
}

// Beautiful UI Switch uses a native button without a type. Suppress implicit form submission.
function setSwitchType(field) {
  const button = field?.querySelector('[role="switch"]')
  if (button) button.type = 'button'
}
function Switch({ checked, onChange, label, disabled }) {
  return (
    <fieldset className="st-toggle" disabled={disabled} ref={setSwitchType}>
      <label className="flex items-center gap-2.5">
        <BeautifulSwitch checked={checked} label={label} onChange={onChange} />
        <span>{label}</span>
      </label>
    </fieldset>
  )
}

// Beautiful UI primitives/CredentialSetup.tsx, Fold (MIT). Excludes demo credentials and timers.
const EASE = 'cubic-bezier(0.23,1,0.32,1)'
function Fold({ open, ms = 260, children }) {
  return (
    <div
      inert={!open}
      className="grid"
      style={{
        marginTop: open ? 0 : '-1rem',
        gridTemplateRows: open ? '1fr' : '0fr',
        opacity: open ? 1 : 0,
        transition: `grid-template-rows ${ms}ms ${EASE}, opacity ${open ? ms : 120}ms ease-out`,
      }}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  )
}
// Lobe UI src/FormKit/Field.tsx (MIT), plain field layout with coss form registration and error linking.
function FormKitField({ label, children, desc, extra }) {
  const note = extra ?? desc
  return (
    <Field className="st-field">
      {label != null && label !== '' && (
        <FieldLabel>
          {label}
          {children.props.required && (
            <span aria-hidden className="text-muted-foreground">
              *
            </span>
          )}
        </FieldLabel>
      )}
      {children}
      {note != null && <FieldDescription>{note}</FieldDescription>}
      <FieldError />
    </Field>
  )
}
// Lobe UI src/FormKit/SubmitFooter.tsx (MIT), plain variant. Only dispatches an explicit save.
function SubmitFooter({ dirty, submitting, onReset }) {
  return (
    <div className="st-submit">
      {dirty && (
        <Button variant="ghost" type="button" disabled={submitting} onClick={onReset}>
          撤销更改
        </Button>
      )}
      <Button variant="default" type="submit" loading={submitting} disabled={!dirty || submitting}>
        保存更改
      </Button>
    </div>
  )
}
// Lobe UI src/List/ListRow.tsx (MIT). Split the row's content from its optional native list wrapper.
function ListRowContent({ marker: Marker, label, description, extra, extraPlacement = 'end', children }) {
  const onLabelLine = extraPlacement === 'label'
  const labelNode = <span className="st-row-label">{label}</span>
  const extraNode = extra != null && <span className="st-row-extra">{extra}</span>
  return (
    <span className="st-row">
      {Marker && (
        <span aria-hidden className="st-row-marker">
          <Marker size={17} strokeWidth={1.75} />
        </span>
      )}
      <span className="st-row-body">
        {onLabelLine ? (
          <span className="st-row-head">
            {labelNode}
            {extraNode}
          </span>
        ) : (
          labelNode
        )}
        {description != null && <span className="st-row-desc">{description}</span>}
        {children}
      </span>
      {!onLabelLine && extraNode}
    </span>
  )
}
function ListRow({ actions, active, ...props }) {
  return (
    <li className="st-list-row" data-unread={active || undefined}>
      <ListRowContent {...props} />
      {actions != null && <span className="st-row-actions">{actions}</span>}
    </li>
  )
}
function EmptyState({ icon, title, description, action }) {
  return (
    <Empty
      className="st-empty"
      icon={icon}
      iconSize={22}
      title={title}
      description={description}
      descriptionProps={{ color: 'var(--muted)' }}
      action={
        action && (
          <Button variant="outline" size="sm" disabled={action.disabled} onClick={action.onClick}>
            {action.label}
          </Button>
        )
      }
    />
  )
}
function NewPassword() {
  return (
    <>
      <FormKitField label="新密码">
        <Input
          type="password"
          name="password"
          placeholder="12–128 个字符"
          minLength={12}
          maxLength={128}
          autoComplete="new-password"
          required
        />
      </FormKitField>
      <FormKitField label="确认新密码">
        <Input
          type="password"
          name="repeat"
          autoComplete="new-password"
          minLength={12}
          maxLength={128}
          required
        />
      </FormKitField>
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
    <Collapsible className="st-password">
      <CollapsibleTrigger>
        <ListRowContent marker={LockKeyhole} label="更改密码" extra={<ChevronDown aria-hidden size={16} />} />
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <Form
          className="flex flex-col gap-4"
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
          <input autoComplete="username" type="hidden" readOnly value={user.username} />
          <FormKitField label="当前密码">
            <Input type="password" name="current" autoComplete="current-password" maxLength={128} required />
          </FormKitField>
          <div className="st-pair">
            <NewPassword />
          </div>
          <ErrorText>{error}</ErrorText>
          <div className="st-between">
            <p>更改后，你的所有设备和 CLI 都需重新登录。</p>
            <Button type="submit" variant="default" disabled={!!busy}>
              {busy ? '正在保存…' : '更新密码'}
            </Button>
          </div>
        </Form>
      </CollapsiblePanel>
    </Collapsible>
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
        <Button variant="outline" size="sm" onClick={() => reload((n) => n + 1)}>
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
        <ListRowContent
          marker={Globe}
          label="Google 登录"
          description={
            [
              linked && googleEmailMasked,
              !enabled && '本站尚未启用 Google 登录。',
              !enabled && !hasPassword && '请联系管理员恢复授权或重置登录密码。',
            ]
              .filter(Boolean)
              .join(' ') || null
          }
          extra={
            <ValuePill tone={linked ? 'green' : 'neutral'} className="gap-1">
              {linked ? (
                <>
                  <ShieldCheck aria-hidden size={13} /> 已绑定
                </>
              ) : enabled ? (
                '未绑定'
              ) : (
                '未配置'
              )}
            </ValuePill>
          }
        />
        {allowed && (
          <Collapsible key={mode}>
            <CollapsibleTrigger>
              {action}
              <ChevronDown />
            </CollapsibleTrigger>
            <CollapsiblePanel>
              <Form
                className="flex flex-col gap-4"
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
                <input autoComplete="username" type="hidden" readOnly value={user.username} />
                {mode === 'set-password' ? (
                  <div className="st-pair">
                    <NewPassword />
                  </div>
                ) : (
                  <FormKitField label="当前密码">
                    <Input
                      type="password"
                      name="current"
                      required
                      maxLength={128}
                      autoComplete="current-password"
                    />
                  </FormKitField>
                )}
                <ErrorText>{error}</ErrorText>
                <div>
                  <Button
                    type="submit"
                    loading={!!busy}
                    variant={mode === 'unlink' ? 'destructive' : 'default'}
                  >
                    {mode === 'unlink' ? '确认解除绑定' : '前往 Google 授权'}
                  </Button>
                </div>
              </Form>
            </CollapsiblePanel>
          </Collapsible>
        )}
      </div>
    </>
  )
}

function Verification({ api, notify, refresh }) {
  const { run, busy, error, clearError } = useAction(notify)
  const [remaining, setRemaining] = useState(0)
  const [code, setCode] = useState('')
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
    <Form
      className="st-verification"
      onSubmit={(e) => {
        e.preventDefault()
        if (code.length !== 6) return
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
      <div className="st-verify-code">
        <strong>邮箱验证码</strong>
        <OtpInput
          label="邮箱验证码"
          numeric
          length={6}
          align="start"
          value={code}
          onChange={(next) => {
            if (next !== code) clearError()
            setCode(next)
          }}
          status={busy === 'verify' ? 'verifying' : error ? 'error' : 'idle'}
          errorMessage={error}
          clearOnError={false}
          autoFocus={counting}
          disabled={busy === 'request'}
        />
      </div>
      <Button
        variant="outline"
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

              notify('验证码已发送，10 分钟内有效')
            }
          })
        }
      >
        {remaining ? remaining + ' 秒后重发' : busy === 'request' ? '发送中…' : '获取验证码'}
      </Button>
      <Button type="submit" variant="default" disabled={!!busy || code.length !== 6}>
        {busy === 'verify' ? '验证中…' : '验证'}
      </Button>
    </Form>
  )
}
// Beautiful UI primitives/AutomationSentence.tsx (MIT): TokenChip + alternatives.
// Printroom has one trigger (a task update), and one saved channel preference.
// Coss Menu owns focus, checked state and keyboard interactions.
const channels = [
  { id: 'inbox', label: '仅站内通知', Icon: Bell },
  { id: 'mail', label: '站内通知和邮件', Icon: Mail },
]
function AutomationSentence({ checked, onChange, disabled, busy }) {
  const option = channels[checked ? 1 : 0]
  return (
    <div className="st-sentence">
      我的打印任务有更新时，接收
      <Menu>
        <MenuTrigger
          type="button"
          disabled={disabled || busy}
          aria-label={'打印进度提醒方式，' + option.label}
          aria-describedby="st-delivery-status"
          className="p-as-chip relative mx-0.5 my-[3px] inline-flex min-h-8 items-center gap-1.5 overflow-hidden rounded-chip pr-2 pl-1.5 align-middle text-[13.5px] leading-none font-medium whitespace-nowrap text-ink focus-visible:outline-2 focus-visible:outline-offset-1"
          style={{ '--hue': checked ? 'var(--green)' : 'var(--ink-2)' }}
        >
          <span className="flex size-4 shrink-0 items-center justify-center" style={{ color: 'var(--hue)' }}>
            <option.Icon size={14} aria-hidden />
          </span>
          <span key={option.id} className="p-as-words">
            {option.label}
          </span>
          <ChevronDown size={14} aria-hidden />
        </MenuTrigger>
        <MenuPopup align="start" aria-label="打印进度提醒方式">
          <MenuRadioGroup value={option.id} onValueChange={(id) => onChange(id === 'mail')}>
            {channels.map((item) => (
              <MenuRadioItem key={item.id} value={item.id}>
                {item.label}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuPopup>
      </Menu>
    </div>
  )
}
function deliveryStatus({ data, email, changed, enabled, dirty }) {
  const prefix = dirty ? '保存后，' : ''
  if (!data.emailEnabled) return '本站尚未启用邮件服务，目前仅接收站内通知。可先保存邮箱和提醒偏好。'
  if (!email.trim()) return changed ? '当前设置尚未保存。' : '填写通知邮箱后，可选择同时接收邮件。'
  if (!enabled) return prefix + '仅接收站内通知。'
  if (changed) return '保存并验证新地址后，才能接收邮件。'
  if (!data.emailVerified) return '请先验证邮箱。验证前仅接收站内通知。'
  return prefix + '排队、打印和取件等进度也会通过邮件提醒。短时间内多次更新时，邮件可能只包含最新进度。'
}
// Lobe UI src/Avatar/utils.ts: name-seeded fallback, using RoomShell's local hue mapping.
function avatarHue(name) {
  let hue = 0
  for (let i = 0; i < name.length; i++) hue = (hue * 31 + name.charCodeAt(i)) % 360
  return hue
}
// Lobe UI src/ProfileCard/ProfileCard.tsx (MIT), upstream adapted from CopilotKit renderers/domain.tsx.
// Use only the signed-in user's actual name and role. No external avatar or contact request.
function ProfileCard({ name, role, action }) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  const initials =
    (
      (Array.from(parts[0] || '')[0] ?? '') + (parts.length > 1 ? Array.from(parts.at(-1))[0] : '')
    ).toUpperCase() || '?'
  return (
    <section className="st-profile" aria-label="账号信息">
      <div className="st-profile-banner" aria-hidden />
      <div className="st-profile-body">
        <div className="st-profile-head">
          <Avatar aria-hidden="true" className="room-initials" style={{ '--room-hue': avatarHue(name) }}>
            <AvatarFallback>{initials}</AvatarFallback>
          </Avatar>
          {action}
        </div>
        <div className="st-name-block">
          <h2>{name}</h2>
          {role && (
            <span className="st-profile-role">
              {role === '管理员' && <ShieldCheck size={14} aria-hidden />}
              {role}
            </span>
          )}
        </div>
      </div>
    </section>
  )
}
function Profile(props) {
  const { api, notify, refresh, user, data, onLogout } = props
  const { run, busy, error, clearError } = useAction(notify)
  const [logoutAll, askLogoutAll] = useState(false)
  const [email, setEmail] = useState(user.email || '')
  const [enabled, setEnabled] = useState(user.notify)
  const changed = email.trim() !== (user.email || '')
  const opted = !!email.trim() && enabled
  const dirty = changed || opted !== user.notify
  const status = deliveryStatus({ data, email, changed, enabled: opted, dirty })
  return (
    <>
      <ProfileCard
        name={user.username}
        role={user.role === 'admin' ? '管理员' : '成员'}
        action={
          <Button variant="outline" size="sm" disabled={!!busy} onClick={() => run('logout', onLogout)}>
            <LogOut aria-hidden />
            退出登录
          </Button>
        }
      />
      <Card title="登录与安全">
        <div className="st-security">
          <SignInMethods {...props} />
          <div className="st-sessions">
            <ListRowContent
              marker={MonitorSmartphone}
              label="设备与会话"
              description="退出所有浏览器和 CLI，已提交的打印任务会保留。"
              extra={
                <Button variant="outline" size="sm" disabled={!!busy} onClick={() => askLogoutAll(true)}>
                  退出所有设备
                </Button>
              }
            />
          </div>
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
        action={
          user.email &&
          !changed && (
            <ValuePill className="gap-1">
              {data.emailVerified ? (
                <>
                  <ShieldCheck />
                  已验证
                </>
              ) : (
                '待验证'
              )}
            </ValuePill>
          )
        }
      >
        <Form
          className="flex flex-col gap-4"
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
          {!data.emailEnabled && (
            <DeliveryNotice
              role="note"
              id="st-delivery-status"
              icon={Mail}
              type="secondary"
              variant="soft"
              title={status}
            />
          )}
          <FormKitField
            label="通知邮箱"
            desc={user.email && !changed ? '清空邮箱并保存即可解绑。' : undefined}
          >
            <Input
              type="email"
              name="email"
              aria-describedby={!data.emailEnabled ? 'st-delivery-status' : undefined}
              ref={props.emailInput}
              readOnly={!!busy}
              value={email}
              autoComplete="email"
              maxLength={254}
              onChange={(e) => {
                setEmail(e.target.value)
                if (error) clearError()
              }}
              placeholder="name@example.com"
            />
          </FormKitField>
          <Fold open={!!(changed && user.email)}>
            <p>{email.trim() ? '更新地址后需要重新验证。' : '保存后将解绑当前邮箱并关闭邮件通知。'}</p>
          </Fold>
          <div className="st-between">
            <div className="st-rule">
              <AutomationSentence
                checked={opted}
                onChange={(next) => {
                  setEnabled(next)
                  if (error) clearError()
                }}
                busy={!!busy}
                disabled={!email.trim()}
              />
              {data.emailEnabled && (
                <p role="status" id="st-delivery-status">
                  {status}
                </p>
              )}
            </div>
            <SubmitFooter
              dirty={dirty}
              submitting={busy === 'save'}
              onReset={() => {
                setEmail(user.email || '')
                setEnabled(user.notify)
                clearError()
                props.emailInput?.current?.focus()
              }}
            />
          </div>
        </Form>
        {!changed && user.email && data.emailEnabled && !data.emailVerified && (
          <Verification api={api} notify={notify} refresh={refresh} />
        )}
        <ErrorText>{error}</ErrorText>
      </Card>
    </>
  )
}
function Notifications({ api, notify, data, refresh, manageEmail }) {
  const { busy, error, run } = useAction(notify)
  const [view, setView] = useState('全部')
  const items = data.notifications || []
  const visible = view === '未读' ? items.filter((item) => !item.read) : items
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
        <Button variant="outline" size="sm" disabled={!unread || !!busy} onClick={() => mark()}>
          <CheckCheck />
          全部已读
        </Button>
      }
    >
      <ErrorText>{error}</ErrorText>
      {items.length > 0 && (
        <Filter label="筛选站内通知" options={['全部', '未读']} value={view} onChange={setView} />
      )}
      {visible.length === 0 ? (
        items.length ? (
          <EmptyState
            icon={CheckCheck}
            title="消息已读完"
            action={{ label: '查看全部', onClick: () => setView('全部') }}
          />
        ) : (
          <EmptyState
            icon={Inbox}
            title="暂无通知"
            description="任务进入队列或状态变化时，会在这里提醒你。"
          />
        )
      ) : (
        <ul className="st-list st-inbox" aria-label="打印通知">
          {visible.map((item) => (
            <ListRow
              key={item.id}
              marker={item.read ? CheckCheck : Bell}
              active={!item.read}
              label={item.title}
              description={item.body}
              extraPlacement="label"
              extra={<time dateTime={item.createdAt}>{stamp(item.createdAt)}</time>}
              actions={
                !item.read ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={!!busy}
                    aria-label={'标为已读 ' + item.title}
                    title="标为已读"
                    onClick={() => mark(item.id)}
                  >
                    <Check />
                  </Button>
                ) : null
              }
            />
          ))}
        </ul>
      )}
      <Button type="button" variant="outline" size="sm" onClick={manageEmail}>
        <Mail />
        管理邮件通知
      </Button>
    </Card>
  )
}
// Lobe UI src/Alert/Alert.tsx (MIT), integrated extra details over coss Alert.
function AssistantPrivacy() {
  const [extraExpanded, setExtraExpanded] = useState(false)
  return (
    <Alert role="note" className="st-disclosure">
      <ShieldCheck aria-hidden size={17} />
      <AlertTitle>在线助手会收到哪些数据？</AlertTitle>
      <AlertDescription>
        <p>在线助手会处理你的问题、相关对话和打印摘要。如需在本站处理，请选「本地规则」。</p>
        <details open={extraExpanded} onToggle={(event) => setExtraExpanded(event.currentTarget.open)}>
          <summary>
            <ChevronRight aria-hidden size={14} />
            <span>查看数据范围</span>
          </summary>
          <div className="st-boundary">
            <p>
              上下文包括设备状态、排队概况、耗材和工具。附加模型时，系统仅提取格式、尺寸和三角面数，不向模型服务上传原文件。
            </p>
            <p>
              请勿把密码、邀请码或个人联系方式写入对话。助手生成的方案需由你确认提交，打开对话不会自动排队。
            </p>
          </div>
        </details>
      </AlertDescription>
    </Alert>
  )
}

// Treat /api/chat as an account-scoped capability list, not as a model health check.
function assistantOptions(result, role) {
  if (!Array.isArray(result?.providers)) return []
  const cli = result.codexMode === 'cli' && role === 'admin'
  const known = {
    local: { name: '本地规则', icon: Cpu, description: '在本站查询排队、设备和耗材，生成基础打印方案。' },
    codex: cli
      ? {
          name: '本机 Codex',
          icon: Terminal,
          description:
            result.defaultProvider === 'codex'
              ? '机主专用 · 通过本机 CLI 调用 OpenAI 在线模型。'
              : '管理员专用 · 通过本机 CLI 调用 OpenAI 在线模型。',
        }
      : result.codexMode === 'api'
        ? { name: 'Codex API', icon: Cloud, description: '由 OpenAI 处理，可生成打印建议。' }
        : null,
    claude: { name: 'Claude API', icon: Cloud, description: '由 Anthropic 处理，可生成打印建议。' },
  }
  return Object.keys(known)
    .filter((id) => result.providers.includes(id) && known[id])
    .map((id) => ({ id, ...known[id], isDefault: result.defaultProvider === id }))
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault))
}

function AssistantStatus({ api, user, revision }) {
  const [attempt, retry] = useState(0)
  const [options, setOptions] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    setOptions(null)
    async function load() {
      try {
        const result = await api('/api/chat', { signal })
        const available = assistantOptions(result, user.role)
        if (!signal.aborted) setOptions(available)
      } catch {
        if (!signal.aborted) setOptions(false)
      }
    }
    load()
    return () => controller.abort()
  }, [api, user.id, user.role, revision, attempt])
  return (
    <Card
      title="对话助手"
      description={
        options?.length > 1 ? '新对话使用站点默认助手或你的选择。继续旧对话时，请核对当前助手。' : null
      }
      action={
        <Button variant="outline" size="sm" render={<a href="#chat" />}>
          <MessagesSquare aria-hidden />
          打开对话
        </Button>
      }
    >
      {options === null ? (
        <div className="row" role="status">
          <Spinner aria-hidden />
          正在读取账号权限…
        </div>
      ) : !options?.length ? (
        <div className="st-between">
          <p role="status">{options === false ? '暂时无法读取助手列表。' : '此账号暂无可用助手。'}</p>
          <Button variant="outline" size="sm" onClick={() => retry((n) => n + 1)}>
            重试
          </Button>
        </div>
      ) : (
        <>
          <ul className="st-list" aria-label="当前账号可选择的助手">
            {options.map(({ id, name, icon, description, isDefault }) => (
              <ListRow
                key={id}
                marker={icon}
                label={name}
                description={description}
                extra={isDefault ? <ValuePill>站点默认</ValuePill> : null}
              />
            ))}
          </ul>
          {options.some((item) => item.id !== 'local') && <AssistantPrivacy />}
        </>
      )}
    </Card>
  )
}
function Connections({ data, notify, refresh, api, user }) {
  const [revision, checkAgain] = useState(0)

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
      telemetry && p.connected && !['error', 'offline'].includes(p.state),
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
      data.emailEnabled
        ? data.emailVerified
          ? user.notify
            ? '已开启打印进度邮件。'
            : '邮箱已验证，目前仅接收站内通知。'
          : '在「我的账号」填写并验证邮箱后，可开启邮件提醒。'
        : '站内通知仍然可用。',
    ],
  ]
  return (
    <>
      <Card
        title="连接状态"
        description={[details, nozzles].filter(Boolean).join(' · ')}
        action={
          <Button
            variant="outline"
            size="sm"
            disabled={!!busy}
            onClick={() => {
              checkAgain((n) => n + 1)
              run('refresh', refresh)
            }}
          >
            <RefreshCw className={busy ? 'st-spin' : ''} />
            刷新
          </Button>
        }
      >
        <ErrorText>{error}</ErrorText>
        <ul className="st-list" aria-label="连接详情">
          {items.map(([Icon, name, ok, state, hint]) => (
            <ListRow
              key={name}
              marker={Icon}
              label={name}
              description={hint}
              extra={<ValuePill tone={ok ? 'green' : 'neutral'}>{state}</ValuePill>}
            />
          ))}
        </ul>
      </Card>
      <AssistantStatus key={user.id + ':' + user.role} api={api} user={user} revision={revision} />
    </>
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
        <Button variant="default" render={<a download="printroom.tgz" href="/api/downloads/printroom.tgz" />}>
          <Download />
          下载 CLI
        </Button>
        <Button
          variant="outline"
          render={<a download="printroom-skill.zip" href="/api/downloads/printroom-skill.zip" />}
        >
          <Download />
          下载技能
        </Button>
        <Button
          variant="outline"
          render={<a download="printroom-mcp.tgz" href="/api/downloads/printroom-mcp.tgz" />}
        >
          <Download />
          下载 MCP
        </Button>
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
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close()
      }}
    >
      <AlertDialogPopup className="st-confirm overflow-y-auto">
        <Form
          className="flex flex-col gap-4"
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
            <AlertDialogTitle>{title}</AlertDialogTitle>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="关闭"
              disabled={!!busy}
              onClick={close}
            >
              <X />
            </Button>
          </div>
          <strong>{target}</strong>
          <AlertDialogDescription>{desc}</AlertDialogDescription>
          {reset && (
            <>
              <input type="hidden" autoComplete="username" value={row.username} readOnly />
              <NewPassword />
            </>
          )}
          <ErrorText>{error}</ErrorText>
          <div className="st-actions">
            <Button type="button" variant="outline" disabled={!!busy} onClick={close}>
              取消
            </Button>
            <Button
              type="submit"
              variant={!reset && row.disabled ? 'default' : 'destructive'}
              disabled={!!busy}
            >
              {busy ? '处理中…' : '确认' + title}
            </Button>
          </div>
        </Form>
      </AlertDialogPopup>
    </AlertDialog>
  )
}
function CreateInvite({ api, notify, add, loading, editor }) {
  const { busy, error, run } = useAction(notify)
  const [code, setCode] = useState('')
  const [unlimited, setUnlimited] = useState(false)
  return (
    <Card title="创建邀请码" description="每次注册占用一个名额。持码人只能注册为成员，不会获得管理权限。">
      {code ? (
        <div className="flex flex-col gap-4" ref={editor}>
          <p role="status">邀请码仅显示一次，离开本页后无法找回。请先复制保存。</p>
          <div className="st-code">
            <code>{code}</code>
            <CopyButton value={code} notify={notify} />
          </div>
          <div>
            <Button
              type="button"
              variant="outline"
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
        <Form
          className="flex flex-col gap-4"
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
            <FormKitField label="备注">
              <Input
                ref={editor}
                name="label"
                autoComplete="off"
                maxLength={80}
                placeholder="给谁使用（可选）"
              />
            </FormKitField>
            <FormKitField label="可注册人数">
              <Input
                name="limit"
                type="number"
                defaultValue={1}
                disabled={unlimited}
                required
                min="1"
                max="9007199254740991"
                step="1"
              />
            </FormKitField>
          </div>
          <Fold open={unlimited}>
            <p>撤销前，任何持有此码的人都能注册。请只分享给信任的人。</p>
          </Fold>
          <div className="st-between">
            <Switch
              checked={unlimited}
              onChange={setUnlimited}
              label="不限次数"
              disabled={!!busy || loading}
            />
            <Button type="submit" variant="default" disabled={!!busy || loading}>
              <Plus />
              {busy ? '创建中…' : '创建邀请码'}
            </Button>
          </div>
          <ErrorText>{error}</ErrorText>
        </Form>
      )}
    </Card>
  )
}
function inviteState(row) {
  return row.disabled ? '已撤销' : row.limit !== null && row.used >= row.limit ? '已用完' : '可使用'
}
// Beautiful UI primitives/ApprovalExpired.tsx (MIT): lapsed strip and single recovery action.
// There is no expiry timestamp in /api/admin/invites. A used or revoked code cannot be reactivated.
function ApprovalExpired({ row, editor, loading }) {
  const redirect = useRef(false)
  const strip = row.disabled
    ? { tone: 'bg-red-tint text-red', label: '已撤销', text: '管理员已停用此码' }
    : { tone: 'bg-orange-tint text-orange', label: '已用完', text: '注册名额已满' }
  const destination = () => {
    if (!redirect.current) return true
    redirect.current = false
    const target = editor.current
    if (!target) return true
    target.scrollIntoView({ block: 'center' })
    // Keep a freshly created code visible until the administrator acknowledges it.
    return target.matches('input') ? target : target.querySelector('button')
  }
  return (
    <Popover>
      <PopoverTrigger
        aria-label={'重新邀请，邀请码 #' + row.id}
        render={<Button variant="outline" size="sm" />}
      >
        重新邀请
      </PopoverTrigger>
      <PopoverPopup align="end" className="bui-theme st-lapsed" finalFocus={destination}>
        <div className="p-approval-expired-in flex flex-col">
          <div
            className={`mx-4 -mb-2 rounded-t-control px-3 pt-[5px] pb-[13px] text-[12px] shadow-hairline transition-colors duration-200 ${strip.tone}`}
          >
            <div className="flex min-w-0 items-baseline gap-1.5">
              <span className="shrink-0 font-medium">{strip.label}</span>
              <span className="opacity-50" aria-hidden>
                ·
              </span>
              <span>{strip.text}</span>
            </div>
          </div>
          <div className="relative rounded-card bg-surface shadow-card">
            <div className="flex gap-2.5 p-3">
              <span
                className="flex size-9 shrink-0 items-center justify-center rounded-control bg-inset text-ink-2 shadow-hairline"
                aria-hidden
              >
                <Ticket size={17} />
              </span>
              <div className="min-w-0 flex-1">
                <PopoverTitle className="text-sm leading-5">邀请码 #{row.id} 已不可用</PopoverTitle>
                <PopoverDescription className="mt-1 text-xs leading-5">
                  已注册的成员不受影响。需要邀请其他人时，请单独创建新码。
                </PopoverDescription>
              </div>
            </div>
            <div className="flex min-h-[47px] flex-wrap items-center justify-between gap-2 px-3 pb-2">
              <span className="text-xs text-ink-2 tabular-nums">
                已注册 {row.used} 人{row.limit === null ? '' : ' / 共 ' + row.limit + ' 人'}
              </span>
              <PopoverClose
                disabled={loading}
                render={<Button variant="outline" size="sm" />}
                onClick={() => {
                  redirect.current = true
                }}
              >
                前往创建邀请
              </PopoverClose>
            </div>
          </div>
        </div>
      </PopoverPopup>
    </Popover>
  )
}
function Admin({ tab, api, notify }) {
  const editor = useRef(null)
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
  // Beautiful UI primitives/RecordsTable.tsx: sortable columns over live Printroom records.
  const [sort, setSort] = useState({ key: 'id', dir: -1 })
  const toggleSort = (key) =>
    setSort((current) => (current.key === key ? { key, dir: current.dir * -1 } : { key, dir: 1 }))
  const filtered = useMemo(() => {
    const query = filter.trim().toLowerCase()
    const name = (r) => r.username || r.label || String(r.id)
    return (rows || [])
      .filter((r) => !invites || state === '全部' || inviteState(r) === state)
      .filter((r) => [r.username, r.label, String(r.id)].some((s) => s?.toLowerCase().includes(query)))
      .sort((a, b) => {
        const value =
          sort.key === 'name'
            ? name(a).localeCompare(name(b), 'zh-CN', { numeric: true })
            : Number(a.id) - Number(b.id)
        return value * sort.dir
      })
  }, [rows, invites, state, filter, sort])
  return (
    <>
      {invites && rows && (
        <CreateInvite
          editor={editor}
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
        description={
          rows
            ? invites
              ? rows.length + ' 条记录'
              : rows.length + ' 人 · 禁用成员会立即结束其登录会话，打印任务不会自动取消。'
            : null
        }
        action={
          <Button variant="outline" size="sm" disabled={loading} onClick={() => reload((v) => v + 1)}>
            <RefreshCw className={loading ? 'st-spin' : ''} />
            刷新
          </Button>
        }
      >
        <ErrorText>{error}</ErrorText>
        {!rows && loading && (
          <div className="st-blank">
            <Spinner />
            载入中…
          </div>
        )}
        {invites && rows?.length > 0 && (
          <Filter
            label="筛选邀请记录"
            options={['全部', '可使用', '已用完', '已撤销']}
            value={state}
            onChange={selectState}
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
        {rows &&
          !filtered.length &&
          (filter || state !== '全部' ? (
            <EmptyState
              icon={SearchX}
              title="没有匹配的记录"
              action={{
                label: '清除筛选',
                onClick: () => {
                  search('')
                  selectState('全部')
                },
              }}
            />
          ) : (
            <EmptyState
              icon={invites ? Ticket : Users}
              title={invites ? '尚未创建邀请' : '暂无成员'}
              description={invites ? '上方创建的邀请会显示在这里。' : undefined}
            />
          ))}
        {filtered.length > 0 && (
          <Table aria-label={invites ? '邀请记录' : '成员管理'} className="st-records">
            <TableHeader>
              <TableRow>
                {[
                  ['name', invites ? '邀请备注' : '用户名'],
                  ['id', '编号'],
                ].map(([key, title]) => (
                  <TableHead
                    key={key}
                    aria-sort={sort.key !== key ? 'none' : sort.dir === 1 ? 'ascending' : 'descending'}
                  >
                    <Button size="sm" variant="ghost" onClick={() => toggleSort(key)}>
                      {title}
                      <ArrowUp
                        aria-hidden
                        className={sort.key === key ? '' : 'opacity-30'}
                        style={{
                          transform: sort.key === key && sort.dir === -1 ? 'rotate(180deg)' : undefined,
                        }}
                      />
                    </Button>
                  </TableHead>
                ))}
                <TableHead className="text-right">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((row) => {
                const status = invites
                  ? inviteState(row)
                  : row.disabled
                    ? '已禁用'
                    : row.role === 'admin'
                      ? '管理员'
                      : '成员'
                const action = (kind, label) => (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={loading}
                    aria-label={label + ' ' + (row.username || row.label || '#' + row.id)}
                    onClick={() => setPending({ kind, row })}
                  >
                    {label}
                  </Button>
                )
                return (
                  <TableRow key={row.id}>
                    <TableCell>
                      {invites ? (
                        <strong>{row.label || '邀请码 #' + row.id}</strong>
                      ) : (
                        <EntityChip
                          name={row.username}
                          color="var(--text)"
                          className="st-member"
                          monogram={Array.from(row.username)[0].toUpperCase()}
                        />
                      )}
                      <div className="st-record-meta">
                        <ValuePill tone={status === '可使用' ? 'green' : row.disabled ? 'red' : 'neutral'}>
                          {status}
                        </ValuePill>
                        {invites && (
                          <p>
                            {row.used} 次注册 ·{' '}
                            {row.limit === null
                              ? '不限次数'
                              : '剩余 ' + Math.max(0, row.limit - row.used) + ' 次'}
                          </p>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>#{row.id}</TableCell>
                    <TableCell>
                      <div className="st-actions justify-end">
                        {invites ? (
                          status === '可使用' ? (
                            action('revoke', '撤销')
                          ) : (
                            <ApprovalExpired row={row} editor={editor} loading={loading} />
                          )
                        ) : (
                          row.role === 'member' && (
                            <>
                              {action('reset', '重置密码')}
                              {action('access', row.disabled ? '启用' : '禁用')}
                            </>
                          )
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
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
// Keep the same TabsPanel at both widths so a resize never drops form state or a one-time code.
function SectionSelect({ tabs, tab, open, unread }) {
  const [active, title, ActiveIcon] = tabs.find(([id]) => id === tab) ?? tabs[0]
  const items = tabs.map(([value, label]) => ({ value, label }))
  return (
    <Select
      items={items}
      value={active}
      onValueChange={(value) => {
        if (value !== null) open(value)
      }}
    >
      <SelectTrigger
        className="st-select"
        aria-label={'设置分区，当前为' + title + '，共' + tabs.length + '项'}
      >
        <ActiveIcon size={17} aria-hidden />
        <SelectValue className="text-left" />
        {active === 'notifications' && unread > 0 && <ValuePill>{unread} 未读</ValuePill>}
        <span aria-hidden className="text-xs text-muted-foreground">
          全部 {tabs.length} 项
        </span>
      </SelectTrigger>
      <SelectPopup alignItemWithTrigger={false} align="start" className="st-options" aria-label="设置分区">
        {tabs.map(([id, name, Icon]) => (
          <SelectItem value={id} key={id} label={name}>
            <span className="flex items-center gap-2.5">
              <Icon size={17} aria-hidden />
              {name}
              {id === 'notifications' && unread > 0 && (
                <span className="ml-auto text-xs text-muted-foreground">{unread} 未读</span>
              )}
            </span>
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  )
}
// Lobe UI src/Tabs/Tabs.tsx (MIT): item key, icon, label and content; coss owns the indicator.
function SettingsTabs({ tabs, tab, open, unread, narrow, panels }) {
  const items = tabs.map(([key, label, Icon]) => ({
    key,
    label,
    icon: <Icon aria-hidden />,
    children: panels[key],
    extra: key === 'notifications' && unread > 0 ? <ValuePill className="ml-auto">{unread}</ValuePill> : null,
  }))
  const list = (
    <TabsList className="st-nav" aria-label="设置分区">
      {items.map((item) => (
        <TabsTab key={item.key} value={item.key} aria-current={tab === item.key ? 'page' : undefined}>
          {item.icon}
          {item.label}
          {item.extra}
        </TabsTab>
      ))}
    </TabsList>
  )
  const active = items.find((item) => item.key === tab) ?? items[0]
  return (
    <Tabs
      className="st-columns"
      value={active.key}
      onValueChange={(next) => {
        if (next != null) open(next)
      }}
      orientation="vertical"
    >
      {narrow && <SectionSelect tabs={tabs} tab={active.key} open={open} unread={unread} />}
      {list}
      <TabsPanel className="st-content" key={active.key} value={active.key}>
        {active.children}
      </TabsPanel>
    </Tabs>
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
    else if (!admin) open((current) => (personal.some(([id]) => id === current) ? current : 'profile'))
  }, [target, admin, initial?.settingsRevision])
  const narrow = useMediaQuery('(max-width: 1023px)')
  const emailInput = useRef(null)
  const focusEmail = useRef(false)
  function manageEmail() {
    focusEmail.current = true
    open('profile')
  }
  useEffect(() => {
    if (tab !== 'profile' || !focusEmail.current) return
    focusEmail.current = false
    emailInput.current?.scrollIntoView({ block: 'center' })
    emailInput.current?.focus({ preventScroll: true })
  }, [tab])
  const unread = data.notifications?.filter((n) => !n.read).length || 0
  return (
    <div className="st-settings bui-theme">
      <h1>设置</h1>
      <SettingsTabs
        {...{ tabs, tab, open, unread, narrow }}
        panels={{
          profile: (
            <Profile
              {...props}
              emailInput={emailInput}
              key={JSON.stringify([user.id, user.email, user.notify])}
            />
          ),
          notifications: <Notifications {...props} manageEmail={manageEmail} />,
          tools: <Tools {...props} />,
          connections: <Connections {...props} />,
          ...(admin
            ? { invites: <Admin {...props} tab="invites" />, users: <Admin {...props} tab="users" /> }
            : {}),
        }}
      />
    </div>
  )
}
