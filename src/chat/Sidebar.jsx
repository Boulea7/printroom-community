/*! Printroom adaptation of Beautiful UI SidebarNav, Shane Levine (2026), MIT.
 * https://www.beautifului.dev/r/sidebar-nav.json · components/primitives/SidebarNav.tsx
 * + app/beautifui/sidebar-nav.css. See src/ui/LICENSE.beautiful-ui.
 * Changed rail dimensions, data and callbacks, recent groups, account & drawer.
 * Replaced demo actions and Central Icons with coss controls and Lucide.
 */
import { cloneElement, memo, useId, useRef, useState } from 'react'
import {
  Archive,
  ArrowBigUp,
  Command,
  ArrowUp,
  ArrowDown,
  CornerDownLeft,
  Option,
  Box,
  Bell,
  Folder,
  Hash,
  FolderPen,
  ChevronRight,
  Keyboard,
  Ellipsis,
  GitBranch,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightOpen,
  Pencil,
  Pin,
  PinOff,
  Search,
  Settings,
  ShieldCheck,
  SquarePen,
  Sun,
  Trash2,
  X,
} from 'lucide-react'
import { useStartOfToday } from '../upstream/assistant/useStartOfToday'
import { threadCommands } from '../upstream/assistant/thread-shortcuts'
import { Kbd } from '../upstream/affect/kbd'
import { SidebarGroupLabel } from '../upstream/coss/ui/sidebar'
import GlideMenu from '../upstream/beautiful/raw/components/primitives/GlideMenu'
import {
  Button,
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
  MenuShortcut,
  Drawer,
  DrawerPopup,
  DrawerTitle,
  Menu,
  MenuTrigger,
  MenuPopup,
  MenuItem,
} from '../ui/coss'
import LayoutSidebar from '@lobehub/ui/es/Layout/components/LayoutSidebar'
import LayoutSidebarInner from '@lobehub/ui/es/Layout/components/LayoutSidebarInner'
import List from '@lobehub/ui/es/List/index'
import ListRow from '@lobehub/ui/es/List/ListRow'
import ActionIcon from '@lobehub/ui/es/ActionIcon/index'
import Avatar from '@lobehub/ui/es/Avatar/Avatar'
import RailHotkey from '@lobehub/ui/es/Hotkey/Hotkey'
import { tools, management } from '../navigation.mjs'
import './Sidebar.css'

const SIDEBAR_MOTION = {
  expandedWidth: 264,
  collapsedWidth: 58,
  duration: 280,
  easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
}

function GlideGroup({ children }) {
  return (
    <GlideMenu
      rowSelector="[data-row]"
      highlightClassName="sidebar-glide-highlight rounded-[7px] bg-hover-2"
      className="group/glide flex flex-col gap-px"
    >
      {children}
    </GlideMenu>
  )
}

// Lobe UI src/Hotkey/Hotkey.tsx · MIT · compact platform key mapping inside Affect's kbd.
export const Hotkey = memo(function Hotkey({ keys }) {
  const isAppleDevice = /Mac|iPad|iPhone/.test(globalThis.navigator?.platform || '')
  const mapping = {
    alt: isAppleDevice ? <Option /> : 'Alt',
    mod: isAppleDevice ? <Command /> : 'Ctrl',
    shift: isAppleDevice ? <ArrowBigUp /> : 'Shift',
    up: <ArrowUp />,
    down: <ArrowDown />,
    enter: isAppleDevice ? <CornerDownLeft /> : 'Enter',
  }
  const keysGroup = Array.isArray(keys)
    ? keys
    : keys.split(/[ +]/).map((key) => ({ Alt: 'alt', '⇧': 'shift', '↑': 'up', '↓': 'down' })[key] ?? key)
  return (
    <Kbd
      className="chat-hotkey"
      aria-label={keysGroup.map((k) => (k === 'mod' ? (isAppleDevice ? 'Command' : 'Control') : k)).join(' ')}
    >
      {keysGroup.map((key, index) => (
        <span key={index} aria-hidden="true">
          {mapping[key] ?? key}
        </span>
      ))}
    </Kbd>
  )
})

function groupRows(rows, today) {
  const date = new Date(today)
  const start = (delta) => new Date(date.getFullYear(), date.getMonth(), date.getDate() - delta).getTime()
  const groups = [
    ['置顶', Infinity],
    ['今天', start(0)],
    ['昨天', start(1)],
    ['过去 7 天', start(6)],
    ['过去 30 天', start(29)],
    ['更早', -Infinity],
  ]
  const visible = rows.filter((row) => !row.archived)
  const grouped = new Map()
  const timeline = groups.map(([label]) => ({
    key: 'date-' + label,
    label,
    items: [],
  }))
  for (const row of visible) {
    if (row.pinned) timeline[0].items.push(row)
    else if (row.project) {
      if (!grouped.has(row.project))
        grouped.set(row.project, {
          key: 'project-' + row.project,
          label: row.project,
          project: true,
          items: [],
        })
      grouped.get(row.project).items.push(row)
    } else {
      const index = groups.findIndex(([, since], i) => i > 0 && row.updatedAt >= since)
      timeline[index < 0 ? timeline.length - 1 : index].items.push(row)
    }
  }
  return [timeline[0], ...grouped.values(), ...timeline.slice(1)].filter((group) => group.items.length)
}

// Lobe UI src/ContextMenu/ContextMenuTrigger.tsx · MIT · delegate to the row's existing coss menu.
function ContextMenuTrigger({ children, open, showContextMenu }) {
  const triggerId = useId()
  const handleContextMenu = (event) => {
    if (!showContextMenu) return
    event.preventDefault()
    showContextMenu(event)
  }
  return cloneElement(children, {
    'data-contextmenu-trigger': triggerId,
    'data-popup-open': open ? '' : undefined,
    'data-state': open ? 'open' : undefined,
    onContextMenu: handleContextMenu,
  })
}

function Recent({ chat, item, dismiss, show }) {
  const shortcut = (command) =>
    item.id === chat.current &&
    !chat.mobile && (
      <MenuShortcut>{threadCommands.find((entry) => entry.id === command)?.shortcut}</MenuShortcut>
    )
  const { id, title } = item
  const active = id === chat.current
  const buttonRef = useRef(null)
  const transferFocus = useRef(false)
  const inPanel = chat.comparing === id
  const canCompare =
    chat.canCompare && !chat.temporary && !chat.mobile && !chat.busy && !active && !inPanel && !item.archived
  const rename = () => show('rename', item, buttonRef)
  function update(kind) {
    if (chat.busy) return
    const saved = chat.store[kind](id, kind === 'pin' ? !item.pinned : true)
    chat.syncHistory()
    if (!saved) return chat.notify(chat.store.warning || '未能保存，请检查浏览器的存储设置。', 'error')
    if (kind === 'archive' && active) chat.newChat()
    if (kind === 'archive') chat.notify('已移至归档，可从归档对话恢复。')
  }
  const [open, setOpen] = useState(false)
  const [point, setPoint] = useState(null)
  function showContextMenu(event) {
    const { clientX: x, clientY: y } = event
    transferFocus.current = false
    setPoint(x || y ? { getBoundingClientRect: () => new DOMRect(x, y, 0, 0) } : null)
    setOpen(true)
  }
  const actions = (
    <Menu
      open={open}
      onOpenChange={(next) => {
        if (next) transferFocus.current = false
        setOpen(next)
        if (!next) setPoint(null)
      }}
    >
      <MenuTrigger
        render={<Button variant="ghost" size="icon" className="chat-more" />}
        disabled={!!chat.busy}
        aria-label={'管理对话 ' + title}
      >
        <Ellipsis size={17} />
      </MenuTrigger>
      <MenuPopup
        anchor={point || undefined}
        finalFocus={() => !transferFocus.current}
        className="chat-rail-menu"
        align="start"
        side={point || chat.mobile ? 'bottom' : 'right'}
      >
        {canCompare && (
          <MenuItem
            onClick={() => {
              transferFocus.current = true
              chat.compare(id, buttonRef.current)
            }}
          >
            <PanelRightOpen />
            在右侧对照
          </MenuItem>
        )}
        <MenuItem onClick={rename}>
          <Pencil />
          重命名{shortcut('rename')}
        </MenuItem>
        <MenuItem onClick={() => show('manage', item, buttonRef)}>
          <FolderPen /> {item.project ? '更改项目' : '移入项目'}
        </MenuItem>
        <MenuItem onClick={() => update('pin')}>
          {item.pinned ? <PinOff /> : <Pin />}
          {item.pinned ? '取消置顶' : '置顶'}
          {shortcut('pin')}
        </MenuItem>
        <MenuItem
          onClick={() => {
            dismiss()
            chat.fork(undefined, id)
          }}
        >
          <GitBranch />
          创建分支
        </MenuItem>
        <MenuItem onClick={() => update('archive')}>
          <Archive />
          归档{shortcut('archive')}
        </MenuItem>
        <MenuItem variant="destructive" onClick={() => show('delete', item)}>
          <Trash2 />
          删除
        </MenuItem>
      </MenuPopup>
    </Menu>
  )
  return (
    <ContextMenuTrigger open={open} showContextMenu={chat.busy ? null : showContextMenu}>
      <ul
        data-row
        className="chat-recent"
        aria-label={title}
        title={title}
        ref={(root) => {
          buttonRef.current = root?.querySelector('button.chat-pick') ?? null
        }}
        onKeyDown={(event) => {
          if (event.key === 'F2' && !event.nativeEvent.isComposing && !chat.busy) {
            event.preventDefault()
            rename()
          }
        }}
      >
        <ListRow
          compact
          glide
          active={active}
          classNames={{ item: 'chat-pick', actions: 'chat-row-actions' }}
          item={{
            key: id,
            label: title,
            extra: inPanel ? <span className="chat-panel-tag">对照中</span> : undefined,
            disabled: !!chat.busy,
            actions,
            showAction: open || active,
            marker: item.hasModel ? <Box size={16} className="chat-topic-model" /> : <Hash size={15} />,
          }}
          onSelect={() => {
            chat.choose(id)
            dismiss()
          }}
        />
      </ul>
    </ContextMenuTrigger>
  )
}

function Account({ chat, settings, show }) {
  const unread = chat.data.notifications?.filter((n) => !n.read).length || 0
  const notices = '通知，' + unread + ' 条未读'
  const collapsed = chat.collapsed && !chat.mobile
  const name = chat.user.username || '用户'
  const dark = chat.theme === 'dark'
  async function signOut() {
    try {
      await chat.onLogout()
    } catch (e) {
      chat.notify(e.message, 'error')
    }
  }
  return (
    <div className="chat-rail-account">
      <div className="chat-account-links">
        {[
          ['notifications', '通知', Bell],
          ['profile', '设置', Settings],
        ].map(([key, label, Icon]) => {
          const description = key === 'notifications' ? notices : label
          return (
            <Button
              key={key}
              variant="ghost"
              className="chat-account-link"
              onClick={() => settings(key)}
              aria-label={description}
              title={collapsed ? description : undefined}
            >
              <Icon />
              <span className="sidebar-copy">{label}</span>
              {key === 'notifications' && unread > 0 && (
                <span className="chat-unread" aria-hidden>
                  {unread > 99 ? '99+' : unread}
                </span>
              )}
            </Button>
          )
        })}
      </div>
      <Menu>
        <MenuTrigger
          render={<Button variant="ghost" className="sidebar-row chat-account-btn" />}
          aria-label={'账号菜单 ' + name}
        >
          <Avatar aria-hidden shape="circle" size={30} title={name} fallbackVariant="initials" />
          <span className="sidebar-copy min-w-0 flex-1 truncate text-left">{name}</span>
          <Ellipsis className="sidebar-copy" size={16} />
        </MenuTrigger>
        <MenuPopup side="top" align="start" className="chat-rail-menu">
          <MenuItem onClick={() => settings('profile')}>
            <Settings />
            账号设置
          </MenuItem>
          <MenuItem onClick={() => show('privacy')}>
            <ShieldCheck />
            历史与隐私
          </MenuItem>
          {!chat.mobile && (
            <MenuItem onClick={() => show('shortcuts')}>
              <Keyboard />
              键盘快捷键
            </MenuItem>
          )}
          <MenuItem onClick={chat.toggleTheme}>
            {dark ? <Sun /> : <Moon />}切换到{dark ? '浅色' : '深色'}
          </MenuItem>
          <MenuItem onClick={signOut}>
            <LogOut />
            退出登录
          </MenuItem>
        </MenuPopup>
      </Menu>
    </div>
  )
}

function SidebarNav({ chat }) {
  const { mobile, busy, rows, setCollapsed, setDrawer } = chat
  const collapsed = !mobile && chat.collapsed
  const triggerRef = useRef(null)
  const expandRef = useRef(null)
  const dismiss = () => {
    if (mobile) setDrawer(false)
  }
  const go = (key) => {
    dismiss()
    chat.navigate(key)
  }
  const settings = (tab) => {
    dismiss()
    chat.openSettings(tab)
  }
  const show = (kind, item, returnFocus) => {
    dismiss()
    chat.setAction({
      kind,
      id: item?.id,
      project: item?.project,
      title: item?.title,
      returnFocus: mobile ? undefined : returnFocus,
    })
  }
  const toggle = () => {
    if (mobile) return dismiss()
    setCollapsed(!collapsed)
    requestAnimationFrame(() => (collapsed ? triggerRef : expandRef).current?.focus())
  }
  const today = useStartOfToday()
  const groups = groupRows(rows, today)
  const mac = /Mac|iPad|iPhone/.test(globalThis.navigator?.platform || '')
  const search = 'mod+K'
  const create = 'mod+shift+O'
  const shortcut = mac ? '⇧ ⌘ S' : 'Ctrl ⇧ S'
  const route = ([key, label, icon]) => ({ key, label, icon, onClick: () => go(key) })
  const items = [
    { key: 'search', label: '搜索对话', icon: Search, shortcut: search, onClick: () => show('search') },
    ...tools.map((item) =>
      item[0] === 'chat'
        ? {
            key: 'new',
            label: '新对话',
            icon: SquarePen,
            disabled: !!busy,
            shortcut: create,
            onClick: () => {
              chat.newChat()
              dismiss()
            },
          }
        : route(item),
    ),
  ]
  const printItems = management.slice(0, 2).map(route)
  const archive = {
    key: 'archive',
    label: '归档对话',
    icon: Archive,
    onClick: () => show('archive'),
  }
  const more = management.slice(2).map(route)
  const current = chat.empty && !chat.temporary && !chat.current ? 'new' : null
  const closeLabel = mobile ? '关闭导航' : '收起侧栏'
  return (
    <LayoutSidebar
      headerHeight={0}
      data-sidebar-collapsed={collapsed}
      aria-label="对话导航"
      className="chat-rail bui-theme"
      style={{
        width: mobile ? '100%' : collapsed ? SIDEBAR_MOTION.collapsedWidth : SIDEBAR_MOTION.expandedWidth,
        transitionDuration: SIDEBAR_MOTION.duration + 'ms',
        transitionTimingFunction: SIDEBAR_MOTION.easing,
      }}
    >
      <div className="chat-rail-top">
        {!collapsed && (
          <Button
            variant="ghost"
            aria-label="Printroom 工作台"
            onClick={() => go('home')}
            className="sidebar-workspace-control"
          >
            <img src="/mark.svg" width="25" height="25" alt="" /> Printroom
          </Button>
        )}
        <ActionIcon
          ref={collapsed ? expandRef : triggerRef}
          aria-label={collapsed ? '展开侧栏' : closeLabel}
          aria-keyshortcuts={mobile ? undefined : 'Meta+Shift+S Control+Shift+S'}
          title={mobile ? undefined : (collapsed ? '展开侧栏' : closeLabel) + ' · ' + shortcut}
          aria-expanded={!collapsed}
          size={{ size: 19, blockSize: mobile ? 44 : 38 }}
          icon={mobile ? X : collapsed ? PanelLeftOpen : PanelLeftClose}
          onClick={toggle}
        />
      </div>
      <LayoutSidebarInner headerHeight={0} className="chat-rail-scroll">
        {collapsed ? (
          <div className="chat-mini">
            {[...items, ...printItems, archive, ...more].map(({ key, icon, label, onClick, disabled }) => (
              <ActionIcon
                key={key}
                active={key === current}
                icon={icon}
                size={{ size: 19, blockSize: 40 }}
                disabled={disabled}
                aria-label={label}
                title={label}
                tooltipProps={{ placement: 'right' }}
                onClick={onClick}
              />
            ))}
          </div>
        ) : (
          <>
            <List
              compact
              glide
              aria-label="快捷入口"
              className="chat-links"
              activeKey={current}
              items={items.map(({ shortcut, label, icon: Icon, ...item }) => ({
                ...item,
                avatar: <Icon size={19} />,
                label,
                extra:
                  !mobile && shortcut ? (
                    <span aria-hidden>
                      <RailHotkey keys={shortcut} />
                    </span>
                  ) : null,
              }))}
            />
            <SidebarGroupLabel className="chat-print-label">打印管理</SidebarGroupLabel>
            <List
              compact
              glide
              className="chat-links"
              aria-label="打印管理"
              activeKey={null}
              items={printItems.map(({ icon: Icon, ...item }) => ({ ...item, avatar: <Icon size={19} /> }))}
            />
            {groups.map(({ key, label, project, items }) => (
              <Collapsible key={key} defaultOpen>
                <div className="chat-group">
                  <CollapsibleTrigger className="chat-group-label">
                    {project ? <Folder size={14} /> : key === 'date-置顶' ? <Pin size={13} /> : null}
                    <span className="truncate">{label}</span>
                    <ChevronRight />
                  </CollapsibleTrigger>
                  {project && (
                    <ActionIcon
                      aria-label={'搜索项目 ' + label}
                      title="在项目中搜索"
                      icon={Search}
                      size={{ size: 14, blockSize: 30 }}
                      onClick={() => show('search', { project: label })}
                    />
                  )}
                </div>
                <CollapsiblePanel>
                  <GlideGroup>
                    {items.map((item) => (
                      <Recent key={item.id} chat={chat} item={item} dismiss={dismiss} show={show} />
                    ))}
                  </GlideGroup>
                </CollapsiblePanel>
              </Collapsible>
            ))}
            {!groups.length && (
              <div className="chat-rail-empty">
                <h3>最近对话</h3>
                <p>{chat.temporary ? '临时对话不会出现在这里。' : '开始对话后，可在这里继续。'}</p>
              </div>
            )}
            <List compact glide className="chat-links chat-archive" activeKey={null} items={[archive]} />
            <List
              compact
              glide
              className="chat-links chat-more-tools"
              aria-label="其他工具"
              activeKey={null}
              items={more.map(({ icon: Icon, ...item }) => ({ ...item, avatar: <Icon size={19} /> }))}
            />
          </>
        )}
      </LayoutSidebarInner>
      <Account chat={chat} settings={settings} show={show} />
    </LayoutSidebar>
  )
}
export default function Sidebar({ chat }) {
  if (!chat.mobile)
    return (
      <>
        <button type="button" className="room-skip" onClick={() => chat.composer.current?.focus()}>
          跳到对话输入框
        </button>
        <SidebarNav chat={chat} />
      </>
    )
  return (
    <Drawer position="left" open={chat.drawer} onOpenChange={chat.setDrawer}>
      <DrawerPopup variant="straight" className="chat-rail-drawer">
        <DrawerTitle className="sr-only">对话导航</DrawerTitle>
        <SidebarNav chat={chat} />
      </DrawerPopup>
    </Drawer>
  )
}
