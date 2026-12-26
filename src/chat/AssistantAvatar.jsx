// @lobehub/ui AgentAvatar is shared by the welcome, active thread and loading state.
import { memo } from 'react'
import AgentAvatar from '@lobehub/ui/es/AgentAvatar/AgentAvatar'
import PrintMark from '../ui/PrintMark'
import './AssistantAvatar.css'

const appearances = {
  codex: { shape: 'robot', color: 'geekblue', seed: 'Codex' },
  claude: { shape: 'star', color: 'volcano', seed: 'Claude' },
}

export const AssistantAvatar = memo(function AssistantAvatar({
  provider = 'local',
  size = 36,
  state = 'idle',
  className = '',
  'aria-label': label,
}) {
  const appearance = Object.hasOwn(appearances, provider) ? appearances[provider] : null
  const Avatar = appearance ? AgentAvatar : PrintMark
  const working = state === 'thinking' || state === 'working'
  return (
    <Avatar
      {...appearance}
      size={size}
      state={state}
      animated={working}
      className={'pt-agent-avatar bcp-avatar ' + className}
      aria-label={label || (working ? (appearance?.seed || '本地规则') + ' 正在处理' : undefined)}
    />
  )
})
export default AssistantAvatar
