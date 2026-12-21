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
  House,
  ChevronRight,
  Keyboard,
  Ellipsis,
  GitBranch,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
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
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from '../ui/coss'
import './Sidebar.css'

const SIDEBAR_MOTION = {
  expandedWidth: 256,
  collapsedWidth: 56,
  duration: 280,
  copyDuration: 180,
  copyOffset: 8,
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
      aria-label={keysGroup
        .map((k) => (k === 'mod' ? (isAppleDevice ? 'Command' : 'Control') : k))
        .join(' ')}
    >
      {keysGroup.map((key, index) => (
        <span key={index} aria-hidden="true">
          {mapping[key] ?? key}
        </span>
      ))}
    </Kbd>
  )
})

function RailButton({ icon, label, active = false, count, onClick, disabled, collapsed, shortcut }) {
  const trigger = (
    <Button
      variant="ghost"
      aria-label={label}
      disabled={disabled}
      aria-keyshortcuts={
        shortcut
          ? ['Meta', 'Control'].map((mod) => [mod, ...shortcut.slice(1)].join('+')).join(' ')
          : undefined
      }
      data-row
      type="button"
      onClick={onClick}
      className={`sidebar-row relative z-10 mx-2 flex h-10 items-center rounded-[8px] px-2.5 text-left
        transition-[width,background-color,color,transform,translate,scale] duration-150 active:scale-[0.98]
        ${active ? 'bg-hover-2 group-hover/glide:bg-transparent' : ''}`}
    >
      <span
        className={`flex size-5 shrink-0 items-center justify-center ${active ? 'text-ink' : 'text-ink-2'}`}
      >
        {icon}
      </span>
      <span
        className={`sidebar-copy ml-2.5 min-w-0 flex-1 truncate text-[14px] font-medium ${active ? 'text-ink' : 'text-ink-2'}`}
      >
        {label}
      </span>
      {(count || shortcut) && (
        <span className="sidebar-copy shrink-0 text-[12px] font-medium tabular-nums text-ink-3">
          {count || <Hotkey keys={shortcut} />}
        </span>
      )}
    </Button>
  )
  return collapsed ? (
    <Tooltip>
      <TooltipTrigger render={trigger} />
      <TooltipContent side="right">
        {label} {shortcut && <Hotkey keys={shortcut} />}
      </TooltipContent>
    </Tooltip>
  ) : (
    trigger
  )
}

function groupRows(rows, today) {
  const date = new Date(today)
  const start = (delta) =>
    new Date(date.getFullYear(), date.getMonth(), date.getDate() - delta).getTime()
  const groups = [
    ['置顶', Infinity],
    ['今天', start(0)],
    ['昨天', start(1)],
    ['过去 7 天', start(6)],
    ['过去 30 天', start(29)],
    ['更早', -Infinity],
  ]
  const visible = rows.filter((row) => !row.archived)
  return groups
    .map(([label, since], i) => ({
      label,
      items: visible.filter((row) =>
        i === 0 ? row.pinned : !row.pinned && row.updatedAt >= since && row.updatedAt < groups[i - 1][1],
      ),
    }))
    .filter((group) => group.items.length)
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

// Lobe UI src/List/ListRow.tsx · MIT · interactive compact rows with sibling actions and glide.
const ListRow = memo(function ListRow({ item, active, onSelect, onRename, buttonRef, ...triggerProps }) {
  const { actions, disabled, label, showAction } = item
  const handleClick = (event) => {
    if (disabled) {
      event.preventDefault()
      return
    }
    onSelect(item, event)
  }
  const labelNode = <span className="sidebar-copy truncate">{label}</span>
  return (
    <div
      {...triggerProps}
      data-row
      data-active={active}
      className="sidebar-row chat-recent relative z-10 mx-2 flex items-center"
    >
      <Button
        variant="ghost"
        type="button"
        title={label}
        ref={buttonRef}
        disabled={disabled}
        aria-current={active ? 'page' : undefined}
        aria-keyshortcuts="F2"
        className="chat-pick"
        onClick={handleClick}
        onKeyDown={(event) => {
          if (event.key === 'F2' && !event.nativeEvent.isComposing) {
            event.preventDefault()
            onRename()
          }
        }}
      >
        <span className="chat-row-body">{labelNode}</span>
      </Button>
      {actions != null && (
        <span className="chat-row-actions" data-show={showAction}>
          {actions}
        </span>
      )}
    </div>
  )
})

function Recent({ chat, item, dismiss, show }) {
  const shortcut = (command) =>
    item.id === chat.current &&
    !chat.mobile && (
      <MenuShortcut>{threadCommands.find((entry) => entry.id === command)?.shortcut}</MenuShortcut>
    )
  const { id, title } = item
  const active = id === chat.current
  const buttonRef = useRef(null)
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
    setPoint(x || y ? { getBoundingClientRect: () => new DOMRect(x, y, 0, 0) } : null)
    setOpen(true)
  }
  const actions = (
    <Menu
      open={open}
      onOpenChange={(next) => {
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
        className="chat-rail-menu"
        align="start"
        side={point || chat.mobile ? 'bottom' : 'right'}
      >
        <MenuItem onClick={rename}>
          <Pencil />
          重命名{shortcut('rename')}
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
      <ListRow
        active={active}
        item={{ label: title, disabled: !!chat.busy, actions, showAction: open || active }}
        onSelect={() => {
          chat.choose(id)
          dismiss()
        }}
        buttonRef={buttonRef}
        onRename={rename}
      />
    </ContextMenuTrigger>
  )
}

function Account({ chat, go, show }) {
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
      <Menu>
        <MenuTrigger
          render={<Button variant="ghost" className="sidebar-row chat-account-btn" />}
          aria-label={'账号菜单 ' + name}
        >
          <span className="chat-initial" aria-hidden="true">
            {Array.from(name)[0]?.toUpperCase()}
          </span>
          <span className="sidebar-copy min-w-0 flex-1 truncate text-left">{name}</span>
          <Ellipsis className="sidebar-copy" size={16} />
        </MenuTrigger>
        <MenuPopup side="top" align="start" className="chat-rail-menu">
          <MenuItem onClick={() => go('settings')}>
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
  const show = (kind, item, returnFocus) => {
    dismiss()
    chat.setAction({
      kind,
      id: item?.id,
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
  const search = ['mod', 'K']
  const create = ['mod', 'shift', 'O']
  const shortcut = mac ? '⇧ ⌘ S' : 'Ctrl ⇧ S'
  return (
    <aside
      data-sidebar-collapsed={collapsed}
      aria-label="对话导航"
      className="chat-rail bui-theme relative flex shrink-0 overflow-hidden transition-[width] h-full"
      style={{
        width: mobile
          ? '100%'
          : collapsed
            ? SIDEBAR_MOTION.collapsedWidth
            : SIDEBAR_MOTION.expandedWidth,
        transitionDuration: SIDEBAR_MOTION.duration + 'ms',
        transitionTimingFunction: SIDEBAR_MOTION.easing,
        '--sidebar-copy-duration': SIDEBAR_MOTION.copyDuration + 'ms',
        '--sidebar-copy-offset': SIDEBAR_MOTION.copyOffset + 'px',
        '--sidebar-easing': SIDEBAR_MOTION.easing,
      }}
    >
      <div
        className="flex min-h-0 shrink-0 flex-col"
        style={{ width: mobile ? '100%' : SIDEBAR_MOTION.expandedWidth }}
      >
        <div className="relative mb-2.5 h-10 shrink-0">
          <Button
            variant="ghost"
            type="button"
            aria-hidden={collapsed}
            tabIndex={collapsed ? -1 : 0}
            onClick={() => go('home')}
            className="sidebar-workspace-control absolute left-2 top-1 flex h-8 w-[164px] items-center rounded-[8px] px-2 text-left transition-[background-color,transform,translate,scale] duration-100 hover:bg-hover-2 active:scale-[0.99]"
          >
            <span className="sidebar-logo flex size-5 shrink-0 items-center justify-center text-ink">
              <img src="/mark.svg" width="20" height="20" alt="" />
            </span>
            <span className="sidebar-copy ml-2.5 min-w-0 flex-1 truncate text-[14px] font-medium text-ink-2">
              返回工作台
            </span>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            type="button"
            ref={triggerRef}
            aria-label={mobile ? '关闭侧栏' : '收起侧栏'}
            aria-keyshortcuts={mobile ? undefined : 'Meta+Shift+S Control+Shift+S'}
            title={mobile ? '关闭侧栏' : '收起侧栏 · ' + shortcut}
            aria-hidden={collapsed}
            tabIndex={collapsed ? -1 : 0}
            onClick={toggle}
            className="sidebar-collapse-control absolute right-2 top-1 flex size-8 items-center justify-center rounded-[8px] text-ink-3 transition-[opacity,background-color,color] duration-150 hover:bg-hover-2 hover:text-ink"
          >
            {mobile ? <X size={18} /> : <PanelLeftClose size={18} />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            type="button"
            ref={expandRef}
            aria-label="展开侧栏"
            aria-keyshortcuts="Meta+Shift+S Control+Shift+S"
            title={'展开侧栏 · ' + shortcut}
            aria-hidden={!collapsed}
            tabIndex={collapsed ? 0 : -1}
            onClick={toggle}
            className="sidebar-expand-control absolute left-2 top-0.5 flex size-9 items-center justify-center rounded-[8px] text-ink-3 transition-[opacity,background-color,color] duration-150 hover:bg-hover-2 hover:text-ink"
          >
            <PanelLeftOpen size={18} />
          </Button>
        </div>

        <GlideGroup>
          <RailButton
            collapsed={collapsed}
            icon={<SquarePen size={18} />}
            label="新对话"
            disabled={!!busy}
            shortcut={!mobile && create}
            onClick={() => {
              chat.newChat()
              dismiss()
            }}
          />
          <RailButton
            collapsed={collapsed}
            icon={<Search size={18} />}
            label="搜索对话"
            shortcut={!mobile && search}
            onClick={() => show('search')}
          />
          <RailButton
            collapsed={collapsed}
            icon={<Box size={18} />}
            label="模型库"
            onClick={() => go('models')}
          />
          {collapsed && (
            <RailButton
              collapsed
              icon={<House size={18} />}
              label="返回工作台"
              onClick={() => go('home')}
            />
          )}
          <RailButton
            collapsed={collapsed}
            icon={<Archive size={18} />}
            label="归档对话"
            onClick={() => show('archive')}
          />
        </GlideGroup>

        <div
          className="sidebar-copy chat-rail-scroll mt-3 min-h-0 flex-1 overflow-y-auto"
          inert={collapsed}
        >
          {groups.map(({ label, items }) => (
            <Collapsible key={label} defaultOpen>
              <CollapsibleTrigger className="chat-group-label">
                {label === '置顶' && <Pin size={13} />} {label} <ChevronRight />
              </CollapsibleTrigger>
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
            <div className="sidebar-copy mx-2 px-2 py-2 text-[12.5px] text-ink-3">
              <h3>最近对话</h3>
              <p>{chat.temporary ? '临时对话不会出现在这里。' : '开始对话后，可在这里继续。'}</p>
            </div>
          )}
        </div>
        <Account chat={chat} go={go} show={show} />
      </div>
    </aside>
  )
}
export default function Sidebar({ chat }) {
  if (!chat.mobile) return <SidebarNav chat={chat} />
  return (
    <Drawer position="left" open={chat.drawer} onOpenChange={chat.setDrawer}>
      <DrawerPopup variant="straight" className="chat-rail-drawer">
        <DrawerTitle className="sr-only">对话导航</DrawerTitle>
        <SidebarNav chat={chat} />
      </DrawerPopup>
    </Drawer>
  )
}
