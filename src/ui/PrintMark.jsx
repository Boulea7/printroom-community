import AgentAvatar from '@lobehub/ui/es/AgentAvatar/AgentAvatar'
import './PrintMark.css'

// Lobe UI 6.32.0 AgentAvatar (MIT). Keep thumbnails still so only the
// welcome mascot and active reply need the upstream live painter.
export default function PrintMark({
  size = 32,
  state = 'idle',
  className = '',
  animated = size >= 64 || state === 'thinking' || state === 'working',
  followPointer = size >= 64 && state === 'idle',
  ...props
}) {
  return (
    <AgentAvatar
      {...props}
      seed="Printroom"
      shape="cat"
      color="var(--printmark-color)"
      size={size}
      state={state}
      className={`printmark ${className}`.trim()}
      animated={animated}
      followPointer={followPointer}
    />
  )
}
