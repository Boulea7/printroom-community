import { memo } from 'react'
import scenes from './AssistantAvatar.stills'
import './AssistantAvatar.css'
import { AgentFace } from '../upstream/beautiful/raw/components/primitives/AgentAvatar'
/*! Lobe UI src/AgentAvatar/AgentAvatar.tsx, MIT © 2023 LobeHub.
 * Use upstream still geometry, eye layers and state bubbles. Scoped styles
 * replace StyleX. Beautiful UI's shared renderer is reserved for one pending turn. */
const THOUGHT_DOTS = [
  [73, 17, 6],
  [84, 10, 4.4],
  [92.5, 5.5, 3],
]
const SHAPES = new Map([
  ['local', 'robot'],
  ['codex', 'hex'],
  ['claude', 'sprout'],
])
const SCLERA_COLOR = '#fff'
const PUPIL_COLOR = '#141414'

export const AssistantAvatar = memo(function AssistantAvatar({
  provider = 'local',
  size = 36,
  state = 'idle',
  className = '',
  'aria-label': label,
}) {
  const shape = SHAPES.get(provider) || 'robot'
  const thinking = state === 'thinking'
  if (
    thinking &&
    typeof IntersectionObserver !== 'undefined' &&
    !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  ) {
    return (
      <span aria-hidden="true" className="bcp-avatar" style={{ width: size, height: size }}>
        <AgentFace name={provider || 'Printroom'} size={size} state="Working" />
      </span>
    )
  }
  const scene = scenes[shape]
  const still = thinking ? scene.thinking : scene.idle
  return (
    <svg
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? 'img' : undefined}
      viewBox="0 0 100 100"
      data-shape={shape}
      data-state={state}
      className={'bcp-avatar lobe-agent-avatar ' + className}
      style={{ width: size, height: size }}
    >
      <g transform={still.stage}>
        <g className="lobe-agent-avatar-body">
          <path d={scene.body} />
          {still.extra && <path d={still.extra.d} transform={still.extra.transform} />}
        </g>
        <g className="lobe-agent-avatar-eyes">
          {still.eyes.map(({ pupil, sclera, smile, smileWidth, transform }, index) => (
            <g key={index} transform={transform}>
              {sclera && <path d={sclera} fill={SCLERA_COLOR} />}
              {pupil && <path d={pupil} fill={PUPIL_COLOR} />}
              {smile && (
                <path d={smile} fill="none" stroke={SCLERA_COLOR} strokeLinecap="round" strokeWidth={smileWidth} />
              )}
            </g>
          ))}
        </g>
      </g>
      {thinking && (
        <g className="lobe-agent-avatar-thought">
          {THOUGHT_DOTS.map(([cx, cy, r], index) => (
            <circle cx={cx} cy={cy} key={r} r={r} style={{ animationDelay: index * 0.22 + 's' }} />
          ))}
        </g>
      )}
    </svg>
  )
})
export default AssistantAvatar
