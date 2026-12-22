import { useEffect, useState } from 'react'
// Lobe UI v6, MIT. Keep coss's responsive drawer and focus trap outside the native rail.
import SideNav from '@lobehub/ui/es/SideNav/SideNav'
import List from '@lobehub/ui/es/List/List'
import Avatar from '@lobehub/ui/es/Avatar/Avatar'
import ActionIcon from '@lobehub/ui/es/ActionIcon/ActionIcon'
import Hotkey from '@lobehub/ui/es/Hotkey/Hotkey'
import PrintMark from './ui/PrintMark'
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
import { useMediaQuery } from './upstream/coss/hooks/use-media-query'
import {
  Compass,
  CornerDownLeft,
  PanelLeftOpen,
  PanelLeftClose,
  Ticket,
  Users,
  Bell,
  BookOpen,
  Box,
  Cable,
  ChartNoAxesColumn,
  House,
  Layers,
  ListOrdered,
  MessagesSquare,
  Moon,
  Settings,
  Ellipsis,
  FileUp,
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

const tools = [
  ['chat', '对话', MessagesSquare, '助手 提问 设计 建模 ChatGPT Codex'],
  [
    'workshop',
    '创意工坊',
    Compass,
    '模型市场 创意工场 创意工坊 MakerWorld MakerWord 发现 作品 搜索 收藏 模板',
  ],
  ['submit', '上传模型', FileUp, '新建任务 提交 打印 STL 3MF OBJ'],
  ['models', '模型库', Box, '文件 下载 我的模型'],
]
const management = [
  ['home', '工作台', House, '主页 打印机 状态'],
  ['queue', '打印队列', ListOrdered, '排队 进度 历史 任务'],
  ['materials', '耗材库', Layers, '材料 库存 颜色 工具 PLA PETG'],
  ['metrics', '打印统计', ChartNoAxesColumn, '时间 成本 费用'],
  ['guide', '使用指南', BookOpen, '新手 教程 入门 帮助'],
]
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
const destinations = [...tools, ...management, ...accountRoutes]
const adminDestinations = [...destinations, ...adminRoutes]

// title seeds a local avatar. User-entered text never goes into the image URL slot.
function Initials({ name }) {
  return <Avatar size={30} shape="circle" title={name} aria-hidden="true" fallbackVariant="initials" />
}

function Routes({ page, items, title, close, children }) {
  const { state, isMobile } = useSidebar()
  const compact = state === 'collapsed' && !isMobile
  return (
    <SidebarGroup>
      {title && !compact && <SidebarGroupLabel>{title}</SidebarGroupLabel>}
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
            avatar: key === 'chat' ? <PrintMark size={20} /> : <Icon size={18} />,
          }))}
        />
      )}
      {children && <SidebarMenu>{children}</SidebarMenu>}
    </SidebarGroup>
  )
}

// Search is local and limited to navigation. No saved queries or member data.
function Finder({ open, setOpen, navigate, settings, mobile, admin }) {
  function choose(id) {
    setOpen(false)
    if (accountRoutes.some(([tab]) => tab === id) || (admin && adminRoutes.some(([tab]) => tab === id)))
      settings(id)
    else navigate(id)
  }
  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandDialogPopup aria-label="查找功能" className="room-finder">
        <Command
          items={admin ? adminDestinations : destinations}
          itemToStringValue={([, label, , terms]) => label + ' ' + terms}
        >
          <div className="room-query">
            <CommandInput aria-label="查找功能" placeholder="搜索入口，例如耗材、成本、上传…" />
            <ActionIcon
              icon={X}
              size={mobile ? 'large' : 'middle'}
              aria-label="关闭查找"
              onClick={() => setOpen(false)}
            />
          </div>
          <CommandPanel>
            <CommandEmpty>没有匹配的功能，试试「使用指南」</CommandEmpty>
            <CommandList>
              {(item) => {
                const [id, label, Icon] = item
                return (
                  <CommandItem key={id} value={item} onClick={() => choose(id)}>
                    <Icon />
                    {label}
                    <span className="room-target">
                      {tools.includes(item) ? '创作' : management.includes(item) ? '打印管理' : '设置'}
                    </span>
                    <span className="room-return" aria-hidden="true">
                      <CornerDownLeft size={15} />
                    </span>
                  </CommandItem>
                )
              }}
            </CommandList>
          </CommandPanel>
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
    <a href="#home" className="room-brand" onClick={onClick}>
      <img src="/mark.svg" width="25" height="25" alt="" />
      Printroom
    </a>
  )
}

function Navigation({ user, page, theme, unread, toggleTheme, openSettings, onLogout, notify, navigate }) {
  const { state, isMobile, setOpenMobile, toggleSidebar } = useSidebar()
  const [searching, setSearching] = useState(false)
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
                size={isMobile ? 'large' : 'middle'}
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
                      tooltip="查找功能"
                      aria-label="查找功能"
                      aria-keyshortcuts="Meta+K Control+K"
                      onClick={find}
                    >
                      <Search aria-hidden="true" />
                      <span>查找功能</span>
                      {!compact && !isMobile && <Hotkey keys="mod+K" />}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </Routes>
                <Routes items={management} title="打印管理" page={page} close={close} />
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
        {...{ navigate, settings }}
        mobile={isMobile}
      />
    </>
  )
}

function MobileHeader({ page }) {
  const { isMobile, openMobile } = useSidebar()
  if (!isMobile) return null
  return (
    <header className="room-mobile">
      <SidebarTrigger aria-label="打开导航" aria-expanded={openMobile} />
      <Brand />
      <div className="room-quick">
        {tools
          .filter(([id]) => page !== id)
          .slice(0, 2)
          .map(([id, label, Icon]) => (
            <ActionIcon key={id} size="large" icon={Icon} aria-label={label} href={'#' + id} />
          ))}
      </div>
    </header>
  )
}

// Let the viewport decide until the user makes a choice. The coss provider
// persists explicit toggles. Resizing never writes a preference or remounts a page.
function sidebarPreference() {
  try {
    const value = localStorage.getItem('printroom:sidebar')
    if (value === 'true' || value === 'false') return value === 'true'
  } catch {
    // Follow the viewport when storage is unavailable.
  }
}

export default function RoomShell({ children, ...props }) {
  const wide = useMediaQuery('(min-width: 1160px)')
  const [preference, setPreference] = useState(sidebarPreference)
  return (
    <SidebarProvider
      className="bui-theme room-shell"
      open={preference ?? wide}
      onOpenChange={setPreference}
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
      <Navigation {...props} />
      <SidebarInset className="room-main">
        <MobileHeader page={props.page} />
        {children}
      </SidebarInset>
    </SidebarProvider>
  )
}
