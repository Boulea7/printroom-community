import PrintMark from './ui/PrintMark'
import { searchText } from './search-terms.mjs'
import { useEffect, useMemo, useState } from 'react'
import { workspaceMatches } from './room-search.mjs'
// Lobe UI v6, MIT. Keep coss's responsive drawer and focus trap outside the native rail.
import SideNav from '@lobehub/ui/es/SideNav/SideNav'
import List from '@lobehub/ui/es/List/List'
import Avatar from '@lobehub/ui/es/Avatar/Avatar'
import ActionIcon from '@lobehub/ui/es/ActionIcon/ActionIcon'
import Hotkey from '@lobehub/ui/es/Hotkey/Hotkey'
import { tools, management, useRailCollapsed } from './navigation.mjs'
import { Kbd } from './upstream/affect/kbd'
import { Menu, MenuTrigger, MenuPopup, MenuItem, MenuSeparator } from './upstream/coss/ui/menu'
import {
  Command,
  CommandDialog,
  CommandDialogPopup,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
  CommandPanel,
} from './upstream/coss/ui/command'
import {
  CornerDownLeft,
  BookOpen,
  Box,
  Compass,
  ListOrdered,
  MessagesSquare,
  PanelLeftOpen,
  PanelLeftClose,
  Ticket,
  Users,
  Bell,
  Cable,
  Moon,
  Settings,
  Ellipsis,
  Keyboard,
  LogOut,
  Search,
  Terminal,
  X,
  Sun,
} from 'lucide-react'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from './upstream/coss/ui/sidebar'
import './RoomShell.css'

const accountRoutes = [
  ['profile', '账号设置', Settings, '登录 密码 邮箱 Google'],
  ['notifications', '站内通知', Bell, '消息 提醒'],
  ['connections', '连接状态', Cable, '设备'],
  ['tools', 'CLI 与技能', Terminal, 'Agent MCP Skill Codex'],
]
const adminRoutes = [
  ['invites', '邀请码', Ticket, '邀请 注册'],
  ['users', '成员管理', Users, '用户 访问权限'],
]
const discoveries = [
  ['workshop?source=local', '站内模型', Box, '创意工坊 三维 直接导入'],
  ['workshop?source=makerworld', 'MakerWorld 精选', Compass, 'MakerWord 创意工坊 作品 中国站 国际站'],
  ['workshop?source=open', '开放馆藏', BookOpen, '创意工坊 博物馆 Smithsonian'],
]
const destinations = [...tools, ...management, ...accountRoutes]
const adminDestinations = [...destinations, ...adminRoutes]

// title seeds a local avatar. User-entered text never goes into the image URL slot.
function Initials({ name }) {
  return <Avatar size={30} shape="circle" title={name} aria-hidden="true" fallbackVariant="initials" />
}

function Routes({ page, items, title, close, children, activeJobs = 0 }) {
  const { state, isMobile } = useSidebar()
  const compact = state === 'collapsed' && !isMobile
  return (
    <SidebarGroup>
      {title && !compact && <SidebarGroupLabel>{title}</SidebarGroupLabel>}
      {children && <SidebarMenu>{children}</SidebarMenu>}
      {compact ? (
        <SidebarMenu>
          {items.map(([id, label, icon]) => (
            <SidebarMenuItem key={id}>
              <ActionIcon
                title={label}
                href={'#' + id}
                icon={icon}
                className="room-icon-link"
                aria-label={label}
                aria-current={id === page ? 'page' : undefined}
                active={id === page}
                tooltipProps={{ placement: 'right' }}
              />
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      ) : (
        <List
          compact
          glide
          activeKey={page}
          aria-label={title || '创作'}
          onClick={close}
          items={items.map(([key, label, Icon]) => ({
            key,
            label,
            href: '#' + key,
            extra:
              key === 'queue' && activeJobs > 0 ? (
                <span className="room-job-count">
                  {activeJobs}
                  <span className="sr-only"> 项排队中</span>
                </span>
              ) : undefined,
            avatar: key === 'chat' ? <PrintMark size={20} /> : <Icon size={18} />,
          }))}
        />
      )}
    </SidebarGroup>
  )
}

// Keep the catalog and its matchers out of the initial navigation chunk.
// The only request for member data is the signed-in user's own model list.
async function loadCatalog() {
  const [{ localModels }, { makerModels }, { searchModels }, { matchesStock }] = await Promise.all([
    import('./workshop/catalog.mjs'),
    import('./workshop/makerworld.mjs'),
    import('./workshop/search.mjs'),
    import('./material-filter.mjs'),
  ])
  return { items: [...localModels, ...makerModels], searchModels, matchesStock }
}

function Finder({ open, setOpen, navigate, settings, mobile, admin, data, api, setInitial }) {
  const [query, setQuery] = useState('')
  const [catalog, setCatalog] = useState(null)
  const [library, setLibrary] = useState(null)
  const hasLibrary = Boolean(data?.modelUsage)
  const needLibrary = open && !hasLibrary && Boolean(query.trim())
  useEffect(() => {
    if (!open) {
      setQuery('')
      setLibrary(null)
      return
    }
    let active = true
    loadCatalog().then(
      (index) => active && setCatalog(index),
      () => active && setCatalog(false),
    )
    return () => {
      active = false
    }
  }, [open])
  useEffect(() => {
    if (!needLibrary || library != null) return
    const controller = new AbortController()
    api('/api/models', { signal: controller.signal }).then(
      ({ models }) => !controller.signal.aborted && setLibrary(models),
      () => !controller.signal.aborted && setLibrary(false),
    )
    return () => controller.abort()
  }, [api, needLibrary, library])

  const items = useMemo(() => {
    const keyword = searchText(query).replace(/\s+/g, '')
    const device = data?.catalog?.active
    const names = device ? [device.id, device.model, device.brand + device.model] : []
    if (device?.brand === 'Bambu Lab') names.push('拓竹' + device.model)
    const machine = names.some((name) => name && searchText(name).replace(/\s/g, '') === keyword)
    const routes = admin ? adminDestinations : destinations
    const links = keyword ? [...routes, ...discoveries] : routes
    const matches = links
      .filter(
        ([route, label, , terms]) =>
          (route === 'home' && machine) ||
          (route === 'materials' && keyword === 'ams3h' && device?.support === 'h3c') ||
          label.toLowerCase().replace(/\s+/g, '').includes(keyword) ||
          terms
            .toLowerCase()
            .split(' ')
            .some((word) => word.includes(keyword)),
      )
      .map((item) => {
        const [route, label, icon] = item
        return {
          key: route,
          route,
          label,
          icon,
          hint:
            tools.includes(item) || discoveries.includes(item)
              ? '创作'
              : management.includes(item)
                ? '打印管理'
                : '设置',
        }
      })
    if (!keyword) return matches
    const models = hasLibrary ? data.models : library || []
    return [
      ...matches,
      ...workspaceMatches(query, { models, jobs: data?.jobs, materials: data?.materials }, catalog),
    ]
  }, [admin, query, hasLibrary, data, library, catalog])

  const warning =
    catalog === false
      ? '工坊和耗材索引暂不可用。'
      : needLibrary && library === false
        ? '暂时无法读取我的模型。'
        : ''
  const loading = query.trim() && (catalog == null || (needLibrary && library == null))

  function choose({ route, state }) {
    setOpen(false)
    if (accountRoutes.some(([tab]) => tab === route) || (admin && adminRoutes.some(([tab]) => tab === route)))
      return settings(route)
    if (state) setInitial((previous) => ({ ...previous, ...state }))
    navigate(route)
  }

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandDialogPopup aria-label="搜索工作台" className="room-finder">
        <Command
          items={items}
          filter={null}
          value={query}
          onValueChange={(value, details) => {
            if (details.reason !== 'item-press') setQuery(value)
          }}
          itemToStringValue={(item) => item.label}
        >
          <div className="room-query">
            <CommandInput
              aria-label="查找功能、模型、耗材或我的排队任务"
              placeholder="搜索功能、模型、耗材或我的任务…"
              autoComplete="off"
              maxLength={160}
              spellCheck={false}
            />
            <ActionIcon
              icon={X}
              size={mobile ? 'large' : 'middle'}
              aria-label="关闭查找"
              onClick={() => setOpen(false)}
            />
          </div>
          <CommandPanel>
            <CommandEmpty>{loading ? '正在查找…' : '未找到匹配项，试试「手机架」或「PLA」'}</CommandEmpty>
            <CommandList>
              {(item) => {
                const Icon =
                  item.icon ||
                  (item.route === 'models' ? Box : item.route === 'queue' ? ListOrdered : Compass)
                return (
                  <CommandItem key={item.key} value={item} onClick={() => choose(item)}>
                    {item.image ? (
                      <img className="room-hit-image" width="38" height="30" src={item.image} alt="" />
                    ) : item.hex ? (
                      <span className="room-hit-color" style={{ backgroundColor: item.hex }} aria-hidden />
                    ) : (
                      <Icon aria-hidden />
                    )}
                    <span className="room-hit-body">
                      <bdi title={item.label}>{item.label}</bdi>
                      {item.detail && <small title={item.detail}>{item.detail}</small>}
                    </span>
                    <span className="room-target">{item.hint}</span>
                    <span className="room-return" aria-hidden="true">
                      <CornerDownLeft size={15} />
                    </span>
                  </CommandItem>
                )
              }}
            </CommandList>
          </CommandPanel>
          {warning && (
            <p className="room-key-guide" role="status">
              {warning}
            </p>
          )}
          {!mobile && (
            <div className="room-key-guide">
              <Kbd keys={['up', 'down']} /> 选择 <Hotkey keys="enter" /> 打开 <Kbd keys="esc" /> 关闭
              <Hotkey keys="mod+shift+S" /> 切换侧栏
            </div>
          )}
        </Command>
      </CommandDialogPopup>
    </CommandDialog>
  )
}

function AccountMenu({ user, compact, mobile, settings, find, toggleTheme, theme, onLogout, notify }) {
  async function signOut() {
    try {
      await onLogout()
    } catch (error) {
      notify(error.message || '退出未完成，请重试。', 'error')
    }
  }
  const dark = theme === 'dark'
  return (
    <Menu>
      <MenuTrigger
        render={<SidebarMenuButton className="room-account" size="lg" />}
        title={compact ? user.username + ' · 账号菜单' : undefined}
        aria-label={'账号菜单 ' + user.username}
      >
        <span data-slot="avatar">
          <Initials name={user.username} />
        </span>
        <span>{user.username}</span>
        <Ellipsis aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup side="top" align="start" className="room-account-menu">
        <div className="room-user">
          <Initials name={user.username} />
          <strong>{user.username}</strong>
          {user.role === 'admin' ? '管理员' : '成员'}
        </div>
        <MenuSeparator />
        <MenuItem onClick={() => settings('profile')}>
          <Settings />
          账号设置
        </MenuItem>
        <MenuItem onClick={() => settings('connections')}>
          <Cable />
          连接状态
        </MenuItem>
        <MenuItem onClick={() => settings('tools')}>
          <Terminal />
          CLI 与技能
        </MenuItem>
        {user.role === 'admin' && (
          <>
            <MenuSeparator />
            {adminRoutes.map(([id, label, Icon]) => (
              <MenuItem key={id} onClick={() => settings(id)}>
                <Icon />
                {label}
              </MenuItem>
            ))}
          </>
        )}
        <MenuSeparator />
        {!mobile && (
          <MenuItem onClick={find}>
            <Keyboard />
            查找功能与快捷键
            <Hotkey keys="mod+K" />
          </MenuItem>
        )}
        <MenuItem onClick={toggleTheme}>
          {dark ? <Sun /> : <Moon />}切换到{dark ? '浅色' : '深色'}
        </MenuItem>
        <MenuSeparator />
        <MenuItem onClick={signOut}>
          <LogOut />
          退出登录
        </MenuItem>
      </MenuPopup>
    </Menu>
  )
}

function Brand({ onClick }) {
  return (
    <a href="#home" aria-label="Printroom 工作台" className="room-brand" onClick={onClick}>
      <img src="/mark.svg" width="25" height="25" alt="" />
      Printroom
    </a>
  )
}

function Navigation({
  user,
  page,
  theme,
  unread,
  toggleTheme,
  openSettings,
  onLogout,
  notify,
  navigate,
  data,
  api,
  setInitial,
  searching,
  setSearching,
}) {
  const { state, isMobile, setOpenMobile, toggleSidebar } = useSidebar()
  const activeJobs = data?.jobs?.filter((job) => job.position != null).length || 0
  const compact = state === 'collapsed' && !isMobile
  const toggleLabel = isMobile ? '关闭导航' : compact ? '展开侧栏' : '收起侧栏'
  const notices = '通知，' + unread + ' 条未读'
  const close = () => setOpenMobile(false)
  const find = () => {
    close()
    setSearching(true)
  }
  const settings = (tab) => {
    close()
    openSettings(tab)
  }
  useEffect(() => {
    setOpenMobile(false)
  }, [page, isMobile, setOpenMobile])

  useEffect(() => {
    function handle(event) {
      if (!event.metaKey && !event.ctrlKey) return
      if (!['KeyB', 'KeyS', 'KeyK'].includes(event.code)) return
      if (
        event.altKey ||
        event.defaultPrevented ||
        event.isComposing ||
        event.repeat ||
        event.target?.closest?.('input, textarea, select, [contenteditable], [role="textbox"]') ||
        document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"], dialog[open]')
      ) {
        // coss listens on window for Mod+B. Let editors and modals keep that keystroke.
        if (event.key === 'b') event.stopPropagation()
        return
      }
      if (event.code === 'KeyS' && event.shiftKey) {
        event.preventDefault()
        toggleSidebar()
      } else if (event.code === 'KeyK' && !event.shiftKey) {
        event.preventDefault()
        setSearching(true)
      }
    }
    document.addEventListener('keydown', handle)
    return () => document.removeEventListener('keydown', handle)
  }, [toggleSidebar])
  return (
    <>
      <Sidebar collapsible="icon" className="room-sidebar">
        <SideNav
          className="room-rail"
          avatar={
            <SidebarHeader className="room-top">
              {!compact && <Brand onClick={close} />}
              <ActionIcon
                icon={isMobile ? X : compact ? PanelLeftOpen : PanelLeftClose}
                aria-label={toggleLabel}
                title={isMobile ? undefined : toggleLabel}
                aria-expanded={!compact}
                aria-keyshortcuts="Control+b Meta+b Control+Shift+S Meta+Shift+S"
                tooltipProps={{ placement: 'bottom' }}
                size={{ size: 19, blockSize: isMobile ? 44 : 38 }}
                onClick={toggleSidebar}
              />
            </SidebarHeader>
          }
          topActions={
            <SidebarContent>
              <nav aria-label="主导航" className="room-routes">
                <Routes items={tools} page={page} close={close}>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      tooltip="搜索工作台"
                      aria-label="搜索工作台"
                      aria-keyshortcuts="Meta+K Control+K"
                      onClick={find}
                    >
                      <Search aria-hidden="true" />
                      <span>搜索工作台</span>
                      {!compact && !isMobile && <Hotkey keys="mod+K" />}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </Routes>
                <Routes
                  items={management}
                  title="打印管理"
                  page={page}
                  close={close}
                  activeJobs={activeJobs}
                />
              </nav>
            </SidebarContent>
          }
          bottomActions={
            <SidebarFooter className="room-bottom">
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    aria-label={notices}
                    tooltip={notices}
                    onClick={() => settings('notifications')}
                    className={unread ? 'room-unread' : undefined}
                  >
                    <Bell aria-hidden="true" />
                    <span>通知</span>
                  </SidebarMenuButton>
                  {unread > 0 && (
                    <SidebarMenuBadge aria-hidden="true">{unread > 99 ? '99+' : unread}</SidebarMenuBadge>
                  )}
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    aria-label="设置"
                    aria-current={page === 'settings' ? 'page' : undefined}
                    tooltip="设置"
                    onClick={() => settings('profile')}
                    isActive={page === 'settings'}
                  >
                    <Settings aria-hidden="true" />
                    <span>设置</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <AccountMenu
                    {...{ user, theme, compact, toggleTheme, onLogout, notify, settings, find }}
                    mobile={isMobile}
                  />
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarFooter>
          }
        />
      </Sidebar>
      <Finder
        admin={user.role === 'admin'}
        open={searching}
        setOpen={setSearching}
        {...{ navigate, settings, data, api, setInitial }}
        mobile={isMobile}
      />
    </>
  )
}

function MobileHeader({ find }) {
  const { isMobile, openMobile } = useSidebar()
  if (!isMobile) return null
  return (
    <header className="room-mobile">
      <SidebarTrigger aria-label="打开导航" aria-expanded={openMobile} />
      <Brand />
      <div className="room-quick">
        <ActionIcon size="large" icon={Search} aria-label="搜索工作台" onClick={find} />
        <ActionIcon size="large" icon={MessagesSquare} aria-label="对话" href="#chat" />
      </div>
    </header>
  )
}

export default function RoomShell({ children, ...props }) {
  const [collapsed, setCollapsed] = useRailCollapsed()
  const [searching, setSearching] = useState(false)
  return (
    <SidebarProvider
      className="bui-theme room-shell"
      open={!collapsed}
      onOpenChange={(open) => setCollapsed(!open)}
      style={{ '--sidebar-width-icon': '58px', '--sidebar-width': '264px' }}
    >
      <a
        href="#content"
        className="room-skip"
        onClick={(e) => {
          e.preventDefault()
          document.getElementById('content')?.focus()
        }}
      >
        跳到内容
      </a>
      <Navigation {...props} {...{ searching, setSearching }} />
      <SidebarInset className="room-main">
        <MobileHeader find={() => setSearching(true)} />
        {children}
      </SidebarInset>
    </SidebarProvider>
  )
}
