// The coss sidebar owns responsive switching, the modal sheet, focus trapping,
// scroll area, Cmd/Ctrl+B, trigger and collapsed tooltips. See src/ui/LICENSE.coss.
import { useEffect, useState } from 'react'
import { useMediaQuery } from './upstream/coss/hooks/use-media-query'
import {
  Bell,
  BookOpen,
  Box,
  ChartNoAxesColumn,
  House,
  Layers,
  ListOrdered,
  MessagesSquare,
  Moon,
  Settings,
  SquarePen,
  Sun,
} from 'lucide-react'
import { Button } from './upstream/coss/ui/button'
import { Avatar, AvatarFallback } from './upstream/coss/ui/avatar'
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
  SidebarSeparator,
  SidebarTrigger,
  useSidebar,
} from './upstream/coss/ui/sidebar'
import './RoomShell.css'

const tools = [
  ['chat', '对话', MessagesSquare],
  ['submit', '新建任务', SquarePen],
  ['models', '模型库', Box],
]
const management = [
  ['home', '工作台', House],
  ['queue', '打印队列', ListOrdered],
  ['materials', '耗材库', Layers],
  ['metrics', '打印统计', ChartNoAxesColumn],
  ['guide', '使用指南', BookOpen],
]

function Routes({ page, items, title, close }) {
  return (
    <SidebarGroup>
      {title && <SidebarGroupLabel>{title}</SidebarGroupLabel>}
      <SidebarMenu>
        {items.map(([id, label, Icon]) => (
          <SidebarMenuItem key={id}>
            <SidebarMenuButton
              render={<a href={'#' + id} />}
              isActive={page === id}
              aria-current={page === id ? 'page' : undefined}
              aria-label={label}
              tooltip={label}
              onClick={close}
            >
              <Icon aria-hidden="true" />
              <span>{label}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
    </SidebarGroup>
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

function Navigation({ user, page, theme, unread, toggleTheme, openSettings }) {
  const { state, isMobile, setOpenMobile } = useSidebar()
  const compact = state === 'collapsed' && !isMobile
  const toggleLabel = isMobile ? '关闭导航' : compact ? '展开侧栏' : '收起侧栏'
  const themeLabel = theme === 'dark' ? '切换到浅色' : '切换到深色'
  const ThemeIcon = theme === 'dark' ? Sun : Moon
  const notices = '通知，' + unread + ' 条未读'
  const close = () => setOpenMobile(false)
  const settings = (tab) => {
    close()
    openSettings(tab)
  }
  useEffect(() => {
    setOpenMobile(false)
  }, [page, isMobile, setOpenMobile])

  return (
    <Sidebar collapsible="icon" className="room-sidebar">
      <SidebarHeader className="room-top">
        {!compact && <Brand onClick={close} />}
        <SidebarTrigger
          aria-label={toggleLabel}
          aria-expanded={!compact}
          aria-keyshortcuts="Control+b Meta+b"
          title={isMobile ? toggleLabel : toggleLabel + ' (⌘/Ctrl + B)'}
        />
      </SidebarHeader>
      <SidebarContent>
        <nav aria-label="主导航" className="room-routes">
          <Routes items={tools} page={page} close={close} />
          <Routes items={management} title="打印管理" page={page} close={close} />
        </nav>
      </SidebarContent>
      <SidebarSeparator />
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
            <SidebarMenuButton tooltip={themeLabel} aria-label={themeLabel} onClick={toggleTheme}>
              <ThemeIcon aria-hidden="true" />
              <span>{themeLabel}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton
              className="room-account"
              size="lg"
              tooltip={user.username + ' · 账号设置'}
              aria-label="账号设置"
              aria-current={page === 'settings' ? 'page' : undefined}
              isActive={page === 'settings'}
              onClick={() => settings('profile')}
            >
              <Avatar aria-hidden="true">
                <AvatarFallback>{Array.from(user.username)[0].toUpperCase()}</AvatarFallback>
              </Avatar>
              <span>{user.username}</span>
              <Settings aria-hidden="true" />
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  )
}

function MobileHeader({ page }) {
  const { isMobile, openMobile } = useSidebar()
  if (!isMobile) return null
  return (
    <header className="room-mobile">
      <SidebarTrigger aria-label="打开导航" aria-expanded={openMobile} />
      <Brand />
      <Button
        variant="ghost"
        size="icon"
        render={<a href={page === 'submit' ? '#chat' : '#submit'} />}
        aria-label={page === 'submit' ? '对话' : '新建任务'}
      >
        {page === 'submit' ? <MessagesSquare /> : <SquarePen />}
      </Button>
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
      style={{ '--sidebar-width-icon': '60px' }}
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
