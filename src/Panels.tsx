import { reducedMotion } from './motion'
import { ViewTransition, useRef, type ReactNode } from 'react'
import { Eye, EyeOff } from 'lucide-react'
export function Visibility({
  name,
  muted,
  toggle,
  children,
}: {
  name: string
  muted: boolean
  toggle: () => void
  children: ReactNode
}) {
  const title = (muted ? 'Show ' : 'Hide ') + name
  return (
    <ViewTransition update="row-motion" enter="appear" exit="disappear">
      <div className={'list-row' + (muted ? ' ghost' : '')}>
        {children}
        <button
          className="visibility"
          aria-label={title}
          aria-pressed={muted}
          title={title}
          onClick={toggle}
        >
          {muted ? <EyeOff /> : <Eye />}
        </button>
      </div>
    </ViewTransition>
  )
}

// The preceding region owns the size. A separator can resize a whole panel
// horizontally, or divide its contents into independent vertical scroll areas.
export function Divider({ side, label }: { side?: 'left' | 'right'; label: string }) {
  const drag = useRef<{ size: number; at: number } | undefined>(undefined)
  function area(el: HTMLElement) {
    return side ? el.parentElement! : (el.previousElementSibling as HTMLElement)
  }
  function resize(el: HTMLElement, next: number) {
    const target = area(el)
    const max = side
      ? Math.min(window.innerWidth * 0.42, 510)
      : Math.max(90, el.parentElement!.clientHeight - 120)
    const min = side ? (side === 'right' ? 250 : 196) : 65
    const size = Math.max(min, Math.min(max, next))
    if (!side) target.getAnimations().forEach((a) => a.cancel())
    if (side) target.style.width = size + 'px'
    else {
      target.style.flex = '0 0 ' + size + 'px'
      target.style.height = size + 'px'
    }
    el.setAttribute('aria-valuenow', String(Math.round(size)))
  }
  return (
    <div
      className={'divider ' + (side ?? 'horizontal')}
      tabIndex={0}
      role="separator"
      title={'Drag to resize ' + label + ' · Double-click to reset'}
      aria-label={'Resize ' + label}
      aria-orientation={side ? 'vertical' : 'horizontal'}
      onPointerDown={(e) => {
        const t = area(e.currentTarget)
        drag.current = { at: side ? e.clientX : e.clientY, size: side ? t.offsetWidth : t.offsetHeight }
        e.currentTarget.setPointerCapture(e.pointerId)
        e.preventDefault()
      }}
      onPointerMove={(e) => {
        if (drag.current)
          resize(
            e.currentTarget,
            drag.current.size +
              ((side ? e.clientX : e.clientY) - drag.current.at) * (side === 'right' ? -1 : 1),
          )
      }}
      onLostPointerCapture={() => {
        drag.current = undefined
      }}
      onDoubleClick={(e) => {
        const target = area(e.currentTarget)
        const from = target.offsetHeight
        target.removeAttribute('style')
        e.currentTarget.removeAttribute('aria-valuenow')
        if (!side && !reducedMotion()) {
          const to = target.offsetHeight
          target.animate(
            [from, to].map((size) => ({ height: size + 'px', flexBasis: size + 'px' })),
            { duration: 420, easing: 'ease-in-out' },
          )
        }
      }}
      onKeyDown={(e) => {
        const sign = side === 'right' ? -1 : 1
        const item = area(e.currentTarget)
        if (
          e.key === (side ? 'ArrowLeft' : 'ArrowUp') ||
          e.key === (side ? 'ArrowRight' : 'ArrowDown')
        ) {
          e.preventDefault()
          resize(
            e.currentTarget,
            (side ? item.offsetWidth : item.offsetHeight) +
              sign * (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -12 : 12),
          )
        }
      }}
    />
  )
}
