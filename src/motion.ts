import { flushSync } from 'react-dom'

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Commit the edit before the next interaction. Animate the resulting layout,
// never a full-page snapshot (which can intercept the following pointer event).
const moving = '.list-row, .desk-gallery article, .inspector details, .pw-pane'
const active = new WeakMap<HTMLElement, Animation>()
export function motion(change: () => void) {
  if (reducedMotion() || !Element.prototype.animate) return change()
  const before = new Map<HTMLElement, DOMRect>()
  document.querySelectorAll<HTMLElement>(moving).forEach((el) => {
    const box = el.getBoundingClientRect()
    if (box.bottom >= 0 && box.top <= innerHeight) before.set(el, box)
  })
  flushSync(change)
  for (const [el, old] of before) {
    if (!el.isConnected) continue
    const pane = el.classList.contains('pw-pane')
    const item = pane ? el.querySelector<HTMLElement>('.pw-paper') : el
    if (!item) continue
    active.get(item)?.cancel()
    const box = el.getBoundingClientRect()
    const x = old.left - box.left,
      y = old.top - box.top
    const sx = pane && box.width ? old.width / box.width : 1
    const sy = pane && box.height ? old.height / box.height : 1
    if (!x && !y && sx === 1 && sy === 1) continue
    const animation = item.animate(
      [
        { transformOrigin: '0 0', transform: `translate(${x}px,${y}px) scale(${sx},${sy})` },
        { transformOrigin: '0 0', transform: 'none' },
      ],
      { duration: pane ? 480 : 280, easing: 'cubic-bezier(.32,.05,.18,1)' },
    )
    active.set(item, animation)
    // Stop visual interpolation on direct manipulation so the rendered
    // coordinates match hit testing, even mid-transition.
    const stop = () => animation.cancel()
    item.addEventListener('pointerdown', stop, { capture: true, once: true })
    const clear = () => item.removeEventListener('pointerdown', stop, true)
    animation.onfinish = clear
    animation.oncancel = clear
  }
}
