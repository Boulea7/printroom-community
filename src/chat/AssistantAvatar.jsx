// @lobehub/ui AgentAvatar is shared by the welcome, active thread and loading state.
import { memo } from 'react'
import PrintMark from '../ui/PrintMark'
import './AssistantAvatar.css'

export const AssistantAvatar = memo(function AssistantAvatar({
  provider = 'local',
  size = 36,
  state = 'idle',
  className = '',
  'aria-label': label,
}) {
  return (
    <PrintMark
      size={size}
      state={state}
      className={'pt-agent-avatar bcp-avatar ' + className}
      aria-label={
        label ||
        (state === 'thinking'
          ? ({ codex: 'Codex', claude: 'Claude', local: '本地规则' }[provider] || '助手') + ' 正在处理'
          : undefined)
      }
    />
  )
})
export default AssistantAvatar
